import { describe, expect, it } from 'vitest';
import app from '../src/index';
import { createTestEnv } from './helpers/mock-env';

async function postMd(
  env: ReturnType<typeof createTestEnv>['env'],
  markdown: string,
  query = ''
) {
  const res = await app.request(
    `/api/posts${query}`,
    {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-admin-secret',
        'Content-Type': 'text/markdown',
      },
      body: markdown,
    },
    env
  );
  expect(res.status).toBe(201);
  return (await res.json()) as {
    id: string;
    slug: string;
    unlisted_url: string;
  };
}

describe('Reader site, search, feeds, view counts, and /admin', () => {
  it('renders unified homepage, /notes, static pages, tags, archive, search, and RSS/Atom', async () => {
    const { env } = createTestEnv();

    await postMd(
      env,
      `---
slug: coffee-essay
tags: [coffee, craft]
date: 2026-03-10T10:00:00Z
summary: Deep dive on extraction.
---
# Dialing In Espresso

Extraction science and grind size.`
    );

    const note = await postMd(
      env,
      `---
tags: [coffee]
date: 2026-04-01T12:00:00Z
---
Just pulled the sweetest shot of Ethiopian espresso.`
    );

    await postMd(
      env,
      `---
slug: about
page: true
---
# About Me

I write software and brew coffee.`
    );

    const unlisted = await postMd(
      env,
      `---
slug: secret-draft
unlisted: true
---
# Secret Espresso Recipe

Super secret cardamom blend.`
    );

    // Homepage renders article summary + inline note, but excludes static page and unlisted post
    const homeRes = await app.request('/', {}, env);
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain('Dialing In Espresso');
    expect(homeHtml).toContain('Deep dive on extraction.');
    expect(homeHtml).toContain('sweetest shot of Ethiopian espresso');
    expect(homeHtml).not.toContain('Secret Espresso Recipe');
    expect(homeHtml).toContain('href="/about"'); // static page in nav

    // /notes only shows untitled notes
    const notesRes = await app.request('/notes', {}, env);
    const notesHtml = await notesRes.text();
    expect(notesHtml).toContain('sweetest shot of Ethiopian espresso');
    expect(notesHtml).not.toContain('Dialing In Espresso');

    // /about renders static page
    const aboutRes = await app.request('/about', {}, env);
    expect(aboutRes.status).toBe(200);
    expect(await aboutRes.text()).toContain('I write software and brew coffee.');

    // Tags
    const tagsRes = await app.request('/tags', {}, env);
    expect(await tagsRes.text()).toContain('#coffee (2)');

    const tagDetailRes = await app.request('/tags/coffee', {}, env);
    const tagDetailHtml = await tagDetailRes.text();
    expect(tagDetailHtml).toContain('Dialing In Espresso');
    expect(tagDetailHtml).toContain(note.slug);

    // Archive
    const archiveRes = await app.request('/archive', {}, env);
    const archiveHtml = await archiveRes.text();
    expect(archiveHtml).toContain('2026');
    expect(archiveHtml).toContain('Dialing In Espresso');

    // FTS5 search finds published posts and NEVER returns unlisted posts
    const searchRes = await app.request('/search?q=espresso', {}, env);
    const searchHtml = await searchRes.text();
    expect(searchHtml).toContain('Dialing In Espresso');
    expect(searchHtml).toContain('Ethiopian espresso');
    expect(searchHtml).not.toContain('Secret Espresso Recipe');

    // Promote unlisted post -> now searchable
    await app.request(
      `/api/posts/${unlisted.id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ visibility: 'published' }),
      },
      env
    );
    const searchAfterRes = await app.request('/search?q=cardamom', {}, env);
    expect(await searchAfterRes.text()).toContain('Secret Espresso Recipe');

    // RSS & Atom feeds exclude static pages
    const rssRes = await app.request('/rss.xml', {}, env);
    expect(rssRes.headers.get('Content-Type')).toContain('application/rss+xml');
    const rssXml = await rssRes.text();
    expect(rssXml).toContain('<title>Dialing In Espresso</title>');
    expect(rssXml).not.toContain('About Me');

    const atomRes = await app.request('/atom.xml', {}, env);
    expect(atomRes.headers.get('Content-Type')).toContain('application/atom+xml');
    expect(await atomRes.text()).toContain('<title>Dialing In Espresso</title>');
  });

  it('tracks privacy-friendly view counts while ignoring bots and HEAD requests', async () => {
    const { env } = createTestEnv();
    const post = await postMd(env, '# Tracked Post\n\nSome content.');

    // Human browser GET counts
    await app.request(
      `/${post.slug}`,
      { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64)' } },
      env
    );
    await app.request(
      `/${post.slug}`,
      { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X)' } },
      env
    );

    // Bot & HEAD requests do not count
    await app.request(
      `/${post.slug}`,
      { headers: { 'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)' } },
      env
    );
    await app.request(
      `/${post.slug}`,
      { method: 'HEAD', headers: { 'User-Agent': 'Mozilla/5.0' } },
      env
    );

    const detailRes = await app.request(
      `/api/posts/${post.id}`,
      { headers: { Authorization: 'Bearer test-admin-secret' } },
      env
    );
    const detail = (await detailRes.json()) as { views: number };
    expect(detail.views).toBe(2);
  });

  it('supports /admin cookie login, settings/custom CSS, post toggling, tokens, and ADMIN_ENABLED=false', async () => {
    const { env } = createTestEnv();
    const post = await postMd(env, '# Admin Managed\n\nHello.');

    // Unauthenticated /admin redirects to /admin/login
    const unauthAdmin = await app.request('/admin', {}, env);
    expect(unauthAdmin.status).toBe(302);
    expect(unauthAdmin.headers.get('Location')).toBe('/admin/login');

    // Login with wrong token fails
    const badLoginForm = new FormData();
    badLoginForm.set('token', 'wrong');
    const badLogin = await app.request(
      '/admin/login',
      { method: 'POST', headers: { Origin: 'http://localhost' }, body: badLoginForm },
      env
    );
    expect(badLogin.status).toBe(401);

    // Login with valid token sets HttpOnly cookie
    const goodLoginForm = new FormData();
    goodLoginForm.set('token', 'test-admin-secret');
    const loginRes = await app.request(
      '/admin/login',
      { method: 'POST', headers: { Origin: 'http://localhost' }, body: goodLoginForm },
      env
    );
    expect(loginRes.status).toBe(303);
    const setCookieHeader = loginRes.headers.get('Set-Cookie') ?? '';
    expect(setCookieHeader).toContain('admin_session=');
    expect(setCookieHeader).toContain('HttpOnly');
    const cookie = setCookieHeader.split(';')[0];

    // Admin dashboard lists the post
    const adminRes = await app.request('/admin', { headers: { Cookie: cookie } }, env);
    expect(adminRes.status).toBe(200);
    expect(await adminRes.text()).toContain('Admin Managed');

    // Update site settings & custom CSS (including </style escape check)
    const settingsForm = new FormData();
    settingsForm.set('title', 'Amec Notes');
    settingsForm.set('description', 'Minimal thoughts.');
    settingsForm.set('author', 'Amec');
    settingsForm.set('nav', JSON.stringify([{ label: 'GitHub', href: 'https://github.com/example' }]));
    settingsForm.set('custom_css', 'body { letter-spacing: 0.01em; } </style><script>alert(1)</script>');

    const saveSettings = await app.request(
      '/admin/settings',
      {
        method: 'POST',
        headers: { Cookie: cookie, Origin: 'http://localhost' },
        body: settingsForm,
      },
      env
    );
    expect(saveSettings.status).toBe(303);

    const homeHtml = await (await app.request('/', {}, env)).text();
    expect(homeHtml).toContain('Amec Notes');
    expect(homeHtml).toContain('letter-spacing: 0.01em');
    expect(homeHtml).not.toContain('</style><script>');

    // Toggle visibility via /admin
    const visForm = new FormData();
    visForm.set('visibility', 'unlisted');
    const visRes = await app.request(
      `/admin/posts/${post.id}/visibility`,
      {
        method: 'POST',
        headers: { Cookie: cookie, Origin: 'http://localhost' },
        body: visForm,
      },
      env
    );
    expect(visRes.status).toBe(303);
    expect((await app.request(`/${post.slug}`, {}, env)).status).toBe(404);

    // Issue token via /admin/tokens
    const tokForm = new FormData();
    tokForm.set('name', 'desktop-cli');
    const tokCreate = await app.request(
      '/admin/tokens',
      {
        method: 'POST',
        headers: { Cookie: cookie, Origin: 'http://localhost' },
        body: tokForm,
      },
      env
    );
    expect(tokCreate.status).toBe(201);
    expect(await tokCreate.text()).toContain('New API token (shown once):');

    // Disabling admin returns 404 for /admin routes
    const { env: apiOnlyEnv } = createTestEnv({ ADMIN_ENABLED: 'false' });
    expect((await app.request('/admin', {}, apiOnlyEnv)).status).toBe(404);
    expect((await app.request('/admin/login', {}, apiOnlyEnv)).status).toBe(404);
  });

  it('serves the pixel pushpin icon and dark-first Pushpin brand tokens', async () => {
    const { env } = createTestEnv();

    const iconRes = await app.request('/icon.svg', {}, env);
    expect(iconRes.status).toBe(200);
    expect(iconRes.headers.get('Content-Type')).toContain('image/svg+xml');
    const iconSvg = await iconRes.text();
    expect(iconSvg).toContain('shape-rendering="crispEdges"');
    expect(iconSvg).toContain('#ffc359');

    const favRes = await app.request('/favicon.ico', {}, env);
    expect(favRes.status).toBe(302);
    expect(favRes.headers.get('Location')).toBe('/icon.svg');

    const homeRes = await app.request('/', {}, env);
    expect(homeRes.status).toBe(200);
    const homeHtml = await homeRes.text();
    expect(homeHtml).toContain('<link rel="icon" type="image/svg+xml" href="/icon.svg"');
    expect(homeHtml).toContain('class="site-mark"');
    expect(homeHtml).toContain('Bricolage+Grotesque');
    expect(homeHtml).toContain('maple-mono');
    expect(homeHtml).toContain('--bg: #101114');
    expect(homeHtml).toContain('--pin-red: #ffc359');

    const { env: noIconEnv } = createTestEnv({ SHOW_BRAND_ICON: 'false' });
    const noIconHtml = await (await app.request('/', {}, noIconEnv)).text();
    expect(noIconHtml).not.toContain('class="site-mark"');
  });
});
