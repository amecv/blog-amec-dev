import { describe, expect, it } from 'vitest';
import {
  extractLeadingH1,
  parseFrontmatter,
  resolvePostMetadata,
  slugify,
} from '../src/lib/frontmatter';
import { renderMarkdown } from '../src/lib/markdown';
import { sanitizeHtml } from '../src/lib/sanitize';
import { ValidationError } from '../src/types';

describe('frontmatter & metadata resolution', () => {
  it('parses YAML frontmatter and extracts leading H1 when title is absent', () => {
    const raw = `---
tags:
  - Coffee
  - Weekend
summary: Morning espresso notes
---

# Espresso Dial-In

Pull 18g in, 36g out.
`;
    const meta = resolvePostMetadata(raw, {}, 1700000000000);
    expect(meta.kind).toBe('article');
    expect(meta.visibility).toBe('published');
    expect(meta.title).toBe('Espresso Dial-In');
    expect(meta.slug).toBe('espresso-dial-in');
    expect(meta.tags).toEqual(['coffee', 'weekend']);
    expect(meta.summary).toBe('Morning espresso notes');
    expect(meta.bodyForRender.trim()).toBe('Pull 18g in, 36g out.');
  });

  it('detects untitled short notes and generates a short slug', () => {
    const raw = 'Just a quick thought while walking the dog.';
    const meta = resolvePostMetadata(raw, {}, 1700000000000);
    expect(meta.kind).toBe('note');
    expect(meta.title).toBeNull();
    expect(meta.slug).toMatch(/^[0-9a-z]{8}$/);
  });

  it('applies overrides over frontmatter without mutating raw markdown', () => {
    const raw = `---
title: Original Title
slug: original-slug
---
Body here.`;
    const meta = resolvePostMetadata(raw, {
      slug: 'custom-slug',
      unlisted: 'true',
      page: 'true',
      tags: 'meta, docs',
    });
    expect(meta.kind).toBe('page');
    expect(meta.visibility).toBe('unlisted');
    expect(meta.slug).toBe('custom-slug');
    expect(meta.slugIsExplicit).toBe(true);
    expect(meta.tags).toEqual(['meta', 'docs']);
  });

  it('rejects reserved explicit slugs and disambiguates reserved auto-derived slugs', () => {
    expect(() =>
      resolvePostMetadata('# Admin\n\nOops', { slug: 'admin' })
    ).toThrow(ValidationError);

    const auto = resolvePostMetadata('# Admin\n\nPost about admin tools.');
    expect(auto.slug).toBe('admin-post');
  });

  it('throws ValidationError on malformed YAML frontmatter', () => {
    expect(() => parseFrontmatter('---\ntitle: [unclosed\n---\nHello')).toThrow(
      ValidationError
    );
  });

  it('slugifies accented unicode strings cleanly', () => {
    expect(slugify('Café & Crème Brûlée!')).toBe('cafe-creme-brulee');
    expect(extractLeadingH1('No heading here').title).toBeNull();
  });

  it('resolves frontmatter css, override precedence, and preserves existing css on omission', () => {
    const withFmCss = resolvePostMetadata(
      '---\ntitle: Styled\ncss: "body { background: #111; }"\n---\nHello'
    );
    expect(withFmCss.customCss).toBe('body { background: #111; }');

    const withOverride = resolvePostMetadata(
      '---\ntitle: Styled\ncss: "body { background: #111; }"\n---\nHello',
      { css: 'body { background: #222; }' }
    );
    expect(withOverride.customCss).toBe('body { background: #222; }');

    const preserved = resolvePostMetadata(
      '# Styled\n\nUpdated body',
      {},
      Date.now(),
      { slug: 'styled', publishedAt: 1700000000000, customCss: 'body { color: red; }' }
    );
    expect(preserved.customCss).toBe('body { color: red; }');

    const cleared = resolvePostMetadata(
      '---\ntitle: Styled\ncss: ""\n---\nUpdated body',
      {},
      Date.now(),
      { slug: 'styled', publishedAt: 1700000000000, customCss: 'body { color: red; }' }
    );
    expect(cleared.customCss).toBe('');
  });
});

describe('markdown rendering & sanitization', () => {
  it('renders GFM tables, task lists, footnotes, and syntax-highlighted code blocks', () => {
    const md = `Here is some TypeScript[^1]:

\`\`\`ts
const answer: number = 42;
\`\`\`

- [x] Done
- [ ] Todo

| Col A | Col B |
| ----- | ----- |
| 1     | 2     |

[^1]: Footnote body.
`;
    const rendered = renderMarkdown(md);
    expect(rendered.html).toContain('class="hljs language-ts"');
    expect(rendered.html).toContain('<span class="hljs-');
    expect(rendered.html).toContain('<table>');
    expect(rendered.html).toContain('type="checkbox"');
    expect(rendered.html).toContain('disabled');
    expect(rendered.html).toContain('data-footnotes');
    expect(rendered.plainText).toContain('const answer: number = 42;');
  });

  it('rewrites relative media paths in Markdown and inline HTML', () => {
    const mediaMap = new Map<string, string>([
      ['assets/photo.webp', '/media/abc123.webp'],
      ['photo.webp', '/media/abc123.webp'],
    ]);
    const md = `![Alt](./assets/photo.webp)

<figure><img src="assets/photo.webp" alt="Caption"><figcaption>Fig 1</figcaption></figure>

See [Archive](/archive), [**bold** link](https://example.com), and [Download photo](assets/photo.webp).
`;
    const rendered = renderMarkdown(md, mediaMap);
    expect(rendered.html).toContain('src="/media/abc123.webp"');
    expect(rendered.html).toContain('<figure>');
    expect(rendered.html).toContain('<figcaption>Fig 1</figcaption>');
    expect(rendered.html).toContain('<a href="/archive">Archive</a>');
    expect(rendered.html).toContain('<a href="https://example.com"><strong>bold</strong> link</a>');
    expect(rendered.html).toContain('<a href="/media/abc123.webp">Download photo</a>');
  });

  it('strips dangerous HTML/XSS while preserving safe inline HTML like <details>', () => {
    const dirty = `
<script>alert(1)</script>
<p onclick="alert(2)">Hello</p>
<a href="javascript:alert(3)">Bad link</a>
<a href="https://example.com" target="_blank">Good link</a>
<img src="https://example.com/a.png" onerror="alert(4)">
<svg onload="alert(5)"><circle r="10"/></svg>
<details open><summary>More</summary><p>Inside details</p></details>
`;
    const clean = sanitizeHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('alert(');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('<svg');
    expect(clean).toContain('href="https://example.com"');
    expect(clean).toContain('rel="noopener noreferrer"');
    expect(clean).toContain('<details open>');
    expect(clean).toContain('<summary>More</summary>');
  });

  it('supports explicit type override via frontmatter and query overrides', () => {
    const titledNote = resolvePostMetadata('---\ntitle: Quick Thought\ntype: note\n---\nBody');
    expect(titledNote.kind).toBe('note');
    expect(titledNote.title).toBe('Quick Thought');

    const untitledArticle = resolvePostMetadata('Just text', { type: 'article' });
    expect(untitledArticle.kind).toBe('article');

    const overrideWins = resolvePostMetadata('---\ntype: note\n---\n# Now', { type: 'page' });
    expect(overrideWins.kind).toBe('page');

    expect(() => resolvePostMetadata('---\ntype: invalid\n---\nHello')).toThrow(/Invalid post type/);
  });
});
