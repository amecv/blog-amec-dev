import { Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { AuthContext, Env, ForbiddenError, UnauthorizedError } from '../types';
import { constantTimeEqual, sha256Hex, signSession, verifySession } from './crypto';
import { findValidApiTokenByHash, touchApiToken } from './db';

export const ADMIN_COOKIE_NAME = 'admin_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getSiteId(env: Env): string {
  return env.SITE_ID?.trim() || 'default';
}

export function isAdminEnabled(env: Env): boolean {
  return (env.ADMIN_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
}

export function isBrandIconEnabled(env: Env): boolean {
  return (env.SHOW_BRAND_ICON ?? 'true').trim().toLowerCase() !== 'false';
}

export async function authenticateApi(c: Context<{ Bindings: Env }>): Promise<AuthContext> {
  const authHeader = c.req.header('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing Bearer token');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new UnauthorizedError('Empty Bearer token');
  }

  const siteId = getSiteId(c.env);
  const adminToken = c.env.ADMIN_TOKEN?.trim();

  if (adminToken && (await constantTimeEqual(token, adminToken))) {
    return { kind: 'admin', siteId };
  }

  const tokenHash = await sha256Hex(token);
  const found = await findValidApiTokenByHash(c.env.DB, siteId, tokenHash);
  if (!found) {
    throw new UnauthorizedError('Invalid or revoked token');
  }

  const touchPromise = touchApiToken(c.env.DB, found.id);
  try {
    c.executionCtx.waitUntil(touchPromise);
  } catch {
    await touchPromise;
  }

  return { kind: 'token', siteId, tokenId: found.id };
}

export function requireAdminAuth(auth: AuthContext): void {
  if (auth.kind !== 'admin') {
    throw new ForbiddenError('Admin token required for this operation');
  }
}

export async function hasValidAdminSession(c: Context<{ Bindings: Env }>): Promise<boolean> {
  const secret = c.env.ADMIN_TOKEN?.trim();
  if (!secret) return false;
  const cookie = getCookie(c, ADMIN_COOKIE_NAME);
  return verifySession(secret, cookie);
}

export async function createAdminSessionCookie(c: Context<{ Bindings: Env }>): Promise<void> {
  const secret = c.env.ADMIN_TOKEN?.trim();
  if (!secret) {
    throw new UnauthorizedError('ADMIN_TOKEN is not configured');
  }
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const value = await signSession(secret, expiresAt);
  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, ADMIN_COOKIE_NAME, value, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export function clearAdminSessionCookie(c: Context<{ Bindings: Env }>): void {
  deleteCookie(c, ADMIN_COOKIE_NAME, { path: '/' });
}

export function verifySameOrigin(c: Context): void {
  const reqOrigin = new URL(c.req.url).origin;
  const origin = c.req.header('Origin');
  if (origin) {
    if (origin !== reqOrigin) {
      throw new ForbiddenError('Cross-origin form submission rejected');
    }
    return;
  }
  const referer = c.req.header('Referer');
  if (referer) {
    try {
      if (new URL(referer).origin !== reqOrigin) {
        throw new ForbiddenError('Cross-origin form submission rejected');
      }
    } catch {
      throw new ForbiddenError('Invalid Referer header');
    }
  }
}
