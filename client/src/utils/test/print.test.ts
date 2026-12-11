import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { printHtml } from '../print';

const frames = () => [...document.querySelectorAll('iframe')];

/**
 * Each frame window's stubbed print dialog. The stub goes on as soon as code
 * reaches for the window: jsdom loads no srcdoc, and fires the frame's load for
 * its blank document inside appendChild, before printHtml returns.
 */
const prints = new Map<Window, Mock<() => void>>();
const contentWindow = Object.getOwnPropertyDescriptor(
  HTMLIFrameElement.prototype,
  'contentWindow',
)!;

beforeEach(() => {
  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockImplementation(function (
    this: HTMLIFrameElement,
  ) {
    const win = contentWindow.get!.call(this) as Window | null;
    if (win && !prints.has(win)) {
      prints.set(
        win,
        vi.spyOn(win, 'print').mockImplementation(() => {}),
      );
    }
    return win;
  });
});

/** Start a print, with the frame's print dialog stubbed. */
function startPrint(html: string, title: string) {
  printHtml(html, title);
  const frame = frames().at(-1)!;
  const win = frame.contentWindow!;
  return { frame, win, print: prints.get(win)! };
}

afterEach(() => {
  frames().forEach((frame) => frame.remove());
  prints.clear();
  vi.restoreAllMocks();
});

describe('printHtml', () => {
  it('prints the document from a hidden frame that runs no scripts', async () => {
    const { frame, print } = startPrint('<p>Roster</p>', 'Roster');

    expect(frame.srcdoc).toBe('<p>Roster</p>');
    expect(frame.title).toBe('Roster');
    expect(frame.getAttribute('sandbox')).toBe('allow-same-origin allow-modals');
    expect(frame).toHaveAttribute('aria-hidden', 'true');
    expect(frame.style.width).toBe('0px');

    await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
  });

  it('keeps the frame after printing, so an early afterprint can’t blank the print', async () => {
    const { win, print } = startPrint('<p>Roster</p>', 'Roster');
    await vi.waitFor(() => expect(print).toHaveBeenCalled());

    win.dispatchEvent(new Event('afterprint'));
    expect(frames()).toHaveLength(1);
  });

  it('replaces a frame left from an earlier print', async () => {
    startPrint('<p>One</p>', 'One');
    const { print } = startPrint('<p>Two</p>', 'Two');

    expect(frames().map((frame) => frame.title)).toEqual(['Two']);
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
  });
});
