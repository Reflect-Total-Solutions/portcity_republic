import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import {
  listVendorsWithRates,
  setVendorCommissionRate,
  VendorCommissionUpdateSchema,
} from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:vendors:read:${adminUserId ?? 'session'}`,
      RATE_LIMITS.READ_OPERATIONS.attempts,
      RATE_LIMITS.READ_OPERATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const vendors = await listVendorsWithRates();
    return NextResponse.json({ data: vendors }, { status: HTTP_STATUS.OK });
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
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:vendors:write:${adminUserId ?? 'session'}`,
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
    const validation = validateInput(VendorCommissionUpdateSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid vendor commission payload',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const saved = await setVendorCommissionRate({
      vendorId: validation.data.vendor_id,
      commissionPercentage: validation.data.commission_percentage,
      effectiveFromDate: validation.data.effective_from,
      notes: validation.data.notes,
      createdBy: adminUserId,
    });

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'VENDOR_COMMISSION_UPDATED',
        entity_type: 'vendor_commission_rates',
        entity_id: saved.id,
        metadata: {
          vendor_id: saved.vendor_id,
          commission_percentage: saved.commission_percentage,
          effective_from: saved.effective_from,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ data: saved }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code, details: apiError.details },
      { status: apiError.statusCode }
    );
  }
}
