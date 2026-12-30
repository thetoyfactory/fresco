import { generateImage } from 'ai';
import { buildEditPrompt } from './_styles.js';
import { checkKey, cleanText, error, imageResponse, preflight, readJson, runImageCall, saveInBackground } from './_http.js';
import { newId, saveVersion } from './_store.js';

// POST /api/edit  { image: base64 JPEG/PNG (no data: prefix) | imageUrl: a saved version's URL,
//                   instruction, style, artworkId?, parent? }  ->  edited image bytes, same style and composition.
// artworkId + parent (the version being edited) link the edit into that artwork's history.

const MODEL = process.env.IMAGE_MODEL ?? 'bfl/flux-3.1-image';
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // Vercel request bodies are capped at 4.5 MB

export const OPTIONS = preflight;

export async function POST(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;

  const body = await readJson<{ image?: unknown; imageUrl?: unknown; instruction?: unknown; style?: unknown; artworkId?: unknown; parent?: unknown }>(request);
  if (!body) return error(400, 'Body must be JSON');

  const instruction = cleanText(body.instruction, 200);
  if (!instruction) return error(400, 'instruction is required (max 200 characters)');

  const prompt = buildEditPrompt(instruction, typeof body.style === 'string' ? body.style : '');
  if (!prompt) return error(400, 'Unknown style');

  const source = await sourceImage(body.image, body.imageUrl);
  if (!source) return error(400, 'image or imageUrl (a saved version) is required');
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
  if (result instanceof Response) return result;

  // Link the edit to the version it was made from. Without an artwork id
  // (older clients) the edit starts its own artwork.
  const validId = (v: unknown) => (typeof v === 'string' && /^[\w-]{6,32}$/.test(v) ? v : null);
  const artworkId = validId(body.artworkId);
  const ids = { artworkId: artworkId ?? newId(), versionId: newId() };
  const headers = saveInBackground(() => saveVersion({
    ...ids, parent: artworkId ? validId(body.parent) : null, kind: 'edit', text: instruction, style,
    image: result.image.uint8Array, mediaType: result.image.mediaType,
  }), ids);
  return imageResponse(result.image, headers);
}

// The image to edit: sent inline (base64), or the URL of a saved version, which
// must be in our own Blob store so this can't be used to fetch other sites.
async function sourceImage(image: unknown, imageUrl: unknown): Promise<Buffer | null> {
  if (typeof image === 'string' && image) return Buffer.from(image, 'base64');
  if (typeof imageUrl !== 'string') return null;
  let url: URL;
  try { url = new URL(imageUrl); } catch { return null; }
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.public.blob.vercel-storage.com')) return null;
  const res = await fetch(url);
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
