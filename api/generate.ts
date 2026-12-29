import { generateImage } from 'ai';
import { buildPrompt } from './_styles.js';
import { checkKey, cleanText, error, imageResponse, preflight, readJson, runImageCall } from './_http.js';

// POST /api/generate  { prompt, style }  ->  image bytes (16:9)
// AI Gateway auth is automatic on Vercel (OIDC).

const MODEL = process.env.IMAGE_MODEL ?? 'bfl/flux-3.1-image';

export const OPTIONS = preflight;

export async function POST(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;

  const body = await readJson<{ prompt?: unknown; style?: unknown }>(request);
  if (!body) return error(400, 'Body must be JSON');

  const subject = cleanText(body.prompt, 300);
  if (!subject) return error(400, 'prompt is required (max 300 characters)');

  const prompt = buildPrompt(subject, typeof body.style === 'string' ? body.style : '');
  if (!prompt) return error(400, 'Unknown style');

  const style = String(body.style);
  const result = await runImageCall('Image generation', { style, prompt: subject }, () =>
    generateImage({ model: MODEL, prompt, aspectRatio: '16:9', maxRetries: 0 }),
  );
  return result instanceof Response ? result : imageResponse(result.image);
}
