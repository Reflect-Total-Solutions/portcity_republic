import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';

import { UnauthorizedError } from '@/lib/errors';
import { createSupabaseServerClient } from '@/lib/supabase-server';

export const PL_SESSION_COOKIE_NAME = 'pl_access_session';
const SESSION_TTL_SECONDS = 4 * 60 * 60; // 4 hours

type SessionPayload = {
  iat: number;
  exp: number;
  nonce: string;
};

function getSigningSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY for Profit & Loss session signing');
  }
  return crypto.createHash('sha256').update(`pl-session:${secret}`).digest('hex');
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(encodedPayload)
    .digest('base64url');
}

export function createProfitLossSessionToken(): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    nonce: crypto.randomBytes(16).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encoded);
  return `${encoded}.${signature}`;
}

export function verifyProfitLossSessionToken(token: string | undefined | null): boolean {
  if (!token) return false;
  const dotIndex = token.indexOf('.');
  if (dotIndex <= 0) return false;

  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encoded || !providedSig) return false;

  const expectedSig = signPayload(encoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (typeof parsed.exp !== 'number') return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return parsed.exp > nowSec;
  } catch {
    return false;
  }
}

export function attachProfitLossSessionCookie(response: NextResponse): void {
  const token = createProfitLossSessionToken();
  response.cookies.set(PL_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearProfitLossSessionCookie(response: NextResponse): void {
  response.cookies.set(PL_SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function hasProfitLossAccess(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(PL_SESSION_COOKIE_NAME)?.value;
  return verifyProfitLossSessionToken(token);
}

export async function requireProfitLossAccess(): Promise<void> {
  const valid = await hasProfitLossAccess();
  if (!valid) {
    throw new UnauthorizedError('Profit & Loss access code verification required');
  }
}

export async function getOptionalAdminUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}
