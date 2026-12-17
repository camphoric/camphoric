/**
 * mountPlaceAutocomplete against a stand-in `google` global: the real Places
 * element needs a key and network. With `google.maps` already present the
 * loader adds no script tag.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mountPlaceAutocomplete, type ParsedAddress } from '../googlePlaces';

/** A promise the test settles by hand. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A place's address components, as Google returns them. */
const town = (city: string) => [{ longText: city, types: ['locality', 'political'] }];

/** Let pending promise callbacks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let importLibrary: ReturnType<typeof vi.fn>;
let PlaceAutocompleteElement: ReturnType<typeof vi.fn>;

beforeEach(() => {
  importLibrary = vi.fn(() => Promise.resolve());
  // A plain element stands in for Google's custom element.
  PlaceAutocompleteElement = vi.fn(function PlaceAutocompleteElement() {
    return document.createElement('gmp-place-autocomplete');
  });
  vi.stubGlobal('google', { maps: { importLibrary, places: { PlaceAutocompleteElement } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Choose a place in the mounted element, whose lookup `fetchFields` does. */
function choosePlace(
  container: HTMLElement,
  fetchFields: () => Promise<unknown>,
  addressComponents: { longText: string; types: string[] }[] = [],
) {
  const place = { fetchFields, addressComponents };
  const event = Object.assign(new Event('gmp-select'), {
    placePrediction: { toPlace: () => place },
  });
  container.firstElementChild!.dispatchEvent(event);
}

describe('mountPlaceAutocomplete', () => {
  it('reports the chosen place as address sub-fields', async () => {
    const container = document.createElement('div');
    const onSelect = vi.fn<(address: ParsedAddress) => void>();
    mountPlaceAutocomplete(container, 'test-key', onSelect);
    await settle();

    choosePlace(container, () => Promise.resolve(), [
      { longText: '45100', types: ['street_number'] },
      { longText: 'Main Street', types: ['route'] },
      { longText: 'Mendocino', types: ['locality', 'political'] },
      { longText: 'California', types: ['administrative_area_level_1', 'political'] },
      { longText: '95460', types: ['postal_code'] },
      { longText: 'United States', types: ['country', 'political'] },
    ]);
    await settle();

    expect(onSelect).toHaveBeenCalledWith({
      street_address: '45100 Main Street',
      city: 'Mendocino',
      state_or_province: 'California',
      zip_code: '95460',
      country: 'United States',
    });
  });

  it('creates no element when cleaned up while the Places library loads', async () => {
    const library = deferred();
    importLibrary.mockReturnValue(library.promise);
    const container = document.createElement('div');
    const unmount = mountPlaceAutocomplete(container, 'test-key', vi.fn());
    await settle();
    expect(importLibrary).toHaveBeenCalledWith('places');

    unmount();
    library.resolve();
    await settle();

    expect(PlaceAutocompleteElement).not.toHaveBeenCalled();
    expect(container.childElementCount).toBe(0);
  });

  it('reports a failed lookup of the chosen place, and selects nothing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('lookup failed');
    const container = document.createElement('div');
    const onSelect = vi.fn();
    const onLookupError = vi.fn();
    mountPlaceAutocomplete(container, 'test-key', onSelect, onLookupError);
    await settle();

    choosePlace(container, () => Promise.reject(failure));
    await settle();

    expect(onSelect).not.toHaveBeenCalled();
    expect(onLookupError).toHaveBeenCalledWith(failure);
    expect(consoleError).toHaveBeenCalledWith(
      'Google Places could not look up the chosen address',
      failure,
    );
  });

  it('reports only the latest choice when an earlier lookup returns last', async () => {
    const container = document.createElement('div');
    const onSelect = vi.fn<(address: ParsedAddress) => void>();
    mountPlaceAutocomplete(container, 'test-key', onSelect);
    await settle();
    const albion = deferred();
    const elk = deferred();

    choosePlace(container, () => albion.promise, town('Albion'));
    choosePlace(container, () => elk.promise, town('Elk'));
    elk.resolve();
    await settle();
    albion.resolve();
    await settle();

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ city: 'Elk' }));
  });

  it('ignores the failure of a lookup a later choice replaced', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    const onSelect = vi.fn<(address: ParsedAddress) => void>();
    const onLookupError = vi.fn();
    mountPlaceAutocomplete(container, 'test-key', onSelect, onLookupError);
    await settle();
    const albion = deferred();

    choosePlace(container, () => albion.promise, town('Albion'));
    choosePlace(container, () => Promise.resolve(), town('Elk'));
    await settle();
    albion.reject(new Error('lookup failed'));
    await settle();

    expect(onLookupError).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ city: 'Elk' }));
  });

  it('reports nothing for a lookup that returns after cleanup', async () => {
    const container = document.createElement('div');
    const onSelect = vi.fn();
    const onLookupError = vi.fn();
    const unmount = mountPlaceAutocomplete(container, 'test-key', onSelect, onLookupError);
    await settle();
    const lookup = deferred();

    choosePlace(container, () => lookup.promise, town('Elk'));
    unmount();
    lookup.resolve();
    await settle();

    expect(onSelect).not.toHaveBeenCalled();
  });

  it('reports nothing for a lookup that fails after cleanup', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const container = document.createElement('div');
    const onLookupError = vi.fn();
    const unmount = mountPlaceAutocomplete(container, 'test-key', vi.fn(), onLookupError);
    await settle();
    const lookup = deferred();

    choosePlace(container, () => lookup.promise, town('Elk'));
    unmount();
    lookup.reject(new Error('lookup failed'));
    await settle();

    expect(onLookupError).not.toHaveBeenCalled();
  });
});
