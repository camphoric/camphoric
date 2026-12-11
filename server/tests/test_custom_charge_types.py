'''
Managing an event's custom charge types through the API (SPEC §8.8, DR-184,
DR-185): who may, and the rules a type's `name` keeps.
'''

from rest_framework.test import APITestCase

from camphoric import models, roles
from tests.factories import create_template_event, make_user

PATH = '/api/customchargetypes/'


class CustomChargeTypeTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.made = create_template_event()
        cls.registrar = make_user(roles.REGISTRAR, 'reggie')
        cls.reporter = make_user(roles.REPORTER, 'rory')

    def setUp(self):
        self.client.force_authenticate(self.registrar)

    def create(self, name, label='A charge', event=None):
        return self.client.post(PATH, {
            'event': (event or self.made.event).id, 'name': name, 'label': label,
        }, format='json')

    def rename(self, charge_type, name):
        return self.client.patch(f'{PATH}{charge_type.id}/', {'name': name}, format='json')


class WhoManagesTests(CustomChargeTypeTestCase):
    def test_a_registrar_adds_and_edits_one(self):
        response = self.create('extra_bedding', 'Extra bedding')
        self.assertEqual(response.status_code, 201, response.data)
        made = models.CustomChargeType.objects.get(id=response.data['id'])
        self.assertEqual((made.event, made.name, made.label),
                         (self.made.event, 'extra_bedding', 'Extra bedding'))

        response = self.client.patch(
            f'{PATH}{made.id}/', {'label': 'Bedding', 'name': 'bedding'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        made.refresh_from_db()
        self.assertEqual((made.name, made.label), ('bedding', 'Bedding'))

    def test_a_type_stays_with_its_event(self):
        other_event = models.Event.objects.create(
            organization=self.made.organization, name='Other Camp')
        response = self.client.patch(
            f'{PATH}{self.made.linens.id}/', {'event': other_event.id}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['event'], ['A charge type can’t move to another event.'])
        self.made.linens.refresh_from_db()
        self.assertEqual(self.made.linens.event, self.made.event)

    def test_a_reporter_only_reads(self):
        self.client.force_authenticate(self.reporter)
        response = self.client.get(PATH, {'event': self.made.event.id})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row['name'] for row in response.data], ['linens'])
        self.assertEqual(self.create('tshirt').status_code, 403)
        self.assertEqual(self.rename(self.made.linens, 'sheets').status_code, 403)


class NameTests(CustomChargeTypeTestCase):
    def test_a_name_is_slug_like(self):
        for name in ('new-camper-discount', 'badge_refund', 'linens2', 'x'):
            with self.subTest(name=name):
                response = self.create(name)
                self.assertEqual(response.status_code, 201, response.data)
        for name in ('', 'Linens', 'extra bedding', '2nd_week', '_private', '-dash', 'café'):
            with self.subTest(name=name):
                response = self.create(name)
                self.assertEqual(response.status_code, 400)
                self.assertIn('name', response.data)

    def test_a_name_is_unique_in_its_event(self):
        response = self.create('linens')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['name'],
                         ['Another charge type of this event has this name.'])

        other = self.create('tshirt')
        self.assertEqual(self.rename(
            models.CustomChargeType.objects.get(id=other.data['id']), 'linens').status_code, 400)

    def test_another_event_can_use_the_same_name(self):
        other_event = models.Event.objects.create(
            organization=self.made.organization, name='Other Camp')
        self.assertEqual(self.create('linens', event=other_event).status_code, 201)

    def test_an_old_name_stays_until_its_changed(self):
        old = models.CustomChargeType.objects.create(
            event=self.made.event, name='Old Name', label='Old')
        response = self.client.patch(f'{PATH}{old.id}/', {'label': 'Older'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        # The event import's PUT sends the whole type back, name unchanged.
        response = self.client.put(f'{PATH}{old.id}/', {
            'event': self.made.event.id, 'name': 'Old Name', 'label': 'Oldest'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

        self.assertEqual(self.rename(old, 'Still Old').status_code, 400)
        self.assertEqual(self.rename(old, 'old_name').status_code, 200)


class CancellationFeeTypeTests(CustomChargeTypeTestCase):
    def setUp(self):
        super().setUp()
        self.fee_type = models.CustomChargeType.cancellation_fee(self.made.event)

    def test_its_label_can_change_but_not_its_name(self):
        response = self.client.patch(
            f'{PATH}{self.fee_type.id}/', {'label': 'Late cancellation'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

        response = self.rename(self.fee_type, 'late_cancellation')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['name'],
                         ['This type records cancellation fees, so its name can’t change.'])
        self.fee_type.refresh_from_db()
        self.assertEqual(self.fee_type.name, models.CustomChargeType.CANCELLATION_FEE)
        # Fees kept later still find it, rather than making another.
        self.assertEqual(models.CustomChargeType.cancellation_fee(self.made.event), self.fee_type)

    def test_no_other_type_takes_its_name(self):
        self.assertEqual(self.create('cancellation_fee').status_code, 400)
        self.assertEqual(self.rename(self.made.linens, 'cancellation_fee').status_code, 400)

    def test_its_name_is_kept_even_before_the_first_fee(self):
        self.fee_type.delete()
        response = self.create('cancellation_fee')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data['name'],
                         ['“cancellation_fee” is kept for the type cancellation fees are '
                          'recorded as.'])
