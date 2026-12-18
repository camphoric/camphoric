/**
 * ShortAddress field (SPEC §9.1; §15, DR-188) — where someone comes from, as
 * only a ZIP / postal code and a city: no street, state or country. Referenced
 * from an event's uiSchema as `ui:field: 'ShortAddress'` on an object schema
 * with `zip_code` and `city` properties.
 *
 * The ZIP comes first. When a Google Maps API key is configured, once a ZIP has
 * been typed the city input suggests the towns Google gives for it (DR-23), in
 * the countries `ui:options.regionCodes` names (e.g. `['us', 'ca']`), else in
 * any; the city can still be typed freely. A disabled or read-only form shows plain,
 * disabled inputs. Only `zip_code` and `city` are written, so a schema with
 * `additionalProperties: false` accepts the value.
 */

import { Autocomplete, SimpleGrid, Stack, TextInput, Title } from '@mantine/core';
import { type FieldProps, getUiOptions, type RJSFSchema } from '@rjsf/utils';
import { useEffect, useState } from 'react';

import { fetchPostalCodeTowns } from './postalCodeTowns';

/** How long the ZIP must stay unchanged before its towns are looked up. */
const LOOKUP_DELAY_MS = 400;

/** The shortest ZIP looked up, even when the schema's `minLength` allows a shorter one. */
const MIN_LOOKUP_LENGTH = 3;

export interface ShortAddressValue {
  city?: string;
  zip_code?: string;
}

/** The towns found for one ZIP, so a lookup for an earlier ZIP is never shown. */
interface TownLookup {
  zip: string;
  towns: string[];
}

const googleApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

/** Keep only the city and ZIP, leaving out empty ones (never street, state or country). */
function toShortAddress({ city, zip_code }: ShortAddressValue): ShortAddressValue {
  return { ...(city ? { city } : {}), ...(zip_code ? { zip_code } : {}) };
}

/** A stored value as text: data saved under an older schema may hold a number. */
function asText(stored: unknown): string {
  return typeof stored === 'string' || typeof stored === 'number' ? String(stored) : '';
}

/** `ui:options.regionCodes`, if it is a list of codes. */
function regionCodesOption(option: unknown): string[] | undefined {
  return Array.isArray(option) && option.every((code) => typeof code === 'string')
    ? option
    : undefined;
}

export function ShortAddress(props: FieldProps) {
  const stored = (props.formData ?? {}) as Record<string, unknown>;
  const value: ShortAddressValue = {
    city: asText(stored.city) || undefined,
    zip_code: asText(stored.zip_code) || undefined,
  };
  const schemaProperties = (props.schema.properties ?? {}) as Record<string, RJSFSchema>;
  const requiredKeys = props.schema.required ?? [];
  const subfieldErrors = (props.errorSchema ?? {}) as Record<
    string,
    { __errors?: string[] } | undefined
  >;
  const locked = Boolean(props.disabled || props.readonly);
  const useGoogle = Boolean(googleApiKey) && !locked;

  const zip = value.zip_code?.trim() ?? '';
  const minZipLength = Math.max(MIN_LOOKUP_LENGTH, schemaProperties.zip_code?.minLength ?? 0);
  const regionCodes = regionCodesOption(getUiOptions(props.uiSchema).regionCodes);
  // Compared as text, so a uiSchema rebuilt each render doesn't look the ZIP up again.
  const regionKey = regionCodes?.join(',') ?? '';
  const [townLookup, setTownLookup] = useState<TownLookup>({ zip: '', towns: [] });
  const townSuggestions = townLookup.zip === zip ? townLookup.towns : [];

  // Look up the ZIP's towns once it stops changing. A lookup still running when
  // the ZIP changes again, or the field goes, is dropped.
  useEffect(() => {
    if (!useGoogle || !googleApiKey || zip.length < minZipLength) return;
    const apiKey = googleApiKey;
    let isCurrent = true;
    const timer = setTimeout(() => {
      fetchPostalCodeTowns(apiKey, zip, regionKey ? regionKey.split(',') : undefined)
        .then((towns) => {
          if (isCurrent) setTownLookup({ zip, towns });
        })
        .catch((error: unknown) => {
          console.error('Looking up the towns for a postal code failed', error);
        });
    }, LOOKUP_DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [useGoogle, zip, minZipLength, regionKey]);

  const write = (patch: ShortAddressValue) =>
    props.onChange(toShortAddress({ ...value, ...patch }), props.fieldPathId.path);

  const inputProps = (key: keyof ShortAddressValue, fallbackLabel: string) => ({
    id: `${props.fieldPathId.$id}_${key}`,
    label: schemaProperties[key]?.title ?? fallbackLabel,
    required: requiredKeys.includes(key),
    disabled: locked,
    value: value[key] ?? '',
    error: props.hideError
      ? undefined
      : subfieldErrors[key]?.__errors?.filter(Boolean).join('\n') || undefined,
  });

  return (
    <Stack className="short-address" gap="sm" id={props.fieldPathId.$id}>
      {props.schema.title && <Title order={5}>{props.schema.title}</Title>}

      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
        <TextInput
          {...inputProps('zip_code', 'ZIP / Postal code')}
          onChange={(event) => write({ zip_code: event.currentTarget.value })}
        />
        <Autocomplete
          {...inputProps('city', 'City')}
          data={townSuggestions}
          onChange={(city) => write({ city })}
        />
      </SimpleGrid>
    </Stack>
  );
}
