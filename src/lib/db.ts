import {
  ApiTokenRecord,
  ConflictError,
  Env,
  MediaRecord,
  NavItem,
  NotFoundError,
  Post,
  PostKind,
  PostMediaRef,
  PostVisibility,
  PostWithViews,
  Site,
  ValidationError,
} from '../types';
import { randomShortId, randomToken, sha256Hex } from './crypto';

interface SiteRow {
  id: string;
  handle: string;
  title: string;
  description: string;
  author: string;
  nav_json: string;
  custom_css: string;
  created_at: number;
  updated_at: number;
}

interface PostRow {
  id: string;
  site_id: string;
  slug: string;
  unlisted_token: string;
  kind: PostKind;
  visibility: PostVisibility;
  title: string | null;
  summary: string;
  markdown: string;
  rendered_html: string;
  plain_text: string;
  tags_json: string;
  custom_css: string;
  published_at: number;
  created_at: number;
  updated_at: number;
}

interface ApiTokenRow {
  id: string;
  site_id: string;
  name: string;
  token_prefix: string;
  token_hash: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

function safeJsonArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function mapSite(row: SiteRow): Site {
  return {
    id: row.id,
    handle: row.handle,
    title: row.title,
    description: row.description,
    author: row.author,
    nav: safeJsonArray<NavItem>(row.nav_json),
    customCss: row.custom_css,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPost(row: PostRow): Post {
  return {
    id: row.id,
    siteId: row.site_id,
    slug: row.slug,
    unlistedToken: row.unlisted_token,
    kind: row.kind,
    visibility: row.visibility,
    title: row.title,
    summary: row.summary,
    markdown: row.markdown,
    renderedHtml: row.rendered_html,
    plainText: row.plain_text,
    tags: safeJsonArray<string>(row.tags_json),
    customCss: row.custom_css ?? '',
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapToken(row: ApiTokenRow): ApiTokenRecord {
  return {
    id: row.id,
    siteId: row.site_id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  };
}

export async function ensureSite(db: D1Database, siteId: string): Promise<Site> {
  const existing = await db
    .prepare('SELECT * FROM sites WHERE id = ?')
    .bind(siteId)
    .first<SiteRow>();
  if (existing) return mapSite(existing);

  const now = Date.now();
  await db
    .prepare(
      `INSERT OR IGNORE INTO sites (id, handle, title, description, author, nav_json, custom_css, created_at, updated_at)
       VALUES (?, ?, 'My Blog', 'Notes and writing.', '', '[]', '', ?, ?)`
    )
    .bind(siteId, siteId, now, now)
    .run();

  const row = await db.prepare('SELECT * FROM sites WHERE id = ?').bind(siteId).first<SiteRow>();
  if (!row) {
    throw new Error('Failed to initialize site row');
  }
  return mapSite(row);
}

export async function updateSite(
  db: D1Database,
  siteId: string,
  patch: {
    title?: string;
    description?: string;
    author?: string;
    nav?: NavItem[];
    customCss?: string;
  }
): Promise<Site> {
  const current = await ensureSite(db, siteId);
  const title = patch.title !== undefined ? patch.title.trim() || 'My Blog' : current.title;
  const description = patch.description !== undefined ? patch.description.trim() : current.description;
  const author = patch.author !== undefined ? patch.author.trim() : current.author;
  const nav = patch.nav !== undefined ? patch.nav : current.nav;
  const customCss = patch.customCss !== undefined ? patch.customCss : current.customCss;
  const updatedAt = Date.now();

  await db
    .prepare(
      `UPDATE sites
       SET title = ?, description = ?, author = ?, nav_json = ?, custom_css = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(title, description, author, JSON.stringify(nav), customCss, updatedAt, siteId)
    .run();

  return {
    ...current,
    title,
    description,
    author,
    nav,
    customCss,
    updatedAt,
  };
}

async function resolveAvailableSlug(
  db: D1Database,
  siteId: string,
  desiredSlug: string,
  isExplicit: boolean,
  excludePostId?: string
): Promise<string> {
  const check = async (candidate: string): Promise<boolean> => {
    const row = await db
      .prepare('SELECT id FROM posts WHERE site_id = ? AND slug = ?')
      .bind(siteId, candidate)
      .first<{ id: string }>();
    return !row || row.id === excludePostId;
  };

  if (await check(desiredSlug)) {
    return desiredSlug;
  }

  if (isExplicit) {
    throw new ConflictError(`A post with slug "${desiredSlug}" already exists`);
  }

  for (let i = 2; i < 100; i++) {
    const candidate = `${desiredSlug}-${i}`;
    if (await check(candidate)) {
      return candidate;
    }
  }

  return `${desiredSlug}-${randomShortId(4)}`;
}

function buildSyncPostFtsStatements(
  db: D1Database,
  post: {
    id: string;
    siteId: string;
    visibility: PostVisibility;
    title: string | null;
    summary: string;
    tags: string[];
    plainText: string;
  }
): D1PreparedStatement[] {
  const stmts: D1PreparedStatement[] = [
    db.prepare('DELETE FROM posts_fts WHERE post_id = ? AND site_id = ?').bind(post.id, post.siteId),
  ];

  if (post.visibility === 'published') {
    stmts.push(
      db
        .prepare(
          `INSERT INTO posts_fts (post_id, site_id, title, summary, tags, plain_text)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind(
          post.id,
          post.siteId,
          post.title ?? '',
          post.summary,
          post.tags.join(' '),
          post.plainText
        )
    );
  }

  return stmts;
}

export async function cleanupOrphanMedia(env: Env, siteId: string): Promise<void> {
  const orphans = await env.DB.prepare(
    `SELECT m.sha256, m.r2_key
     FROM media m
     WHERE m.site_id = ?
       AND NOT EXISTS (
         SELECT 1 FROM post_media pm
         WHERE pm.site_id = m.site_id AND pm.sha256 = m.sha256
       )`
  )
    .bind(siteId)
    .all<{ sha256: string; r2_key: string }>();

  if (orphans.results.length === 0) return;

  await env.DB.batch(
    orphans.results.map((row) =>
      env.DB.prepare('DELETE FROM media WHERE site_id = ? AND sha256 = ?').bind(siteId, row.sha256)
    )
  );

  for (const row of orphans.results) {
    await env.MEDIA.delete(row.r2_key);
  }
}

export async function savePostMedia(
  env: Env,
  siteId: string,
  postId: string,
  mediaRecords: {
    siteId: string;
    sha256: string;
    r2Key: string;
    mime: string;
    ext: string;
    byteSize: number;
  }[],
  refs: PostMediaRef[],
  retainedHashes: string[] = []
): Promise<void> {
  const now = Date.now();
  // Build retained refs if updating text while keeping existing /media/<hash>.<ext> references
  const existingRows = await env.DB.prepare(
    'SELECT sha256, original_path FROM post_media WHERE post_id = ? AND site_id = ?'
  )
    .bind(postId, siteId)
    .all<{ sha256: string; original_path: string }>();

  const retainedSet = new Set(retainedHashes);
  const newShaSet = new Set(refs.map((r) => r.sha256));

  const stmts: D1PreparedStatement[] = [];
  for (const rec of mediaRecords) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO media (site_id, sha256, r2_key, mime, ext, byte_size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(rec.siteId, rec.sha256, rec.r2Key, rec.mime, rec.ext, rec.byteSize, now)
    );
  }

  stmts.push(
    env.DB.prepare('DELETE FROM post_media WHERE post_id = ? AND site_id = ?').bind(postId, siteId)
  );

  for (const ref of refs) {
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO post_media (post_id, site_id, sha256, original_path)
         VALUES (?, ?, ?, ?)`
      ).bind(postId, siteId, ref.sha256, ref.originalPath)
    );
  }

  for (const old of existingRows.results) {
    if (retainedSet.has(old.sha256) && !newShaSet.has(old.sha256)) {
      stmts.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO post_media (post_id, site_id, sha256, original_path)
           VALUES (?, ?, ?, ?)`
        ).bind(postId, siteId, old.sha256, old.original_path)
      );
    }
  }

  await env.DB.batch(stmts);
  await cleanupOrphanMedia(env, siteId);
}

export interface CreatePostInput {
  siteId: string;
  slug: string;
  slugIsExplicit: boolean;
  kind: PostKind;
  visibility: PostVisibility;
  title: string | null;
  summary: string;
  markdown: string;
  renderedHtml: string;
  plainText: string;
  tags: string[];
  customCss: string;
  publishedAt: number;
}

export async function createPost(db: D1Database, input: CreatePostInput): Promise<Post> {
  await ensureSite(db, input.siteId);
  const slug = await resolveAvailableSlug(db, input.siteId, input.slug, input.slugIsExplicit);
  const id = `post_${randomShortId(10)}`;
  const unlistedToken = randomToken(18);
  const now = Date.now();

  const post: Post = {
    id,
    siteId: input.siteId,
    slug,
    unlistedToken,
    kind: input.kind,
    visibility: input.visibility,
    title: input.title,
    summary: input.summary,
    markdown: input.markdown,
    renderedHtml: input.renderedHtml,
    plainText: input.plainText,
    tags: input.tags,
    customCss: input.customCss,
    publishedAt: input.publishedAt,
    createdAt: now,
    updatedAt: now,
  };

  await db.batch([
    db
      .prepare(
        `INSERT INTO posts (
          id, site_id, slug, unlisted_token, kind, visibility,
          title, summary, markdown, rendered_html, plain_text, tags_json, custom_css,
          published_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        input.siteId,
        slug,
        unlistedToken,
        input.kind,
        input.visibility,
        input.title,
        input.summary,
        input.markdown,
        input.renderedHtml,
        input.plainText,
        JSON.stringify(input.tags),
        input.customCss,
        input.publishedAt,
        now,
        now
      ),
    ...buildSyncPostFtsStatements(db, post),
  ]);

  return post;
}

export async function updatePostFull(
  db: D1Database,
  existing: Post,
  input: CreatePostInput
): Promise<Post> {
  const slug = await resolveAvailableSlug(
    db,
    existing.siteId,
    input.slug,
    input.slugIsExplicit,
    existing.id
  );
  const now = Date.now();

  const updated: Post = {
    ...existing,
    slug,
    kind: input.kind,
    visibility: input.visibility,
    title: input.title,
    summary: input.summary,
    markdown: input.markdown,
    renderedHtml: input.renderedHtml,
    plainText: input.plainText,
    tags: input.tags,
    customCss: input.customCss,
    publishedAt: input.publishedAt,
    updatedAt: now,
  };

  await db.batch([
    db
      .prepare(
        `UPDATE posts
         SET slug = ?, kind = ?, visibility = ?, title = ?, summary = ?,
             markdown = ?, rendered_html = ?, plain_text = ?, tags_json = ?, custom_css = ?,
             published_at = ?, updated_at = ?
         WHERE id = ? AND site_id = ?`
      )
      .bind(
        slug,
        input.kind,
        input.visibility,
        input.title,
        input.summary,
        input.markdown,
        input.renderedHtml,
        input.plainText,
        JSON.stringify(input.tags),
        input.customCss,
        input.publishedAt,
        now,
        existing.id,
        existing.siteId
      ),
    ...buildSyncPostFtsStatements(db, updated),
  ]);

  return updated;
}

export async function patchPost(
  db: D1Database,
  existing: Post,
  patch: {
    slug?: string;
    visibility?: PostVisibility;
    title?: string | null;
    summary?: string;
    tags?: string[];
    customCss?: string;
    kind?: PostKind;
    publishedAt?: number;
  }
): Promise<Post> {
  let slug = existing.slug;
  if (patch.slug !== undefined && patch.slug !== existing.slug) {
    slug = await resolveAvailableSlug(db, existing.siteId, patch.slug, true, existing.id);
  }

  const visibility = patch.visibility ?? existing.visibility;
  const title = patch.title !== undefined ? patch.title : existing.title;
  const summary = patch.summary !== undefined ? patch.summary : existing.summary;
  const tags = patch.tags !== undefined ? patch.tags : existing.tags;
  const customCss = patch.customCss !== undefined ? patch.customCss : existing.customCss;
  const kind = patch.kind ?? existing.kind;
  const publishedAt = patch.publishedAt ?? existing.publishedAt;
  const updatedAt = Date.now();

  const updated: Post = {
    ...existing,
    slug,
    visibility,
    title,
    summary,
    tags,
    customCss,
    kind,
    publishedAt,
    updatedAt,
  };

  await db.batch([
    db
      .prepare(
        `UPDATE posts
         SET slug = ?, visibility = ?, title = ?, summary = ?, tags_json = ?, custom_css = ?, kind = ?, published_at = ?, updated_at = ?
         WHERE id = ? AND site_id = ?`
      )
      .bind(
        slug,
        visibility,
        title,
        summary,
        JSON.stringify(tags),
        customCss,
        kind,
        publishedAt,
        updatedAt,
        existing.id,
        existing.siteId
      ),
    ...buildSyncPostFtsStatements(db, updated),
  ]);

  return updated;
}

export async function deletePost(env: Env, siteId: string, postId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM posts_fts WHERE post_id = ? AND site_id = ?').bind(postId, siteId),
    env.DB.prepare('DELETE FROM post_media WHERE post_id = ? AND site_id = ?').bind(postId, siteId),
    env.DB.prepare('DELETE FROM page_views WHERE post_id = ? AND site_id = ?').bind(postId, siteId),
    env.DB.prepare('DELETE FROM posts WHERE id = ? AND site_id = ?').bind(postId, siteId),
  ]);
  await cleanupOrphanMedia(env, siteId);
}

export async function getPostByIdOrSlug(
  db: D1Database,
  siteId: string,
  idOrSlug: string
): Promise<Post | null> {
  const row = await db
    .prepare('SELECT * FROM posts WHERE site_id = ? AND (id = ? OR slug = ?) LIMIT 1')
    .bind(siteId, idOrSlug, idOrSlug)
    .first<PostRow>();
  return row ? mapPost(row) : null;
}

export async function getPublishedPostBySlug(
  db: D1Database,
  siteId: string,
  slug: string
): Promise<Post | null> {
  const row = await db
    .prepare("SELECT * FROM posts WHERE site_id = ? AND slug = ? AND visibility = 'published' LIMIT 1")
    .bind(siteId, slug)
    .first<PostRow>();
  return row ? mapPost(row) : null;
}

export async function getUnlistedPostByToken(
  db: D1Database,
  siteId: string,
  token: string
): Promise<Post | null> {
  const row = await db
    .prepare('SELECT * FROM posts WHERE site_id = ? AND unlisted_token = ? LIMIT 1')
    .bind(siteId, token)
    .first<PostRow>();
  return row ? mapPost(row) : null;
}

export async function getPostViewTotals(
  db: D1Database,
  siteId: string
): Promise<Map<string, number>> {
  const res = await db
    .prepare('SELECT post_id, SUM(count) AS total FROM page_views WHERE site_id = ? GROUP BY post_id')
    .bind(siteId)
    .all<{ post_id: string; total: number }>();
  const map = new Map<string, number>();
  for (const r of res.results) {
    map.set(r.post_id, Number(r.total) || 0);
  }
  return map;
}

export async function getPostViewTotal(
  db: D1Database,
  siteId: string,
  postId: string
): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(count), 0) AS total FROM page_views WHERE site_id = ? AND post_id = ?')
    .bind(siteId, postId)
    .first<{ total: number }>();
  return Number(row?.total) || 0;
}

export async function recordPageView(db: D1Database, siteId: string, postId: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  await db
    .prepare(
      `INSERT INTO page_views (site_id, post_id, day, count)
       VALUES (?, ?, ?, 1)
       ON CONFLICT(site_id, post_id, day) DO UPDATE SET count = count + 1`
    )
    .bind(siteId, postId, day)
    .run();
}

export async function listPostsWithViews(
  db: D1Database,
  siteId: string,
  filter: { visibility?: PostVisibility; kind?: PostKind } = {}
): Promise<PostWithViews[]> {
  const clauses = ['site_id = ?'];
  const params: unknown[] = [siteId];

  if (filter.visibility) {
    clauses.push('visibility = ?');
    params.push(filter.visibility);
  }
  if (filter.kind) {
    clauses.push('kind = ?');
    params.push(filter.kind);
  }

  const sql = `SELECT * FROM posts WHERE ${clauses.join(' AND ')} ORDER BY published_at DESC, created_at DESC`;
  const [rows, views] = await Promise.all([
    db.prepare(sql).bind(...params).all<PostRow>(),
    getPostViewTotals(db, siteId),
  ]);

  return rows.results.map((r) => ({
    ...mapPost(r),
    views: views.get(r.id) ?? 0,
  }));
}

export async function listPublishedFeed(
  db: D1Database,
  siteId: string,
  options: { kind?: 'article' | 'note'; limit?: number; offset?: number } = {}
): Promise<{ posts: Post[]; total: number }> {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;

  const kindClause = options.kind ? 'kind = ?' : "kind IN ('article', 'note')";
  const countParams: unknown[] = options.kind ? [siteId, options.kind] : [siteId];
  const queryParams: unknown[] = options.kind ? [siteId, options.kind, limit, offset] : [siteId, limit, offset];

  const [countRow, rows] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS total FROM posts WHERE site_id = ? AND visibility = 'published' AND ${kindClause}`)
      .bind(...countParams)
      .first<{ total: number }>(),
    db
      .prepare(
        `SELECT * FROM posts
         WHERE site_id = ? AND visibility = 'published' AND ${kindClause}
         ORDER BY published_at DESC, created_at DESC
         LIMIT ? OFFSET ?`
      )
      .bind(...queryParams)
      .all<PostRow>(),
  ]);

  return {
    posts: rows.results.map(mapPost),
    total: Number(countRow?.total) || 0,
  };
}

export async function listStaticPages(db: D1Database, siteId: string): Promise<Post[]> {
  const rows = await db
    .prepare(
      `SELECT * FROM posts
       WHERE site_id = ? AND visibility = 'published' AND kind = 'page'
       ORDER BY published_at ASC, title ASC`
    )
    .bind(siteId)
    .all<PostRow>();
  return rows.results.map(mapPost);
}

export async function listTags(
  db: D1Database,
  siteId: string
): Promise<{ tag: string; count: number }[]> {
  const rows = await db
    .prepare(
      `SELECT tags_json FROM posts
       WHERE site_id = ? AND visibility = 'published'`
    )
    .bind(siteId)
    .all<{ tags_json: string }>();

  const counts = new Map<string, number>();
  for (const row of rows.results) {
    for (const tag of safeJsonArray<string>(row.tags_json)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export async function listPublishedByTag(
  db: D1Database,
  siteId: string,
  tag: string
): Promise<Post[]> {
  const normalized = tag.trim().toLowerCase();
  const rows = await db
    .prepare(
      `SELECT * FROM posts
       WHERE site_id = ? AND visibility = 'published'
       ORDER BY published_at DESC`
    )
    .bind(siteId)
    .all<PostRow>();

  return rows.results
    .map(mapPost)
    .filter((p) => p.tags.includes(normalized));
}

export async function listArchive(db: D1Database, siteId: string): Promise<Post[]> {
  const rows = await db
    .prepare(
      `SELECT * FROM posts
       WHERE site_id = ? AND visibility = 'published' AND kind IN ('article', 'note')
       ORDER BY published_at DESC`
    )
    .bind(siteId)
    .all<PostRow>();
  return rows.results.map(mapPost);
}

export function buildFtsMatchQuery(rawQuery: string): string | null {
  const tokens = rawQuery
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^\p{L}\p{N}_-]+/gu, ''))
    .filter(Boolean);

  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t}"*`).join(' ');
}

export async function searchPublishedPosts(
  db: D1Database,
  siteId: string,
  rawQuery: string,
  limit = 30
): Promise<Post[]> {
  const matchQuery = buildFtsMatchQuery(rawQuery);
  if (!matchQuery) return [];

  const rows = await db
    .prepare(
      `SELECT p.*
       FROM posts_fts f
       JOIN posts p ON p.id = f.post_id AND p.site_id = f.site_id
       WHERE f.site_id = ? AND p.visibility = 'published' AND posts_fts MATCH ?
       ORDER BY bm25(posts_fts), p.published_at DESC
       LIMIT ?`
    )
    .bind(siteId, matchQuery, limit)
    .all<PostRow>();

  return rows.results.map(mapPost);
}

export async function getPostMediaRefs(
  db: D1Database,
  siteId: string,
  postId: string
): Promise<{ sha256: string; originalPath: string; url: string }[]> {
  const rows = await db
    .prepare(
      `SELECT pm.sha256, pm.original_path, m.ext
       FROM post_media pm
       JOIN media m ON m.site_id = pm.site_id AND m.sha256 = pm.sha256
       WHERE pm.site_id = ? AND pm.post_id = ?`
    )
    .bind(siteId, postId)
    .all<{ sha256: string; original_path: string; ext: string }>();

  return rows.results.map((r) => ({
    sha256: r.sha256,
    originalPath: r.original_path,
    url: `/media/${r.sha256}.${r.ext}`,
  }));
}

export async function createApiToken(
  db: D1Database,
  siteId: string,
  name: string
): Promise<{ record: ApiTokenRecord; plaintext: string }> {
  const trimmedName = name.trim();
  if (!trimmedName) {
    throw new ValidationError('Token name is required');
  }
  await ensureSite(db, siteId);

  const id = `tok_${randomShortId(10)}`;
  const plaintext = `mb_${randomToken(24)}`;
  const tokenPrefix = plaintext.slice(0, 10);
  const tokenHash = await sha256Hex(plaintext);
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO api_tokens (id, site_id, name, token_prefix, token_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(id, siteId, trimmedName, tokenPrefix, tokenHash, now)
    .run();

  return {
    record: {
      id,
      siteId,
      name: trimmedName,
      tokenPrefix,
      createdAt: now,
      lastUsedAt: null,
      revokedAt: null,
    },
    plaintext,
  };
}

export async function listApiTokens(db: D1Database, siteId: string): Promise<ApiTokenRecord[]> {
  const rows = await db
    .prepare('SELECT * FROM api_tokens WHERE site_id = ? ORDER BY created_at DESC')
    .bind(siteId)
    .all<ApiTokenRow>();
  return rows.results.map(mapToken);
}

export async function findValidApiTokenByHash(
  db: D1Database,
  siteId: string,
  tokenHash: string
): Promise<ApiTokenRecord | null> {
  const row = await db
    .prepare(
      `SELECT * FROM api_tokens
       WHERE site_id = ? AND token_hash = ? AND revoked_at IS NULL
       LIMIT 1`
    )
    .bind(siteId, tokenHash)
    .first<ApiTokenRow>();
  return row ? mapToken(row) : null;
}

export async function touchApiToken(db: D1Database, tokenId: string): Promise<void> {
  await db
    .prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?')
    .bind(Date.now(), tokenId)
    .run();
}

export async function revokeApiToken(db: D1Database, siteId: string, tokenId: string): Promise<void> {
  const res = await db
    .prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND site_id = ? AND revoked_at IS NULL')
    .bind(Date.now(), tokenId, siteId)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    const existing = await db
      .prepare('SELECT id FROM api_tokens WHERE id = ? AND site_id = ?')
      .bind(tokenId, siteId)
      .first();
    if (!existing) {
      throw new NotFoundError('API token not found');
    }
  }
}
