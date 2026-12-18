import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import userEvent from '@testing-library/user-event';
import { JsonSchemaForm } from 'components/form';
import { renderWithProviders as renderForm, screen } from 'test/utils';
import { describe, expect, it, vi } from 'vitest';

// No VITE_GOOGLE_MAPS_API_KEY in tests -> no town suggestions (see
// ShortAddress.google.test.tsx for those).

const shortAddressSchema: RJSFSchema = {
  type: 'object',
  title: 'Where are you coming from?',
  properties: {
    city: { type: 'string', maxLength: 50, title: 'Town' },
    zip_code: { type: 'string', minLength: 3, maxLength: 10, title: 'ZIP code or Postal Code' },
  },
  required: ['city', 'zip_code'],
  additionalProperties: false,
};
const schema: RJSFSchema = {
  type: 'object',
  properties: { short_address: shortAddressSchema },
};
const uiSchema: UiSchema = { short_address: { 'ui:field': 'ShortAddress' } };

const zipInput = (name = 'ZIP code or Postal Code') => screen.getByRole('textbox', { name });
const cityInput = (name = 'Town') => screen.getByRole('combobox', { name });

type Saved = { short_address?: Record<string, string> };
const lastChange = (onChange: ReturnType<typeof vi.fn>) =>
  (onChange.mock.calls.at(-1)?.[0] as Saved).short_address;

describe('ShortAddress field (no Google key)', () => {
  it('shows the title, then the ZIP and city inputs labelled from the schema', () => {
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);
    expect(screen.getByRole('heading', { name: 'Where are you coming from?' })).toBeInTheDocument();
    expect(zipInput()).toBeRequired();
    expect(cityInput()).toBeRequired();
    // The ZIP comes first.
    expect(zipInput().compareDocumentPosition(cityInput())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('falls back to "City" and "ZIP / Postal code", required only as the schema says', () => {
    const untitled: RJSFSchema = {
      type: 'object',
      properties: {
        short_address: {
          type: 'object',
          properties: { city: { type: 'string' }, zip_code: { type: 'string' } },
          required: ['zip_code'],
        },
      },
    };
    renderForm(<JsonSchemaForm schema={untitled} uiSchema={uiSchema} />);
    expect(cityInput('City')).not.toBeRequired();
    expect(zipInput('ZIP / Postal code')).toBeRequired();
  });

  it('writes only the city and ZIP, dropping anything else the data held', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { street_address: '1 Main St', state_or_province: 'CA' } }}
        onChange={onChange}
      />,
    );

    await user.type(zipInput(), '95460');
    await user.type(cityInput(), 'Mendocino');

    expect(lastChange(onChange)).toEqual({ city: 'Mendocino', zip_code: '95460' });
  });

  it('leaves out a sub-field that is cleared', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { city: 'Mendocino', zip_code: '95460' } }}
        onChange={onChange}
      />,
    );

    await user.clear(cityInput());

    expect(lastChange(onChange)).toEqual({ zip_code: '95460' });
  });

  it('submits a city and ZIP that the schema accepts', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { city: 'Mendocino', zip_code: '95460' } }}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).toHaveBeenCalledWith({
      short_address: { city: 'Mendocino', zip_code: '95460' },
    });
  });

  it('shows a sub-field’s error under its input and focuses it', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ short_address: { city: 'Mendocino', zip_code: '95' } }}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(zipInput()).toHaveAttribute('aria-invalid', 'true');
    expect(zipInput()).toHaveAccessibleDescription(/3/);
    expect(zipInput()).toHaveFocus();
    expect(cityInput()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('shows no error under the inputs with ui:hideError', async () => {
    const user = userEvent.setup();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={{ short_address: { 'ui:field': 'ShortAddress', 'ui:hideError': true } }}
        formData={{ short_address: { city: 'Mendocino', zip_code: '95' } }}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(zipInput()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('disables both inputs when the form is disabled', () => {
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        disabled
        formData={{ short_address: { city: 'Mendocino', zip_code: '95460' } }}
      />,
    );
    expect(cityInput()).toBeDisabled();
    expect(cityInput()).toHaveValue('Mendocino');
    expect(zipInput()).toBeDisabled();
  });
});
