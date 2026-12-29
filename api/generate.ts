import { generateImage } from 'ai';
import { buildPrompt } from './_styles.js';

// POST /api/generate  { prompt: string, style: string }  ->  image bytes (16:9)
// Auth: header `x-fresco-key` must equal FRESCO_API_KEY when that env var is set.
// AI Gateway auth is automatic on Vercel (OIDC). Locally, run `vercel env pull` first.

const MODEL = process.env.IMAGE_MODEL ?? 'bfl/flux-3.1-image';
const MAX_PROMPT = 300;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-fresco-key',
};

function error(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: CORS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  const key = process.env.FRESCO_API_KEY;
  if (key && request.headers.get('x-fresco-key') !== key) {
    return error(401, 'Unauthorized');
  }

  let body: { prompt?: unknown; style?: unknown };
  try {
    body = await request.json();
  } catch {
    return error(400, 'Body must be JSON');
  }

  const subject = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!subject) return error(400, 'prompt is required');
  if (subject.length > MAX_PROMPT) return error(400, `prompt must be ${MAX_PROMPT} characters or fewer`);

  const prompt = buildPrompt(subject, typeof body.style === 'string' ? body.style : '');
  if (!prompt) return error(400, 'Unknown style');

  try {
    const { image } = await generateImage({ model: MODEL, prompt, aspectRatio: '16:9' });
    return new Response(Buffer.from(image.uint8Array), {
      headers: { ...CORS, 'content-type': image.mediaType ?? 'image/png', 'cache-control': 'no-store' },
    });
  } catch (err) {
    console.error('generateImage failed', err);
    return error(502, 'Image generation failed');
  }
}
