import type { Child } from 'hono/jsx';
import { Post, PostKind, Site } from '../types';
import { PixelPinIcon } from './brand';
import { BASE_CSS, sanitizeCustomCss } from './styles';

export interface LayoutProps {
  site: Site;
  staticPages?: Post[];
  pageTitle?: string;
  description?: string;
  canonicalUrl?: string;
  ogType?: 'website' | 'article';
  noindex?: boolean;
  currentPath?: string;
  extraCss?: string;
  bodySlug?: string;
  bodyKind?: PostKind;
  showBrandIcon?: boolean;
  children: Child;
}

export function formatDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function Layout({
  site,
  staticPages = [],
  pageTitle,
  description,
  canonicalUrl,
  ogType = 'website',
  noindex = false,
  currentPath = '/',
  extraCss,
  bodySlug,
  bodyKind,
  showBrandIcon = true,
  children,
}: LayoutProps) {
  const fullTitle = pageTitle ? `${pageTitle} · ${site.title}` : site.title;
  const metaDesc = description || site.description || site.title;
  const customCss = site.customCss ? sanitizeCustomCss(site.customCss) : '';
  const postCustomCss = extraCss ? sanitizeCustomCss(extraCss) : '';

  const customNavHrefs = new Set(site.nav.map((n) => n.href));
  const extraPages = staticPages.filter((p) => !customNavHrefs.has(`/${p.slug}`));

  return (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0a0a0a" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
        <link rel="icon" type="image/svg+xml" href="/icon.svg" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Instrument+Sans:ital,wght@0,400..700;1,400..700&family=Instrument+Serif:ital@0;1&display=swap"
          rel="stylesheet"
        />
        <title>{fullTitle}</title>
        <meta name="description" content={metaDesc} />
        {noindex && <meta name="robots" content="noindex, nofollow" />}
        {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
        <meta property="og:title" content={fullTitle} />
        <meta property="og:description" content={metaDesc} />
        <meta property="og:type" content={ogType} />
        {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}
        <link rel="alternate" type="application/rss+xml" title={`${site.title} RSS`} href="/rss.xml" />
        <link rel="alternate" type="application/atom+xml" title={`${site.title} Atom`} href="/atom.xml" />
        <style dangerouslySetInnerHTML={{ __html: BASE_CSS }} />
        {customCss && <style dangerouslySetInnerHTML={{ __html: customCss }} />}
        {postCustomCss && <style dangerouslySetInnerHTML={{ __html: postCustomCss }} />}
      </head>
      <body data-slug={bodySlug} data-kind={bodyKind}>
        <div class="container">
          <header class="site-header">
            <h1 class="site-title">
              <a class="site-brand" href="/">
                {showBrandIcon && <PixelPinIcon size={24} />}
                <span>{site.title}</span>
              </a>
            </h1>
            {site.description && <p class="site-description">{site.description}</p>}
            <nav class="site-nav" aria-label="Primary">
              <a href="/" aria-current={currentPath === '/' ? 'page' : undefined}>
                Home
              </a>
              <a href="/notes" aria-current={currentPath === '/notes' ? 'page' : undefined}>
                Notes
              </a>
              <a href="/archive" aria-current={currentPath === '/archive' ? 'page' : undefined}>
                Archive
              </a>
              <a href="/tags" aria-current={currentPath === '/tags' ? 'page' : undefined}>
                Tags
              </a>
              <a href="/search" aria-current={currentPath === '/search' ? 'page' : undefined}>
                Search
              </a>
              {extraPages.map((page) => (
                <a
                  key={page.id}
                  href={`/${page.slug}`}
                  aria-current={currentPath === `/${page.slug}` ? 'page' : undefined}
                >
                  {page.title || page.slug}
                </a>
              ))}
              {site.nav.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  aria-current={currentPath === item.href ? 'page' : undefined}
                >
                  {item.label}
                </a>
              ))}
            </nav>
          </header>

          <main>{children}</main>

          <footer class="site-footer">
            <span>{site.author ? `© ${site.author}` : site.title}</span>
            <span>
              <a href="/rss.xml">RSS</a> · <a href="/atom.xml">Atom</a>
            </span>
          </footer>
        </div>
      </body>
    </html>
  );
}
