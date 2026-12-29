// Shared helpers for the API routes.

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-fresco-key',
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

export function imageResponse(image: { uint8Array: Uint8Array; mediaType?: string }) {
  return new Response(Buffer.from(image.uint8Array), {
    headers: { ...CORS, 'content-type': image.mediaType ?? 'image/png', 'cache-control': 'no-store' },
  });
}

export function cleanText(value: unknown, max: number): string | null {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= max ? text : null;
}
