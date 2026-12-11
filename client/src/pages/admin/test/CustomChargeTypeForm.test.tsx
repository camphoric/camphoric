import userEvent from '@testing-library/user-event';
import { PermissionsProvider } from 'hooks/permissions';
import { renderWithProviders, screen } from 'test/utils';
import { describe, expect, it, vi } from 'vitest';

import { CustomChargeTypeForm, nameFromLabel, nameProblem } from '../CustomChargeTypeForm';
import { sampleChargeType } from './customChargeTypeFixtures';

vi.mock('hooks/useEditLease', async () => (await import('test/leases')).mockEditLease);

function setup(props: Partial<Parameters<typeof CustomChargeTypeForm>[0]> = {}) {
  const onSubmit = vi.fn();
  renderWithProviders(<CustomChargeTypeForm onSubmit={onSubmit} onCancel={vi.fn()} {...props} />);
  return { onSubmit, user: userEvent.setup() };
}

const label = () => screen.getByRole('textbox', { name: /Label/ });
const name = () => screen.getByRole('textbox', { name: /Name/ });

describe('nameFromLabel', () => {
  it('makes a slug-like name', () => {
    expect(nameFromLabel('Extra bedding (queen)')).toBe('extra_bedding_queen');
    expect(nameFromLabel('  Café crème ')).toBe('cafe_creme');
    expect(nameFromLabel('2nd week')).toBe('nd_week');
    expect(nameFromLabel('!!!')).toBe('');
  });
});

describe('nameProblem', () => {
  it('passes a slug-like name, as the server does', () => {
    for (const ok of ['linens', 'new-camper-discount', 'badge_refund', 'x2']) {
      expect(nameProblem(ok)).toBeNull();
    }
    for (const bad of ['', 'Linens', 'extra bedding', '2nd', '_x', 'cancellation_fee']) {
      expect(nameProblem(bad)).not.toBeNull();
    }
  });
});

describe('CustomChargeTypeForm', () => {
  it('adds a type, its name following the label', async () => {
    const { onSubmit, user } = setup();
    await user.type(label(), 'Extra bedding');
    expect(name()).toHaveValue('extra_bedding');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith(
      { label: 'Extra bedding', name: 'extra_bedding' },
      undefined,
    );
  });

  it('stops following the label once the name is edited', async () => {
    const { onSubmit, user } = setup();
    await user.type(label(), 'Bed');
    await user.clear(name());
    await user.type(name(), 'bedding');
    await user.type(label(), 'ding');
    expect(name()).toHaveValue('bedding');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ label: 'Bedding', name: 'bedding' }, undefined);
  });

  it('won’t save a name that isn’t slug-like', async () => {
    const { onSubmit, user } = setup({ chargeType: sampleChargeType() });
    await user.clear(name());
    await user.type(name(), 'Extra Linens');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/Use lower-case letters, digits/)).toBeInTheDocument();
  });

  it('keeps a name saved before the rule while it’s unchanged', async () => {
    const old = sampleChargeType({ name: 'Badge Refund', label: 'Badge refund' });
    const { onSubmit, user } = setup({ chargeType: old });
    await user.clear(label());
    await user.type(label(), 'Badge refunds');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({ label: 'Badge refunds', name: 'Badge Refund' }, old);
  });

  it('keeps the cancellation-fee type’s name', async () => {
    const fee = sampleChargeType({ id: 22, name: 'cancellation_fee', label: 'Cancellation fee' });
    const { onSubmit, user } = setup({ chargeType: fee });
    expect(name()).toHaveAttribute('readonly');
    expect(screen.getByText(/so its name can’t change/)).toBeInTheDocument();
    await user.type(label(), 's');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith(
      { label: 'Cancellation fees', name: 'cancellation_fee' },
      fee,
    );
  });

  it('shows the server’s message for a refused name', () => {
    setup({
      chargeType: sampleChargeType(),
      errors: { name: 'Another charge type of this event has this name.' },
    });
    expect(
      screen.getByText('Another charge type of this event has this name.'),
    ).toBeInTheDocument();
  });

  it('is read-only for a Reporter', () => {
    renderWithProviders(
      <PermissionsProvider userRole="reporter">
        <CustomChargeTypeForm
          chargeType={sampleChargeType()}
          onSubmit={vi.fn()}
          onCancel={vi.fn()}
        />
      </PermissionsProvider>,
    );
    expect(screen.getByRole('textbox', { name: /Label/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });
});
