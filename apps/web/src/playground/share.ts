/**
 * Share links (010 research R7; FR-014): the document itself, minified, compressed with the
 * browser's deflate-raw and base64url-encoded into the link's fragment, which never reaches a
 * server. Opening a link only decodes text: the editor then parses and validates it, and nothing
 * is ever executed (FR-019).
 */

/** The longest link the playground makes (fragment included). */
export const MAX_LINK = 8000;

export class ShareTooLong extends Error {
  constructor(length: number) {
    super(`This document makes a link of ${length.toLocaleString('en-GB')} characters, too long to share safely. Download the file instead.`);
  }
}

async function pump(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

function toBase64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('The link is damaged (it isn’t base64url).');
  const s = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Minified when the text is JSON, else as typed. */
function compact(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text;
  }
}

/** The `#d=…` fragment for a document; refuses one that would make a link over MAX_LINK (with `origin + path`). */
export async function shareFragment(text: string, base = 'https://example.org/playground'): Promise<string> {
  const input = new Response(new TextEncoder().encode(compact(text))).body!.pipeThrough(new CompressionStream('deflate-raw'));
  const fragment = `#d=${toBase64Url(await pump(input))}`;
  if (base.length + fragment.length > MAX_LINK) throw new ShareTooLong(base.length + fragment.length);
  return fragment;
}

export type Opened = { ok: true; text: string } | { ok: false; reason: string };

export async function openShareLink(fragment: string): Promise<Opened> {
  const m = /^#?d=(.*)$/.exec(fragment);
  if (!m) return { ok: false, reason: 'The link has no document in it.' };
  try {
    const bytes = fromBase64Url(m[1]!);
    const out = new Response(bytes as Uint8Array<ArrayBuffer>).body!.pipeThrough(new DecompressionStream('deflate-raw'));
    return { ok: true, text: new TextDecoder().decode(await pump(out)) };
  } catch (e) {
    return { ok: false, reason: e instanceof Error && /base64url/.test(e.message) ? e.message : 'The link is damaged and can’t be opened.' };
  }
}
