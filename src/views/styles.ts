export const BASE_CSS = `
:root {
  color-scheme: dark;

  --bg: #0a0a0a;
  --surface: #141414;
  --surface-2: #1c1c1c;
  --surface-hover: #242424;
  --header-bg: rgba(10, 10, 10, 0.88);
  --code-bg: rgba(255, 255, 255, 0.05);

  --border: rgba(255, 255, 255, 0.11);
  --border-strong: rgba(255, 255, 255, 0.22);
  --dot-color: transparent;

  --fg: #fafafa;
  --muted: #a1a1aa;
  --faint: #71717a;

  --pin-red: #ffffff;
  --pin-red-bright: #ffffff;
  --pin-red-solid: #e4e4e7;
  --heading-accent: var(--fg);

  --pin-surface: var(--surface);
  --pin-border: var(--border-strong);
  --pin-pill-bg: rgba(255, 255, 255, 0.06);
  --pin-pill-bg-hover: rgba(255, 255, 255, 0.12);
  --pin-pill-border: var(--border);
  --pin-pill-border-hover: var(--border-strong);

  --accent: #ffffff;
  --accent-ink: #0a0a0a;
  --accent-hover: #e4e4e7;
  --link: #fafafa;
  --selection-bg: rgba(255, 255, 255, 0.20);
  --focus-ring: rgba(255, 255, 255, 0.50);

  --banner-bg: rgba(255, 255, 255, 0.06);
  --banner-fg: #fafafa;
  --banner-border: rgba(255, 255, 255, 0.22);
  --danger: #fca5a5;
  --danger-bg: rgba(239, 68, 68, 0.12);
  --danger-border: rgba(239, 68, 68, 0.32);

  --btn-highlight: rgba(255, 255, 255, 0.10);
  --btn-edge: #000000;
  --btn-shadow: rgba(0, 0, 0, 0.35);
  --btn-press-inset: rgba(0, 0, 0, 0.45);

  --font-serif: "Instrument Serif", Georgia, "Times New Roman", serif;
  --font-brand: "Instrument Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-sans: "Instrument Sans", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  --max-width: 66ch;
  --radius: 8px;
  --radius-sm: 6px;
}

@media (prefers-color-scheme: light) {
  :root {
    color-scheme: light;

    --bg: #ffffff;
    --surface: #f5f5f5;
    --surface-2: #eaeaea;
    --surface-hover: #e4e4e7;
    --header-bg: rgba(255, 255, 255, 0.90);
    --code-bg: rgba(0, 0, 0, 0.045);

    --border: rgba(0, 0, 0, 0.10);
    --border-strong: rgba(0, 0, 0, 0.22);
    --dot-color: transparent;

    --fg: #0a0a0a;
    --muted: #52525b;
    --faint: #71717a;

    --pin-red: #0a0a0a;
    --pin-red-bright: #0a0a0a;
    --pin-red-solid: #27272a;
    --heading-accent: var(--fg);

    --pin-surface: var(--surface);
    --pin-border: var(--border-strong);
    --pin-pill-bg: rgba(0, 0, 0, 0.04);
    --pin-pill-bg-hover: rgba(0, 0, 0, 0.08);
    --pin-pill-border: var(--border);
    --pin-pill-border-hover: var(--border-strong);

    --accent: #0a0a0a;
    --accent-ink: #ffffff;
    --accent-hover: #27272a;
    --link: #0a0a0a;
    --selection-bg: rgba(0, 0, 0, 0.12);
    --focus-ring: rgba(0, 0, 0, 0.45);

    --banner-bg: rgba(0, 0, 0, 0.04);
    --banner-fg: #0a0a0a;
    --banner-border: rgba(0, 0, 0, 0.18);
    --danger: #b91c1c;
    --danger-bg: rgba(220, 38, 38, 0.08);
    --danger-border: rgba(220, 38, 38, 0.28);

    --btn-highlight: rgba(255, 255, 255, 0.65);
    --btn-edge: rgba(0, 0, 0, 0.22);
    --btn-shadow: rgba(0, 0, 0, 0.10);
    --btn-press-inset: rgba(0, 0, 0, 0.14);
  }
}

*, *::before, *::after {
  box-sizing: border-box;
}

html {
  font-size: 100%;
  -webkit-text-size-adjust: 100%;
}

::selection {
  background: var(--selection-bg);
  color: var(--fg);
}

:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

body {
  margin: 0;
  padding: 2.25rem 1.25rem 4rem;
  background-color: var(--bg);
  color: var(--fg);
  font-family: var(--font-sans);
  font-size: 1.03rem;
  line-height: 1.65;
  -webkit-font-smoothing: antialiased;
}

.container {
  max-width: var(--max-width);
  margin: 0 auto;
}

a {
  color: var(--link);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  transition: color 140ms ease;
}

a:hover {
  color: var(--pin-red);
}

header.site-header {
  margin-bottom: 2.5rem;
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--border);
}

.site-title {
  margin: 0;
  font-family: var(--font-brand);
  font-size: 1.2rem;
  font-weight: 500;
  letter-spacing: -0.02em;
}

.site-title a {
  color: var(--fg);
  text-decoration: none;
}

.site-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
}

.site-mark {
  display: inline-flex;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  overflow: hidden;
  border: 1px solid var(--border-strong);
  background: #0a0a0a;
  flex-shrink: 0;
}

.site-description {
  margin: 0.4rem 0 0.9rem;
  color: var(--muted);
  font-size: 0.94rem;
}

nav.site-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 1.05rem;
  font-family: var(--font-brand);
  font-size: 0.84rem;
}

nav.site-nav a {
  color: var(--muted);
  text-decoration: none;
}

nav.site-nav a:hover,
nav.site-nav a[aria-current="page"] {
  color: var(--fg);
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-decoration-color: var(--pin-red);
  text-underline-offset: 4px;
}

main {
  min-height: 50vh;
}

main > h2 {
  margin: 0 0 1.25rem;
  font-family: var(--font-serif);
  font-weight: 500;
  font-size: clamp(1.55rem, 3vw, 2rem);
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.unlisted-banner {
  background: var(--banner-bg);
  color: var(--banner-fg);
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
  margin-bottom: 1.5rem;
  border: 1px solid var(--banner-border);
}

.feed-list {
  display: flex;
  flex-direction: column;
  gap: 2rem;
}

.feed-item {
  padding-bottom: 1.75rem;
  border-bottom: 1px solid var(--border);
}

.feed-item:last-child {
  border-bottom: none;
}

.feed-item-title {
  margin: 0 0 0.35rem;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: 1.75rem;
  line-height: 1.2;
  letter-spacing: -0.01em;
}

.feed-item-title a {
  color: var(--fg);
  text-decoration: none;
}

.feed-item-title a:hover {
  color: var(--pin-red);
  text-decoration: underline;
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}

.feed-item-summary {
  margin: 0.45rem 0 0;
  color: var(--muted);
}

.note-card {
  padding: 1rem 1.15rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  transition: border-color 140ms ease, background-color 140ms ease;
}

.note-card:hover {
  border-color: var(--pin-border);
}

.post-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.8rem;
  font-family: var(--font-brand);
  font-size: 0.78rem;
  color: var(--faint);
}

.post-meta time {
  font-variant-numeric: tabular-nums;
}

.post-meta a {
  color: var(--muted);
}

.post-meta a:hover {
  color: var(--pin-red);
}

.tag-list {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.tag {
  display: inline-block;
  padding: 0.12rem 0.55rem;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-family: var(--font-brand);
  font-size: 0.75rem;
  color: var(--muted);
  text-decoration: none;
  transition: color 140ms ease, border-color 140ms ease, background-color 140ms ease;
}

.tag:hover {
  color: var(--pin-red-bright);
  background: var(--pin-pill-bg-hover);
  border-color: var(--pin-pill-border-hover);
}

article.post-single h1.post-title {
  margin: 0 0 0.55rem;
  font-family: var(--font-serif);
  font-weight: 400;
  font-size: clamp(2.15rem, 4.4vw, 2.95rem);
  line-height: 1.18;
  letter-spacing: -0.025em;
}

article.post-single h1.post-title em,
.feed-item-title em,
main > h2 em {
  color: var(--pin-red);
}

article.post-single .post-meta {
  margin-bottom: 1.75rem;
}

.prose > :first-child {
  margin-top: 0;
}

.prose h1, .prose h2 {
  font-family: var(--font-serif);
  font-weight: 500;
  letter-spacing: -0.02em;
}

.prose h1, .prose h2, .prose h3, .prose h4 {
  margin-top: 1.85rem;
  margin-bottom: 0.6rem;
  line-height: 1.28;
}

.prose h3, .prose h4 {
  letter-spacing: -0.01em;
}

.prose p, .prose ul, .prose ol, .prose blockquote, .prose pre, .prose table, .prose details {
  margin: 0 0 1.15rem;
}

.prose blockquote {
  margin-left: 0;
  padding-left: 1rem;
  border-left: 2px solid var(--pin-red);
  font-family: var(--font-serif);
  font-style: italic;
  color: var(--muted);
}

.prose code {
  font-family: var(--font-mono);
  font-size: 0.86em;
  background: var(--code-bg);
  padding: 0.15em 0.35em;
  border-radius: 4px;
}

.prose pre {
  background: var(--surface);
  padding: 0.9rem 1rem;
  border-radius: var(--radius-sm);
  overflow-x: auto;
  border: 1px solid var(--border);
  line-height: 1.5;
}

.prose pre code {
  background: none;
  padding: 0;
  font-size: 0.85rem;
}

.prose img, .prose video {
  max-width: 100%;
  height: auto;
  border-radius: var(--radius-sm);
  display: block;
  margin: 1rem 0;
}

.prose figure {
  margin: 1.25rem 0;
}

.prose figcaption {
  font-size: 0.85rem;
  color: var(--muted);
  margin-top: 0.35rem;
}

.prose table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92rem;
}

.prose th, .prose td {
  border: 1px solid var(--border);
  padding: 0.45rem 0.65rem;
  text-align: left;
}

.prose th {
  background: var(--surface);
  font-family: var(--font-brand);
  font-size: 0.82rem;
}

.prose hr {
  border: none;
  border-top: 1px solid var(--border);
  margin: 2rem 0;
}

.prose .footnotes {
  margin-top: 2.5rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border);
  font-size: 0.9rem;
  color: var(--muted);
}

.pagination {
  display: flex;
  justify-content: space-between;
  margin-top: 2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border);
  font-family: var(--font-brand);
  font-size: 0.85rem;
}

.archive-year {
  margin: 1.75rem 0 0.6rem;
  font-family: var(--font-brand);
  font-size: 0.9rem;
  letter-spacing: 0.06em;
  color: var(--pin-red);
}

.archive-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.archive-list li {
  display: flex;
  gap: 0.9rem;
  padding: 0.38rem 0;
  align-items: baseline;
}

.archive-date {
  font-family: var(--font-mono);
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  color: var(--faint);
  flex-shrink: 0;
}

form.search-form {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
}

input[type="text"],
input[type="password"],
input[type="search"],
textarea {
  width: 100%;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--fg);
  caret-color: var(--pin-red);
  font-family: inherit;
  font-size: 0.95rem;
}

input[type="text"]:focus,
input[type="password"]:focus,
input[type="search"]:focus,
textarea:focus {
  border-color: var(--pin-red);
}

textarea {
  font-family: var(--font-mono);
  font-size: 0.88rem;
}

button, .btn {
  display: inline-block;
  padding: 0.5rem 0.9rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--fg);
  font-family: var(--font-brand);
  font-size: 0.84rem;
  cursor: pointer;
  text-decoration: none;
  box-shadow:
    inset 0 1px 0 var(--btn-highlight),
    0 2px 0 var(--btn-edge),
    0 3px 5px var(--btn-shadow);
  transition: transform 90ms ease, box-shadow 90ms ease, background-color 140ms ease, border-color 140ms ease;
}

button:hover, .btn:hover {
  background: var(--surface-hover);
}

button:active, .btn:active {
  transform: translateY(2px);
  box-shadow:
    inset 0 1px 2px var(--btn-press-inset),
    0 0 0 var(--btn-edge);
}

button.primary, .btn.primary {
  background: var(--accent);
  border-color: var(--border-strong);
  color: var(--accent-ink);
  font-weight: 500;
}

button.primary:hover, .btn.primary:hover {
  background: var(--accent-hover);
}

button.danger {
  background: var(--danger-bg);
  border-color: var(--danger-border);
  color: var(--danger);
}

footer.site-footer {
  margin-top: 3.5rem;
  padding-top: 1.25rem;
  border-top: 1px solid var(--border);
  font-family: var(--font-brand);
  font-size: 0.8rem;
  color: var(--faint);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem 1rem;
}

/* Admin table & panels */
.admin-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1.5rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--border);
  font-family: var(--font-brand);
  font-size: 0.84rem;
}

.admin-nav a {
  color: var(--muted);
  text-decoration: none;
}

.admin-nav a:hover,
.admin-nav a[aria-current="page"] {
  color: var(--fg);
  text-decoration: underline;
  text-decoration-thickness: 2px;
  text-decoration-color: var(--pin-red);
  text-underline-offset: 4px;
}

.admin-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
}

.admin-table th, .admin-table td {
  border-bottom: 1px solid var(--border);
  padding: 0.6rem 0.45rem;
  text-align: left;
  vertical-align: middle;
}

.badge {
  display: inline-block;
  padding: 0.12rem 0.48rem;
  border-radius: 4px;
  font-family: var(--font-brand);
  font-size: 0.75rem;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--muted);
}

.field {
  margin-bottom: 1rem;
}

.field label {
  display: block;
  font-family: var(--font-brand);
  font-size: 0.82rem;
  font-weight: 500;
  margin-bottom: 0.35rem;
  color: var(--muted);
}

.alert {
  padding: 0.75rem 1rem;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border-strong);
  margin-bottom: 1.25rem;
}

/* highlight.js dark-first token theme */
.hljs-comment, .hljs-quote { color: #8e8e98; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-subst { color: #f25555; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable { color: #93c5fd; }
.hljs-string, .hljs-doctag { color: #a7f3d0; }
.hljs-title, .hljs-section, .hljs-selector-id { color: #c4b5fd; font-weight: 600; }
.hljs-type, .hljs-class .hljs-title { color: #fbbf24; }
.hljs-attr, .hljs-attribute, .hljs-name { color: #34d399; }

@media (prefers-color-scheme: light) {
  .hljs-comment, .hljs-quote { color: #6b7280; }
  .hljs-keyword, .hljs-selector-tag, .hljs-subst { color: #b42326; }
  .hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable { color: #1d4ed8; }
  .hljs-string, .hljs-doctag { color: #047857; }
  .hljs-title, .hljs-section, .hljs-selector-id { color: #6d28d9; }
  .hljs-type, .hljs-class .hljs-title { color: #b45309; }
  .hljs-attr, .hljs-attribute, .hljs-name { color: #047857; }
}
`;

export function sanitizeCustomCss(css: string): string {
  // Prevent breaking out of <style> element
  return css.replace(/<\/style/gi, '<\\/style');
}
