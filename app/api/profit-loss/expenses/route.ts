import { NextResponse } from 'next/server';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { toApiError } from '@/lib/errors';
import { BusinessExpenseSchema } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type { BusinessExpense } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:expenses:read:${adminUserId ?? 'session'}`,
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
    const category = searchParams.get('category');

    let query = supabaseServer
      .from('business_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      query = query.gte('expense_date', from);
    }

    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      query = query.lte('expense_date', to);
    }

    if (category && category !== 'ALL') {
      query = query.eq('expense_category', category);
    }

    const { data, error } = await query;
    if (error) throw error;

    const items = ((data ?? []) as unknown as BusinessExpense[]).map((item) => ({
      ...item,
      amount: Number(item.amount),
    }));

    return NextResponse.json({ data: items }, { status: HTTP_STATUS.OK });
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
      `profit-loss:expenses:create:${adminUserId ?? 'session'}`,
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
      .insert({
        expense_name: validation.data.expense_name,
        expense_category: validation.data.expense_category,
        description: validation.data.description ?? null,
        amount: Number(validation.data.amount.toFixed(2)),
        expense_date: validation.data.expense_date,
        created_by: adminUserId,
      } as never)
      .select('*')
      .single();

    if (error || !data) {
      throw error ?? new Error('Failed to create expense');
    }

    const created = data as unknown as BusinessExpense;

    try {
      await supabaseServer.from('audit_log').insert({
        user_id: adminUserId,
        action: 'BUSINESS_EXPENSE_CREATED',
        entity_type: 'business_expenses',
        entity_id: created.id,
        metadata: {
          expense_name: created.expense_name,
          expense_category: created.expense_category,
          amount: created.amount,
          expense_date: created.expense_date,
        },
      } as never);
    } catch {
      // Non-fatal
    }

    return NextResponse.json(
      { data: { ...created, amount: Number(created.amount) } },
      { status: HTTP_STATUS.CREATED }
    );
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
