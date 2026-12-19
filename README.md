# Pushpin

**An HTTP publishing endpoint for your Markdown files.** `POST` a `.md` file — along with its local images — from your notes app, editor, terminal, or `curl`, and it's live on Cloudflare Workers in milliseconds. No Git commits, no static build waits, no VPS to babysit.

Built on Cloudflare Workers, D1 (SQLite + FTS5), and R2 so you can clone, deploy to your own Cloudflare account on the free tier, and own the code and templates outright.

## Why Pushpin?

- **Atomic Markdown + local media in one `POST`:** Send raw `text/markdown` or `multipart/form-data` with relative image/audio/video paths (`./assets/photo.webp`). Pushpin uploads assets to content-addressed R2 storage and rewrites links automatically — no separate media upload step and no JSON-escaping Markdown.
- **Built as a publishing target:** Designed to receive posts from local-first notes apps (like Entries), editors, Shortcuts, scripts, CI pipelines, or AI agents using scoped, revocable Bearer tokens (`mb_...`).
- **Headless-first, zero-VPS:** Runs on Cloudflare's free tier with no Docker or server maintenance. Turn `/admin` completely off (`ADMIN_ENABLED = "false"`) and drive everything via HTTP or the optional Go CLI/TUI.
- **Articles, short notes, and static pages:** Titled articles, untitled short notes (`/notes`), and static pages (`/about`, `/now`) from the same endpoint.
- **Instant unlisted previews:** Publish with `?unlisted=true` to get an unguessable `/u/<token>` preview URL (`X-Robots-Tag: noindex`), then promote to `published` with a single `PATCH`.
- **Batteries-included reader:** Chronological feed, `/tags/:tag`, `/archive`, SQLite FTS5 `/search`, RSS (`/rss.xml`) & Atom (`/atom.xml`), privacy-friendly server-side view counts, and automatic dark/light mode.
- **Clean, hackable defaults:** Ships with a neutral black & white theme set in Instrument Serif and Instrument Sans, drop-in CSS themes in `themes/`, per-post CSS, and a 4-file JSX view layer in `src/views/`.

## Quick Start: Clone & Deploy to Cloudflare

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/amecv/pushpin)

Only Node.js and a Cloudflare account are required to deploy the blog (Go/`mise` is only needed if you want to build the optional CLI).

1. **Install dependencies and log in to Wrangler:**

   ```bash
   npm install
   npx wrangler login
   ```

2. **Create your D1 database and R2 bucket:**

   ```bash
   npx wrangler d1 create blog-db
   npx wrangler r2 bucket create blog-media
   ```

   Paste the returned `database_id` into `wrangler.toml` (replacing `00000000-0000-0000-0000-000000000000`).

3. **Set your root `ADMIN_TOKEN` secret:**

   ```bash
   openssl rand -base64 32 | npx wrangler secret put ADMIN_TOKEN
   ```

4. **Apply migrations and deploy:**

   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```

5. **Configure your site:**
   Visit `https://<your-worker>.workers.dev/admin/settings` (or call `PATCH /api/site`) to set your title, author, description, and navigation links, then attach a custom domain in Cloudflare under **Workers & Pages → Settings → Domains & Routes**.

### Configuration (`wrangler.toml`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `ADMIN_ENABLED` | `"true"` | Set to `"false"` to disable `/admin` and run in pure API + reader mode. |
| `SHOW_BRAND_ICON` | `"true"` | Set to `"false"` to hide the default pixel pushpin icon in the site header. |
| `CORS_ORIGIN` | `"*"` | Allowed origin(s) for `/api/*` CORS requests (`"*"` or a comma-separated list like `"https://app.example.com,https://notes.example.com"`). |
| `SITE_ID` | `"default"` | Site namespace key in D1/R2. Leave as `"default"` for single-blog installs. |

## Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.dev.vars` from `.dev.vars.example`:

   ```bash
   cp .dev.vars.example .dev.vars
   ```

3. Apply local D1 migrations and start the dev server:

   ```bash
   npm run db:migrate:local
   npm run dev
   ```

4. Run typecheck and tests (includes real `workerd` + D1/FTS5 + R2 integration tests):

   ```bash
   npm run typecheck
   npm test
   ```

## Publishing via `curl`

### Publish a raw Markdown article

```bash
curl -X POST http://localhost:8790/api/posts \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: text/markdown" \
  --data-binary @article.md
```

### Publish an unlisted preview with attached images

```bash
curl -X POST "http://localhost:8790/api/posts?unlisted=true" \
  -H "Authorization: Bearer dev-secret-change-me" \
  -F "markdown=@article.md" \
  -F "assets/photo.webp=@./photo.webp"
```

### Promote unlisted post to published

```bash
curl -X PATCH http://localhost:8790/api/posts/<id-or-slug> \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: application/json" \
  -d '{"visibility":"published"}'
```

### Update or upsert a post by slug

```bash
curl -X PUT http://localhost:8790/api/posts/my-slug \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: text/markdown" \
  --data-binary @article.md
```

### Delete a post

```bash
curl -X DELETE http://localhost:8790/api/posts/my-slug \
  -H "Authorization: Bearer dev-secret-change-me"
```

### Push raw custom CSS (site-wide or per post/page)

```bash
# Site-wide custom CSS
curl -X PUT http://localhost:8790/api/site/css \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: text/css" \
  --data-binary @custom.css

# Per-post or per-page custom CSS (or use frontmatter `css:`)
curl -X PUT http://localhost:8790/api/posts/my-slug/css \
  -H "Authorization: Bearer dev-secret-change-me" \
  -H "Content-Type: text/css" \
  --data-binary @post.css
```

## Customizing Your Blog

### 1. Starter CSS Themes (`themes/`)

Pushpin includes drop-in CSS themes in `themes/` (`paper.css`, `minimal.css`, `mono.css`) that override the CSS variables defined in `src/views/styles.ts`. Apply one without editing any code:

```bash
# With curl
curl -X PUT https://blog.example.com/api/site/css \
  -H "Authorization: Bearer <ADMIN_TOKEN>" \
  -H "Content-Type: text/css" \
  --data-binary @themes/paper.css

# Or with pushpin CLI
./cli/pushpin css ./themes/paper.css
```

Reset back to the default theme by sending an empty body to `PUT /api/site/css`.

### 2. Per-Post Styling

Every page sets `data-slug` and `data-kind` (`article`, `note`, or `page`) on `<body>`, and individual posts support a `css:` frontmatter field or `PUT /api/posts/:slug/css` for one-off art direction.

### 3. Editing the Base Templates (`src/views/`)

Because Pushpin is designed to be cloned and deployed directly, the view layer is a small, readable set of four files:

- `src/views/layout.tsx` — HTML `<head>`, header, navigation, and footer
- `src/views/pages.tsx` — Feed, Single Post, Notes, Archive, Tags, and Search views
- `src/views/styles.ts` — CSS design tokens (`--bg`, `--fg`, `--accent`, `--font-serif`, `--font-sans`, `--max-width`, etc.) and base styles
- `src/views/brand.tsx` — Default pixel pushpin SVG icon and `/icon.svg` favicon (or set `SHOW_BRAND_ICON = "false"` in `wrangler.toml` to hide the header icon)

Edit any of them and run `npm run deploy`.

## Entries Extension (`extensions/entries/`)

Pushpin ships with a ready-to-import [Entries Lab](https://entries.cc) extension at `extensions/entries/pushpin.entries-ext.json` so you can publish, update, promote, and remove blog posts directly from Entries.

1. Replace `"blog.example.com"` in `allowedDomains` (and `settings[0].default`) with your own blog hostname.
2. In Entries, enable **Settings → Services → Entries Lab**, then import `pushpin.entries-ext.json` under **Settings → Extensions**.
3. Toggle **Pushpin Blog** on, open its **Options**, and enter your **Blog URL** and a scoped **API Token** (`mb_...`).
4. Use `/publish` (or the Command Palette) to publish or sync the active entry — Pushpin writes `pushpin_id`, `pushpin_slug`, `pushpin_status`, and `pushpin_url` back to frontmatter so future runs update the post in place and Entries shows a custom **Pushpin** card badge with quick actions.

## Optional `/admin` Dashboard

Visit `/admin` and sign in with `ADMIN_TOKEN` to manage posts, toggle `published` / `unlisted`, edit site settings & custom CSS, or issue named revocable API tokens (`mb_...`) for day-to-day publishing.

Set `ADMIN_ENABLED = "false"` in `wrangler.toml` to disable `/admin` completely and run in pure API + reader mode.

## Optional Pushpin CLI & TUI (`cli/`)

`pushpin` is a standalone Go + Bubble Tea TUI and scriptable CLI for managing your blog from the terminal. It is completely optional — you do not need Go installed to run or deploy the Cloudflare Worker.

### Build with `mise` (or Go directly)

```bash
mise install
npm run cli:build
```

This builds a single binary at `cli/pushpin`.

### Interactive TUI

```bash
./cli/pushpin --local
```

- **Posts tab (`1`):** filter (`f`), search (`/`), write new post in `$EDITOR` (`n`), edit Markdown (`e`) or per-post CSS (`x`), toggle `published` ↔ `unlisted` (`v`), copy URL (`c`), open in browser (`o`), delete (`d`).
- **Site & CSS tab (`2`):** edit site info (`e`), edit site-wide CSS in `$EDITOR` (`c`), edit navigation JSON (`n`).
- **Tokens tab (`3`):** mint (`n`) and revoke (`d`) named API tokens.
- Press `p` anytime to cycle between configured profiles (`local`, `prod`, etc.).

### Scriptable CLI & Profiles

```bash
# Configure a production profile in ~/.config/pushpin/config.toml (mode 0600)
./cli/pushpin profile add prod --url https://blog.example.com --token-cmd "rbw get pushpin-admin"
./cli/pushpin profile use prod

# Publish Markdown (automatically bundles relative local images in multipart/form-data)
./cli/pushpin post ./article.md
./cli/pushpin post ./article.md --unlisted --css ./post.css

# Push site-wide or per-post CSS
./cli/pushpin css ./themes/paper.css
./cli/pushpin css ./about.css --post about

# List, promote, or delete posts
./cli/pushpin list
./cli/pushpin publish my-slug
./cli/pushpin delete my-slug --yes
```

## License

MIT — see [LICENSE](LICENSE).
