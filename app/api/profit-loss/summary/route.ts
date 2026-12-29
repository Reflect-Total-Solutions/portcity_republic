import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { computeProfitLossSummary } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:summary:${adminUserId ?? 'session'}`,
      RATE_LIMITS.READ_OPERATIONS.attempts,
      RATE_LIMITS.READ_OPERATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const summary = await computeProfitLossSummary(from, to);

    return NextResponse.json({ data: summary }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code, details: apiError.details },
      { status: apiError.statusCode }
    );
  }
}
