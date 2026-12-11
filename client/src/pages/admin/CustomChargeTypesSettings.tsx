/**
 * Custom charge types (SPEC §8.8; §15, DR-184, DR-185): the kinds of charge
 * (or credit) registrars add to campers and registrations. Registrars and
 * Admins add a type and edit its label and name; Admins delete one after the
 * usual preview (§15, DR-54), which says why one that charges still have can't
 * go. The type cancellation fees are recorded as (§15, DR-170) keeps its name
 * and isn't offered for deletion.
 */

import { Button, Group, Modal, Stack, Table, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconEdit, IconPlus, IconTrash } from '@tabler/icons-react';
import type { ApiCustomChargeType } from 'api-types';
import { confirmDelete } from 'components/ConfirmDelete';
import { RecordDeleted, WithBeingEdited } from 'components/EditLease';
import { CanEdit, usePermissions } from 'hooks/permissions';
import { useKeptRecord } from 'hooks/useKeptRecord';
import { useState } from 'react';
import { customChargeTypeHooks } from 'store/entities';
import { apiErrorMessage, apiFieldErrors, versionConflict } from 'utils/fetch';

import {
  CANCELLATION_FEE,
  type CustomChargeTypeBody,
  CustomChargeTypeForm,
} from './CustomChargeTypeForm';

export function CustomChargeTypesSettings({ eventId }: { eventId: string }) {
  const { data: chargeTypes } = customChargeTypeHooks.useList({ event: eventId });
  const { canEdit, canDeleteCustomChargeTypes } = usePermissions();
  const create = customChargeTypeHooks.useCreate();
  const update = customChargeTypeHooks.useUpdate({ handlesVersionConflict: true });
  const remove = customChargeTypeHooks.useDelete();
  // The type being edited, or 'new' while adding one.
  const [editing, setEditing] = useState<ApiCustomChargeType | 'new' | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  // As it is now, so the form can show what someone else saves — and kept open
  // if someone else deletes it meanwhile, so no unsaved edit vanishes (§9.8).
  const editingId = editing && editing !== 'new' ? String(editing.id) : undefined;
  const { record: shownType, deleted: typeDeleted } = useKeptRecord(
    editingId,
    chargeTypes?.find((type) => String(type.id) === editingId),
  );

  const close = () => {
    setEditing(null);
    setFieldErrors({});
  };

  const fail = (error: Error) => {
    if (versionConflict(error)) {
      // Someone else saved it since it was opened (§9.8, DR-109): opening it
      // again shows theirs.
      close();
      notifications.show({
        color: 'yellow',
        message:
          'Someone else changed this charge type, so yours wasn’t saved. Open it again to see theirs.',
      });
      return;
    }
    setFieldErrors(apiFieldErrors(error));
    notifications.show({ color: 'red', message: apiErrorMessage(error) });
  };

  const save = (body: CustomChargeTypeBody, shown?: ApiCustomChargeType) => {
    const done = {
      onSuccess: () => {
        notifications.show({ color: 'green', message: 'Charge type saved' });
        close();
      },
      onError: fail,
    };
    if (editing === 'new') {
      create.mutate({ event: eventId, ...body }, done);
    } else if (shown) {
      update.mutate({ id: shown.id, version: shown.version, ...body }, done);
    }
  };

  const confirmDeleteType = (chargeType: ApiCustomChargeType) =>
    confirmDelete({
      path: 'customchargetypes',
      id: chargeType.id,
      title: 'Delete charge type',
      message: (
        <>
          Delete the charge type “{chargeType.label}” ({chargeType.name})? Registrars won’t be able
          to add charges of it.
        </>
      ),
      onConfirm: () =>
        remove.mutate(
          { id: chargeType.id, version: chargeType.version },
          {
            onError: (error) =>
              notifications.show({ color: 'red', message: apiErrorMessage(error) }),
          },
        ),
    });

  return (
    <Stack>
      <Group justify="space-between">
        <Title order={3}>Custom charge types</Title>
        <CanEdit>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
            Add charge type
          </Button>
        </CanEdit>
      </Group>
      <Text size="sm" c="dimmed">
        The kinds of charge, or credit, registrars add to a camper or a registration. Templates and
        reports refer to a type by its name.
      </Text>

      <Table.ScrollContainer minWidth={480}>
        <Table withTableBorder>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Label</Table.Th>
              <Table.Th>Name</Table.Th>
              <Table.Th aria-label="Actions" />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {(chargeTypes ?? []).length === 0 ? (
              <Table.Tr>
                <Table.Td colSpan={3}>
                  <Text c="dimmed" size="sm" ta="center" py="md">
                    {chargeTypes ? 'No charge types yet.' : 'Loading…'}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ) : (
              chargeTypes!.map((chargeType) => (
                <Table.Tr key={chargeType.id}>
                  <Table.Td>
                    <WithBeingEdited model="customchargetype" id={chargeType.id}>
                      {chargeType.label}
                    </WithBeingEdited>
                  </Table.Td>
                  <Table.Td>
                    <Text ff="monospace" size="sm">
                      {chargeType.name}
                    </Text>
                    {chargeType.name === CANCELLATION_FEE && (
                      <Text size="xs" c="dimmed">
                        Cancellation fees are recorded as this type.
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs" wrap="nowrap" justify="flex-end">
                      <Button
                        size="compact-sm"
                        variant="light"
                        leftSection={<IconEdit size={14} />}
                        aria-label={`${canEdit ? 'Edit' : 'View'} ${chargeType.label}`}
                        onClick={() => setEditing(chargeType)}
                      >
                        {canEdit ? 'Edit' : 'View'}
                      </Button>
                      {canDeleteCustomChargeTypes && chargeType.name !== CANCELLATION_FEE && (
                        <Button
                          size="compact-sm"
                          variant="light"
                          color="red"
                          leftSection={<IconTrash size={14} />}
                          aria-label={`Delete ${chargeType.label}`}
                          onClick={() => confirmDeleteType(chargeType)}
                        >
                          Delete
                        </Button>
                      )}
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Modal
        opened={editing !== null}
        onClose={close}
        title={
          editing === 'new'
            ? 'Add a charge type'
            : canEdit
              ? 'Edit charge type'
              : (editing?.label ?? 'Charge type')
        }
      >
        {typeDeleted && <RecordDeleted label="charge type" />}
        {editing !== null && (
          <CustomChargeTypeForm
            chargeType={editing === 'new' ? undefined : (shownType ?? editing)}
            onSubmit={save}
            onCancel={close}
            saving={create.isPending || update.isPending}
            errors={fieldErrors}
          />
        )}
      </Modal>
    </Stack>
  );
}
