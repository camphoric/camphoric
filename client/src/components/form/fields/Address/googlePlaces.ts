/**
 * Google Places (New) address autocomplete (SPEC §9.1, DR-23). Optional: only
 * used when a Google Maps API key is configured; with no key, or when Google
 * can't be loaded or refuses the key, the Address field falls back to plain
 * inputs. Built on the non-deprecated `PlaceAutocompleteElement`.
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

declare global {
  interface Window {
    /** Called by the Maps JS API when it refuses the key (bad, restricted or unbilled). */
    gm_authFailure?: () => void;
  }
}

let scriptPromise: Promise<void> | null = null;
let watchingAuth = false;
/** Why Google refused this page's key, once it has: it won't change before a reload. */
let refusal: Error | null = null;
const refusalListeners = new Set<(error: Error) => void>();

/** Google refused the key: tell every mounted autocomplete, and fail every later one. */
function refuseGoogle(error: Error) {
  refusal ??= error;
  refusalListeners.forEach((listener) => listener(error));
}

/** Listen for the Maps API refusing the key, once, keeping any handler already set. */
function watchAuthFailure() {
  if (watchingAuth) return;
  watchingAuth = true;
  const previous = window.gm_authFailure;
  window.gm_authFailure = () => {
    refuseGoogle(new Error('Google Maps refused the API key'));
    previous?.();
  };
}

/**
 * Inject the Google Maps JS API once; subsequent calls share the same promise.
 * A failed load isn't kept, so the next call requests the script again; one
 * still pending is shared, however long it takes. Once Google has refused the
 * key, every call fails: the page must be reloaded with a good one.
 */
export function loadGoogleMaps(apiKey: string): Promise<void> {
  if (refusal) return Promise.reject(refusal);
  if (scriptPromise) return scriptPromise;
  watchAuthFailure();
  const loading = new Promise<void>((resolve, reject) => {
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
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error('Failed to load Google Maps JS API'));
    });
    document.head.appendChild(script);
  });
  scriptPromise = loading;
  void loading.catch(() => {
    if (scriptPromise === loading) scriptPromise = null;
  });
  return loading;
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

/** How long Google may take to load before the caller is told it can't be shown. */
export const LOAD_TIMEOUT_MS = 10_000;

export interface PlaceAutocompleteHandlers {
  /** A place was chosen and looked up: its address, as sub-fields. */
  onSelect: (address: ParsedAddress) => void;
  /** The latest choice's lookup failed; nothing was selected. */
  onLookupError?: (error: unknown) => void;
  /**
   * The autocomplete can't be used: Google's script or Places library didn't
   * load within `LOAD_TIMEOUT_MS`, Google refused the key, or an autocomplete
   * had a request denied (e.g. a key not allowed to use Places API (New)).
   * `typed` is text typed into the element's input since the last selection
   * ('' if none: after a selection it shows Google's display text, not typing),
   * so it can be carried over.
   * Called at most once, so the caller can offer a plain input instead.
   */
  onLoadError?: (error: unknown, typed: string) => void;
}

/**
 * Mount a Google `PlaceAutocompleteElement` inside `container`. On selection it
 * resolves the address components and calls `onSelect` with all sub-fields, so
 * the form can populate them atomically. Only the latest choice is reported: one
 * made again before an earlier lookup returns makes that lookup's result moot.
 * If the latest lookup fails, `onLookupError` is called and nothing is selected;
 * if the element can't be shown at all, `onLoadError` is. Returns a cleanup
 * function, after which nothing is reported.
 */
export function mountPlaceAutocomplete(
  container: HTMLElement,
  apiKey: string,
  { onSelect, onLookupError, onLoadError }: PlaceAutocompleteHandlers,
): () => void {
  let cancelled = false;
  let failed = false;
  let latestChoice = 0;
  let element: google.maps.places.PlaceAutocompleteElement | null = null;
  // Whether the input has been typed in since a place was last chosen: after a
  // choice it shows Google's display text, which isn't typing (nor the street).
  let typedSinceChoice = false;

  const fail = (error: unknown) => {
    clearTimeout(loadTimer);
    if (cancelled || failed) return;
    failed = true;
    console.error('Google Places autocomplete is unavailable', error);
    onLoadError?.(error, typedSinceChoice ? (element?.value ?? '') : '');
  };
  // A load that hangs (a stalled request, a captive portal) mustn't leave no input.
  const loadTimer = setTimeout(
    () => fail(new Error(`Google Places didn't load within ${LOAD_TIMEOUT_MS} ms`)),
    LOAD_TIMEOUT_MS,
  );
  refusalListeners.add(fail);

  void loadGoogleMaps(apiKey)
    .then(async () => {
      if (cancelled) return;
      await google.maps.importLibrary('places');
      // The field may have gone, or Google refused the key, while the library loaded.
      if (cancelled || failed) return;
      element = new google.maps.places.PlaceAutocompleteElement();
      // [Enter] should not submit the registration form while choosing an address.
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') event.preventDefault();
      });
      // Typing in the element's own input reaches here (`input` crosses its shadow
      // root); Google filling in a chosen place doesn't fire it.
      element.addEventListener('input', () => {
        typedSinceChoice = true;
      });
      // A denied request (the key isn't allowed Places API (New), say) means no
      // suggestions here. Only this field gives way: Google doesn't say whether
      // the denial will last, and another field's typing carries over when it does.
      element.addEventListener('gmp-error', () =>
        fail(new Error('Google Places denied a request from the autocomplete')),
      );
      element.addEventListener('gmp-select', (event) => {
        typedSinceChoice = false;
        const choice = ++latestChoice;
        const isCurrent = () => !cancelled && !failed && choice === latestChoice;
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
      clearTimeout(loadTimer);
    })
    .catch(fail);

  return () => {
    cancelled = true;
    clearTimeout(loadTimer);
    refusalListeners.delete(fail);
    if (element && container.contains(element)) container.removeChild(element);
  };
}
