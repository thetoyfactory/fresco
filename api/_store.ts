// Artwork history, kept in Vercel Blob.
//
// An artwork is a story: version 1 is the first painting, and every edit adds a
// version that remembers which version it was made from. Editing an older
// version branches the story; the parent link keeps that visible.
//
// Every file is written once and never changed, which keeps Blob's CDN cache
// harmless (a cached copy of a write-once file is always right):
//
//   art/<artwork>/versions/<ms>-<version>.json   one version's record
//   art/<artwork>/<version>-<random>.jpg         its image (URL can't be guessed)
//   art/<artwork>/<version>-thumb-<random>.jpg   a 480px thumbnail
//
// Histories and the gallery are built by listing, which reads live data.

import { randomBytes } from 'node:crypto';
import { list, put } from '@vercel/blob';
import sharp from 'sharp';

export type Version = {
  id: string;
  n: number;                 // 1, 2, 3… in the order they were made
  parent: string | null;     // version this was made from (null for the first painting)
  kind: 'paint' | 'edit';
  text: string;              // the prompt, or the edit instruction
  title: string;             // the artwork's original prompt
  style: string;
  image: string;             // public URL
  thumb: string;             // public URL
  createdAt: string;
};

export type Artwork = {
  id: string;
  title: string;
  style: string;
  createdAt: string;
  updatedAt: string;
  versions: Version[];
};

export type ArtworkSummary = {
  id: string;
  title: string;
  style: string;
  versions: number;
  cover: string;             // thumbnail of the latest version
  updatedAt: string;
};

type Record = Omit<Version, 'n'>;
type Entry = { artworkId: string; ms: number; versionId: string; url: string };

const ID = /^[\w-]{6,32}$/;
const RECORD = /^art\/([\w-]+)\/versions\/(\d+)-([\w-]+)\.json$/;

export const newId = () => randomBytes(9).toString('base64url');
export const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

async function listRecords(prefix: string): Promise<Entry[]> {
  const entries: Entry[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    for (const b of page.blobs) {
      const m = RECORD.exec(b.pathname);
      if (m) entries.push({ artworkId: m[1], ms: Number(m[2]), versionId: m[3], url: b.url });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return entries.sort((a, b) => a.ms - b.ms);
}

async function readRecord(url: string): Promise<Record> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not read ${url}: ${res.status}`);
  return (await res.json()) as Record;
}

export async function getArtwork(id: string): Promise<Artwork | null> {
  if (!isId(id)) return null;
  const entries = await listRecords(`art/${id}/versions/`);
  if (!entries.length) return null;
  const records = await Promise.all(entries.map((e) => readRecord(e.url)));
  const versions = records.map((r, i) => ({ ...r, n: i + 1 }));
  return {
    id,
    title: versions[0].title,
    style: versions[0].style,
    createdAt: versions[0].createdAt,
    updatedAt: versions[versions.length - 1].createdAt,
    versions,
  };
}

export async function listArtworks(limit = 120): Promise<ArtworkSummary[]> {
  const byArtwork = new Map<string, Entry[]>();
  for (const e of await listRecords('art/')) {
    byArtwork.set(e.artworkId, [...(byArtwork.get(e.artworkId) ?? []), e]);
  }
  const newestFirst = [...byArtwork.values()]
    .sort((a, b) => b[b.length - 1].ms - a[a.length - 1].ms)
    .slice(0, limit);
  return Promise.all(newestFirst.map(async (entries) => {
    const latest = await readRecord(entries[entries.length - 1].url);
    return {
      id: entries[0].artworkId,
      title: latest.title,
      style: latest.style,
      versions: entries.length,
      cover: latest.thumb,
      updatedAt: latest.createdAt,
    };
  }));
}

// Save a new version. A first painting passes a fresh artworkId and parent
// null; an edit passes its artwork and the version it was made from.
export async function saveVersion(args: {
  artworkId: string;
  versionId: string;
  parent: string | null;
  kind: 'paint' | 'edit';
  text: string;
  style: string;
  image: Uint8Array;
  mediaType?: string;
}) {
  const { artworkId, versionId } = args;

  // An edit keeps the artwork's title, the prompt of its first painting.
  let title = args.text;
  if (args.kind === 'edit') {
    const first = (await listRecords(`art/${artworkId}/versions/`))[0];
    if (first) title = (await readRecord(first.url)).title;
  }

  const ext = args.mediaType === 'image/png' ? 'png' : 'jpg';
  const thumbBytes = await sharp(args.image).resize({ width: 480 }).jpeg({ quality: 78 }).toBuffer();
  const [image, thumb] = await Promise.all([
    put(`art/${artworkId}/${versionId}.${ext}`, Buffer.from(args.image), {
      access: 'public', contentType: args.mediaType ?? 'image/jpeg', addRandomSuffix: true,
    }),
    put(`art/${artworkId}/${versionId}-thumb.jpg`, thumbBytes, {
      access: 'public', contentType: 'image/jpeg', addRandomSuffix: true,
    }),
  ]);

  // The record goes last: once it exists, the version is complete.
  const createdAt = new Date();
  const record: Record = {
    id: versionId, parent: args.parent, kind: args.kind, text: args.text, title,
    style: args.style, image: image.url, thumb: thumb.url, createdAt: createdAt.toISOString(),
  };
  await put(`art/${artworkId}/versions/${createdAt.getTime()}-${versionId}.json`, JSON.stringify(record), {
    access: 'public', contentType: 'application/json', addRandomSuffix: false,
  });
  return record;
}
