import { generateImage } from 'ai';
import { buildEditPrompt } from './_styles.js';
import { checkKey, cleanText, error, imageResponse, preflight, readJson, runImageCall } from './_http.js';

// POST /api/edit  { image: base64 JPEG/PNG (no data: prefix), instruction, style }
//   ->  edited image bytes, same style and composition.

const MODEL = process.env.IMAGE_MODEL ?? 'bfl/flux-3.1-image';
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // Vercel request bodies are capped at 4.5 MB

export const OPTIONS = preflight;

export async function POST(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;

  const body = await readJson<{ image?: unknown; instruction?: unknown; style?: unknown }>(request);
  if (!body) return error(400, 'Body must be JSON');

  const instruction = cleanText(body.instruction, 200);
  if (!instruction) return error(400, 'instruction is required (max 200 characters)');

  const prompt = buildEditPrompt(instruction, typeof body.style === 'string' ? body.style : '');
  if (!prompt) return error(400, 'Unknown style');

  if (typeof body.image !== 'string' || !body.image) return error(400, 'image is required');
  const source = Buffer.from(body.image, 'base64');
  if (!source.length || source.length > MAX_IMAGE_BYTES) return error(400, 'image must be under 3 MB');

  const style = String(body.style);
  const result = await runImageCall('Image edit', { style, instruction }, () =>
    generateImage({
      model: MODEL,
      prompt: { text: prompt, images: [new Uint8Array(source)] },
      aspectRatio: '16:9',
      maxRetries: 0,
    }),
  );
  return result instanceof Response ? result : imageResponse(result.image);
}
