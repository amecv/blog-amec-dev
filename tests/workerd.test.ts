import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorkerdHarness, WorkerdTestHarness } from './helpers/workerd-env';

describe('workerd runtime integration', () => {
  let harness: WorkerdTestHarness;

  beforeAll(async () => {
    harness = await createWorkerdHarness();
  }, 20000);

  afterAll(async () => {
    await harness?.dispose();
  });

  it('responds to /api/health inside workerd', async () => {
    const res = await harness.fetch('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('publishes multipart post with R2 media, indexes in real FTS5, and cleans up on delete', async () => {
    const form = new FormData();
    form.set(
      'markdown',
      `---
title: Workerd Integration Post
tags: [cloudflare, sqlite]
---
Hello from real **workerd** with an image:

![Diagram](./assets/diagram.png)
`
    );
    form.set(
      'assets/diagram.png',
      new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'diagram.png', {
        type: 'image/png',
      })
    );

    const createRes = await harness.fetch('/api/posts', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-admin-secret' },
      body: form,
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      id: string;
      slug: string;
      media: { url: string }[];
    };
    expect(created.slug).toBe('workerd-integration-post');
    expect(created.media).toHaveLength(1);

    // Media is served from real R2
    const mediaRes = await harness.fetch(created.media[0].url);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers.get('Content-Type')).toBe('image/png');

    // Real SQLite FTS5 search finds the post
    const searchRes = await harness.fetch('/search?q=workerd');
    expect(searchRes.status).toBe(200);
    const searchHtml = await searchRes.text();
    expect(searchHtml).toContain('Workerd Integration Post');

    // Deleting post removes it and cleans up R2 blob
    const delRes = await harness.fetch(`/api/posts/${created.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer test-admin-secret' },
    });
    expect(delRes.status).toBe(200);

    const mediaAfterDel = await harness.fetch(created.media[0].url);
    expect(mediaAfterDel.status).toBe(404);

    const searchAfterDel = await harness.fetch('/search?q=workerd');
    expect(await searchAfterDel.text()).not.toContain('Workerd Integration Post');
  });

  it('handles unlisted previews, promotion to published, and RSS output', async () => {
    const createRes = await harness.fetch('/api/posts?unlisted=true', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-admin-secret',
        'Content-Type': 'text/markdown',
      },
      body: '# Secret Workerd Note\n\nOnly via unlisted link.',
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      id: string;
      slug: string;
      unlisted_url: string;
    };

    const previewPath = new URL(created.unlisted_url).pathname;
    const previewRes = await harness.fetch(previewPath);
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('X-Robots-Tag')).toContain('noindex');

    const rssBefore = await (await harness.fetch('/rss.xml')).text();
    expect(rssBefore).not.toContain('Secret Workerd Note');

    // Promote to published
    const patchRes = await harness.fetch(`/api/posts/${created.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer test-admin-secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ visibility: 'published' }),
    });
    expect(patchRes.status).toBe(200);

    const rssAfter = await (await harness.fetch('/rss.xml')).text();
    expect(rssAfter).toContain('Secret Workerd Note');
  });
});
