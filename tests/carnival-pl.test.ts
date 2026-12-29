/**
 * Carnival P&L calculation tests. Run with: npm test
 *
 * The November case uses POS sales per activity (2026-12-20 backup) and the expense
 * figures of the "November P&L" workbook.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { amendStatement, buildCarnivalReport, isIsoDate, listDays, monthRange, rateOn } from '../lib/carnival-pl';
import type {
  CarnivalDailyEntry,
  CarnivalExpenseCategory,
  CarnivalExpenseEntry,
  CarnivalGame,
  CarnivalPosSale,
} from '../types/carnival-pl';

const START = '2026-09-01';

function game(
  name: string,
  share: number,
  activities: string[] = [],
  extra: Partial<CarnivalGame> & { sponsorship?: number } = {}
): CarnivalGame {
  const { sponsorship = 0, ...rest } = extra;
  return {
    id: name,
    name,
    share_basis: 'game_income',
    display_order: 10,
    disabled_from: null,
    notes: null,
    activity_ids: activities,
    vendor_name: null,
    rates: [
      { id: `${name}-r`, effective_from: START, revenue_share_percent: share, sponsorship_percent: sponsorship },
    ],
    ...rest,
  };
}

function category(
  name: string,
  group: CarnivalExpenseCategory['expense_group'],
  percent?: number
): CarnivalExpenseCategory {
  return {
    id: name,
    name,
    expense_group: group,
    calc_method: percent === undefined ? 'manual' : 'percent_card',
    display_order: 10,
    disabled_from: null,
    rates: percent === undefined ? [] : [{ id: `${name}-r`, effective_from: START, percent }],
  };
}

const sale = (date: string, activity_id: string, amount: number, card_amount = 0): CarnivalPosSale => ({
  date,
  activity_id,
  amount,
  card_amount,
  tickets: 1,
});

const expense = (category_id: string, amount: number, start: string, end = start): CarnivalExpenseEntry => ({
  id: `${category_id}-${start}`,
  category_id,
  amount,
  period_start: start,
  period_end: end,
  description: null,
});

const entry = (game_id: string, entry_date: string, values: Partial<CarnivalDailyEntry>): CarnivalDailyEntry => ({
  game_id,
  entry_date,
  income: null,
  card_income: null,
  expense_adjustment: 0,
  note: null,
  source: 'manual',
  ...values,
});

const VENUE = game('Port City', 8, [], { share_basis: 'total_income', sponsorship: 8 });
const TAX = [{ id: 't', effective_from: START, percent: 15 }];
const base = { categories: [], taxRates: TAX, entries: [], expenses: [] };

// ---------------------------------------------------------------------------
// November 2026
// ---------------------------------------------------------------------------
const NOV = monthRange('2026-11');

function november(dcEventsShare: number, facePaintingShare: number) {
  const income: Array<[string, number]> = [
    ['Emerging Media', 1086500],
    ['AVR', 569500],
    ['AVR - Cricket', 19000],
    ['Train', 399000],
    ['DC Events', 409500],
    ['Ammar', 253500],
    ['Red and Pink', 337500],
    ['RC Car', 115000],
    ['Face Painting', 111500],
    ['Own Games', 2108000],
  ];
  const shares: Record<string, number> = {
    'Emerging Media': 30,
    AVR: 35,
    'AVR - Cricket': 40,
    Train: 60,
    'DC Events': dcEventsShare,
    Ammar: 50,
    'Red and Pink': 50,
    'RC Car': 60,
    'Face Painting': facePaintingShare,
    'Own Games': 0,
  };
  // Spread each game over two days so the month is really added up from days.
  const sales = income.flatMap(([name, amount]) => [
    sale('2026-11-07', name, amount * 0.25),
    sale('2026-11-21', name, amount * 0.75),
  ]);

  return buildCarnivalReport({
    ...NOV,
    games: [VENUE, ...income.map(([name]) => game(name, shares[name], [name]))],
    categories: [
      category('Salaries', 'admin'),
      category('Card Commission', 'admin'),
      category('Electricity', 'admin'),
      category('Repair', 'admin'),
      category('Security', 'admin'),
      category('Telecom', 'admin'),
      category('Bank Charges', 'finance'),
    ],
    taxRates: TAX,
    sales,
    entries: [],
    expenses: [
      expense('Salaries', 1524456.98, NOV.from, NOV.to),
      expense('Card Commission', 34905.25, NOV.from, NOV.to),
      expense('Electricity', 182984.16, NOV.from, NOV.to),
      expense('Repair', 275600, NOV.from, NOV.to),
      expense('Security', 183000, NOV.from, NOV.to),
      expense('Telecom', 1598, NOV.from, NOV.to),
      expense('Bank Charges', 675, NOV.from, NOV.to),
    ],
  });
}

test('November: matches the workbook with the percentages it really used', () => {
  // The workbook amount for DC Events is 60% of its sales (the label says 70%),
  // and it has no amount for Face Painting.
  const { statement: s, months } = november(60, 0);
  const line = (label: string) => s.direct_lines.find((l) => l.label === label)?.amount;

  assert.equal(s.total_income, 5409000);
  assert.equal(line('Port City - Revenue Share'), 432720);
  assert.equal(line('Port City - Sponsorship'), 432720);
  assert.equal(line('Emerging Media - Revenue Share'), 325950);
  assert.equal(line('AVR - Revenue Share'), 199325);
  assert.equal(line('AVR - Cricket - Revenue Share'), 7600);
  assert.equal(line('Train - Revenue Share'), 239400);
  assert.equal(line('DC Events - Revenue Share'), 245700);
  assert.equal(line('Ammar - Revenue Share'), 126750);
  assert.equal(line('Red and Pink - Revenue Share'), 168750);
  assert.equal(line('RC Car - Revenue Share'), 69000);
  assert.equal(s.gross_profit, 3161085);
  assert.equal(s.total_admin, 2202544.39);
  assert.equal(s.total_finance, 675);
  assert.equal(s.net_before_tax, 957865.61);
  assert.equal(s.tax, 143679.84);
  assert.equal(s.net_after_tax, 814185.77);
  assert.equal(s.net_before_tax_margin?.toFixed(6), '0.177087');
  assert.equal(s.net_after_tax_margin?.toFixed(6), '0.150524');
  assert.equal(months.length, 1);
  assert.equal(months[0].net_after_tax, s.net_after_tax);
});

test('November: DC Events at 70% and Face Painting at 50% cost 96,700 more', () => {
  const { statement: s } = november(70, 50);
  assert.equal(s.gross_profit, 3161085 - 40950 - 55750);
  assert.equal(s.net_before_tax, 861165.61);
  assert.equal(s.tax, 129174.84);
});

test('November: the daily rows add up to the month', () => {
  const { statement: s, days } = november(60, 0);
  assert.equal(days.length, 30);
  const sum = (key: 'total_income' | 'gross_profit' | 'net_before_tax' | 'tax' | 'net_after_tax') =>
    days.reduce((total, d) => total + d[key], 0);
  assert.equal(sum('total_income'), s.total_income);
  // Each day is rounded to cents, so allow one cent per line per day.
  for (const key of ['gross_profit', 'net_before_tax', 'tax', 'net_after_tax'] as const) {
    assert.ok(Math.abs(sum(key) - s[key]) < 1, `${key}: ${sum(key)} vs ${s[key]}`);
  }
});

// ---------------------------------------------------------------------------
// One sample day, worked out by hand
// ---------------------------------------------------------------------------
test('sample day: every step', () => {
  const { statement: s, days } = buildCarnivalReport({
    from: '2026-11-14',
    to: '2026-11-14',
    games: [VENUE, game('AVR', 35, ['bouncer']), game('Own', 0, ['disco'])],
    categories: [category('Card Commission', 'admin', 2.15), category('Security', 'admin'), category('Bank', 'finance')],
    taxRates: TAX,
    sales: [sale('2026-11-14', 'bouncer', 40000, 10000), sale('2026-11-14', 'disco', 60000, 30000)],
    entries: [entry('AVR', '2026-11-14', { expense_adjustment: 500 })],
    // 30,000 over November = 1,000 a day
    expenses: [expense('Security', 30000, '2026-11-01', '2026-11-30'), expense('Bank', 25, '2026-11-14')],
  });

  assert.equal(s.total_income, 100000);
  assert.equal(s.total_direct, 8000 + 8000 + 14000 + 500);
  assert.equal(s.gross_profit, 69500);
  assert.equal(s.gross_margin, 0.695);
  assert.equal(s.total_admin, 860 + 1000);
  assert.equal(s.total_finance, 25);
  assert.equal(s.net_before_tax, 67615);
  assert.equal(s.tax, 10142.25);
  assert.equal(s.net_after_tax, 57472.75);
  assert.equal(days[0].net_after_tax, 57472.75);

  const avr = s.games.find((g) => g.name === 'AVR');
  assert.equal(avr?.direct_cost, 14500);
  assert.equal(avr?.gross_profit, 25500);
});

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------
test('an entered income replaces POS sales, zero included; without one POS is used', () => {
  const run = (entries: CarnivalDailyEntry[]) =>
    buildCarnivalReport({
      ...base,
      from: '2026-11-14',
      to: '2026-11-14',
      games: [game('A', 50, ['a'])],
      sales: [sale('2026-11-14', 'a', 1000, 400)],
      entries,
    }).statement;

  assert.equal(run([]).total_income, 1000);
  assert.equal(run([entry('A', '2026-11-14', { income: 1500, card_income: 700 })]).total_income, 1500);
  assert.equal(run([entry('A', '2026-11-14', { income: 1500, card_income: 700 })]).card_income, 700);
  assert.equal(run([entry('A', '2026-11-14', { income: 0 })]).total_income, 0);
  assert.equal(run([entry('A', '2026-11-14', { income: 0 })]).card_income, 0);
  assert.equal(run([entry('A', '2026-11-14', { expense_adjustment: 10 })]).total_income, 1000);
});

test('a new percentage does not change earlier days', () => {
  const g = game('A', 30, ['a']);
  g.rates.push({ id: 'r2', effective_from: '2026-11-15', revenue_share_percent: 40, sponsorship_percent: 0 });
  const { days, statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-15',
    games: [g],
    sales: [sale('2026-11-14', 'a', 1000), sale('2026-11-15', 'a', 1000)],
  });
  assert.deepEqual(days.map((d) => d.total_direct), [300, 400]);
  assert.equal(statement.games[0].percent_label, '30% / 40%');
});

test('tax is per month: a losing month pays none and does not reduce another month', () => {
  const { statement: s, months, days } = buildCarnivalReport({
    ...base,
    from: '2026-10-01',
    to: '2026-11-30',
    games: [game('A', 0, ['a'])],
    categories: [category('Repair', 'admin')],
    sales: [sale('2026-10-10', 'a', 1000), sale('2026-11-10', 'a', 1000)],
    expenses: [expense('Repair', 5000, '2026-10-12'), expense('Repair', 200, '2026-11-12')],
  });
  assert.deepEqual(months.map((m) => m.tax), [0, 120]);
  assert.equal(s.tax, 120);
  assert.equal(s.net_before_tax, -3200);
  assert.equal(s.net_after_tax, -3320);
  // The losing day in November offsets the winning one: 150 - 30 = 120.
  assert.equal(days.reduce((t, d) => t + d.tax, 0), 120);
});

test('unassigned POS sales are counted as income and reported', () => {
  const { statement: s } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-14',
    games: [VENUE],
    sales: [sale('2026-11-14', 'unknown', 1000)],
  });
  assert.equal(s.total_income, 1000);
  assert.equal(s.total_direct, 160);
  assert.equal(s.games.at(-1)?.name, 'Not assigned to a game');
  assert.match(s.warnings[0], /not assigned/);
});

test('a disabled venue charge stops from its date; a disabled game keeps its share', () => {
  const { days, statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-14',
    to: '2026-11-15',
    games: [{ ...VENUE, disabled_from: '2026-11-15' }, game('A', 50, ['a'], { disabled_from: '2026-11-15' })],
    sales: [sale('2026-11-14', 'a', 1000), sale('2026-11-15', 'a', 1000)],
  });
  assert.deepEqual(days.map((d) => d.total_direct), [660, 500]);
  assert.ok(statement.warnings.some((w) => /disabled/.test(w)));
});

test('an expense is spread over its period, and only the days in range count', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-10',
    games: [],
    categories: [category('Salaries', 'admin')],
    sales: [],
    expenses: [expense('Salaries', 300, '2026-11-01', '2026-11-30')],
  });
  assert.equal(statement.total_admin, 100);
  assert.equal(statement.gross_margin, null);
  assert.equal(statement.tax, 0);
});

test('tax is 15% until a rate is saved, then the saved rate applies from its date', () => {
  const run = (taxRates: typeof TAX) =>
    buildCarnivalReport({
      ...base,
      taxRates,
      from: '2026-10-01',
      to: '2026-11-30',
      games: [game('A', 0, ['a'])],
      sales: [sale('2026-10-10', 'a', 1000), sale('2026-11-10', 'a', 1000)],
    }).months.map((m) => m.tax);
  assert.deepEqual(run([]), [150, 150]);
  assert.deepEqual(run([{ id: 'n', effective_from: '2026-11-01', percent: 30 }]), [150, 300]);
});

test('game lines carry their vendor, and only hand-entered categories can be entered', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-28',
    games: [game('A', 0, ['a'], { vendor_name: 'Vendor 1' })],
    categories: [category('Salaries', 'admin'), category('Commission', 'admin', 2)],
    sales: [sale('2026-11-10', 'a', 1000), sale('2026-11-10', 'other', 500)],
    // Entered for exactly the statement's dates: shown exactly as typed.
    expenses: [
      { id: 'e', category_id: 'Salaries', period_start: '2026-11-01', period_end: '2026-11-28', amount: 100000.01, description: null },
    ],
  });
  assert.deepEqual(statement.games.map((g) => [g.name, g.vendor_name]), [
    ['A', 'Vendor 1'],
    ['Not assigned to a game', null],
  ]);
  const line = (label: string) => statement.admin_lines.find((l) => l.label === label);
  assert.equal(line('Salaries')?.manual_category_id, 'Salaries');
  assert.equal(line('Salaries')?.amount, 100000.01);
  assert.equal(line('Commission')?.manual_category_id, undefined);
});

test('editing a snapshot works out every total again', () => {
  const { statement } = buildCarnivalReport({
    ...base,
    from: '2026-11-01',
    to: '2026-11-30',
    games: [game('A', 30, ['a'])],
    categories: [category('Salaries', 'admin')],
    sales: [sale('2026-11-10', 'a', 100000)],
  });
  const none = { incomes: {}, lines: {}, tax: null };
  assert.deepEqual(amendStatement(statement, none), statement);

  const edited = amendStatement(statement, { ...none, incomes: { A: 200000 }, lines: { 'share:A': 60000, 'category:Salaries': 40000 } });
  assert.equal(edited.gross_profit, 140000);
  assert.equal(edited.games[0].direct_cost, 60000);
  assert.equal(edited.net_before_tax, 100000);
  assert.equal(edited.tax, 15000);
  assert.equal(edited.net_after_tax, 85000);
  assert.equal(amendStatement(statement, { ...none, tax: 1 }).net_after_tax, 69999);
  assert.equal(amendStatement(statement, { ...none, lines: { 'category:Salaries': 90000 } }).tax, 0);
});

test('dates', () => {
  assert.deepEqual(monthRange('2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepEqual(listDays('2026-12-31', '2027-01-01'), ['2026-12-31', '2027-01-01']);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('2026-13-01'), false);
  assert.equal(isIsoDate('2026-11-30'), true);
  assert.equal(rateOn([{ effective_from: '2026-11-02' }], '2026-11-01'), null);
});
