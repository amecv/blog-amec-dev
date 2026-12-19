import { parse as parseYaml } from 'yaml';
import { PostKind, PostVisibility, ValidationError } from '../types';
import { randomShortId } from './crypto';

export const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'u',
  'media',
  'notes',
  'tags',
  'archive',
  'search',
  'rss.xml',
  'atom.xml',
  'feed.xml',
  'robots.txt',
  'sitemap.xml',
  'icon.svg',
  'favicon.ico',
  'static',
  'assets',
]);

export interface MetadataOverrides {
  title?: string;
  slug?: string;
  tags?: string[] | string;
  summary?: string;
  date?: string | number;
  unlisted?: boolean | string;
  visibility?: string;
  type?: string;
  page?: boolean | string;
  css?: string;
}

export interface ResolvedPostMetadata {
  kind: PostKind;
  visibility: PostVisibility;
  title: string | null;
  slug: string;
  slugIsExplicit: boolean;
  tags: string[];
  summary: string;
  customCss: string;
  publishedAt: number;
  bodyForRender: string;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const EMPTY_FRONTMATTER_RE = /^---\r?\n---(?:\r?\n|$)/;

export function parseFrontmatter(raw: string): {
  data: Record<string, unknown>;
  body: string;
} {
  if (EMPTY_FRONTMATTER_RE.test(raw)) {
    return {
      data: {},
      body: raw.replace(EMPTY_FRONTMATTER_RE, ''),
    };
  }

  const match = raw.match(FRONTMATTER_RE);
  if (!match) {
    return { data: {}, body: raw };
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(match[1]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid YAML';
    throw new ValidationError(`Invalid YAML frontmatter: ${msg}`);
  }

  if (parsed !== null && parsed !== undefined && (typeof parsed !== 'object' || Array.isArray(parsed))) {
    throw new ValidationError('YAML frontmatter must be a key-value mapping');
  }

  return {
    data: (parsed as Record<string, unknown>) ?? {},
    body: raw.slice(match[0].length),
  };
}

export function slugify(input: string): string {
  const ascii = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return ascii;
}

export function extractLeadingH1(body: string): {
  title: string | null;
  bodyWithoutH1: string;
} {
  const lines = body.split(/\r?\n/);
  let firstNonEmpty = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() !== '') {
      firstNonEmpty = i;
      break;
    }
  }
  if (firstNonEmpty === -1) {
    return { title: null, bodyWithoutH1: body };
  }

  const line = lines[firstNonEmpty];
  const h1Match = line.match(/^#\s+(.+?)\s*#*\s*$/);
  if (!h1Match) {
    return { title: null, bodyWithoutH1: body };
  }

  const title = h1Match[1].trim();
  if (!title) {
    return { title: null, bodyWithoutH1: body };
  }

  const remaining = [...lines.slice(0, firstNonEmpty), ...lines.slice(firstNonEmpty + 1)];
  // Trim single blank line directly after extracted H1
  if (remaining[firstNonEmpty]?.trim() === '') {
    remaining.splice(firstNonEmpty, 1);
  }
  return { title, bodyWithoutH1: remaining.join('\n') };
}

export function normalizeTags(input: unknown): string[] {
  if (input === undefined || input === null || input === '') return [];

  let rawList: string[];
  if (Array.isArray(input)) {
    rawList = input.map((v) => String(v));
  } else if (typeof input === 'string') {
    rawList = input.split(',');
  } else {
    throw new ValidationError('tags must be an array or comma-separated string');
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const cleaned = item.trim().toLowerCase().replace(/\s+/g, '-');
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function parseBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  throw new ValidationError(`Invalid boolean value: ${String(value)}`);
}

function parseTimestamp(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Heuristic: < 1e12 is seconds, else ms
    return value < 1e12 ? Math.trunc(value * 1000) : Math.trunc(value);
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return n < 1e12 ? n * 1000 : n;
    }
    const ms = Date.parse(trimmed);
    if (!Number.isNaN(ms)) return ms;
  }
  throw new ValidationError(`Invalid date value: ${String(value)}`);
}

export function validateExplicitSlug(rawSlug: string): string {
  const cleaned = slugify(rawSlug);
  if (!cleaned) {
    throw new ValidationError('Slug must contain alphanumeric characters');
  }
  if (rawSlug.trim().toLowerCase() !== cleaned && !/^[a-z0-9-]+$/.test(rawSlug.trim().toLowerCase())) {
    throw new ValidationError('Slug may only contain lowercase letters, numbers, and hyphens');
  }
  if (RESERVED_SLUGS.has(cleaned)) {
    throw new ValidationError(`Slug "${cleaned}" is reserved`);
  }
  return cleaned;
}

function parsePostType(value: unknown): PostKind | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new ValidationError('Post "type" must be "article", "note", or "page"');
  }
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === 'article' || normalized === 'note' || normalized === 'page') {
    return normalized;
  }
  throw new ValidationError(`Invalid post type "${value}" (expected "article", "note", or "page")`);
}

export function resolvePostMetadata(
  rawMarkdown: string,
  overrides: MetadataOverrides = {},
  nowMs = Date.now(),
  existingPost?: { slug: string; publishedAt: number; customCss?: string }
): ResolvedPostMetadata {
  const { data: fm, body } = parseFrontmatter(rawMarkdown);
  const { title: h1Title, bodyWithoutH1 } = extractLeadingH1(body);

  // Title: override > frontmatter > leading H1 > null (untitled note)
  const fmTitle = typeof fm.title === 'string' && fm.title.trim() ? fm.title.trim() : null;
  const overrideTitle =
    typeof overrides.title === 'string' && overrides.title.trim() ? overrides.title.trim() : undefined;
  const title = overrideTitle !== undefined ? overrideTitle : fmTitle ?? h1Title;

  // Type override: ?type= > frontmatter type: > page flag > auto (title ? article : note)
  const explicitType = parsePostType(overrides.type) ?? parsePostType(fm.type);
  const overridePage = parseBool(overrides.page);
  const fmPage = parseBool(fm.page);
  const isPage = overridePage !== undefined ? overridePage : fmPage ?? false;

  const kind: PostKind = explicitType ?? (isPage ? 'page' : title ? 'article' : 'note');

  // Visibility: unlisted > visibility > published
  let visibility: PostVisibility = 'published';
  const overrideVis = overrides.visibility?.trim().toLowerCase();
  const overrideUnlisted = parseBool(overrides.unlisted);
  const fmVis = typeof fm.visibility === 'string' ? fm.visibility.trim().toLowerCase() : undefined;
  const fmUnlisted = parseBool(fm.unlisted);

  if (overrideUnlisted !== undefined) {
    visibility = overrideUnlisted ? 'unlisted' : 'published';
  } else if (overrideVis !== undefined) {
    if (overrideVis !== 'published' && overrideVis !== 'unlisted') {
      throw new ValidationError(`Invalid visibility "${overrides.visibility}"`);
    }
    visibility = overrideVis;
  } else if (fmUnlisted !== undefined) {
    visibility = fmUnlisted ? 'unlisted' : 'published';
  } else if (fmVis !== undefined) {
    if (fmVis !== 'published' && fmVis !== 'unlisted') {
      throw new ValidationError(`Invalid frontmatter visibility "${fm.visibility}"`);
    }
    visibility = fmVis;
  }

  // Slug: override > frontmatter > existingPost.slug > derived from title > short ID
  const overrideSlug = typeof overrides.slug === 'string' && overrides.slug.trim() ? overrides.slug.trim() : undefined;
  const fmSlug = typeof fm.slug === 'string' && fm.slug.trim() ? fm.slug.trim() : undefined;
  const explicitSlugRaw = overrideSlug ?? fmSlug;

  let slug: string;
  let slugIsExplicit = false;
  if (explicitSlugRaw !== undefined) {
    slug = validateExplicitSlug(explicitSlugRaw);
    slugIsExplicit = true;
  } else if (existingPost) {
    slug = existingPost.slug;
  } else if (title) {
    let derived = slugify(title);
    if (!derived) {
      derived = `post-${randomShortId(6)}`;
    } else if (RESERVED_SLUGS.has(derived)) {
      derived = `${derived}-post`;
    }
    slug = derived;
  } else {
    slug = randomShortId(8);
  }

  // Tags
  const tags =
    overrides.tags !== undefined
      ? normalizeTags(overrides.tags)
      : normalizeTags(fm.tags);

  // Summary
  const overrideSummary = typeof overrides.summary === 'string' ? overrides.summary.trim() : undefined;
  const fmSummary = typeof fm.summary === 'string' ? fm.summary.trim() : undefined;
  const summary = overrideSummary ?? fmSummary ?? '';

  // Custom CSS: override > frontmatter > existingPost.customCss > ''
  let customCss: string;
  if (overrides.css !== undefined) {
    customCss = overrides.css;
  } else if (fm.css !== undefined) {
    if (typeof fm.css !== 'string') {
      throw new ValidationError('Frontmatter "css" must be a string');
    }
    customCss = fm.css;
  } else {
    customCss = existingPost?.customCss ?? '';
  }

  // Published date
  const overrideDate = parseTimestamp(overrides.date);
  const fmDate = parseTimestamp(fm.date);
  const publishedAt = overrideDate ?? fmDate ?? existingPost?.publishedAt ?? nowMs;

  // Strip leading H1 only when the title came from the H1 (or matches it) so we don't duplicate H1
  const bodyForRender = h1Title && (!fmTitle && overrideTitle === undefined) ? bodyWithoutH1 : body;

  return {
    kind,
    visibility,
    title,
    slug,
    slugIsExplicit,
    tags,
    summary,
    customCss,
    publishedAt,
    bodyForRender,
  };
}
