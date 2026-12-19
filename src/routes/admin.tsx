import { Hono } from 'hono';
import { Env, NavItem, PostVisibility } from '../types';
import {
  clearAdminSessionCookie,
  createAdminSessionCookie,
  getSiteId,
  hasValidAdminSession,
  isAdminEnabled,
  verifySameOrigin,
} from '../lib/auth';
import { constantTimeEqual } from '../lib/crypto';
import { isSafeHref } from '../lib/sanitize';
import {
  createApiToken,
  deletePost,
  ensureSite,
  getPostByIdOrSlug,
  listApiTokens,
  listPostsWithViews,
  patchPost,
  revokeApiToken,
  updateSite,
} from '../lib/db';
import {
  AdminLoginPage,
  AdminPostsPage,
  AdminSettingsPage,
  AdminTokensPage,
} from '../views/admin';

export const adminRoutes = new Hono<{ Bindings: Env }>();

adminRoutes.use('/*', async (c, next) => {
  if (!isAdminEnabled(c.env)) {
    return c.text('Not Found', 404);
  }
  await next();
});

adminRoutes.get('/login', async (c) => {
  if (await hasValidAdminSession(c)) {
    return c.redirect('/admin');
  }
  const site = await ensureSite(c.env.DB, getSiteId(c.env));
  return c.html(<AdminLoginPage site={site} />);
});

adminRoutes.post('/login', async (c) => {
  verifySameOrigin(c);
  const site = await ensureSite(c.env.DB, getSiteId(c.env));
  const form = await c.req.formData();
  const submitted = String(form.get('token') ?? '').trim();
  const expected = c.env.ADMIN_TOKEN?.trim();

  if (!expected) {
    return c.html(
      <AdminLoginPage site={site} error="ADMIN_TOKEN is not configured on this server." />,
      500
    );
  }

  if (!submitted || !(await constantTimeEqual(submitted, expected))) {
    return c.html(<AdminLoginPage site={site} error="Invalid admin token." />, 401);
  }

  await createAdminSessionCookie(c);
  return c.redirect('/admin', 303);
});

adminRoutes.post('/logout', async (c) => {
  verifySameOrigin(c);
  clearAdminSessionCookie(c);
  return c.redirect('/admin/login', 303);
});

// Protect all other /admin routes
adminRoutes.use('/*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (path === '/admin/login' || path === '/admin/logout') {
    await next();
    return;
  }
  if (!(await hasValidAdminSession(c))) {
    return c.redirect('/admin/login', 302);
  }
  if (c.req.method === 'POST') {
    verifySameOrigin(c);
  }
  await next();
});

adminRoutes.get('/', async (c) => {
  const siteId = getSiteId(c.env);
  const [site, posts] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listPostsWithViews(c.env.DB, siteId),
  ]);
  return c.html(<AdminPostsPage site={site} posts={posts} />);
});

adminRoutes.post('/posts/:id/visibility', async (c) => {
  const siteId = getSiteId(c.env);
  const id = c.req.param('id');
  const form = await c.req.formData();
  const nextVisibility = String(form.get('visibility') ?? '');

  if (nextVisibility !== 'published' && nextVisibility !== 'unlisted') {
    return c.redirect('/admin', 303);
  }

  const post = await getPostByIdOrSlug(c.env.DB, siteId, id);
  if (post) {
    await patchPost(c.env.DB, post, { visibility: nextVisibility as PostVisibility });
  }
  return c.redirect('/admin', 303);
});

adminRoutes.post('/posts/:id/delete', async (c) => {
  const siteId = getSiteId(c.env);
  const id = c.req.param('id');
  const post = await getPostByIdOrSlug(c.env.DB, siteId, id);
  if (post) {
    await deletePost(c.env, siteId, post.id);
  }
  return c.redirect('/admin', 303);
});

adminRoutes.get('/settings', async (c) => {
  const site = await ensureSite(c.env.DB, getSiteId(c.env));
  const saved = c.req.query('saved') === '1';
  return c.html(<AdminSettingsPage site={site} saved={saved} />);
});

adminRoutes.post('/settings', async (c) => {
  const siteId = getSiteId(c.env);
  const current = await ensureSite(c.env.DB, siteId);
  const form = await c.req.formData();

  const title = String(form.get('title') ?? '');
  const description = String(form.get('description') ?? '');
  const author = String(form.get('author') ?? '');
  const rawNav = String(form.get('nav') ?? '[]').trim() || '[]';
  const customCss = String(form.get('custom_css') ?? '');

  let nav: NavItem[];
  try {
    const parsed = JSON.parse(rawNav);
    if (!Array.isArray(parsed)) {
      throw new Error('Navigation must be a JSON array');
    }
    nav = parsed.map((item) => {
      const label = String(item?.label ?? '').trim();
      const href = String(item?.href ?? '').trim();
      if (href && !isSafeHref(href)) {
        throw new Error(`Unsafe nav href "${href}"`);
      }
      return { label, href };
    }).filter((i) => i.label && i.href);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid nav JSON';
    return c.html(<AdminSettingsPage site={current} error={`Invalid navigation JSON: ${msg}`} />, 400);
  }

  await updateSite(c.env.DB, siteId, {
    title,
    description,
    author,
    nav,
    customCss,
  });

  return c.redirect('/admin/settings?saved=1', 303);
});

adminRoutes.get('/tokens', async (c) => {
  const siteId = getSiteId(c.env);
  const [site, tokens] = await Promise.all([
    ensureSite(c.env.DB, siteId),
    listApiTokens(c.env.DB, siteId),
  ]);
  return c.html(<AdminTokensPage site={site} tokens={tokens} />);
});

adminRoutes.post('/tokens', async (c) => {
  const siteId = getSiteId(c.env);
  const form = await c.req.formData();
  const name = String(form.get('name') ?? '').trim();

  const site = await ensureSite(c.env.DB, siteId);
  if (!name) {
    const tokens = await listApiTokens(c.env.DB, siteId);
    return c.html(<AdminTokensPage site={site} tokens={tokens} error="Token name is required." />, 400);
  }

  const { plaintext } = await createApiToken(c.env.DB, siteId, name);
  const tokens = await listApiTokens(c.env.DB, siteId);
  return c.html(<AdminTokensPage site={site} tokens={tokens} createdPlaintext={plaintext} />, 201);
});

adminRoutes.post('/tokens/:id/revoke', async (c) => {
  const siteId = getSiteId(c.env);
  const id = c.req.param('id');
  await revokeApiToken(c.env.DB, siteId, id);
  return c.redirect('/admin/tokens', 303);
});
