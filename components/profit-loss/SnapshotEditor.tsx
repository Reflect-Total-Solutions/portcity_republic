'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { amendStatement, type StatementEdits } from '@/lib/carnival-pl';
import type { CarnivalSnapshot } from '@/types/carnival-pl';

import { amountColor, Card, Field, formatAmount, inputClass, type Notice, NoticeBox, sendJson, toNotice } from './shared';

type Values = Record<string, string>;

/** The typed amounts that differ from the saved ones. An empty box keeps the saved amount. */
function changes(values: Values, saved: Array<[string, number]>): Record<string, number> {
  return Object.fromEntries(
    saved
      .filter(([key, amount]) => values[key] !== undefined && values[key] !== '' && Number(values[key]) !== amount)
      .map(([key]) => [key, Number(values[key])])
  );
}

export default function SnapshotEditor({
  snapshot,
  onCancel,
  onSaved,
}: {
  snapshot: CarnivalSnapshot;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const s = snapshot.statement;
  const [note, setNote] = useState(snapshot.note ?? '');
  const [incomes, setIncomes] = useState<Values>({});
  const [lines, setLines] = useState<Values>({});
  const [tax, setTax] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);

  const allLines = [...s.direct_lines, ...s.admin_lines, ...s.finance_lines];
  const edits: StatementEdits = {
    incomes: changes(incomes, s.games.map((g) => [g.game_id ?? 'unassigned', g.income])),
    lines: changes(lines, allLines.map((l) => [l.key, l.amount])),
    tax: tax === '' ? null : Number(tax),
  };
  const hasEdits = Object.keys(edits.incomes).length > 0 || Object.keys(edits.lines).length > 0 || edits.tax !== null;
  const preview = hasEdits ? amendStatement(s, edits) : s;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setNotice(null);
    try {
      await sendJson(`snapshots/${snapshot.id}`, 'PUT', { note: note.trim() || null, edits: hasEdits ? edits : null });
      onSaved();
    } catch (error) {
      setNotice(toNotice(error));
      setIsSaving(false);
    }
  }

  const amountField = (
    key: string,
    label: string,
    saved: number,
    values: Values,
    setValues: (values: Values) => void,
    min?: number
  ) => (
    <Field key={key} label={label}>
      <input
        type="number"
        step="0.01"
        min={min}
        required
        className={`${inputClass} text-right tabular-nums`}
        value={values[key] ?? String(saved)}
        onChange={(e) => setValues({ ...values, [key]: e.target.value })}
      />
    </Field>
  );
  const grid = 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3';
  const groups = [
    { title: 'Direct Expenses / Revenue Share', items: s.direct_lines },
    { title: 'Administration Expenses', items: s.admin_lines },
    { title: 'Finance Expenses', items: s.finance_lines },
  ];
  const totals: Array<[string, number]> = [
    ['Total income', preview.total_income],
    ['Gross profit', preview.gross_profit],
    ['Net before tax', preview.net_before_tax],
    ['Tax', preview.tax],
    ['Net after tax', preview.net_after_tax],
  ];

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
      <Card
        title="Edit Snapshot"
        description="This changes only the saved copy, not your sales or expenses. Totals update by themselves, but partner shares do not follow a changed income: correct those too. If you already corrected the real data, use Recalculate instead."
      >
        <Field label="Note">
          <input className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Card>
      <Card title="Income by Game">
        <div className={grid}>
          {s.games.map((g) => amountField(g.game_id ?? 'unassigned', g.name, g.income, incomes, setIncomes, 0))}
        </div>
      </Card>
      {groups.map((group) =>
        group.items.length ? (
          <Card key={group.title} title={group.title}>
            <div className={grid}>{group.items.map((l) => amountField(l.key, l.label, l.amount, lines, setLines))}</div>
          </Card>
        ) : null
      )}
      <Card title="Tax">
        <div className="max-w-xs">
          <Field label="Provision for income tax">
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="Empty = calculated"
              className={`${inputClass} text-right tabular-nums`}
              value={tax}
              onChange={(e) => setTax(e.target.value)}
            />
          </Field>
        </div>
      </Card>
      <div className="sticky bottom-4 space-y-3 rounded-2xl border border-slate-300 bg-white p-4 shadow-lg">
        <NoticeBox notice={notice} />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {totals.map(([label, amount]) => (
              <div key={label}>
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className={`font-semibold tabular-nums ${amountColor(amount)}`}>{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save changes'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
