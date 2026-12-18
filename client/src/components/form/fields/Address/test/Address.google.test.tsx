/**
 * Address with a Google Maps key configured. The Places element needs a real
 * key and network, so the mount helper is mocked: these tests check what the
 * field writes when a place is chosen, and where.
 */

import type { RJSFSchema, UiSchema } from '@rjsf/utils';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders as renderForm, screen } from 'test/utils';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ParsedAddress, PlaceAutocompleteHandlers } from '../googlePlaces';

const { mountPlaceAutocomplete } = vi.hoisted(() => ({
  mountPlaceAutocomplete: vi.fn((..._args: unknown[]) => () => {}),
}));
vi.mock('../googlePlaces', () => ({ mountPlaceAutocomplete }));

const addressSchema: RJSFSchema = {
  type: 'object',
  title: 'Mailing address',
  properties: {
    street_address: { type: 'string', title: 'Street' },
    city: { type: 'string', title: 'City' },
    state_or_province: { type: 'string', title: 'State' },
    zip_code: { type: 'string', title: 'ZIP' },
    country: { type: 'string', title: 'Country', enum: ['United States', 'Canada'] },
  },
};
const schema: RJSFSchema = { type: 'object', properties: { address: addressSchema } };
const uiSchema: UiSchema = { address: { 'ui:field': 'Address' } };

const mendocino: ParsedAddress = {
  street_address: '45100 Main St',
  city: 'Mendocino',
  state_or_province: 'California',
  zip_code: '95460',
  country: 'United States',
};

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
  mountPlaceAutocomplete.mockClear();
});

/** The handlers the field gave its nth Places element. */
const handlersAt = (call: number) =>
  mountPlaceAutocomplete.mock.calls[call]?.[2] as PlaceAutocompleteHandlers;
/** The `onSelect` the field gave its nth Places element. */
const onSelectAt = (call: number) => handlersAt(call).onSelect;

describe('Address field (Google autocomplete)', () => {
  it('mounts the autocomplete in place of the street input', () => {
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);

    expect(mountPlaceAutocomplete).toHaveBeenCalledTimes(1);
    expect(mountPlaceAutocomplete).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      'test-key',
      expect.anything(),
    );
    expect(Object.keys(handlersAt(0)).sort()).toEqual(['onLoadError', 'onLookupError', 'onSelect']);
    expect(screen.queryByRole('textbox', { name: 'Street' })).not.toBeInTheDocument();
  });

  it('writes the whole parsed address when a place is chosen', () => {
    const onChange = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ address: { city: 'Boonville', zip_code: '95415' } }}
        onChange={onChange}
      />,
    );

    act(() => onSelectAt(0)(mendocino));

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({ address: mendocino });
    expect(screen.getByRole('textbox', { name: 'City' })).toHaveValue('Mendocino');
    expect(screen.getByRole('textbox', { name: 'ZIP' })).toHaveValue('95460');
  });

  it('says so when the chosen address cannot be looked up, until a choice succeeds', () => {
    const onChange = vi.fn();
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} onChange={onChange} />);
    const onLookupError = handlersAt(0).onLookupError!;
    onChange.mockClear();

    act(() => onLookupError(new Error('lookup failed')));

    expect(screen.getByRole('alert')).toHaveTextContent(/couldn't look up that address/);
    expect(onChange).not.toHaveBeenCalled();

    act(() => onSelectAt(0)(mendocino));

    expect(screen.queryByText(/couldn't look up that address/)).not.toBeInTheDocument();
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({ address: mendocino });
  });

  it('clears a failed lookup once the autocomplete is mounted afresh', () => {
    const { rerender } = renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);
    const onLookupError = handlersAt(0).onLookupError!;
    act(() => onLookupError(new Error('lookup failed')));
    expect(screen.getByText(/couldn't look up that address/)).toBeInTheDocument();

    rerender(<JsonSchemaForm schema={schema} uiSchema={uiSchema} disabled />);
    rerender(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);

    expect(mountPlaceAutocomplete).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/couldn't look up that address/)).not.toBeInTheDocument();
  });

  it("falls back to a plain street input, keeping the address, when Google won't load", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const unmount = vi.fn();
    mountPlaceAutocomplete.mockReturnValueOnce(unmount);
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ address: { street_address: '1 Main St', city: 'Albion' } }}
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole('textbox', { name: 'Street' })).not.toBeInTheDocument();

    act(() => handlersAt(0).onLoadError!(new Error('blocked'), ''));

    const street = screen.getByRole('textbox', { name: 'Street' });
    expect(street).toHaveValue('1 Main St');
    expect(unmount).toHaveBeenCalled();
    expect(mountPlaceAutocomplete).toHaveBeenCalledTimes(1);

    await user.clear(street);
    await user.type(street, '2 Ocean Ave');

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({
      address: { street_address: '2 Ocean Ave', city: 'Albion' },
    });
  });

  it("keeps the cursor in the street field when Google gives way while it's in use", () => {
    renderForm(<JsonSchemaForm schema={schema} uiSchema={uiSchema} />);
    // Stand in for Google's input, focused inside the autocomplete's container.
    const googleInput = document.createElement('input');
    (mountPlaceAutocomplete.mock.calls[0]?.[0] as HTMLElement).append(googleInput);
    googleInput.focus();

    act(() => handlersAt(0).onLoadError!(new Error('denied'), ''));

    expect(screen.getByRole('textbox', { name: 'Street' })).toHaveFocus();
  });

  it("carries the text typed into Google's input over to the plain street input", () => {
    const onChange = vi.fn();
    renderForm(
      <JsonSchemaForm
        schema={schema}
        uiSchema={uiSchema}
        formData={{ address: { city: 'Albion' } }}
        onChange={onChange}
      />,
    );

    act(() => handlersAt(0).onLoadError!(new Error('denied'), '12 Main'));

    expect(screen.getByRole('textbox', { name: 'Street' })).toHaveValue('12 Main');
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({
      address: { street_address: '12 Main', city: 'Albion' },
    });
  });

  it('drops a choice that arrives after the field is gone from a form still shown', () => {
    const onChange = vi.fn();
    const { rerender } = renderForm(
      <JsonSchemaForm schema={schema} uiSchema={uiSchema} onChange={onChange} />,
    );
    const onSelect = onSelectAt(0);
    // The field goes (as when its camper is removed) while the form stays.
    rerender(<JsonSchemaForm schema={{ type: 'object', properties: {} }} onChange={onChange} />);
    onChange.mockClear();

    act(() => onSelect(mendocino));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("writes to a camper's current position after an earlier camper is removed", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const campersSchema: RJSFSchema = {
      type: 'object',
      properties: {
        campers: {
          type: 'array',
          items: { type: 'object', properties: { address: addressSchema } },
        },
      },
    };
    const campersUiSchema: UiSchema = {
      campers: { 'ui:field': 'Campers', items: { address: { 'ui:field': 'Address' } } },
    };
    renderForm(
      <JsonSchemaForm
        schema={campersSchema}
        uiSchema={campersUiSchema}
        formData={{ campers: [{ address: { city: 'Albion' } }, { address: { city: 'Elk' } }] }}
        onChange={onChange}
      />,
    );
    expect(mountPlaceAutocomplete).toHaveBeenCalledTimes(2);
    // The second camper's autocomplete, mounted while it was at index 1.
    const secondCamperSelect = onSelectAt(1);

    await user.click(screen.getAllByRole('button', { name: /remove/i })[0]);
    // The second camper's field stayed mounted: it moved to index 0.
    expect(mountPlaceAutocomplete).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('textbox', { name: 'City' })).toHaveValue('Elk');

    act(() => secondCamperSelect(mendocino));

    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({ campers: [{ address: mendocino }] });
  });
});
