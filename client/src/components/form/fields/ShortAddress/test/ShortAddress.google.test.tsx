/**
 * ShortAddress with a Google Maps key configured. Google needs a real key and
 * network, so the postal-code lookup is mocked: these tests check when the
 * field looks a ZIP up, and how it offers the towns it gets back.
 */

import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import userEvent from '@testing-library/user-event';
import { renderWithProviders as renderForm, screen, waitFor } from 'test/utils';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchPostalCodeTowns } = vi.hoisted(() => ({
  fetchPostalCodeTowns:
    vi.fn<(apiKey: string, postalCode: string, regionCodes?: string[]) => Promise<string[]>>(),
}));
vi.mock('../postalCodeTowns', () => ({ fetchPostalCodeTowns }));

const schema: RJSFSchema = {
  type: 'object',
  properties: {
    short_address: {
      type: 'object',
      title: 'Address',
      properties: {
        city: { type: 'string', title: 'City' },
        zip_code: { type: 'string', minLength: 3, title: 'ZIP code or Postal Code' },
      },
      required: ['city', 'zip_code'],
    },
  },
};
const uiSchema: UiSchema = { short_address: { 'ui:field': 'ShortAddress' } };

const zipInput = () => screen.getByRole('textbox', { name: 'ZIP code or Postal Code' });
const cityInput = () => screen.getByRole('combobox', { name: 'City' });
/** Longer than the field waits for the ZIP to settle. */
const waitPastLookupDelay = () => new Promise((resolve) => setTimeout(resolve, 600));

// The key is read when the field's module loads, so load the form after stubbing it.
let JsonSchemaForm: typeof import('components/form').JsonSchemaForm;
beforeAll(async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key');
  vi.resetModules();
  ({ JsonSchemaForm } = await import('components/form'));
});
afterAll(() => {
  vi.unstubAllEnvs();
});
beforeEach(() => {
  fetchPostalCodeTowns.mockReset();
  fetchPostalCodeTowns.mockImplementation((_apiKey, postalCode) =>
    Promise.resolve(postalCode === '95460' ? ['Mendocino'] : ['Fort Bragg', 'Cleone']),
  );
});

describe('ShortAddress field (Google town suggestions)', () => {
  it('suggests the towns of the ZIP typed, and saves the one chosen', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} onChange={onChange} />);

    await user.type(zipInput(), '95437');
    await waitFor(() =>
      expect(fetchPostalCodeTowns).toHaveBeenCalledWith('test-key', '95437', undefined),
    );
    // Looked up once the ZIP stopped changing, not for each digit.
    expect(fetchPostalCodeTowns).toHaveBeenCalledTimes(1);

    await user.click(cityInput());
    expect(await screen.findByRole('option', { name: 'Fort Bragg' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Cleone' }));

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({
      short_address: { city: 'Cleone', zip_code: '95437' },
    });
  });

  it('still takes a city that isn’t suggested', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { zip_code: '95460' } }}
        onChange={onChange}
      />,
    );

    await waitFor(() => expect(fetchPostalCodeTowns).toHaveBeenCalled());
    await user.type(cityInput(), 'Little River');

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({
      short_address: { city: 'Little River', zip_code: '95460' },
    });
  });

  it('drops the towns of an earlier ZIP once it changes', async () => {
    const user = userEvent.setup();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { zip_code: '95460' } }}
      />,
    );
    await user.click(cityInput());
    expect(await screen.findByRole('option', { name: 'Mendocino' })).toBeInTheDocument();

    // The new ZIP's lookup hasn't answered yet.
    fetchPostalCodeTowns.mockImplementation(() => new Promise<string[]>(() => {}));
    await user.clear(zipInput());
    await user.type(zipInput(), '95437');
    await waitFor(() =>
      expect(fetchPostalCodeTowns).toHaveBeenCalledWith('test-key', '95437', undefined),
    );
    await user.click(cityInput());

    expect(screen.queryByRole('option', { name: 'Mendocino' })).not.toBeInTheDocument();
  });

  it('doesn’t look up a ZIP shorter than the schema’s minimum', async () => {
    const user = userEvent.setup();
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);

    await user.type(zipInput(), '95');
    await waitPastLookupDelay();

    expect(fetchPostalCodeTowns).not.toHaveBeenCalled();
  });

  it('looks up only in the countries ui:options.regionCodes names', async () => {
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={{
          short_address: {
            'ui:field': 'ShortAddress',
            'ui:options': { regionCodes: ['us', 'ca'] },
          },
        }}
        formData={{ short_address: { zip_code: '95460' } }}
      />,
    );

    await waitFor(() =>
      expect(fetchPostalCodeTowns).toHaveBeenCalledWith('test-key', '95460', ['us', 'ca']),
    );
  });

  it('never looks up a ZIP of under 3 characters, even if the schema allows one', async () => {
    const user = userEvent.setup();
    const shortZip: RJSFSchema = {
      type: 'object',
      properties: {
        short_address: {
          type: 'object',
          properties: {
            city: { type: 'string', title: 'City' },
            zip_code: { type: 'string', minLength: 1, title: 'ZIP code or Postal Code' },
          },
        },
      },
    };
    renderForm(<JsonSchemaForm schema={shortZip} uiSchema={uiSchema} />);

    await user.type(zipInput(), '95');
    await waitPastLookupDelay();

    expect(fetchPostalCodeTowns).not.toHaveBeenCalled();
  });

  it('looks up a ZIP saved as a number', async () => {
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { zip_code: 95460 } }}
      />,
    );

    expect(zipInput()).toHaveValue('95460');
    await waitFor(() =>
      expect(fetchPostalCodeTowns).toHaveBeenCalledWith('test-key', '95460', undefined),
    );
  });

  it('looks nothing up on a disabled form', async () => {
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        disabled
        formData={{ short_address: { zip_code: '95460' } }}
      />,
    );
    await waitPastLookupDelay();

    expect(fetchPostalCodeTowns).not.toHaveBeenCalled();
    expect(cityInput()).toBeDisabled();
  });
});
