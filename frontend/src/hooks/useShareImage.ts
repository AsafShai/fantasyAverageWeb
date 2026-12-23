import { useCallback, useRef, useState } from 'react';

export type ShareImageStatus = 'idle' | 'rendering' | 'ready' | 'error';
export type ShareImageResult = 'shared' | 'cancelled' | 'copied' | 'downloaded';

// 2x keeps text crisp once WhatsApp scales the image to the phone's width.
const PIXEL_RATIO = 2;
// A canvas larger than this comes back blank: iOS allows 4096 x 4096 in
// total, other browsers far more but no side past 16384.
const IOS_CANVAS_AREA = 4096 * 4096;
const CANVAS_AREA = 16384 * 8192;
const CANVAS_SIDE = 16384;

function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

/** The scale the image is drawn at. A card that people zoom into asks for
 * more with `data-share-scale`; a tall card gets less where the full size
 * would not fit the browser's canvas. */
export function exportScale(node: HTMLElement): number {
  const marked = node.matches('[data-share-scale]') ? node : node.querySelector<HTMLElement>('[data-share-scale]');
  const asked = Number(marked?.dataset.shareScale);
  const wanted = asked > 0 ? asked : PIXEL_RATIO;
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  if (!width || !height) return wanted;
  const area = isIOS() ? IOS_CANVAS_AREA : CANVAS_AREA;
  return Math.min(wanted, Math.sqrt(area / (width * height)), CANVAS_SIDE / Math.max(width, height));
}

/** Renders a DOM node to a PNG blob. The card uses the system font stack, so
 * web-font embedding is skipped: it's slow and can trip over cross-origin
 * stylesheets. No cache-busting: it would append a random query to every
 * image (the Boom or Bust card carries ~20 headshots) and re-download them on
 * each render, bypassing the browser and CDN caches.
 *
 * includeQueryParams: html-to-image caches embedded images by URL and by
 * default cuts the query off the key. Every headshot is ESPN's resizer
 * (`/combiner/i?img=…/<id>.png`), so without the query they all share one key
 * and the first photo fetched was painted on every row. */
// Loaded on first use so the renderer stays out of the page bundles; one
// shared promise so overlapping renders don't each start an import.
let htmlToImage: Promise<typeof import('html-to-image')> | null = null;

/** WebKit (Safari, and every browser on iOS) can paint the SVG snapshot
 * before the photos embedded in it have decoded, leaving them blank on the
 * first render; the second render paints them. A photo is an <img>, or an
 * SVG <image> in a chart drawn straight into an <svg> (the Player map). */
const PHOTOS = 'img, image';
function isWebKit(): boolean {
  const ua = navigator.userAgent;
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua);
}

const ONE_LINE = 'data-share-one-line';
const ONE_LINE_STYLE_ID = 'share-one-line-style';

/** How many lines a run of text boxes makes. Boxes are compared by their
 * vertical middles, not their edges: with a tight line-height a glyph's box is
 * taller than its line, so two lines overlap edge to edge ("AMIHAI'S AWESOME /
 * TEAM 🏆" at line-height 1.05), while a big emoji beside small text on one
 * line shares its middle. A box whose middle is more than half a box below the
 * line's opens the next line. */
export function countLines(boxes: { top: number; bottom: number }[]): number {
  let lines = 0;
  let middle = -Infinity;
  let height = 0;
  for (const box of [...boxes].sort((a, b) => (a.top + a.bottom) - (b.top + b.bottom))) {
    const boxMiddle = (box.top + box.bottom) / 2;
    const boxHeight = box.bottom - box.top;
    if (lines === 0 || boxMiddle - middle > Math.min(boxHeight, height) / 2) {
      lines += 1;
      middle = boxMiddle;
      height = boxHeight;
    }
  }
  return lines;
}

/** How many lines of text an element's content sits on. 0 when it is not
 * laid out (hidden, or no layout engine as in tests). */
function measureLines(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  if (typeof range.getClientRects !== 'function') return 0;
  return countLines([...range.getClientRects()].filter(r => r.width > 0 && r.height > 0));
}

/** Keeps every one-line text on one line in the exported image.
 *
 * html-to-image copies each element's computed style, so the image freezes
 * every box at the width and height it had on screen. The image is then
 * rasterized on its own, where a glyph can come out a little wider than the
 * page measured it: an emoji above all ("Amihai's Awesome Team 🏆"), or a
 * system font resolved differently. A box that was sized to its text has no
 * room to spare, so the last word wrapped to a second line the frozen height
 * had no place for and it landed on whatever was below.
 *
 * Marking the text that sits on one line `nowrap` makes that wrap impossible:
 * the worst case is a pixel or two past the box's edge. Text the page had
 * already cut with an ellipsis is left alone; text that fit never grows one.
 * Runs on every export, for every share card, and re-reads the card each time. */
export function pinSingleLines(root: HTMLElement, linesOf: (el: Element) => number = measureLines): void {
  if (!document.getElementById(ONE_LINE_STYLE_ID)) {
    const style = document.createElement('style');
    style.id = ONE_LINE_STYLE_ID;
    style.textContent = `[${ONE_LINE}]{white-space:nowrap!important;text-overflow:clip!important}`;
    document.head.appendChild(style);
  }
  root.querySelectorAll(`[${ONE_LINE}]`).forEach(el => el.removeAttribute(ONE_LINE));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  const pinned: Element[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!el || seen.has(el) || !node.textContent?.trim()) continue;
    seen.add(el);
    // SVG text never wraps, and a <style> or <script> holds no text to lay out.
    if (!(el instanceof HTMLElement) || el.tagName === 'STYLE' || el.tagName === 'SCRIPT') continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) continue;   // cut on screen: keep its ellipsis
    if (linesOf(el) === 1) pinned.push(el);
  }
  // Marked after measuring, so one element's mark never changes another's line count.
  pinned.forEach(el => el.setAttribute(ONE_LINE, ''));
}

// The style properties the export copies onto every element. html-to-image
// keeps the first list it is handed for the whole session, so this one array
// is handed over each time and only ever grows: a longer list is always safe.
const STYLE_PROPS: string[] = [];
const listed = new Set<string>();
let candidates: string[] | null = null;
let bare: { doc: Document; view: Window; svg: Element } | null = null;
const tagDefaults = new Map<string, { own: CSSStyleDeclaration; values: Map<string, string> }>();
let followsColor: Set<string> | null = null;
let hidden: string[] | null = null;
const SVG_NS = 'http://www.w3.org/2000/svg';
const PROBE_COLOR = 'rgb(1, 2, 3)';

/** An empty standards-mode document with no stylesheet: what an element looks
 * like there is what its copy looks like in the image with no style copied. */
function bareDocument() {
  if (bare?.doc.defaultView) return bare;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  if (!doc || !view) throw new Error('no frame document');
  doc.open();
  doc.write('<!doctype html><html><body></body></html>');
  doc.close();
  const svg = doc.createElementNS(SVG_NS, 'svg');
  doc.body.appendChild(svg);
  bare = { doc, view, svg };
  tagDefaults.clear();
  return bare;
}

function defaultsOf(namespace: string | null, tag: string) {
  const key = `${namespace} ${tag}`;
  let entry = tagDefaults.get(key);
  if (!entry) {
    const { doc, view, svg } = bareDocument();
    const el = doc.createElementNS(namespace, tag);
    (namespace === SVG_NS && tag !== 'svg' ? svg : doc.body).appendChild(el);
    entry = { own: view.getComputedStyle(el), values: new Map() };
    tagDefaults.set(key, entry);
  }
  return entry;
}

function defaultValue(entry: { own: CSSStyleDeclaration; values: Map<string, string> }, prop: string): string {
  let value = entry.values.get(prop);
  if (value === undefined) {
    value = entry.own.getPropertyValue(prop);
    entry.values.set(prop, value);
  }
  return value;
}

/** Properties that default to the element's own text colour (border, outline,
 * text decoration…). A border set to black on white text reads the same as an
 * unset one in a bare document, where the text is black too; left out of the
 * copy it would turn white. These are compared against the element's colour. */
function colorFollowers(props: string[]): Set<string> {
  if (followsColor) return followsColor;
  const { doc, view } = bareDocument();
  const el = doc.createElement('div');
  doc.body.appendChild(el);
  const style = view.getComputedStyle(el);
  const before = props.map(prop => style.getPropertyValue(prop));
  el.style.color = PROBE_COLOR;
  followsColor = new Set(props.filter((prop, index) => prop !== 'color' && style.getPropertyValue(prop) !== before[index]));
  el.remove();
  return followsColor;
}

/** Properties whose default hides behind another property: a border's width
 * computes to 0 while its style is `none`, whatever the width really is. An
 * element with `border-style: solid; border-width: 0` (every element under
 * Tailwind's reset) then reads the same width as a bare one, and with the
 * style copied but the width left out it would be drawn 3px wide. Any property
 * that moves when the line styles are switched on is always copied. */
function styleFollowers(props: string[]): string[] {
  const { doc, view } = bareDocument();
  const el = doc.createElement('div');
  doc.body.appendChild(el);
  const style = view.getComputedStyle(el);
  const before = props.map(prop => style.getPropertyValue(prop));
  el.style.cssText = 'border-style:solid;outline-style:solid;column-rule-style:solid';
  const moved = props.filter((prop, index) => style.getPropertyValue(prop) !== before[index]);
  el.remove();
  return moved;
}

/** Grows STYLE_PROPS to cover this card: every property that, on any element
 * of it, differs from what that element would have with no style at all.
 *
 * html-to-image writes every computed property on every element, about 500
 * each. On the Daily Recap that is a 14 MB image source and most of the wait.
 * A property that sits at its default on every element draws the same when
 * it is left out, so only the others are copied. If the defaults cannot be
 * read, everything is copied as before. */
export function collectStyleProps(root: HTMLElement): string[] {
  candidates ??= Array.from(getComputedStyle(document.documentElement));
  try {
    const follows = colorFollowers(candidates);
    if (!hidden) {
      hidden = styleFollowers(candidates);
      for (const prop of hidden) if (!listed.has(prop)) { listed.add(prop); STYLE_PROPS.push(prop); }
    }
    let open = candidates.filter(prop => !listed.has(prop));
    const check = (style: CSSStyleDeclaration, entry: ReturnType<typeof defaultsOf>) => {
      const color = style.getPropertyValue('color');
      const bareColor = defaultValue(entry, 'color');
      let found = false;
      for (const prop of open) {
        const value = style.getPropertyValue(prop);
        const same = follows.has(prop) && defaultValue(entry, prop) === bareColor
          ? value === color
          : value === defaultValue(entry, prop);
        if (!same) { listed.add(prop); STYLE_PROPS.push(prop); found = true; }
      }
      if (found) open = open.filter(prop => !listed.has(prop));
    };
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (open.length === 0) break;
      check(getComputedStyle(el), defaultsOf(el.namespaceURI, el.localName));
      for (const pseudo of ['::before', '::after']) {
        const style = getComputedStyle(el, pseudo);
        const content = style.getPropertyValue('content');
        if (content && content !== 'none') check(style, defaultsOf('http://www.w3.org/1999/xhtml', 'span'));
      }
    }
  } catch {
    for (const prop of candidates) if (!listed.has(prop)) { listed.add(prop); STYLE_PROPS.push(prop); }
  }
  return STYLE_PROPS;
}

export async function renderNodeToPng(node: HTMLElement): Promise<Blob> {
  pinSingleLines(node);
  htmlToImage ??= import('html-to-image');
  const { toBlob } = await htmlToImage;
  const options = {
    pixelRatio: exportScale(node), cacheBust: false, skipFonts: true, includeQueryParams: true,
    includeStyleProperties: collectStyleProps(node),
  };
  if (isWebKit() && node.querySelector(PHOTOS)) await toBlob(node, options);
  const blob = await toBlob(node, options);
  if (!blob) throw new Error('Could not create the image');
  return blob;
}

/** True when the browser can hand this file to the native share sheet
 * (mobile Safari/Chrome; most desktop browsers can't share files). */
export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick: some browsers start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** "Roto Rankings" + "2026-10-19" → "roto-rankings-2026-10-19.png" */
export function shareFileName(title: string, isoDate: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'fantasy-league'}-${isoDate}.png`;
}

const isAbort = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

/**
 * Turns a rendered card into a PNG and shares, copies or downloads it.
 *
 * The PNG is rendered ahead of time (`render`) rather than on the action
 * click: the share sheet and clipboard both need a recent user gesture, and
 * mobile Safari drops it if we spend a few hundred ms rendering first.
 */
export function useShareImage(fileName: string, title: string, text?: string) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [status, setStatus] = useState<ShareImageStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  // Only the newest render may land: toggling an option mid-render must not
  // let the stale image overwrite the fresh one.
  const renderId = useRef(0);

  const render = useCallback(async () => {
    const node = cardRef.current;
    if (!node) return;
    const id = ++renderId.current;
    setStatus('rendering');
    setError(null);
    try {
      const png = await renderNodeToPng(node);
      if (id !== renderId.current) return;
      setBlob(png);
      setStatus('ready');
    } catch (err) {
      if (id !== renderId.current) return;
      setBlob(null);
      setStatus('error');
      setError(err instanceof Error ? err.message : 'Could not create the image');
    }
  }, []);

  const file = blob ? new File([blob], fileName, { type: 'image/png' }) : null;

  const share = useCallback(async (): Promise<ShareImageResult> => {
    if (!blob) throw new Error('The image is not ready yet');
    const shareFile = new File([blob], fileName, { type: 'image/png' });
    if (!canShareFile(shareFile)) {
      downloadBlob(blob, fileName);
      return 'downloaded';
    }
    try {
      // WhatsApp on Android keeps `text` as the image caption; iOS drops it,
      // so the caption is also put on the clipboard: one paste in the chat.
      if (text) {
        try { await navigator.clipboard?.writeText(text); } catch { /* clipboard blocked: "Copy message" remains */ }
      }
      await navigator.share({ files: [shareFile], title, ...(text ? { text } : {}) });
      return 'shared';
    } catch (err) {
      if (isAbort(err)) return 'cancelled';
      throw err;
    }
  }, [blob, fileName, title, text]);

  const copy = useCallback(async (): Promise<ShareImageResult> => {
    if (!blob) throw new Error('The image is not ready yet');
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return 'copied';
  }, [blob]);

  const download = useCallback((): ShareImageResult => {
    if (!blob) throw new Error('The image is not ready yet');
    downloadBlob(blob, fileName);
    return 'downloaded';
  }, [blob, fileName]);

  return { cardRef, blob, file, status, error, render, share, copy, download };
}
