import type { ApiCamper } from 'api-types';
import { act, renderWithProviders, screen } from 'test/utils';
import { describe, expect, it, vi } from 'vitest';

import { LodgingTimeline } from '../LodgingTimeline';
import { DAYS, FILTER_NODES, leavesWith } from './lodgingFixtures';

/** jsdom lays nothing out, so each day is the timeline's narrowest. */
const DAY_WIDTH = 44;
const barWidth = (days: number) => `${days * DAY_WIDTH - 4}px`;

const STAY = [DAYS[0], DAYS[1], DAYS[2]];
const bob = (stay: string[]) =>
  ({
    id: 1,
    attributes: { first_name: 'Bob', last_name: 'Ross' },
    lodging: 10,
    stay,
  }) as unknown as ApiCamper;

function Timeline({ stay, onAssign }: { stay: string[]; onAssign: () => void }) {
  return (
    <LodgingTimeline
      days={DAYS}
      leaves={leavesWith([bob(stay)])}
      filterNodes={FILTER_NODES}
      shownLodgingIds={[]}
      onShownLodgingChange={vi.fn()}
      unassigned={[]}
      defaultStayLength={2}
      onAssign={onAssign}
      onUnassign={vi.fn()}
    />
  );
}

describe('LodgingTimeline campers with no days', () => {
  const inUnit = (id: number, first: string, stay: string[] | null) =>
    ({
      id,
      attributes: { first_name: first, last_name: 'Ross' },
      lodging: 10,
      stay,
    }) as unknown as ApiCamper;

  it.each([
    ['no stay', null],
    ['an empty stay', []],
    ['a stay outside the event', ['2026-09-01']],
    ['a stay of departure day alone', [DAYS[3]]],
  ])('lists a camper in a unit with %s in the sidebar, not as a bar', (_, stay) => {
    const annie = inUnit(3, 'Annie', stay);
    const placed = bob(STAY);
    renderWithProviders(
      <LodgingTimeline
        days={DAYS}
        leaves={leavesWith([annie, placed])}
        filterNodes={FILTER_NODES}
        shownLodgingIds={[]}
        onShownLodgingChange={vi.fn()}
        unassigned={[annie]}
        defaultStayLength={2}
        onAssign={vi.fn()}
        onUnassign={vi.fn()}
      />,
    );
    expect(screen.getByText('Unassigned (1)')).toBeInTheDocument();
    // Only the sidebar's chip: no bar, which would share its drag id.
    expect(screen.getAllByRole('button', { name: 'Annie Ross' })).toHaveLength(1);
    // A camper there with days is still a bar, in the row's first slot (Annie takes none).
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    expect(bar.style.width).toBe(barWidth(3));
    expect(bar.style.top).toBe('6px');
  });
});

/** Drags the bar's right edge by a number of days. */
function resize(bar: HTMLElement, byDays: number) {
  const handle = bar.lastElementChild as HTMLElement;
  pointer(handle, 'pointerdown', 0);
  pointer(window, 'pointermove', byDays * DAY_WIDTH);
  pointer(window, 'pointerup', byDays * DAY_WIDTH);
}

describe('LodgingTimeline resizing', () => {
  it('keeps a resized bar’s length until the camper’s stay catches up', () => {
    const onAssign = vi.fn();
    const { rerender } = renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    expect(bar.style.width).toBe(barWidth(3));

    resize(bar, -1);
    expect(onAssign).toHaveBeenCalledWith(1, 10, [DAYS[0], DAYS[1]]);
    // The new stay hasn't reached the timeline yet; the bar mustn't flash back.
    expect(bar.style.width).toBe(barWidth(2));

    rerender(<Timeline stay={[DAYS[0], DAYS[1]]} onAssign={onAssign} />);
    expect(bar.style.width).toBe(barWidth(2));
  });

  it('shows the old stay when a save is rolled back', () => {
    const onAssign = vi.fn();
    const { rerender } = renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    resize(bar, -1);
    rerender(<Timeline stay={[DAYS[0], DAYS[1]]} onAssign={onAssign} />);
    rerender(<Timeline stay={[...STAY]} onAssign={onAssign} />);
    expect(bar.style.width).toBe(barWidth(3));
  });

  it('keeps a bar as it was when the browser cancels the resize', () => {
    const onAssign = vi.fn();
    renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    pointer(bar.lastElementChild!, 'pointerdown', 0);
    pointer(window, 'pointermove', -DAY_WIDTH);
    expect(bar.style.width).toBe(barWidth(2));

    // A touch taken for a scroll: cancelled, never released.
    pointer(window, 'pointercancel', -DAY_WIDTH);
    expect(bar.style.width).toBe(barWidth(3));
    // Later moves and clicks elsewhere don't pick the resize back up.
    pointer(window, 'pointermove', 2 * DAY_WIDTH);
    pointer(window, 'pointerup', 2 * DAY_WIDTH);
    expect(bar.style.width).toBe(barWidth(3));
    expect(onAssign).not.toHaveBeenCalled();
  });

  it('saves nothing when the timeline goes away mid-resize', () => {
    const onAssign = vi.fn();
    const { unmount } = renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    pointer(bar.lastElementChild!, 'pointerdown', 0);
    unmount();
    pointer(window, 'pointerup', -DAY_WIDTH);
    expect(onAssign).not.toHaveBeenCalled();
  });

  it('ends a resize only with the pointer that started it', () => {
    const onAssign = vi.fn();
    renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    pointer(bar.lastElementChild!, 'pointerdown', 0, 1);
    // Another finger lifting, or another pointer cancelled, leaves it under way.
    pointer(window, 'pointerup', -DAY_WIDTH, 2);
    pointer(window, 'pointercancel', -DAY_WIDTH, 2);
    expect(onAssign).not.toHaveBeenCalled();
    pointer(window, 'pointerup', -DAY_WIDTH, 1);
    expect(onAssign).toHaveBeenCalledWith(1, 10, [DAYS[0], DAYS[1]]);
  });

  it('doesn’t resize with a secondary button', () => {
    const onAssign = vi.fn();
    renderWithProviders(<Timeline stay={STAY} onAssign={onAssign} />);
    const bar = screen.getByRole('button', { name: 'Bob Ross' });
    // A right-click whose release the context menu swallows…
    pointer(bar.lastElementChild!, 'pointerdown', 0, 1, 2);
    pointer(window, 'pointermove', -DAY_WIDTH);
    expect(bar.style.width).toBe(barWidth(3));
    // …isn't finished by the next left click elsewhere.
    pointer(window, 'pointerup', -DAY_WIDTH);
    expect(onAssign).not.toHaveBeenCalled();
  });
});

/** Sends a pointer event (jsdom has no PointerEvent, so a mouse event with a pointer id). */
function pointer(target: EventTarget, type: string, clientX: number, pointerId = 1, button = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX, button });
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  act(() => {
    target.dispatchEvent(event);
  });
}
