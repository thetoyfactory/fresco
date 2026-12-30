import { CORS, checkKey, preflight, readJson } from './_http.js';

// POST /api/log  { message, source?, line?, stack?, screen?, version? }
// The TV app reports its own JavaScript errors here, so they show up in the
// Vercel logs next to the API requests (search for "tv error").

export const OPTIONS = preflight;

export async function POST(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;
  const body = await readJson<Record<string, unknown>>(request);
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  console.error('tv error', {
    message: text(body?.message, 500),
    source: text(body?.source, 200),
    line: typeof body?.line === 'number' ? body.line : undefined,
    stack: text(body?.stack, 2000),
    screen: text(body?.screen, 100),
    userAgent: text(request.headers.get('user-agent'), 200),
  });
  return new Response(null, { status: 204, headers: CORS });
}
