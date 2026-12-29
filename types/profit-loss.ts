export const EXPENSE_CATEGORIES = [
  'Electricity',
  'Water',
  'Internet',
  'Staff Payments',
  'Maintenance',
  'Equipment',
  'Transport',
  'Other Expenses',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface VendorCommissionRate {
  id: string;
  vendor_id: string;
  commission_percentage: number;
  effective_from: string;
  effective_to: string | null;
  notes: string | null;
  created_at: string;
}

export interface VendorRateTierBreakdown {
  commission_percentage: number | null;
  sales_amount: number;
  commission_amount: number;
  transaction_count: number;
  effective_from: string | null;
  effective_to: string | null;
}

export interface VendorFinancialSummary {
  vendor_id: string;
  vendor_name: string;
  vendor_email: string;
  is_active: boolean;
  total_sales: number;
  transaction_count: number;
  current_commission_percentage: number | null;
  effective_commission_label: string;
  commission_payable: number;
  has_missing_rate: boolean;
  missing_rate_sales: number;
  rate_tiers: VendorRateTierBreakdown[];
  rate_history: VendorCommissionRate[];
}

export interface BusinessExpense {
  id: string;
  expense_name: string;
  expense_category: string;
  description: string | null;
  amount: number;
  expense_date: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfitLossSummary {
  from_date: string;
  to_date: string;
  revenue: {
    cash_sales: number;
    card_sales: number;
    total_pos_revenue: number;
    eligible_transaction_count: number;
  };
  vendor_payments: {
    total_vendor_payments: number;
    vendors: VendorFinancialSummary[];
    has_any_missing_rate: boolean;
  };
  expenses: {
    total_other_expenses: number;
    items: BusinessExpense[];
  };
  profit: {
    total_pos_revenue: number;
    total_vendor_payments: number;
    gross_profit_before_expenses: number;
    total_other_expenses: number;
    net_profit_after_expenses: number;
  };
}
