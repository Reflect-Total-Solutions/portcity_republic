import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { buildCarnivalReport, countDays, isIsoDate, MAX_REPORT_DAYS } from '@/lib/carnival-pl';
import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { ApiErrorBase, ConflictError, NotFoundError, RateLimitError, toApiError, ValidationError } from '@/lib/errors';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import { validateInput } from '@/lib/schemas';
import { supabaseServer } from '@/lib/supabase-server';
import type {
  CarnivalDailyEntry,
  CarnivalDayGame,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalGameRate,
  CarnivalPercentRate,
  CarnivalPosSale,
  CarnivalReport,
  CarnivalSettings,
  CarnivalSnapshot,
  CarnivalStatement,
} from '@/types/carnival-pl';

// types/database.ts does not describe the carnival_* tables, so rows are typed here.
// Service role: every caller must go through carnivalRoute(), which checks access.
export const carnivalDb = supabaseServer as unknown as SupabaseClient;

const PAGE_SIZE = 1000;

// ---------------------------------------------------------------------------
// Input rules
// ---------------------------------------------------------------------------
export const DateSchema = z.string().refine(isIsoDate, 'must be a real date (yyyy-MM-dd)');
const PercentSchema = z.number().min(0).max(100);
const NameSchema = z.string().trim().min(1, 'is required').max(120);
const AmountSchema = z.number().min(-999_999_999).max(999_999_999);
const DisplayOrderSchema = z.number().int().min(0).max(100_000);

const sharesFit = (v: { revenue_share_percent: number; sponsorship_percent: number }) =>
  v.revenue_share_percent + v.sponsorship_percent <= 100;

const GameRateSchema = z
  .object({
    effective_from: DateSchema,
    revenue_share_percent: PercentSchema,
    sponsorship_percent: PercentSchema,
  })
  .refine(sharesFit, 'share and sponsorship together cannot be more than 100%');

const PercentRateSchema = z.object({ effective_from: DateSchema, percent: PercentSchema });

export const GameSchema = z.object({
  name: NameSchema,
  share_basis: z.enum(['game_income', 'total_income']),
  display_order: DisplayOrderSchema,
  disabled_from: DateSchema.nullable(),
  notes: z.string().trim().max(300).nullable(),
  activity_ids: z.array(z.string().uuid()).max(500),
  rate: GameRateSchema.nullable(),
});

export const CategorySchema = z.object({
  name: NameSchema,
  expense_group: z.enum(['direct', 'admin', 'finance']),
  calc_method: z.enum(['manual', 'percent_card', 'percent_income']),
  display_order: DisplayOrderSchema,
  disabled_from: DateSchema.nullable(),
  rate: PercentRateSchema.nullable(),
});

export const TaxRateSchema = PercentRateSchema;

export const ExpenseEntrySchema = z
  .object({
    category_id: z.string().uuid(),
    period_start: DateSchema,
    period_end: DateSchema,
    amount: AmountSchema,
    description: z.string().trim().max(300).nullable(),
  })
  .refine((v) => v.period_end >= v.period_start, 'the end date cannot be before the start date')
  .refine((v) => countDays(v.period_start, v.period_end) <= MAX_REPORT_DAYS, 'the period is longer than a year');

export const DailyEntriesSchema = z.object({
  date: DateSchema,
  rows: z
    .array(
      z
        .object({
          game_id: z.string().uuid(),
          income: AmountSchema.min(0).nullable(),
          card_income: AmountSchema.min(0).nullable(),
          expense_adjustment: AmountSchema,
          note: z.string().trim().max(300).nullable(),
        })
        .refine(
          (r) => r.card_income === null || (r.income !== null && r.card_income <= r.income),
          'card income cannot be more than income'
        )
    )
    .min(1)
    .max(500)
    .refine((rows) => new Set(rows.map((r) => r.game_id)).size === rows.length, 'a game appears twice'),
});

/** At most one of edits and recalculate; with neither, only the note changes. */
export const SnapshotUpdateSchema = z
  .object({
    note: z.string().trim().max(300).nullable(),
    recalculate: z.boolean().optional(),
    edits: z
      .object({
        incomes: z.record(z.string(), AmountSchema.min(0)),
        lines: z.record(z.string(), AmountSchema),
        tax: AmountSchema.min(0).nullable(),
      })
      .nullish(),
  })
  .refine((v) => !(v.recalculate && v.edits), 'choose either edits or recalculate');

export const SnapshotSchema = z.object({
  from: DateSchema,
  to: DateSchema,
  note: z.string().trim().max(300).nullable(),
});

// ---------------------------------------------------------------------------
// Route helper: access check, rate limit and error replies in one place
// ---------------------------------------------------------------------------
export function carnivalRoute<Context = unknown>(
  kind: 'read' | 'write',
  handler: (args: { request: Request; context: Context; userId: string | null }) => Promise<unknown>
) {
  return async (request: Request, context: Context): Promise<Response> => {
    try {
      await requireProfitLossAccess();
      const userId = await getOptionalAdminUserId();
      const limit = kind === 'read' ? RATE_LIMITS.READ_OPERATIONS : RATE_LIMITS.ADMIN_MUTATIONS;
      if (!rateLimit(`profit-loss:carnival:${kind}:${userId ?? 'session'}`, limit.attempts, limit.windowMs)) {
        throw new RateLimitError();
      }

      const result = await handler({ request, context, userId });
      return result instanceof Response ? result : NextResponse.json({ data: result });
    } catch (error) {
      const apiError = describeError(error);
      return NextResponse.json(
        { error: apiError.message, code: apiError.code },
        { status: apiError.statusCode }
      );
    }
  };
}

function describeError(error: unknown): ApiErrorBase {
  const apiError = toApiError(error);
  switch (apiError.code) {
    case '42P01': // table missing
    case 'PGRST202': // function missing
    case 'PGRST205': // table not in the API cache
      return new ApiErrorBase(
        'The Carnival P&L tables are not in the database yet. Run migration 027_create_carnival_pl_module.sql.',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        ERROR_CODES.SERVICE_UNAVAILABLE
      );
    case '23505':
      return new ApiErrorBase('That name or date is already used.', HTTP_STATUS.CONFLICT, ERROR_CODES.DUPLICATE_ENTRY);
    case '23503':
      return new ValidationError('This refers to a record that does not exist, or one that is still in use.');
    case '23514':
    case '22003':
      return new ValidationError('One of the values is outside the allowed range.');
    default:
      return apiError;
  }
}

export async function readBody<T>(request: Request, schema: z.ZodSchema<T>): Promise<T> {
  const result = validateInput(schema, await request.json().catch(() => null));
  if (!result.valid) {
    throw new ValidationError(result.errors.map((e) => e.replace(/^: /, '')).join('; '), result.errors);
  }
  return result.data;
}

export function readId(value: string | null | undefined): string {
  if (!z.string().uuid().safeParse(value).success) throw new ValidationError('Invalid ID');
  return value as string;
}

export function readRange(request: Request): { from: string; to: string } {
  const params = new URL(request.url).searchParams;
  return checkRange(params.get('from'), params.get('to'));
}

export function checkRange(from: unknown, to: unknown): { from: string; to: string } {
  if (!isIsoDate(from) || !isIsoDate(to)) throw new ValidationError('Choose a valid from and to date.');
  if (from > to) throw new ValidationError('From Date cannot be after To Date');
  if (countDays(from, to) > MAX_REPORT_DAYS) throw new ValidationError('Choose a period of one year or less.');
  return { from, to };
}

export async function writeAudit(
  userId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  // The change itself is already saved, so a failed log line must not report failure.
  const { error } = await carnivalDb
    .from('audit_log')
    .insert({ user_id: userId, action, entity_type: entityType, entity_id: entityId, metadata });
  if (error) console.error('Carnival P&L audit log failed:', error.message);
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------
type Page = PromiseLike<{ data: unknown; error: unknown }>;

async function fetchAll<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
  }
}

const allOf = <T>(table: string, columns: string, order: string) =>
  fetchAll<T>((from, to) => carnivalDb.from(table).select(columns).order(order).range(from, to));

const toPercentRate = (r: CarnivalPercentRate): CarnivalPercentRate => ({
  id: r.id,
  effective_from: r.effective_from,
  percent: Number(r.percent),
});

export async function loadCarnivalSettings(): Promise<CarnivalSettings> {
  const [games, gameRates, links, categories, categoryRates, taxRates, activities, users] = await Promise.all([
    allOf<Omit<CarnivalGame, 'rates' | 'activity_ids' | 'vendor_name'>>(
      'carnival_games',
      'id, name, share_basis, display_order, disabled_from, notes',
      'id'
    ),
    allOf<CarnivalGameRate & { game_id: string }>(
      'carnival_game_rates',
      'id, game_id, effective_from, revenue_share_percent, sponsorship_percent',
      'id'
    ),
    allOf<{ activity_id: string; game_id: string }>('carnival_game_activities', 'activity_id, game_id', 'activity_id'),
    allOf<Omit<CarnivalExpenseCategory, 'rates'>>(
      'carnival_expense_categories',
      'id, name, expense_group, calc_method, display_order, disabled_from',
      'id'
    ),
    allOf<CarnivalPercentRate & { category_id: string }>(
      'carnival_expense_category_rates',
      'id, category_id, effective_from, percent',
      'id'
    ),
    allOf<CarnivalPercentRate>('carnival_tax_rates', 'id, effective_from, percent', 'id'),
    allOf<{ id: string; name: string; is_active: boolean; deleted_at: string | null; vendor_id: string | null }>(
      'activities',
      'id, name, is_active, deleted_at, vendor_id',
      'id'
    ),
    allOf<{ id: string; display_name: string }>('users', 'id, display_name', 'id'),
  ]);

  const userNames = new Map(users.map((u) => [u.id, u.display_name]));
  const vendorByActivity = new Map(
    activities.map((a) => [a.id, (a.vendor_id && userNames.get(a.vendor_id)) || null])
  );
  const vendorsOf = (activityIds: string[]) =>
    Array.from(new Set(activityIds.map((id) => vendorByActivity.get(id) ?? null)))
      .filter((name) => name !== null)
      .sort((a, b) => a.localeCompare(b))
      .join(' / ') || null;

  const newestFirst = (a: { effective_from: string }, b: { effective_from: string }) =>
    b.effective_from.localeCompare(a.effective_from);
  const byOrder = (a: { display_order: number; name: string }, b: { display_order: number; name: string }) =>
    a.display_order - b.display_order || a.name.localeCompare(b.name);

  return {
    games: games
      .map((game) => ({ game, activityIds: links.filter((l) => l.game_id === game.id).map((l) => l.activity_id) }))
      .map(({ game, activityIds }) => ({
        ...game,
        rates: gameRates
          .filter((r) => r.game_id === game.id)
          .map((r) => ({
            id: r.id,
            effective_from: r.effective_from,
            revenue_share_percent: Number(r.revenue_share_percent),
            sponsorship_percent: Number(r.sponsorship_percent),
          }))
          .sort(newestFirst),
        activity_ids: activityIds,
        vendor_name: vendorsOf(activityIds),
      }))
      .sort(byOrder),
    categories: categories
      .map((category) => ({
        ...category,
        rates: categoryRates.filter((r) => r.category_id === category.id).map(toPercentRate).sort(newestFirst),
      }))
      .sort(byOrder),
    tax_rates: taxRates.map(toPercentRate).sort(newestFirst),
    activities: activities
      .map((a) => ({
        id: a.id,
        name: a.name,
        is_active: a.is_active && !a.deleted_at,
        vendor_name: vendorByActivity.get(a.id) ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function loadPosSales(from: string, to: string): Promise<CarnivalPosSale[]> {
  const { data, error } = await carnivalDb.rpc('carnival_pos_daily_sales', { p_from: from, p_to: to });
  if (error) throw error;
  return ((data ?? []) as CarnivalPosSale[]).map((row) => ({
    ...row,
    amount: Number(row.amount),
    card_amount: Number(row.card_amount),
    tickets: Number(row.tickets),
  }));
}

async function loadDailyEntries(from: string, to: string): Promise<CarnivalDailyEntry[]> {
  const rows = await fetchAll<CarnivalDailyEntry>((start, end) =>
    carnivalDb
      .from('carnival_daily_entries')
      .select('game_id, entry_date, income, card_income, expense_adjustment, note, source')
      .gte('entry_date', from)
      .lte('entry_date', to)
      .order('id')
      .range(start, end)
  );
  return rows.map((row) => ({
    ...row,
    income: row.income === null ? null : Number(row.income),
    card_income: row.card_income === null ? null : Number(row.card_income),
    expense_adjustment: Number(row.expense_adjustment),
  }));
}

export async function loadExpenseEntries(from: string, to: string): Promise<CarnivalExpenseEntry[]> {
  const rows = await fetchAll<CarnivalExpenseEntry>((start, end) =>
    carnivalDb
      .from('carnival_expense_entries')
      .select('id, category_id, period_start, period_end, amount, description')
      .lte('period_start', to)
      .gte('period_end', from)
      .order('period_start', { ascending: false })
      .order('id')
      .range(start, end)
  );
  return rows.map((row) => ({ ...row, amount: Number(row.amount) }));
}

export async function computeCarnivalReport(from: string, to: string): Promise<CarnivalReport> {
  const [settings, sales, entries, expenses, otherExpenses] = await Promise.all([
    loadCarnivalSettings(),
    loadPosSales(from, to),
    loadDailyEntries(from, to),
    loadExpenseEntries(from, to),
    // Expenses typed on the older P&L overview page. Not part of this statement.
    carnivalDb
      .from('business_expenses')
      .select('id', { count: 'exact', head: true })
      .gte('expense_date', from)
      .lte('expense_date', to),
  ]);
  if (otherExpenses.error) throw otherExpenses.error;

  const report = buildCarnivalReport({
    from,
    to,
    games: settings.games,
    categories: settings.categories,
    taxRates: settings.tax_rates,
    sales,
    entries,
    expenses,
  });

  if (otherExpenses.count) {
    report.statement.warnings.push(
      `${otherExpenses.count} expense(s) from the hidden Overview page fall in this period. They are kept separately and are not included here.`
    );
  }
  return report;
}

export async function loadSnapshot(id: string): Promise<CarnivalSnapshot> {
  const { data, error } = await carnivalDb.from('carnival_pl_snapshots').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new NotFoundError('Snapshot', id);
  return data as CarnivalSnapshot;
}

/** The totals kept beside the statement for the snapshot list. */
export const snapshotTotals = (statement: CarnivalStatement) => ({
  total_income: statement.total_income,
  gross_profit: statement.gross_profit,
  net_profit_before_tax: statement.net_before_tax,
  net_profit_after_tax: statement.net_after_tax,
});

export async function loadCarnivalDay(date: string): Promise<CarnivalDayGame[]> {
  const [settings, sales, entries] = await Promise.all([
    loadCarnivalSettings(),
    loadPosSales(date, date),
    loadDailyEntries(date, date),
  ]);

  return settings.games
    .filter((game) => game.share_basis === 'game_income')
    .map((game) => {
      const own = sales.filter((s) => game.activity_ids.includes(s.activity_id));
      return {
        game_id: game.id,
        name: game.name,
        pos_income: own.reduce((sum, s) => sum + s.amount, 0),
        pos_card_income: own.reduce((sum, s) => sum + s.card_amount, 0),
        entry: entries.find((e) => e.game_id === game.id) ?? null,
        disabled: game.disabled_from !== null && game.disabled_from <= date,
      };
    })
    .filter((row) => !row.disabled || row.pos_income > 0 || row.entry)
    .map((row) => ({
      game_id: row.game_id,
      name: row.name,
      pos_income: row.pos_income,
      pos_card_income: row.pos_card_income,
      entry: row.entry,
    }));
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------
export async function saveGame(
  id: string | null,
  input: z.infer<typeof GameSchema>,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.rpc('carnival_save_game', {
    p_id: id,
    p_name: input.name,
    p_share_basis: input.share_basis,
    p_display_order: input.display_order,
    p_disabled_from: input.disabled_from,
    p_notes: input.notes || null,
    p_activity_ids: input.activity_ids,
    p_effective_from: input.rate?.effective_from ?? null,
    p_revenue_share_percent: input.rate?.revenue_share_percent ?? null,
    p_sponsorship_percent: input.rate?.sponsorship_percent ?? null,
    p_user_id: userId,
  });
  if (error) throw error;
  if (!data) throw new NotFoundError('Game', id ?? undefined);
  await writeAudit(userId, id ? 'CARNIVAL_GAME_UPDATED' : 'CARNIVAL_GAME_CREATED', 'carnival_games', data as string, {
    ...input,
  });
  return { id: data as string };
}

export async function saveCategory(
  id: string | null,
  input: z.infer<typeof CategorySchema>,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.rpc('carnival_save_expense_category', {
    p_id: id,
    p_name: input.name,
    p_expense_group: input.expense_group,
    p_calc_method: input.calc_method,
    p_display_order: input.display_order,
    p_disabled_from: input.disabled_from,
    p_effective_from: input.rate?.effective_from ?? null,
    p_percent: input.rate?.percent ?? null,
    p_user_id: userId,
  });
  if (error) throw error;
  if (!data) throw new NotFoundError('Expense category', id ?? undefined);
  await writeAudit(
    userId,
    id ? 'CARNIVAL_EXPENSE_CATEGORY_UPDATED' : 'CARNIVAL_EXPENSE_CATEGORY_CREATED',
    'carnival_expense_categories',
    data as string,
    { ...input }
  );
  return { id: data as string };
}

export async function saveDailyEntries(
  rows: Array<Omit<CarnivalDailyEntry, 'source'>>,
  source: CarnivalDailyEntry['source'],
  userId: string | null
): Promise<number> {
  const { data, error } = await carnivalDb.rpc('carnival_save_daily_entries', {
    p_rows: rows,
    p_source: source,
    p_user_id: userId,
  });
  if (error) throw error;
  await writeAudit(userId, 'CARNIVAL_DAILY_ENTRIES_SAVED', 'carnival_daily_entries', null, {
    source,
    rows: rows.length,
    dates: Array.from(new Set(rows.map((r) => r.entry_date))).sort(),
  });
  return Number(data ?? 0);
}

/** Refused by the database while daily entries or expenses still use the record. */
export async function deleteSetting(
  table: 'carnival_games' | 'carnival_expense_categories',
  id: string,
  userId: string | null
): Promise<{ id: string }> {
  const { data, error } = await carnivalDb.from(table).delete().eq('id', id).select('id, name').maybeSingle();
  if (error?.code === '23503') {
    throw new ConflictError('This has saved entries, so it cannot be deleted. Disable it instead.');
  }
  if (error) throw error;
  if (!data) throw new NotFoundError('Record', id);
  await writeAudit(userId, 'CARNIVAL_SETTING_DELETED', table, id, { name: data.name });
  return { id };
}
