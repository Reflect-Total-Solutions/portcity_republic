'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

import SectionNav from '@/components/profit-loss/SectionNav';
import { Button } from '@/components/ui/button';
import { TIMEZONE_COLOMBO } from '@/lib/constants';
import {
  EXPENSE_CATEGORIES,
  type BusinessExpense,
  type ProfitLossSummary,
  type VendorFinancialSummary,
} from '@/types/profit-loss';

function getColomboToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatLkr(amount: number): string {
  const formatted = new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return amount < 0 ? `-LKR ${formatted}` : `LKR ${formatted}`;
}

function formatColomboDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function parseFilenameFromDisposition(disposition: string | null): string | null {
  if (!disposition) return null;
  const match = disposition.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? null;
}

export default function ProfitLossPage() {
  const todayStr = useMemo(() => getColomboToday(), []);

  // Auth state
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Dashboard filters & data
  const [fromDate, setFromDate] = useState(todayStr);
  const [toDate, setToDate] = useState(todayStr);
  const [appliedFrom, setAppliedFrom] = useState(todayStr);
  const [appliedTo, setAppliedTo] = useState(todayStr);
  const [summary, setSummary] = useState<ProfitLossSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Change access code modal
  const [showChangeCodeModal, setShowChangeCodeModal] = useState(false);
  const [currentCodeInput, setCurrentCodeInput] = useState('');
  const [newCodeInput, setNewCodeInput] = useState('');
  const [confirmCodeInput, setConfirmCodeInput] = useState('');
  const [changeCodeError, setChangeCodeError] = useState<string | null>(null);
  const [isChangingCode, setIsChangingCode] = useState(false);

  // Vendor commission edit modal
  const [editingVendor, setEditingVendor] = useState<VendorFinancialSummary | null>(null);
  const [vendorPctInput, setVendorPctInput] = useState('');
  const [vendorEffectiveDate, setVendorEffectiveDate] = useState(todayStr);
  const [vendorNotesInput, setVendorNotesInput] = useState('');
  const [vendorModalError, setVendorModalError] = useState<string | null>(null);
  const [isSavingVendor, setIsSavingVendor] = useState(false);

  // Expense form modal & filters
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<BusinessExpense | null>(null);
  const [expenseName, setExpenseName] = useState('');
  const [expenseCategory, setExpenseCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayStr);
  const [expenseModalError, setExpenseModalError] = useState<string | null>(null);
  const [isSavingExpense, setIsSavingExpense] = useState(false);

  // Expense table filters & delete confirmation
  const [expenseFilterCategory, setExpenseFilterCategory] = useState<string>('ALL');
  const [expenseFilterDate, setExpenseFilterDate] = useState<string>('');
  const [deletingExpense, setDeletingExpense] = useState<BusinessExpense | null>(null);
  const [isDeletingExpense, setIsDeletingExpense] = useState(false);

  const loadSummary = useCallback(async (from: string, to: string) => {
    setIsLoadingSummary(true);
    setDashboardError(null);

    try {
      const params = new URLSearchParams({ from, to });
      const response = await fetch(`/api/profit-loss/summary?${params.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      if (response.status === 401) {
        setIsAuthenticated(false);
        setSummary(null);
        return;
      }

      const payload = (await response.json()) as { data?: ProfitLossSummary; error?: string };
      if (!response.ok || !payload.data) {
        setDashboardError(payload.error ?? 'Failed to load Profit & Loss report');
        return;
      }

      setSummary(payload.data);
    } catch {
      setDashboardError('Unable to load Profit & Loss report. Please try again.');
    } finally {
      setIsLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const res = await fetch('/api/profit-loss/auth', { cache: 'no-store' });
        const data = (await res.json()) as { authenticated?: boolean };
        if (!active) return;
        const authed = Boolean(data.authenticated);
        setIsAuthenticated(authed);
        if (authed) {
          void loadSummary(appliedFrom, appliedTo);
        }
      } catch {
        if (active) setIsAuthenticated(false);
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, [appliedFrom, appliedTo, loadSummary]);

  async function handleVerifyAccessCode(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setIsVerifying(true);

    try {
      const res = await fetch('/api/profit-loss/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: accessCode }),
      });

      const payload = (await res.json()) as { authenticated?: boolean; error?: string };
      if (!res.ok || !payload.authenticated) {
        setAuthError(payload.error ?? 'Invalid access code');
        return;
      }

      setAccessCode('');
      setIsAuthenticated(true);
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setAuthError('Unable to verify access code. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleLockSession() {
    await fetch('/api/profit-loss/auth', { method: 'DELETE' });
    setIsAuthenticated(false);
    setSummary(null);
    setSuccessMessage(null);
  }

  async function handleGenerateReport(e: React.FormEvent) {
    e.preventDefault();
    setSuccessMessage(null);
    setAppliedFrom(fromDate);
    setAppliedTo(toDate);
    await loadSummary(fromDate, toDate);
  }

  async function handleResetFilters() {
    setSuccessMessage(null);
    setFromDate(todayStr);
    setToDate(todayStr);
    setAppliedFrom(todayStr);
    setAppliedTo(todayStr);
    setExpenseFilterCategory('ALL');
    setExpenseFilterDate('');
    await loadSummary(todayStr, todayStr);
  }

  async function handleChangeAccessCode(e: React.FormEvent) {
    e.preventDefault();
    setChangeCodeError(null);
    setIsChangingCode(true);

    try {
      const res = await fetch('/api/profit-loss/auth/change-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentCode: currentCodeInput,
          newCode: newCodeInput,
          confirmNewCode: confirmCodeInput,
        }),
      });

      const payload = (await res.json()) as { success?: boolean; error?: string; message?: string };
      if (!res.ok || !payload.success) {
        setChangeCodeError(payload.error ?? 'Failed to update access code');
        return;
      }

      setShowChangeCodeModal(false);
      setCurrentCodeInput('');
      setNewCodeInput('');
      setConfirmCodeInput('');
      setSuccessMessage(payload.message ?? 'Access code updated successfully.');
    } catch {
      setChangeCodeError('Unable to update access code.');
    } finally {
      setIsChangingCode(false);
    }
  }

  function openEditVendorModal(vendor: VendorFinancialSummary) {
    setEditingVendor(vendor);
    setVendorPctInput(
      vendor.current_commission_percentage !== null ? String(vendor.current_commission_percentage) : ''
    );
    setVendorEffectiveDate(todayStr);
    setVendorNotesInput('');
    setVendorModalError(null);
  }

  async function handleSaveVendorRate(e: React.FormEvent) {
    e.preventDefault();
    if (!editingVendor) return;

    const pct = Number(vendorPctInput);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      setVendorModalError('Enter a valid percentage between 0 and 100.');
      return;
    }

    setIsSavingVendor(true);
    setVendorModalError(null);

    try {
      const res = await fetch('/api/profit-loss/vendors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendor_id: editingVendor.vendor_id,
          commission_percentage: pct,
          effective_from: vendorEffectiveDate,
          notes: vendorNotesInput.trim() || undefined,
        }),
      });

      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setVendorModalError(payload.error ?? 'Failed to save commission percentage');
        return;
      }

      const vendorName = editingVendor.vendor_name;
      setEditingVendor(null);
      setSuccessMessage(`Commission percentage updated for ${vendorName} (${pct}%).`);
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setVendorModalError('Failed to save commission percentage.');
    } finally {
      setIsSavingVendor(false);
    }
  }

  function openAddExpenseModal() {
    setEditingExpense(null);
    setExpenseName('');
    setExpenseCategory(EXPENSE_CATEGORIES[0]);
    setExpenseDescription('');
    setExpenseAmount('');
    setExpenseDate(appliedTo || todayStr);
    setExpenseModalError(null);
    setShowExpenseModal(true);
  }

  function openEditExpenseModal(expense: BusinessExpense) {
    setEditingExpense(expense);
    setExpenseName(expense.expense_name);
    setExpenseCategory(expense.expense_category);
    setExpenseDescription(expense.description ?? '');
    setExpenseAmount(String(expense.amount));
    setExpenseDate(expense.expense_date);
    setExpenseModalError(null);
    setShowExpenseModal(true);
  }

  async function handleSaveExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(expenseAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      setExpenseModalError('Enter a valid non-negative LKR amount.');
      return;
    }

    setIsSavingExpense(true);
    setExpenseModalError(null);

    try {
      const url = editingExpense
        ? `/api/profit-loss/expenses/${editingExpense.id}`
        : '/api/profit-loss/expenses';
      const method = editingExpense ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expense_name: expenseName.trim(),
          expense_category: expenseCategory,
          description: expenseDescription.trim() || null,
          amount: amt,
          expense_date: expenseDate,
        }),
      });

      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setExpenseModalError(payload.error ?? 'Failed to save expense');
        return;
      }

      setShowExpenseModal(false);
      setSuccessMessage(editingExpense ? 'Expense updated successfully.' : 'Expense added successfully.');
      await loadSummary(appliedFrom, appliedTo);
    } catch {
      setExpenseModalError('Failed to save expense.');
    } finally {
      setIsSavingExpense(false);
    }
  }

  async function handleConfirmDeleteExpense() {
    if (!deletingExpense) return;
    setIsDeletingExpense(true);

    try {
      const res = await fetch(`/api/profit-loss/expenses/${deletingExpense.id}`, {
        method: 'DELETE',
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setDashboardError(payload.error ?? 'Failed to delete expense');
      } else {
        setSuccessMessage(`Deleted expense "${deletingExpense.expense_name}".`);
        await loadSummary(appliedFrom, appliedTo);
      }
    } catch {
      setDashboardError('Failed to delete expense.');
    } finally {
      setIsDeletingExpense(false);
      setDeletingExpense(null);
    }
  }

  async function handleExport(format: 'xlsx' | 'pdf') {
    setIsExporting(true);
    setDashboardError(null);

    try {
      const params = new URLSearchParams({
        from: appliedFrom,
        to: appliedTo,
        format,
      });
      const res = await fetch(`/api/profit-loss/export?${params.toString()}`, {
        method: 'GET',
      });

      if (res.status === 401) {
        setIsAuthenticated(false);
        return;
      }

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setDashboardError(err.error ?? 'Failed to export report');
        return;
      }

      const blob = await res.blob();
      const filename =
        parseFilenameFromDisposition(res.headers.get('content-disposition')) ??
        `profit-loss-${appliedFrom}-to-${appliedTo}.${format}`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setDashboardError('Failed to generate export file.');
    } finally {
      setIsExporting(false);
    }
  }

  const filteredExpenses = useMemo(() => {
    const items = summary?.expenses.items ?? [];
    return items.filter((item) => {
      if (expenseFilterCategory !== 'ALL' && item.expense_category !== expenseFilterCategory) {
        return false;
      }
      if (expenseFilterDate && item.expense_date !== expenseFilterDate) {
        return false;
      }
      return true;
    });
  }, [expenseFilterCategory, expenseFilterDate, summary]);

  // Loading state while checking session
  if (checkingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="rounded-2xl border border-slate-200 bg-white px-8 py-6 text-sm text-slate-600 shadow-sm">
          Checking Profit &amp; Loss access session...
        </div>
      </main>
    );
  }

  // Dedicated 6-Digit Access Code Login Screen
  if (!isAuthenticated) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-center text-xl font-bold text-slate-900">
            Profit &amp; Loss Access
          </h1>
          <p className="mt-1 text-center text-sm text-slate-500">
            Enter the 6-digit access code to view financial reports, vendor commissions, and
            expenses.
          </p>

          <form onSubmit={(e) => void handleVerifyAccessCode(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="pl-access-code"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                6-Digit Access Code
              </label>
              <input
                id="pl-access-code"
                type="password"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoFocus
                required
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {authError ? (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{authError}</span>
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full"
              disabled={isVerifying || accessCode.length !== 6}
            >
              {isVerifying ? 'Verifying...' : 'Unlock Profit & Loss'}
            </Button>
          </form>
          <div className="mt-4 text-center">
            <Link href="/admin" className="text-xs font-medium text-slate-500 hover:text-slate-900">
              ← Back to Admin Panel
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const profit = summary?.profit;
  const grossPositive = (profit?.gross_profit_before_expenses ?? 0) >= 0;
  const netPositive = (profit?.net_profit_after_expenses ?? 0) >= 0;

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionNav />

      {/* Header & Top Actions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600">
              Financial Management
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Profit &amp; Loss Management</h1>
            <p className="mt-1 text-sm text-slate-600">
              Real-time POS revenue, historical vendor commissions, business expenses, and net
              profit in LKR (Asia/Colombo).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport('xlsx')}
              disabled={isExporting || isLoadingSummary}
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
              Export Excel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport('pdf')}
              disabled={isExporting || isLoadingSummary}
            >
              <Download className="mr-2 h-4 w-4 text-red-600" />
              Export PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setChangeCodeError(null);
                setShowChangeCodeModal(true);
              }}
            >
              <KeyRound className="mr-2 h-4 w-4" />
              Change Access Code
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleLockSession()}>
              <Lock className="mr-2 h-4 w-4" />
              Lock
            </Button>
          </div>
        </div>

        {/* Date Filter Bar */}
        <form
          onSubmit={(e) => void handleGenerateReport(e)}
          className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex gap-2 lg:col-span-2">
            <Button type="submit" disabled={isLoadingSummary} className="flex-1 sm:flex-none">
              <RefreshCw className={`mr-2 h-4 w-4 ${isLoadingSummary ? 'animate-spin' : ''}`} />
              {isLoadingSummary ? 'Calculating...' : 'Generate Report'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleResetFilters()}
              disabled={isLoadingSummary}
            >
              Reset Filters
            </Button>
          </div>
        </form>

        {dashboardError ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{dashboardError}</span>
          </div>
        ) : null}

        {successMessage ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        ) : null}
      </section>

      {/* 5 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total POS Revenue
          </p>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {summary ? formatLkr(summary.profit.total_pos_revenue) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.revenue.eligible_transaction_count} eligible tickets` : 'Loading'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Vendor Payments
          </p>
          <p className="mt-2 text-xl font-bold text-amber-700">
            {summary ? formatLkr(summary.profit.total_vendor_payments) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Calculated vendor commissions</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Other Expenses
          </p>
          <p className="mt-2 text-xl font-bold text-rose-700">
            {summary ? formatLkr(summary.profit.total_other_expenses) : '-'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.expenses.items.length} expense item(s)` : 'Loading'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Gross Profit Before Expenses
          </p>
          <p
            className={`mt-2 flex items-center gap-1.5 text-xl font-bold ${
              grossPositive ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {grossPositive ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
            <span>{summary ? formatLkr(summary.profit.gross_profit_before_expenses) : '-'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">Revenue − Vendor Payments</p>
        </div>

        <div
          className={`rounded-2xl border p-4 shadow-sm ${
            netPositive ? 'border-emerald-200 bg-emerald-50/60' : 'border-red-200 bg-red-50/60'
          }`}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Net Profit After Expenses
          </p>
          <p
            className={`mt-2 flex items-center gap-1.5 text-xl font-bold ${
              netPositive ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {netPositive ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
            <span>{summary ? formatLkr(summary.profit.net_profit_after_expenses) : '-'}</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">Gross Profit − Other Expenses</p>
        </div>
      </section>

      {/* Vendor Commission Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Vendor Commission Management</h2>
            <p className="text-xs text-slate-500">
              Independent per-vendor commission percentages with historical effective-date tracking.
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase text-slate-500">Total Vendor Payable</p>
            <p className="text-base font-bold text-slate-900">
              {summary ? formatLkr(summary.vendor_payments.total_vendor_payments) : '-'}
            </p>
          </div>
        </div>

        {summary?.vendor_payments.has_any_missing_rate ? (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              One or more vendors do not have a configured commission percentage for all or part of
              this period. Configure a percentage below to calculate their payable amount.
            </span>
          </div>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Vendor</th>
                <th className="py-2.5 pr-4 text-right">Total Sales</th>
                <th className="py-2.5 pr-4 text-right">Commission %</th>
                <th className="py-2.5 pr-4 text-right">Amount Payable</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(summary?.vendor_payments.vendors ?? []).map((vendor) => (
                <tr key={vendor.vendor_id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900">{vendor.vendor_name}</p>
                    <p className="text-xs text-slate-500">
                      {vendor.vendor_email} · {vendor.transaction_count} ticket(s)
                    </p>
                    {vendor.has_missing_rate ? (
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3" />
                        Missing rate
                        {vendor.missing_rate_sales > 0
                          ? ` (${formatLkr(vendor.missing_rate_sales)} unrated)`
                          : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 text-right font-medium text-slate-800">
                    {formatLkr(vendor.total_sales)}
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-800">
                      {vendor.effective_commission_label}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right font-bold text-slate-900">
                    {formatLkr(vendor.commission_payable)}
                  </td>
                  <td className="py-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditVendorModal(vendor)}
                    >
                      <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                      Edit Percentage
                    </Button>
                  </td>
                </tr>
              ))}
              {!isLoadingSummary && (summary?.vendor_payments.vendors ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-sm text-slate-500">
                    No vendors found in the system.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Other Expenses Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Other Expenses Management</h2>
            <p className="text-xs text-slate-500">
              Record and manage operational expenses separately from vendor commissions.
            </p>
          </div>

          <Button type="button" onClick={openAddExpenseModal}>
            <Plus className="mr-1.5 h-4 w-4" />
            Add Expense
          </Button>
        </div>

        {/* Expense Filters */}
        <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500">
              Filter by Category
            </label>
            <select
              value={expenseFilterCategory}
              onChange={(e) => setExpenseFilterCategory(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase text-slate-500">
              Filter by Date
            </label>
            <input
              type="date"
              value={expenseFilterDate}
              onChange={(e) => setExpenseFilterDate(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
            />
          </div>
          {(expenseFilterCategory !== 'ALL' || expenseFilterDate) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setExpenseFilterCategory('ALL');
                setExpenseFilterDate('');
              }}
            >
              Clear Expense Filters
            </Button>
          )}
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2.5 pr-4">Date</th>
                <th className="py-2.5 pr-4">Expense Name</th>
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 pr-4">Description</th>
                <th className="py-2.5 pr-4 text-right">Amount</th>
                <th className="py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredExpenses.map((expense) => (
                <tr key={expense.id}>
                  <td className="py-2.5 pr-4 text-slate-600">{expense.expense_date}</td>
                  <td className="py-2.5 pr-4 font-medium text-slate-900">{expense.expense_name}</td>
                  <td className="py-2.5 pr-4">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      {expense.expense_category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-600">{expense.description || '-'}</td>
                  <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">
                    {formatLkr(expense.amount)}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditExpenseModal(expense)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeletingExpense(expense)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-slate-500">
                    No expenses recorded for the selected filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detailed Financial Report */}
      {summary ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="border-b border-slate-200 pb-3">
            <h2 className="text-lg font-bold text-slate-900">Detailed Financial Report</h2>
            <p className="text-xs text-slate-500">
              Period: {summary.from_date} to {summary.to_date} (Asia/Colombo)
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Revenue Breakdown */}
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">Revenue</h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Cash Sales</dt>
                  <dd className="font-medium text-slate-900">{formatLkr(summary.revenue.cash_sales)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total Card Sales</dt>
                  <dd className="font-medium text-slate-900">{formatLkr(summary.revenue.card_sales)}</dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2 font-bold">
                  <dt className="text-slate-900">Total POS Revenue</dt>
                  <dd className="text-slate-900">{formatLkr(summary.revenue.total_pos_revenue)}</dd>
                </div>
              </dl>
            </div>

            {/* Final Profit Calculation */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                Final Profit Calculation
              </h3>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-600">Total POS Revenue</dt>
                  <dd className="font-semibold text-slate-900">
                    {formatLkr(summary.profit.total_pos_revenue)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Less: Vendor Payments</dt>
                  <dd className="font-semibold text-amber-700">
                    - {formatLkr(summary.profit.total_vendor_payments)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <dt className="font-semibold text-slate-800">Gross Profit Before Expenses</dt>
                  <dd className={`font-bold ${grossPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatLkr(summary.profit.gross_profit_before_expenses)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-600">Less: Other Expenses</dt>
                  <dd className="font-semibold text-rose-700">
                    - {formatLkr(summary.profit.total_other_expenses)}
                  </dd>
                </div>
                <div className="flex justify-between border-t-2 border-slate-300 pt-2 text-base">
                  <dt className="font-bold text-slate-900">Net Profit</dt>
                  <dd className={`font-bold ${netPositive ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatLkr(summary.profit.net_profit_after_expenses)}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      ) : null}

      {/* Modal: Change Access Code */}
      {showChangeCodeModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Change Access Code</h2>
            <p className="mt-1 text-xs text-slate-500">
              Update the 6-digit access code used to unlock the Profit &amp; Loss module.
            </p>

            <form onSubmit={(e) => void handleChangeAccessCode(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Current Access Code
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={currentCodeInput}
                  onChange={(e) =>
                    setCurrentCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  New Access Code (6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newCodeInput}
                  onChange={(e) => setNewCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Confirm New Access Code
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmCodeInput}
                  onChange={(e) =>
                    setConfirmCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tracking-widest"
                />
              </div>

              {changeCodeError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {changeCodeError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowChangeCodeModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isChangingCode}>
                  {isChangingCode ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Edit Vendor Commission Percentage */}
      {editingVendor ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              Edit Commission — {editingVendor.vendor_name}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Previous percentages are preserved for historical reports. The new percentage applies
              from the effective date onwards.
            </p>

            <form onSubmit={(e) => void handleSaveVendorRate(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Commission Percentage (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={vendorPctInput}
                    onChange={(e) => setVendorPctInput(e.target.value)}
                    placeholder="e.g. 30"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Effective From Date
                  </label>
                  <input
                    type="date"
                    required
                    value={vendorEffectiveDate}
                    onChange={(e) => setVendorEffectiveDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={vendorNotesInput}
                  onChange={(e) => setVendorNotesInput(e.target.value)}
                  placeholder="Reason for rate change"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {editingVendor.rate_history.length > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase text-slate-500">Rate History</p>
                  <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-slate-700">
                    {editingVendor.rate_history.map((r) => (
                      <li key={r.id} className="flex justify-between">
                        <span className="font-semibold">{r.commission_percentage}%</span>
                        <span>
                          {formatColomboDateTime(r.effective_from)} →{' '}
                          {r.effective_to ? formatColomboDateTime(r.effective_to) : 'Present'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {vendorModalError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {vendorModalError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingVendor(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingVendor}>
                  {isSavingVendor ? 'Saving...' : 'Save Percentage'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Add / Edit Expense */}
      {showExpenseModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">
              {editingExpense ? 'Edit Expense' : 'Add Expense'}
            </h2>

            <form onSubmit={(e) => void handleSaveExpense(e)} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Expense Name</label>
                <input
                  type="text"
                  required
                  value={expenseName}
                  onChange={(e) => setExpenseName(e.target.value)}
                  placeholder="e.g. Monthly Electricity Bill"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Expense Category
                  </label>
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Expense Date</label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Expense Amount (LKR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  placeholder="Optional details..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {expenseModalError ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {expenseModalError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowExpenseModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingExpense}>
                  {isSavingExpense ? 'Saving...' : 'Save Expense'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Delete Expense Confirmation */}
      {deletingExpense ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Delete Expense?</h2>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-slate-900">{deletingExpense.expense_name}</span> (
              {formatLkr(deletingExpense.amount)})? This action cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeletingExpense(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-red-600 text-white hover:bg-red-700"
                disabled={isDeletingExpense}
                onClick={() => void handleConfirmDeleteExpense()}
              >
                {isDeletingExpense ? 'Deleting...' : 'Delete Expense'}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      </div>
    </main>
  );
}
