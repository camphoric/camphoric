/**
 * fetchPostalCodeTowns against a fake `google` global: what it asks Places
 * Autocomplete (New) for, and how it turns the predictions into towns.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchPostalCodeTowns } from '../postalCodeTowns';

interface FakePostalCode {
  /** The code as the prediction's main text gives it. */
  code: string;
  /** The place's address components, by type. */
  components: Record<string, string>;
  /** Fetching this place's details fails. */
  fails?: boolean;
}

const fetchAutocompleteSuggestions = vi.fn();

/** Make Google answer with these postal-code predictions, in order. */
function answerWith(postalCodes: (FakePostalCode | null)[]) {
  fetchAutocompleteSuggestions.mockResolvedValue({
    suggestions: postalCodes.map((postalCode) => ({
      placePrediction: postalCode && {
        mainText: { text: postalCode.code },
        toPlace: () => {
          const place = {
            addressComponents: undefined as unknown,
            fetchFields: vi.fn(() => {
              if (postalCode.fails) return Promise.reject(new Error('quota'));
              place.addressComponents = Object.entries(postalCode.components).map(
                ([type, longText]) => ({ types: [type], longText }),
              );
              return Promise.resolve();
            }),
          };
          return place;
        },
      },
    })),
  });
}

beforeEach(() => {
  fetchAutocompleteSuggestions.mockReset();
  vi.stubGlobal('google', {
    maps: {
      importLibrary: vi.fn(() =>
        Promise.resolve({
          AutocompleteSessionToken: class {},
          AutocompleteSuggestion: { fetchAutocompleteSuggestions },
        }),
      ),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchPostalCodeTowns', () => {
  it('asks for postal codes only, in the given countries', async () => {
    answerWith([]);

    await fetchPostalCodeTowns('test-key', '95460', ['us', 'ca']);

    expect(fetchAutocompleteSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({
        input: '95460',
        includedPrimaryTypes: ['postal_code'],
        includedRegionCodes: ['us', 'ca'],
      }),
    );
  });

  it('asks in any country when none is given', async () => {
    answerWith([]);

    await fetchPostalCodeTowns('test-key', '95460');

    expect(fetchAutocompleteSuggestions.mock.calls[0][0]).not.toHaveProperty('includedRegionCodes');
  });

  it('gives the towns of exactly that code, without repeats, in Google’s order', async () => {
    answerWith([
      { code: '95460', components: { locality: 'Mendocino' } },
      null,
      { code: '954601', components: { locality: 'Elsewhere' } },
      { code: '95460', components: { locality: 'Mendocino' } },
      { code: '95460', components: { locality: 'Ézanville' } },
    ]);

    expect(await fetchPostalCodeTowns('test-key', '95460')).toEqual(['Mendocino', 'Ézanville']);
  });

  it('matches a code regardless of spaces and case', async () => {
    answerWith([{ code: 'V6B 1A1', components: { locality: 'Vancouver' } }]);

    expect(await fetchPostalCodeTowns('test-key', 'v6b1a1')).toEqual(['Vancouver']);
  });

  it('falls back to the postal town, and leaves out a code with neither', async () => {
    answerWith([
      { code: 'SW1A 1AA', components: { postal_town: 'London' } },
      { code: 'SW1A 1AA', components: { country: 'United Kingdom' } },
    ]);

    expect(await fetchPostalCodeTowns('test-key', 'SW1A 1AA')).toEqual(['London']);
  });

  it('looks a ZIP+4 up by its five-digit ZIP', async () => {
    answerWith([{ code: '95460', components: { locality: 'Mendocino' } }]);

    expect(await fetchPostalCodeTowns('test-key', '95460-1234')).toEqual(['Mendocino']);
    expect(fetchAutocompleteSuggestions).toHaveBeenCalledWith(
      expect.objectContaining({ input: '95460' }),
    );
  });

  it('keeps the towns it could fetch when another code’s fetch fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    answerWith([
      { code: '95460', components: {}, fails: true },
      { code: '95460', components: { locality: 'Mendocino' } },
    ]);

    expect(await fetchPostalCodeTowns('test-key', '95460')).toEqual(['Mendocino']);
    expect(consoleError).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('fails when no code’s town can be fetched', async () => {
    answerWith([{ code: '95460', components: {}, fails: true }]);

    await expect(fetchPostalCodeTowns('test-key', '95460')).rejects.toThrow('quota');
  });

  it('resolves at most three matching codes', async () => {
    answerWith(
      ['A', 'B', 'C', 'D'].map((town) => ({ code: '95460', components: { locality: town } })),
    );

    expect(await fetchPostalCodeTowns('test-key', '95460')).toEqual(['A', 'B', 'C']);
  });
});
