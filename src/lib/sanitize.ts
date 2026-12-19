import { Parser } from 'htmlparser2';

const DROP_WITH_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noscript',
  'template',
  'form',
  'textarea',
  'select',
  'button',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img', 'source', 'input']);

const ALLOWED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'blockquote',
  'pre',
  'code',
  'span',
  'a',
  'em',
  'strong',
  'del',
  's',
  'sub',
  'sup',
  'mark',
  'kbd',
  'abbr',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'figure',
  'figcaption',
  'img',
  'picture',
  'source',
  'video',
  'audio',
  'details',
  'summary',
  'section',
  'div',
  'input',
]);

const GLOBAL_ATTRS = new Set(['id', 'class', 'title', 'lang', 'dir']);

const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'rel', 'target', 'data-footnote-ref', 'data-footnote-backref', 'aria-label']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading']),
  source: new Set(['src', 'srcset', 'type', 'media']),
  video: new Set(['src', 'controls', 'poster', 'width', 'height', 'loop', 'muted', 'playsinline', 'preload']),
  audio: new Set(['src', 'controls', 'loop', 'preload']),
  th: new Set(['colspan', 'rowspan', 'align', 'scope']),
  td: new Set(['colspan', 'rowspan', 'align']),
  ol: new Set(['start', 'type', 'reversed']),
  details: new Set(['open']),
  input: new Set(['type', 'checked', 'disabled']),
  section: new Set(['data-footnotes']),
  li: new Set(['value']),
};

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function isSafeHref(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return true;
  }
  const lower = trimmed.toLowerCase().replace(/[\u0000-\u0020]+/g, '');
  return (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:')
  );
}

function isSafeSrc(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/media/')) {
    return true;
  }
  const lower = trimmed.toLowerCase().replace(/[\u0000-\u0020]+/g, '');
  return lower.startsWith('http://') || lower.startsWith('https://');
}

export function sanitizeHtml(html: string): string {
  const out: string[] = [];
  const dropStack: string[] = [];
  const openAllowedStack: string[] = [];

  const parser = new Parser(
    {
      onopentag(name, attrs) {
        const tag = name.toLowerCase();

        if (dropStack.length > 0) {
          if (!VOID_TAGS.has(tag)) {
            dropStack.push(tag);
          }
          return;
        }

        if (DROP_WITH_CONTENT_TAGS.has(tag)) {
          if (!VOID_TAGS.has(tag)) {
            dropStack.push(tag);
          }
          return;
        }

        if (!ALLOWED_TAGS.has(tag)) {
          return;
        }

        // Special guard for <input>: allow only disabled task-list checkboxes
        if (tag === 'input') {
          if ((attrs.type ?? '').toLowerCase() !== 'checkbox') {
            return;
          }
        }

        const allowedForTag = TAG_ATTRS[tag];
        const keptAttrs: string[] = [];

        for (const [rawKey, rawVal] of Object.entries(attrs)) {
          const key = rawKey.toLowerCase();
          if (key.startsWith('on') || key === 'style' || key === 'srcdoc') {
            continue;
          }
          const isAllowed = GLOBAL_ATTRS.has(key) || (allowedForTag?.has(key) ?? false);
          if (!isAllowed) continue;

          if (key === 'href') {
            if (!isSafeHref(rawVal)) continue;
          } else if (key === 'src') {
            if (!isSafeSrc(rawVal)) continue;
          } else if (key === 'srcset') {
            // Only keep srcset if every URL candidate is safe
            const parts = rawVal.split(',').map((s) => s.trim()).filter(Boolean);
            const allSafe = parts.length > 0 && parts.every((p) => isSafeSrc(p.split(/\s+/)[0] ?? ''));
            if (!allSafe) continue;
          } else if (tag === 'input' && key === 'disabled') {
            continue; // we force disabled below
          }

          if (rawVal === '' && (key === 'controls' || key === 'loop' || key === 'muted' || key === 'playsinline' || key === 'open' || key === 'checked' || key === 'reversed')) {
            keptAttrs.push(key);
          } else {
            keptAttrs.push(`${key}="${escapeAttr(rawVal)}"`);
          }
        }

        if (tag === 'input') {
          keptAttrs.push('disabled');
        }

        if (tag === 'a' && attrs.target === '_blank') {
          const hasRel = keptAttrs.some((a) => a.startsWith('rel='));
          if (!hasRel) {
            keptAttrs.push('rel="noopener noreferrer"');
          }
        }

        const attrStr = keptAttrs.length > 0 ? ` ${keptAttrs.join(' ')}` : '';
        out.push(`<${tag}${attrStr}>`);

        if (!VOID_TAGS.has(tag)) {
          openAllowedStack.push(tag);
        }
      },

      ontext(text) {
        if (dropStack.length > 0) return;
        out.push(escapeHtml(text));
      },

      onclosetag(name) {
        const tag = name.toLowerCase();
        if (dropStack.length > 0) {
          if (dropStack[dropStack.length - 1] === tag) {
            dropStack.pop();
          } else {
            const idx = dropStack.lastIndexOf(tag);
            if (idx !== -1) dropStack.splice(idx);
          }
          return;
        }

        if (!ALLOWED_TAGS.has(tag) || VOID_TAGS.has(tag)) {
          return;
        }

        const idx = openAllowedStack.lastIndexOf(tag);
        if (idx !== -1) {
          while (openAllowedStack.length > idx) {
            const popped = openAllowedStack.pop()!;
            out.push(`</${popped}>`);
          }
        }
      },
    },
    { decodeEntities: true }
  );

  parser.write(html);
  parser.end();

  while (openAllowedStack.length > 0) {
    out.push(`</${openAllowedStack.pop()!}>`);
  }

  return out.join('');
}
