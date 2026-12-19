import { describe, expect, it } from 'vitest';
import app from '../src/index';
import { createTestEnv } from './helpers/mock-env';

describe('HTTP publishing API', () => {
  it('requires Bearer auth for /api/posts and leaves /api/health public', async () => {
    const { env } = createTestEnv();

    const health = await app.request('/api/health', {}, env);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true });

    const unauth = await app.request('/api/posts', { method: 'POST', body: 'hi' }, env);
    expect(unauth.status).toBe(401);

    const wrong = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-token' },
        body: 'hi',
      },
      env
    );
    expect(wrong.status).toBe(401);
  });

  it('supports CORS preflight on /api/*', async () => {
    const { env } = createTestEnv();
    const res = await app.request(
      '/api/posts',
      {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://entries.example',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Authorization, Content-Type',
        },
      },
      env
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('publishes raw text/markdown, handles explicit slug conflicts, and keeps raw markdown intact', async () => {
    const { env } = createTestEnv();
    const rawMd = `---
slug: first-post
tags: [cloudflare, notes]
---

# My First Post

Hello world from **curl**.
`;

    const createRes = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/markdown',
        },
        body: rawMd,
      },
      env
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as Record<string, unknown>;
    expect(created.slug).toBe('first-post');
    expect(created.kind).toBe('article');
    expect(created.visibility).toBe('published');
    expect(created.title).toBe('My First Post');
    expect(created.url).toBe('http://localhost/first-post');

    // Fetching detail returns exact raw markdown
    const getRes = await app.request(
      `/api/posts/${created.id}`,
      { headers: { Authorization: 'Bearer test-admin-secret' } },
      env
    );
    expect(getRes.status).toBe(200);
    const detail = (await getRes.json()) as Record<string, unknown>;
    expect(detail.markdown).toBe(rawMd);

    // Duplicate explicit slug returns 409
    const dupRes = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/markdown',
        },
        body: rawMd,
      },
      env
    );
    expect(dupRes.status).toBe(409);

    // Reserved explicit slug returns 400
    const reservedRes = await app.request(
      '/api/posts?slug=admin',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/markdown',
        },
        body: '# Nope',
      },
      env
    );
    expect(reservedRes.status).toBe(400);
  });

  it('handles multipart/form-data with images, deduplication, SVG CSP, and orphan R2 cleanup', async () => {
    const { env, media } = createTestEnv();

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4]);
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="5"/></svg>';

    const form = new FormData();
    form.set('markdown', '# Photo Post\n\n![Photo](assets/pic.png)\n\n![Icon](icon.svg)');
    form.set('assets/pic.png', new File([pngBytes], 'pic.png', { type: 'image/png' }));
    form.set('icon.svg', new File([svgText], 'icon.svg', { type: 'image/svg+xml' }));

    const res = await app.request(
      '/api/posts?unlisted=true',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer test-admin-secret' },
        body: form,
      },
      env
    );
    expect(res.status).toBe(201);
    const created = (await res.json()) as {
      id: string;
      slug: string;
      visibility: string;
      url: string | null;
      unlisted_url: string;
      media: { sha256: string; originalPath: string; url: string }[];
    };
    expect(created.visibility).toBe('unlisted');
    expect(created.url).toBeNull();
    expect(created.media).toHaveLength(2);
    expect(media.objects.size).toBe(2);

    // Public slug is 404 while unlisted
    const pub404 = await app.request(`/${created.slug}`, {}, env);
    expect(pub404.status).toBe(404);

    // Unlisted preview URL works with noindex and rewritten media links
    const unlistedPath = new URL(created.unlisted_url).pathname;
    const previewRes = await app.request(unlistedPath, {}, env);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('X-Robots-Tag')).toContain('noindex');
    const previewHtml = await previewRes.text();
    const pngRef = created.media.find((m) => m.url.endsWith('.png'))!;
    const svgRef = created.media.find((m) => m.url.endsWith('.svg'))!;
    expect(previewHtml).toContain(pngRef.url);

    // Serve PNG & SVG with proper security headers
    const pngRes = await app.request(pngRef.url, {}, env);
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get('Content-Type')).toBe('image/png');
    expect(pngRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const svgRes = await app.request(svgRef.url, {}, env);
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get('Content-Security-Policy')).toBe('sandbox');

    // Promote unlisted -> published via PATCH
    const patchRes = await app.request(
      `/api/posts/${created.id}`,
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
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { visibility: string; url: string | null };
    expect(patched.visibility).toBe('published');
    expect(patched.url).toBe(`http://localhost/${created.slug}`);

    // Replace post with only 1 image via PUT -> old orphaned image is removed from R2
    const putForm = new FormData();
    putForm.set('markdown', '# Photo Post\n\n![Photo](assets/pic.png)');
    putForm.set('assets/pic.png', new File([pngBytes], 'pic.png', { type: 'image/png' }));
    const putRes = await app.request(
      `/api/posts/${created.slug}`,
      {
        method: 'PUT',
        headers: { Authorization: 'Bearer test-admin-secret' },
        body: putForm,
      },
      env
    );
    expect(putRes.status).toBe(200);
    expect(media.objects.size).toBe(1);

    // Delete post -> last R2 blob is cleaned up
    const delRes = await app.request(
      `/api/posts/${created.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-admin-secret' },
      },
      env
    );
    expect(delRes.status).toBe(200);
    expect(media.objects.size).toBe(0);
  });

  it('supports PUT upsert and named revocable API tokens', async () => {
    const { env } = createTestEnv();

    // Create a named API token via admin token
    const tokRes = await app.request(
      '/api/tokens',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'entries-client' }),
      },
      env
    );
    expect(tokRes.status).toBe(201);
    const { id: tokenId, token } = (await tokRes.json()) as { id: string; token: string };
    expect(token).toMatch(/^mb_/);

    // Named token cannot create more tokens or update site settings
    const forbiddenRes = await app.request(
      '/api/tokens',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'sub-token' }),
      },
      env
    );
    expect(forbiddenRes.status).toBe(403);

    // Named token CAN upsert a post via PUT
    const upsertRes = await app.request(
      '/api/posts/upserted-note',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/markdown',
        },
        body: 'Quick note created via PUT upsert.',
      },
      env
    );
    expect(upsertRes.status).toBe(201);
    const upserted = (await upsertRes.json()) as { slug: string; kind: string };
    expect(upserted.slug).toBe('upserted-note');
    expect(upserted.kind).toBe('note');

    // Revoke token -> subsequent requests fail with 401
    const revokeRes = await app.request(
      `/api/tokens/${tokenId}`,
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-admin-secret' },
      },
      env
    );
    expect(revokeRes.status).toBe(200);

    const rejectedRes = await app.request(
      '/api/posts',
      { headers: { Authorization: `Bearer ${token}` } },
      env
    );
    expect(rejectedRes.status).toBe(401);
  });

  it('supports pushing, reading, and clearing raw CSS via /api/site/css', async () => {
    const { env } = createTestEnv();

    // Issue a scoped token to verify non-admin tokens get 403 on PUT/DELETE /api/site/css
    const tokRes = await app.request(
      '/api/tokens',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'scoped' }),
      },
      env
    );
    const { token: scopedToken } = (await tokRes.json()) as { token: string };

    const rawCss = ':root { --accent: #c2410c; }\nbody { line-height: 1.75; }';

    const forbiddenPut = await app.request(
      '/api/site/css',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${scopedToken}`,
          'Content-Type': 'text/css',
        },
        body: rawCss,
      },
      env
    );
    expect(forbiddenPut.status).toBe(403);

    const putRes = await app.request(
      '/api/site/css',
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/css',
        },
        body: rawCss,
      },
      env
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as { custom_css: string };
    expect(putJson.custom_css).toBe(rawCss);

    // GET /api/site/css returns raw text/css
    const getRes = await app.request(
      '/api/site/css',
      { headers: { Authorization: `Bearer ${scopedToken}` } },
      env
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('Content-Type')).toContain('text/css');
    expect(await getRes.text()).toBe(rawCss);

    // Homepage includes the custom CSS
    const homeHtml = await (await app.request('/', {}, env)).text();
    expect(homeHtml).toContain('--accent: #c2410c');

    // DELETE /api/site/css clears it
    const delRes = await app.request(
      '/api/site/css',
      {
        method: 'DELETE',
        headers: { Authorization: 'Bearer test-admin-secret' },
      },
      env
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()) as { custom_css: string }).toMatchObject({ custom_css: '' });

    const homeAfterDel = await (await app.request('/', {}, env)).text();
    expect(homeAfterDel).not.toContain('--accent: #c2410c');
  });

  it('supports per-post custom CSS via frontmatter, multipart, and /api/posts/:idOrSlug/css without leaking to feeds', async () => {
    const { env, media } = createTestEnv();

    // Create a scoped token to verify post authors can manage per-post CSS
    const tokRes = await app.request(
      '/api/tokens',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'author-token' }),
      },
      env
    );
    const { token: scopedToken } = (await tokRes.json()) as { token: string };

    // Set site-wide CSS first to verify cascade order
    await app.request(
      '/api/site/css',
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/css',
        },
        body: ':root { --site-marker: 1; }',
      },
      env
    );

    // 1. Frontmatter css on an unlisted post (including </style escape check)
    const fmRes = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${scopedToken}`,
          'Content-Type': 'text/markdown',
        },
        body: `---
slug: art-essay
unlisted: true
css: |
  :root { --post-accent: #9f1239; }
  </style><script>alert(1)</script>
---
# Art Directed Essay

Custom styled post.`,
      },
      env
    );
    expect(fmRes.status).toBe(201);
    const fmJson = (await fmRes.json()) as { unlisted_url: string; custom_css: string };
    expect(fmJson.custom_css).toContain('--post-accent: #9f1239');

    // Unlisted preview injects post CSS after site CSS, escapes </style, and sets data-slug/data-kind
    const unlistedHtml = await (await app.request(new URL(fmJson.unlisted_url).pathname, {}, env)).text();
    expect(unlistedHtml).toContain('--post-accent: #9f1239');
    expect(unlistedHtml).toContain('data-slug="art-essay"');
    expect(unlistedHtml).toContain('data-kind="article"');
    expect(unlistedHtml).not.toContain('</style><script>');
    expect(unlistedHtml.indexOf('--site-marker: 1')).toBeLessThan(
      unlistedHtml.indexOf('--post-accent: #9f1239')
    );

    // 2. Promote to published & verify feed has data-slug/data-kind but does NOT leak per-post CSS
    await app.request(
      '/api/posts/art-essay',
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${scopedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ visibility: 'published' }),
      },
      env
    );

    const homeHtml = await (await app.request('/', {}, env)).text();
    expect(homeHtml).toContain('data-slug="art-essay"');
    expect(homeHtml).toContain('--site-marker: 1');
    expect(homeHtml).not.toContain('--post-accent: #9f1239');

    const singleHtml = await (await app.request('/art-essay', {}, env)).text();
    expect(singleHtml).toContain('--post-accent: #9f1239');

    // 3. Multipart upload with css file does NOT upload css to R2
    const mpForm = new FormData();
    mpForm.set('markdown', '---\nslug: styled-page\npage: true\n---\n# Styled Page\n\nBody');
    mpForm.set('css', new File(['body { background: #fafafa; }'], 'page.css', { type: 'text/css' }));
    const mpRes = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${scopedToken}` },
        body: mpForm,
      },
      env
    );
    expect(mpRes.status).toBe(201);
    expect(media.objects.size).toBe(0);

    // 4. PUT /api/posts/:idOrSlug/css & GET /api/posts/:idOrSlug/css & preserve on markdown-only PUT
    const putCss = await app.request(
      '/api/posts/styled-page/css',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${scopedToken}`,
          'Content-Type': 'text/css',
        },
        body: 'body { --page-custom: #0f766e; }',
      },
      env
    );
    expect(putCss.status).toBe(200);

    const getCss = await app.request(
      '/api/posts/styled-page/css',
      { headers: { Authorization: `Bearer ${scopedToken}` } },
      env
    );
    expect(getCss.status).toBe(200);
    expect(getCss.headers.get('Content-Type')).toContain('text/css');
    expect(await getCss.text()).toBe('body { --page-custom: #0f766e; }');

    // Markdown-only PUT omitting `css` preserves existing custom CSS
    const putMd = await app.request(
      '/api/posts/styled-page',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${scopedToken}`,
          'Content-Type': 'text/markdown',
        },
        body: '---\npage: true\n---\n# Styled Page\n\nUpdated body without css frontmatter.',
      },
      env
    );
    expect(putMd.status).toBe(200);
    expect(((await putMd.json()) as { custom_css: string }).custom_css).toBe(
      'body { --page-custom: #0f766e; }'
    );

    // DELETE /api/posts/:idOrSlug/css clears it, and missing posts return 404
    const delCss = await app.request(
      '/api/posts/styled-page/css',
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${scopedToken}` },
      },
      env
    );
    expect(delCss.status).toBe(200);
    expect(((await delCss.json()) as { custom_css: string }).custom_css).toBe('');

    const missingCss = await app.request(
      '/api/posts/does-not-exist/css',
      { headers: { Authorization: `Bearer ${scopedToken}` } },
      env
    );
    expect(missingCss.status).toBe(404);
  });

  it('rejects unsafe nav href schemes in PATCH /api/site', async () => {
    const { env } = createTestEnv();

    const res = await app.request(
      '/api/site',
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nav: [{ label: 'Bad', href: 'javascript:alert(1)' }],
        }),
      },
      env
    );
    expect(res.status).toBe(400);
  });

  it('retains media referenced in post custom_css across PUT updates', async () => {
    const { env, media } = createTestEnv();

    const form = new FormData();
    form.set('markdown', '# Styled\n\nBody text');
    form.set('bg.png', new File([new Uint8Array([137, 80, 78, 71])], 'bg.png', { type: 'image/png' }));

    const createRes = await app.request(
      '/api/posts',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer test-admin-secret' },
        body: form,
      },
      env
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      slug: string;
      media: { url: string }[];
    };
    expect(media.objects.size).toBe(1);
    const mediaUrl = created.media[0].url;

    // Text-only PUT that drops the markdown image but references the media URL in custom_css
    const putRes = await app.request(
      `/api/posts/${created.slug}`,
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer test-admin-secret',
          'Content-Type': 'text/markdown',
        },
        body: `---\ncss: |\n  body { background-image: url(${mediaUrl}); }\n---\n# Styled\n\nUpdated body.`,
      },
      env
    );
    expect(putRes.status).toBe(200);
    expect(media.objects.size).toBe(1);
  });

  it('respects CORS_ORIGIN allowlist on /api/* routes', async () => {
    const { env: wildcardEnv } = createTestEnv();
    const openRes = await app.request(
      '/api/health',
      { headers: { Origin: 'https://entries.example.com' } },
      wildcardEnv
    );
    expect(openRes.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const { env: restrictedEnv } = createTestEnv({
      CORS_ORIGIN: 'https://entries.example.com, https://notes.example.com',
    });
    const allowedRes = await app.request(
      '/api/health',
      { headers: { Origin: 'https://entries.example.com' } },
      restrictedEnv
    );
    expect(allowedRes.headers.get('Access-Control-Allow-Origin')).toBe('https://entries.example.com');

    const blockedRes = await app.request(
      '/api/health',
      { headers: { Origin: 'https://evil.example.com' } },
      restrictedEnv
    );
    expect(blockedRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
