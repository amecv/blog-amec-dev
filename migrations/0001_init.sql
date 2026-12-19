-- Sites (scoped by site_id for clean future multi-tenancy)
CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT 'My Blog',
  description TEXT NOT NULL DEFAULT '',
  author TEXT NOT NULL DEFAULT '',
  nav_json TEXT NOT NULL DEFAULT '[]',
  custom_css TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Posts (articles, untitled short notes, static pages)
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  unlisted_token TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('article', 'note', 'page')),
  visibility TEXT NOT NULL CHECK (visibility IN ('published', 'unlisted')),
  title TEXT,
  summary TEXT NOT NULL DEFAULT '',
  markdown TEXT NOT NULL,
  rendered_html TEXT NOT NULL,
  plain_text TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  published_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(site_id, slug),
  UNIQUE(site_id, unlisted_token)
);

CREATE INDEX IF NOT EXISTS idx_posts_feed
  ON posts(site_id, visibility, kind, published_at DESC);

-- Full-text search index (only populated for visibility = 'published')
CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
  post_id UNINDEXED,
  site_id UNINDEXED,
  title,
  summary,
  tags,
  plain_text,
  tokenize = 'unicode61'
);

-- Content-addressed media metadata (blobs stored in R2)
CREATE TABLE IF NOT EXISTS media (
  site_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  ext TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (site_id, sha256)
);

CREATE TABLE IF NOT EXISTS post_media (
  post_id TEXT NOT NULL,
  site_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  original_path TEXT NOT NULL,
  PRIMARY KEY (post_id, sha256, original_path)
);

CREATE INDEX IF NOT EXISTS idx_post_media_ref
  ON post_media(site_id, sha256);

-- Named, revocable API tokens (SHA-256 hashed)
CREATE TABLE IF NOT EXISTS api_tokens (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  revoked_at INTEGER
);

-- Privacy-friendly daily server-side view counts
CREATE TABLE IF NOT EXISTS page_views (
  site_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site_id, post_id, day)
);
