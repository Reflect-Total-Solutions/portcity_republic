import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { NotFoundError, toApiError, ValidationError } from '@/lib/errors';
import { BusinessExpenseSchema } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type { BusinessExpense } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireProfitLossAccess();

    const { id } = await params;
    if (!id || !UUID_REGEX.test(id)) {
      throw new ValidationError('Invalid expense ID');
    }

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:update:${adminUserId ?? 'session'}`,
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
    const validation = validateInput(BusinessExpenseSchema, body);

    if (!validation.valid) {
      return NextResponse.json(
        {
          error: validation.errors[0] ?? 'Invalid expense payload',
          code: ERROR_CODES.VALIDATION_ERROR,
          details: validation.errors,
        },
        { status: HTTP_STATUS.BAD_REQUEST }
      );
    }

    const { data, error } = await supabaseServer
      .from('business_expenses')
      .update({
        expense_name: validation.data.expense_name,
        expense_category: validation.data.expense_category,
        description: validation.data.description ?? null,
        amount: Number(validation.data.amount.toFixed(2)),
        expense_date: validation.data.expense_date,
      } as never)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new NotFoundError('Expense', id);
    }

    const updated = data as unknown as BusinessExpense;

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_UPDATED',
        entity_type: 'business_expenses',
        entity_id: id,
        metadata: {
          expense_name: updated.expense_name,
          expense_category: updated.expense_category,
          amount: updated.amount,
          expense_date: updated.expense_date,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json(
      { data: { ...updated, amount: Number(updated.amount) } },
      { status: HTTP_STATUS.OK }
    );
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireProfitLossAccess();

    const { id } = await params;
    if (!id || !UUID_REGEX.test(id)) {
      throw new ValidationError('Invalid expense ID');
    }

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:delete:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { data, error } = await supabaseServer
      .from('business_expenses')
      .delete()
      .eq('id', id)
      .select('id, expense_name')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new NotFoundError('Expense', id);
    }

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_DELETED',
        entity_type: 'business_expenses',
        entity_id: id,
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json({ success: true, id }, { status: HTTP_STATUS.OK });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
