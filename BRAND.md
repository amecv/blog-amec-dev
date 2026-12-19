# Pushpin Brand Guidelines

> **Pin what matters. Own your Markdown.**

Pushpin is an API-first, minimal Markdown blogging platform and terminal toolkit built on plain files, clean HTTP primitives, and zero editorial bloat. Its visual identity pairs a calm, obsidian-dark reading canvas with crisp hairline geometry, warm editorial serif titles, tactile pixel-monospace chrome, and disciplined **Pushpin Red** accents inspired by `📌`.

---

## 1. Brand Overview & Philosophy

### Naming & Casing

| Context | Form | Example |
| :--- | :--- | :--- |
| Prose, headings, documentation | **Pushpin** (single word, capital `P`) | *"Publish to Pushpin with a single `POST`."* |
| Wordmark, CLI binary, TUI header | **`pushpin`** (lowercase, pixel-monospace) | `📌 pushpin` / `./cli/pushpin` |

### Core Design Principles

1. **File Over App:** Content lives as plain Markdown and local assets. The interface frames the writing without competing with it.
2. **Obsidian First:** Dark mode (`#0a0a0b`) is the canonical brand expression. Neutrals carry roughly 90% of every screen so writing breathes and accents retain signal value.
3. **Editorial Meets Tactile Hardware:** Display typography uses a warm, high-craft serif (`Fraunces`) to honor long-form reading, while navigation, badges, and controls use pixel-monospace (`Departure Mono`) and physical keycap depth to evoke fast, local-first tooling.
4. **Restrained Signal Red:** Like a red pushpin on a dark corkboard, **Pushpin Red** (`#f25555`) marks focal emphasis, active tabs, and pinned metadata—never large background floods.

---

## 2. Logo, Mark & Emoji Usage

### Primary Icon Mark (`15×15` Pixel Pushpin Tile)

The primary icon mark is a `15×15` crisp pixel-art SVG (`shape-rendering="crispEdges"`) served at `/icon.svg` (and `/favicon.ico` redirect) on `#0a0a0b` with a `1px solid rgba(255, 255, 255, 0.18)` border and `5px` border radius (`24×24px` in headers):

1. **Pixel Pushpin Icon (Primary):** A minimalist upright pixel pushpin—`#f25555` crimson cap and `#ededef` steel needle—centered on the `#0a0a0b` tile. Directly anchors the `📌` motif without relying on platform-dependent emoji rendering in favicons or SVG assets.
2. **Monogram (`p.`) (Optional Compact Alternative):** A crisp `#ededef` pixelated lowercase `p` followed by a `2×2` `#f25555` square period, kept as an alternative for ultra-compact monogram contexts.

### Wordmark

- Set **`pushpin`** in `Departure Mono` (fallback `Geist Mono`), lowercase, `font-weight: 400`, `letter-spacing: -0.02em` at `1.05rem` in standard headers.
- For hero or standalone app-bar treatments, use `28px` bold with a subtle 3-step pixel-extruded shadow (`-2px 2px`, `-3px 3px`, `-4px 4px` mixing `--bg` and `20%` `--text`) that flattens on press (`translate(-2px, 2px)`).

### Pushpin Emoji (`📌`)

- **Approved uses:** Terminal TUI headers (`📌 pushpin`), `README.md` headings, CLI output, and casual web chrome.
- **Rules:** Render natively without CSS drop shadows, filters, rotation hacks, or skewing. Never pair `📌` with a full-bleed red background where the pin head disappears.

### Clear Space & Restrictions

- Maintain clear space around the icon mark and lockup equal to at least **25% of the mark's height** on all sides.
- Do **not** stretch, skew, add drop shadows, apply gradients, add neon outer glows, or place the mark over busy photography or low-contrast surfaces.

---

## 3. Color System (Dark-First)

### Backgrounds & Surfaces

| Token | Value | Role |
| :--- | :--- | :--- |
| `--bg` | `#0a0a0b` | Primary page and app canvas |
| `--surface` | `#111113` | Note cards, callouts, alternating sections |
| `--surface-2` | `#18181b` | Secondary buttons, tag chips, icon tiles, active segments |
| `--surface-hover` | `#1f1f24` | Interactive hover surface |
| `--header-bg` | `rgba(10, 10, 11, 0.85)` | Sticky header (`backdrop-filter: blur(12px)`) |
| `--code-bg` | `rgba(255, 255, 255, 0.035)` | Inline `code` and fenced code blocks |
| `--scrollbar` | `#2c2c33` | Custom scrollbar thumb |

### Borders & Texture

| Token | Value | Role |
| :--- | :--- | :--- |
| `--border` | `rgba(255, 255, 255, 0.08)` | Default `1px` hairlines, card outlines, section dividers |
| `--border-strong` | `rgba(255, 255, 255, 0.18)` | Buttons, framed previews, pills, hover borders |
| `--dot-color` | `rgba(255, 255, 255, 0.11)` | Subtle `24px × 24px` (`1px`) radial dot grid |

### Typography Neutrals

| Token | Value | Role |
| :--- | :--- | :--- |
| `--text` | `#ededef` | Headings, article titles, active nav (avoids pure `#ffffff` glare) |
| `--text-muted` | `#94949e` | Descriptions, secondary nav, feed summaries |
| `--text-faint` | `#858592` | Dates, view counts, archive timestamps, placeholders (`4.87:1` on `--surface-2`) |

### Pushpin Red Accent Scale

Pushpin Red is calibrated for crisp legibility on `#0a0a0b` and `#111113` without harsh `#ff0000` vibration:

| Token | Value | Contrast | Role |
| :--- | :--- | :--- | :--- |
| `--heading-accent` / `--pin-red` | `#f25555` | `5.85:1` on `#0a0a0b`<br>`5.57:1` on `#111113` | Italic display emphasis (`em`), section kickers, active tab indicator, mark head/dot, callout left bar, input `caret-color`, link hover |
| `--pin-red-bright` | `#ff7575` | `7.40:1` on `#0a0a0b` | Interactive hover highlights and focus emphasis |
| `--pin-red-solid` | `#c93235` | `5.03:1` with `#fafafa` text<br>`5.25:1` on `#ffffff` | Solid red fills with `#fafafa` text (active filter pills, compact badges) and light-mode primary red accent |

#### Derived `color-mix()` Tints

Keep tinted surfaces restrained by mixing `--pin-red` (`#f25555`) into neutral tokens:

- **Hero radial ambient glow:** `color-mix(in srgb, var(--pin-red) 12%, transparent)`
- **Highlighted card surface:** `color-mix(in srgb, var(--pin-red) 6%, var(--surface))` (hover: `10%` mixed with `--surface-hover`)
- **Highlighted card border:** `color-mix(in srgb, var(--pin-red) 22%, var(--border))` (hover: `36%` mixed with `--border-strong`)
- **Action & tag pill tint:**
  - Text: `color-mix(in srgb, var(--pin-red) 70%, var(--text-muted))` (hover: `var(--pin-red)`)
  - Background: `color-mix(in srgb, var(--pin-red) 10%, var(--surface))` (hover: `18%`)
  - Border: `color-mix(in srgb, var(--pin-red) 24%, var(--border))` (hover: `44%`)
- **Callout / manifesto left bar:** `2px solid var(--pin-red)`

### Monochrome CTAs, Links & Selection

Keep primary action buttons high-contrast monochrome white-on-obsidian so Pushpin Red remains rare and intentional:

| Token | Value | Role |
| :--- | :--- | :--- |
| `--accent` | `#f4f4f5` | Primary CTA fill (`Open`, `Publish`, `Save`) |
| `--accent-ink` | `#0a0a0b` | Text inside primary CTA buttons |
| `--link` | `#93c5fd` | Inline prose links (`text-underline-offset: 3px`); transitions to `#f25555` on hover |
| `--selection-bg` | `rgba(242, 85, 85, 0.24)` | Text selection highlight (keeps `--text: #ededef` foreground) |
| `--focus-ring` | `rgba(255, 255, 255, 0.35)` | `2px solid` keyboard focus outline with `2px` offset |

### Semantic Status & Destructive Separation

> [!IMPORTANT]
> Because Pushpin Red is the brand accent, **destructive actions must never rely on red color alone**. Always pair danger styling with explicit action labels (`Delete`, `Revoke`), confirmation prompts or double-press guards, and a distinct translucent danger treatment.

| State | Foreground | Background | Border |
| :--- | :--- | :--- | :--- |
| **Destructive / Error** | `--danger: #fca5a5` | `--danger-bg: rgba(239, 68, 68, 0.12)` | `--danger-border: rgba(239, 68, 68, 0.32)` |
| **Published / Connected** | `#34d399` | `rgba(52, 211, 153, 0.10)` | `rgba(52, 211, 153, 0.28)` |
| **Unlisted / Draft Banner** | `#fbbf24` | `rgba(251, 191, 36, 0.08)` | `rgba(251, 191, 36, 0.26)` |

Warm amber (`#fbbf24`) keeps `.unlisted-banner` warnings unmistakably separate from Pushpin Red brand highlights.

### Syntax Highlighting Tokens

| Token | Value | Scope |
| :--- | :--- | :--- |
| `--syntax-strong` | `#fafafa` | Bold tokens, titles |
| `--syntax-code` | `#c4b5fd` | Inline code, attributes |
| `--syntax-keyword` | `#93c5fd` | Keywords, numbers, literals |
| `--syntax-string` | `#a7f3d0` | Strings, property names |
| `--syntax-comment` | `#8e8e98` | Comments, quotes (italic) |

### Optional Light Mode Pair (`[data-scheme='light']`)

Dark mode is canonical, but readers or embeds supporting `prefers-color-scheme: light` should use these paired tokens:

| Token | Dark (Default) | Light (Fallback) |
| :--- | :--- | :--- |
| `--bg` | `#0a0a0b` | `#fafafa` |
| `--surface` | `#111113` | `#f4f4f5` |
| `--surface-2` | `#18181b` | `#e4e4e7` |
| `--text` | `#ededef` | `#111113` |
| `--text-muted` | `#94949e` | `#52525b` |
| `--text-faint` | `#858592` | `#62626c` |
| `--border` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.09)` |
| `--heading-accent` | `#f25555` | `#b42326` |
| `--banner-fg` | `#fbbf24` | `#92400e` |
| `--accent` | `#f4f4f5` | `#111113` |
| `--accent-ink` | `#0a0a0b` | `#fafafa` |

---

## 4. Typography System

### Four-Voice Pairing

| Role | Stack |
| :--- | :--- |
| `--font-serif` | `'Fraunces', Georgia, 'Iowan Old Style', serif` |
| `--font-brand` | `'Departure Mono', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace` |
| `--font-sans` | `'Geist', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` |
| `--font-mono` | `'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace` |

> [!NOTE]
> For offline or zero-external-request deployments of Pushpin, system fallbacks (`Iowan Old Style`, `system-ui`, `ui-monospace`) preserve the editorial-versus-monospace contrast without external font requests. Self-hosting `Departure Mono`, `Geist`, `Geist Mono`, and `Fraunces` (`.woff2`) is preferred when web fonts are enabled.

### Type Scale

| Element | Family | Size | Weight | Line Height | Tracking / Style |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero `h1`** | `--font-serif` | `clamp(2.25rem, 5.2vw, 3.6rem)` | `500` | `1.10` | `-0.025em`, `opsz: 72`; `em` in `#f25555` |
| **Article `h1.post-title`** | `--font-serif` | `clamp(1.85rem, 3.6vw, 2.55rem)` | `600` | `1.20` | `-0.02em` |
| **Section `h2`** | `--font-serif` | `clamp(1.75rem, 3.2vw, 2.35rem)` | `500` | `1.20` | `-0.02em` |
| **Card / Bento `h3`** | `--font-brand` | `1rem` | `400` | `1.35` | `-0.01em` |
| **Body Prose** | `--font-sans` | `1rem–1.05rem` (`16px–17px`) | `400` | `1.65` | Default; card body `0.875rem` / `1.5` |
| **Section Kickers** | `--font-brand` | `0.76rem` | `400` | `1.20` | `uppercase`, `0.08em`, `#f25555` |
| **Nav & Buttons** | `--font-brand` | `0.84rem` (nav) / `0.875rem` (btn) | `400` | `1.20` | `0.8rem` for `.btn-sm` |
| **Metadata, Tags, Pills** | `--font-brand` | `0.6875rem` | `400` | `1.20` | Kind labels `uppercase`, `0.04em` |
| **Code & Archive Dates** | `--font-mono` | `0.85em` (inline) / `0.82rem` (dates) | `400` | `1.50` | `tabular-nums` for dates/counts |

---

## 5. Layout, Surfaces & Component Patterns

### Measures & Rhythm

- **Reading column (`--max-width`):** `68ch` for articles, notes, archive, and search feeds.
- **Showcase / overview layouts:** `1080px` max container (`padding: 0 1.5rem`), `940px` framed previews, `720px` hero copy, `780px` FAQ/index lists.
- **Dividers:** Full-width `1px solid var(--border)` separators between major regions; alternating `--bg` and `--surface` bands on landing pages.
- **Dot-grid backdrop:** Optional subtle `24px × 24px` radial dot pattern (`radial-gradient(var(--dot-color) 1px, transparent 1px)`) behind hero headers or focused writing surfaces.

### Border Radii & Elevation

- `--radius`: `8px` (cards, note blocks, modals)
- `--radius-sm`: `6px` (buttons, inputs, code blocks, banners)
- `--panel-radius`: `10px` (framed app/browser windows)
- `999px` (tags, kind pills, status badges)
- Cards stay flat (`1px solid var(--border)`), transitioning border to `--border-strong` and background to `--surface-hover` on hover. Reserve deep drop shadows (`0 24px 60px rgba(0, 0, 0, 0.42)`) strictly for framed showcase windows.

### Tactile Keycap Buttons

Buttons and icon pills use a crisp 3D hardware bevel rather than soft blur shadows:

```css
--btn-highlight: rgba(255, 255, 255, 0.10);
--btn-edge: rgba(0, 0, 0, 0.58);
--btn-shadow: rgba(0, 0, 0, 0.34);
--btn-press-inset: rgba(0, 0, 0, 0.32);

/* Resting */
box-shadow:
  inset 0 1px 0 var(--btn-highlight),
  0 2px 0 var(--btn-edge),
  0 3px 5px var(--btn-shadow);

/* Active (:active) */
transform: translateY(2px);
box-shadow:
  inset 0 1px 2px var(--btn-press-inset),
  0 0 0 var(--btn-edge);
```

### Pushpin Blog Component Mapping

| Selector / Area | Brand Treatment |
| :--- | :--- |
| `.site-header` | Sticky blurred obsidian bar (`--header-bg`) or clean `1px solid var(--border)` bottom rule; `.site-title` in `--font-brand` with `📌` or pixel mark; active nav link underlined in `--pin-red`. |
| `.feed-item` | `1px solid var(--border)` bottom hairline; title in `--font-serif`, hovering to `--text` or subtle `--pin-red` underline; summary in `--text-muted`. |
| `.note-card` | `--surface` background, `1px solid var(--border)`, `8px` radius; pinned or featured notes adopt the subtle `6%` red surface tint and `22%` red border. |
| `.tag` | `999px` pill in `--font-brand` (`0.75rem`), `--surface-2` background, `--border` outline; hover shifts border to `color-mix(in srgb, var(--pin-red) 44%, var(--border))` and text to `--pin-red`. |
| `.unlisted-banner` | Warm amber warning (`#fbbf24` on `rgba(251, 191, 36, 0.08)`, `rgba(251, 191, 36, 0.26)` border) so unlisted previews never look like brand accents or errors. |
| `.prose blockquote` | `2px solid var(--pin-red)` left border, slightly elevated serif or muted sans copy (`--text-muted`). |
| `.archive-date` | `--font-mono` (`0.82rem`, `tabular-nums`) in `--text-faint` for scannable vertical alignment. |
| `/admin` controls | Monochrome primary buttons (`--accent` fill, `--accent-ink` text), `--surface-2` secondary buttons, explicit danger confirmation for `Delete` / `Revoke`. |

---

## 6. CLI & TUI Alignment (`cli/pushpin`)

Align `cli/internal/tui/styles.go` with the web palette by replacing blue-tinted slate surfaces (`#1E293B` / `#334155`) and rose-coral (`#FB7185`) with neutral obsidian surfaces and Pushpin Red:

| Lip Gloss Token | Dark Hex | Light Hex | Usage |
| :--- | :--- | :--- | :--- |
| `colorPinRed` | `#F25555` | `#B42326` | Active tab underline bar, selected row `▎` marker, spinner, toast progress bar |
| `colorPinRedBg` | `#C93235` | `#C93235` | Active filter pill fill paired with `#FAFAFA` bold text |
| `colorText` | `#EDEDEF` | `#111113` | `📌 pushpin` header & section titles, focused pane & modal borders, active tab label, selected row text |
| `colorMuted` | `#94949E` | `#52525B` | Inactive tabs, key hints, metadata |
| `colorSurface` | `#111113` | `#F4F4F5` | Selected row background, badges, toasts |
| `colorKeyBg` | `#18181B` | `#E4E4E7` | Keycap backgrounds (`n`, `e`, `f`, `/`) |
| `colorBorder` | `#27272A` | `#D4D4D8` | Unfocused pane borders, dividers |
| `colorEmerald` | `#34D399` | `#047857` | `● published` status, connected profile dot |
| `colorAmber` | `#FBBF24` | `#B45309` | `○ unlisted` status, blockquotes |
| `colorSky` | `#93C5FD` | `#1D4ED8` | URLs, `ART` kind pill, fenced code |
| `colorViolet` | `#C4B5FD` | `#6D28D9` | `#tag` pills, `NOTE` kind pill |
| `colorDanger` | `#FCA5A5` | `#B91C1C` | Error toasts & delete confirmations (always paired with explicit text) |

---

## 7. Voice, Tone & Guardrails

### Writing Voice

- **Direct & Utilitarian:** Explain what a feature does in one plain sentence. Prefer concrete nouns and HTTP/CLI verbs (`POST`, `pin`, `publish`, `export`) over hype.
- **No Marketing Clutter:** Avoid superlatives, exclamation marks, and vague buzzwords (*"next-gen"*, *"seamless"*, *"supercharge"*).

### Do / Don't Checklist

- **Do** let `#0a0a0b` and `#111113` neutrals dominate ~90% of the viewport.
- **Do** keep primary CTAs monochrome white-on-obsidian (`#f4f4f5` / `#0a0a0b`) and reserve `#f25555` for focal signals.
- **Do** pair destructive red states with explicit confirmation copy so they are never confused with brand accents.
- **Don't** use pure `#ff0000` on `#000000`—it vibrates visually and strains long-form reading.
- **Don't** flood full cards, navbars, or hero banners with saturated red fills.
- **Don't** add blur shadows, gradients, or neon glows to the logo mark, wordmark, or `📌`.

---

## 8. Starter CSS Token Snippet

Drop this into `custom.css` (via `./cli/pushpin css ./custom.css`) or adapt it into `src/views/styles.ts`:

```css
:root {
  color-scheme: dark;

  /* Surfaces */
  --bg: #0a0a0b;
  --surface: #111113;
  --surface-2: #18181b;
  --surface-hover: #1f1f24;
  --header-bg: rgba(10, 10, 11, 0.85);
  --code-bg: rgba(255, 255, 255, 0.035);
  --scrollbar: #2c2c33;

  /* Borders & Texture */
  --border: rgba(255, 255, 255, 0.08);
  --border-strong: rgba(255, 255, 255, 0.18);
  --dot-color: rgba(255, 255, 255, 0.11);

  /* Text */
  --fg: #ededef;
  --text: #ededef;
  --muted: #94949e;
  --text-muted: #94949e;
  --text-faint: #858592;

  /* Pushpin Red Accent */
  --pin-red: #f25555;
  --pin-red-bright: #ff7575;
  --pin-red-solid: #c93235;
  --heading-accent: var(--pin-red);

  /* Derived Tints */
  --pin-surface: color-mix(in srgb, var(--pin-red) 6%, var(--surface));
  --pin-surface-hover: color-mix(in srgb, var(--pin-red) 10%, var(--surface-hover));
  --pin-border: color-mix(in srgb, var(--pin-red) 22%, var(--border));
  --pin-border-hover: color-mix(in srgb, var(--pin-red) 36%, var(--border-strong));
  --pin-pill-bg: color-mix(in srgb, var(--pin-red) 10%, var(--surface));
  --pin-pill-border: color-mix(in srgb, var(--pin-red) 24%, var(--border));
  --pin-pill-fg: color-mix(in srgb, var(--pin-red) 70%, var(--text-muted));

  /* Actions, Links & Selection */
  --accent: #f4f4f5;
  --accent-ink: #0a0a0b;
  --accent-hover: color-mix(in srgb, #f4f4f5 90%, #ededef);
  --link: #93c5fd;
  --selection-bg: rgba(242, 85, 85, 0.24);
  --focus-ring: rgba(255, 255, 255, 0.35);

  /* Semantic Status */
  --banner-bg: rgba(251, 191, 36, 0.08);
  --banner-fg: #fbbf24;
  --banner-border: rgba(251, 191, 36, 0.26);
  --danger: #fca5a5;
  --danger-bg: rgba(239, 68, 68, 0.12);
  --danger-border: rgba(239, 68, 68, 0.32);

  /* Tactile Button Lighting */
  --btn-highlight: rgba(255, 255, 255, 0.10);
  --btn-edge: rgba(0, 0, 0, 0.58);
  --btn-shadow: rgba(0, 0, 0, 0.34);
  --btn-press-inset: rgba(0, 0, 0, 0.32);

  /* Typography */
  --font-serif: 'Fraunces', Georgia, 'Iowan Old Style', serif;
  --font-brand: 'Departure Mono', 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
  --font-sans: 'Geist', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --font-mono: 'Geist Mono', ui-monospace, SFMono-Regular, Menlo, monospace;

  /* Geometry */
  --max-width: 68ch;
  --radius: 8px;
  --radius-sm: 6px;
  --panel-radius: 10px;
}

::selection {
  background: var(--selection-bg);
  color: var(--text);
}

:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
```
