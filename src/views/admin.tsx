import { ApiTokenRecord, PostWithViews, Site } from '../types';
import { buildExcerpt } from '../lib/markdown';
import { formatDate, Layout } from './layout';

function AdminNav({ active }: { active: 'posts' | 'settings' | 'tokens' }) {
  return (
    <div class="admin-nav">
      <a
        href="/admin"
        aria-current={active === 'posts' ? 'page' : undefined}
        style={active === 'posts' ? 'font-weight: 700' : undefined}
      >
        Posts
      </a>
      <a
        href="/admin/settings"
        aria-current={active === 'settings' ? 'page' : undefined}
        style={active === 'settings' ? 'font-weight: 700' : undefined}
      >
        Settings &amp; CSS
      </a>
      <a
        href="/admin/tokens"
        aria-current={active === 'tokens' ? 'page' : undefined}
        style={active === 'tokens' ? 'font-weight: 700' : undefined}
      >
        API Tokens
      </a>
      <form method="post" action="/admin/logout" style="margin-left: auto">
        <button type="submit">Log out</button>
      </form>
    </div>
  );
}

export function AdminLoginPage({ site, error }: { site: Site; error?: string }) {
  return (
    <Layout site={site} pageTitle="Admin Login" noindex currentPath="/admin/login">
      <h2>Admin Login</h2>
      {error && (
        <div class="alert" style="color: var(--danger)">
          {error}
        </div>
      )}
      <form method="post" action="/admin/login" style="max-width: 24rem">
        <div class="field">
          <label for="token">Admin Token</label>
          <input id="token" name="token" type="password" required autocomplete="current-password" />
        </div>
        <button type="submit" class="primary">
          Sign in
        </button>
      </form>
    </Layout>
  );
}

export function AdminPostsPage({
  site,
  posts,
}: {
  site: Site;
  posts: PostWithViews[];
}) {
  return (
    <Layout site={site} pageTitle="Admin · Posts" noindex currentPath="/admin">
      <AdminNav active="posts" />
      <p style="color: var(--muted); font-size: 0.9rem">
        Publish or update posts via <code>POST /api/posts</code>. Manage visibility and cleanup below.
      </p>

      {posts.length === 0 ? (
        <p style="color: var(--muted)">No posts yet.</p>
      ) : (
        <table class="admin-table">
          <thead>
            <tr>
              <th>Title / Slug</th>
              <th>Type</th>
              <th>Status</th>
              <th>Views</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((post) => (
              <tr key={post.id}>
                <td>
                  {post.visibility === 'published' ? (
                    <a href={`/${post.slug}`}>
                      {post.title || buildExcerpt(post.plainText, 48) || post.slug}
                    </a>
                  ) : (
                    <a href={`/u/${post.unlistedToken}`}>
                      {post.title || buildExcerpt(post.plainText, 48) || post.slug}
                    </a>
                  )}
                  <div style="font-size: 0.78rem; color: var(--muted)">/{post.slug}</div>
                </td>
                <td>
                  <span class="badge">{post.kind}</span>
                </td>
                <td>
                  <span class="badge">{post.visibility}</span>
                </td>
                <td>{post.views}</td>
                <td style="font-size: 0.82rem; color: var(--muted)">
                  {formatDate(post.publishedAt)}
                </td>
                <td>
                  <div style="display: flex; gap: 0.4rem; flex-wrap: wrap">
                    <form method="post" action={`/admin/posts/${post.id}/visibility`}>
                      <input
                        type="hidden"
                        name="visibility"
                        value={post.visibility === 'published' ? 'unlisted' : 'published'}
                      />
                      <button type="submit">
                        {post.visibility === 'published' ? 'Unlist' : 'Publish'}
                      </button>
                    </form>
                    <form method="post" action={`/admin/posts/${post.id}/delete`}>
                      <button type="submit" class="danger">
                        Delete
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Layout>
  );
}

export function AdminSettingsPage({
  site,
  saved = false,
  error,
}: {
  site: Site;
  saved?: boolean;
  error?: string;
}) {
  return (
    <Layout site={site} pageTitle="Admin · Settings" noindex currentPath="/admin/settings">
      <AdminNav active="settings" />
      {saved && <div class="alert">Settings saved.</div>}
      {error && (
        <div class="alert" style="color: var(--danger)">
          {error}
        </div>
      )}

      <form method="post" action="/admin/settings">
        <div class="field">
          <label for="title">Site Title</label>
          <input id="title" name="title" type="text" value={site.title} required />
        </div>
        <div class="field">
          <label for="description">Description</label>
          <input id="description" name="description" type="text" value={site.description} />
        </div>
        <div class="field">
          <label for="author">Author</label>
          <input id="author" name="author" type="text" value={site.author} />
        </div>
        <div class="field">
          <label for="nav">Custom Navigation (JSON array of {`{ "label", "href" }`})</label>
          <textarea id="nav" name="nav" rows={4}>
            {JSON.stringify(site.nav, null, 2)}
          </textarea>
        </div>
        <div class="field">
          <label for="custom_css">Custom CSS</label>
          <textarea id="custom_css" name="custom_css" rows={8}>
            {site.customCss}
          </textarea>
        </div>
        <button type="submit" class="primary">
          Save settings
        </button>
      </form>
    </Layout>
  );
}

export function AdminTokensPage({
  site,
  tokens,
  createdPlaintext,
  error,
}: {
  site: Site;
  tokens: ApiTokenRecord[];
  createdPlaintext?: string;
  error?: string;
}) {
  return (
    <Layout site={site} pageTitle="Admin · API Tokens" noindex currentPath="/admin/tokens">
      <AdminNav active="tokens" />
      {createdPlaintext && (
        <div class="unlisted-banner">
          <strong>New API token (shown once):</strong>{' '}
          <code>{createdPlaintext}</code>
        </div>
      )}
      {error && (
        <div class="alert" style="color: var(--danger)">
          {error}
        </div>
      )}

      <form
        method="post"
        action="/admin/tokens"
        style="display: flex; gap: 0.5rem; margin-bottom: 1.5rem; max-width: 28rem"
      >
        <input name="name" type="text" placeholder="e.g. pushpin-laptop" required />
        <button type="submit" class="primary" style="flex-shrink: 0">
          Create token
        </button>
      </form>

      {tokens.length === 0 ? (
        <p style="color: var(--muted)">No API tokens created yet.</p>
      ) : (
        <table class="admin-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Prefix</th>
              <th>Created</th>
              <th>Last used</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {tokens.map((tok) => (
              <tr key={tok.id}>
                <td>{tok.name}</td>
                <td>
                  <code>{tok.tokenPrefix}…</code>
                </td>
                <td>{formatDate(tok.createdAt)}</td>
                <td>{tok.lastUsedAt ? formatDate(tok.lastUsedAt) : 'Never'}</td>
                <td>
                  <span class="badge">{tok.revokedAt ? 'revoked' : 'active'}</span>
                </td>
                <td>
                  {!tok.revokedAt && (
                    <form method="post" action={`/admin/tokens/${tok.id}/revoke`}>
                      <button type="submit" class="danger">
                        Revoke
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Layout>
  );
}
