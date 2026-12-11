/**
 * The event import schema's check of custom charge type names (SPEC DR-184):
 * what the server would refuse fails before any request is made.
 */

import { describe, expect, test } from '@jest/globals';

import { validateEventImport } from '../index.ts';

const valid = (name: string) => validateEventImport({
  organization: 'Test',
  event: { name: 'Test' },
  reports: [],
  registration_types: [],
  custom_charge_types: [{ name, label: 'A charge' }],
}).length === 0;

describe('custom_charge_types[].name', () => {
  test('is lower-case letters, digits, hyphens and underscores, starting with a letter', () => {
    for (const name of ['scholarship', 'new-camper-discount', 'badge_refund', 'week2', 'x']) {
      expect({ name, valid: valid(name) }).toEqual({ name, valid: true });
    }
  });

  test('isn\'t anything else', () => {
    for (const name of ['', 'Late Fee', 'late fee', '2nd_week', '_private', '-dash', 'café']) {
      expect({ name, valid: valid(name) }).toEqual({ name, valid: false });
    }
  });

  test('isn\'t the server\'s cancellation-fee type', () => {
    expect(valid('cancellation_fee')).toBe(false);
    expect(valid('cancellation_fees')).toBe(true);
  });
});
