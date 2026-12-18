/**
 * Address field (SPEC §9.1) — a composite of street/city/state/zip plus an
 * optional country select. When a Google Maps API key is configured, the street
 * field is a Google Places (New) autocomplete that, on selection, populates all
 * sub-fields atomically and suppresses Enter-to-submit (DR-23); with no key, or
 * when Google can't be loaded or used (§15, DR-189), it is a plain text input. Referenced from an event's uiSchema as
 * `ui:field: 'Address'`. A disabled or read-only form shows plain, disabled
 * inputs (the autocomplete can't be disabled).
 */

import { Input, Select, Stack, TextInput, Title } from '@mantine/core';
import type { FieldProps, RJSFSchema } from '@rjsf/utils';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';

import { mountPlaceAutocomplete, type ParsedAddress } from './googlePlaces';

const TEXT_SUBFIELDS = [
  { key: 'city', label: 'City' },
  { key: 'state_or_province', label: 'State / Province' },
  { key: 'zip_code', label: 'ZIP / Postal code' },
] as const;

type AddressValue = ParsedAddress;

interface CountrySchema {
  title?: string;
  enum?: string[];
  default?: string;
}

const googleApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

/** Shown on the street field when Google can't look up the chosen address. */
const LOOKUP_FAILED =
  "We couldn't look up that address, so it wasn't filled in. Please choose it again.";

export function Address(props: FieldProps) {
  const value = (props.formData ?? {}) as AddressValue;
  const schemaProperties = (props.schema.properties ?? {}) as Record<string, RJSFSchema>;
  const requiredKeys = props.schema.required ?? [];
  const autocompleteRef = useRef<HTMLDivElement>(null);
  const locked = Boolean(props.disabled || props.readonly);
  // Set once Google can't be used here: the street stays a plain input after.
  const [googleUnavailable, setGoogleUnavailable] = useState(false);
  const streetInputRef = useRef<HTMLInputElement>(null);
  // Whether someone was in Google's input when it gave way to the plain one.
  const refocusStreetRef = useRef(false);
  const useGoogle = Boolean(googleApiKey) && !locked && !googleUnavailable;
  const [lookupFailed, setLookupFailed] = useState(false);

  const change = (patch: Partial<AddressValue>) =>
    props.onChange({ ...value, ...patch }, props.fieldPathId.path);

  const setField = (key: keyof AddressValue) => (event: ChangeEvent<HTMLInputElement>) =>
    change({ [key]: event.currentTarget.value || undefined });

  // A choice writes the whole parsed address.
  const choosePlace = (address: ParsedAddress) => {
    setLookupFailed(false);
    props.onChange(address, props.fieldPathId.path);
  };

  // Text typed into Google's input, carried over when the plain input replaces it.
  const keepTypedStreet = (typed: string) => {
    if (typed && typed !== value.street_address) change({ street_address: typed });
  };

  // The autocomplete is mounted once, so it reads the latest value, onChange and
  // path through a ref: a camper's field can move to another index in the list.
  const latestRef = useRef({ choosePlace, keepTypedStreet });
  useEffect(() => {
    latestRef.current = { choosePlace, keepTypedStreet };
  });

  // Mount the Google autocomplete while it's shown. A choice still being looked
  // up when the field goes (its camper removed, the form disabled) is dropped.
  // A failed lookup writes nothing and says so, until the next choice succeeds.
  // If Google can't be used (blocked, offline, key refused), the street falls back
  // to a plain input, keeping the address already written or the text being typed.
  useEffect(() => {
    if (!useGoogle || !googleApiKey || !autocompleteRef.current) return;
    let isShown = true;
    const unmount = mountPlaceAutocomplete(autocompleteRef.current, googleApiKey, {
      onSelect: (address) => {
        if (isShown) latestRef.current.choosePlace(address);
      },
      onLookupError: () => {
        if (isShown) setLookupFailed(true);
      },
      onLoadError: (_error, typed) => {
        if (!isShown) return;
        refocusStreetRef.current = Boolean(
          autocompleteRef.current?.contains(document.activeElement),
        );
        latestRef.current.keepTypedStreet(typed);
        setGoogleUnavailable(true);
      },
    });
    return () => {
      isShown = false;
      unmount();
      // A remounted autocomplete starts empty, so an earlier failure no longer applies.
      setLookupFailed(false);
    };
  }, [useGoogle]);

  // Keep the cursor in the street field when it falls back while in use.
  useEffect(() => {
    if (!googleUnavailable || !refocusStreetRef.current) return;
    refocusStreetRef.current = false;
    streetInputRef.current?.focus();
  }, [googleUnavailable]);

  const labelFor = (key: string, fallback: string) =>
    (schemaProperties[key]?.title) ?? fallback;
  const isRequired = (key: string) => requiredKeys.includes(key);
  const countrySchema = schemaProperties.country as CountrySchema | undefined;

  return (
    <Stack className="address" gap="sm" id={props.fieldPathId.$id}>
      {props.schema.title && <Title order={5}>{props.schema.title}</Title>}

      {useGoogle ? (
        <Input.Wrapper
          label={labelFor('street_address', 'Street address')}
          required={isRequired('street_address')}
          error={lookupFailed ? LOOKUP_FAILED : undefined}
          // Google's element isn't wired to the wrapper's description, so announce it.
          errorProps={{ role: 'alert' }}
        >
          <div ref={autocompleteRef} />
        </Input.Wrapper>
      ) : (
        <TextInput
          ref={streetInputRef}
          label={labelFor('street_address', 'Street address')}
          required={isRequired('street_address')}
          disabled={locked}
          value={value.street_address ?? ''}
          onChange={setField('street_address')}
        />
      )}

      {TEXT_SUBFIELDS.map(({ key, label }) => (
        <TextInput
          key={key}
          label={labelFor(key, label)}
          required={isRequired(key)}
          disabled={locked}
          value={value[key] ?? ''}
          onChange={setField(key)}
        />
      ))}

      {countrySchema?.enum && (
        <Select
          label={countrySchema.title ?? 'Country'}
          required={isRequired('country')}
          disabled={locked}
          data={countrySchema.enum}
          value={value.country ?? countrySchema.default ?? null}
          onChange={(next) => change({ country: next ?? undefined })}
        />
      )}
    </Stack>
  );
}
