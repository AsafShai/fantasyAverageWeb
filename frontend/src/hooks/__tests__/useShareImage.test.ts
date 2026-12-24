// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBlob } from 'html-to-image';
import { exportScale, canCopyImage, canShareFile, countLines, pinSingleLines,
  renderNodeToPng, shareFileName, useShareImage } from '../useShareImage';

vi.mock('html-to-image', () => ({ toBlob: vi.fn() }));
const toBlobMock = vi.mocked(toBlob);

const png = (label = 'png') => new Blob([label], { type: 'image/png' });

function setNavigator(props: Record<string, unknown>) {
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(navigator, key, { value, configurable: true, writable: true });
  }
}

async function renderReady() {
  const hook = renderHook(() => useShareImage('roto-rankings-2026-10-19.png', 'Roto Rankings'));
  hook.result.current.cardRef.current = document.createElement('div');
  await act(() => hook.result.current.render());
  return hook;
}

beforeEach(() => {
  toBlobMock.mockResolvedValue(png());
  URL.createObjectURL = vi.fn(() => 'blob:card');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  setNavigator({ share: undefined, canShare: undefined, clipboard: undefined });
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('renderNodeToPng', () => {
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const card = () => {
    const node = document.createElement('div');
    node.appendChild(document.createElement('img'));
    return node;
  };
  afterEach(() => setNavigator({ userAgent: CHROME }));

  it('keys embedded images by their full URL: ESPN headshots differ only in the query', async () => {
    setNavigator({ userAgent: CHROME });
    await renderNodeToPng(card());
    expect(toBlobMock).toHaveBeenCalledTimes(1);
    expect(toBlobMock.mock.calls[0][1]).toMatchObject({ includeQueryParams: true, cacheBust: false });
  });

  it('renders twice on WebKit so the photos have decoded by the kept pass', async () => {
    setNavigator({ userAgent: SAFARI });
    await renderNodeToPng(card());
    expect(toBlobMock).toHaveBeenCalledTimes(2);
    toBlobMock.mockClear();
    await renderNodeToPng(document.createElement('div'));   // nothing to decode: one pass
    expect(toBlobMock).toHaveBeenCalledTimes(1);
  });

  it('renders twice on WebKit for photos drawn into an SVG chart too', async () => {
    // The Player map draws every face as an SVG <image>, with no <img> on the card.
    setNavigator({ userAgent: SAFARI });
    const node = document.createElement('div');
    const svg = node.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
    svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'image'));
    await renderNodeToPng(node);
    expect(toBlobMock).toHaveBeenCalledTimes(2);
  });
});

describe('countLines', () => {
  const box = (top: number, height: number) => ({ top, bottom: top + height });

  it('counts plain lines', () => {
    expect(countLines([])).toBe(0);
    expect(countLines([box(0, 17)])).toBe(1);
    expect(countLines([box(0, 17), box(20, 17), box(40, 17)])).toBe(3);
  });

  it('keeps a big emoji beside small text on one line', () => {
    // "Amihai's Awesome Team" at 14px with a trophy drawn taller around the same middle.
    expect(countLines([box(2, 17), box(-1, 23)])).toBe(1);
  });

  it('tells two tight lines apart though their boxes overlap', () => {
    // A 44px display face at line-height 1.05: boxes 56px tall, lines 46px apart,
    // and the trophy on the second line reaching up into the first.
    expect(countLines([box(-5, 56), box(41, 56), box(38, 60)])).toBe(2);
  });
});

describe('pinSingleLines', () => {
  function card(html: string): HTMLElement {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  }
  const marked = (root: HTMLElement) => [...root.querySelectorAll('[data-share-one-line]')].map(el => el.id);
  // jsdom lays nothing out: the line count of each element is given by id.
  const lines = (counts: Record<string, number>) => (el: Element) => counts[el.id] ?? 0;

  afterEach(() => { document.body.innerHTML = ''; });

  it('marks the text that sits on one line and leaves wrapped text alone', () => {
    const root = card(`
      <div id="name">Amihai's Awesome Team 🏆</div>
      <p id="note">A note long enough to run over two lines of the card</p>
      <div id="group"><span id="label">GETS</span></div>
      <div id="hidden">not laid out</div>`);
    pinSingleLines(root, lines({ name: 1, note: 2, label: 1, hidden: 0 }));
    expect(marked(root)).toEqual(['name', 'label']);
    // The rule that does the work is added once, whatever stylesheet the card uses.
    const rule = document.getElementById('share-one-line-style')?.textContent ?? '';
    expect(rule).toContain('white-space:nowrap');
    pinSingleLines(root, lines({ name: 1, label: 1 }));
    expect(document.querySelectorAll('#share-one-line-style')).toHaveLength(1);
  });

  it('keeps the ellipsis of text the page already cut, and skips SVG and style text', () => {
    const root = card(`
      <div id="cut">A very long player name that the row truncates</div>
      <svg><text id="tick">+2</text></svg>
      <style id="css">.x{color:red}</style>
      <div id="fits">Chat GPT</div>`);
    const cut = root.querySelector('#cut') as HTMLElement;
    Object.defineProperty(cut, 'scrollWidth', { value: 300 });
    Object.defineProperty(cut, 'clientWidth', { value: 120 });
    pinSingleLines(root, () => 1);
    expect(marked(root)).toEqual(['fits']);
  });

  it('re-reads the card on every export: a name that now wraps loses its mark', () => {
    const root = card('<div id="name">Short</div>');
    pinSingleLines(root, lines({ name: 1 }));
    expect(marked(root)).toEqual(['name']);
    pinSingleLines(root, lines({ name: 2 }));
    expect(marked(root)).toEqual([]);
  });

  it('runs before the image is taken', async () => {
    const root = card('<div id="name">Amihai\'s Awesome Team 🏆</div>');
    const name = root.querySelector('#name') as HTMLElement;
    const range = { selectNodeContents: vi.fn(), getClientRects: () => [{ top: 0, bottom: 17, width: 198, height: 17 }] };
    vi.spyOn(document, 'createRange').mockReturnValue(range as unknown as Range);
    await renderNodeToPng(root);
    expect(name.hasAttribute('data-share-one-line')).toBe(true);
    vi.restoreAllMocks();
  });
});

describe('shareFileName', () => {
  it('slugs the title and appends the date', () => {
    expect(shareFileName('Brick City ⇄ Dunk Tank', '2026-10-19')).toBe('brick-city-dunk-tank-2026-10-19.png');
    expect(shareFileName('⇄', '2026-10-19')).toBe('fantasy-league-2026-10-19.png');
  });
});

describe('capability checks', () => {
  it('needs both share and canShare(files) to share a file', () => {
    const file = new File([png()], 'a.png', { type: 'image/png' });
    expect(canShareFile(file)).toBe(false);
    setNavigator({ share: vi.fn(), canShare: vi.fn(() => true) });
    expect(canShareFile(file)).toBe(true);
    setNavigator({ canShare: vi.fn(() => false) });
    expect(canShareFile(file)).toBe(false);
  });

  it('needs ClipboardItem and clipboard.write to copy an image', () => {
    expect(canCopyImage()).toBe(false);
    vi.stubGlobal('ClipboardItem', class {});
    setNavigator({ clipboard: { write: vi.fn() } });
    expect(canCopyImage()).toBe(true);
  });
});

describe('useShareImage', () => {
  it('renders the card node to a 2x PNG', async () => {
    const { result } = await renderReady();
    expect(toBlobMock).toHaveBeenCalledWith(expect.any(HTMLDivElement), expect.objectContaining({ pixelRatio: 2, skipFonts: true }));
    expect(result.current.status).toBe('ready');
    expect(result.current.file?.name).toBe('roto-rankings-2026-10-19.png');
    expect(result.current.file?.type).toBe('image/png');
  });

  it('reports a render failure', async () => {
    toBlobMock.mockRejectedValueOnce(new Error('canvas tainted'));
    const { result } = await renderReady();
    expect(result.current.status).toBe('error');
    expect(result.current.error).toBe('canvas tainted');
    expect(result.current.blob).toBeNull();
  });

  it('keeps only the newest render when two overlap', async () => {
    let resolveFirst: (b: Blob) => void = () => {};
    toBlobMock
      .mockReturnValueOnce(new Promise<Blob>(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(png('second'));
    const { result } = renderHook(() => useShareImage('a.png', 'A'));
    result.current.cardRef.current = document.createElement('div');
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.render();
      await result.current.render();
    });
    await act(async () => {
      resolveFirst(png('first'));
      await first;
    });
    expect(await result.current.blob?.text()).toBe('second');
  });

  it('opens the share sheet with the PNG file', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, canShare: vi.fn(() => true) });
    const { result } = await renderReady();
    await expect(result.current.share()).resolves.toBe('shared');
    const [data] = share.mock.calls[0];
    expect(data.title).toBe('Roto Rankings');
    expect(data.files[0].name).toBe('roto-rankings-2026-10-19.png');
  });

  it('treats a dismissed share sheet as cancelled, not an error', async () => {
    setNavigator({
      share: vi.fn().mockRejectedValue(new DOMException('dismissed', 'AbortError')),
      canShare: vi.fn(() => true),
    });
    const { result } = await renderReady();
    await expect(result.current.share()).resolves.toBe('cancelled');
  });

  it('downloads instead when the browser cannot share files', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { result } = await renderReady();
    await expect(result.current.share()).resolves.toBe('downloaded');
    expect(click).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalled();
    click.mockRestore();
  });

  it('copies the PNG to the clipboard', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('ClipboardItem', class { constructor(public items: Record<string, Blob>) {} });
    setNavigator({ clipboard: { write } });
    const { result } = await renderReady();
    await expect(result.current.copy()).resolves.toBe('copied');
    expect(write.mock.calls[0][0][0].items['image/png']).toBe(result.current.blob);
  });

  it('refuses actions before the image exists', async () => {
    const { result } = renderHook(() => useShareImage('a.png', 'A'));
    await expect(result.current.share()).rejects.toThrow('not ready');
    expect(() => result.current.download()).toThrow('not ready');
  });
});

describe('collectStyleProps', () => {
  it('hands the renderer one list that only grows', async () => {
    const { collectStyleProps } = await import('../useShareImage')
    const card = document.createElement('div')
    card.innerHTML = '<p style="display: flex">text</p>'
    document.body.appendChild(card)
    const first = collectStyleProps(card)
    const before = [...first]
    expect(first).toContain('display')
    // The same array every time: html-to-image keeps the first one it is given.
    const second = collectStyleProps(document.createElement('div'))
    expect(second).toBe(first)
    expect(second).toEqual(expect.arrayContaining(before))
    card.remove()
  })
})

describe('exportScale', () => {
  const sized = (width: number, height: number, scale?: string) => {
    const node = document.createElement('div');
    const card = document.createElement('div');
    if (scale) card.dataset.shareScale = scale;
    node.appendChild(card);
    Object.defineProperty(node, 'offsetWidth', { value: width });
    Object.defineProperty(node, 'offsetHeight', { value: height });
    return node;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('draws at 2x unless the card asks for more', () => {
    expect(exportScale(sized(1100, 900))).toBe(2);
    expect(exportScale(sized(1424, 4750, '3'))).toBe(3);
  });

  it('keeps a very tall card inside the canvas', () => {
    expect(exportScale(sized(1424, 8192, '3'))).toBe(2);
  });

  it('shrinks a card that would not fit an iPhone canvas', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', maxTouchPoints: 5 });
    const scale = exportScale(sized(1424, 4750, '3'));
    expect(scale).toBeLessThan(2);
    expect(1424 * 4750 * scale * scale).toBeLessThanOrEqual(4096 * 4096 + 1);
    expect(exportScale(sized(1100, 900))).toBe(2);
  });
});
