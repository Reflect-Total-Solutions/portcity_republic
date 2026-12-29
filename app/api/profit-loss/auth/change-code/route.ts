import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { ChangeAccessCodeSchema } from '@/lib/profit-loss';
import {
  attachProfitLossSessionCookie,
  getOptionalAdminUserId,
  requireProfitLossAccess,
} from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:change-code:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const body = await request.json().catch(() => null);
    const validation = validateInput(ChangeAccessCodeSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid access code input',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer.rpc(
      'update_profit_loss_access_code',
      {
        p_current_code: validation.data.currentCode,
        p_new_code: validation.data.newCode,
        p_updated_by: adminUserId,
      } as never
    );

    if (error) {
      throw error;
    }

    type UpdateRpcRow = {
      updated: boolean;
      reason: string | null;
    };
    const rows = data as unknown as UpdateRpcRow[] | UpdateRpcRow | null;
    const row = Array.isArray(rows) ? rows[0] : rows;

    if (!row || !row.updated) {
      return NextResponse.json(
        {
          error: row?.reason ?? 'Current access code is incorrect',
          code: ERROR_CODES.INVALID_CREDENTIALS,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'PROFIT_LOSS_ACCESS_CODE_CHANGED',
        entity_type: 'profit_loss_access_settings',
      } as never);
    } catch {
      // Non-fatal
    }

    const response = NextResponse.json(
      { success: true, message: 'Access code updated successfully.' },
      { status: HTTP_STATUS.OK }
    );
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
