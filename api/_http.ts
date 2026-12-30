import { waitUntil } from '@vercel/functions';

// Shared helpers for the API routes.

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-fresco-key',
  'access-control-expose-headers': 'x-fresco-artwork, x-fresco-version',
  'access-control-max-age': '86400',
};

export function error(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: CORS });
}

export function preflight() {
  return new Response(null, { status: 204, headers: CORS });
}

// Returns an error Response if the request isn't allowed, otherwise null.
export function checkKey(request: Request): Response | null {
  const key = process.env.FRESCO_API_KEY;
  if (key && request.headers.get('x-fresco-key') !== key) return error(401, 'Unauthorized');
  return null;
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

// The image model's safety filter rejected the request ("Request Moderated").
// It answers the same way every time, so it's not worth retrying.
function isModerated(err: unknown): boolean {
  const e = err as { message?: string; lastError?: { message?: string } } | undefined;
  return /moderat/i.test(`${e?.message ?? ''} ${e?.lastError?.message ?? ''}`);
}

// Runs an image call (with the SDK's own retries off), retrying once for
// transient errors but never for moderation. Returns the result or an error
// Response, logging what was asked so failures can be traced.
export async function runImageCall<T>(
  what: string,
  context: Record<string, string>,
  call: () => Promise<T>,
): Promise<T | Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (err) {
      const moderated = isModerated(err);
      if (!moderated && attempt < 2) continue;
      console.error(`${what} failed`, { ...context, moderated, error: (err as Error)?.message });
      return moderated
        ? error(422, 'The image model’s safety filter blocked that one. Try different words.')
        : error(502, `${what} failed. Please try again.`);
    }
  }
}

export function imageResponse(image: { uint8Array: Uint8Array; mediaType?: string }, headers: Record<string, string> = {}) {
  return new Response(Buffer.from(image.uint8Array), {
    headers: { ...CORS, 'content-type': image.mediaType ?? 'image/png', 'cache-control': 'no-store', ...headers },
  });
}

// Saves a new version in the background (after the image is sent), so saving
// never slows the TV down. Returns the headers that tell the TV its ids.
export function saveInBackground(save: () => Promise<unknown>, ids: { artworkId: string; versionId: string }) {
  waitUntil(save().catch((err) => console.error('saving artwork failed', { ...ids, error: (err as Error)?.message })));
  return { 'x-fresco-artwork': ids.artworkId, 'x-fresco-version': ids.versionId };
}

export function cleanText(value: unknown, max: number): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= max ? text : null;
}
