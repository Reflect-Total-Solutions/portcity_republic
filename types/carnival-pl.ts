export type ShareBasis = 'game_income' | 'total_income';
export type ExpenseGroup = 'direct' | 'admin' | 'finance';
export type CalcMethod = 'manual' | 'percent_card' | 'percent_income';

export interface CarnivalGameRate {
  id: string;
  effective_from: string;
  revenue_share_percent: number;
  sponsorship_percent: number;
}

export interface CarnivalGame {
  id: string;
  name: string;
  share_basis: ShareBasis;
  display_order: number;
  disabled_from: string | null;
  notes: string | null;
  rates: CarnivalGameRate[];
  activity_ids: string[];
  /** Vendor(s) of the linked POS activities, e.g. "A" or "A / B" */
  vendor_name: string | null;
}

export interface CarnivalPercentRate {
  id: string;
  effective_from: string;
  percent: number;
}

export interface CarnivalExpenseCategory {
  id: string;
  name: string;
  expense_group: ExpenseGroup;
  calc_method: CalcMethod;
  display_order: number;
  disabled_from: string | null;
  rates: CarnivalPercentRate[];
}

export interface CarnivalActivityOption {
  id: string;
  name: string;
  is_active: boolean;
  vendor_name: string | null;
}

export interface CarnivalSettings {
  games: CarnivalGame[];
  categories: CarnivalExpenseCategory[];
  tax_rates: CarnivalPercentRate[];
  activities: CarnivalActivityOption[];
}

/** POS sales of one activity on one Colombo day. */
export interface CarnivalPosSale {
  date: string;
  activity_id: string;
  amount: number;
  card_amount: number;
  tickets: number;
}

export interface CarnivalDailyEntry {
  game_id: string;
  entry_date: string;
  /** null = use the POS sales */
  income: number | null;
  card_income: number | null;
  expense_adjustment: number;
  note: string | null;
  source: 'manual' | 'import';
}

export interface CarnivalExpenseEntry {
  id: string;
  category_id: string;
  period_start: string;
  period_end: string;
  amount: number;
  description: string | null;
}

export interface CarnivalGameLine {
  game_id: string | null;
  name: string;
  /** Missing in snapshots saved before vendors were shown */
  vendor_name?: string | null;
  tickets: number;
  income: number;
  percent_label: string;
  direct_cost: number;
  gross_profit: number;
  gross_margin: number | null;
}

export interface CarnivalCostLine {
  key: string;
  label: string;
  percent_label: string | null;
  amount: number;
  /** Set when the amount is entered by hand, so the statement can offer it */
  manual_category_id?: string;
}

export interface CarnivalTotals {
  total_income: number;
  card_income: number;
  total_direct: number;
  gross_profit: number;
  gross_margin: number | null;
  total_admin: number;
  total_finance: number;
  net_before_tax: number;
  net_before_tax_margin: number | null;
  tax: number;
  net_after_tax: number;
  net_after_tax_margin: number | null;
}

export interface CarnivalPeriodRow extends CarnivalTotals {
  /** yyyy-MM-dd for a day, yyyy-MM for a month */
  period: string;
}

export interface CarnivalStatement extends CarnivalTotals {
  from_date: string;
  to_date: string;
  tax_percent_label: string;
  games: CarnivalGameLine[];
  direct_lines: CarnivalCostLine[];
  admin_lines: CarnivalCostLine[];
  finance_lines: CarnivalCostLine[];
  warnings: string[];
  /** Set when the figures of a saved snapshot were changed later */
  changed?: { at: string; how: 'edited' | 'recalculated' };
}

export interface CarnivalReport {
  statement: CarnivalStatement;
  days: CarnivalPeriodRow[];
  months: CarnivalPeriodRow[];
}

export interface CarnivalSnapshotSummary {
  id: string;
  from_date: string;
  to_date: string;
  total_income: number;
  gross_profit: number;
  net_profit_before_tax: number;
  net_profit_after_tax: number;
  note: string | null;
  created_at: string;
}

export interface CarnivalSnapshot extends CarnivalSnapshotSummary {
  statement: CarnivalStatement;
}

/** One game on one day, as shown on the daily entry form. */
export interface CarnivalDayGame {
  game_id: string;
  name: string;
  pos_income: number;
  pos_card_income: number;
  entry: CarnivalDailyEntry | null;
}
