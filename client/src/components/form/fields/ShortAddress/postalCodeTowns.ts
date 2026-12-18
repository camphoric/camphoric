/**
 * The towns a postal code belongs to, from Google Places (New) (SPEC §9.1;
 * §15, DR-23, DR-188), for the ShortAddress field's city suggestions. Only used
 * when a Google Maps API key is configured. It uses Places Autocomplete (New),
 * the API the Address field's autocomplete already uses, so a key needs nothing
 * more enabled.
 *
 * Note: this needs a real API key to exercise, so the unit tests mock it.
 */

import { loadGoogleMaps } from '../Address/googlePlaces';

/** At most this many matching postal codes are resolved to a town (each one is a details call). */
const MAX_POSTAL_CODES = 3;

/** `95460`, `v6b 1a1` → a form to compare postal codes by: no spaces, upper case. */
function normalizePostalCode(postalCode: string): string {
  return postalCode.replace(/\s+/g, '').toUpperCase();
}

/** A US ZIP+4 (`95460-1234`) as its five-digit ZIP, which is what Google knows; any other code as typed. */
function lookupCode(postalCode: string): string {
  const trimmed = postalCode.trim();
  return /^\d{5}-\d{4}$/.test(trimmed) ? trimmed.slice(0, 5) : trimmed;
}

/** The town a place's address names: its locality, else its postal town (as in the UK). */
function townOf(components: google.maps.places.AddressComponent[] | undefined): string | undefined {
  const named = (type: string) =>
    components?.find((component) => component.types.includes(type))?.longText ?? undefined;
  return named('locality') ?? named('postal_town');
}

/**
 * The towns Google gives for exactly `postalCode`, without repeats, best match
 * first. A partial code matches nothing, so `954` doesn't suggest every town
 * whose ZIP starts with it; a ZIP+4 is looked up by its ZIP. Empty when Google
 * knows no such code. If one code's town can't be fetched, the others' still
 * are; it fails only when every one does. `regionCodes`
 * (CLDR codes such as `us`, `ca`) keeps out the same code in other countries:
 * 95460 is a ZIP in California and a postcode in France.
 */
export async function fetchPostalCodeTowns(
  apiKey: string,
  postalCode: string,
  regionCodes?: string[],
): Promise<string[]> {
  await loadGoogleMaps(apiKey);
  const { AutocompleteSessionToken, AutocompleteSuggestion } =
    await google.maps.importLibrary('places');
  const code = lookupCode(postalCode);
  const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input: code,
    includedPrimaryTypes: ['postal_code'],
    ...(regionCodes?.length ? { includedRegionCodes: regionCodes } : {}),
    sessionToken: new AutocompleteSessionToken(),
  });

  const wanted = normalizePostalCode(code);
  const exactCodes = suggestions
    .map((suggestion) => suggestion.placePrediction)
    .filter(
      (prediction): prediction is google.maps.places.PlacePrediction =>
        prediction !== null && normalizePostalCode(prediction.mainText?.text ?? '') === wanted,
    )
    .slice(0, MAX_POSTAL_CODES);

  const lookups = await Promise.allSettled(
    exactCodes.map(async (prediction) => {
      const place = prediction.toPlace();
      await place.fetchFields({ fields: ['addressComponents'] });
      return townOf(place.addressComponents);
    }),
  );
  const failures = lookups.filter((lookup) => lookup.status === 'rejected');
  if (failures.length && failures.length === lookups.length) throw failures[0].reason;
  failures.forEach((failure) => {
    console.error('Looking up the town of a postal code failed', failure.reason);
  });
  const towns = lookups.map((lookup) => (lookup.status === 'fulfilled' ? lookup.value : undefined));
  return [...new Set(towns.filter((town): town is string => Boolean(town)))];
}
