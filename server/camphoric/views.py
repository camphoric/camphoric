import copy
import decimal
from dataclasses import asdict
from datetime import timedelta
from functools import partial
import hashlib
import json
import logging
import re
import traceback
from urllib.parse import quote
import uuid

from dateutil.relativedelta import relativedelta
from deepmerge import always_merger
from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.models import User
from django.db import IntegrityError, transaction
from django.db.models import Count, Exists, F, OuterRef, Q
from django.db.models.functions import Lower
from django.core import signing
from django.core.handlers.asgi import ASGIRequest
from django.http import Http404, HttpResponseRedirect, JsonResponse, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.decorators import method_decorator
from django.utils.http import content_disposition_header
from django.views import View
from django.views.decorators.csrf import csrf_exempt, csrf_protect, ensure_csrf_cookie

import jsonschema
from rest_framework import mixins, permissions, status
from rest_framework.exceptions import APIException, NotFound, Throttled
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.renderers import JSONRenderer
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle, SimpleRateThrottle
from rest_framework.serializers import ValidationError
from rest_framework.views import APIView
from rest_framework.mixins import ListModelMixin
from rest_framework.viewsets import GenericViewSet, ModelViewSet, ReadOnlyModelViewSet

from camphoric import (
    accounts,
    api_token_views,
    api_tokens,
    audit,
    confirmations,
    contracts,
    deletes,
    email_address,
    event_export,
    filters,
    invoices,
    leases,
    live,
    models,
    oauth_views,
    payments_attention,
    payments_totals,
    pricing,
    roles,
    serializers,
    tracked,
)
from camphoric.lodging import LodgingTree, get_lodging_schema, registration_lodging_problem
from camphoric.mail import batches, outbox, unsubscribe
from camphoric.permissions import (
    AdminOnly, AdminWrites, AnyRole, IsAdmin, IsSuperuser, WritersOnly)
from camphoric.templating import bulk, deadline, rules
from camphoric.templating.contexts import report_context
from camphoric.templating.emails import render_invitation_email, render_invoice_email
from camphoric.templating.pages import (
    FALLBACK_PAGE, page_failure_report, render_confirmation_page)
from camphoric.templating.env import LEGACY_REPORT_ENV
from camphoric.templating.graph import build_event_graph
from camphoric.templating.filters import guard_csv_formulas
from camphoric.templating.render import REPORT_LIMITS, render_template, report_format
from camphoric.templating.urls import public_base
from camphoric.throttles import LOGIN_THROTTLES


logger = logging.getLogger(__name__)


class SetCSRFCookieView(APIView):
    '''
    This endpoint sets the 'csrftoken' cookie, required for session-cookie-based
    authentication. Include the value of this cookie in the X-CSRFToken header
    for authenticated POST, PUT, PATCH, and DELETE requests, as well as
    /api/login requests.

    See also:
    - https://docs.djangoproject.com/en/3.2/ref/csrf/#ajax
    - https://www.django-rest-framework.org/api-guide/authentication/#sessionauthentication
    - https://yoongkang.com/blog/cookie-based-authentication-spa-django/
    '''
    permission_classes = [permissions.AllowAny]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        return Response({'detail': 'CSRF cookie set'})


# By default, Django REST Framework requires CSRF tokens for authenticated
# views only, so we need to explicitly add CSRF protection for the login
# endpoint. It's checked before the throttles, so a refused POST isn't counted.
@method_decorator(csrf_protect, name='dispatch')
class LoginView(APIView):
    '''
    Log in with session-cookie-based authentication. Requires a CSRF token. The
    request body should be JSON like:

        {"username": "myname", "password": "mypassword"}

    Throttled (camphoric.throttles): 429 once the client's address has used up
    the `login` rate, or the username its `login_username` rate of failures.

    See also:
    - https://docs.djangoproject.com/en/3.2/topics/auth/default/#django.contrib.auth.login
    - https://www.django-rest-framework.org/api-guide/authentication/#sessionauthentication
    '''

    parser_classes = [JSONParser]
    permission_classes = [permissions.AllowAny]
    throttle_classes = LOGIN_THROTTLES

    def post(self, request, format=None):
        user = authenticate(
            request,
            username=request.data.get('username'),
            password=request.data.get('password'))
        if user is not None:
            login(request, user)
            return Response(serializers.CurrentUserSerializer(user).data)

        return Response({'detail': 'Login failed'}, status=400)


class RetiredTokenAuthView(APIView):
    '''
    /api-token-auth/, where scripts used to sign in with a password: gone (410),
    saying how to get a personal access token instead (DR-157). It reads no
    credentials, so it never checks a password.
    '''
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def _gone(self, request, *args, **kwargs):
        return Response({'detail': api_tokens.RETIRED_TOKENS}, status=status.HTTP_410_GONE)

    get = post = put = patch = delete = _gone


class LogoutView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        logout(request)

        return Response({'email': 'none', 'loggedIn': False})


class UserView(APIView):
    '''Who's signed in, with their Camphoric permission group (`role`; null for none).'''
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response(serializers.CurrentUserSerializer(request.user).data)


class VersionView(APIView):
    '''The release this server runs (`CAMPHORIC_VERSION`), or null when it isn't one.'''

    def get(self, request):
        return Response({'version': settings.CAMPHORIC_VERSION or None})


class PlannedDeleteMixin:
    '''
    Deletes go by a plan (camphoric.deletes, SPEC DR-54): `GET …/{id}/delete-preview/`
    shows what a delete would do, and DELETE does it — or answers 409 with what's in
    the way. A view adds its own rules as `delete_checks`, and sets
    `delete_permission_classes` when deleting needs more than writing does. The
    preview asks the same permission as the delete.
    '''
    delete_permission_classes = None

    def get_permissions(self):
        if self.action in ('destroy', 'delete_preview') and self.delete_permission_classes:
            return [permission() for permission in self.delete_permission_classes]
        if self.action == 'delete_preview':
            return [WritersOnly()]
        return super().get_permissions()

    def delete_checks(self):
        return ()

    def delete_plan(self, instance):
        return deletes.plan(instance, self.delete_checks())

    def destroy(self, request, *args, **kwargs):
        self.delete_plan(self.get_object()).carry_out()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path='delete-preview')
    def delete_preview(self, request, pk=None):
        return Response(self.delete_plan(self.get_object()).preview())


ANY_VERSION = object()


def if_match_versions(request):
    '''
    The versions a request's `If-Match` names: None without the header,
    ANY_VERSION for `*`, else a set (empty when no tag is a version). Accepts
    `"42"`, `W/"42"` and a bare `42`.
    '''
    header = request.headers.get('If-Match')
    if header is None:
        return None
    tags = [tag.strip() for tag in header.split(',') if tag.strip()]
    if '*' in tags:
        return ANY_VERSION
    versions = set()
    for tag in tags:
        tag = tag.removeprefix('W/').strip('"')
        if tag.isdigit():
            versions.add(int(tag))
    return versions


def lock_registration_first(instance):
    '''
    Lock the registration a camper, charge or override prices into, before the
    record itself. Saving any of them reprices the whole registration, writing
    its campers and itself; taking the registration first, as every such write
    does, keeps two at once from each holding a row the other needs (DR-109).
    An invoice too: the payment step, a capture and "Check PayPal order" take
    the registration and then the invoice (#819, #767). (A payment's edit
    takes the payment first, as a refund through PayPal does.) And an
    invitation: deleting one clears it from the registrations started with it,
    and completing one of those takes the registration and then the invitation
    (#803).
    '''
    registrations = models.Registration.all_objects
    if isinstance(instance, (models.Camper, models.CustomCharge, models.PricingOverride,
                             models.Invoice)):
        registrations = registrations.filter(pk=instance.registration_id)
    elif isinstance(instance, models.Invitation):
        # Completing takes a draft, then the invitation, and the draft becomes a
        # registration: so the drafts, and then what they may have become.
        list(models.RegistrationDraft.objects.select_for_update()
             .filter(invitation=instance).order_by('pk'))
        registrations = registrations.filter(started_with_invitation=instance)
    else:
        return
    list(registrations.select_for_update().order_by('pk'))


class VersionCheckMixin:
    '''
    Optimistic concurrency (SPEC §5, DR-109). A PATCH, PUT or DELETE that sends
    `If-Match: "<version>"` is refused with 412 — and the record as it is now —
    when the record has moved on since the client read that version, so nobody
    saves over an edit they never saw. Every write locks the row before reading
    it, so it starts from the record as committed and holds it until it's
    written. Without `If-Match` the write goes ahead, as it always did. Detail
    responses carry the version as their `ETag`.
    '''

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            return self.version_conflict() or super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        with transaction.atomic():
            return self.version_conflict() or super().destroy(request, *args, **kwargs)

    def version_conflict(self):
        '''
        A 412 response when `If-Match` names a version other than the record's,
        else None. Call it inside a transaction: it locks the row until commit.
        '''
        instance = self.get_object()
        lock_registration_first(instance)
        current = (type(instance)._base_manager.select_for_update()
                   .filter(pk=instance.pk).values_list('version', flat=True).first())
        expected = if_match_versions(self.request)
        if expected is None or expected is ANY_VERSION or current in expected:
            return None
        return Response(
            {'detail': 'Someone else changed this since you opened it.',
             'code': 'version_conflict',
             'current': self.get_serializer(self.get_object()).data},
            status=status.HTTP_412_PRECONDITION_FAILED)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        record = getattr(response, 'data', None)
        if response.status_code == status.HTTP_412_PRECONDITION_FAILED:
            record = record.get('current') if isinstance(record, dict) else None
        elif not (self.detail and status.is_success(response.status_code)):
            record = None
        if isinstance(record, dict) and isinstance(record.get('version'), int):
            response['ETag'] = f'"{record["version"]}"'
        return response


class SoftDeleteMixin:
    '''
    Registrations, campers and payments are soft-deleted (SPEC DR-55): DELETE marks
    one deleted (the plan, above, says so), `POST …/{id}/restore/` brings it back,
    and `GET …/deleted/?event=` lists the deleted ones with who deleted them. A
    camper or payment whose registration is deleted comes back with it, so it's
    neither listed nor restored on its own.
    '''
    # Query parameter → lookup, for the deleted list; at least one is required.
    deleted_filters = {'event': 'registration__event', 'registration': 'registration'}
    # Annotations the deleted list adds to each row.
    deleted_extras = ()

    def get_any_object(self):
        '''The object, deleted or not.'''
        instance = get_object_or_404(self.queryset.model.all_objects, pk=self.kwargs['pk'])
        self.check_object_permissions(self.request, instance)
        return instance

    def deleted_queryset(self):
        return self.queryset.model.all_objects.filter(
            deleted_at__isnull=False, registration__deleted_at__isnull=True)

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        instance = self.get_any_object()
        if instance.deleted_at is None:
            raise serializers.Conflict('This isn\'t deleted.')
        registration = getattr(instance, 'registration', None)
        if registration is not None and registration.deleted_at is not None:
            raise serializers.Conflict('Restore the registration first.')
        instance.soft_undelete()
        return Response(self.get_serializer(instance).data)

    @action(detail=False, methods=['get'], permission_classes=[WritersOnly])
    def deleted(self, request):
        filters = {lookup: request.query_params[param]
                   for param, lookup in self.deleted_filters.items()
                   if request.query_params.get(param)}
        if not filters:
            raise ValidationError({name: 'This field is required.'
                                   for name in self.deleted_filters})
        # Only the organizations whose terms the user has agreed to (DR-145).
        deleted = contracts.exclude_pending(self.deleted_queryset(), request.user)
        instances = list(deleted.filter(**filters).order_by('-deleted_at', '-id'))
        deleters = audit.deleted_by(instances)
        rows = self.get_serializer(instances, many=True).data
        for row, instance in zip(rows, instances):
            row['deleted_by'] = deleters.get(instance.pk)
            for extra in self.deleted_extras:
                row[extra] = getattr(instance, extra)
        return Response(rows)


class OrganizationViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    Any role may list organizations; only Admins create, rename or delete them.
    The list is the organization chooser's, so it has every organization, even
    those whose terms the user has yet to agree to (DR-145).
    '''
    lists_every_organization = True
    queryset = models.Organization.objects.all()
    serializer_class = serializers.OrganizationSerializer
    permission_classes = [AdminWrites]
    # Its events keep it from being deleted (Event.organization is PROTECT).
    delete_permission_classes = [AdminOnly]


class EmailAccountViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.EmailAccount.objects.all()
    serializer_class = serializers.EmailAccountSerializer
    filterset_fields = ['organization']
    # Events using it, and email sent with it, keep it (PROTECT).

    @action(detail=True, methods=['post'])
    def test(self, request, pk=None):
        '''Queue a test message through this account to `to` (default: the admin).'''
        account = self.get_object()
        to = request.data.get('to') or request.user.email
        if not to:
            raise ValidationError({'to': 'This field is required.'})
        message = outbox.enqueue(
            event=None,
            kind=models.EmailMessageKind.TEST,
            account=account,
            from_email=request.data.get('from_email') or account.username,
            to=to,
            subject=f'Test message from Camphoric ({account.name})',
            text=f'This is a test of the email account "{account.name}". It arrived, so the '
                 'account can send.',
            created_by=request.user,
        )
        return Response(serializers.EmailMessageDetailSerializer(message).data,
                        status=status.HTTP_202_ACCEPTED)


class EmailTemplateViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''The event's email templates: its confirmation, its invitations, its group emails.'''
    queryset = models.EmailTemplate.objects.order_by('purpose', 'name', 'id')
    serializer_class = serializers.EmailTemplateSerializer
    filterset_fields = ['event', 'purpose']

    def delete_checks(self):
        return (deletes.only_group_templates,)

    def group_template(self):
        template = self.get_object()
        if template.purpose != models.EmailTemplatePurpose.GROUP:
            raise ValidationError({'detail': 'Only group emails can be duplicated or sent.'})
        return template

    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        template = self.group_template()
        template.pk = None
        template.name = f'{template.name} (copy)'
        template.save()
        return Response(self.get_serializer(template).data, status=status.HTTP_201_CREATED)

    @staticmethod
    def sender(request, data):
        '''
        The send dialog's `account`, `from_email` and `reply_to`, as given
        (batches.sender: one left out is the template's; a blank one, the event's).
        '''
        sender = {field: data.get(field) or '' for field in ('from_email', 'reply_to')
                  if field in data}
        if 'account' in data:
            sender['account'] = None
            if data['account']:
                if isinstance(data['account'], bool) or not isinstance(data['account'], int):
                    raise ValidationError({'account': 'Give an email account’s id.'})
                sender['account'] = get_object_or_404(models.EmailAccount, id=data['account'])
                contracts.check_record(request, sender['account'])
        return sender

    @action(detail=True, methods=['post'])
    def send(self, request, pk=None):
        '''
        Send to the reviewed recipients: `{recipient_keys, account?, from_email?,
        reply_to?, skip_already_sent?, send_at?}` → 202 with the batch.
        '''
        template = self.group_template()
        data = request.data
        send_at = None
        if data.get('send_at'):
            send_at = parse_datetime(str(data['send_at']))
            if send_at is None:
                raise ValidationError({'send_at': 'Give a date and time (ISO 8601).'})
        try:
            batch = batches.create_batch(
                template, recipient_keys=data.get('recipient_keys') or [],
                **self.sender(request, data),
                skip_already_sent=data.get('skip_already_sent', True) is not False,
                send_at=send_at, created_by=request.user, link_base=public_base(request))
        except batches.BatchError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(serializers.EmailBatchSerializer(batch).data,
                        status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'])
    def test(self, request, pk=None):
        '''
        Queue one copy, marked [Test], rendered for a recipient (`recipient_key`,
        else the first), to `to` (default: you), from the sender given as a send's
        is. Unsaved `subject` / `body` and audience fields may be given.
        '''
        template = self.group_template()
        data = request.data
        to = data.get('to') or request.user.email
        if not to:
            raise ValidationError({'to': 'This field is required.'})
        audience = {name: data[name] for name in AUDIENCE_FIELDS if name in data}
        criteria = bulk.Criteria.from_request({
            **{name: getattr(template, name) for name in AUDIENCE_FIELDS}, **audience})
        try:
            message, rendered, chosen = batches.send_test(
                template, to=to, recipient_key=data.get('recipient_key'),
                subject=data.get('subject'), body=data.get('body'), created_by=request.user,
                criteria=criteria, **self.sender(request, data))
        except batches.BatchError as error:
            return Response({'detail': str(error)}, status=status.HTTP_400_BAD_REQUEST)
        if message is None:
            diagnostics = [d.as_dict() for d in (rendered.diagnostics if rendered else [])]
            return Response({'detail': 'The email has problems; the test was not sent.',
                             'diagnostics': diagnostics}, status=status.HTTP_400_BAD_REQUEST)
        return Response({
            'message': serializers.EmailMessageDetailSerializer(message).data,
            'rendered_for': asdict(chosen),
            'diagnostics': [d.as_dict() for d in rendered.diagnostics],
        }, status=status.HTTP_202_ACCEPTED)


AUDIENCE_FIELDS = ('recipient_source', 'filter', 'filter_expression', 'address_expression',
                   'name_expression', 'recipient_list', 'include_incomplete')


class EmailRecipientsView(APIView):
    '''
    POST: who a group email's audience reaches, from its fields (saved or not):
    `{recipient_source, filter, filter_expression, address_expression,
    name_expression, recipient_list, include_incomplete, template?}` →
    `{recipients: [{key, email, name, label, registration, camper,
    already_sent}], skipped, diagnostics}`. `already_sent` is against `template`.
    '''
    # Working out who an audience reaches only reads.
    read_only_methods = ('POST',)

    def post(self, request, event_id=None):
        event = get_object_or_404(models.Event, id=event_id)
        criteria = bulk.Criteria.from_request(request.data)
        resolution = bulk.resolve_recipients(event, criteria, request=request)
        result = resolution.as_dict()
        template_id = request.data.get('template')
        sent = batches.sent_keys(template_id) if template_id else set()
        for recipient in result['recipients']:
            recipient['already_sent'] = recipient['key'] in sent
        return Response(result)


class EmailUnsubscribeViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    The addresses that unsubscribed from an event's group email (`?event=`);
    an organizer can add one (someone who asked by reply) or remove one.
    '''
    queryset = models.EmailUnsubscribe.objects.select_related('created_by').order_by(
        '-created_at', '-id')
    serializer_class = serializers.EmailUnsubscribeSerializer
    filterset_fields = ['event']
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def perform_create(self, serializer):
        serializer.save(source=models.EmailUnsubscribeSource.ADMIN, created_by=self.request.user)


def unsubscribe_target(token):
    '''
    `(target, address, None)` for an unsubscribe link's token — the event whose
    group email it leaves, or the organization whose email to past campers it
    leaves (DR-182) — or `(None, None, (status, problem))` when the link can't
    be used: changed or incomplete (400 `invalid`), or what it's for no longer
    exists (404 `gone`).
    '''
    try:
        scope, target_id, address = unsubscribe.read_any_token(token)
    except signing.BadSignature:
        return None, None, (status.HTTP_400_BAD_REQUEST, {
            'code': 'invalid',
            'detail': 'The unsubscribe link is incomplete or has been changed. '
                      'Try the link in the email again.'})
    model = models.Organization if scope == 'organization' else models.Event
    target = model.objects.filter(id=target_id).first()
    if target is None:
        return None, None, (status.HTTP_404_NOT_FOUND, {
            'code': 'gone',
            'detail': f'The {"organization" if scope == "organization" else "event"} this '
                      'email was about no longer exists, so it won’t send you anything more.'})
    return target, address, None


def unsubscribe_state(target, address):
    '''
    What the unsubscribe page shows: what the email was about (`event.name`: the
    event's, or the organization's), `scope` (`event` | `organization`), the
    address, and whether it's done.
    '''
    if isinstance(target, models.Organization):
        done = models.OrganizationUnsubscribe.objects.filter(
            organization=target, email=address).exists()
        scope = 'organization'
    else:
        done = models.EmailUnsubscribe.objects.filter(event=target, email=address).exists()
        scope = 'event'
    return {'event': {'name': target.name}, 'scope': scope, 'address': address,
            'unsubscribed': done}


def unsubscribe_from(target, address):
    '''Unsubscribe the address by its link (source `link`).'''
    source = models.EmailUnsubscribeSource.LINK
    if isinstance(target, models.Organization):
        unsubscribe.unsubscribe_organization(target, address, source=source)
    else:
        unsubscribe.unsubscribe(target, address, source=source)


def no_index(response):
    '''Ask search engines not to index `response`: unsubscribing names the recipient's address.'''
    response['X-Robots-Tag'] = 'noindex'
    return response


@method_decorator(csrf_exempt, name='dispatch')
class UnsubscribeLinkView(View):
    '''
    `/api/unsubscribe/<token>/`, the link in each group email's footer and
    `List-Unsubscribe` header (SPEC §5, §8.9; DR-48, DR-154). No login: the
    signed token is the permission.

    - GET (a person following the link, or a link scanner) changes nothing: it
      sends them on to the client's page, `/unsubscribe/<token>`, which asks to
      confirm.
    - POST is a mail provider's one-click `List-Unsubscribe=One-Click`
      (RFC 8058), made without a browser: it unsubscribes the token's address
      from the event's group email (or the organization's email to past
      campers, DR-182) and answers JSON, as `UnsubscribeView` does.
    '''

    def dispatch(self, request, *args, **kwargs):
        return no_index(super().dispatch(request, *args, **kwargs))

    def get(self, request, token):
        return HttpResponseRedirect(f'/unsubscribe/{quote(token, safe=":.")}')

    def post(self, request, token):
        target, address, problem = unsubscribe_target(token)
        if problem:
            code, body = problem
            return JsonResponse(body, status=code)
        unsubscribe_from(target, address)
        return JsonResponse(unsubscribe_state(target, address))


class UnsubscribeView(APIView):
    '''
    The client's unsubscribe page (SPEC §5, §8.9; DR-48, DR-154), by the
    token in the emailed link. No login: the signed token is the permission.

    - `GET /api/email/unsubscribe/<token>` → `{event: {name}, scope, address,
      unsubscribed}`; it changes nothing.
    - `POST` the same → unsubscribes the address from the event's group email,
      or the organization's email to past campers (DR-182) (source `link`) →
      the same, `unsubscribed` true.

    A changed or incomplete token is a 400, an event that no longer exists a
    404, each `{code, detail}`. Always JSON: a browser opening it gets no HTML.
    '''
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    renderer_classes = [JSONRenderer]

    def finalize_response(self, request, response, *args, **kwargs):
        return no_index(super().finalize_response(request, response, *args, **kwargs))

    def get(self, request, token):
        target, address, problem = unsubscribe_target(token)
        if problem:
            code, body = problem
            return Response(body, status=code)
        return Response(unsubscribe_state(target, address))

    def post(self, request, token):
        target, address, problem = unsubscribe_target(token)
        if problem:
            code, body = problem
            return Response(body, status=code)
        unsubscribe_from(target, address)
        return Response(unsubscribe_state(target, address))


class EmailRecipientFieldsView(APIView):
    '''GET ?source=registrations|campers: the fields recipients can be chosen by.'''

    def get(self, request, event_id=None):
        event = get_object_or_404(models.Event, id=event_id)
        source = request.query_params.get('source') or models.EmailRecipientSource.REGISTRATIONS
        return Response(rules.recipient_fields(event, source))


class EmailBatchViewSet(ReadOnlyModelViewSet):
    '''
    Group email sends, newest first, with their counts: an event's (`?event=`)
    or an organization's emails to past campers (`?organization=`, DR-182).
    '''
    serializer_class = serializers.EmailBatchSerializer
    filterset_fields = ['event', 'template', 'organization', 'organization_email', 'status']

    def get_queryset(self):
        return batches.with_counts(
            models.EmailBatch.objects.select_related('created_by').order_by('-created_at', '-id'))

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        batch = self.get_object()
        try:
            batches.cancel(batch)
        except batches.BatchError as error:
            return Response({'detail': str(error)}, status=status.HTTP_409_CONFLICT)
        return Response(self.get_serializer(self.get_object()).data)

    @action(detail=True, methods=['post'], url_path='retry-failed')
    def retry_failed(self, request, pk=None):
        retried = batches.retry_failed(self.get_object())
        return Response({'retried': retried, **self.get_serializer(self.get_object()).data})


class EmailMessagePagination(PageNumberPagination):
    page_size = 50


class EmailMessageViewSet(ReadOnlyModelViewSet):
    '''
    The email outbox and history (SPEC DR-44), newest first. Filter by event,
    kind, status (`kind__in`/`status__in` take comma-separated lists) and more;
    `q` searches the recipient and subject. The list leaves out the content.
    '''
    pagination_class = EmailMessagePagination
    extra_query_params = ('q',)
    filterset_fields = {
        'event': ['exact'],
        'organization': ['exact'],
        'batch': ['exact'],
        'template': ['exact'],
        'kind': ['exact', 'in'],
        'status': ['exact', 'in'],
        'registration': ['exact'],
        'invitation': ['exact'],
        'account': ['exact'],
    }

    def get_queryset(self):
        messages = (models.EmailMessage.objects.select_related('account', 'created_by')
                    .order_by('-created_at', '-id'))
        if roles.role_of(self.request.user) != roles.ADMIN:
            # Account email holds live set-password links (SPEC DR-52).
            messages = messages.exclude(kind=models.EmailMessageKind.ACCOUNT)
        elif not self.request.user.is_superuser:
            # The link to a user with Django access would hand an Admin their account.
            with_django_access = User.objects.filter(
                Q(is_superuser=True) | Q(is_staff=True), email__iexact=OuterRef('to'))
            messages = messages.exclude(
                Exists(with_django_access), kind=models.EmailMessageKind.ACCOUNT)
        search = self.request.query_params.get('q', '').strip()
        if search:
            messages = messages.filter(Q(to__icontains=search) | Q(subject__icontains=search))
        return messages

    def get_serializer_class(self):
        if self.action == 'list':
            return serializers.EmailMessageSerializer
        return serializers.EmailMessageDetailSerializer

    def _change(self, operation):
        message = self.get_object()
        try:
            operation(message)
        except outbox.NotAllowed as error:
            return Response({'detail': str(error)}, status=status.HTTP_409_CONFLICT)
        message.refresh_from_db()
        return Response(serializers.EmailMessageDetailSerializer(message).data)

    @action(detail=True, methods=['post'])
    def retry(self, request, pk=None):
        return self._change(outbox.retry)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        return self._change(outbox.cancel)


class EmailQueueView(APIView):
    '''
    GET: what the event's email is doing now: counts, the next attempt, whether
    a worker is running, and the sending account's limits.
    '''

    def get(self, request, event_id=None):
        event = get_object_or_404(models.Event, id=event_id)
        return Response(outbox.queue_state(event))


class EventViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    # Newest open date first, so past years sink; an event with none yet (one
    # being set up) comes first. Then by name, ignoring case (SPEC §8.1).
    queryset = models.Event.objects.order_by(
        F('registration_start').desc(nulls_first=True), Lower('name'), 'id')
    serializer_class = serializers.EventSerializer
    filterset_fields = ['organization']
    # Deleting an event deletes everything in it: Admins only, and not once
    # anyone has registered.
    delete_permission_classes = [AdminOnly]

    def delete_checks(self):
        return (deletes.no_registrations,)

    @action(detail=True, methods=['get'], permission_classes=[WritersOnly])
    def export(self, request, pk=None):
        '''
        All of the event's data as one JSON file, for analysis (SPEC §8.8, DR-169;
        camphoric.event_export). A read, so like any other it isn't recorded in
        the change history.
        '''
        event = self.get_object()
        now = timezone.now()
        name = event_export.file_name(event, now)
        chunks = event_export.stream(event, now)
        if isinstance(request._request, ASGIRequest):
            chunks = event_export.asynchronous(chunks)
        response = StreamingHttpResponse(chunks, content_type='application/json')
        response['Content-Disposition'] = content_disposition_header(True, name)
        # Everyone's personal and payment details: never kept by a cache.
        response['Cache-Control'] = 'no-store'
        return response

    @action(detail=True, methods=['get'], url_path='payments-attention')
    def payments_attention(self, request, pk=None):
        '''
        What the event's money needs doing (SPEC §8.11; DR-171): refunds due,
        overpaid invoices, balances no invoice asks for, invoices past due and
        PayPal orders to check. Any role reads it.
        '''
        return Response(payments_attention.payments_attention(self.get_object()))

    @action(detail=True, methods=['get'], url_path='payments-totals')
    def payments_totals(self, request, pk=None):
        '''
        The event's money in totals (SPEC §8.11; DR-173): the price line by
        line, custom charges and payments by type, the handling fees beside
        PayPal's own, and what's owed and received. Any role reads it.
        '''
        return Response(payments_totals.payments_totals(self.get_object()))


class RegistrationViewSet(VersionCheckMixin, SoftDeleteMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.Registration.objects.select_related('promo_code')
    serializer_class = serializers.RegistrationSerializer
    filterset_fields = ['event', 'registration_type']
    deleted_filters = {'event': 'event'}
    deleted_extras = ('camper_count',)

    def perform_create(self, serializer):
        # An organizer's: completed like any other, with no one waiting for a confirmation.
        now = timezone.now()
        serializer.save(completed_at=now, confirmation_sent_at=now)

    def deleted_queryset(self):
        return models.Registration.all_objects.filter(deleted_at__isnull=False).annotate(
            camper_count=Count('campers', filter=Q(campers__deleted_at__isnull=True)))

    def delete_checks(self):
        return (deletes.registration_has_no_paypal_payment_underway,)

    @action(detail=True, methods=['get'], permission_classes=[WritersOnly])
    def history(self, request, pk=None):
        '''The registration's audit log, with its campers, payments and charges (DR-53).'''
        return Response(audit.history(registration=self.get_any_object().id))

    @action(detail=True, methods=['post'], url_path='invoice-balance')
    def invoice_balance(self, request, pk=None):
        '''
        Invoice what the registration owes that no open invoice asks for yet
        (SPEC §9.7, DR-96): `{description?, memo?, notes?, due_on?}`.
        '''
        registration = self.get_object()
        amount = invoices.ledger(registration).uninvoiced_balance
        if amount <= 0:
            raise serializers.Conflict('There\'s no balance left to invoice.')
        serializer = serializers.InvoiceSerializer(data={
            'registration': registration.id,
            'description': request.data.get('description') or 'Registration balance',
            'amount': f'{amount:.2f}',
            'memo': request.data.get('memo') or '',
            'notes': request.data.get('notes') or '',
            'due_on': request.data.get('due_on') or None,
        }, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save(origin=models.InvoiceOrigin.ADMIN, created_by=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class RegistrationDraftViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin,
                               mixins.DestroyModelMixin, GenericViewSet):
    '''Registrations nobody has finished (DR-140): any role reads, Registrars and Admins delete.'''
    queryset = models.RegistrationDraft.objects.all()
    serializer_class = serializers.RegistrationDraftSerializer
    filterset_fields = ['event']

    def perform_destroy(self, instance):
        live.notify_draft(instance, 'deleted')
        instance.delete()


class OrganizationReportViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''An organization's multi-event report templates (SPEC §8.12, DR-181).'''
    queryset = models.OrganizationReport.objects.order_by(Lower('title'), 'id')
    serializer_class = serializers.OrganizationReportSerializer
    filterset_fields = ['organization']


class ReportViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    # By title, ignoring case, so every consumer lists them in the same order.
    queryset = models.Report.objects.order_by(Lower('title'), 'id')
    serializer_class = serializers.ReportSerializer
    filterset_fields = ['event']


class RegistrationTypeViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.RegistrationType.objects.all()
    serializer_class = serializers.RegistrationTypeSerializer
    filterset_fields = ['event']

    def delete_checks(self):
        return (deletes.with_invitation_email,)


class InvitationViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    # `redeemed` for the whole list in one query, not one per invitation.
    queryset = models.Invitation.objects.select_related('registration').annotate(
        redeemed=Exists(models.Invitation.redeeming_registrations(
            OuterRef('pk'), OuterRef('registration_id'))))
    serializer_class = serializers.InvitationSerializer
    filterset_class = filters.InvitationFilter


class LodgingViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.Lodging.objects.all()
    serializer_class = serializers.LodgingSerializer
    filterset_fields = ['event']

    def delete_checks(self):
        return (deletes.unassign_campers,)


class CamperViewSet(VersionCheckMixin, SoftDeleteMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.Camper.objects.all()
    serializer_class = serializers.CamperSerializer
    filterset_class = filters.CamperFilter

    @action(detail=True, methods=['get'], permission_classes=[WritersOnly])
    def history(self, request, pk=None):
        '''The camper's audit log, with its charges (DR-53).'''
        return Response(audit.history(camper=self.get_any_object().id))

    @action(detail=True, methods=['get'], url_path='cancellation-fee',
            permission_classes=[WritersOnly])
    def cancellation_fee(self, request, pk=None):
        '''
        The fee the event offers to keep if the camper is cancelled today (SPEC
        §8.5, DR-170): `{amount}`, null when the event has none, or `{amount:
        null, error}` when its logic can't be worked out.
        '''
        try:
            amount = pricing.cancellation_fee(self.get_object())
        except ValueError as error:
            return Response({'amount': None, 'error': str(error)})
        return Response({'amount': None if amount is None else str(amount)})

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        '''
        Cancel a camper (SPEC §8.5, DR-170): delete them as DELETE does, and,
        when `cancellation_fee` gives an amount (and notes), keep that as a
        charge of the registration's own, of the event's cancellation-fee type,
        naming them as its `cancelled_camper`. One transaction: neither happens
        without the other. Honours `If-Match` as DELETE does. Answers with the
        fee kept, or null.
        '''
        if not isinstance(request.data, dict):
            raise ValidationError({'detail': 'Send an object: {"cancellation_fee": …}.'})
        fee = serializers.CancellationFeeSerializer(
            data=request.data.get('cancellation_fee'), allow_null=True)
        fee.is_valid(raise_exception=True)
        with transaction.atomic():
            conflict = self.version_conflict()
            if conflict is not None:
                return conflict
            camper = self.get_object()
            self.delete_plan(camper).carry_out()
            kept = None
            if fee.validated_data is not None:
                registration = camper.registration
                kept = models.CustomCharge.objects.create(
                    custom_charge_type=models.CustomChargeType.cancellation_fee(
                        registration.event),
                    registration=registration,
                    cancelled_camper=camper,
                    amount=fee.validated_data['amount'],
                    notes=fee.validated_data.get('notes', ''),
                )
        return Response({'cancellation_fee': serializers.CustomChargeSerializer(kept).data
                         if kept is not None else None})


class PricingOverrideViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''Registrars' amounts for single price lines of a registration or camper (SPEC DR-56).'''
    queryset = models.PricingOverride.objects.select_related('created_by', 'registration__event')
    serializer_class = serializers.PricingOverrideSerializer
    filterset_class = filters.PricingOverrideFilter

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class DepositViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.Deposit.objects.all()
    serializer_class = serializers.DepositSerializer
    filterset_fields = ['event']


def payment_problem_response(problem):
    return Response({'detail': problem.message, 'code': problem.code},
                    status=problem.http_status)


class InvoiceViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    A registration's invoices (SPEC §9.7, DR-87). Any role reads them; Registrars
    and Admins create them (DR-96), edit, cancel and reopen them, send them, and
    check a pending PayPal order; only Admins delete one, and only one nothing
    was ever paid on (DR-93).
    '''
    queryset = models.Invoice.objects.select_related('created_by', 'registration__event') \
        .prefetch_related('payments')
    serializer_class = serializers.InvoiceSerializer
    filterset_class = filters.InvoiceFilter
    delete_permission_classes = [AdminOnly]

    def perform_create(self, serializer):
        serializer.save(origin=models.InvoiceOrigin.ADMIN, created_by=self.request.user)

    @staticmethod
    def lock(pk):
        '''
        Hold the invoice's row for this change, so the registration's payment
        step (which locks it too) can't undo it half way (DR-105). Its
        registration first, as the payment step and a capture take them (#767).
        '''
        invoice = models.Invoice.all_objects.filter(pk=pk).first()
        if invoice is not None:
            lock_registration_first(invoice)
        models.Invoice.all_objects.select_for_update().filter(pk=pk).first()

    def update(self, request, *args, **kwargs):
        with transaction.atomic():
            self.lock(kwargs['pk'])
            return super().update(request, *args, **kwargs)

    def perform_update(self, serializer):
        # Changing what it asks keeps the payment step from rewriting it (DR-105).
        def differs(new, old):
            if isinstance(new, str) and isinstance(old, str):
                return new.strip() != old.strip()  # the form trims what it sends back
            return new != old

        invoice = serializer.instance
        changed = any(
            name in serializer.validated_data
            and differs(serializer.validated_data[name], getattr(invoice, name))
            for name in invoices.PAYMENT_STEP_FIELDS)
        asks = ('amount', 'handling')
        if invoices.capture_unsettled(invoice) and any(
                name in serializer.validated_data
                and differs(serializer.validated_data[name], getattr(invoice, name))
                for name in asks):
            # PayPal's payment is recorded as what the invoice asked when its
            # order was made (#767).
            raise serializers.Conflict(invoices.held_message(
                invoice, 'its amount and handling can\'t be changed'))
        serializer.save(**({'organizer_changed_at': timezone.now()} if changed else {}))

    @action(detail=True, methods=['post'])
    def send(self, request, pk=None):
        '''
        Email the invoice, with its pay link, to the registrant (the event's
        invoice email; DR-95). Queued like any email; 400 if its template can't
        be rendered, 409 for a cancelled invoice.
        '''
        invoice = self.get_object()
        if invoice.cancelled_at is not None:
            raise serializers.Conflict('This invoice is cancelled.')
        event = invoice.registration.event
        rendered = render_invoice_email(invoice, request=request)
        if not rendered.ok:
            return Response({
                'detail': 'The invoice email template has problems; nothing was sent.',
                'diagnostics': [d.as_dict() for d in rendered.diagnostics],
            }, status=status.HTTP_400_BAD_REQUEST)
        message = outbox.enqueue(
            event=event,
            kind=models.EmailMessageKind.INVOICE,
            registration=invoice.registration,
            **template_sender(event.invoice_template, event),
            to=invoice.registration.registrant_email,
            subject=rendered.subject,
            text=rendered.text,
            html=rendered.html,
            created_by=request.user,
        )
        if message.status in (models.EmailMessageStatus.FAILED,
                              models.EmailMessageStatus.CANCELLED):
            return Response({'detail': message.last_error}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'messageId': message.id, 'status': message.status,
                         'to': message.to})

    def delete_checks(self):
        return (deletes.not_a_registration_invoice, deletes.invoice_has_no_payments,
                deletes.invoice_has_no_paypal_payment_underway)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def cancel(self, request, pk=None):
        self.lock(pk)
        if conflict := self.version_conflict():
            return conflict
        invoice = self.get_object()
        if invoice.cancelled_at is not None:
            raise serializers.Conflict('This invoice is already cancelled.')
        if invoice.amount_paid != 0:
            raise serializers.Conflict(
                'This invoice still holds money. Refund or move its payments first.')
        if invoices.capture_unsettled(invoice):
            # The worker would record PayPal's payment on it once known (#767).
            raise serializers.Conflict(invoices.held_message(invoice, 'it can\'t be cancelled'))
        invoice.cancelled_at = invoice.organizer_changed_at = timezone.now()
        invoice.cancel_reason = (request.data.get('reason') or '').strip()
        invoice.save()
        return Response(self.get_serializer(invoice).data)

    @action(detail=True, methods=['post'])
    @transaction.atomic
    def reopen(self, request, pk=None):
        self.lock(pk)
        if conflict := self.version_conflict():
            return conflict
        invoice = self.get_object()
        if invoice.cancelled_at is None:
            raise serializers.Conflict('This invoice isn\'t cancelled.')
        invoice.cancelled_at = None
        invoice.cancel_reason = ''
        invoice.organizer_changed_at = timezone.now()
        invoice.save()
        return Response(self.get_serializer(invoice).data)

    @action(detail=True, methods=['post'], url_path='check-paypal')
    def check_paypal(self, request, pk=None):
        '''
        Ask PayPal about the invoice's pending order: record it if captured,
        keep it if PayPal is still processing the capture, else clear it.
        '''
        try:
            result, payment = invoices.check_paypal_order(self.get_object())
        except invoices.PaymentProblem as problem:
            return payment_problem_response(problem)
        invoice = self.get_queryset().get(pk=pk)
        return Response({
            'result': result,
            'payment': serializers.PaymentSerializer(payment).data if payment else None,
            'invoice': self.get_serializer(invoice).data,
        })


class PaymentViewSet(VersionCheckMixin, SoftDeleteMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    Payments and refunds (SPEC §9.7, DR-87, DR-94). Registrars and Admins record
    them and refund through PayPal; only Admins delete one (DR-93). A payment
    on a "Payment received" invoice keeps that invoice matching it.
    '''
    queryset = models.Payment.objects.select_related('invoice', 'registration__event')
    serializer_class = serializers.PaymentSerializer
    filterset_class = filters.PaymentFilter
    delete_permission_classes = [AdminOnly]

    def delete_checks(self):
        return (deletes.payment_has_no_refunds, deletes.paypal_refund_stays_refunded)

    def create(self, request, *args, **kwargs):
        # A refund's check of what's left holds its payment until it's saved (#767).
        with transaction.atomic():
            return super().create(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        invoice = self.get_object().invoice
        with transaction.atomic():
            response = super().destroy(request, *args, **kwargs)
            invoices.match_received_invoice(invoice)
        return response

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        with transaction.atomic():
            restoring = self.get_any_object()
            # The refund's row, then its payment's (as an edit of it takes
            # them), held so a refund through PayPal can't land between this
            # check and the restore (#767). One restored meanwhile is left to
            # the "isn't deleted" answer.
            refund = invoices.lock_payment(restoring) if restoring.refund_of_id else None
            if refund is not None and refund.deleted_at is not None:
                payment = invoices.lock_payment(refund.refund_of)
                if payment.deleted_at is not None:
                    raise serializers.Conflict('Its payment is deleted. Restore its payment '
                                               'first.')
                if -invoices.money(refund.amount) > invoices.refundable(payment):
                    # Its payment was lowered or refunded again meanwhile.
                    raise serializers.Conflict('Restoring this refund would give back more '
                                               'than is left of its payment.')
            if restoring.amount > 0 and restoring.deleted_at is not None:
                # A payment back on an invoice PayPal may yet record a payment
                # on: recorded as what it asked then (#767).
                held = invoices.locked_invoice(restoring.invoice)
                if invoices.capture_unsettled(held):
                    raise serializers.Conflict(invoices.held_message(
                        held, 'no more can be recorded on it by hand'))
            response = super().restore(request, pk)
            invoices.match_received_invoice(self.get_any_object().invoice)
        return response

    @action(detail=True, methods=['post'], url_path='refund-paypal')
    def refund_paypal(self, request, pk=None):
        '''
        Refund some or all of a PayPal or card payment through PayPal: `{amount,
        reason, request_id}`. The refund is recorded as a negative payment.
        '''
        payment = self.get_object()
        request_id = request.data.get('request_id')
        if not request_id:
            raise ValidationError({'request_id': 'This field is required.'})
        request_id = str(request_id)
        # It's kept on the refund, so it must fit there before PayPal is asked.
        if len(request_id) > models.Payment._meta.get_field('refund_request_id').max_length:
            raise ValidationError({'request_id': 'This is too long.'})
        try:
            amount = invoices.money(request.data.get('amount'))
        except Exception:
            raise ValidationError({'amount': 'A number is required.'})
        try:
            refund = invoices.refund_paypal_payment(
                payment, amount, (request.data.get('reason') or '').strip(), request_id,
                request=request)
        except invoices.PaymentProblem as problem:
            return payment_problem_response(problem)
        return Response(self.get_serializer(refund).data, status=status.HTTP_201_CREATED)


class PromoCodeViewSet(VersionCheckMixin, SoftDeleteMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    An event's promo codes (SPEC DR-67). They're soft-deleted (DR-55), so the
    registrations that have one keep it — and their discount. Only Admins
    delete one; Registrars turn it off, and restore a deleted one (DR-108).
    '''
    queryset = models.PromoCode.objects.prefetch_related('excluded_registration_types')
    serializer_class = serializers.PromoCodeSerializer
    filterset_fields = ['event']
    deleted_filters = {'event': 'event'}
    delete_permission_classes = [AdminOnly]

    def deleted_queryset(self):
        return models.PromoCode.all_objects.filter(
            deleted_at__isnull=False).prefetch_related('excluded_registration_types')

    @action(detail=True, methods=['post'])
    def restore(self, request, pk=None):
        instance = self.get_any_object()
        if instance.deleted_at is not None and instance.clashes_with_live_code():
            raise serializers.Conflict(
                'Another promo code now uses this code. Change or delete it first.')
        return super().restore(request, pk)


class CustomChargeTypeViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    '''
    An event's custom charge types (SPEC §8.8, DR-184, DR-185). Registrars and
    Admins add and edit them; only Admins delete one, and not one that charges
    still have, nor the type cancellation fees are recorded as (DR-170).
    '''
    queryset = models.CustomChargeType.objects.all()
    serializer_class = serializers.CustomChargeTypeSerializer
    filterset_fields = ['event']
    delete_permission_classes = [AdminOnly]

    def delete_checks(self):
        return (deletes.keep_cancellation_fee_type,)


class CustomChargeViewSet(VersionCheckMixin, PlannedDeleteMixin, ModelViewSet):
    queryset = models.CustomCharge.objects.all()
    serializer_class = serializers.CustomChargeSerializer
    filterset_class = filters.CustomChargeFilter


class UserHistoryPagination(PageNumberPagination):
    page_size = 50


class EditLeaseViewSet(ListModelMixin, GenericViewSet):
    '''
    Edit leases (SPEC §5, §9.8, DR-110). Any role lists who is editing what: an
    event's records (`?event=`), or one record (`?model=&object_id=`).
    Registrars and Admins take or renew a record's lease for a browser tab
    (POST; 409 with the holder's lease when another tab has it, unless
    `takeover`), and give it up (DELETE `…/{id}/?client_id=`).
    '''
    serializer_class = serializers.EditLeaseSerializer
    pagination_class = None
    extra_query_params = ('event', 'model', 'object_id')

    def get_queryset(self):
        params = self.request.query_params
        current = leases.active(
            models.EditLease.objects.select_related('user', 'content_type').order_by('id'))
        if params.get('model'):
            record = tracked.record(params['model'], params.get('object_id'))
            contracts.check_record(self.request, record)
            return current.filter(
                content_type__model=params['model'], object_id=record.pk)
        if params.get('event', '').isdigit():
            return current.filter(event_id=params['event'])
        raise ValidationError({'event': 'Give an event, or a model and object_id.'})

    def create(self, request):
        data = request.data
        client_id = str(data.get('client_id') or '')
        if not client_id or len(client_id) > 64:
            raise ValidationError({'client_id': 'Up to 64 characters naming the browser tab.'})
        record = tracked.record(str(data.get('model') or ''), data.get('object_id'))
        contracts.check_record(request, record)
        if tracked.event_id_of(record) is None:
            raise ValidationError({'object_id': 'That record belongs to no event.'})
        try:
            lease = leases.acquire(
                record, request.user, client_id, takeover=bool(data.get('takeover')))
        except leases.LeaseHeld as held:
            holder = self.get_serializer(held.lease).data
            return Response({
                'detail': f'{holder["holder"]["name"]} is editing this.',
                'code': 'lease_held',
                'lease': holder,
            }, status=status.HTTP_409_CONFLICT)
        return Response(self.get_serializer(lease).data)

    def destroy(self, request, pk=None):
        if not str(pk).isdigit():
            raise Http404
        leases.release(pk, request.user, request.query_params.get('client_id', ''))
        return Response(status=status.HTTP_204_NO_CONTENT)


class ContractViewSet(VersionCheckMixin, ModelViewSet):
    '''
    An organization's contract versions (SPEC §5, DR-145), for Admins only:
    list them (`?organization=`), start the draft (POST `{organization}`, from
    the latest version's text), change its text (PATCH `{body}`, one Markdown
    document, DR-153), delete it, and publish it
    (`POST …/{id}/publish/`). A published version can't change or be
    deleted. `GET …/{id}/agreements/` is who has agreed to it.
    '''
    serializer_class = serializers.ContractSerializer
    queryset = models.Contract.objects.select_related('published_by') \
        .order_by('organization', 'published_at', 'number', 'id')
    permission_classes = [AdminOnly]
    filterset_fields = ['organization']
    pagination_class = None

    @property
    def people_only(self):
        # Publishing signs everyone out and disconnects every app (DR-151): for people only.
        return getattr(self, 'action', None) == 'publish'

    def destroy(self, request, *args, **kwargs):
        with transaction.atomic():
            conflict = self.version_conflict()
            if conflict:
                return conflict
            contract = self.get_object()
            if contract.is_published:
                raise serializers.Conflict('A published version can\'t be deleted.')
            contract.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        '''
        Publish the draft. With `If-Match`, only the version of it the Admin
        read: 412 if it has been saved since (DR-109), as what's published
        can't change afterwards. Everyone's sign-ins end with it, but this
        session, which whoami then asks to agree (DR-151).
        '''
        with transaction.atomic():
            conflict = self.version_conflict()
            if conflict:
                return conflict
            try:
                contract = contracts.publish(self.get_object(), request.user)
            except contracts.ContractError as error:
                raise serializers.Conflict(str(error))
            contracts.end_sign_ins(keep_session_key=request.session.session_key)
        return Response(self.get_serializer(self.get_queryset().get(pk=contract.pk)).data)

    @action(detail=True, methods=['get'])
    def agreements(self, request, pk=None):
        contract = self.get_object()
        return Response(serializers.ContractAgreementSerializer(
            contract.agreements.order_by('agreed_at', 'id'), many=True).data)


class OrganizationContractView(APIView):
    '''
    GET: the organization's latest contract version, with its text, and
    whether the signed-in user has agreed to it (`{contract, agreed}`); 404
    when nothing is published. Any role may read it, whether or not they have
    agreed: it's what they're asked to agree to (DR-145).
    '''
    permission_classes = [AnyRole]
    skips_contract_gate = True

    def get(self, request, organization_id=None):
        organization = get_object_or_404(models.Organization, pk=organization_id)
        contract = contracts.latest_contract(organization.pk)
        if contract is None:
            raise NotFound('This organization has no terms to agree to.')
        agreed = contract.agreements.filter(user=request.user).exists()
        return Response({
            'contract': serializers.PublishedContractSerializer(contract).data,
            'agreed': agreed,
        })


class OrganizationContractAgreeView(APIView):
    '''
    POST `{contract_id, content_sha256, assent_text}`: the signed-in user agrees
    to the organization's latest version, the one they were shown (409 when it
    has changed since). Agreeing again does no harm. Answers with what
    GET /api/user answers, now without this organization pending (DR-145).
    '''
    permission_classes = [AnyRole]
    skips_contract_gate = True
    # Agreeing is for the person, not an app or a script acting for them (DR-147, DR-159).
    people_only = True

    def post(self, request, organization_id=None):
        organization = get_object_or_404(models.Organization, pk=organization_id)
        if not isinstance(request.data, dict):
            raise ValidationError({'detail': 'Send {contract_id, content_sha256, assent_text}.'})
        try:
            contracts.agree(
                request, organization, request.data.get('contract_id'),
                request.data.get('content_sha256'), request.data.get('assent_text'))
        except contracts.ContractError as error:
            raise serializers.Conflict(str(error))
        return Response(serializers.CurrentUserSerializer(request.user).data)


class MyContractAgreementsView(APIView):
    '''
    GET: the contract versions the signed-in user has agreed to, newest first,
    each with its text, so they can reread them (DR-145).
    '''
    permission_classes = [AnyRole]
    skips_contract_gate = True

    def get(self, request):
        agreements = models.ContractAgreement.objects.filter(user=request.user) \
            .select_related('contract__organization').order_by('-agreed_at', '-id')
        return Response([
            {**serializers.ContractAgreementSerializer(agreement).data,
             'contract': serializers.PublishedContractSerializer(agreement.contract).data}
            for agreement in agreements])


class PrivacyPolicyView(APIView):
    '''
    GET, public: the organization's latest contract version, its privacy policy
    among its terms — `{organization, organization_name, body, number,
    published_at}`; 404 when nothing is published (DR-145, DR-153).
    '''
    permission_classes = [permissions.AllowAny]

    def get(self, request, organization_id=None):
        terms = contracts.public_terms(organization_id)
        if terms is None:
            raise NotFound('This organization has no privacy policy here.')
        return Response(terms)


class UserViewSet(PlannedDeleteMixin, ModelViewSet):
    '''
    User management: Admins only, and a 404 for everyone else (SPEC DR-50,
    DR-52). Setting someone's password directly is for superusers only.

    Only a superuser may change, delete, or get a set-password link for a user
    with Django access (staff or superuser): anyone else gets a 404, as user
    management does for what a caller may not reach. Otherwise an Admin could
    take over their account — and with it Django's admin, and for a superuser
    the database.

    No app may manage users through OAuth, whatever its scope (DR-147), nor a
    script with a personal access token (DR-159).
    '''
    queryset = User.objects.all().order_by('username')
    serializer_class = serializers.ManagedUserSerializer
    permission_classes = [IsAdmin]
    delete_permission_classes = [IsAdmin]
    people_only = True
    # What only a superuser may do to a user with Django access. Admins still
    # see them (the list, their history, their connected apps).
    ACCOUNT_TAKEOVER_ACTIONS = frozenset({
        'update', 'partial_update', 'destroy', 'delete_preview',
        'send_password_link', 'password_link', 'disconnect_app', 'revoke_token',
    })

    def get_object(self):
        user = super().get_object()
        if self.action in self.ACCOUNT_TAKEOVER_ACTIONS and \
                not self.request.user.is_superuser and \
                roles.django_access_of(user) != roles.REGULAR:
            # The list already shows them, so saying why gives nothing away.
            raise NotFound('Only a superuser can manage this account.')
        return user

    def delete_checks(self):
        return (partial(deletes.not_yourself, self.request.user),)

    def perform_create(self, serializer):
        user = serializer.save()
        if getattr(user, '_send_password_link', False):
            try:
                accounts.send_password_link(
                    user, request=self.request, created_by=self.request.user)
            except accounts.AccountError as error:
                logger.warning(f'set-password link for {user.username} not sent: {error}')

    @action(detail=True, methods=['get'])
    def history(self, request, pk=None):
        '''
        What the user changed, in every event, newest first: the change-history
        entries (SPEC §5) they're credited with, 50 a page (`?page=`).
        '''
        paginator = UserHistoryPagination()
        # Not what they changed in organizations whose terms you have yet to agree to (DR-145).
        changes = contracts.exclude_pending_log_entries(
            audit.changes_by(self.get_object()), request.user)
        page = paginator.paginate_queryset(changes, request, view=self)
        return paginator.get_paginated_response([audit.describe(entry) for entry in page])

    @action(detail=True, methods=['get'])
    def apps(self, request, pk=None):
        '''The apps the user has approved to use their account (OAuth, DR-149).'''
        return Response(oauth_views.ConnectedAppSerializer(
            oauth_views.connected_apps(user=self.get_object()), many=True).data)

    @action(detail=True, methods=['delete'], url_path=r'apps/(?P<application_id>\d+)')
    def disconnect_app(self, request, pk=None, application_id=None):
        '''End an app's access to the user's account → 204 (404: it isn't connected).'''
        return oauth_views.disconnect(self.get_object(), application_id)

    @action(detail=True, methods=['get'])
    def tokens(self, request, pk=None):
        '''The user's personal access tokens (DR-157).'''
        return Response(api_token_views.ApiTokenSerializer(
            api_token_views.tokens_of(self.get_object()), many=True).data)

    @action(detail=True, methods=['delete'], url_path=r'tokens/(?P<token_id>\d+)')
    def revoke_token(self, request, pk=None, token_id=None):
        '''Revoke one of the user's tokens → 204 (404: they have no such token).'''
        return api_token_views.revoke_one(self.get_object(), token_id)

    @action(detail=True, methods=['post'], url_path='send-password-link')
    def send_password_link(self, request, pk=None):
        '''Email the user a set-password link → 202 `{to, status, last_error}`.'''
        user = self.get_object()
        if not user.is_active:
            raise serializers.Conflict('Activate this user before sending a link.')
        try:
            message = accounts.send_password_link(user, request=request, created_by=request.user)
        except accounts.AccountError as error:
            raise serializers.Conflict(str(error))
        return Response({'to': message.to, 'status': message.status,
                         'last_error': message.last_error}, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'], url_path='password-link')
    def password_link(self, request, pk=None):
        '''A set-password link to hand over yourself (no email needed) → `{url, expires_at}`.'''
        user = self.get_object()
        if not user.is_active:
            raise serializers.Conflict('Activate this user before making a link.')
        url = accounts.password_link(user, request)
        if not url:
            raise serializers.Conflict(
                'There is no public address to link to; set CAMPHORIC_PUBLIC_URL.')
        return Response({'url': url, 'expires_at': accounts.link_expires_at()})

    @action(detail=True, methods=['post'], url_path='set-password',
            permission_classes=[IsSuperuser])
    def set_password(self, request, pk=None):
        '''
        Superusers: set the user's password `{password, require_change = true}`
        → 204. It signs them out everywhere, and revokes their apps' access and API tokens.
        '''
        user = self.get_object()
        if user.pk == request.user.pk:
            raise serializers.Conflict('Change your own password from your account menu.')
        password = request.data.get('password') or ''
        problems = serializers.password_problems(password, user) if password \
            else ['This field is required.']
        if problems:
            return Response({'password': problems}, status=status.HTTP_400_BAD_REQUEST)
        accounts.set_password(user, password,
                              must_change=request.data.get('require_change', True) is not False)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChangePasswordView(APIView):
    '''
    POST /api/user/password `{current_password, new_password}` → 204: change
    your own password (and clear a must-change-password flag). You stay signed in
    here; every app's access to your account ends (DR-149), and every personal
    access token you have is revoked (DR-157). No app or API token may change
    your password.
    '''
    permission_classes = [permissions.IsAuthenticated]
    people_only = True

    def post(self, request):
        user = request.user
        current = request.data.get('current_password') or ''
        new = request.data.get('new_password') or ''
        if not user.check_password(current):
            return Response({'current_password': ['That isn\'t your current password.']},
                            status=status.HTTP_400_BAD_REQUEST)
        problems = serializers.password_problems(new, user) if new \
            else ['This field is required.']
        if not problems and new == current:
            problems = ['Choose a password different from your current one.']
        if problems:
            return Response({'new_password': problems}, status=status.HTTP_400_BAD_REQUEST)
        accounts.set_password(user, new, must_change=False)
        update_session_auth_hash(request, user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetRequestView(APIView):
    '''
    POST /api/password-reset `{email}` → 202, always with the same answer, so
    it doesn't reveal which addresses have accounts. Emails a set-password link
    to each active user with that address and a Camphoric permission group.
    Throttled (`password_reset`).
    '''
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'password_reset'
    ANSWER = ('If an account uses that address, we\'ve emailed it a link to choose a new '
              'password.')

    def post(self, request):
        email = str(request.data.get('email') or '').strip()
        if email:
            for user in User.objects.filter(email__iexact=email, is_active=True):
                if roles.role_of(user) is None:
                    continue
                try:
                    accounts.send_password_link(user, request=request)
                except accounts.AccountError as error:
                    logger.warning(f'password reset for {user.username} not sent: {error}')
        return Response({'detail': self.ANSWER}, status=status.HTTP_202_ACCEPTED)


class PasswordResetView(APIView):
    '''
    A set-password link (SPEC DR-52). GET /api/password-reset/<uid>/<token> →
    `{username}` while the link works; POST `{new_password}` → 204 sets the
    password (and clears a must-change flag), and revokes their apps' access and
    API tokens. A
    used, expired or wrong link is a 400. It doesn't sign the user in.
    '''
    permission_classes = [permissions.AllowAny]
    INVALID = 'This link has expired or has already been used.'

    def get(self, request, uidb64, token):
        user = accounts.user_from_link(uidb64, token)
        if user is None:
            return Response({'detail': self.INVALID}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'username': user.username})

    def post(self, request, uidb64, token):
        user = accounts.user_from_link(uidb64, token)
        if user is None:
            return Response({'detail': self.INVALID}, status=status.HTTP_400_BAD_REQUEST)
        password = request.data.get('new_password') or ''
        problems = serializers.password_problems(password, user) if password \
            else ['This field is required.']
        if problems:
            return Response({'new_password': problems}, status=status.HTTP_400_BAD_REQUEST)
        accounts.set_password(user, password, must_change=False)
        return Response(status=status.HTTP_204_NO_CONTENT)


class InvitationError(Exception):
    def __init__(self, user_message):
        self.user_message = user_message


INVITATION_REDEEMED = 'Sorry, that invitation code has already been redeemed'


def invitation_not_found(email, code):
    return f'Sorry, we couldn\'t find an invitation for "{email}" with code "{code}"'


def parsed_uuid(value):
    '''`value` as a UUID, or None if it isn't one, which finds nothing.'''
    try:
        return uuid.UUID(str(value))
    except ValueError:
        return None


def invitation_credentials(request):
    '''The invitation's email and code the request gives, either possibly None.'''
    if (request.method == 'POST' and isinstance(request.data, dict)
            and isinstance(request.data.get('invitation'), dict)):
        return (request.data['invitation'].get('recipient_email'),
                request.data['invitation'].get('invitation_code'))
    return request.query_params.get('email'), request.query_params.get('code')


class InvitationLookupThrottle(SimpleRateThrottle):
    '''
    Looking up an invitation by its email and code — opening the registration
    page with one, or submitting it (`invitation_lookup`, per client address) —
    so codes can't be tried quickly. Requests without one aren't throttled.
    '''
    scope = 'invitation_lookup'

    def allow_request(self, request, view):
        email, code = invitation_credentials(request)
        if not (email and code):
            return True
        return super().allow_request(request, view)

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


class PromoCodeRejected(APIException):
    '''
    A registration submitted with a promo code the registrant can't use: a 400
    whose `detail` the form shows as is (SPEC DR-67).
    '''
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = 'promo_code'
    default_detail = 'That promo code isn\'t valid for this event.'


def usable_promo_code(event, code, registration_type):
    '''
    The event's code the registrant typed, if a registrant of `registration_type`
    (None: not invited) may use it now; PromoCodeRejected, saying why, if not
    (SPEC DR-67, DR-107).
    '''
    # Postgres can't look for a NUL, and nothing holds one.
    usable = isinstance(code, str) and '\x00' not in code
    promo_code = models.PromoCode.find_valid(event, code) if usable else None
    if promo_code is None:
        raise PromoCodeRejected()
    if not promo_code.is_for(registration_type):
        raise PromoCodeRejected(
            'That promo code can only be used with an invitation.' if registration_type is None
            else 'That promo code can\'t be used with this registration type.')
    return promo_code


class InvitationRejected(APIException):
    '''
    A registration submitted with an invitation that's no good: a 400 whose
    `detail` is the message for the registrant, which the form shows as is.
    '''
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = 'invitation'


class InvitationRedeemed(serializers.Conflict):
    '''
    Completing a registration started with an invitation that another
    registration has since redeemed (#803): a 409 whose `detail` the payment
    page shows. Several registrations may start with one invitation; only the
    first completed gets it.
    '''
    def __init__(self):
        super().__init__({
            'detail': 'Sorry, that invitation code has already been redeemed by another '
                      'registration.',
            'code': 'invitation_redeemed',
        })


class RegistrationNotFound(NotFound):
    '''
    A register step names a registration the server doesn't have: an organizer
    deleted it, it was purged as incomplete (DR-76), or a save reopened it after
    its lodging filled up (DR-142). The `code` tells the
    browser to forget the one it saved and send the form again (SPEC §7.1).
    '''
    def __init__(self):
        super().__init__({
            'detail': 'We couldn\'t find your earlier registration. Please send the form again.',
            'code': 'registration_not_found',
        })


def check_storable(data):
    '''
    Refuse half of a character, which text can't hold, a number too large for
    JSON, which reads as infinity, or a NUL, which Postgres won't store in JSON or
    text. Returns the size of `data` as JSON.
    '''
    try:
        encoded = json.dumps(data, ensure_ascii=False, allow_nan=False, default=str)
        size = len(encoded.encode())
    except ValueError:
        size = None
    # JSON writes a NUL as \u0000, and an answer with those letters in it as \\u0000.
    if size is None or re.search(r'(?<!\\)(\\\\)*\\u0000', encoded):
        raise ValidationError({'formData': 'This form holds something we can\'t save.'})
    return size


def new_draft(event, wanted):
    '''
    A new draft, under the uuid the browser chose for it (#953) unless that's no uuid
    or another event's draft, or a registration, has it. One of this event's started
    since the caller looked makes saving it collide, which the caller takes as that.
    '''
    draft = models.RegistrationDraft(event=event)
    taken = (models.RegistrationDraft.objects.filter(uuid=wanted).exclude(event=event).exists()
             or models.Registration.all_objects.filter(uuid=wanted).exists())
    if wanted is not None and not taken:
        draft.uuid = wanted
    return draft


def reopen_token(draft):
    '''What a save sends to reopen this submission of a draft (DR-142).'''
    return draft.submitted_at.isoformat()


def price_quote(server_pricing_results, payment_options):
    '''
    A digest of what a payment page asks for, which its buttons send back: a draft
    is completed only at the price the page was showing (DR-140). The total, each
    option's name (what a button sends) and amounts, the default and the handling
    percent; not the options' titles or descriptions, which change no amount (#958),
    nor the pricing's other lines, which may read the clock without changing what's asked.
    '''
    total = invoices.money((server_pricing_results or {}).get('total'))
    options = payment_options['paymentOptions']
    asked = [
        str(total), options.get('default'), payment_options['handlingPercent'],
        [[option['name'], option['amount'], option['handling']] for option in options['options']],
    ]
    return hashlib.sha256(json.dumps(asked).encode()).hexdigest()


class DraftRepriced(Exception):
    '''
    What a draft's page showed isn't its price as it's completed: the pricing, the
    payment options or a date they read has changed. No one is charged what they
    haven't seen (DR-140). Raised before anything is saved; RegisterView.post answers it.
    '''
    def __init__(self, draft):
        super().__init__()
        self.draft = draft


class LodgingTaken(serializers.Conflict):
    '''
    The lodging a submitted draft asked for has filled up since: a bed is only
    taken as a registration is completed (DR-140). The browser goes back to the form,
    and its saves reopen the draft with `reopen`, which names this submission of it:
    one sent again since takes no save from before (DR-142).
    '''
    def __init__(self, message, draft):
        super().__init__({
            'detail': message, 'code': 'lodging_unavailable', 'reopen': reopen_token(draft)})


class RegistrationThrottled(Throttled):
    '''
    Too many registration steps from one address (the `register` throttle): a
    429 whose `detail` is shown to the registrant, so it's in plain words.
    '''
    default_detail = 'Too many registration requests have come from your connection.'
    extra_detail_singular = 'Please wait {wait} second and try again.'
    extra_detail_plural = 'Please wait {wait} seconds and try again.'


class DraftsFull(Throttled):
    '''
    The event holds as many drafts nobody has sent as it may (DR-144): a save that
    would start another is a 429, which the browser waits out without a word.
    '''
    default_detail = 'Your answers can\'t be saved just now.'
    WAIT = 10 * 60


class EventList(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        '''
        Return an array of objects with the following keys:
        - name: event name
        - url: url to the registration form for the event
        - open: whether registration is open for this event
        - registration_start: when registration opens (ISO, with offset), or null
        - registration_end: when registration closes (ISO, with offset), or null
        - time_zone: the event's time zone, to show those times in

        Events whose registration closed more than 3 months ago are omitted;
        events with no registration close date are always included.
        `?organization=<id>` lists one organization's events.
        '''
        cutoff = timezone.now() - relativedelta(months=3)
        events = models.Event.objects.exclude(registration_end__lt=cutoff)
        # Pages that embed this public list may add query parameters of their
        # own, so it ignores any it doesn't know, and an organization that
        # isn't an id.
        organization = request.query_params.get('organization', '')
        # isascii: isdigit alone passes digits int() refuses, such as '²'.
        if organization.isascii() and organization.isdigit():
            events = events.filter(organization_id=organization)

        def iso_or_none(value):
            return value.isoformat() if value else None

        def map_event(event):
            return {
                'name': event.name,
                'url': f"/events/{event.id}/register",
                'open': event.is_open(),
                'registration_start': iso_or_none(event.registration_start),
                'registration_end': iso_or_none(event.registration_end),
                'time_zone': event.time_zone,
            }
        response_data = list(map(map_event, events))
        return Response(response_data)


template_sender = confirmations.template_sender
queue_report = confirmations.queue_report


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    # Two throttles, per client address: opening or submitting an invitation's
    # email and code (any request, InvitationLookupThrottle), and the anonymous
    # POST steps (`register`): anyone may post, and each registration can make
    # campers and send a confirmation email (#801).
    throttle_classes = [InvitationLookupThrottle, ScopedRateThrottle]
    throttle_scope = 'register'

    def get_throttles(self):
        throttles = [InvitationLookupThrottle()]
        request = self.request
        if request.method != 'POST' or request.user.is_authenticated:
            # Signed-in users (staff, the event importer, bulk tools) have
            # accounts an admin gave them.
            return throttles
        if (request.data.get('step') == 'payment'
                and request.data.get('paymentType') in invoices.ONLINE_TYPES):
            # Capturing a PayPal order: a 429 would throw away the payer's
            # approval, and it can only take an order the server made for a
            # registration the throttled steps already completed.
            return throttles
        return throttles + [ScopedRateThrottle()]

    def throttled(self, request, wait):
        raise RegistrationThrottled(wait)

    def get(self, request, event_id=None, format=None):
        '''
        Return an object with the following keys:
        - dataSchema: JSON schema to be used to render the registration form
        - uiSchema: react-jsonschema-form uses this to control form layout
        - pricing: key-value object with pricing variables
        - pricingLogic: Has keys: camper (camper level calculations) and
            registration (registration level calculations), which are each key-value
            objects describing the pricing components at the camper and registration
            level respectively. The key is an identifier for pricing component and
            the value is a JsonLogic* expression to calculate that component. All
            components will be summed together to calculate the final price. See
            test_pricing_fields() in test_views.py for an example.

        * http://jsonlogic.com/
        '''
        event = get_object_or_404(models.Event, id=event_id)

        (schema, ui_schema) = self.get_form_schema(event)

        response_data = {
            'draftRetentionDays': settings.CAMPHORIC_INCOMPLETE_RETENTION_DAYS,
            'dataSchema': schema,
            'uiSchema': ui_schema,
            'event': pricing.get_event_attributes(event),
            'pricing': event.pricing or {},
            'preSubmitTemplate': event.pre_submit_template or '',
            'templateVars': event.registration_template_vars or {},
            'registrationErrorMessages': event.registration_error_messages or {},
            'pricingLogic': {
                'camper': event.camper_pricing_logic or {},
                'registration': event.registration_pricing_logic or {},
            },
        }

        # The organization's public terms, its privacy policy among them, to link to
        # (DR-145, DR-153).
        response_data['privacyPolicy'] = {
            'organization': event.organization_id,
        } if contracts.latest_contract(event.organization_id) else None

        if event.paypal_enabled and event.paypal_client_id:
            response_data['payPalOptions'] = {
                'clientId': event.paypal_client_id,
            }

        invitation = None
        try:
            invitation = self.find_invitation(request, event)
        except InvitationError as e:
            response_data['invitationError'] = e.user_message

        # Whether to offer a promo code field at all: one this registrant could
        # use now (SPEC DR-67, DR-107).
        registration_type = invitation.registration_type if invitation else None
        response_data['hasPromoCodes'] = any(
            promo_code.is_valid() and promo_code.is_for(registration_type)
            for promo_code in event.promo_codes.prefetch_related('excluded_registration_types'))

        if invitation:
            response_data['invitation'] = {
                'recipient_name': invitation.recipient_name,
                'recipient_email': invitation.recipient_email,
                'invitation_code': invitation.invitation_code,
            }
            response_data['registrationType'] = {
                'name': invitation.registration_type.name,
                'label': invitation.registration_type.label,
            }
            response_data = self.apply_invitation_overrides(invitation, response_data)

        return Response(response_data)

    STEPS = ('registration', 'payment-step', 'paypal-order', 'payment', 'finish')

    def post(self, request, event_id=None, format=None):
        '''
        The registration flow (SPEC §7, §9.7):

        - `registration`: the form; checks it, prices it, marks its draft as
          submitted (DR-140) and returns its price and payment options.
        - `payment-step`: that payment step again, as it is now: a page reopened
          later shows what's due (an organizer may have changed it, DR-105).
        - `paypal-order`: the PayPal or Card button. Makes the registration from
          its draft, which completes it, makes or updates its invoice, and creates
          the PayPal order. For a draft it sends back the payment step's `quote`.
        - `payment`: pay by check (or complete a $0 registration), which makes the
          registration from its draft (sending back its `quote`), or capture an
          approved PayPal order.
        - `finish`: finish without paying now, after a PayPal attempt didn't go
          through.

        A step after `registration` naming a registration the server doesn't have
        is a 404 with the code `registration_not_found`. The name is the same
        before and after completing: a submitted draft's uuid is its registration's.
        '''
        event = get_object_or_404(models.Event, id=event_id)
        step = request.data.get('step', 'registration')
        if step == 'registration':
            return self.post_registration(request, event)
        if step == 'payment-step':
            return self.post_payment_step(request, event)
        try:
            if step == 'paypal-order':
                return self.post_paypal_order(request, event)
            if step == 'payment':
                return self.post_payment(request, event)
        except DraftRepriced as repriced:
            return self.repriced_response(repriced)
        if step == 'finish':
            return self.post_finish(request, event)
        raise ValidationError(
            {'step': 'Invalid value: must be one of ' + ', '.join(f'"{s}"' for s in self.STEPS)})

    @transaction.atomic
    def post_registration(self, request, event):
        '''
        Check the whole form, price it and mark its draft as submitted, ready for
        the payment step (DR-140). Nothing else is saved until it's completed.
        '''
        check_storable(request.data)
        form_data = request.data.get('formData')
        if form_data is None:
            raise ValidationError({'formData': 'This field is required.'})
        client_reported_pricing = request.data.get('pricingResults')
        if client_reported_pricing is None:
            raise ValidationError({'pricingResults': 'This field is required.'})
        invitation = None
        try:
            invitation = self.find_invitation(request, event)
        except InvitationError as e:
            raise InvitationRejected(e.user_message)
        # Outside the registration dates only an invitation gets in, so special
        # registration types can register after it closes (or before it opens).
        # A registration already accepted can always go on to pay.
        if invitation is None and not event.is_open():
            raise serializers.Conflict('Registration for this event is closed.')

        self.validate_form_data(event, form_data)

        registration, campers = self.deserialize_form_data(event, copy.deepcopy(form_data))

        if invitation:
            registration.registration_type = invitation.registration_type

        registration.promo_code = self.find_promo_code(
            request, event, registration.registration_type)

        # Locked first, as completing takes it, then the lodging, then the invitation.
        draft_uuid = parsed_uuid(request.data.get('draftUUID'))
        draft = (models.RegistrationDraft.objects.select_for_update()
                 .filter(event=event, uuid=draft_uuid).first()
                 or new_draft(event, draft_uuid))

        # It comes before pricing, which reads the requested lodging.
        problem = self.requested_lodging_problem(event, campers)
        if problem:
            index, message = problem
            raise ValidationError({f'campers.{index}.lodging.lodging_requested.id': [message]})

        try:
            server_pricing_results = pricing.calculate_price(registration, campers)
            shown = self.payment_options(event, server_pricing_results)
            asked = [invoices.money(server_pricing_results.get('total')), *(
                invoices.money(option['amount']) + invoices.money(option['handling'])
                for option in shown['paymentOptions']['options'])]
        except decimal.InvalidOperation:  # past even what Decimal holds
            asked = None
        # More than an invoice holds, as from a priced number field with no maximum (#956).
        if asked is None or max(asked) > invoices.MAX_AMOUNT:
            raise ValidationError({'formData': 'A number in this form makes its price too large.'})

        if invitation:
            # Locked, as completing takes it: one completed since it was found
            # keeps it, and this registration is refused (#803).
            invitation = models.Invitation.objects.select_for_update().filter(
                pk=invitation.pk).first()
            if invitation is None:  # deleted since it was found
                raise InvitationRejected(invitation_not_found(*invitation_credentials(request)))
            if invitation.is_redeemed():
                raise InvitationRejected(INVITATION_REDEEMED)

        created = draft.pk is None
        draft.form_data = form_data
        draft.registrant_email = form_data['registrant_email']
        draft.invitation = invitation
        draft.registration_type = registration.registration_type
        draft.promo_code = registration.promo_code
        draft.server_pricing_results = server_pricing_results
        draft.client_reported_pricing = client_reported_pricing
        draft.submitted_at = draft.last_activity_at = timezone.now()
        try:
            with transaction.atomic():
                draft.save()
        except IntegrityError:
            # A save started a draft under the same uuid as this went: this sends it.
            draft.pk = (models.RegistrationDraft.objects.select_for_update()
                        .values_list('pk', flat=True).get(event=event, uuid=draft.uuid))
            draft.save(force_update=True)
            created = False
        live.notify_draft(draft, 'created' if created else 'updated')

        return Response({
            'registrationUUID': draft.uuid,
            'serverPricingResults': server_pricing_results,
            **shown,
        })

    @staticmethod
    def requested_lodging_problem(event, campers):
        '''
        What's wrong with lodging the form wouldn't offer: another event's, a hidden
        one, or one without room for these campers (#795), as (camper index, message),
        or None. Locks the event's root lodging first, so registrations asking for
        lodging wait their turn and count the campers saved before them; the lock
        holds until the transaction commits, so of two completing for the last bed
        the second sees the first.
        '''
        requested_ids = [camper.lodging_id for camper in campers]
        if all(lodging_id is None for lodging_id in requested_ids):
            return None
        # No key update: it queues registrations without blocking campers saved into the root.
        list(models.Lodging.objects.select_for_update(no_key=True)
             .filter(event=event, parent__isnull=True))
        return registration_lodging_problem(LodgingTree(event).build(), requested_ids)

    @classmethod
    def draft_registration(cls, draft):
        '''The registration and campers a submitted draft's answers make, unsaved.'''
        form_data = copy.deepcopy(draft.form_data)
        registration, campers = cls.deserialize_form_data(draft.event, form_data)
        registration.uuid = draft.uuid
        registration.registration_type = draft.registration_type
        registration.promo_code = draft.promo_code
        # It was registered when it was submitted: pricing's early-bird dates go by this.
        registration.created_at = draft.submitted_at
        return registration, campers

    @classmethod
    def registration_from_draft(cls, draft, quote):
        '''
        A payment button was pressed: the draft becomes its registration and campers,
        completed and unpaid (DR-91, DR-140), redeeming the invitation it was started
        with, if any. Lodging is checked again: nothing held it while the draft waited
        to be paid for. `quote` is what the page was showing, and a page showing anything
        else is refused. Without one, as from the event importer or a page loaded before
        there were quotes, it's held to the price the draft holds. Call it in a
        transaction, and a refusal leaves the draft.
        '''
        event = draft.event
        registration, campers = cls.draft_registration(draft)
        registration.started_with_invitation = draft.invitation
        registration.client_reported_pricing = draft.client_reported_pricing
        problem = cls.requested_lodging_problem(event, campers)
        if problem:
            raise LodgingTaken(problem[1], draft)

        registration.completed_at = timezone.now()
        server_pricing_results = pricing.calculate_price(registration, campers)
        shown = quote or cls.payment_options(event, draft.server_pricing_results)['quote']
        if shown != cls.payment_options(event, server_pricing_results)['quote']:
            raise DraftRepriced(draft)
        registration.server_pricing_results = server_pricing_results
        registration.save_without_recalc()
        models.Registration.all_objects.filter(pk=registration.pk).update(
            created_at=draft.submitted_at)

        # Each record is saved with its price already worked out, once.
        camper_pricing = server_pricing_results['campers']
        for index, camper in enumerate(campers):
            camper.server_pricing_results = camper_pricing[index]
            camper.sequence = index
            camper.save_without_recalc()
        cls.redeem_invitation(registration)
        live.notify_draft(draft, 'deleted')
        draft.delete()
        return models.Registration.objects.select_for_update().get(pk=registration.pk)

    def post_payment_step(self, request, event):
        '''The registration's payment step as it is now (DR-105); 404 if it isn't this event's.'''
        draft = self.submitted_draft(request, event)
        if draft is not None:
            return Response(self.draft_payment_step(draft))
        registration = self.named_registration(
            request, models.Registration.objects.filter(event=event))
        return Response(self.payment_step(registration))

    def draft_payment_step(self, draft):
        '''
        What the payment page shows for a submitted draft: its price now, which the
        draft takes. A public step counts as activity (DR-140): the page is back to pay.
        '''
        try:
            draft.server_pricing_results = pricing.calculate_price(*self.draft_registration(draft))
        except models.Lodging.DoesNotExist:
            pass  # Its price stands: a payment button says the lodging has gone.
        drafts = models.RegistrationDraft.objects.filter(
            pk=draft.pk, submitted_at=draft.submitted_at)
        drafts.update(server_pricing_results=draft.server_pricing_results,
                      last_activity_at=timezone.now())
        return {
            'registrationUUID': draft.uuid,
            'serverPricingResults': draft.server_pricing_results,
            **self.payment_options(draft.event, draft.server_pricing_results),
            'invoiceCancelled': False,
            'paymentProcessing': False,
        }

    def repriced_response(self, repriced):
        '''The page is sent what's due now, to choose again.'''
        return Response({
            'detail': 'The amount due on your registration has changed. '
                      'Please check it and choose again.',
            'code': 'invoice_changed',
            'invoice': None,
            'paymentStep': self.draft_payment_step(repriced.draft),
        }, status=status.HTTP_409_CONFLICT)

    def payment_step(self, registration):
        '''What the payment page shows: the price and, from the server, the options.'''
        return {
            'registrationUUID': registration.uuid,
            'serverPricingResults': registration.server_pricing_results,
            **self.quoted(
                registration.event, registration.server_pricing_results,
                *invoices.registration_payment_options(registration)),
            # Nothing to pay: the page says to contact the organizers.
            'invoiceCancelled': invoices.cancelled_registration_invoice(registration),
            # PayPal is still processing their payment: the page says not to pay again.
            'paymentProcessing': invoices.capture_processing(
                invoices.registration_invoice(registration)),
        }

    @classmethod
    def payment_options(cls, event, server_pricing_results):
        '''The payment options, worked out on the server (#675), quoted for a draft.'''
        return cls.quoted(
            event, server_pricing_results, *invoices.payment_options(event, server_pricing_results))

    @staticmethod
    def quoted(event, server_pricing_results, meta, options):
        '''
        The options as a page shows them, the handling percent, and the `quote` its
        payment buttons send back for them.
        '''
        online = event.paypal_enabled and event.epayment_handling
        shown = {
            'paymentOptions': {**meta, 'options': [option.as_dict() for option in options]},
            'handlingPercent': float(event.epayment_handling) if online else None,
        }
        return {**shown, 'quote': price_quote(server_pricing_results, shown)}

    def find_promo_code(self, request, event, registration_type):
        '''The promo code the registrant entered, if any; one they can't use is refused.'''
        code = request.data.get('promoCode')
        if not isinstance(code, str) or not code.strip():
            return None
        return usable_promo_code(event, code, registration_type)

    @staticmethod
    def named_registration(request, registrations=models.Registration.objects):
        '''
        The registration the request's `registrationUUID` names, from
        `registrations`; one that isn't there (or an id that isn't one) is
        `registration_not_found`.
        '''
        registration_uuid = request.data.get('registrationUUID')
        if registration_uuid is None:
            raise ValidationError({'registrationUUID': 'This field is required.'})
        registration = registrations.filter(uuid=parsed_uuid(registration_uuid)).first()
        if registration is None:
            raise RegistrationNotFound()
        return registration

    @staticmethod
    def submitted_draft(request, event, locked=False):
        '''The submitted draft the request's `registrationUUID` names, if there is one.'''
        drafts = models.RegistrationDraft.objects.filter(
            event=event, submitted_at__isnull=False,
            uuid=parsed_uuid(request.data.get('registrationUUID')))
        return (drafts.select_for_update() if locked else drafts).first()

    @classmethod
    def registration_to_complete(cls, request, event):
        '''
        The registration the request names, locked, made from its draft if it's
        one. A second POST waits for the first's lock on the draft, finds it gone,
        and then sees the registration the first made.
        '''
        draft = cls.submitted_draft(request, event, locked=True)
        if draft is not None:
            return cls.registration_from_draft(draft, request.data.get('quote'))
        return cls.locked_registration(request, event)

    @classmethod
    def locked_registration(cls, request, event):
        '''
        The registration the request names, locked: a repeated or concurrent POST
        (a retry, a double click) waits for the first, then sees what it did. Only
        this event's, whose settings the step checks it against.
        '''
        return cls.named_registration(
            request, models.Registration.objects.select_for_update().filter(event=event))

    @staticmethod
    def payment_type(request, event, online=None):
        payment_type = request.data.get('paymentType')
        if payment_type is None and online is False:
            return models.PaymentType.CHECK  # e.g. completing a $0 registration
        if payment_type is None:
            raise ValidationError({'paymentType': 'This field is required'})
        allowed = event.valid_payment_types
        if online is not None:
            allowed = [t for t in allowed if (t in invoices.ONLINE_TYPES) == online]
        if payment_type not in allowed:
            raise ValidationError({
                'paymentType': 'Invalid value: must be one of ' + ', '.join(allowed)
            })
        return payment_type

    @classmethod
    def chosen_option(cls, request, registration):
        '''
        The payment option the registrant chose, by name (the default if none).
        A browser loaded before options moved to the server sends the old shape:
        it's asked to reload rather than trusted (its PayPal order, if any, was
        never captured by the server, so no money moved). Once an organizer has
        set the invoice it's the only option: a page still showing the old ones
        is refused (`invoice_changed`), and sent the fresh ones (DR-105). So is a
        page whose `quote` isn't what the step asks for now (DR-140).
        '''
        if 'paymentData' in request.data or 'payPalResponse' in request.data:
            raise serializers.Conflict(
                'This page is out of date. Please reload it and try again.')
        if invoices.cancelled_registration_invoice(registration):
            raise invoices.PaymentProblem('cancelled', invoices.INVOICE_CANCELLED)
        name = request.data.get('paymentOption')
        meta, options = invoices.registration_payment_options(registration)
        quote = request.data.get('quote')
        shown = cls.quoted(registration.event, registration.server_pricing_results, meta, options)
        if quote and quote != shown['quote'] and cls.payable(registration):
            raise invoices.PaymentProblem('invoice_changed', invoices.INVOICE_CHANGED)
        option = next((o for o in options if o.name == (name or meta['default'])), None)
        if option is None and invoices.organizer_set(invoices.registration_invoice(registration)):
            raise invoices.PaymentProblem('invoice_changed', invoices.INVOICE_CHANGED)
        if option is None:
            raise ValidationError({'paymentOption': f'There\'s no payment option "{name}".'})
        return option

    @staticmethod
    def payable(registration):
        '''The registration invoice can still change: nothing has been paid on it.'''
        return not invoices.has_payments(invoices.registration_invoice(registration))

    @classmethod
    def refuse_if_paid(cls, registration):
        if not cls.payable(registration):
            raise serializers.Conflict('This registration has already been paid.')

    @staticmethod
    def redeem_invitation(registration):
        '''
        Link the registration's invitation to it, or InvitationRedeemed if another
        registration completed with it first (#803). The invitation is locked, so
        two registrations completing with it at once take turns.
        '''
        if registration.started_with_invitation_id is None:
            return
        invitation = models.Invitation.objects.select_for_update().filter(
            id=registration.started_with_invitation_id).first()
        if invitation is None:
            return
        if invitation.is_redeemed(other_than=registration):
            raise InvitationRedeemed()
        invitation.registration = registration
        invitation.save()

    def problem_response(self, request, registration, problem):
        data = {
            'detail': problem.message,
            'code': problem.code,
            'invoice': self.invoice_data(invoices.registration_invoice(registration)),
        }
        if problem.code == 'invoice_changed':
            data['paymentStep'] = self.payment_step(registration)
        return Response(data, status=problem.http_status)

    def invoice_data(self, invoice):
        if invoice is None:
            return None
        return serializers.InvoiceSerializer(invoice, context={'request': self.request}).data

    def post_paypal_order(self, request, event):
        '''
        The PayPal or Card button: complete the registration, make or rewrite its
        invoice for the chosen option, and create the PayPal order for it, with
        the handling fee (DR-90, DR-91). Returns `{orderID, total, handling}`.
        Once an organizer has changed the invoice, it's the one option; a page
        showing the old ones, or a cancelled invoice, is refused (DR-105).
        '''
        payment_type = self.payment_type(request, event, online=True)
        if not event.paypal_client_id:
            raise serializers.Conflict('This event doesn\'t take payments online.')
        with transaction.atomic():
            registration = self.registration_to_complete(request, event)
            try:
                option = self.chosen_option(request, registration)
            except invoices.PaymentProblem as problem:
                return self.problem_response(request, registration, problem)
            self.refuse_if_paid(registration)
            if option.amount <= 0:
                raise ValidationError({'paymentOption': 'Nothing is due for this option.'})
        # Committed: a draft's lodging lock mustn't be held while PayPal is asked, which
        # would hold up every registration for the event's lodging (DR-140).
        with transaction.atomic():
            registration = self.locked_registration(request, event)
            # Again, under the lock that writes the invoice: a capture may have paid it since.
            self.refuse_if_paid(registration)
            try:
                # Chosen again too, from the price as it stands under this lock: an
                # organizer's edit since would otherwise leave the invoice on the old one.
                option = self.chosen_option(request, registration)
                if option.amount <= 0:
                    raise ValidationError({'paymentOption': 'Nothing is due for this option.'})
                invoice = invoices.prepare_registration_invoice(
                    registration, option, payment_type)
                due, fee = invoices.order_amounts(invoice)
                order_id = invoices.create_paypal_order(invoice, payment_type)
            except invoices.PaymentProblem as problem:
                return self.problem_response(request, registration, problem)
            # What the invoice asks: the option, unless an organizer changed it (DR-105).
            return Response({
                'orderID': order_id,
                'total': float(due + fee),
                'handling': float(fee),
                'invoice': self.invoice_data(invoice),
            })

    def post_payment(self, request, event):
        '''
        Pay by check (the chosen option; nothing to choose for a $0 registration),
        or capture the PayPal order the registrant approved. Either way the
        registration is completed and its confirmation sent; a PayPal payment
        that doesn't go through leaves it completed and unpaid, and says why.
        A registration invoice the organizers cancelled, or a page showing options
        from before they changed it, is refused (DR-105).
        '''
        payment_type = request.data.get('paymentType') or models.PaymentType.CHECK
        if payment_type in invoices.ONLINE_TYPES:
            self.payment_type(request, event, online=True)
            return self.capture(request, event, payment_type)
        with transaction.atomic():
            registration = self.registration_to_complete(request, event)
            self.payment_type(request, event, online=False)
            if not self.payable(registration):
                # Already paid: the same result again, without a second email.
                return Response(self.payment_result(request, registration))
            total = invoices.money((registration.server_pricing_results or {}).get('total'))
            # An invoice from before the price fell to nothing is rewritten too.
            invoice = invoices.registration_invoice(registration)
            if total > 0 or 'paymentOption' in request.data or invoice is not None:
                try:
                    option = self.chosen_option(request, registration)
                    invoices.prepare_registration_invoice(registration, option, payment_type)
                except invoices.PaymentProblem as problem:
                    return self.problem_response(request, registration, problem)
            error = confirmations.send_confirmation(registration, request)
            return Response(self.payment_result(request, registration, error))

    def capture(self, request, event, payment_type):
        '''
        Capture the approved PayPal order. As on the pay page, no transaction is
        open, so capture_paypal_order's own commits (holding the registration and
        invoice meanwhile): once PayPal has the money, the payment, or the problem
        email, is on record whatever goes wrong after (#804). The confirmation and
        the reply follow, with the registration locked again.
        '''
        order_id = request.data.get('paypalOrderId')
        if not order_id:
            if 'payPalResponse' in request.data:
                raise serializers.Conflict(
                    'This page is out of date. Please reload it and try again.')
            raise ValidationError({'paypalOrderId': 'This field is required.'})
        if self.submitted_draft(request, event) is not None:
            raise serializers.Conflict('There\'s no PayPal payment waiting for this registration.')
        registration = self.named_registration(
            request, models.Registration.objects.filter(event=event))
        invoice = invoices.registration_invoice(registration)
        if invoice is None:
            raise serializers.Conflict('There\'s no PayPal payment waiting for this registration.')
        problem = None
        try:
            invoices.capture_paypal_order(
                invoice, order_id, payment_type, notes='Initial payment', request=request)
        except invoices.PaymentProblem as raised:
            problem = raised
        with transaction.atomic():
            registration = self.locked_registration(request, event)
            error = None
            if problem is None or problem.code in ('unknown', 'pending'):
                # After a lost answer money may have moved, and a pending
                # capture did move it: the registrant is told not to pay
                # again, and gets their confirmation now.
                error = confirmations.send_confirmation(registration, request)
            if problem is not None:
                return self.problem_response(request, registration, problem)
            return Response(self.payment_result(request, registration, error))

    def post_finish(self, request, event):
        '''Finish without paying now: the confirmation says what's still due.'''
        if self.submitted_draft(request, event) is not None:
            raise serializers.Conflict('Choose how to pay first.')
        with transaction.atomic():
            registration = self.locked_registration(request, event)
            if registration.confirmation_sent_at is None:
                invoices.clear_unpaid_online_choice(registration)
            error = confirmations.send_confirmation(registration, request)
            return Response(self.payment_result(request, registration, error))

    def payment_result(self, request, registration, email_error=None):
        '''`email_error`: why the confirmation just sent couldn't be queued, if it couldn't.'''
        registration.refresh_from_db()
        return {
            # Rendered on the server (markdown); the client only displays it (SPEC §7.3).
            'confirmationPage': self.confirmation_page(request, registration),
            'serverPricingResults': registration.server_pricing_results,
            # The confirmation couldn't be queued. Delivery happens later, so a
            # delivery failure shows in the email history, not here.
            'emailError': bool(email_error)
            or confirmations.confirmation_email_problem(registration),
            'invoice': self.invoice_data(invoices.registration_invoice(registration)),
            'ledger': invoices.ledger(registration).as_dict(),
        }

    @staticmethod
    def confirmation_page(request, registration):
        '''
        The rendered confirmation page (markdown). If it can't be rendered, the
        registrant gets a short generic message and the organizer a report
        (SPEC §7.3, DR-42).
        '''
        result = render_confirmation_page(registration, request=request)
        if result.ok:
            return result.output
        subject, body = page_failure_report(registration, result.diagnostics, request=request)
        logger.error(f'{subject}\n{body}')
        queue_report(registration, models.EmailMessageKind.PAGE_REPORT, subject, body)
        return FALLBACK_PAGE

    @classmethod
    def get_form_schema(cls, event):
        (lodging_schema, lodging_ui_schema) = get_lodging_schema(event)

        schema = {
            **event.registration_schema,
            'definitions': {
                **event.registration_schema.get('definitions', {}),
                'camper': {
                    **event.camper_schema,
                    'properties': {
                        **event.camper_schema.get('properties', {}),
                        'lodging': lodging_schema,
                    },
                } if lodging_schema else event.camper_schema,
            },
            'required': [
                *event.registration_schema.get('required', []),
                'registrant_email',
            ],
            'properties': {
                'registrant_email': {
                    'type': 'string',
                    # Checked by email_address.FORMAT_CHECKER here and by
                    # the same rule in the browser (SPEC DR-166).
                    'format': 'email',
                    'maxLength': 254,  # the field's
                    'title': 'Registrant email',
                },
                **event.registration_schema.get('properties', {}),
                'campers': {
                    'type': 'array',
                    'minItems': 1,
                    'maxItems': 20,
                    'items': {
                        '$ref': '#/definitions/camper',
                    },
                },
            },
        }

        # The server supplies the lodging field's uiSchema (the cascading
        # selector, disabled full nodes, the comments textarea); merge it
        # per field so an event can still add to a field (e.g. a
        # `ui:description` on `lodging_comments`) without losing the
        # server's widget settings.
        event_lodging_ui = (event.registration_ui_schema
                            .get('campers', {})
                            .get('items', {})
                            .get('lodging', {}))
        lodging_ui = {**event_lodging_ui}
        for key, value in (lodging_ui_schema or {}).items():
            existing = lodging_ui.get(key)
            if isinstance(value, dict) and isinstance(existing, dict):
                lodging_ui[key] = {**value, **existing}
            else:
                lodging_ui[key] = value

        ui_schema = {
            **event.registration_ui_schema,
            'campers': {
                **event.registration_ui_schema.get('campers', {}),
                'items': {
                    **event.registration_ui_schema.get('campers', {}).get('items', {}),
                    'lodging': lodging_ui,
                },
            },
        }

        return schema, ui_schema

    @classmethod
    def validate_form_data(cls, event, form_data):
        (schema, _) = cls.get_form_schema(event)
        # Draft 7, as the registration form validates in the browser: event
        # schemas declare no $schema, and the newer drafts jsonschema would
        # otherwise assume drop `dependencies`, which the schemas use for their
        # conditional fields.
        validator = jsonschema.Draft7Validator(
            schema, format_checker=email_address.FORMAT_CHECKER)
        try:
            validator.validate(form_data)
        except jsonschema.exceptions.ValidationError as e:
            # Array indexes come through as ints (campers.0.name).
            path = '.'.join(str(part) for part in e.absolute_path)
            raise ValidationError({path: e.message})

    @classmethod
    def deserialize_form_data(cls, event, form_data):
        registration_attributes = {
            k: v for k, v in form_data.items()
            if k not in ['campers', 'registrant_email']
        }
        registration = models.Registration(
            event=event,
            registrant_email=form_data['registrant_email'],
            attributes=registration_attributes,
        )

        campers = [
            cls.deserialize_camper(registration, camper_data)
            for camper_data in form_data['campers']
        ]

        return registration, campers

    @classmethod
    def deserialize_camper(cls, registration, camper_data):
        '''
        Transform a dict from the `campers` list in the form data into a Camper
        model instance. The biggest thing this does is to transform the lodging
        data into a form that can be saved into the model.
        '''

        lodging_data = {}
        lodging_id = None
        if 'lodging' in camper_data:
            lodging_data = camper_data['lodging']
            lodging_id = lodging_data['lodging_requested']['id']
            del camper_data['lodging']

        # The form keeps who they'd have shared with after the box is unticked, unchecked.
        shared = lodging_data.get('lodging_shared', False)

        return models.Camper(
            registration=registration,
            attributes=camper_data,
            lodging_id=lodging_id,
            lodging_requested_id=lodging_id,
            lodging_shared=shared,
            lodging_shared_with=lodging_data.get('lodging_shared_with', '') if shared else '',
            lodging_comments=lodging_data.get('lodging_comments', ''),
        )

    @classmethod
    def apply_invitation_overrides(cls, invitation, response_data):
        registration_type = invitation.registration_type
        always_merger.merge(
                response_data['dataSchema'],
                registration_type.registration_schema_overrides)
        always_merger.merge(
                response_data['dataSchema']['definitions']['camper'],
                registration_type.camper_schema_overrides)
        always_merger.merge(
                response_data['uiSchema'],
                registration_type.ui_schema_overrides)
        return response_data

    @classmethod
    def find_invitation(cls, request, event):
        '''The request's invitation to this event, or None; InvitationError if it's no good.'''
        email, code = invitation_credentials(request)
        if not (email and code):
            return None
        # Postgres can't look for a NUL, and nothing holds one.
        if '\x00' in f'{email}{code}':
            raise InvitationError(invitation_not_found(email, code))

        invitation = None
        try:
            invitation = models.Invitation.objects.get(
                recipient_email=email,
                invitation_code=code,
            )
        except models.Invitation.DoesNotExist:
            raise InvitationError(invitation_not_found(email, code))

        # A code for another event mustn't open this one, or bring its registration type.
        if getattr(invitation.registration_type, 'event_id', None) != event.id:
            raise InvitationError('Sorry, that invitation is for a different event')

        if invitation.is_redeemed():
            raise InvitationError(INVITATION_REDEEMED)

        if invitation.expiration_time and invitation.expiration_time < timezone.now():
            raise InvitationError('Sorry, that invitation code has expired')

        return invitation


class RegistrationDraftView(APIView):
    '''
    Saves the registration form as it's filled in (DR-140). The browser posts
    `{uuid?, formData, invitation?}` as a changed field loses focus, and gets only
    the `uuid` back: the answers are for registrars, so one leaked reveals nothing.
    A `uuid` the server doesn't have starts a new draft from what's sent. No
    validation or pricing: those wait for the `registration` step. A submitted draft
    takes no save but a reopening one (DR-142), whose changed answers return it to
    being filled in, since what was checked is no longer what's held.
    '''
    permission_classes = [permissions.AllowAny]
    throttle_classes = [InvitationLookupThrottle, ScopedRateThrottle]
    throttle_scope = 'registration_draft'

    # Far more than a form holds, and within what a browser sends as a page is hidden.
    MAX_FORM_DATA_SIZE = 60 * 1024
    # A draft saved after this long away counts as becoming active again (DR-140).
    IDLE_AFTER = timedelta(minutes=2)

    def post(self, request, event_id=None, draft_uuid=None):
        if draft_uuid is not None:  # A draft's own address only deletes it.
            self.http_method_not_allowed(request)
        event = get_object_or_404(models.Event, id=event_id)
        form_data = request.data.get('formData') if isinstance(request.data, dict) else None
        if not isinstance(form_data, dict):
            raise ValidationError({'formData': 'This field is required.'})
        if check_storable(request.data) > self.MAX_FORM_DATA_SIZE:
            raise ValidationError({'formData': 'This form is too long to save.'})
        try:
            invitation = RegisterView.find_invitation(request, event)
        except InvitationError:
            invitation = None
        if invitation is None and not event.is_open():
            raise serializers.Conflict('Registration for this event is closed.')

        now = timezone.now()
        draft_uuid = parsed_uuid(request.data.get('uuid'))
        with transaction.atomic():
            draft = (models.RegistrationDraft.objects.select_for_update()
                     .filter(event=event, uuid=draft_uuid).first())
            if draft is None:
                # Completed as this was on its way: it's done with, not a new draft.
                if models.Registration.all_objects.filter(event=event, uuid=draft_uuid).exists():
                    return Response({'uuid': draft_uuid})
                self.refuse_if_full(event)
                draft = new_draft(event, draft_uuid)
            elif (draft.submitted_at is not None
                  and request.data.get('reopen') != reopen_token(draft)):
                # What was sent stands until the form is sent again (#952): a save
                # from before it went, or from another tab, changes nothing. Only a
                # browser sent back to the form, its lodging gone, reopens it, and
                # only the submission it was sent back from.
                return Response({'uuid': draft.uuid})
            action = None
            if draft.pk is None:
                action = 'created'
            elif draft.last_activity_at < now - self.IDLE_AFTER:
                action = 'updated'
            if draft.submitted_at is not None and form_data != draft.form_data:
                self.refuse_if_full(event)  # Reopened, it's one more nobody has sent.
                draft.submitted_at = draft.server_pricing_results = None
            draft.form_data = form_data
            email = form_data.get('registrant_email')
            draft.registrant_email = email[:254] if isinstance(email, str) else ''
            if invitation is not None:
                draft.invitation = invitation
                draft.registration_type = invitation.registration_type
            draft.last_activity_at = now
            try:
                with transaction.atomic():
                    draft.save()
            except IntegrityError:
                # Another request started a draft under this uuid at the same moment: it stands.
                return Response({'uuid': draft.uuid})
            if action:
                live.notify_draft(draft, action)
        return Response({'uuid': draft.uuid})

    @staticmethod
    def refuse_if_full(event):
        '''DraftsFull if the event holds as many drafts nobody has sent as it may (DR-144).'''
        unsent = models.RegistrationDraft.objects.filter(
            event=event, submitted_at__isnull=True).count()
        if unsent >= settings.CAMPHORIC_MAX_OPEN_DRAFTS:
            logger.warning(f'event {event.id} holds {unsent} unsent drafts: refusing more')
            raise DraftsFull(DraftsFull.WAIT)

    def delete(self, request, event_id=None, draft_uuid=None):
        '''"Start a new registration": whoever holds a draft's uuid may discard it.'''
        draft = models.RegistrationDraft.objects.filter(
            event_id=event_id, uuid=draft_uuid).first()
        if draft is not None:
            live.notify_draft(draft, 'deleted')
            draft.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class InvoicePayView(APIView):
    '''
    An invoice's public pay page (SPEC §9.7; §15, DR-95), by its unguessable link
    code. Anyone with the link may see it and pay it online; throttled
    (`invoice_pay`) so codes can't be guessed wholesale.

    - `GET /api/invoices/pay/<token>`: the event, the invoice (never its notes),
      the campers as "First L.", and `online`: what paying online costs, or null
      when it can't be (paid, cancelled, PayPal still processing a payment on
      it, or the event takes no payments online).
    - `POST …/order` `{paymentType}`: create the PayPal order (DR-90).
    - `POST …/capture` `{orderID, paymentType}`: check and capture it; the same
      outcomes as the registration's payment step.
    '''
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'invoice_pay'

    def invoice(self, token):
        return get_object_or_404(
            models.Invoice.objects.select_related('registration__event'),
            token=token)

    @staticmethod
    def first_letter(name):
        name = (name or '').strip()
        return f'{name[0]}.' if name else ''

    def payload(self, invoice):
        registration = invoice.registration
        event = registration.event
        campers = [
            ' '.join(filter(None, [
                ((c.attributes or {}).get('first_name') or '').strip(),
                self.first_letter((c.attributes or {}).get('last_name')),
            ])) for c in registration.campers.all()
        ]
        due = invoice.amount_due
        status_ = invoice.status
        online = None
        processing = invoices.capture_processing(invoice)
        payable = status_ in (models.InvoiceStatus.OPEN, models.InvoiceStatus.PARTIALLY_PAID) \
            and not processing
        if payable and due > 0 and event.paypal_enabled and event.paypal_client_id:
            fee = invoices.online_fee(event, due) if invoices.money(invoice.handling) == 0 \
                else invoices.ZERO
            online = {
                'clientId': event.paypal_client_id,
                'handling': float(fee),
                'total': float(due + fee),
                'handlingPercent': float(event.epayment_handling or 0) or None,
            }
        return {
            'event': {'id': event.id, 'name': event.name},
            'invoice': {
                'id': invoice.id,
                'description': invoice.description,
                'memo': invoice.memo,
                'due_on': invoice.due_on,
                'amount': f'{invoices.money(invoice.amount):.2f}',
                'handling': f'{invoices.money(invoice.handling):.2f}',
                'total': f'{invoice.total:.2f}',
                'amount_paid': f'{invoice.amount_paid:.2f}',
                'amount_due': f'{due:.2f}',
                'status': status_,
                'pending': bool(invoice.pending_paypal_order_id),
                # PayPal captured a payment and is still processing it (#767).
                'processing': processing,
            },
            'campers': [c for c in campers if c],
            'online': online,
        }

    def get(self, request, token=None):
        return Response(self.payload(self.invoice(token)))

    def post(self, request, token=None, action=None):
        invoice = self.invoice(token)
        payment_type = request.data.get('paymentType')
        if payment_type not in invoices.ONLINE_TYPES:
            raise ValidationError({'paymentType': 'Invalid value: must be PayPal or Card'})
        try:
            if action == 'order':
                order_id = invoices.create_paypal_order(invoice, payment_type)
                invoice.refresh_from_db()
                return Response({'orderID': order_id, **self.payload(invoice)})
            order_id = request.data.get('orderID')
            if not order_id:
                raise ValidationError({'orderID': 'This field is required.'})
            invoices.capture_paypal_order(
                invoice, order_id, payment_type, notes='Paid online', request=request)
        except invoices.PaymentProblem as problem:
            return Response({'detail': problem.message, 'code': problem.code,
                             **self.payload(self.invoice(token))},
                            status=problem.http_status)
        return Response(self.payload(self.invoice(token)))


class CheckPromoCodeView(APIView):
    '''
    POST /api/events/<id>/checkpromo `{code, invitation?}` → 200 `{code, label,
    scope, pricingLogic}` for a code this registrant can use now (enough for the
    form to price the discount live), or 400 `{detail}` (SPEC DR-67, DR-107). The
    invitation, as the register step takes it, gives the registration type; a
    bad one is refused as it is there. Anyone may ask; throttled
    (`promo_code_check`) so codes can't be guessed wholesale.
    '''
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'promo_code_check'

    def post(self, request, event_id=None):
        event = get_object_or_404(models.Event, id=event_id)
        try:
            invitation = RegisterView.find_invitation(request, event)
        except InvitationError as e:
            raise InvitationRejected(e.user_message)
        promo_code = usable_promo_code(
            event, request.data.get('code'), invitation.registration_type if invitation else None)
        return Response({
            'code': promo_code.code,
            'label': promo_code.label,
            'scope': promo_code.scope,
            'pricingLogic': promo_code.pricing_logic,
        })


class SendInvitationView(APIView):

    def post(self, request, invitation_id=None):
        '''
        - Takes an invitation
        - generates an email with a link to the registration form that will redeem that invitation
        - queues the email; delivering it sets the sent_time on the invitation
        '''
        invitation = get_object_or_404(models.Invitation, id=invitation_id)
        to_name = invitation.recipient_name
        to_email = invitation.recipient_email
        event = invitation.registration_type.event
        rendered = render_invitation_email(invitation, request=request)
        if not rendered.ok:
            # A Jinja template that can't be rendered: nothing is sent.
            return Response({
                'detail': 'The invitation email template has problems; nothing was sent.',
                'diagnostics': [d.as_dict() for d in rendered.diagnostics],
            }, status=status.HTTP_400_BAD_REQUEST)

        message = outbox.enqueue(
            event=event,
            kind=models.EmailMessageKind.INVITATION,
            invitation=invitation,
            **template_sender(invitation.registration_type.invitation_template, event),
            to=f'"{to_name}" <{to_email}>' if to_name else to_email,
            subject=rendered.subject,
            text=rendered.text,
            html=rendered.html,
            created_by=request.user,
        )
        if message.status in (models.EmailMessageStatus.FAILED,
                              models.EmailMessageStatus.CANCELLED):
            return Response({'detail': message.last_error}, status=status.HTTP_400_BAD_REQUEST)

        # Queued: the worker sends it and sets the invitation's sent_time.
        return Response({
            'success': True,
            'messageId': message.id,
            'status': message.status,
        })


class RenderReportView(APIView):
    # Rendering reads; a Reporter may render.
    read_only_methods = ('POST',)

    def post(self, request, report_id=None):
        '''
        Render a Jinja report (hbs reports are returned as-is for the client).

        Reports with `variables_source == 'server'` render against the event's
        variable graph (SPEC §9.3) and ignore the request body; they also return
        structured `diagnostics`. Older reports render with the variables the
        client posts, in a sandboxed environment that lets them change the
        posted data as they always have (DR-37).
        '''
        report = get_object_or_404(models.Report, id=report_id)

        if report.output == models.ReportOutputType.HANDLEBARS:
            return Response({'report': report.template, 'error': None})

        if report.variables_source == models.ReportVariablesSource.SERVER:
            graph = build_event_graph(report.event, request=request)
            result = render_template(
                report.template, report_context(graph), fmt=report_format(report.output))
            return Response({
                'report': result.output if result.ok else '',
                'error': result.error,
                'diagnostics': [d.as_dict() for d in result.diagnostics],
            })

        output = report.template
        error = None
        try:
            # Bounded like any report render (DR-37, DR-111).
            template = LEGACY_REPORT_ENV.from_string(report.template)
            deadline.watch(template)
            with deadline.time_limit(REPORT_LIMITS.timeout_s):
                output = template.render(**request.data)
            if report.output == models.ReportOutputType.CSV:
                output = guard_csv_formulas(output)
        except deadline.RenderTimeout:
            error = (f'The report took longer than {REPORT_LIMITS.timeout_s} seconds '
                     'and was stopped.')
            output = ''
        except Exception as e:
            tb = traceback.format_exc() or ''
            start = tb.find('File "<template>"')
            if start < 0:
                start = tb.find('File "<unknown>"')
            emessage = tb[start:]

            error = str(e) + "\n" + emessage + str(start)
            output = ''

        return Response({
            'report': output,
            'error': error
        })


class LodgingSchemaView(APIView):

    def get(self, request, event_id=None):
        '''
        Given an event, return its lodging selection schema and UI schema for
        react-jsonschema-form, including the full lodging tree regardless of
        public visibility.
        '''
        event = get_object_or_404(models.Event, id=event_id)
        (lodging_schema, lodging_ui_schema) = get_lodging_schema(event, show_all=True)

        return Response({
            'lodging_schema': lodging_schema,
            'lodging_ui_schema': lodging_ui_schema,
        })
