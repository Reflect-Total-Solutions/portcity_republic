import { z } from 'zod';

import { TIMEZONE_COLOMBO } from '@/lib/constants';
import { formatColomboDate, parseColomboDate } from '@/lib/dateUtils';
import { ValidationError } from '@/lib/errors';
import { supabaseServer } from '@/lib/supabase-server';
import {
  EXPENSE_CATEGORIES,
  type BusinessExpense,
  type ProfitLossSummary,
  type VendorCommissionRate,
  type VendorFinancialSummary,
  type VendorRateTierBreakdown,
} from '@/types/profit-loss';

const PAGE_SIZE = 1000;

export const VerifyAccessCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Access code must be a 6-digit number'),
});

export const ChangeAccessCodeSchema = z
  .object({
    currentCode: z.string().trim().regex(/^\d{6}$/, 'Current access code must be 6 digits'),
    newCode: z.string().trim().regex(/^\d{6}$/, 'New access code must be 6 digits'),
    confirmNewCode: z.string().trim().regex(/^\d{6}$/, 'Confirm access code must be 6 digits'),
  })
  .refine((data) => data.newCode === data.confirmNewCode, {
    message: 'New access code and confirmation do not match',
    path: ['confirmNewCode'],
  });

export const VendorCommissionUpdateSchema = z.object({
  vendor_id: z.string().uuid('Invalid vendor ID'),
  commission_percentage: z
    .number()
    .min(0, 'Commission percentage must be at least 0%')
    .max(100, 'Commission percentage cannot exceed 100%'),
  effective_from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be yyyy-MM-dd')
    .optional(),
  notes: z.string().trim().max(300, 'Notes must be 300 characters or less').optional(),
});

export const BusinessExpenseSchema = z.object({
  expense_name: z.string().trim().min(1, 'Expense name is required').max(150),
  expense_category: z.string().trim().min(1, 'Expense category is required').max(80),
  description: z.string().trim().max(500).nullable().optional(),
  amount: z.number().min(0, 'Amount must be non-negative').max(999999999, 'Amount is too large'),
  expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expense date must be in yyyy-MM-dd format'),
});

export { EXPENSE_CATEGORIES };

function round2(value: number): number {
  return Number(value.toFixed(2));
}

export function normalizeDateRange(fromParam?: string | null, toParam?: string | null): {
  fromDate: string;
  toDate: string;
  startUtc: Date;
  endUtc: Date;
} {
  const todayColombo = formatColomboDate(new Date(), 'yyyy-MM-dd');
  const fromDate = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : todayColombo;
  const toDate = toParam && /^\d{4}-\d{2}-\d{2}$/.test(toParam) ? toParam : todayColombo;

  if (fromDate > toDate) {
    throw new ValidationError('From Date cannot be after To Date');
  }

  const startUtc = parseColomboDate(`${fromDate} 00:00:00`, 'yyyy-MM-dd HH:mm:ss');
  const endUtc = parseColomboDate(`${toDate} 23:59:59`, 'yyyy-MM-dd HH:mm:ss');
  endUtc.setUTCMilliseconds(999);

  return { fromDate, toDate, startUtc, endUtc };
}

type EligibleTxnRow = {
  id: string;
  activity_id: string;
  amount: number;
  payment_method: 'cash' | 'card' | null;
  exchanged_from_transaction_id: string | null;
  created_at: string;
};

async function fetchEligibleTransactions(startUtc: Date, endUtc: Date): Promise<EligibleTxnRow[]> {
  const rows: EligibleTxnRow[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabaseServer
      .from('transactions')
      .select('id, activity_id, amount, payment_method, exchanged_from_transaction_id, created_at')
      .is('cancelled_at', null)
      .gte('created_at', startUtc.toISOString())
      .lte('created_at', endUtc.toISOString())
      .order('created_at', { ascending: true })
      .range(from, to);

    if (error) throw error;

    const batch = (data ?? []) as unknown as EligibleTxnRow[];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) {
      break;
    }
    from += PAGE_SIZE;
  }

  return rows;
}

/**
 * Resolves the root original payment_method for exchange replacement tickets,
 * matching the rule in 023_add_pos_daily_summary_rpc.sql.
 */
async function resolveExchangePaymentMethods(
  transactions: EligibleTxnRow[]
): Promise<Map<string, 'cash' | 'card'>> {
  const result = new Map<string, 'cash' | 'card'>();
  const parentIds = Array.from(
    new Set(
      transactions
        .map((t) => t.exchanged_from_transaction_id)
        .filter((id): id is string => Boolean(id))
    )
  );

  if (parentIds.length === 0) {
    for (const t of transactions) {
      result.set(t.id, t.payment_method === 'card' ? 'card' : 'cash');
    }
    return result;
  }

  const parentPaymentMap = new Map<string, 'cash' | 'card'>();
  for (let i = 0; i < parentIds.length; i += 200) {
    const chunk = parentIds.slice(i, i + 200);
    const { data, error } = await supabaseServer
      .from('transactions')
      .select('id, payment_method')
      .in('id', chunk);

    if (error) throw error;

    for (const row of (data ?? []) as Array<{ id: string; payment_method: 'cash' | 'card' | null }>) {
      parentPaymentMap.set(row.id, row.payment_method === 'card' ? 'card' : 'cash');
    }
  }

  for (const t of transactions) {
    if (t.exchanged_from_transaction_id && parentPaymentMap.has(t.exchanged_from_transaction_id)) {
      result.set(t.id, parentPaymentMap.get(t.exchanged_from_transaction_id)!);
    } else {
      result.set(t.id, t.payment_method === 'card' ? 'card' : 'cash');
    }
  }

  return result;
}

function findApplicableRate(
  rates: VendorCommissionRate[],
  txnCreatedAtIso: string
): VendorCommissionRate | null {
  const txnMs = new Date(txnCreatedAtIso).getTime();
  let matched: VendorCommissionRate | null = null;

  for (const rate of rates) {
    const fromMs = new Date(rate.effective_from).getTime();
    const toMs = rate.effective_to ? new Date(rate.effective_to).getTime() : Number.POSITIVE_INFINITY;

    if (txnMs >= fromMs && txnMs < toMs) {
      if (!matched || fromMs >= new Date(matched.effective_from).getTime()) {
        matched = rate;
      }
    }
  }

  return matched;
}

export async function listVendorsWithRates(): Promise<
  Array<{
    vendor_id: string;
    vendor_name: string;
    vendor_email: string;
    is_active: boolean;
    current_commission_percentage: number | null;
    rate_history: VendorCommissionRate[];
  }>
> {
  const [vendorsResult, ratesResult] = await Promise.all([
    supabaseServer
      .from('users')
      .select('id, display_name, email, is_active')
      .eq('role', 'vendor')
      .order('display_name', { ascending: true }),
    supabaseServer
      .from('vendor_commission_rates')
      .select('*')
      .order('effective_from', { ascending: false }),
  ]);

  if (vendorsResult.error) throw vendorsResult.error;
  if (ratesResult.error) throw ratesResult.error;

  const vendors = (vendorsResult.data ?? []) as Array<{
    id: string;
    display_name: string;
    email: string;
    is_active: boolean;
  }>;
  const allRates = (ratesResult.data ?? []) as unknown as VendorCommissionRate[];

  const ratesByVendor = new Map<string, VendorCommissionRate[]>();
  for (const r of allRates) {
    const list = ratesByVendor.get(r.vendor_id) ?? [];
    list.push({
      ...r,
      commission_percentage: Number(r.commission_percentage),
    });
    ratesByVendor.set(r.vendor_id, list);
  }

  const nowMs = Date.now();

  return vendors.map((v) => {
    const history = ratesByVendor.get(v.id) ?? [];
    const activeRate =
      history.find((r) => {
        const fromMs = new Date(r.effective_from).getTime();
        const toMs = r.effective_to ? new Date(r.effective_to).getTime() : Number.POSITIVE_INFINITY;
        return nowMs >= fromMs && nowMs < toMs;
      }) ?? null;

    return {
      vendor_id: v.id,
      vendor_name: v.display_name,
      vendor_email: v.email,
      is_active: v.is_active,
      current_commission_percentage: activeRate ? Number(activeRate.commission_percentage) : null,
      rate_history: history,
    };
  });
}

export async function setVendorCommissionRate(input: {
  vendorId: string;
  commissionPercentage: number;
  effectiveFromDate?: string;
  notes?: string;
  createdBy: string | null;
}): Promise<VendorCommissionRate> {
  // Verify vendor exists and has role 'vendor'
  const { data: vendorRow, error: vendorErr } = await supabaseServer
    .from('users')
    .select('id, role')
    .eq('id', input.vendorId)
    .maybeSingle();

  if (vendorErr) throw vendorErr;
  const vendor = vendorRow as { id: string; role: string } | null;
  if (!vendor || vendor.role !== 'vendor') {
    throw new ValidationError('Selected user is not a valid vendor');
  }

  // Determine effective_from timestamp in Asia/Colombo
  const effectiveFromUtc = input.effectiveFromDate
    ? parseColomboDate(`${input.effectiveFromDate} 00:00:00`, 'yyyy-MM-dd HH:mm:ss')
    : new Date();
  const effectiveFromIso = effectiveFromUtc.toISOString();

  // Fetch existing rates for this vendor
  const { data: existingData, error: existingErr } = await supabaseServer
    .from('vendor_commission_rates')
    .select('*')
    .eq('vendor_id', input.vendorId)
    .order('effective_from', { ascending: true });

  if (existingErr) throw existingErr;
  const existingRates = (existingData ?? []) as unknown as VendorCommissionRate[];

  // Close any open or overlapping rates that started before effectiveFromIso
  for (const rate of existingRates) {
    const rateFromMs = new Date(rate.effective_from).getTime();
    const newFromMs = effectiveFromUtc.getTime();

    if (rateFromMs >= newFromMs) {
      // Remove future/same-instant rate rows being superseded by this effective date
      await supabaseServer.from('vendor_commission_rates').delete().eq('id', rate.id);
    } else if (!rate.effective_to || new Date(rate.effective_to).getTime() > newFromMs) {
      await supabaseServer
        .from('vendor_commission_rates')
        .update({ effective_to: effectiveFromIso } as never)
        .eq('id', rate.id);
    }
  }

  const { data: inserted, error: insertErr } = await supabaseServer
    .from('vendor_commission_rates')
    .insert({
      vendor_id: input.vendorId,
      commission_percentage: round2(input.commissionPercentage),
      effective_from: effectiveFromIso,
      effective_to: null,
      notes: input.notes ?? null,
      created_by: input.createdBy,
    } as never)
    .select('*')
    .single();

  if (insertErr || !inserted) {
    throw insertErr ?? new Error('Failed to save vendor commission rate');
  }

  const row = inserted as unknown as VendorCommissionRate;
  return {
    ...row,
    commission_percentage: Number(row.commission_percentage),
  };
}

export async function computeProfitLossSummary(
  fromParam?: string | null,
  toParam?: string | null
): Promise<ProfitLossSummary> {
  const { fromDate, toDate, startUtc, endUtc } = normalizeDateRange(fromParam, toParam);

  const [transactions, vendorsWithRates, activitiesResult, expensesResult] = await Promise.all([
    fetchEligibleTransactions(startUtc, endUtc),
    listVendorsWithRates(),
    supabaseServer.from('activities').select('id, vendor_id'),
    supabaseServer
      .from('business_expenses')
      .select('*')
      .gte('expense_date', fromDate)
      .lte('expense_date', toDate)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  if (activitiesResult.error) throw activitiesResult.error;
  if (expensesResult.error) throw expensesResult.error;

  const paymentMethodByTxn = await resolveExchangePaymentMethods(transactions);

  // Revenue totals
  let cashSales = 0;
  let cardSales = 0;
  for (const txn of transactions) {
    const amt = Number(txn.amount) || 0;
    const method = paymentMethodByTxn.get(txn.id) ?? 'cash';
    if (method === 'card') {
      cardSales += amt;
    } else {
      cashSales += amt;
    }
  }
  cashSales = round2(cashSales);
  cardSales = round2(cardSales);
  const totalPosRevenue = round2(cashSales + cardSales);

  // Map activity -> vendor_id
  const activityVendorMap = new Map<string, string>();
  for (const act of (activitiesResult.data ?? []) as Array<{ id: string; vendor_id: string | null }>) {
    if (act.vendor_id) {
      activityVendorMap.set(act.id, act.vendor_id);
    }
  }

  // Group transactions by vendor_id
  const txnsByVendor = new Map<string, EligibleTxnRow[]>();
  for (const txn of transactions) {
    const vendorId = activityVendorMap.get(txn.activity_id);
    if (!vendorId) continue;
    const list = txnsByVendor.get(vendorId) ?? [];
    list.push(txn);
    txnsByVendor.set(vendorId, list);
  }

  // Compute historical vendor commissions
  const vendorSummaries: VendorFinancialSummary[] = vendorsWithRates.map((vendor) => {
    const vendorTxns = txnsByVendor.get(vendor.vendor_id) ?? [];
    const chronologicalRates = [...vendor.rate_history].sort(
      (a, b) => new Date(a.effective_from).getTime() - new Date(b.effective_from).getTime()
    );

    const tierMap = new Map<string, VendorRateTierBreakdown>();
    let totalSales = 0;
    let totalCommission = 0;
    let hasMissingRate = false;
    let missingRateSales = 0;

    for (const txn of vendorTxns) {
      const amt = Number(txn.amount) || 0;
      totalSales += amt;

      const rate = findApplicableRate(chronologicalRates, txn.created_at);
      if (!rate) {
        hasMissingRate = true;
        missingRateSales += amt;
        const missingKey = 'missing';
        const existingTier = tierMap.get(missingKey) ?? {
          commission_percentage: null,
          sales_amount: 0,
          commission_amount: 0,
          transaction_count: 0,
          effective_from: null,
          effective_to: null,
        };
        existingTier.sales_amount = round2(existingTier.sales_amount + amt);
        existingTier.transaction_count += 1;
        tierMap.set(missingKey, existingTier);
      } else {
        const pct = Number(rate.commission_percentage);
        const comm = (amt * pct) / 100;
        totalCommission += comm;

        const tierKey = rate.id;
        const existingTier = tierMap.get(tierKey) ?? {
          commission_percentage: pct,
          sales_amount: 0,
          commission_amount: 0,
          transaction_count: 0,
          effective_from: rate.effective_from,
          effective_to: rate.effective_to,
        };
        existingTier.sales_amount = round2(existingTier.sales_amount + amt);
        existingTier.commission_amount = round2(existingTier.commission_amount + comm);
        existingTier.transaction_count += 1;
        tierMap.set(tierKey, existingTier);
      }
    }

    // If a vendor has 0 transactions in the selected period and no configured rate, still warn
    if (vendor.current_commission_percentage === null && vendorTxns.length === 0 && vendor.rate_history.length === 0) {
      hasMissingRate = true;
    }

    const rateTiers = Array.from(tierMap.values());
    const distinctPcts = Array.from(
      new Set(
        rateTiers
          .map((t) => t.commission_percentage)
          .filter((p): p is number => p !== null)
      )
    );

    let effectiveCommissionLabel = 'Not configured';
    if (distinctPcts.length === 1 && !hasMissingRate) {
      effectiveCommissionLabel = `${distinctPcts[0]}%`;
    } else if (distinctPcts.length > 1) {
      effectiveCommissionLabel = `Historical (${distinctPcts.map((p) => `${p}%`).join(' / ')})`;
    } else if (distinctPcts.length === 1 && hasMissingRate) {
      effectiveCommissionLabel = `${distinctPcts[0]}% (Partial)`;
    } else if (vendor.current_commission_percentage !== null) {
      effectiveCommissionLabel = `${vendor.current_commission_percentage}%`;
    }

    return {
      vendor_id: vendor.vendor_id,
      vendor_name: vendor.vendor_name,
      vendor_email: vendor.vendor_email,
      is_active: vendor.is_active,
      total_sales: round2(totalSales),
      transaction_count: vendorTxns.length,
      current_commission_percentage: vendor.current_commission_percentage,
      effective_commission_label: effectiveCommissionLabel,
      commission_payable: round2(totalCommission),
      has_missing_rate: hasMissingRate,
      missing_rate_sales: round2(missingRateSales),
      rate_tiers: rateTiers,
      rate_history: vendor.rate_history,
    };
  });

  const totalVendorPayments = round2(
    vendorSummaries.reduce((sum, v) => sum + v.commission_payable, 0)
  );
  const hasAnyMissingRate = vendorSummaries.some((v) => v.has_missing_rate);

  const expenses = ((expensesResult.data ?? []) as unknown as BusinessExpense[]).map((e) => ({
    ...e,
    amount: Number(e.amount),
  }));
  const totalOtherExpenses = round2(expenses.reduce((sum, e) => sum + e.amount, 0));

  const grossProfitBeforeExpenses = round2(totalPosRevenue - totalVendorPayments);
  const netProfitAfterExpenses = round2(grossProfitBeforeExpenses - totalOtherExpenses);

  return {
    from_date: fromDate,
    to_date: toDate,
    revenue: {
      cash_sales: cashSales,
      card_sales: cardSales,
      total_pos_revenue: totalPosRevenue,
      eligible_transaction_count: transactions.length,
    },
    vendor_payments: {
      total_vendor_payments: totalVendorPayments,
      vendors: vendorSummaries,
      has_any_missing_rate: hasAnyMissingRate,
    },
    expenses: {
      total_other_expenses: totalOtherExpenses,
      items: expenses,
    },
    profit: {
      total_pos_revenue: totalPosRevenue,
      total_vendor_payments: totalVendorPayments,
      gross_profit_before_expenses: grossProfitBeforeExpenses,
      total_other_expenses: totalOtherExpenses,
      net_profit_after_expenses: netProfitAfterExpenses,
    },
  };
}

export function getColomboTodayString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
