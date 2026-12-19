import { Post, Site } from '../types';
import { buildExcerpt } from '../lib/markdown';
import { formatDate, Layout } from './layout';

function PostMeta({ post, showTags = true }: { post: Post; showTags?: boolean }) {
  return (
    <div class="post-meta">
      <time dateTime={new Date(post.publishedAt).toISOString()}>
        {formatDate(post.publishedAt)}
      </time>
      {post.kind === 'note' && (
        <a href={`/${post.slug}`} title="Permalink">
          #note
        </a>
      )}
      {showTags && post.tags.length > 0 && (
        <span class="tag-list">
          {post.tags.map((tag) => (
            <a key={tag} class="tag" href={`/tags/${encodeURIComponent(tag)}`}>
              #{tag}
            </a>
          ))}
        </span>
      )}
    </div>
  );
}

export function FeedPage({
  site,
  staticPages,
  posts,
  page,
  totalPages,
  heading,
  basePath,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  posts: Post[];
  page: number;
  totalPages: number;
  heading?: string;
  basePath: string;
  showBrandIcon?: boolean;
}) {
  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle={heading}
      currentPath={basePath}
      showBrandIcon={showBrandIcon}
    >
      {heading && <h2>{heading}</h2>}
      {posts.length === 0 ? (
        <p style="color: var(--muted)">No posts yet.</p>
      ) : (
        <div class="feed-list">
          {posts.map((post) =>
            post.kind === 'note' ? (
              <article key={post.id} class="feed-item" data-slug={post.slug} data-kind={post.kind}>
                <div class="note-card">
                  <div class="prose" dangerouslySetInnerHTML={{ __html: post.renderedHtml }} />
                  <div style="margin-top: 0.75rem">
                    <PostMeta post={post} />
                  </div>
                </div>
              </article>
            ) : (
              <article key={post.id} class="feed-item" data-slug={post.slug} data-kind={post.kind}>
                <h2 class="feed-item-title">
                  <a href={`/${post.slug}`}>{post.title || post.slug}</a>
                </h2>
                <PostMeta post={post} />
                {(post.summary || post.plainText) && (
                  <p class="feed-item-summary">
                    {post.summary || buildExcerpt(post.plainText)}
                  </p>
                )}
              </article>
            )
          )}
        </div>
      )}

      {totalPages > 1 && (
        <nav class="pagination" aria-label="Pagination">
          <span>
            {page > 1 && (
              <a href={page === 2 ? basePath : `${basePath}?page=${page - 1}`}>← Newer</a>
            )}
          </span>
          <span>
            Page {page} of {totalPages}
          </span>
          <span>
            {page < totalPages && <a href={`${basePath}?page=${page + 1}`}>Older →</a>}
          </span>
        </nav>
      )}
    </Layout>
  );
}

export function SinglePostPage({
  site,
  staticPages,
  post,
  canonicalUrl,
  isUnlistedPreview = false,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  post: Post;
  canonicalUrl?: string;
  isUnlistedPreview?: boolean;
  showBrandIcon?: boolean;
}) {
  const title = post.title || `Note · ${formatDate(post.publishedAt)}`;
  const description = post.summary || buildExcerpt(post.plainText);

  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle={title}
      description={description}
      canonicalUrl={isUnlistedPreview ? undefined : canonicalUrl}
      ogType="article"
      noindex={isUnlistedPreview}
      currentPath={`/${post.slug}`}
      extraCss={post.customCss}
      bodySlug={post.slug}
      bodyKind={post.kind}
      showBrandIcon={showBrandIcon}
    >
      {isUnlistedPreview && (
        <div class="unlisted-banner">
          <strong>Unlisted preview</strong> — Only people with this link can view this post.
          {post.visibility === 'published' && (
            <>
              {' '}
              (Now published at <a href={`/${post.slug}`}>/{post.slug}</a>)
            </>
          )}
        </div>
      )}

      <article class="post-single">
        {post.title && <h1 class="post-title">{post.title}</h1>}
        {post.kind !== 'page' && <PostMeta post={post} />}
        <div class="prose" dangerouslySetInnerHTML={{ __html: post.renderedHtml }} />
      </article>
    </Layout>
  );
}

export function TagsIndexPage({
  site,
  staticPages,
  tags,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  tags: { tag: string; count: number }[];
  showBrandIcon?: boolean;
}) {
  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle="Tags"
      currentPath="/tags"
      showBrandIcon={showBrandIcon}
    >
      <h2>Tags</h2>
      {tags.length === 0 ? (
        <p style="color: var(--muted)">No tags yet.</p>
      ) : (
        <div class="tag-list" style="gap: 0.6rem">
          {tags.map((t) => (
            <a key={t.tag} class="tag" href={`/tags/${encodeURIComponent(t.tag)}`}>
              #{t.tag} ({t.count})
            </a>
          ))}
        </div>
      )}
    </Layout>
  );
}

export function TagDetailPage({
  site,
  staticPages,
  tag,
  posts,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  tag: string;
  posts: Post[];
  showBrandIcon?: boolean;
}) {
  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle={`#${tag}`}
      currentPath={`/tags/${tag}`}
      showBrandIcon={showBrandIcon}
    >
      <h2>#{tag}</h2>
      {posts.length === 0 ? (
        <p style="color: var(--muted)">No published posts with this tag.</p>
      ) : (
        <ul class="archive-list">
          {posts.map((post) => (
            <li key={post.id}>
              <span class="archive-date">{formatDate(post.publishedAt)}</span>
              <a href={`/${post.slug}`}>
                {post.title || buildExcerpt(post.plainText, 80) || post.slug}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}

export function ArchivePage({
  site,
  staticPages,
  posts,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  posts: Post[];
  showBrandIcon?: boolean;
}) {
  const byYear = new Map<string, Post[]>();
  for (const post of posts) {
    const year = new Date(post.publishedAt).toISOString().slice(0, 4);
    const list = byYear.get(year) ?? [];
    list.push(post);
    byYear.set(year, list);
  }

  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle="Archive"
      currentPath="/archive"
      showBrandIcon={showBrandIcon}
    >
      <h2>Archive</h2>
      {posts.length === 0 ? (
        <p style="color: var(--muted)">No published posts yet.</p>
      ) : (
        Array.from(byYear.entries()).map(([year, yearPosts]) => (
          <section key={year}>
            <h3 class="archive-year">{year}</h3>
            <ul class="archive-list">
              {yearPosts.map((post) => (
                <li key={post.id}>
                  <span class="archive-date">{formatDate(post.publishedAt)}</span>
                  <a href={`/${post.slug}`}>
                    {post.title || buildExcerpt(post.plainText, 80) || post.slug}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </Layout>
  );
}

export function SearchPage({
  site,
  staticPages,
  query,
  results,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  query: string;
  results: Post[];
  showBrandIcon?: boolean;
}) {
  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle="Search"
      currentPath="/search"
      showBrandIcon={showBrandIcon}
    >
      <h2>Search</h2>
      <form class="search-form" method="get" action="/search">
        <input
          type="search"
          name="q"
          value={query}
          placeholder="Search published posts…"
          aria-label="Search query"
        />
        <button type="submit" class="primary">
          Search
        </button>
      </form>

      {query.trim() !== '' && (
        <>
          <p style="color: var(--muted); font-size: 0.9rem">
            {results.length} {results.length === 1 ? 'result' : 'results'} for "{query}"
          </p>
          <div class="feed-list">
            {results.map((post) => (
              <article key={post.id} class="feed-item">
                <h3 class="feed-item-title">
                  <a href={`/${post.slug}`}>
                    {post.title || buildExcerpt(post.plainText, 80) || post.slug}
                  </a>
                </h3>
                <PostMeta post={post} />
                <p class="feed-item-summary">
                  {post.summary || buildExcerpt(post.plainText)}
                </p>
              </article>
            ))}
          </div>
        </>
      )}
    </Layout>
  );
}

export function NotFoundPage({
  site,
  staticPages,
  showBrandIcon = true,
}: {
  site: Site;
  staticPages: Post[];
  showBrandIcon?: boolean;
}) {
  return (
    <Layout
      site={site}
      staticPages={staticPages}
      pageTitle="Not Found"
      noindex
      showBrandIcon={showBrandIcon}
    >
      <h2>404 — Not Found</h2>
      <p style="color: var(--muted)">
        That page doesn&apos;t exist or hasn&apos;t been published yet.
      </p>
      <p>
        <a href="/">← Back home</a>
      </p>
    </Layout>
  );
}
