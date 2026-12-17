/**
 * Google Places (New) address autocomplete (SPEC §9.1, DR-23). Optional: only
 * used when a Google Maps API key is configured; with no key the Address field
 * falls back to plain inputs. Built on the non-deprecated `PlaceAutocompleteElement`.
 *
 * Note: the Places element needs a real API key to exercise, so the unit tests
 * run the plain-input fallback, mock this module to check what the Address field
 * writes when a place is chosen, or run it against a stand-in `google` global.
 */

export interface ParsedAddress {
  street_address?: string;
  city?: string;
  state_or_province?: string;
  zip_code?: string;
  country?: string;
}

let scriptPromise: Promise<void> | null = null;

/** Inject the Google Maps JS API once; subsequent calls share the same promise. */
export function loadGoogleMaps(apiKey: string): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    if (typeof google !== 'undefined' && google.maps) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey,
    )}&libraries=places&v=weekly&loading=async`;
    script.async = true;
    script.addEventListener('load', () => resolve());
    script.addEventListener('error', () => reject(new Error('Failed to load Google Maps JS API')));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

function parseAddressComponents(
  components: google.maps.places.AddressComponent[] | undefined,
): ParsedAddress {
  const byType: Record<string, string> = {};
  components?.forEach((component) => {
    const text = component.longText ?? '';
    component.types.forEach((type) => {
      byType[type] = text;
    });
  });
  const street = [byType.street_number, byType.route].filter(Boolean).join(' ');
  const zip = [byType.postal_code, byType.postal_code_suffix].filter(Boolean).join('-');
  return {
    street_address: street || undefined,
    city: byType.locality || undefined,
    state_or_province: byType.administrative_area_level_1 || undefined,
    zip_code: zip || undefined,
    country: byType.country || undefined,
  };
}

/**
 * Mount a Google `PlaceAutocompleteElement` inside `container`. On selection it
 * resolves the address components and calls `onSelect` with all sub-fields, so
 * the form can populate them atomically. Only the latest choice is reported: one
 * made again before an earlier lookup returns makes that lookup's result moot.
 * If the latest lookup fails, `onLookupError` is called and nothing is selected.
 * Returns a cleanup function, after which nothing is reported.
 */
export function mountPlaceAutocomplete(
  container: HTMLElement,
  apiKey: string,
  onSelect: (address: ParsedAddress) => void,
  onLookupError?: (error: unknown) => void,
): () => void {
  let cancelled = false;
  let latestChoice = 0;
  let element: google.maps.places.PlaceAutocompleteElement | null = null;

  void loadGoogleMaps(apiKey)
    .then(async () => {
      if (cancelled) return;
      await google.maps.importLibrary('places');
      // The field may have gone while the library loaded.
      if (cancelled) return;
      element = new google.maps.places.PlaceAutocompleteElement();
      // [Enter] should not submit the registration form while choosing an address.
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') event.preventDefault();
      });
      element.addEventListener('gmp-select', (event) => {
        const choice = ++latestChoice;
        const isCurrent = () => !cancelled && choice === latestChoice;
        const place = event.placePrediction.toPlace();
        void place.fetchFields({ fields: ['addressComponents'] }).then(
          () => {
            if (isCurrent()) onSelect(parseAddressComponents(place.addressComponents));
          },
          (error: unknown) => {
            console.error('Google Places could not look up the chosen address', error);
            if (isCurrent()) onLookupError?.(error);
          },
        );
      });
      container.replaceChildren(element);
    })
    .catch((error: unknown) => {
      console.error('Google Places autocomplete failed to load', error);
    });

  return () => {
    cancelled = true;
    if (element && container.contains(element)) container.removeChild(element);
  };
}
