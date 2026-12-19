import { Env, PayloadTooLargeError, PostMediaRef, ValidationError } from '../types';
import { sha256Hex } from './crypto';
import { normalizeMediaPath } from './markdown';

export const MAX_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB per asset

export const ALLOWED_MEDIA_MIMES: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/webm': 'webm',
  'audio/wav': 'wav',
  'audio/wave': 'wav',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

const EXT_TO_MIME: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  webm: 'audio/webm',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

export const MEDIA_EXT_TO_CONTENT_TYPE: Record<string, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  webm: 'video/webm',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

export interface UploadedMediaItem {
  sha256: string;
  r2Key: string;
  mime: string;
  ext: string;
  byteSize: number;
  bytes: Uint8Array;
  keys: string[];
  originalPath: string;
}

export interface ParsedMultipartPayload {
  markdown: string;
  fields: Record<string, string>;
  mediaFiles: { key: string; file: File }[];
}

function inferMime(file: File): string {
  const rawMime = (file.type || '').split(';')[0].trim().toLowerCase();
  if (rawMime && rawMime !== 'application/octet-stream') {
    return rawMime;
  }
  const name = file.name || '';
  const dot = name.lastIndexOf('.');
  if (dot !== -1) {
    const ext = name.slice(dot + 1).toLowerCase();
    if (EXT_TO_MIME[ext]) {
      return EXT_TO_MIME[ext];
    }
  }
  return rawMime || 'application/octet-stream';
}

export async function parseMultipartPublish(formData: FormData): Promise<ParsedMultipartPayload> {
  let markdown: string | null = null;
  const fields: Record<string, string> = {};
  const mediaFiles: { key: string; file: File }[] = [];

  for (const [key, value] of formData as unknown as Iterable<[string, string | File]>) {
    if (typeof value === 'string') {
      if (key === 'markdown' || key === 'content') {
        if (markdown === null) markdown = value;
      } else {
        fields[key] = value;
      }
      continue;
    }

    // value is a File
    const isMarkdownField =
      key === 'markdown' ||
      key === 'content' ||
      (key === 'file' && (value.name.toLowerCase().endsWith('.md') || value.type.includes('markdown')));

    if (isMarkdownField && markdown === null) {
      markdown = await value.text();
      continue;
    }

    if (key === 'css') {
      fields.css = await value.text();
      continue;
    }

    mediaFiles.push({ key, file: value });
  }

  if (markdown === null) {
    throw new ValidationError('Multipart request must include a "markdown" field');
  }

  return { markdown, fields, mediaFiles };
}

export async function processAndStoreMedia(
  env: Env,
  siteId: string,
  mediaFiles: { key: string; file: File }[]
): Promise<{
  mediaMap: Map<string, string>;
  refs: PostMediaRef[];
  records: {
    siteId: string;
    sha256: string;
    r2Key: string;
    mime: string;
    ext: string;
    byteSize: number;
  }[];
}> {
  const mediaMap = new Map<string, string>();
  const refs: PostMediaRef[] = [];
  const recordsMap = new Map<
    string,
    { siteId: string; sha256: string; r2Key: string; mime: string; ext: string; byteSize: number }
  >();

  for (const { key, file } of mediaFiles) {
    if (file.size > MAX_MEDIA_BYTES) {
      throw new PayloadTooLargeError(
        `Media file "${file.name || key}" exceeds ${MAX_MEDIA_BYTES / (1024 * 1024)} MB limit`
      );
    }

    const mime = inferMime(file);
    const ext = ALLOWED_MEDIA_MIMES[mime];
    if (!ext) {
      throw new ValidationError(`Unsupported media type "${mime}" for "${file.name || key}"`);
    }

    const buf = await file.arrayBuffer();
    if (buf.byteLength > MAX_MEDIA_BYTES) {
      throw new PayloadTooLargeError(
        `Media file "${file.name || key}" exceeds ${MAX_MEDIA_BYTES / (1024 * 1024)} MB limit`
      );
    }

    const sha256 = await sha256Hex(buf);
    const r2Key = `${siteId}/media/${sha256}.${ext}`;
    const publicUrl = `/media/${sha256}.${ext}`;

    // Deduplicate in R2: only put if not already in DB/R2
    if (!recordsMap.has(sha256)) {
      const existing = await env.DB.prepare(
        'SELECT sha256 FROM media WHERE site_id = ? AND sha256 = ?'
      )
        .bind(siteId, sha256)
        .first<{ sha256: string }>();

      if (!existing) {
        await env.MEDIA.put(r2Key, buf, {
          httpMetadata: { contentType: mime },
        });
      }

      recordsMap.set(sha256, {
        siteId,
        sha256,
        r2Key,
        mime,
        ext,
        byteSize: buf.byteLength,
      });
    }

    const normalizedKey = normalizeMediaPath(key);
    const normalizedName = file.name ? normalizeMediaPath(file.name) : '';
    const originalPath =
      normalizedKey && normalizedKey !== 'media' && normalizedKey !== 'files' && normalizedKey !== 'assets'
        ? normalizedKey
        : normalizedName || `${sha256}.${ext}`;

    if (normalizedKey) {
      mediaMap.set(normalizedKey, publicUrl);
    }
    if (normalizedName) {
      mediaMap.set(normalizedName, publicUrl);
      const base = normalizedName.split('/').pop();
      if (base && !mediaMap.has(base)) {
        mediaMap.set(base, publicUrl);
      }
    }

    refs.push({
      sha256,
      originalPath,
      publicUrl,
    });
  }

  return {
    mediaMap,
    refs,
    records: Array.from(recordsMap.values()),
  };
}

/**
 * Extract already-hosted /media/<sha256>.<ext> hashes referenced in Markdown/HTML
 * so text-only updates don't orphan still-referenced media blobs.
 */
export function extractReferencedMediaHashes(text: string): string[] {
  const matches = text.matchAll(/\/media\/([0-9a-f]{64})\.[a-z0-9]+/gi);
  const seen = new Set<string>();
  for (const m of matches) {
    seen.add(m[1].toLowerCase());
  }
  return Array.from(seen);
}
