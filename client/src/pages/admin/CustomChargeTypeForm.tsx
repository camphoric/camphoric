/**
 * Add or edit a custom charge type (SPEC §8.8; §15, DR-184): its label, which
 * names the charge wherever it's shown, and its name, which templates and
 * reports use to refer to it. A new or changed name is lower-case letters,
 * digits, hyphens and underscores, starting with a letter, and no other of the
 * event's types may have it (the server checks that); a name saved before the
 * rule stays until it's changed. While adding a type, its name follows the
 * label until it's edited. The type cancellation fees are recorded as keeps its
 * name (§15, DR-170).
 */

import { Button, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import type { ApiCustomChargeType } from 'api-types';
import { EditLeaseNotice } from 'components/EditLease';
import { FormActions } from 'components/FormActions';
import { CanEdit, ReadOnlyFieldset, usePermissions, ViewOnly } from 'hooks/permissions';
import { useLatestWhileUnchanged } from 'hooks/useEditableRecord';
import { useEditLease } from 'hooks/useEditLease';
import { useState } from 'react';

/** The type the server records cancellation fees as (§15, DR-170). */
export const CANCELLATION_FEE = 'cancellation_fee';

/** What the form saves. */
export type CustomChargeTypeBody = Pick<ApiCustomChargeType, 'label' | 'name'>;

const NAME_PATTERN = /^[a-z][a-z0-9_-]*$/;

/** A name made from a label: "Extra bedding (queen)" → `extra_bedding_queen`. */
export function nameFromLabel(label: string): string {
  return label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '');
}

/** Why a new or changed name can't be saved, or null when it can. */
export function nameProblem(name: string): string | null {
  if (!name) return 'Give the type a name';
  if (name === CANCELLATION_FEE) {
    return `“${CANCELLATION_FEE}” is kept for the type cancellation fees are recorded as`;
  }
  if (!NAME_PATTERN.test(name)) {
    return 'Use lower-case letters, digits, hyphens and underscores, starting with a letter';
  }
  return null;
}

interface CustomChargeTypeFormProps {
  /** The type being edited; omit to add one. */
  chargeType?: ApiCustomChargeType;
  /** With the version of the type the form showed (none for a new one). */
  onSubmit: (body: CustomChargeTypeBody, shown?: ApiCustomChargeType) => void;
  onCancel: () => void;
  saving?: boolean;
  /** The server's messages by field, from a refused save. */
  errors?: Record<string, string>;
}

const valuesOf = (chargeType?: ApiCustomChargeType): CustomChargeTypeBody => ({
  label: chargeType?.label ?? '',
  name: chargeType?.name ?? '',
});

export function CustomChargeTypeForm({
  chargeType: latest,
  onSubmit,
  onCancel,
  saving,
  errors = {},
}: CustomChargeTypeFormProps) {
  const { canEdit } = usePermissions();
  // A new type's name follows its label until the name is edited.
  const [nameEdited, setNameEdited] = useState(!!latest);
  const form = useForm<CustomChargeTypeBody>({
    initialValues: valuesOf(latest),
    validate: {
      label: (value) => (value.trim() ? null : 'Give the type a label'),
    },
  });
  // The version shown: a newer one shows while nothing here is unsaved.
  const [chargeType] = useLatestWhileUnchanged<ApiCustomChargeType>(
    latest,
    (): boolean => !form.isDirty(),
    (record): void => {
      const values = valuesOf(record);
      form.setInitialValues(values);
      form.setValues(values);
      form.resetDirty(values);
    },
  );
  const isCancellationFee = chargeType?.name === CANCELLATION_FEE;

  // Who else is editing it (§9.8): held while there are unsaved changes.
  const lease = useEditLease(
    chargeType ? 'customchargetype' : undefined,
    chargeType?.id ?? 0,
    form.isDirty(),
  );

  const submit = (values: CustomChargeTypeBody) => {
    const name = values.name.trim();
    // An unchanged name passes, even one saved before the rule.
    const problem = chargeType && name === chargeType.name ? null : nameProblem(name);
    if (problem) {
      form.setFieldError('name', problem);
      return;
    }
    onSubmit({ label: values.label.trim(), name }, chargeType);
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <EditLeaseNotice label="charge type" lease={lease} />
      <ViewOnly when={lease.viewOnly}>
        <Stack>
          <ReadOnlyFieldset>
            <Stack>
              <TextInput
                label="Label"
                description="Names the charge on campers, registrations and invoices."
                withAsterisk
                {...form.getInputProps('label')}
                onChange={(event) => {
                  const label = event.currentTarget.value;
                  form.setFieldValue('label', label);
                  if (!nameEdited) form.setFieldValue('name', nameFromLabel(label));
                }}
                error={form.errors.label ?? errors.label}
              />
              <TextInput
                label="Name"
                description={
                  isCancellationFee
                    ? 'Cancellation fees are recorded as this type, so its name can’t change.'
                    : 'How templates and reports refer to it: lower-case letters, digits, hyphens and underscores, starting with a letter.'
                }
                withAsterisk={!isCancellationFee}
                readOnly={isCancellationFee}
                styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
                {...form.getInputProps('name')}
                onChange={(event) => {
                  setNameEdited(true);
                  form.setFieldValue('name', event.currentTarget.value);
                }}
                error={form.errors.name ?? errors.name}
              />
            </Stack>
          </ReadOnlyFieldset>
          <FormActions>
            <Button variant="default" onClick={onCancel}>
              {canEdit ? 'Cancel' : 'Close'}
            </Button>
            <CanEdit>
              <Button type="submit" loading={saving}>
                Save
              </Button>
            </CanEdit>
          </FormActions>
        </Stack>
      </ViewOnly>
    </form>
  );
}
