import { Hono, Context } from 'hono';
import { Env } from '../types';
import { getSiteId, hasValidAdminSession, isBrandIconEnabled } from '../lib/auth';
import {
  ensureSite,
  getPublishedPostBySlug,
  getUnlistedPostByToken,
  listArchive,
  listPublishedByTag,
  listPublishedFeed,
  listStaticPages,
  listTags,
  recordPageView,
  searchPublishedPosts,
} from '../lib/db';
import { renderAtomFeed, renderRssFeed } from '../lib/feeds';
import { MEDIA_EXT_TO_CONTENT_TYPE } from '../lib/media';
import { PIXEL_PIN_SVG } from '../views/brand';
import {
  ArchivePage,
  FeedPage,
  NotFoundPage,
  SearchPage,
  SinglePostPage,
  TagDetailPage,
  TagsIndexPage,
} from '../views/pages';

export const publicRoutes = new Hono<{ Bindings: Env }>();

const PAGE_SIZE = 20;
const BOT_UA_RE =
  /bot|crawler|spider|slurp|curl|wget|httpie|python-requests|go-http-client|headless|lighthouse|facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|telegrambot|applebot|bingpreview/i;

function parsePageParam(c: Context): number {
  const raw = Number(c.req.query('page') ?? '1');
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
}

async function trackViewIfHuman(c: Context<{ Bindings: Env }>, siteId: string, postId: string) {
  if (c.req.method === 'HEAD') return;
  const ua = c.req.header('User-Agent') ?? '';
  if (BOT_UA_RE.test(ua)) return;
  if (await hasValidAdminSession(c)) return;

  const task = recordPageView(c.env.DB, siteId, postId);
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    await task;
  }
}

publicRoutes.get('/media/:file', async (c) => {
  const file = c.req.param('file');
  const match = file.match(/^([0-9a-f]{64})\.([a-z0-9]+)$/i);
  if (!match) {
    return c.text('Not Found', 404);
  }

  const hash = match[1].toLowerCase();
  const ext = match[2].toLowerCase();
  const contentType = MEDIA_EXT_TO_CONTENT_TYPE[ext];
  if (!contentType) {
    return c.text('Not Found', 404);
  }

  const siteId = getSiteId(c.env);
  const r2Key = `${siteId}/media/${hash}.${ext}`;
  const obj = await c.env.MEDIA.get(r2Key);
  if (!obj) {
    return c.text('Not Found', 404);
  }

  const headers = new Headers();
  headers.set('Content-Type', obj.httpMetadata?.contentType || contentType);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  if (ext === 'svg') {
    headers.set('Content-Security-Policy', 'sandbox');
  }

  return new Response(obj.body, { status: 200, headers });
});

publicRoutes.get('/u/:token', async (c) => {
  const siteId = getSiteId(c.env);
  const token = c.req.param('token');
  const [site, staticPages, post] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    getUnlistedPostByToken(c.env.DB, siteId, token),
  ]);

  const showBrandIcon = isBrandIconEnabled(c.env);
  if (!post) {
    return c.html(<NotFoundPage site={site} staticPages={staticPages} showBrandIcon={showBrandIcon} />, 404);
  }

  c.header('X-Robots-Tag', 'noindex, nofollow');
  return c.html(
    <SinglePostPage
      site={site}
      staticPages={staticPages}
      post={post}
      isUnlistedPreview
      showBrandIcon={showBrandIcon}
    />
  );
});

publicRoutes.get('/rss.xml', async (c) => {
  const siteId = getSiteId(c.env);
  const origin = new URL(c.req.url).origin;
  const [site, feed] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listPublishedFeed(c.env.DB, siteId, { limit: 50, offset: 0 }),
  ]);

  return c.body(renderRssFeed(site, feed.posts, origin), 200, {
    'Content-Type': 'application/rss+xml; charset=utf-8',
  });
});

publicRoutes.get('/atom.xml', async (c) => {
  const siteId = getSiteId(c.env);
  const origin = new URL(c.req.url).origin;
  const [site, feed] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listPublishedFeed(c.env.DB, siteId, { limit: 50, offset: 0 }),
  ]);

  return c.body(renderAtomFeed(site, feed.posts, origin), 200, {
    'Content-Type': 'application/atom+xml; charset=utf-8',
  });
});

publicRoutes.get('/robots.txt', (c) => {
  return c.text('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /u/\n');
});

publicRoutes.get('/icon.svg', (c) => {
  return c.body(PIXEL_PIN_SVG, 200, {
    'Content-Type': 'image/svg+xml; charset=utf-8',
    'Cache-Control': 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
});

publicRoutes.get('/favicon.ico', (c) => {
  return c.redirect('/icon.svg', 302);
});

publicRoutes.get('/', async (c) => {
  const siteId = getSiteId(c.env);
  const page = parsePageParam(c);
  const offset = (page - 1) * PAGE_SIZE;

  const [site, staticPages, feed] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    listPublishedFeed(c.env.DB, siteId, { limit: PAGE_SIZE, offset }),
  ]);

  const totalPages = Math.max(1, Math.ceil(feed.total / PAGE_SIZE));
  return c.html(
    <FeedPage
      site={site}
      staticPages={staticPages}
      posts={feed.posts}
      page={page}
      totalPages={totalPages}
      basePath="/"
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/notes', async (c) => {
  const siteId = getSiteId(c.env);
  const page = parsePageParam(c);
  const offset = (page - 1) * PAGE_SIZE;

  const [site, staticPages, feed] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    listPublishedFeed(c.env.DB, siteId, { kind: 'note', limit: PAGE_SIZE, offset }),
  ]);

  const totalPages = Math.max(1, Math.ceil(feed.total / PAGE_SIZE));
  return c.html(
    <FeedPage
      site={site}
      staticPages={staticPages}
      posts={feed.posts}
      page={page}
      totalPages={totalPages}
      heading="Notes"
      basePath="/notes"
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/tags', async (c) => {
  const siteId = getSiteId(c.env);
  const [site, staticPages, tags] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    listTags(c.env.DB, siteId),
  ]);

  return c.html(
    <TagsIndexPage
      site={site}
      staticPages={staticPages}
      tags={tags}
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/tags/:tag', async (c) => {
  const siteId = getSiteId(c.env);
  const tag = decodeURIComponent(c.req.param('tag')).trim().toLowerCase();
  const [site, staticPages, posts] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    listPublishedByTag(c.env.DB, siteId, tag),
  ]);

  return c.html(
    <TagDetailPage
      site={site}
      staticPages={staticPages}
      tag={tag}
      posts={posts}
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/archive', async (c) => {
  const siteId = getSiteId(c.env);
  const [site, staticPages, posts] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    listArchive(c.env.DB, siteId),
  ]);

  return c.html(
    <ArchivePage
      site={site}
      staticPages={staticPages}
      posts={posts}
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/search', async (c) => {
  const siteId = getSiteId(c.env);
  const q = c.req.query('q') ?? '';
  const [site, staticPages, results] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    q.trim() ? searchPublishedPosts(c.env.DB, siteId, q) : Promise.resolve([]),
  ]);

  return c.html(
    <SearchPage
      site={site}
      staticPages={staticPages}
      query={q}
      results={results}
      showBrandIcon={isBrandIconEnabled(c.env)}
    />
  );
});

publicRoutes.get('/:slug', async (c) => {
  const siteId = getSiteId(c.env);
  const slug = c.req.param('slug');
  const origin = new URL(c.req.url).origin;

  const [site, staticPages, post] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listStaticPages(c.env.DB, siteId),
    getPublishedPostBySlug(c.env.DB, siteId, slug),
  ]);

  const showBrandIcon = isBrandIconEnabled(c.env);
  if (!post) {
    return c.html(<NotFoundPage site={site} staticPages={staticPages} showBrandIcon={showBrandIcon} />, 404);
  }

  await trackViewIfHuman(c, siteId, post.id);
  return c.html(
    <SinglePostPage
      site={site}
      staticPages={staticPages}
      post={post}
      canonicalUrl={`${origin}/${post.slug}`}
      showBrandIcon={showBrandIcon}
    />
  );
});
