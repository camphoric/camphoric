/**
 * Stories for the ShortAddress field (SPEC §9.1; §15, DR-188): a ZIP / postal
 * code and a city only, as Lark Camp asks each camper for the carpool report.
 * The schema is Lark's, with `additionalProperties: false`, so the live form
 * data shows that nothing but `zip_code` and `city` is written. With a Google
 * Maps API key configured (VITE_GOOGLE_MAPS_API_KEY), the city input suggests
 * the towns of the ZIP typed (try 95460); without one there are no suggestions.
 * Also a render target for the Playwright e2e suite.
 */

import { Code, Stack, Title } from '@mantine/core';
import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import type { Meta, StoryFn } from '@storybook/react-vite';
import { JsonSchemaForm } from 'components/form';
import { useState } from 'react';

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    short_address: {
      type: 'object',
      title: 'Address',
      properties: {
        city: { type: 'string', maxLength: 50, title: 'City' },
        zip_code: { type: 'string', minLength: 3, maxLength: 10, title: 'ZIP code or Postal Code' },
      },
      required: ['city', 'zip_code'],
      additionalProperties: false,
    },
  },
};
const uiSchema: UiSchema = { short_address: { 'ui:field': 'ShortAddress' } };

export default { title: 'Short Address' } satisfies Meta;

const ShortAddressForm = ({
  initial = {},
  disabled = false,
}: {
  initial?: { short_address?: Record<string, string> };
  disabled?: boolean;
}) => {
  const [formData, setFormData] = useState<unknown>(initial);
  return (
    <Stack maw={520} p="md">
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        disabled={disabled}
        formData={formData}
        onChange={setFormData}
      />
      <Title order={6}>Live form data</Title>
      <Code block data-testid="form-data">
        {JSON.stringify(formData, null, 2)}
      </Code>
    </Stack>
  );
};

/** A new, empty field: both inputs are required. */
export const Empty: StoryFn = () => <ShortAddressForm />;

/**
 * Data saved with a full address: editing either input keeps only the city and
 * ZIP, so the schema (no other properties allowed) accepts it.
 */
export const FromAFullAddress: StoryFn = () => (
  <ShortAddressForm
    initial={{
      short_address: {
        street_address: '1 Main St',
        city: 'Mendocino',
        state_or_province: 'CA',
        zip_code: '95460',
      },
    }}
  />
);

/** A disabled form (e.g. a Reporter viewing a registration) can't be typed into. */
export const Disabled: StoryFn = () => (
  <ShortAddressForm
    disabled
    initial={{ short_address: { city: 'Mendocino', zip_code: '95460' } }}
  />
);
