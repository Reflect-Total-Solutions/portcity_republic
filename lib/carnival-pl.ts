/**
 * Carnival Profit & Loss calculation.
 *
 * Pure functions only (no database, no server imports), so the rules can be tested
 * directly: see tests/carnival-pl.test.ts.
 *
 *   Total income       = POS sales per game, or the entered amount when there is one
 *   Direct expenses    = partner shares + venue charges + direct categories + adjustments
 *   Gross profit       = total income - direct expenses
 *   Net before tax     = gross profit - admin expenses - finance expenses
 *   Tax                = net before tax x tax %, per calendar month, never below zero
 *   Net after tax      = net before tax - tax
 */
import type {
  CarnivalCostLine,
  CarnivalDailyEntry,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalGameLine,
  CarnivalPercentRate,
  CarnivalPeriodRow,
  CarnivalPosSale,
  CarnivalReport,
  CarnivalStatement,
  CarnivalTotals,
  ExpenseGroup,
} from '@/types/carnival-pl';

export const MAX_REPORT_DAYS = 366;

/** Used for months before the first tax rate saved in Settings. */
export const DEFAULT_TAX_PERCENT = 15;

export interface CarnivalReportInput {
  from: string;
  to: string;
  games: CarnivalGame[];
  categories: CarnivalExpenseCategory[];
  taxRates: CarnivalPercentRate[];
  sales: CarnivalPosSale[];
  entries: CarnivalDailyEntry[];
  expenses: CarnivalExpenseEntry[];
}

const DAY_MS = 86_400_000;

export function round2(value: number): number {
  const rounded = Math.round((value + Math.sign(value) * 1e-9) * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** True only for a real calendar date written yyyy-MM-dd (2026-02-30 is refused). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

// Calendar dates only: UTC is used as a neutral calendar, not as a time zone.
function dayNumber(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / DAY_MS;
}

export function countDays(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from) + 1;
}

export function listDays(from: string, to: string): string[] {
  const start = dayNumber(from);
  return Array.from({ length: Math.max(0, countDays(from, to)) }, (_, i) =>
    new Date((start + i) * DAY_MS).toISOString().slice(0, 10)
  );
}

export function monthRange(month: string): { from: string; to: string } {
  const [year, monthNo] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, monthNo, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

/** The rate in force on a day: the latest one that starts on or before it. */
export function rateOn<T extends { effective_from: string }>(rates: T[], date: string): T | null {
  let match: T | null = null;
  for (const rate of rates) {
    if (rate.effective_from <= date && (!match || rate.effective_from > match.effective_from)) {
      match = rate;
    }
  }
  return match;
}

function isDisabledOn(item: { disabled_from: string | null }, date: string): boolean {
  return item.disabled_from !== null && item.disabled_from <= date;
}

function percentLabel(percents: Iterable<number>): string {
  const unique = Array.from(new Set(percents));
  return unique.length ? unique.map((p) => `${p}%`).join(' / ') : '-';
}

function margin(amount: number, income: number): number | null {
  return income > 0 ? amount / income : null;
}

type CostEntry = {
  label: string;
  group: ExpenseGroup;
  order: number;
  amount: number;
  percents: Set<number> | null;
};

type GameTotal = { income: number; tickets: number; cost: number; percents: Set<number> };

const UNASSIGNED = 'unassigned';

/** Collects unrounded amounts for one period. */
class Bucket {
  cardIncome = 0;
  readonly games = new Map<string, GameTotal>();
  readonly costs = new Map<string, CostEntry>();

  addIncome(gameId: string, income: number, card: number, tickets: number): void {
    const game = this.game(gameId);
    game.income += income;
    game.tickets += tickets;
    this.cardIncome += card;
  }

  game(gameId: string): GameTotal {
    let game = this.games.get(gameId);
    if (!game) {
      game = { income: 0, tickets: 0, cost: 0, percents: new Set() };
      this.games.set(gameId, game);
    }
    return game;
  }

  addCost(key: string, info: Omit<CostEntry, 'amount' | 'percents'>, amount: number, percent?: number): void {
    let cost = this.costs.get(key);
    if (!cost) {
      cost = { ...info, amount: 0, percents: null };
      this.costs.set(key, cost);
    }
    cost.amount += amount;
    if (percent !== undefined) {
      cost.percents = (cost.percents ?? new Set()).add(percent);
    }
  }

  /** Lines are rounded first and then added, so the printed lines always add up. */
  group(group: ExpenseGroup): number {
    let total = 0;
    for (const cost of this.costs.values()) {
      if (cost.group === group) total += round2(cost.amount);
    }
    return round2(total);
  }

  income(): number {
    let total = 0;
    for (const game of this.games.values()) total += round2(game.income);
    return round2(total);
  }
}

function buildTotals(bucket: Bucket, taxFor: (netBeforeTax: number) => number): CarnivalTotals {
  const income = bucket.income();
  const direct = bucket.group('direct');
  const admin = bucket.group('admin');
  const finance = bucket.group('finance');
  const gross = round2(income - direct);
  const before = round2(gross - admin - finance);
  const tax = round2(taxFor(before));
  const after = round2(before - tax);

  return {
    total_income: income,
    card_income: round2(bucket.cardIncome),
    total_direct: direct,
    gross_profit: gross,
    gross_margin: margin(gross, income),
    total_admin: admin,
    total_finance: finance,
    net_before_tax: before,
    net_before_tax_margin: margin(before, income),
    tax,
    net_after_tax: after,
    net_after_tax_margin: margin(after, income),
  };
}

export function buildCarnivalReport(input: CarnivalReportInput): CarnivalReport {
  const { from, to } = input;
  const days = listDays(from, to);

  const gameById = new Map(input.games.map((g) => [g.id, g]));
  const gameByActivity = new Map<string, string>();
  for (const game of input.games) {
    if (game.share_basis !== 'game_income') continue;
    for (const activityId of game.activity_ids) gameByActivity.set(activityId, game.id);
  }

  const salesByDay = groupBy(input.sales, (s) => s.date);
  const entriesByDay = groupBy(input.entries, (e) => e.entry_date);
  const venueCharges = input.games.filter((g) => g.share_basis === 'total_income');
  const automatic = input.categories.filter((c) => c.calc_method !== 'manual');
  const categoryById = new Map(input.categories.map((c) => [c.id, c]));

  const whole = new Bucket();
  const months = new Map<string, Bucket>();
  const dayBuckets: Array<{ date: string; bucket: Bucket }> = [];

  const missingShare = new Set<string>();
  const soldWhileDisabled = new Set<string>();
  const missingPercent = new Set<string>();

  for (const date of days) {
    const day = new Bucket();
    const month = getOrCreate(months, date.slice(0, 7), () => new Bucket());
    const targets = [day, month, whole];
    dayBuckets.push({ date, bucket: day });

    // Income: POS sales first, then entered amounts replace them.
    const income = new Map<string, { income: number; card: number; tickets: number }>();
    for (const sale of salesByDay.get(date) ?? []) {
      const row = getOrCreate(income, gameByActivity.get(sale.activity_id) ?? UNASSIGNED, () => ({
        income: 0,
        card: 0,
        tickets: 0,
      }));
      row.income += sale.amount;
      row.card += sale.card_amount;
      row.tickets += sale.tickets;
    }

    for (const entry of entriesByDay.get(date) ?? []) {
      const game = gameById.get(entry.game_id);
      if (!game || game.share_basis !== 'game_income') continue;

      if (entry.income !== null) {
        const pos = income.get(game.id);
        income.set(game.id, {
          income: entry.income,
          card: entry.card_income ?? Math.min(pos?.card ?? 0, entry.income),
          tickets: pos?.tickets ?? 0,
        });
      }

      if (entry.expense_adjustment !== 0) {
        for (const target of targets) {
          target.game(game.id).cost += entry.expense_adjustment;
          target.addCost(
            `adjust:${game.id}`,
            { label: `${game.name} - Other direct cost`, group: 'direct', order: game.display_order + 0.3 },
            entry.expense_adjustment
          );
        }
      }
    }

    let totalIncome = 0;
    let totalCard = 0;
    for (const [gameId, row] of income) {
      totalIncome += row.income;
      totalCard += row.card;
      for (const target of targets) target.addIncome(gameId, row.income, row.card, row.tickets);

      const game = gameById.get(gameId);
      if (!game) continue;
      if (row.income > 0 && isDisabledOn(game, date)) soldWhileDisabled.add(game.name);

      const rate = rateOn(game.rates, date);
      if (!rate) {
        if (row.income > 0) missingShare.add(game.name);
        continue;
      }
      addShare(targets, game, rate, row.income, true);
    }

    for (const game of venueCharges) {
      if (isDisabledOn(game, date)) continue;
      const rate = rateOn(game.rates, date);
      if (rate) addShare(targets, game, rate, totalIncome, false);
      else if (totalIncome > 0) missingShare.add(game.name);
    }

    for (const category of automatic) {
      if (isDisabledOn(category, date)) continue;
      const base = category.calc_method === 'percent_card' ? totalCard : totalIncome;
      const rate = rateOn(category.rates, date);
      if (!rate) {
        if (base > 0) missingPercent.add(category.name);
        continue;
      }
      for (const target of targets) {
        target.addCost(categoryKey(category), categoryInfo(category), (base * rate.percent) / 100, rate.percent);
      }
    }

    for (const expense of input.expenses) {
      if (expense.period_start > date || expense.period_end < date) continue;
      const category = categoryById.get(expense.category_id);
      if (!category) continue;
      const share = expense.amount / countDays(expense.period_start, expense.period_end);
      for (const target of targets) {
        target.addCost(categoryKey(category), categoryInfo(category), share);
      }
    }
  }

  // Tax is worked out per calendar month. A losing month has no tax.
  const taxPercents = new Set<number>();
  const taxRateByMonth = new Map<string, number>();
  const monthRows: CarnivalPeriodRow[] = [];
  let totalTax = 0;

  for (const [month, bucket] of months) {
    const lastDay = days.filter((d) => d.startsWith(month)).at(-1) ?? to;
    const percent = rateOn(input.taxRates, lastDay)?.percent ?? DEFAULT_TAX_PERCENT;
    taxPercents.add(percent);

    const totals = buildTotals(bucket, (net) => (Math.max(0, net) * percent) / 100);
    taxRateByMonth.set(month, totals.net_before_tax > 0 ? percent : 0);
    totalTax += totals.tax;
    monthRows.push({ period: month, ...totals });
  }

  // A losing day inside a profitable month lowers that month's tax, so its own
  // share of the tax is negative. This keeps the daily tax adding up to the month.
  const dayRows: CarnivalPeriodRow[] = dayBuckets.map(({ date, bucket }) => ({
    period: date,
    ...buildTotals(bucket, (net) => (net * (taxRateByMonth.get(date.slice(0, 7)) ?? 0)) / 100),
  }));

  const warnings: string[] = [];
  const unassigned = round2(whole.games.get(UNASSIGNED)?.income ?? 0);
  if (unassigned > 0) {
    warnings.push(
      `POS sales of LKR ${unassigned.toLocaleString('en-US')} are not assigned to a game. They are counted as income with no partner share. Assign the activities in Settings.`
    );
  }
  if (missingShare.size) {
    warnings.push(`No share % is set for part of this period: ${[...missingShare].join(', ')}. 0% was used.`);
  }
  if (missingPercent.size) {
    warnings.push(`No % is set for part of this period: ${[...missingPercent].join(', ')}. 0% was used.`);
  }
  if (soldWhileDisabled.size) {
    warnings.push(`Income was recorded after these games were disabled: ${[...soldWhileDisabled].join(', ')}.`);
  }

  const statement: CarnivalStatement = {
    from_date: from,
    to_date: to,
    ...buildTotals(whole, () => totalTax),
    tax_percent_label: percentLabel(taxPercents),
    games: buildGameLines(whole, input.games, to),
    direct_lines: buildCostLines(whole, 'direct', input, to),
    admin_lines: buildCostLines(whole, 'admin', input, to),
    finance_lines: buildCostLines(whole, 'finance', input, to),
    warnings,
  };

  return { statement, days: dayRows, months: monthRows };
}

function addShare(
  targets: Bucket[],
  game: CarnivalGame,
  rate: { revenue_share_percent: number; sponsorship_percent: number },
  base: number,
  ownIncome: boolean
): void {
  const parts = [
    { kind: 'share', label: 'Revenue Share', percent: rate.revenue_share_percent, order: 0.1 },
    { kind: 'sponsor', label: 'Sponsorship', percent: rate.sponsorship_percent, order: 0.2 },
  ];
  for (const target of targets) {
    for (const part of parts) {
      if (ownIncome) target.game(game.id).percents.add(rate.revenue_share_percent + rate.sponsorship_percent);
      if (part.percent === 0) continue;
      const amount = (base * part.percent) / 100;
      if (ownIncome) target.game(game.id).cost += amount;
      target.addCost(
        `${part.kind}:${game.id}`,
        { label: `${game.name} - ${part.label}`, group: 'direct', order: game.display_order + part.order },
        amount,
        part.percent
      );
    }
  }
}

function buildGameLines(bucket: Bucket, games: CarnivalGame[], to: string): CarnivalGameLine[] {
  const lines: CarnivalGameLine[] = [];
  const add = (id: string | null, name: string, vendor: string | null, total: GameTotal | undefined, label: string) => {
    const income = round2(total?.income ?? 0);
    const cost = round2(total?.cost ?? 0);
    const gross = round2(income - cost);
    lines.push({
      game_id: id,
      name,
      vendor_name: vendor,
      tickets: total?.tickets ?? 0,
      income,
      percent_label: label,
      direct_cost: cost,
      gross_profit: gross,
      gross_margin: margin(gross, income),
    });
  };

  for (const game of [...games].sort(byOrder)) {
    if (game.share_basis !== 'game_income') continue;
    const total = bucket.games.get(game.id);
    const hasFigures = Boolean(total && (total.income !== 0 || total.cost !== 0));
    if (!hasFigures && isDisabledOn(game, to)) continue;
    const current = rateOn(game.rates, to);
    const percents = total?.percents.size
      ? total.percents
      : current
        ? [current.revenue_share_percent + current.sponsorship_percent]
        : [];
    add(game.id, game.name, game.vendor_name, total, percentLabel(percents));
  }

  const unassigned = bucket.games.get(UNASSIGNED);
  if (unassigned) add(null, 'Not assigned to a game', null, unassigned, '-');
  return lines;
}

function buildCostLines(
  bucket: Bucket,
  group: ExpenseGroup,
  input: CarnivalReportInput,
  to: string
): CarnivalCostLine[] {
  const lines = new Map<string, CarnivalCostLine & { order: number }>();

  for (const [key, cost] of bucket.costs) {
    if (cost.group !== group) continue;
    lines.set(key, {
      key,
      label: cost.label,
      percent_label: cost.percents ? percentLabel(cost.percents) : null,
      amount: round2(cost.amount),
      order: cost.order,
    });
  }

  // Enabled categories and partners with no figures are still listed, as in the workbook.
  for (const category of input.categories) {
    const key = categoryKey(category);
    if (category.expense_group !== group || lines.has(key) || isDisabledOn(category, to)) continue;
    lines.set(key, { key, ...categoryInfo(category), percent_label: null, amount: 0 });
  }
  if (group === 'direct') {
    for (const game of input.games) {
      const key = `share:${game.id}`;
      const rate = rateOn(game.rates, to);
      if (lines.has(key) || isDisabledOn(game, to) || !rate?.revenue_share_percent) continue;
      lines.set(key, {
        key,
        label: `${game.name} - Revenue Share`,
        percent_label: `${rate.revenue_share_percent}%`,
        amount: 0,
        order: game.display_order + 0.1,
      });
    }
  }

  const manualIds = new Map(
    input.categories.filter((c) => c.calc_method === 'manual').map((c) => [categoryKey(c), c.id])
  );
  return Array.from(lines.values())
    .sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
    .map(({ key, label, percent_label, amount }) => ({
      key,
      label,
      percent_label,
      amount,
      manual_category_id: manualIds.get(key),
    }));
}

function categoryKey(category: CarnivalExpenseCategory): string {
  return `category:${category.id}`;
}

function categoryInfo(category: CarnivalExpenseCategory) {
  // Direct categories are listed after the partner shares.
  const offset = category.expense_group === 'direct' ? 1_000_000 : 0;
  return {
    label: category.name,
    group: category.expense_group,
    order: offset + category.display_order,
  };
}

function byOrder(
  a: { display_order: number; name: string },
  b: { display_order: number; name: string }
): number {
  return a.display_order - b.display_order || a.name.localeCompare(b.name);
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) getOrCreate(map, key(item), () => [] as T[]).push(item);
  return map;
}

function getOrCreate<K, V>(map: Map<K, V>, key: K, create: () => V): V {
  let value = map.get(key);
  if (value === undefined) {
    value = create();
    map.set(key, value);
  }
  return value;
}

/** Groups rows by vendor, vendors by name and "No vendor" last. Row order is kept. */
export function groupByVendor<T extends { vendor_name?: string | null }>(rows: T[]): Array<{ vendor: string; rows: T[] }> {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const vendor = row.vendor_name ?? null;
    groups.set(vendor, [...(groups.get(vendor) ?? []), row]);
  }
  return Array.from(groups)
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b)))
    .map(([vendor, items]) => ({ vendor: vendor ?? 'No vendor', rows: items }));
}

export interface StatementEdits {
  /** New income by game id, or "unassigned" */
  incomes: Record<string, number>;
  /** New amount by cost line key */
  lines: Record<string, number>;
  /** null = work it out from the new profit */
  tax: number | null;
}

/** Applies typed corrections to a saved statement and works out every total again. */
export function amendStatement(s: CarnivalStatement, edits: StatementEdits): CarnivalStatement {
  const costChange = new Map<string, number>();
  const amend = (items: CarnivalCostLine[]) =>
    items.map((line) => {
      const amount = round2(edits.lines[line.key] ?? line.amount);
      const [kind, id] = line.key.split(':');
      if (kind !== 'category') costChange.set(id, (costChange.get(id) ?? 0) + amount - line.amount);
      return { ...line, amount };
    });
  const sum = (items: Array<{ amount: number }>) => round2(items.reduce((total, item) => total + item.amount, 0));

  const direct_lines = amend(s.direct_lines);
  const admin_lines = amend(s.admin_lines);
  const finance_lines = amend(s.finance_lines);
  const games = s.games.map((game) => {
    const income = round2(edits.incomes[game.game_id ?? UNASSIGNED] ?? game.income);
    const direct_cost = round2(game.direct_cost + (costChange.get(game.game_id ?? '') ?? 0));
    const gross_profit = round2(income - direct_cost);
    return { ...game, income, direct_cost, gross_profit, gross_margin: margin(gross_profit, income) };
  });

  const total_income = round2(games.reduce((total, game) => total + game.income, 0));
  const total_direct = sum(direct_lines);
  const total_admin = sum(admin_lines);
  const total_finance = sum(finance_lines);
  const gross_profit = round2(total_income - total_direct);
  const net_before_tax = round2(gross_profit - total_admin - total_finance);
  const tax = round2(edits.tax ?? amendedTax(s, net_before_tax));
  const net_after_tax = round2(net_before_tax - tax);

  return {
    ...s,
    games,
    direct_lines,
    admin_lines,
    finance_lines,
    total_income,
    total_direct,
    gross_profit,
    gross_margin: margin(gross_profit, total_income),
    total_admin,
    total_finance,
    net_before_tax,
    net_before_tax_margin: margin(net_before_tax, total_income),
    tax,
    net_after_tax,
    net_after_tax_margin: margin(net_after_tax, total_income),
  };
}

function amendedTax(s: CarnivalStatement, net: number): number {
  if (net === s.net_before_tax) return s.tax;
  if (net <= 0) return 0;
  // "15%" is one rate; "15% / 20%" means the rate changed during the period.
  const single = /^([\d.]+)%$/.exec(s.tax_percent_label);
  const percent = single
    ? Number(single[1])
    : s.net_before_tax > 0
      ? (s.tax / s.net_before_tax) * 100
      : DEFAULT_TAX_PERCENT;
  if (s.from_date.slice(0, 7) === s.to_date.slice(0, 7)) return (net * percent) / 100;
  // Several months: a saved statement has no monthly split, so only the difference is taxed.
  return Math.max(0, s.tax + ((net - s.net_before_tax) * percent) / 100);
}
