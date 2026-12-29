import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { VerifyAccessCodeSchema } from '@/lib/profit-loss';
import {
  attachProfitLossSessionCookie,
  clearProfitLossSessionCookie,
  getOptionalAdminUserId,
  hasProfitLossAccess,
} from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0]?.trim() || 'unknown';
  }
  return request.headers.get('x-real-ip') ?? 'unknown';
}

export async function GET() {
  try {
    const authenticated = await hasProfitLossAccess();
    return NextResponse.json({ authenticated }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const allowed = rateLimit(
      `profit-loss:login:${clientIp}`,
      RATE_LIMITS.LOGIN.attempts,
      RATE_LIMITS.LOGIN.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        {
          error: 'Too many failed access attempts. Please wait 15 minutes and try again.',
          code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
        },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(VerifyAccessCodeSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: 'Access code must be a 6-digit number',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer.rpc(
      'verify_profit_loss_access_code',
      { p_code: validation.data.code } as never
    );

    if (error) {
      throw error;
    }

    type VerifyRpcRow = {
      verified: boolean;
      locked: boolean;
      locked_until: string | null;
      failed_attempts: number;
    };
    const rows = data as unknown as VerifyRpcRow[] | VerifyRpcRow | null;
    const row = Array.isArray(rows) ? rows[0] : rows;

    if (!row || !row.verified) {
      if (row?.locked) {
        const untilStr = row.locked_until
          ? new Date(row.locked_until).toLocaleTimeString('en-LK', { timeZone: 'Asia/Colombo' })
          : '15 minutes';
        return NextResponse.json(
          {
            error: `Access temporarily locked due to repeated failed attempts. Try again after ${untilStr}.`,
            code: ERROR_CODES.ACCOUNT_LOCKED,
            locked: true,
            locked_until: row.locked_until,
          },
          { status: HTTP_STATUS.RATE_LIMITED }
        );
      }

      return NextResponse.json(
        {
          error: 'Invalid 6-digit access code.',
          code: ERROR_CODES.INVALID_CREDENTIALS,
        },
        { status: HTTP_STATUS.UNAUTHORIZED }
      );
    }

    const adminUserId = await getOptionalAdminUserId();
    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'PROFIT_LOSS_ACCESS_GRANTED',
        entity_type: 'profit_loss_access_settings',
        ip_address: clientIp,
      } as never);
    } catch {
      // Non-fatal
    }

    const response = NextResponse.json({ authenticated: true }, { status: HTTP_STATUS.OK });
    attachProfitLossSessionCookie(response);
    return response;
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false }, { status: HTTP_STATUS.OK });
  clearProfitLossSessionCookie(response);
  return response;
}
