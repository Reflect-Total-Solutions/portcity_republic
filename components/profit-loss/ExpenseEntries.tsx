'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { monthRange } from '@/lib/carnival-pl';
import type { CarnivalExpenseEntry, CarnivalSettings } from '@/types/carnival-pl';

import type { Period } from './PeriodPicker';
import {
  callApi,
  Card,
  Field,
  formatAmount,
  inputClass,
  type Notice,
  NoticeBox,
  num,
  parseAmount,
  sendJson,
  td,
  th,
  toNotice,
  useCarnivalData,
} from './shared';

const GROUPS = [
  { value: 'direct', label: 'Direct' },
  { value: 'admin', label: 'Administration' },
  { value: 'finance', label: 'Finance' },
] as const;

/** With a category, only that category's amounts are shown and entered. */
export default function ExpenseEntries({
  period,
  category,
  onSaved,
}: {
  period: Period;
  category?: { id: string; name: string };
  onSaved: () => void;
}) {
  const settings = useCarnivalData<CarnivalSettings>('settings');
  const entries = useCarnivalData<CarnivalExpenseEntry[]>(`expenses?from=${period.from}&to=${period.to}`);

  // For one category the dates are those of the statement, so it shows exactly the amount typed.
  const dates = category ? period : monthRange(period.from.slice(0, 7));
  const blank = {
    category_id: category?.id ?? '',
    amount: '',
    period_start: dates.from,
    period_end: dates.to,
    description: '',
  };
  const [form, setForm] = useState(blank);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);

  const categories = settings.data?.categories ?? [];
  const nameOf = (id: string) => categories.find((c) => c.id === id)?.name ?? category?.name ?? '-';
  const rows = (entries.data ?? []).filter((entry) => !category || entry.category_id === category.id);

  async function run(action: () => Promise<unknown>, message: string) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ kind: 'success', text: message });
      entries.reload();
      onSaved();
      return true;
    } catch (error) {
      setNotice(toNotice(error));
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    // Checked here, not by the browser: Safari can refuse a form without a clear message.
    const fail = (text: string) => setNotice({ kind: 'error', text });
    const amount = parseAmount(form.amount);
    if (!form.category_id) return fail('Choose a category.');
    if (amount === null) return fail('Type the amount as a number, for example 25000 or 25,000.50.');
    if (amount === 0) return fail('The amount cannot be 0. To remove an expense, use Delete.');
    if (!form.period_start || !form.period_end) return fail('Choose both dates.');
    if (form.period_end < form.period_start) return fail('The To date cannot be before the From date.');

    const body = { ...form, amount, description: form.description.trim() || null };
    const saved = await run(
      () => (editingId ? sendJson(`expenses/${editingId}`, 'PUT', body) : sendJson('expenses', 'POST', body)),
      `${nameOf(form.category_id)}: LKR ${formatAmount(body.amount)} saved.`
    );
    if (saved) {
      setEditingId(null);
      // Keep the dates, so a month's bills can be entered one after another.
      setForm({ ...form, category_id: blank.category_id, amount: '', description: '' });
    }
  }

  async function handleDelete(entry: CarnivalExpenseEntry) {
    if (!window.confirm(`Delete ${nameOf(entry.category_id)}, LKR ${formatAmount(entry.amount)}? This cannot be undone.`)) return;
    if (await run(() => callApi(`expenses/${entry.id}`, { method: 'DELETE' }), 'Expense deleted.')) {
      if (editingId === entry.id) {
        setEditingId(null);
        setForm(blank);
      }
    }
  }

  return (
    <>
      <Card
        title={editingId ? 'Edit Expense' : 'Add Expense'}
        description={
          category
            ? 'The amount is spread evenly over these dates. If you choose dates outside the statement, it shows only the part inside.'
            : 'For a monthly bill choose the whole month: it is spread evenly over the days. For a one-day cost use the same date twice.'
        }
      >
        <form noValidate onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className={`grid grid-cols-1 gap-3 ${category ? 'sm:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'}`}>
            {category ? null : (
              <Field label="Category">
                <select
                  required
                  className={inputClass}
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                >
                  <option value="">Choose...</option>
                  {GROUPS.map((group) => (
                    <optgroup key={group.value} label={group.label}>
                      {categories
                        .filter(
                          (c) =>
                            c.expense_group === group.value &&
                            (c.id === form.category_id || !c.disabled_from || c.disabled_from > form.period_start)
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {c.calc_method === 'manual' ? '' : ' (automatic; adds to it)'}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Amount (LKR)">
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="25,000.00"
                autoFocus={Boolean(category)}
                className={inputClass}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="From date">
              <input
                type="date"
                required
                className={inputClass}
                value={form.period_start}
                onChange={(e) => setForm({ ...form, period_start: e.target.value })}
              />
            </Field>
            <Field label="To date">
              <input
                type="date"
                required
                min={form.period_start}
                className={inputClass}
                value={form.period_end}
                onChange={(e) => setForm({ ...form, period_end: e.target.value })}
              />
            </Field>
          </div>
          <Field label="Description (optional)">
            <input
              className={inputClass}
              maxLength={300}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <NoticeBox notice={notice ?? (settings.error ? { kind: 'error', text: settings.error } : null)} />
          <div className="flex gap-2">
            <Button type="submit" disabled={isBusy}>
              {isBusy ? 'Saving...' : editingId ? 'Save changes' : 'Add expense'}
            </Button>
            {editingId ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setEditingId(null);
                  setForm(blank);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </Card>

      <Card title="Expenses in This Period" description={`Entries that touch ${period.from} to ${period.to}. Amounts are for the full entry.`}>
        {entries.error ? <NoticeBox notice={{ kind: 'error', text: entries.error }} /> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={th}>Category</th>
                <th className={th}>Dates</th>
                <th className={th}>Description</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td className={`${td} font-medium text-slate-900`}>{nameOf(entry.category_id)}</td>
                  <td className={`${td} whitespace-nowrap text-slate-600`}>
                    {entry.period_start === entry.period_end
                      ? entry.period_start
                      : `${entry.period_start} to ${entry.period_end}`}
                  </td>
                  <td className={`${td} text-slate-600`}>{entry.description ?? '-'}</td>
                  <td className={`${td} ${num}`}>{formatAmount(entry.amount)}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => {
                        setEditingId(entry.id);
                        setNotice(null);
                        setForm({
                          category_id: entry.category_id,
                          amount: String(entry.amount),
                          period_start: entry.period_start,
                          period_end: entry.period_end,
                          description: entry.description ?? '',
                        });
                      }}
                    >
                      Edit
                    </Button>{' '}
                    <Button type="button" size="sm" variant="destructive" disabled={isBusy} onClick={() => void handleDelete(entry)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
              {entries.data && rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No expenses entered for this period.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
