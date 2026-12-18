/**
 * mountPlaceAutocomplete against a stand-in `google` global: the real Places
 * element needs a key and network. With `google.maps` already present the
 * loader adds no script tag; without it, the test settles the script tag's
 * load by hand. The module keeps loader state, so each test loads it afresh.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ParsedAddress } from '../googlePlaces';

let mountPlaceAutocomplete: typeof import('../googlePlaces').mountPlaceAutocomplete;
let LOAD_TIMEOUT_MS: number;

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

beforeEach(async () => {
  vi.resetModules();
  ({ mountPlaceAutocomplete, LOAD_TIMEOUT_MS } = await import('../googlePlaces'));
  importLibrary = vi.fn(() => Promise.resolve());
  // A plain element stands in for Google's custom element.
  PlaceAutocompleteElement = vi.fn(function PlaceAutocompleteElement() {
    return document.createElement('gmp-place-autocomplete');
  });
  vi.stubGlobal('google', { maps: { importLibrary, places: { PlaceAutocompleteElement } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.gm_authFailure;
  mapsScripts().forEach((script) => script.remove());
});

/** Google refusing the key: the Maps JS API calls this global. */
const refuseKey = () => window.gm_authFailure?.();

/** Type into the mounted element's input: its value changes and `input` fires. */
function typeInto(container: HTMLElement, text: string) {
  const element = container.firstElementChild!;
  Object.assign(element, { value: text });
  element.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
}

/** Google showing a chosen place's display text: the value changes, no `input`. */
function showChosenText(container: HTMLElement, text: string) {
  Object.assign(container.firstElementChild!, { value: text });
}

/** The Maps JS API script tags the loader has added. */
const mapsScripts = () =>
  Array.from(document.head.querySelectorAll('script[src*="maps.googleapis.com"]'));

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
    mountPlaceAutocomplete(container, 'test-key', { onSelect });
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
    const unmount = mountPlaceAutocomplete(container, 'test-key', { onSelect: vi.fn() });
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
    mountPlaceAutocomplete(container, 'test-key', { onSelect, onLookupError });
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
    mountPlaceAutocomplete(container, 'test-key', { onSelect });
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
    mountPlaceAutocomplete(container, 'test-key', { onSelect, onLookupError });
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
    const unmount = mountPlaceAutocomplete(container, 'test-key', { onSelect, onLookupError });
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
    const unmount = mountPlaceAutocomplete(container, 'test-key', {
      onSelect: vi.fn(),
      onLookupError,
    });
    await settle();
    const lookup = deferred();

    choosePlace(container, () => lookup.promise, town('Elk'));
    unmount();
    lookup.reject(new Error('lookup failed'));
    await settle();

    expect(onLookupError).not.toHaveBeenCalled();
  });
});

describe('mountPlaceAutocomplete when Google cannot be loaded', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it("reports a script that won't load, and tries again on the next mount", async () => {
    vi.stubGlobal('google', undefined);
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });
    expect(mapsScripts()).toHaveLength(1);

    mapsScripts()[0].dispatchEvent(new Event('error'));
    await settle();

    expect(onLoadError).toHaveBeenCalledTimes(1);
    expect(mapsScripts()).toHaveLength(0);

    mountPlaceAutocomplete(document.createElement('div'), 'test-key', { onSelect: vi.fn() });
    expect(mapsScripts()).toHaveLength(1);
  });

  it("reports a Places library that won't load", async () => {
    importLibrary.mockRejectedValue(new Error('places failed'));
    const container = document.createElement('div');
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(container, 'test-key', { onSelect: vi.fn(), onLoadError });
    await settle();

    expect(onLoadError).toHaveBeenCalledTimes(1);
    expect(PlaceAutocompleteElement).not.toHaveBeenCalled();
  });

  it('reports Google refusing the key, then fails every later mount at once', async () => {
    const earlierHandler = vi.fn();
    window.gm_authFailure = earlierHandler;
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });
    await settle();
    expect(PlaceAutocompleteElement).toHaveBeenCalledTimes(1);

    refuseKey();

    expect(onLoadError).toHaveBeenCalledTimes(1);
    expect(earlierHandler).toHaveBeenCalled();

    const laterLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError: laterLoadError,
    });
    await settle();
    expect(laterLoadError).toHaveBeenCalledTimes(1);
    expect(PlaceAutocompleteElement).toHaveBeenCalledTimes(1);
  });

  it('creates no element when Google refuses the key while the library loads', async () => {
    const library = deferred();
    importLibrary.mockReturnValue(library.promise);
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });
    await settle();

    refuseKey();
    library.resolve();
    await settle();

    expect(onLoadError).toHaveBeenCalledTimes(1);
    expect(PlaceAutocompleteElement).not.toHaveBeenCalled();
  });

  it('reports nothing for a load that fails after cleanup', async () => {
    vi.stubGlobal('google', undefined);
    const onLoadError = vi.fn();
    const unmount = mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });

    unmount();
    mapsScripts()[0].dispatchEvent(new Event('error'));
    await settle();
    refuseKey();

    expect(onLoadError).not.toHaveBeenCalled();
  });
  it('gives way to a denied request in its own field only, passing the typed text', async () => {
    const first = document.createElement('div');
    const second = document.createElement('div');
    const onSelect = vi.fn();
    const firstLoadError = vi.fn();
    const secondLoadError = vi.fn();
    mountPlaceAutocomplete(first, 'test-key', { onSelect, onLoadError: firstLoadError });
    mountPlaceAutocomplete(second, 'test-key', {
      onSelect: vi.fn(),
      onLoadError: secondLoadError,
    });
    await settle();
    typeInto(first, '12 Main');

    first.firstElementChild!.dispatchEvent(new Event('gmp-error'));
    first.firstElementChild!.dispatchEvent(new Event('gmp-error'));

    expect(firstLoadError).toHaveBeenCalledTimes(1);
    expect(firstLoadError).toHaveBeenCalledWith(expect.any(Error), '12 Main');
    expect(secondLoadError).not.toHaveBeenCalled();

    choosePlace(first, () => Promise.resolve(), town('Elk'));
    await settle();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("passes no typed text when the input shows a chosen place's text", async () => {
    const container = document.createElement('div');
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(container, 'test-key', { onSelect: vi.fn(), onLoadError });
    await settle();
    typeInto(container, '1 Mai');
    choosePlace(container, () => Promise.resolve(), town('Albion'));
    // Google fills in the chosen place's text after it reports the choice.
    showChosenText(container, '1 Main St, Albion, CA 95410, USA');
    await settle();

    refuseKey();

    expect(onLoadError).toHaveBeenCalledWith(expect.any(Error), '');
  });

  it('passes text typed after a selection', async () => {
    const container = document.createElement('div');
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(container, 'test-key', { onSelect: vi.fn(), onLoadError });
    await settle();
    showChosenText(container, '1 Main St, Albion, CA 95410, USA');
    choosePlace(container, () => Promise.resolve(), town('Albion'));
    await settle();
    typeInto(container, '12 Main');

    container.firstElementChild!.dispatchEvent(new Event('gmp-error'));

    expect(onLoadError).toHaveBeenCalledWith(expect.any(Error), '12 Main');
  });

  it('gives up on a load that hangs, and creates no element if it finishes later', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const library = deferred();
    importLibrary.mockReturnValue(library.promise);
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });

    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS - 1);
    expect(onLoadError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onLoadError).toHaveBeenCalledTimes(1);

    library.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(PlaceAutocompleteElement).not.toHaveBeenCalled();
  });

  it('reports nothing once the element is shown in time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onLoadError = vi.fn();
    mountPlaceAutocomplete(document.createElement('div'), 'test-key', {
      onSelect: vi.fn(),
      onLoadError,
    });

    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT_MS * 2);

    expect(PlaceAutocompleteElement).toHaveBeenCalledTimes(1);
    expect(onLoadError).not.toHaveBeenCalled();
  });
});
