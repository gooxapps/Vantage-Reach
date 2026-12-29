import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const SESSION_COOKIE = 'vr_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 365; // 365 days (stays signed in until user logs out)
const SESSION_REFRESH_AGE_MS = 1000 * 60 * 60 * 24; // Refresh token once per 24h on active visits

let persistedSessionSecret: string | null = null;
let warnedMissingSessionSecret = false;
const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecretFilePath(): string {
  const baseDir = process.env.VERCEL ? '/tmp' : process.cwd();
  return path.resolve(baseDir, 'data', '.session_secret');
}

export function readLocalSessionSecretFile(): string | null {
  try {
    const filePath = getSessionSecretFilePath();
    if (fs.existsSync(filePath)) {
      const val = fs.readFileSync(filePath, 'utf8').trim();
      if (val.length >= 32) return val;
    }
  } catch {
    // Ignore file read errors in read-only environments
  }
  return null;
}

export function writeLocalSessionSecretFile(secret: string): void {
  try {
    const filePath = getSessionSecretFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, secret, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Ignore file write errors in read-only environments
  }
}

export function setPersistentSessionSecret(secret: string): void {
  const clean = String(secret || '').trim();
  if (clean.length >= 32) {
    persistedSessionSecret = clean;
  }
}

// Synchronously seed from local secret file on boot if present
persistedSessionSecret = readLocalSessionSecretFile();

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured !== 'replace-with-strong-random-secret') {
    return configured;
  }
  if (persistedSessionSecret && persistedSessionSecret.length >= 32) {
    return persistedSessionSecret;
  }
  const fromFile = readLocalSessionSecretFile();
  if (fromFile) {
    persistedSessionSecret = fromFile;
    return fromFile;
  }
  const envSeed =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.DATABASE_POSTGRES_URL?.trim() ||
    process.env.POSTGRES_PRISMA_URL?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.YOUTUBE_API_KEY?.trim() ||
    '';
  if (envSeed) {
    return crypto.createHmac('sha256', 'vantage-reach-session-fallback-v1').update(envSeed).digest('hex');
  }
  if (!warnedMissingSessionSecret) {
    warnedMissingSessionSecret = true;
    console.warn(
      '[security] SESSION_SECRET is not set; using ephemeral fallback until database secret initializes.'
    );
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

export interface SessionPayload {
  uid: number;
  email: string;
  exp: number;
}

export function signSessionToken(uid: number, email: string): string {
  const payload: SessionPayload = {
    uid,
    email,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload.uid || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function shouldRefreshSession(payload: SessionPayload): boolean {
  const issuedAtApprox = payload.exp - SESSION_TTL_MS;
  return Date.now() - issuedAtApprox >= SESSION_REFRESH_AGE_MS;
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto.includes('https') || process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function setSessionCookie(res: Response, token: string, req?: Request) {
  const secure = isHttpsRequest(req);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    partitioned: secure,
    maxAge: SESSION_TTL_MS,
    path: '/',
  } as any);
}

export function clearSessionCookie(res: Response, req?: Request) {
  const secure = isHttpsRequest(req);
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    partitioned: secure,
    path: '/',
  } as any);
}

export interface YouTubeChannelIdentity {
  id: string;
  title: string;
  handle: string;
  avatar: string;
  url: string;
  verified: boolean;
}

export interface AuthedUser {
  id: number;
  email: string;
  status: string;
  fullName: string;
  isAdmin: boolean;
  adminRole: string | null;
  permissions: string[];
  isVip: boolean;
  vipExpiresAt: string | null;
  youtubeChannel: YouTubeChannelIdentity | null;
}

export interface AuthRequest extends Request {
  user?: AuthedUser;
  sessionPayload?: SessionPayload;
}

export async function loadUserById(userId: number): Promise<AuthedUser | null> {
  const row = await db.queryOne<{
    id: number;
    email: string;
    status: string;
    full_name: string;
    vip_status: string | null;
    vip_expires_at: string | null;
    youtube_channel_id: string | null;
    youtube_channel_title: string | null;
    youtube_channel_handle: string | null;
    youtube_channel_avatar: string | null;
    youtube_channel_url: string | null;
    youtube_verified: number | null;
    admin_id: number | null;
    admin_active: number | null;
    role_name: string | null;
    permissions_json: string | null;
  }>(
    `SELECT u.id, u.email, u.status, COALESCE(p.full_name, '') AS full_name,
            COALESCE(p.vip_status, 'none') AS vip_status,
            COALESCE(p.vip_expires_at, '') AS vip_expires_at,
            COALESCE(p.youtube_channel_id, '') AS youtube_channel_id,
            COALESCE(p.youtube_channel_title, '') AS youtube_channel_title,
            COALESCE(p.youtube_channel_handle, '') AS youtube_channel_handle,
            COALESCE(p.youtube_channel_avatar, '') AS youtube_channel_avatar,
            COALESCE(p.youtube_channel_url, '') AS youtube_channel_url,
            COALESCE(p.youtube_verified, 0) AS youtube_verified,
            a.id AS admin_id, a.is_active AS admin_active,
            r.name AS role_name, r.permissions_json
     FROM users u
     LEFT JOIN user_profiles p ON p.user_id = u.id
     LEFT JOIN admin_users a ON a.user_id = u.id AND a.is_active = 1
     LEFT JOIN roles r ON r.id = a.role_id
     WHERE u.id = ?`,
    [userId]
  );

  if (!row || row.status !== 'active') return null;

  let permissions: string[] = [];
  if (row.admin_id && row.permissions_json) {
    try {
      permissions = JSON.parse(row.permissions_json);
    } catch {
      permissions = [];
    }
  }

  const vipExpiry = row.vip_expires_at ? String(row.vip_expires_at).trim() : '';
  const isVipActive =
    row.vip_status === 'active' && (!vipExpiry || new Date(vipExpiry).getTime() > Date.now());

  const hasChannel = Boolean(row.youtube_verified && (row.youtube_channel_id || row.youtube_channel_title));
  const youtubeChannel: YouTubeChannelIdentity | null = hasChannel
    ? {
        id: String(row.youtube_channel_id || ''),
        title: String(row.youtube_channel_title || ''),
        handle: String(row.youtube_channel_handle || ''),
        avatar: String(row.youtube_channel_avatar || ''),
        url: String(row.youtube_channel_url || ''),
        verified: Boolean(row.youtube_verified),
      }
    : null;

  return {
    id: Number(row.id),
    email: row.email,
    status: row.status,
    fullName: row.full_name,
    isAdmin: Boolean(row.admin_id),
    adminRole: row.role_name,
    permissions,
    isVip: isVipActive,
    vipExpiresAt: vipExpiry || null,
    youtubeChannel,
  };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const cookies = parseCookies(req);
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : null;
    const cookieToken = cookies[SESSION_COOKIE]?.trim() || null;

    if (!bearer && !cookieToken) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const payload =
      (bearer ? verifySessionToken(bearer) : null) ||
      (cookieToken ? verifySessionToken(cookieToken) : null);
    if (!payload) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    const user = await loadUserById(payload.uid);
    if (!user) {
      return res.status(401).json({ error: 'Account unavailable or suspended' });
    }
    req.user = user;
    req.sessionPayload = payload;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(requiredPermission?: string) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!req.user.isAdmin) {
      return res.status(403).json({ error: 'Administrator access required' });
    }
    if (
      requiredPermission &&
      req.user.adminRole !== 'super_admin' &&
      !req.user.permissions.includes(requiredPermission)
    ) {
      return res.status(403).json({ error: `Missing required permission: ${requiredPermission}` });
    }
    next();
  };
}

// Simple sliding-window rate limiter for auth and sensitive routes
const rateBuckets = new Map<string, number[]>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const entries = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (entries.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    entries.push(now);
    rateBuckets.set(key, entries);
    next();
  };
}

export async function writeAuditLog(
  actorUserId: number | null,
  actorEmail: string,
  action: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {},
  ipAddress = ''
): Promise<void> {
  try {
    await db.execute(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [actorUserId, actorEmail, action, entityType, String(entityId), JSON.stringify(details), ipAddress]
    );
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}
