import type { ApiCustomChargeType } from 'api-types';

export function sampleChargeType(
  overrides: Partial<ApiCustomChargeType> = {},
): ApiCustomChargeType {
  return {
    id: 21,
    event: 7,
    name: 'linens',
    label: 'Linens',
    created_at: '2026-09-01T12:00:00Z',
    updated_at: '2026-09-01T12:00:00Z',
    version: 1,
    ...overrides,
  };
}

/** An event's types: one campers have, the cancellation-fee type, and an unused one. */
export const CHARGE_TYPES: ApiCustomChargeType[] = [
  sampleChargeType(),
  sampleChargeType({ id: 22, name: 'cancellation_fee', label: 'Cancellation fee' }),
  sampleChargeType({ id: 23, name: 'scholarship', label: 'Scholarship' }),
];
