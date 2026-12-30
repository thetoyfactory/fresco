import { getArtwork, listArtworks } from './_store.js';
import { CORS, checkKey, error, preflight } from './_http.js';

// GET /api/artworks          ->  [{ id, title, style, versions, cover, updatedAt }]  newest first
// GET /api/artworks?id=<id>  ->  { id, title, style, versions: [{ id, n, parent, kind, text, image, thumb, … }] }

export const OPTIONS = preflight;

export async function GET(request: Request) {
  const denied = checkKey(request);
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get('id');
  const data = id ? await getArtwork(id) : await listArtworks();
  if (!data) return error(404, 'No artwork with that id');
  return Response.json(data, { headers: { ...CORS, 'cache-control': 'no-store' } });
}
