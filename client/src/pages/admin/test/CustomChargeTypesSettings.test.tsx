import userEvent from '@testing-library/user-event';
import { PermissionsProvider } from 'hooks/permissions';
import { renderWithProviders, screen, within } from 'test/utils';
import { ApiError } from 'utils/fetch';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomChargeTypesSettings } from '../CustomChargeTypesSettings';
import { CHARGE_TYPES } from './customChargeTypeFixtures';

const { create, update, confirmDelete } = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  confirmDelete: vi.fn(),
}));

vi.mock('hooks/useEditLease', async () => (await import('test/leases')).mockEditLease);
vi.mock('components/ConfirmDelete', () => ({ confirmDelete }));
vi.mock('store/entities', () => ({
  customChargeTypeHooks: {
    useList: () => ({ data: CHARGE_TYPES }),
    useCreate: () => ({ mutate: create, isPending: false }),
    useUpdate: () => ({ mutate: update, isPending: false }),
    useDelete: () => ({ mutate: vi.fn(), isPending: false }),
  },
}));

beforeEach(() => {
  create.mockReset();
  update.mockReset();
  confirmDelete.mockReset();
});

const asRole = (userRole: 'registrar' | 'reporter') =>
  renderWithProviders(
    <PermissionsProvider userRole={userRole}>
      <CustomChargeTypesSettings eventId="7" />
    </PermissionsProvider>,
  );

describe('CustomChargeTypesSettings', () => {
  it('lists the types with their label and name', () => {
    renderWithProviders(<CustomChargeTypesSettings eventId="7" />);
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(within(rows[1]).getByText('Linens')).toBeInTheDocument();
    expect(within(rows[1]).getByText('linens')).toBeInTheDocument();
    expect(
      within(rows[2]).getByText('Cancellation fees are recorded as this type.'),
    ).toBeInTheDocument();
  });

  it('adds a type for the event', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CustomChargeTypesSettings eventId="7" />);
    await user.click(screen.getByRole('button', { name: 'Add charge type' }));
    await user.type(await screen.findByRole('textbox', { name: /Label/ }), 'T-shirt');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(create).toHaveBeenCalledWith(
      { event: '7', label: 'T-shirt', name: 't_shirt' },
      expect.anything(),
    );
  });

  it('edits a type from the version it was opened at', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CustomChargeTypesSettings eventId="7" />);
    await user.click(screen.getByRole('button', { name: 'Edit Scholarship' }));
    const name = await screen.findByRole('textbox', { name: /Name/ });
    await user.clear(name);
    await user.type(name, 'scholarships');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith(
      { id: 23, version: 1, label: 'Scholarship', name: 'scholarships' },
      expect.anything(),
    );
  });

  it('shows the server’s reason when a save is refused', async () => {
    update.mockImplementation((_body, { onError }: { onError: (error: Error) => void }) =>
      onError(
        new ApiError(400, 'Bad Request', {
          name: ['Another charge type of this event has this name.'],
        }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<CustomChargeTypesSettings eventId="7" />);
    await user.click(screen.getByRole('button', { name: 'Edit Scholarship' }));
    const name = await screen.findByRole('textbox', { name: /Name/ });
    await user.clear(name);
    await user.type(name, 'linens');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(
      await screen.findAllByText('Another charge type of this event has this name.'),
    ).not.toHaveLength(0);
  });

  it('lets an Admin delete a type after the preview, but not the cancellation-fee one', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CustomChargeTypesSettings eventId="7" />);
    expect(screen.queryByRole('button', { name: 'Delete Cancellation fee' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Delete Linens' }));
    expect(confirmDelete).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'customchargetypes', id: 21 }),
    );
  });

  it('lets a Registrar add and edit types, but not delete them', () => {
    asRole('registrar');
    expect(screen.getByRole('button', { name: 'Add charge type' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Linens' })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: /^Delete / })).toHaveLength(0);
  });

  it('is read-only for a Reporter', () => {
    asRole('reporter');
    expect(screen.queryByRole('button', { name: 'Add charge type' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Delete / })).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'View Linens' })).toBeInTheDocument();
  });
});
