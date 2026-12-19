export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  ADMIN_TOKEN?: string;
  ADMIN_ENABLED?: string;
  SHOW_BRAND_ICON?: string;
  CORS_ORIGIN?: string;
  SITE_ID?: string;
}

export type PostKind = 'article' | 'note' | 'page';
export type PostVisibility = 'published' | 'unlisted';

export interface NavItem {
  label: string;
  href: string;
}

export interface Site {
  id: string;
  handle: string;
  title: string;
  description: string;
  author: string;
  nav: NavItem[];
  customCss: string;
  createdAt: number;
  updatedAt: number;
}

export interface Post {
  id: string;
  siteId: string;
  slug: string;
  unlistedToken: string;
  kind: PostKind;
  visibility: PostVisibility;
  title: string | null;
  summary: string;
  markdown: string;
  renderedHtml: string;
  plainText: string;
  tags: string[];
  customCss: string;
  publishedAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface PostWithViews extends Post {
  views: number;
}

export interface MediaRecord {
  siteId: string;
  sha256: string;
  r2Key: string;
  mime: string;
  ext: string;
  byteSize: number;
  createdAt: number;
}

export interface PostMediaRef {
  sha256: string;
  originalPath: string;
  publicUrl: string;
}

export interface ApiTokenRecord {
  id: string;
  siteId: string;
  name: string;
  tokenPrefix: string;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export type AuthContext =
  | { kind: 'admin'; siteId: string }
  | { kind: 'token'; siteId: string; tokenId: string };

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class ValidationError extends HttpError {
  constructor(message: string, code = 'validation_error') {
    super(400, code, message);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Unauthorized', code = 'unauthorized') {
    super(401, code, message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Forbidden', code = 'forbidden') {
    super(403, code, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message = 'Not found', code = 'not_found') {
    super(404, code, message);
  }
}

export class ConflictError extends HttpError {
  constructor(message: string, code = 'conflict') {
    super(409, code, message);
  }
}

export class PayloadTooLargeError extends HttpError {
  constructor(message: string, code = 'payload_too_large') {
    super(413, code, message);
  }
}
