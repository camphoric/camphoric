from rest_framework import status
from rest_framework.exceptions import APIException
from rest_framework.fields import empty
from decimal import Decimal
import math
import re
import zoneinfo

from rest_framework.serializers import (
    BooleanField, CharField, ChoiceField, DateTimeField, DecimalField, IntegerField,
    ListSerializer, ModelSerializer as BaseModelSerializer, PrimaryKeyRelatedField,
    Serializer, SerializerMethodField, ValidationError,
)
from django.conf import settings
from django.contrib.auth.models import User
from django.db import transaction
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
import jsonschema  # Using Draft-7
from camphoric import (
    accounts,
    contracts,
    invoices,
    models,
    pricing,
    roles,
    schema_checks,
)
from camphoric.templating.bulk import Criteria, expression_diagnostics
from camphoric.templating.urls import invoice_pay_url, register_url
from camphoric.templating.rules import compile_rules
from camphoric.templating.render import syntax_error


class ModelSerializer(BaseModelSerializer):
    '''
    DRF's, except that `deleted_at` is never written: deleting and restoring go
    through their own endpoints (SPEC DR-55). Nor is `version`: saving bumps it,
    and a client sends the one it read as `If-Match` (DR-109). And no record it
    resolves from what's sent may belong to an organization whose terms the
    user has yet to agree to (403; camphoric.contracts, DR-145).
    '''

    def run_validation(self, data=empty):
        value = super().run_validation(data)
        contracts.check_related(self.context.get('request'), value)
        return value

    def get_extra_kwargs(self):
        extra_kwargs = super().get_extra_kwargs()
        for name in ('deleted_at', 'version'):
            extra_kwargs[name] = {**extra_kwargs.get(name, {}), 'read_only': True}
        return extra_kwargs


def own_account_errors(request, field, account, organization_id):
    '''
    A sending account must be one of the record's organization's: the errors
    if it isn't. An account whose organization's terms the user has yet to
    agree to is that 403 first (DR-145), as any other reference is.
    '''
    if account is None or account.organization_id == organization_id:
        return {}
    contracts.check_related(request, {field: account})
    return {field: ['Choose one of the organization’s email accounts.']}


class OrganizationSerializer(ModelSerializer):
    class Meta:
        model = models.Organization
        fields = '__all__'


class EmailAccountSerializer(ModelSerializer):
    # 'set', 'unset', or 'unreadable' (stored, but the encryption key changed).
    password_status = SerializerMethodField()

    class Meta:
        model = models.EmailAccount
        fields = '__all__'
        extra_kwargs = {
            # Write-only; leaving it blank on an update keeps the stored password.
            'password': {'write_only': True, 'required': False, 'allow_blank': True},
        }

    # Where and as whom the account logs in. Changing any of them needs the
    # password again: otherwise the stored one would be sent to a server the
    # editor chose (SPEC DR-126).
    CONNECTION_FIELDS = ('host', 'port', 'username', 'security')

    def get_password_status(self, account):
        if account.password is None:
            return 'unreadable'
        return 'set' if account.password else 'unset'

    def validate(self, data):
        account = self.instance
        if account is not None and 'organization' in data \
                and data['organization'] != account.organization:
            # Its events and templates send through it as their organization's.
            raise ValidationError(
                {'organization': ["An email account can't be moved to another organization."]})
        if account is not None and account.password and not data.get('password'):
            if any(name in data and data[name] != getattr(account, name)
                   for name in self.CONNECTION_FIELDS):
                raise ValidationError({'password': (
                    'Enter the password again to change the server, port, security '
                    'or username.')})
        return data

    def update(self, instance, validated_data):
        if not validated_data.get('password'):
            validated_data.pop('password', None)
        return super().update(instance, validated_data)


class EmailMessageSerializer(ModelSerializer):
    '''A message in the email history, without its content.'''
    account_name = CharField(source='account.name', read_only=True, default=None)
    created_by_name = CharField(source='created_by.username', read_only=True, default=None)

    class Meta:
        model = models.EmailMessage
        exclude = ['text', 'html', 'dedupe_key', 'lease_until', 'unsubscribe_url',
                   'deleted_at']


class EmailMessageDetailSerializer(EmailMessageSerializer):
    '''A message with the content that was sent.'''
    class Meta(EmailMessageSerializer.Meta):
        exclude = ['dedupe_key', 'lease_until', 'unsubscribe_url', 'deleted_at']


class AwareDateTimeField(DateTimeField):
    '''
    A datetime that must give its offset (`…-08:00` or `…Z`). Without one,
    DRF would read it as UTC, and a time meant for camp would silently move.
    '''
    default_error_messages = {
        'naive': 'Datetime needs a UTC offset, e.g. 2026-12-13T14:00:00-08:00.',
    }

    def enforce_timezone(self, value):
        if timezone.is_naive(value):
            self.fail('naive')
        return super().enforce_timezone(value)


class EventSerializer(ModelSerializer):
    registration_start = AwareDateTimeField(allow_null=True, required=False)
    registration_end = AwareDateTimeField(allow_null=True, required=False)
    # Every type a payment can be recorded as, labelled (SPEC §9.7, DR-164).
    payment_type_choices = SerializerMethodField()

    class Meta:
        model = models.Event
        fields = '__all__'
        # Created with the event; edited as an email template.
        read_only_fields = ['confirmation_template', 'invoice_template']

    def validate_time_zone(self, name):
        if name not in zoneinfo.available_timezones():
            raise ValidationError(
                f'"{name}" isn\'t a time zone (use one like America/Los_Angeles).')
        return name

    def get_payment_type_choices(self, event):
        return event.payment_type_choices

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # As read leniently (DR-164): one saved through the Django admin may
        # not be what the events API would have taken.
        data['payment_types'] = models.own_payment_types(instance)
        return data

    def validate_payment_types(self, types):
        '''
        The event's own payment types (DR-164): a list of {value, label}, each
        value distinct and none a built-in type's (whatever its case), so a
        stored value always means one thing.
        '''
        if types is None:
            return []
        if not isinstance(types, list):
            raise ValidationError('A list of {"value": …, "label": …} objects.')
        built_in = {t.lower() for t in models.PaymentType.values}
        seen = set(built_in)
        cleaned = []
        for index, entry in enumerate(types):
            where = f'Payment type {index + 1}'
            if not isinstance(entry, dict) or set(entry) != {'value', 'label'}:
                raise ValidationError(f'{where}: an object with just "value" and "label".')
            value, label = entry['value'], entry['label']
            if not isinstance(value, str) or not value.strip():
                raise ValidationError(f'{where}: "value" is required.')
            if not isinstance(label, str) or not label.strip():
                raise ValidationError(f'{where}: "label" is required.')
            value, label = value.strip(), label.strip()
            if len(value) > 255:
                raise ValidationError(f'{where}: "value" is at most 255 characters.')
            if value.lower() in seen:
                kind = 'a built-in payment type' if value.lower() in built_in else 'listed twice'
                raise ValidationError(f'{where}: "{value}" is {kind}.')
            seen.add(value.lower())
            cleaned.append({'value': value, 'label': label})
        return cleaned

    def validate_cancellation_fee(self, logic):
        '''
        The cancellation fee offered when a camper is cancelled (DR-170):
        JsonLogic — an object, or a plain number — or null for none. What it
        works out to is checked when it's worked out, for a camper.
        '''
        if logic is None:
            return None
        if isinstance(logic, bool) or not isinstance(logic, (dict, int, float)):
            raise ValidationError('JsonLogic (an object, or a number), or null for none.')
        if isinstance(logic, (int, float)) and not math.isfinite(logic):
            raise ValidationError('A number, if it\'s one.')
        # One operator: a merge of two edits could otherwise leave two, and only
        # one would be worked out.
        if isinstance(logic, dict) and len(logic) != 1:
            raise ValidationError('JsonLogic has one operator at the top, e.g. {"*": […]}.')
        return logic

    def validate_camper_schema(self, schema):
        return validate_schema(schema, getattr(self.instance, 'camper_schema', None))

    def validate_payment_schema(self, schema):
        return validate_schema(schema, getattr(self.instance, 'payment_schema', None))

    def validate_registration_schema(self, schema):
        return validate_schema(schema, getattr(self.instance, 'registration_schema', None))

    def validate_lodging_schema(self, schema):
        return validate_schema(schema)

    def validate_registration_error_messages(self, messages):
        return validate_error_messages(messages)

    def validate_camper_pricing_logic(self, logic):
        return validate_pricing_logic(logic)

    def validate_registration_pricing_logic(self, logic):
        return validate_pricing_logic(logic)

    def validate_confirmation_page_template(self, template):
        '''The confirmation page is Jinja, rendered on the server: it must parse (DR-42).'''
        problem = syntax_error(template)
        if problem:
            raise ValidationError(f'Line {problem.line}: {problem.message}')
        return template

    PRICING_INPUTS = ('registration_schema', 'camper_schema',
                      'registration_pricing_logic', 'camper_pricing_logic')

    def validate(self, attrs):
        '''
        When the forms or the pricing change, every text or choice answer the
        pricing reads must be one each registration has (DR-106, #771). Only
        what this save brings in is refused: a problem already in the event
        doesn't hold up other edits, or a fix made one field at a time.
        '''
        attrs = super().validate(attrs)
        if 'email_account' in attrs or 'organization' in attrs:
            account = attrs.get('email_account', getattr(self.instance, 'email_account', None))
            organization = attrs.get('organization', getattr(self.instance, 'organization', None))
            errors = own_account_errors(self.context.get('request'), 'email_account', account,
                                        getattr(organization, 'pk', None))
            if errors:
                raise ValidationError(errors)
            if self.instance is not None and organization is not None \
                    and organization.pk != self.instance.organization_id:
                others = sorted({t.account.name for t in self.instance.email_templates
                                 .select_related('account').exclude(account=None)
                                 .exclude(account__organization=organization)})
                if others:
                    raise ValidationError({'organization': [
                        'Its emails send through this organization’s accounts ('
                        + ', '.join(others) + '): choose others for them first.']})
        if any(name in attrs for name in self.PRICING_INPUTS):
            stored = {name: getattr(self.instance, name, None) for name in self.PRICING_INPUTS}
            current = {**stored, **{name: attrs[name] for name in self.PRICING_INPUTS
                                    if name in attrs}}

            def check(fields):
                return schema_checks.pricing_input_problems(
                    fields['registration_schema'], fields['camper_schema'],
                    fields['registration_pricing_logic'], fields['camper_pricing_logic'])

            problems = schema_checks.new_problems(
                check(current), check(stored) if self.instance else {})
            if problems:
                raise ValidationError(problems)
        return attrs


class RegistrationListSerializer(ListSerializer):
    '''Works out every listed registration's ledger at once (two queries, not two each).'''

    def to_representation(self, data):
        items = list(data.all() if hasattr(data, 'all') else data)
        self.child.context['ledgers'] = invoices.ledgers(items)
        return super().to_representation(items)


# The registration's money, worked out from its price, invoices and payments
# (SPEC §9.7): read-only numbers.
LEDGER_FIELDS = ('total_owed', 'total_paid', 'balance', 'handling_charges', 'uninvoiced_balance')


class RegistrationSerializer(ModelSerializer):
    # A deleted promo code stays on the registrations that have it (SPEC DR-67).
    promo_code = PrimaryKeyRelatedField(
        queryset=models.PromoCode.all_objects.all(), allow_null=True, required=False)
    # The code itself, so its discount line can be labelled even once it's deleted.
    promo = SerializerMethodField()

    class Meta:
        model = models.Registration
        fields = '__all__'
        read_only_fields = ['completed_at', 'confirmation_sent_at', 'started_with_invitation']
        list_serializer_class = RegistrationListSerializer

    def to_representation(self, registration):
        data = super().to_representation(registration)
        ledger = (self.context.get('ledgers') or {}).get(registration.id) \
            or invoices.ledger(registration)
        data.update({name: float(getattr(ledger, name)) for name in LEDGER_FIELDS})
        return data

    def get_promo(self, registration):
        promo_code = registration.promo_code
        if promo_code is None:
            return None
        return {
            'id': promo_code.id,
            'code': promo_code.code,
            'label': promo_code.label,
            'scope': promo_code.scope,
            'deleted': promo_code.deleted_at is not None,
        }

    def validate_promo_code(self, promo_code):
        # A registrar may give any live code, usable by registrants or not.
        unchanged = self.instance is not None and promo_code is not None and (
            self.instance.promo_code_id == promo_code.id)
        if promo_code is not None and promo_code.deleted_at is not None and not unchanged:
            raise ValidationError('This promo code has been deleted.')
        return promo_code

    def validate(self, data):
        event = data.get('event') or getattr(self.instance, 'event', None)
        promo_code = data.get('promo_code')
        if promo_code is not None and event is not None and promo_code.event_id != event.id:
            raise ValidationError({'promo_code': 'This promo code is for another event.'})

        if self.partial and 'event' not in data:
            return data

        return validate_attributes(data, data['event'].registration_schema)


class RegistrationDraftSerializer(BaseModelSerializer):
    class Meta:
        model = models.RegistrationDraft
        # Whoever holds a draft's uuid can discard it, which not every role may.
        exclude = ['uuid']


class RegistrationTypeSerializer(ModelSerializer):
    class Meta:
        model = models.RegistrationType
        fields = '__all__'
        # Created with the type; edited as an email template.
        read_only_fields = ['invitation_template']


class EmailTemplateSerializer(ModelSerializer):
    class Meta:
        model = models.EmailTemplate
        fields = '__all__'

    def validate(self, data):
        errors = {}
        for name, field in (('subject', 'subject'), ('body', 'template')):
            if name in data:
                problem = syntax_error(data[name], field=field)
                if problem:
                    errors[name] = [f'Line {problem.line}: {problem.message}']
        purpose = data.get('purpose', getattr(self.instance, 'purpose', None))
        if purpose == models.EmailTemplatePurpose.GROUP:
            errors.update(self.audience_errors(data))
        instance = self.instance
        if instance is None and data.get('purpose') != models.EmailTemplatePurpose.GROUP:
            # The confirmation and invitations come with their event and types.
            errors['purpose'] = ['Only group email templates can be created.']
        if instance is not None:
            for name in ('purpose', 'event'):
                if name in data and data[name] != getattr(instance, name):
                    errors[name] = ["A template's purpose and event can't be changed."]
        event = data.get('event', getattr(instance, 'event', None))
        if event is not None:
            errors.update(own_account_errors(self.context.get('request'), 'account',
                                             data.get('account'), event.organization_id))
        if errors:
            raise ValidationError(errors)
        return data

    def audience_errors(self, data):
        '''A group email's recipient rules and expressions must make sense before it's saved.'''
        def current(name):
            return data[name] if name in data else getattr(self.instance, name, None)

        errors = {}
        _, problems = compile_rules(current('filter'))
        if problems:
            errors['filter'] = [p.message for p in problems]
        criteria = Criteria(
            recipient_filter=current('filter_expression') or '',
            address_expression=current('address_expression') or '',
            name_expression=current('name_expression') or '')
        for problem in expression_diagnostics(criteria):
            name = {'recipient_filter': 'filter_expression'}.get(problem.field, problem.field)
            errors[name] = [f'Line {problem.line}: {problem.message}' if problem.line
                            else problem.message]
        return errors


COUNT_FILTERS = {
    'total': {},
    'sent': {'status': models.EmailMessageStatus.SENT},
    'failed': {'status': models.EmailMessageStatus.FAILED},
    'cancelled': {'status': models.EmailMessageStatus.CANCELLED},
    'waiting': {'status__in': [models.EmailMessageStatus.QUEUED,
                               models.EmailMessageStatus.SENDING]},
}


class EmailUnsubscribeSerializer(ModelSerializer):
    '''An address unsubscribed from an event's group email (SPEC DR-48).'''
    created_by_name = CharField(source='created_by.username', read_only=True, default=None)

    class Meta:
        model = models.EmailUnsubscribe
        fields = ['id', 'event', 'email', 'source', 'created_by', 'created_by_name',
                  'created_at', 'version']
        read_only_fields = ['source', 'created_by', 'created_at']
        # The duplicate check is in validate, on the normalized address.
        validators = []

    def validate(self, data):
        data['email'] = data['email'].strip().lower()
        if models.EmailUnsubscribe.objects.filter(event=data['event'],
                                                  email=data['email']).exists():
            raise ValidationError({'email': ['This address is already unsubscribed.']})
        return data


class OrganizationEmailSerializer(ModelSerializer):
    '''An organization's email to past campers (SPEC §8.12, DR-182).'''

    class Meta:
        model = models.OrganizationEmail
        fields = '__all__'

    def validate(self, data):
        from camphoric.multi_event.email import filter_errors

        errors = {}
        for name, field in (('subject', 'subject'), ('body', 'template')):
            if name in data:
                problem = syntax_error(data[name], field=field)
                if problem:
                    errors[name] = [f'Line {problem.line}: {problem.message}']
        if 'filter' in data:
            errors.update(filter_errors(data['filter']))
        instance = self.instance
        organization = data.get('organization', getattr(instance, 'organization', None))
        if instance is not None and 'organization' in data \
                and data['organization'] != instance.organization:
            errors['organization'] = ["An email can't be moved to another organization."]
        account = data.get('account')
        if account is not None and account.organization_id != getattr(organization, 'pk', None):
            errors['account'] = ['Choose one of the organization’s email accounts.']
        if errors:
            raise ValidationError(errors)
        return data


class OrganizationUnsubscribeSerializer(ModelSerializer):
    '''An address unsubscribed from an organization's email to past campers (DR-182).'''
    created_by_name = CharField(source='created_by.username', read_only=True, default=None)

    class Meta:
        model = models.OrganizationUnsubscribe
        fields = ['id', 'organization', 'email', 'source', 'created_by', 'created_by_name',
                  'created_at', 'version']
        read_only_fields = ['source', 'created_by', 'created_at']
        # The duplicate check is in validate, on the normalized address.
        validators = []

    def validate(self, data):
        data['email'] = data['email'].strip().lower()
        if models.OrganizationUnsubscribe.objects.filter(
                organization=data['organization'], email=data['email']).exists():
            raise ValidationError({'email': ['This address is already unsubscribed.']})
        return data


class EmailBatchSerializer(ModelSerializer):
    '''One send of a group email, with its messages' counts.'''
    total = SerializerMethodField()
    sent = SerializerMethodField()
    failed = SerializerMethodField()
    cancelled = SerializerMethodField()
    waiting = SerializerMethodField()
    # scheduled | preparing | sending | done | cancelled (done: sending, nothing waiting).
    state = SerializerMethodField()
    created_by_name = CharField(source='created_by.username', read_only=True, default=None)

    class Meta:
        model = models.EmailBatch
        exclude = ['deleted_at']

    @staticmethod
    def _count(batch, name):
        # Annotated by batches.with_counts in lists; counted for a single batch.
        if hasattr(batch, name):
            return getattr(batch, name)
        return batch.messages.filter(**COUNT_FILTERS[name]).count()

    def get_total(self, batch):
        return self._count(batch, 'total')

    def get_sent(self, batch):
        return self._count(batch, 'sent')

    def get_failed(self, batch):
        return self._count(batch, 'failed')

    def get_cancelled(self, batch):
        return self._count(batch, 'cancelled')

    def get_waiting(self, batch):
        return self._count(batch, 'waiting')

    def get_state(self, batch):
        if batch.status == models.EmailBatchStatus.SENDING and not self.get_waiting(batch):
            return 'done'
        return {models.EmailBatchStatus.EXPANDING: 'preparing'}.get(batch.status, batch.status)


class PromoCodeSerializer(ModelSerializer):
    class Meta:
        model = models.PromoCode
        fields = '__all__'

    def validate_code(self, code):
        code = code.strip()
        if not code:
            raise ValidationError('This field may not be blank.')
        return code

    def validate(self, data):
        event = data.get('event') or getattr(self.instance, 'event', None)
        code = data.get('code')
        if code is not None and event is not None:
            others = models.PromoCode.objects.filter(event=event, code__iexact=code)
            if self.instance is not None:
                others = others.exclude(pk=self.instance.pk)
            if others.exists():
                raise ValidationError({'code': 'Another promo code already uses this code.'})
        # Checked when the code moves to another event too.
        excluded = data.get('excluded_registration_types')
        if excluded is None:
            excluded = self.instance.excluded_registration_types.all() \
                if self.instance is not None else []
        if event is not None and any(t.event_id != event.id for t in excluded):
            raise ValidationError(
                {'excluded_registration_types': 'Choose registration types of this event.'})
        return data


class CustomChargeTypeSerializer(ModelSerializer):
    '''
    A kind of custom charge (SPEC §8.8, DR-184). Templates and reports refer to
    one by `name`, so a new or changed name must be slug-like and no other of
    the event's types may have it; a name saved before the rule stays until
    it's changed. The cancellation-fee type is the server's (DR-170): its name
    can't change, and no other type may take it. A type stays with its event:
    its charges are of that event's registrations.
    '''
    NAME_PATTERN = re.compile(r'[a-z][a-z0-9_-]*')

    class Meta:
        model = models.CustomChargeType
        fields = '__all__'

    def validate(self, data):
        data = super().validate(data)
        instance = self.instance
        fee = models.CustomChargeType.CANCELLATION_FEE
        name = data.get('name', instance.name if instance else None)
        event = data.get('event', instance.event if instance else None)
        if instance is not None and event != instance.event:
            raise ValidationError({'event': 'A charge type can’t move to another event.'})
        if instance is not None and instance.name == fee and name != fee:
            raise ValidationError(
                {'name': 'This type records cancellation fees, so its name can’t change.'})
        if instance is not None and name == instance.name:
            return data
        if name == fee and not (instance is not None and instance.name == fee):
            raise ValidationError(
                {'name': f'“{fee}” is kept for the type cancellation fees are recorded as.'})
        if not self.NAME_PATTERN.fullmatch(name or ''):
            raise ValidationError({'name': (
                'Use lower-case letters, digits, hyphens and underscores, '
                'starting with a letter.')})
        others = models.CustomChargeType.objects.filter(
            event=event, name=name, deleted_at__isnull=True)
        if instance is not None:
            others = others.exclude(pk=instance.pk)
        if others.exists():
            raise ValidationError({'name': 'Another charge type of this event has this name.'})
        return data


class CancellationFeeSerializer(Serializer):
    '''The fee kept on cancelling a camper (SPEC DR-170): more than 0.'''
    amount = DecimalField(max_digits=7, decimal_places=2, min_value=Decimal('0.01'))
    notes = CharField(required=False, allow_blank=True, default='')


class CustomChargeSerializer(ModelSerializer):
    '''
    A camper's charge, or the registration's own (no camper; SPEC DR-170). For
    a camper's, the registration is the camper's. `cancelled_camper` is set only
    by cancelling a camper (CamperViewSet.cancel).
    '''
    registration = PrimaryKeyRelatedField(
        queryset=models.Registration.objects.all(), required=False)

    class Meta:
        model = models.CustomCharge
        fields = '__all__'
        read_only_fields = ['cancelled_camper']

    def validate(self, data):
        instance = self.instance
        camper = data['camper'] if 'camper' in data else getattr(instance, 'camper', None)
        registration = data.get('registration') or getattr(instance, 'registration', None)
        if camper is not None:
            if registration is not None and registration != camper.registration:
                raise ValidationError({'camper': 'That camper is on another registration.'})
            registration = camper.registration
        if registration is None:
            raise ValidationError({'registration': 'This field is required.'})
        if instance is not None and registration.pk != instance.registration_id:
            raise ValidationError(
                {'registration': 'A charge can’t move to another registration.'})
        charge_type = data.get('custom_charge_type') or getattr(
            instance, 'custom_charge_type', None)
        if charge_type is not None and charge_type.event_id != registration.event_id:
            raise ValidationError(
                {'custom_charge_type': 'Choose a charge type of this registration’s event.'})
        return {**data, 'registration': registration}


class PricingOverrideSerializer(ModelSerializer):
    '''
    A registrar's amount for one price line (SPEC DR-56). For a camper's line the
    registration is the camper's. `applied` says whether it's in effect: the event's
    pricing still has that line.
    '''
    registration = PrimaryKeyRelatedField(
        queryset=models.Registration.objects.all(), required=False)
    created_by_name = SerializerMethodField()
    applied = SerializerMethodField()

    class Meta:
        model = models.PricingOverride
        fields = ['id', 'registration', 'camper', 'var', 'amount', 'reason', 'created_by',
                  'created_by_name', 'applied', 'created_at', 'updated_at', 'version']
        read_only_fields = ['created_by', 'created_at', 'updated_at']
        # One per line is checked in validate(): DRF's own check would require
        # `registration` even for a camper's line.
        validators = []

    def get_created_by_name(self, override):
        user = override.created_by
        return (user.get_full_name() or user.username) if user else None

    def get_applied(self, override):
        return override.var in pricing.overridable_lines(
            override.registration.event, camper=override.camper_id is not None)

    def validate(self, data):
        instance = self.instance
        camper = data['camper'] if 'camper' in data else getattr(instance, 'camper', None)
        registration = data.get('registration') or getattr(instance, 'registration', None)
        if camper is not None:
            if registration is not None and registration != camper.registration:
                raise ValidationError({'camper': 'That camper is on another registration.'})
            registration = camper.registration
        if registration is None:
            raise ValidationError({'registration': 'This field is required.'})

        var = data.get('var', getattr(instance, 'var', None))
        if var == 'total':
            raise ValidationError(
                {'var': 'The total can’t be overridden; override one of its lines.'})
        if var not in pricing.overridable_lines(registration.event, camper=camper is not None):
            raise ValidationError({'var': f'This event’s pricing has no “{var}” line here.'})
        same_line = models.PricingOverride.objects.filter(
            registration=registration, camper=camper, var=var)
        if instance is not None:
            same_line = same_line.exclude(pk=instance.pk)
        if same_line.exists():
            raise ValidationError({'var': 'This line already has an override; change that one.'})
        return {**data, 'registration': registration}


class OrganizationReportSerializer(ModelSerializer):
    class Meta:
        model = models.OrganizationReport
        fields = '__all__'

    def validate_output(self, value):
        if value == models.ReportOutputType.HANDLEBARS:
            raise ValidationError('Multi-event reports are Jinja templates rendered on the '
                                  'server, not Handlebars.')
        return value

    def validate_organization(self, value):
        # A report stays with the organization it was made for.
        if self.instance is not None and value != self.instance.organization:
            raise ValidationError("A report can't be moved to another organization.")
        return value


class ReportSerializer(ModelSerializer):
    class Meta:
        model = models.Report
        fields = '__all__'

    def validate(self, data):
        output = data.get('output', getattr(self.instance, 'output', None))
        source = data.get('variables_source', getattr(self.instance, 'variables_source', None))
        if output == models.ReportOutputType.HANDLEBARS \
                and source == models.ReportVariablesSource.SERVER:
            raise ValidationError({
                'variables_source': 'Handlebars reports render in the browser, so they can '
                                    "only use the client's variables.",
            })
        return data


class InvitationSerializer(ModelSerializer):
    # The latest invitation email's delivery: its status and error (null: never sent).
    email = SerializerMethodField()
    # A registration completed with it: only the first is, so it can't be used again (#803).
    redeemed = SerializerMethodField()
    # Redeemed by a registration that's since been deleted (it still counts as redeemed).
    registration_deleted = SerializerMethodField()
    # The registration page with this invitation's code, for an organizer to copy
    # (to register someone themselves, or send it another way).
    register_link = SerializerMethodField()

    class Meta:
        model = models.Invitation
        fields = '__all__'

    def get_register_link(self, invitation):
        registration_type = invitation.registration_type
        if registration_type is None:
            return ''
        return register_url(registration_type.event_id, invitation, self.context.get('request'))

    def get_redeemed(self, invitation):
        # The list annotates it (InvitationViewSet); a record just saved isn't.
        if hasattr(invitation, 'redeemed'):
            return invitation.redeemed
        return invitation.is_redeemed()

    def get_registration_deleted(self, invitation):
        registration = invitation.registration
        return registration is not None and registration.deleted_at is not None

    def get_email(self, invitation):
        message = (models.EmailMessage.objects.filter(invitation=invitation)
                   .order_by('-created_at', '-id').first())
        if message is None:
            return None
        return {'id': message.id, 'status': message.status, 'error': message.last_error,
                'queued_at': message.created_at, 'sent_at': message.sent_at}


class LodgingSerializer(ModelSerializer):
    class Meta:
        model = models.Lodging
        fields = '__all__'


class CamperSerializer(ModelSerializer):
    class Meta:
        model = models.Camper
        fields = '__all__'
        # Linked only in multi-event reports (camphoric.multi_event, DR-177).
        read_only_fields = ['person']

    def validate(self, data):
        if self.partial and 'registration' not in data:
            return data

        event = data['registration'].event
        return validate_attributes(data, camper_schema_with_definitions(event))


def camper_schema_with_definitions(event):
    '''
    The camper schema, able to resolve its `$ref`s: they point at the registration
    schema's shared definitions (the registration form validates campers inside it).
    '''
    camper_schema = event.camper_schema or {}
    definitions = {
        **(event.registration_schema or {}).get('definitions', {}),
        **camper_schema.get('definitions', {}),
    }
    return {**camper_schema, 'definitions': definitions} if definitions else camper_schema


class DepositSerializer(ModelSerializer):
    class Meta:
        model = models.Deposit
        fields = '__all__'


class InvoiceSerializer(ModelSerializer):
    '''
    An invoice (SPEC §9.7): what it asks, what's been paid on it, and its status,
    worked out from its payments. Any role reads it, notes included; Registrars
    and Admins change its description, amount, handling fee, memo, notes and
    due date. Its link code is never shown here.
    '''
    total = DecimalField(max_digits=9, decimal_places=2, read_only=True)
    amount_paid = DecimalField(max_digits=9, decimal_places=2, read_only=True)
    amount_due = DecimalField(max_digits=9, decimal_places=2, read_only=True)
    overpaid = DecimalField(max_digits=9, decimal_places=2, read_only=True)
    status = CharField(read_only=True)
    payments = PrimaryKeyRelatedField(many=True, read_only=True)
    created_by_name = SerializerMethodField()
    # Its pay page (DR-95); the link code itself is never shown on its own.
    pay_url = SerializerMethodField()
    # PayPal captured its pending order and is still processing it (#767); and
    # has been for longer than the worker asks about it.
    paypal_capture_pending = SerializerMethodField()
    paypal_capture_lapsed = SerializerMethodField()
    # PayPal may yet record a payment on it (that one, or a capture still
    # being confirmed): no other payment, no change to what it asks, no cancel
    # or delete; and the order "Check PayPal order" asks about.
    paypal_capture_held = SerializerMethodField()
    paypal_order_to_check = SerializerMethodField()

    class Meta:
        model = models.Invoice
        # A PayPal capture not yet settled, and its order's fee, are the payment
        # flow's bookkeeping (#804, #767).
        exclude = ['token', 'paypal_capture_order_id', 'paypal_capture_started_at',
                   'paypal_capture_pending_at', 'paypal_order_fee']
        read_only_fields = ['origin', 'payment_type', 'pending_paypal_order_id',
                            'organizer_changed_at', 'cancelled_at', 'cancel_reason',
                            'created_by', 'created_at', 'updated_at']

    def get_pay_url(self, invoice):
        return invoice_pay_url(invoice.token, self.context.get('request'))

    def get_paypal_capture_pending(self, invoice):
        return invoices.capture_processing(invoice)

    def get_paypal_capture_lapsed(self, invoice):
        return invoices.capture_watch_lapsed(invoice)

    def get_paypal_capture_held(self, invoice):
        return invoices.capture_unsettled(invoice)

    def get_paypal_order_to_check(self, invoice):
        return invoices.order_to_check(invoice)

    def validate_registration(self, registration):
        if self.instance is not None and registration != self.instance.registration:
            raise ValidationError('An invoice can\'t move to another registration.')
        return registration

    def get_created_by_name(self, invoice):
        user = invoice.created_by
        return (user.get_full_name() or user.username) if user else None

    def validate_amount(self, amount):
        if amount < 0:
            raise ValidationError('An invoice can\'t ask for less than nothing.')
        return amount

    def validate_handling(self, handling):
        if handling < 0:
            raise ValidationError('The handling fee can\'t be negative.')
        return handling


class PaymentSerializer(ModelSerializer):
    '''
    A payment, or a refund (a negative amount, SPEC DR-94). Every payment
    belongs to an invoice (DR-87): given none, it goes on the registration's
    oldest invoice with money due, or a new "Payment received" invoice
    (`new_invoice` asks for that directly). A refund names the payment it
    gives money back from, or at least its invoice.
    '''
    registration = PrimaryKeyRelatedField(
        queryset=models.Registration.objects.all(), required=False)
    invoice = PrimaryKeyRelatedField(queryset=models.Invoice.objects.all(), required=False)
    refund_of = PrimaryKeyRelatedField(
        queryset=models.Payment.objects.all(), required=False, allow_null=True)
    new_invoice = BooleanField(write_only=True, required=False, default=False)
    refunded = SerializerMethodField()
    paypal_refundable = SerializerMethodField()
    # The last day PayPal can refund it (SPEC DR-172); none for a payment it can't.
    paypal_refund_until = SerializerMethodField()

    class Meta:
        model = models.Payment
        fields = '__all__'
        read_only_fields = ['paypal_response', 'paypal_transaction_id', 'refund_request_id']

    def get_refunded(self, payment):
        if payment.amount <= 0:
            return '0.00'
        return f'{invoices.money(payment.amount) - invoices.refundable(payment):.2f}'

    def get_paypal_refundable(self, payment):
        return invoices.paypal_refundable(payment)

    def get_paypal_refund_until(self, payment):
        until = invoices.paypal_refund_until(payment)
        return until.isoformat() if until is not None else None

    def validate(self, data):
        instance = self.instance
        current = (lambda name: data[name] if name in data else getattr(instance, name, None))
        amount = invoices.money(current('amount'))
        invoice = current('invoice')
        refund_of = current('refund_of')
        registration = (data.get('registration') or (invoice.registration if invoice else None)
                        or (refund_of.registration if refund_of else None)
                        or getattr(instance, 'registration', None))
        if registration is None:
            raise ValidationError({'registration': 'This field is required.'})
        if invoice is not None and invoice.registration_id != registration.id:
            raise ValidationError({'invoice': 'That invoice is on another registration.'})

        if refund_of is not None:
            # Held until the write commits, so a refund through PayPal can't
            # land between this check of what's left and the save (#767).
            refund_of = invoices.lock_payment(refund_of)
            if amount >= 0:
                raise ValidationError({'amount': 'A refund\'s amount is negative.'})
            if refund_of.amount <= 0:
                raise ValidationError({'refund_of': 'Only a payment can be refunded.'})
            if refund_of.registration_id != registration.id:
                raise ValidationError({'refund_of': 'That payment is on another registration.'})
            if invoice is None:
                invoice = refund_of.invoice
            elif invoice.id != refund_of.invoice_id:
                raise ValidationError(
                    {'invoice': 'A refund goes on the invoice of the payment it refunds.'})
            limit = invoices.refundable(refund_of)
            if instance is not None and instance.refund_of_id == refund_of.id:
                limit -= invoices.money(instance.amount)
            if -amount > limit:
                raise ValidationError(
                    {'amount': f'You can refund up to ${limit:.2f} of that payment.'})
        if instance is not None:
            self.validate_edit(instance, data, amount)
        payment_type = data.get('payment_type')
        if payment_type is None and instance is not None \
                and instance.registration.event_id != registration.event_id:
            # Moved to another event's registration: what it has must suit that event too.
            payment_type = instance.payment_type
        self.validate_type(payment_type, registration.event, instance, refund_of)
        if amount < 0 and invoice is None:
            raise ValidationError({'invoice': 'A refund must name its invoice.'})
        moving_to = invoice is not None and (instance is None or instance.invoice_id != invoice.id)
        if moving_to and invoice.cancelled_at is not None:
            raise ValidationError({'invoice': 'That invoice is cancelled.'})
        # A payment onto the invoice, or more on one already there.
        adds = amount > 0 and (moving_to or (
            instance is not None and amount > invoices.money(instance.amount)))
        if invoice is not None and adds:
            # Its PayPal payment is recorded as what it asked then (#767);
            # looked at with the invoice held, so a capture can't mark it
            # meanwhile.
            held = invoices.locked_invoice(invoice)
            if invoices.capture_unsettled(held):
                raise Conflict(invoices.held_message(
                    held, 'no more can be recorded on it by hand'))

        if not self.partial or 'attributes' in data:
            validate_attributes({'attributes': data.get('attributes')},
                                registration.event.payment_schema)
        data['registration'] = registration
        if invoice is not None:
            data['invoice'] = invoice
        return data

    @staticmethod
    def validate_type(payment_type, event, payment, refund_of):
        '''
        A payment is recorded as a built-in type or one of its event's own
        (SPEC §9.7, DR-164). One the event has since dropped stays allowed
        where it's already in use: unchanged on an edit that keeps the payment
        in its event (the edit form sends every field back), or on a refund of
        a payment recorded as it.
        '''
        if payment_type is None or event.accepts_payment_type(payment_type):
            return
        if payment is not None and payment_type == payment.payment_type \
                and payment.registration.event_id == event.id:
            return
        if refund_of is not None and payment_type == refund_of.payment_type:
            return
        raise ValidationError(
            {'payment_type': f'"{payment_type}" isn\'t one of this event\'s payment types.'})

    @staticmethod
    def validate_edit(payment, data, amount):
        '''
        An edit can't contradict what has already happened to the payment
        (#767): it can't be for less than its refunds have given back, nor
        leave them on another invoice; a refund stays tied to the payment it
        refunds; and what PayPal recorded (a capture or a refund) keeps PayPal's
        amount and stays a PayPal or card payment, so it stays refundable
        through PayPal. The edit form sends every field back, so only a change
        is refused. The payment's row is already held (the version check takes
        it), so a refund through PayPal can't land while this checks.
        '''
        refunded = invoices.refunded(payment)
        if refunded > 0 and amount < refunded:
            raise ValidationError({'amount': f'${refunded:.2f} of this payment has been '
                                             'refunded; it can\'t be for less than that.'})
        if refunded > 0 and data.get('invoice', payment.invoice) != payment.invoice:
            raise ValidationError({'invoice': 'This payment has been refunded; its refunds '
                                              'keep it on its invoice.'})
        if payment.refund_of_id is not None \
                and data.get('refund_of', payment.refund_of) != payment.refund_of:
            raise ValidationError({'refund_of': 'A refund stays with the payment it refunds.'})
        if not invoices.capture_id_of(payment):  # its capture id, or a refund's id
            return
        if 'amount' in data and amount != invoices.money(payment.amount):
            raise ValidationError({'amount': 'This amount is what PayPal recorded; it can\'t '
                                             'be changed here.'})
        # PayPal or Card may be corrected (PayPal can report a card as PayPal, #758).
        if payment.payment_type in invoices.ONLINE_TYPES \
                and data.get('payment_type', payment.payment_type) not in invoices.ONLINE_TYPES:
            raise ValidationError({'payment_type': 'PayPal recorded this; it stays a PayPal or '
                                                   'card payment.'})

    def create(self, validated_data):
        new_invoice = validated_data.pop('new_invoice', False)
        with transaction.atomic():
            if validated_data.get('invoice') is None:
                request = self.context.get('request')
                validated_data['invoice'] = invoices.invoice_for_payment(
                    validated_data['registration'], validated_data.get('amount'),
                    validated_data.get('payment_type', models.PaymentType.CHECK),
                    new_invoice=new_invoice, user=getattr(request, 'user', None))
            payment = super().create(validated_data)
            invoices.match_received_invoice(payment.invoice)
        return payment

    def update(self, instance, validated_data):
        validated_data.pop('new_invoice', None)
        with transaction.atomic():
            old_invoice = instance.invoice
            payment = super().update(instance, validated_data)
            invoices.match_received_invoice(old_invoice)
            if payment.invoice_id != old_invoice.id:
                invoices.match_received_invoice(payment.invoice)
        return payment


class CurrentUserSerializer(ModelSerializer):
    '''The signed-in user (GET /api/user), with their Camphoric permission group.'''
    role = SerializerMethodField()

    must_change_password = SerializerMethodField()
    # The organizations whose latest contract they have yet to agree to (DR-145).
    pending_contract_organizations = SerializerMethodField()
    # The most days a personal access token may last here; null: no cap, and one may
    # never expire (camphoric.api_tokens, DR-158).
    api_token_max_days = SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'is_staff',
                  'is_superuser', 'is_active', 'last_login', 'date_joined', 'role',
                  'must_change_password', 'pending_contract_organizations',
                  'api_token_max_days']

    def get_role(self, user):
        return roles.role_of(user)

    def get_must_change_password(self, user):
        return accounts.must_change_password(user)

    def get_pending_contract_organizations(self, user):
        return contracts.pending_organization_ids(user)

    def get_api_token_max_days(self, user):
        return settings.CAMPHORIC_API_TOKEN_MAX_DAYS


class EditLeaseSerializer(ModelSerializer):
    '''Who is editing a record, since when, and until when unless renewed (DR-110).'''
    model = SerializerMethodField()
    holder = SerializerMethodField()

    class Meta:
        model = models.EditLease
        fields = ['id', 'model', 'object_id', 'event', 'holder', 'client_id', 'acquired_at',
                  'expires_at']

    def get_model(self, lease):
        return lease.content_type.model

    def get_holder(self, lease):
        return {'id': lease.user_id, 'name': lease.user.get_full_name() or lease.user.username}


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_code = 'conflict'


def password_problems(password, user):
    '''Django's password validators' messages for `password`, or [] if it's fine.'''
    try:
        validate_password(password, user)
    except DjangoValidationError as error:
        return list(error.messages)
    return []


class ManagedUserSerializer(ModelSerializer):
    '''
    A user as Admins manage them (/api/users/, SPEC DR-50, DR-52): their
    Camphoric permission group (`role`) and, for superusers only, their Django
    access. Group membership and Django's flags can't be written directly.

    Guard rails: nobody changes their own role or Django access, or deactivates
    themselves (so there's always an active Admin). A superuser is always an
    Admin; to change their group, change their Django access first.
    '''
    role = ChoiceField(choices=roles.ROLES, allow_null=True, required=False)
    django_access = ChoiceField(choices=roles.DJANGO_ACCESS, required=False)
    has_password = SerializerMethodField()
    # Creating: email a set-password link (the default), or — superusers only —
    # set a password now, to be changed at the next sign-in if `require_change`.
    send_password_link = BooleanField(write_only=True, required=False, default=True)
    password = CharField(write_only=True, required=False, trim_whitespace=False)
    require_change = BooleanField(write_only=True, required=False, default=True)

    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'role',
                  'django_access', 'is_active', 'last_login', 'date_joined', 'has_password',
                  'send_password_link', 'password', 'require_change']
        read_only_fields = ['last_login', 'date_joined']
        extra_kwargs = {'email': {'required': True, 'allow_blank': False}}

    @property
    def _actor(self):
        return self.context['request'].user

    def get_has_password(self, user):
        return user.has_usable_password()

    def to_representation(self, user):
        data = super().to_representation(user)
        data['role'] = roles.assigned_role(user)
        if self._actor.is_superuser:
            data['django_access'] = roles.django_access_of(user)
        else:
            data.pop('django_access', None)
        return data

    def validate_email(self, value):
        value = value.strip()
        others = User.objects.filter(email__iexact=value)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise ValidationError('Another user already has this email address.')
        return value

    def validate(self, attrs):
        if not self._actor.is_superuser:
            # Only superusers see or change Django access and set passwords.
            for name in ('django_access', 'password', 'require_change'):
                attrs.pop(name, None)
        user = self.instance
        if user is None:
            if 'role' not in attrs:
                raise ValidationError({'role': ['Choose a Camphoric permission group.']})
            password = attrs.get('password')
            if password:
                candidate = User(username=attrs.get('username', ''), email=attrs.get('email', ''),
                                 first_name=attrs.get('first_name', ''),
                                 last_name=attrs.get('last_name', ''))
                problems = password_problems(password, candidate)
                if problems:
                    raise ValidationError({'password': problems})
            return attrs

        # Passwords are set with the set-password action, not by editing.
        for name in ('password', 'require_change', 'send_password_link'):
            attrs.pop(name, None)
        if user.pk == self._actor.pk:
            if 'role' in attrs and attrs['role'] != roles.assigned_role(user):
                raise Conflict('You can\'t change your own Camphoric permission group.')
            if 'django_access' in attrs and attrs['django_access'] != roles.django_access_of(user):
                raise Conflict('You can\'t change your own Django access.')
            if attrs.get('is_active') is False:
                raise Conflict('You can\'t deactivate your own account.')
        access = attrs.get('django_access', roles.django_access_of(user))
        if access == roles.SUPERUSER and attrs.get('role', roles.ADMIN) != roles.ADMIN:
            raise ValidationError({'role': [
                'A superuser is always an Admin; change their Django access first.']})
        return attrs

    def create(self, validated_data):
        role = validated_data.pop('role')
        access = validated_data.pop('django_access', roles.REGULAR)
        password = validated_data.pop('password', None)
        require_change = validated_data.pop('require_change', True)
        send_link = validated_data.pop('send_password_link', True)
        username = validated_data.pop('username')
        user = User.objects.create_user(username, password=None, **validated_data)
        roles.set_role(user, role)
        if access != roles.REGULAR:
            roles.set_django_access(user, access)
        if password:
            accounts.set_password(user, password, must_change=require_change)
        # The view emails the link once the user exists.
        user._send_password_link = bool(send_link and not password)
        return user

    def update(self, user, validated_data):
        role_given = 'role' in validated_data
        role = validated_data.pop('role', None)
        access = validated_data.pop('django_access', None)
        user = super().update(user, validated_data)
        if access is not None and access != roles.django_access_of(user):
            roles.set_django_access(user, access)
        if role_given and not user.is_superuser:
            roles.set_role(user, role)
        return user


def validate_schema(schema, stored=None):
    '''
    A well-formed JSON Schema, with no default outside its field's choices
    that `stored` (the schema it replaces) didn't already have: the form shows
    one as blank (DR-106, #771).
    '''
    try:
        jsonschema.Draft7Validator.check_schema(schema)
    except jsonschema.exceptions.SchemaError as e:
        raise ValidationError(e.message)
    before = schema_checks.default_problems(stored) if stored else []
    problems = [p for p in schema_checks.default_problems(schema) if p not in before]
    if problems:
        raise ValidationError(problems)
    return schema


def validate_pricing_logic(logic):
    '''
    Check the shape of Event.camper_pricing_logic / registration_pricing_logic:
    a list of { "var", "exp" } components, one of them the `total` (SPEC DR-69),
    which pricing, promo codes, payments and reports all rely on.
    '''
    if not isinstance(logic, list):
        raise ValidationError('must be a list of { "var", "exp" } components')
    for component in logic:
        if not isinstance(component, dict) or not isinstance(component.get('var'), str) \
                or 'exp' not in component:
            raise ValidationError('each component must be an object with a "var" and an "exp"')
    if not any(component['var'] == 'total' for component in logic):
        raise ValidationError('must have a component whose "var" is "total"')
    return logic


def validate_error_messages(messages):
    '''
    Check the shape of Event.registration_error_messages:
    { field path: { validation keyword: message } }, all non-empty strings.
    The messages are Handlebars templates; their syntax is checked by the
    client, which falls back to a built-in message if one fails to render.
    '''
    if messages is None:
        return {}
    if not isinstance(messages, dict):
        raise ValidationError(
            'must be an object mapping field paths to '
            '{ validation keyword: message } objects')
    for path, rules in messages.items():
        if not isinstance(path, str) or not path.strip():
            raise ValidationError('field paths must be non-empty strings')
        if not isinstance(rules, dict):
            raise ValidationError(
                f"'{path}' must map validation keywords to messages")
        for keyword, message in rules.items():
            if not isinstance(keyword, str) or not keyword.strip():
                raise ValidationError(
                    f"'{path}': validation keywords must be non-empty strings")
            if not isinstance(message, str) or not message.strip():
                raise ValidationError(
                    f"'{path}' / '{keyword}': the message must be a non-empty string")
    return messages


def validate_attributes(data, schema):
    decoded_json = data.get('attributes')
    try:
        # Draft 7, as the forms validate in the browser (see
        # RegisterView.validate_form_data).
        jsonschema.Draft7Validator(schema).validate(decoded_json)
    except jsonschema.exceptions.ValidationError as e:
        raise ValidationError({'attributes': e.message})
    return data


# --- Contracts (SPEC §5, §6; DR-145) --------------------------------------------------

class ContractSerializer(ModelSerializer):
    '''
    A contract version: its text, one Markdown document (DR-153). Creating one
    starts the organization's draft (from its latest version's text); only a
    draft's `body` can be changed.
    '''
    # Kept as typed, so what's saved is what the editor holds.
    body = CharField(allow_blank=True, trim_whitespace=False, required=False)
    published_by_name = SerializerMethodField()
    agreement_count = SerializerMethodField()

    class Meta:
        model = models.Contract
        fields = ['id', 'organization', 'number', 'content_sha256', 'published_at',
                  'published_by', 'published_by_name', 'agreement_count', 'body',
                  'created_at', 'updated_at', 'version']
        read_only_fields = ['number', 'content_sha256', 'published_at', 'published_by',
                            'created_at', 'updated_at']

    def get_published_by_name(self, contract):
        user = contract.published_by
        if user is None:
            return None
        return ' '.join(p for p in (user.first_name, user.last_name) if p) or user.username

    def get_agreement_count(self, contract):
        return contract.agreements.count()

    def validate(self, attrs):
        # A page from before DR-153 would otherwise save nothing and be told it had.
        if isinstance(self.initial_data, dict) and 'sections' in self.initial_data:
            raise ValidationError({'sections': 'A version is one text now: send `body`. '
                                               'Reload the page.'})
        return attrs

    def validate_organization(self, organization):
        if self.instance is not None and organization.pk != self.instance.organization_id:
            raise ValidationError('A version stays with its organization.')
        return organization

    def create(self, validated_data):
        try:
            draft = contracts.start_draft(validated_data['organization'])
        except contracts.ContractError as error:
            raise Conflict(str(error))
        if 'body' in validated_data:
            draft.body = validated_data['body']
            draft.save()
        return draft

    def update(self, instance, validated_data):
        if instance.is_published:
            raise Conflict('A published version can\'t change. Start a new draft instead.')
        with transaction.atomic():
            if 'body' in validated_data:
                instance.body = validated_data['body']
            # A save, so the draft's `version` counts the edit (DR-109).
            instance.save()
        return instance


class PublishedContractSerializer(ModelSerializer):
    '''The latest published version, as someone asked to agree to it reads it.'''
    organization_name = CharField(source='organization.name', read_only=True)

    class Meta:
        model = models.Contract
        fields = ['id', 'organization', 'organization_name', 'number', 'content_sha256',
                  'published_at', 'body']


class ContractAgreementSerializer(ModelSerializer):
    '''Who agreed to a version, and what shows they did.'''
    contract_number = IntegerField(source='contract.number', read_only=True)

    class Meta:
        model = models.ContractAgreement
        fields = ['id', 'organization', 'contract', 'contract_number', 'user', 'agreed_at',
                  'username', 'email', 'full_name', 'ip_address', 'user_agent',
                  'content_sha256', 'assent_text', 'app_version']
        read_only_fields = fields
