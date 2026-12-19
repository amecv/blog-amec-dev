import { Marked, Renderer } from 'marked';
import markedFootnote from 'marked-footnote';
import hljs from 'highlight.js/lib/common';
import { Parser } from 'htmlparser2';
import { escapeHtml, sanitizeHtml } from './sanitize';

export interface RenderedMarkdown {
  html: string;
  plainText: string;
  excerpt: string;
}

export function normalizeMediaPath(rawPath: string): string {
  const cleaned = rawPath.trim().replace(/^<|>$/g, '');
  try {
    return decodeURIComponent(cleaned)
      .replace(/^\.\//, '')
      .replace(/^\/+/, '');
  } catch {
    return cleaned.replace(/^\.\//, '').replace(/^\/+/, '');
  }
}

function resolveMediaUrl(href: string, mediaMap: Map<string, string>): string | null {
  if (!href || /^(https?:|mailto:|data:|#)/i.test(href.trim())) {
    return null;
  }
  const normalized = normalizeMediaPath(href);
  if (mediaMap.has(normalized)) {
    return mediaMap.get(normalized)!;
  }
  const base = normalized.split('/').pop();
  if (base && mediaMap.has(base)) {
    return mediaMap.get(base)!;
  }
  return null;
}

function rewriteInlineHtmlMediaSrc(htmlChunk: string, mediaMap: Map<string, string>): string {
  if (mediaMap.size === 0) return htmlChunk;
  return htmlChunk.replace(
    /(<(?:img|source|video|audio)\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi,
    (full, prefix: string, quote: string, src: string) => {
      const resolved = resolveMediaUrl(src, mediaMap);
      return resolved ? `${prefix}${quote}${resolved}${quote}` : full;
    }
  );
}

function htmlToPlainText(html: string): string {
  const parts: string[] = [];
  const parser = new Parser(
    {
      ontext(text) {
        parts.push(text);
      },
      onopentag(name) {
        if (name === 'p' || name === 'br' || name === 'li' || name === 'div' || /^h[1-6]$/.test(name)) {
          parts.push(' ');
        }
      },
    },
    { decodeEntities: true }
  );
  parser.write(html);
  parser.end();
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export function buildExcerpt(plainText: string, maxLen = 180): string {
  if (plainText.length <= maxLen) return plainText;
  const sliced = plainText.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

export function renderMarkdown(
  markdownBody: string,
  mediaMap: Map<string, string> = new Map()
): RenderedMarkdown {
  const renderer = new Renderer();

  renderer.code = ({ text, lang }) => {
    const language = (lang ?? '').trim().split(/\s+/)[0].toLowerCase();
    let highlighted: string;
    let langClass = '';
    if (language && hljs.getLanguage(language)) {
      highlighted = hljs.highlight(text, { language, ignoreIllegals: true }).value;
      langClass = ` class="hljs language-${escapeHtml(language)}"`;
    } else {
      highlighted = escapeHtml(text);
      langClass = ' class="hljs"';
    }
    return `<pre><code${langClass}>${highlighted}</code></pre>\n`;
  };

  renderer.image = ({ href, title, text }) => {
    const resolved = resolveMediaUrl(href, mediaMap) ?? href;
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    const altAttr = escapeHtml(text ?? '');
    return `<img src="${escapeHtml(resolved)}" alt="${altAttr}"${titleAttr} loading="lazy">`;
  };

  renderer.link = function ({ href, title, tokens }) {
    const resolved = resolveMediaUrl(href, mediaMap) ?? href;
    const inner = this.parser.parseInline(tokens);
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return `<a href="${escapeHtml(resolved)}"${titleAttr}>${inner}</a>`;
  };

  renderer.html = ({ text }) => {
    return rewriteInlineHtmlMediaSrc(text, mediaMap);
  };

  const marked = new Marked({
    gfm: true,
    breaks: false,
    renderer,
  });
  marked.use(markedFootnote());

  const rawHtml = marked.parse(markdownBody) as string;
  const html = sanitizeHtml(rawHtml);
  const plainText = htmlToPlainText(html);
  const excerpt = buildExcerpt(plainText);

  return { html, plainText, excerpt };
}
