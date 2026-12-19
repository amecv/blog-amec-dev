import { Hono, Context } from 'hono';
import { cors } from 'hono/cors';
import {
  Env,
  NavItem,
  NotFoundError,
  Post,
  PostKind,
  PostVisibility,
  ValidationError,
} from '../types';
import { authenticateApi, requireAdminAuth } from '../lib/auth';
import {
  createApiToken,
  createPost,
  deletePost,
  ensureSite,
  getPostByIdOrSlug,
  getPostMediaRefs,
  getPostViewTotal,
  listApiTokens,
  listPostsWithViews,
  patchPost,
  revokeApiToken,
  savePostMedia,
  updatePostFull,
  updateSite,
} from '../lib/db';
import {
  MetadataOverrides,
  normalizeTags,
  resolvePostMetadata,
  validateExplicitSlug,
} from '../lib/frontmatter';
import { renderMarkdown } from '../lib/markdown';
import {
  extractReferencedMediaHashes,
  parseMultipartPublish,
  processAndStoreMedia,
} from '../lib/media';
import { isSafeHref } from '../lib/sanitize';

export const apiRoutes = new Hono<{ Bindings: Env }>();

apiRoutes.use('/*', async (c, next) => {
  const configured = (c.env.CORS_ORIGIN ?? '*').trim();
  const middleware = cors({
    origin: (requestOrigin) => {
      if (!configured || configured === '*') return '*';
      const allowed = configured
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return allowed.includes(requestOrigin) ? requestOrigin : '';
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
  });
  return middleware(c, next);
});

apiRoutes.get('/health', (c) => c.json({ ok: true }));

function serializePost(
  post: Post,
  origin: string,
  extra: {
    includeMarkdown?: boolean;
    includeCustomCss?: boolean;
    views?: number;
    media?: { sha256: string; originalPath: string; url: string }[];
  } = {}
) {
  return {
    id: post.id,
    slug: post.slug,
    kind: post.kind,
    visibility: post.visibility,
    title: post.title,
    summary: post.summary,
    tags: post.tags,
    url: post.visibility === 'published' ? `${origin}/${post.slug}` : null,
    unlisted_url: `${origin}/u/${post.unlistedToken}`,
    published_at: new Date(post.publishedAt).toISOString(),
    created_at: new Date(post.createdAt).toISOString(),
    updated_at: new Date(post.updatedAt).toISOString(),
    ...(extra.views !== undefined ? { views: extra.views } : {}),
    ...(extra.includeMarkdown ? { markdown: post.markdown } : {}),
    ...(extra.includeCustomCss ? { custom_css: post.customCss } : {}),
    ...(extra.media !== undefined ? { media: extra.media } : {}),
  };
}

function readQueryOverrides(c: Context): MetadataOverrides {
  const q = c.req.query();
  return {
    title: q.title,
    slug: q.slug,
    tags: q.tags,
    summary: q.summary,
    date: q.date,
    unlisted: q.unlisted,
    visibility: q.visibility,
    type: q.type,
    page: q.page,
    css: q.css,
  };
}

function mergeOverrides(
  query: MetadataOverrides,
  fields: Record<string, string>
): MetadataOverrides {
  return {
    title: fields.title ?? query.title,
    slug: fields.slug ?? query.slug,
    tags: fields.tags ?? query.tags,
    summary: fields.summary ?? query.summary,
    date: fields.date ?? query.date,
    unlisted: fields.unlisted ?? query.unlisted,
    visibility: fields.visibility ?? query.visibility,
    type: fields.type ?? query.type,
    page: fields.page ?? query.page,
    css: fields.css ?? query.css,
  };
}

async function parsePublishBody(
  c: Context<{ Bindings: Env }>,
  siteId: string
): Promise<{
  rawMarkdown: string;
  overrides: MetadataOverrides;
  mediaMap: Map<string, string>;
  mediaRefs: { sha256: string; originalPath: string; publicUrl: string }[];
  mediaRecords: {
    siteId: string;
    sha256: string;
    r2Key: string;
    mime: string;
    ext: string;
    byteSize: number;
  }[];
}> {
  const contentType = (c.req.header('Content-Type') ?? '').toLowerCase();
  const queryOverrides = readQueryOverrides(c);

  if (contentType.includes('multipart/form-data')) {
    const formData = await c.req.formData();
    const parsed = await parseMultipartPublish(formData);
    if (!parsed.markdown.trim()) {
      throw new ValidationError('Markdown content cannot be empty');
    }
    const stored = await processAndStoreMedia(c.env, siteId, parsed.mediaFiles);
    return {
      rawMarkdown: parsed.markdown,
      overrides: mergeOverrides(queryOverrides, parsed.fields),
      mediaMap: stored.mediaMap,
      mediaRefs: stored.refs,
      mediaRecords: stored.records,
    };
  }

  const rawMarkdown = await c.req.text();
  if (!rawMarkdown.trim()) {
    throw new ValidationError('Markdown body cannot be empty');
  }

  return {
    rawMarkdown,
    overrides: queryOverrides,
    mediaMap: new Map(),
    mediaRefs: [],
    mediaRecords: [],
  };
}

apiRoutes.post('/posts', async (c) => {
  const auth = await authenticateApi(c);
  const origin = new URL(c.req.url).origin;

  const { rawMarkdown, overrides, mediaMap, mediaRefs, mediaRecords } = await parsePublishBody(
    c,
    auth.siteId
  );

  const meta = resolvePostMetadata(rawMarkdown, overrides);
  const rendered = renderMarkdown(meta.bodyForRender, mediaMap);

  const post = await createPost(c.env.DB, {
    siteId: auth.siteId,
    slug: meta.slug,
    slugIsExplicit: meta.slugIsExplicit,
    kind: meta.kind,
    visibility: meta.visibility,
    title: meta.title,
    summary: meta.summary,
    markdown: rawMarkdown,
    renderedHtml: rendered.html,
    plainText: rendered.plainText,
    tags: meta.tags,
    customCss: meta.customCss,
    publishedAt: meta.publishedAt,
  });

  if (mediaRefs.length > 0 || mediaRecords.length > 0) {
    await savePostMedia(c.env, auth.siteId, post.id, mediaRecords, mediaRefs);
  }

  const media = await getPostMediaRefs(c.env.DB, auth.siteId, post.id);
  return c.json(serializePost(post, origin, { includeCustomCss: true, media }), 201);
});

apiRoutes.get('/posts', async (c) => {
  const auth = await authenticateApi(c);
  const origin = new URL(c.req.url).origin;
  const visibilityParam = c.req.query('visibility');
  const kindParam = c.req.query('kind');

  let visibility: PostVisibility | undefined;
  if (visibilityParam) {
    if (visibilityParam !== 'published' && visibilityParam !== 'unlisted') {
      throw new ValidationError(`Invalid visibility filter "${visibilityParam}"`);
    }
    visibility = visibilityParam;
  }

  let kind: PostKind | undefined;
  if (kindParam) {
    if (kindParam !== 'article' && kindParam !== 'note' && kindParam !== 'page') {
      throw new ValidationError(`Invalid kind filter "${kindParam}"`);
    }
    kind = kindParam;
  }

  const posts = await listPostsWithViews(c.env.DB, auth.siteId, { visibility, kind });
  return c.json({
    posts: posts.map((p) => serializePost(p, origin, { views: p.views })),
  });
});

apiRoutes.get('/posts/:idOrSlug', async (c) => {
  const auth = await authenticateApi(c);
  const origin = new URL(c.req.url).origin;
  const idOrSlug = c.req.param('idOrSlug');

  const post = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!post) {
    throw new NotFoundError('Post not found');
  }

  const [views, media] = await Promise.all([
    getPostViewTotal(c.env.DB, auth.siteId, post.id),
    getPostMediaRefs(c.env.DB, auth.siteId, post.id),
  ]);

  return c.json(
    serializePost(post, origin, {
      includeMarkdown: true,
      includeCustomCss: true,
      views,
      media,
    })
  );
});

apiRoutes.put('/posts/:idOrSlug', async (c) => {
  const auth = await authenticateApi(c);
  const origin = new URL(c.req.url).origin;
  const idOrSlug = c.req.param('idOrSlug');

  const existing = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  const { rawMarkdown, overrides, mediaMap, mediaRefs, mediaRecords } = await parsePublishBody(
    c,
    auth.siteId
  );

  // If creating via PUT (upsert) and no explicit slug was provided, use the URL param as slug
  if (!existing && !overrides.slug) {
    overrides.slug = idOrSlug;
  }

  const meta = resolvePostMetadata(
    rawMarkdown,
    overrides,
    Date.now(),
    existing
      ? {
          slug: existing.slug,
          publishedAt: existing.publishedAt,
          customCss: existing.customCss,
        }
      : undefined
  );
  const rendered = renderMarkdown(meta.bodyForRender, mediaMap);
  const retainedHashes = extractReferencedMediaHashes(
    `${rawMarkdown}\n${rendered.html}\n${meta.customCss}`
  );

  const post = existing
    ? await updatePostFull(c.env.DB, existing, {
        siteId: auth.siteId,
        slug: meta.slug,
        slugIsExplicit: meta.slugIsExplicit,
        kind: meta.kind,
        visibility: meta.visibility,
        title: meta.title,
        summary: meta.summary,
        markdown: rawMarkdown,
        renderedHtml: rendered.html,
        plainText: rendered.plainText,
        tags: meta.tags,
        customCss: meta.customCss,
        publishedAt: meta.publishedAt,
      })
    : await createPost(c.env.DB, {
        siteId: auth.siteId,
        slug: meta.slug,
        slugIsExplicit: meta.slugIsExplicit,
        kind: meta.kind,
        visibility: meta.visibility,
        title: meta.title,
        summary: meta.summary,
        markdown: rawMarkdown,
        renderedHtml: rendered.html,
        plainText: rendered.plainText,
        tags: meta.tags,
        customCss: meta.customCss,
        publishedAt: meta.publishedAt,
      });

  await savePostMedia(c.env, auth.siteId, post.id, mediaRecords, mediaRefs, retainedHashes);
  const media = await getPostMediaRefs(c.env.DB, auth.siteId, post.id);

  return c.json(
    serializePost(post, origin, { includeCustomCss: true, media }),
    existing ? 200 : 201
  );
});

apiRoutes.patch('/posts/:idOrSlug', async (c) => {
  const auth = await authenticateApi(c);
  const origin = new URL(c.req.url).origin;
  const idOrSlug = c.req.param('idOrSlug');

  const existing = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!existing) {
    throw new NotFoundError('Post not found');
  }

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('PATCH body must be a JSON object');
  }

  let visibility: PostVisibility | undefined;
  if (typeof body.unlisted === 'boolean') {
    visibility = body.unlisted ? 'unlisted' : 'published';
  } else if (body.visibility !== undefined) {
    if (body.visibility !== 'published' && body.visibility !== 'unlisted') {
      throw new ValidationError('visibility must be "published" or "unlisted"');
    }
    visibility = body.visibility;
  }

  let slug: string | undefined;
  if (typeof body.slug === 'string') {
    slug = validateExplicitSlug(body.slug);
  }

  let title = existing.title;
  let titleChanged = false;
  if (body.title !== undefined) {
    if (body.title === null || body.title === '') {
      title = null;
    } else if (typeof body.title === 'string') {
      title = body.title.trim() || null;
    } else {
      throw new ValidationError('title must be a string or null');
    }
    titleChanged = true;
  }

  let kind: PostKind = existing.kind;
  if (typeof body.page === 'boolean') {
    kind = body.page ? 'page' : title ? 'article' : 'note';
  } else if (titleChanged && existing.kind !== 'page') {
    kind = title ? 'article' : 'note';
  }

  let summary: string | undefined;
  if (body.summary !== undefined) {
    if (typeof body.summary !== 'string') {
      throw new ValidationError('summary must be a string');
    }
    summary = body.summary.trim();
  }

  let tags: string[] | undefined;
  if (body.tags !== undefined) {
    tags = normalizeTags(body.tags);
  }

  let publishedAt: number | undefined;
  if (body.date !== undefined) {
    const ms =
      typeof body.date === 'number'
        ? body.date < 1e12
          ? Math.trunc(body.date * 1000)
          : Math.trunc(body.date)
        : Date.parse(String(body.date));
    if (!Number.isFinite(ms)) {
      throw new ValidationError('Invalid date value');
    }
    publishedAt = ms;
  }

  let customCss: string | undefined;
  const rawCss = body.custom_css !== undefined ? body.custom_css : body.css;
  if (rawCss !== undefined) {
    if (typeof rawCss !== 'string') {
      throw new ValidationError('custom_css must be a string');
    }
    customCss = rawCss;
  }

  const updated = await patchPost(c.env.DB, existing, {
    slug,
    visibility,
    title: titleChanged ? title : undefined,
    summary,
    tags,
    customCss,
    kind,
    publishedAt,
  });

  return c.json(serializePost(updated, origin, { includeCustomCss: true }));
});

apiRoutes.get('/posts/:idOrSlug/css', async (c) => {
  const auth = await authenticateApi(c);
  const idOrSlug = c.req.param('idOrSlug');
  const post = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!post) {
    throw new NotFoundError('Post not found');
  }
  return c.text(post.customCss, 200, {
    'Content-Type': 'text/css; charset=utf-8',
  });
});

apiRoutes.put('/posts/:idOrSlug/css', async (c) => {
  const auth = await authenticateApi(c);
  const idOrSlug = c.req.param('idOrSlug');
  const existing = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!existing) {
    throw new NotFoundError('Post not found');
  }
  const customCss = await c.req.text();
  const updated = await patchPost(c.env.DB, existing, { customCss });
  return c.json({
    id: updated.id,
    slug: updated.slug,
    custom_css: updated.customCss,
    updated_at: new Date(updated.updatedAt).toISOString(),
  });
});

apiRoutes.delete('/posts/:idOrSlug/css', async (c) => {
  const auth = await authenticateApi(c);
  const idOrSlug = c.req.param('idOrSlug');
  const existing = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!existing) {
    throw new NotFoundError('Post not found');
  }
  const updated = await patchPost(c.env.DB, existing, { customCss: '' });
  return c.json({
    id: updated.id,
    slug: updated.slug,
    custom_css: '',
    updated_at: new Date(updated.updatedAt).toISOString(),
  });
});

apiRoutes.delete('/posts/:idOrSlug', async (c) => {
  const auth = await authenticateApi(c);
  const idOrSlug = c.req.param('idOrSlug');

  const existing = await getPostByIdOrSlug(c.env.DB, auth.siteId, idOrSlug);
  if (!existing) {
    throw new NotFoundError('Post not found');
  }

  await deletePost(c.env, auth.siteId, existing.id);
  return c.json({ deleted: true, id: existing.id });
});

apiRoutes.get('/site', async (c) => {
  const auth = await authenticateApi(c);
  const site = await ensureSite(c.env.DB, auth.siteId);
  return c.json({
    id: site.id,
    handle: site.handle,
    title: site.title,
    description: site.description,
    author: site.author,
    nav: site.nav,
    custom_css: site.customCss,
    updated_at: new Date(site.updatedAt).toISOString(),
  });
});

apiRoutes.patch('/site', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }

  let nav: NavItem[] | undefined;
  if (body.nav !== undefined) {
    if (!Array.isArray(body.nav)) {
      throw new ValidationError('nav must be an array of { label, href }');
    }
    nav = body.nav.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new ValidationError('Each nav item must be an object');
      }
      const label = String((item as Record<string, unknown>).label ?? '').trim();
      const href = String((item as Record<string, unknown>).href ?? '').trim();
      if (!label || !href) {
        throw new ValidationError('Each nav item requires label and href');
      }
      if (!isSafeHref(href)) {
        throw new ValidationError(`Unsafe nav href "${href}"`);
      }
      return { label, href };
    });
  }

  const updated = await updateSite(c.env.DB, auth.siteId, {
    title: typeof body.title === 'string' ? body.title : undefined,
    description: typeof body.description === 'string' ? body.description : undefined,
    author: typeof body.author === 'string' ? body.author : undefined,
    nav,
    customCss: typeof body.custom_css === 'string' ? body.custom_css : undefined,
  });

  return c.json({
    id: updated.id,
    handle: updated.handle,
    title: updated.title,
    description: updated.description,
    author: updated.author,
    nav: updated.nav,
    custom_css: updated.customCss,
    updated_at: new Date(updated.updatedAt).toISOString(),
  });
});

apiRoutes.get('/site/css', async (c) => {
  const auth = await authenticateApi(c);
  const site = await ensureSite(c.env.DB, auth.siteId);
  return c.text(site.customCss, 200, {
    'Content-Type': 'text/css; charset=utf-8',
  });
});

apiRoutes.put('/site/css', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  const customCss = await c.req.text();
  const updated = await updateSite(c.env.DB, auth.siteId, { customCss });
  return c.json({
    custom_css: updated.customCss,
    updated_at: new Date(updated.updatedAt).toISOString(),
  });
});

apiRoutes.delete('/site/css', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  const updated = await updateSite(c.env.DB, auth.siteId, { customCss: '' });
  return c.json({
    custom_css: updated.customCss,
    updated_at: new Date(updated.updatedAt).toISOString(),
  });
});

apiRoutes.get('/tokens', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  const tokens = await listApiTokens(c.env.DB, auth.siteId);
  return c.json({
    tokens: tokens.map((t) => ({
      id: t.id,
      name: t.name,
      prefix: t.tokenPrefix,
      created_at: new Date(t.createdAt).toISOString(),
      last_used_at: t.lastUsedAt ? new Date(t.lastUsedAt).toISOString() : null,
      revoked_at: t.revokedAt ? new Date(t.revokedAt).toISOString() : null,
    })),
  });
});

apiRoutes.post('/tokens', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  let body: Record<string, unknown>;
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    throw new ValidationError('Request body must be valid JSON');
  }

  const name = typeof body.name === 'string' ? body.name : '';
  const { record, plaintext } = await createApiToken(c.env.DB, auth.siteId, name);
  return c.json(
    {
      id: record.id,
      name: record.name,
      prefix: record.tokenPrefix,
      token: plaintext,
      created_at: new Date(record.createdAt).toISOString(),
    },
    201
  );
});

apiRoutes.delete('/tokens/:id', async (c) => {
  const auth = await authenticateApi(c);
  requireAdminAuth(auth);

  const id = c.req.param('id');
  await revokeApiToken(c.env.DB, auth.siteId, id);
  return c.json({ revoked: true, id });
});
