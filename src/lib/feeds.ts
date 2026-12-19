import { Post, Site } from '../types';
import { buildExcerpt } from './markdown';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapCdata(html: string): string {
  return `<![CDATA[${html.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

function postDisplayTitle(post: Post): string {
  if (post.title) return post.title;
  return buildExcerpt(post.plainText, 72) || `Note (${post.slug})`;
}

export function renderRssFeed(site: Site, posts: Post[], origin: string): string {
  const items = posts
    .filter((p) => p.visibility === 'published' && p.kind !== 'page')
    .map((post) => {
      const link = `${origin}/${post.slug}`;
      const title = escapeXml(postDisplayTitle(post));
      const description = escapeXml(post.summary || buildExcerpt(post.plainText));
      const pubDate = new Date(post.publishedAt).toUTCString();
      const categories = post.tags.map((t) => `<category>${escapeXml(t)}</category>`).join('');

      return `    <item>
      <title>${title}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
      <content:encoded>${wrapCdata(post.renderedHtml)}</content:encoded>
      ${categories}
    </item>`;
    })
    .join('\n');

  const lastBuild = posts[0]?.publishedAt ? new Date(posts[0].publishedAt).toUTCString() : new Date().toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(site.title)}</title>
    <link>${escapeXml(origin)}/</link>
    <description>${escapeXml(site.description || site.title)}</description>
    <atom:link href="${escapeXml(origin)}/rss.xml" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${lastBuild}</lastBuildDate>
${items}
  </channel>
</rss>`;
}

export function renderAtomFeed(site: Site, posts: Post[], origin: string): string {
  const filtered = posts.filter((p) => p.visibility === 'published' && p.kind !== 'page');
  const updated = filtered[0] ? new Date(filtered[0].updatedAt).toISOString() : new Date().toISOString();

  const entries = filtered
    .map((post) => {
      const link = `${origin}/${post.slug}`;
      const title = escapeXml(postDisplayTitle(post));
      const summary = escapeXml(post.summary || buildExcerpt(post.plainText));
      const publishedIso = new Date(post.publishedAt).toISOString();
      const updatedIso = new Date(post.updatedAt).toISOString();
      const categories = post.tags.map((t) => `<category term="${escapeXml(t)}"/>`).join('');

      return `  <entry>
    <id>${escapeXml(link)}</id>
    <title>${title}</title>
    <link href="${escapeXml(link)}" rel="alternate"/>
    <published>${publishedIso}</published>
    <updated>${updatedIso}</updated>
    <summary>${summary}</summary>
    <content type="html">${escapeXml(post.renderedHtml)}</content>
    ${categories}
  </entry>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeXml(origin)}/</id>
  <title>${escapeXml(site.title)}</title>
  <subtitle>${escapeXml(site.description)}</subtitle>
  <link href="${escapeXml(origin)}/atom.xml" rel="self"/>
  <link href="${escapeXml(origin)}/" rel="alternate"/>
  <updated>${updated}</updated>
  ${site.author ? `<author><name>${escapeXml(site.author)}</name></author>` : ''}
${entries}
</feed>`;
}
