'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Save } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalReport, CarnivalSnapshotSummary } from '@/types/carnival-pl';

import ExpenseEntries from './ExpenseEntries';
import PeriodPicker, { type Period } from './PeriodPicker';
import {
  Card,
  formatAmount,
  inputClass,
  linkButton,
  Modal,
  type Notice,
  NoticeBox,
  num,
  PageHeader,
  sendJson,
  td,
  th,
  toNotice,
  useCarnivalData,
  Warnings,
} from './shared';
import StatementTables from './StatementTables';

export default function StatementView({ initialPeriod }: { initialPeriod: Period }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [category, setCategory] = useState<{ id: string; name: string } | null>(null);

  const report = useCarnivalData<CarnivalReport>(`statement?from=${period.from}&to=${period.to}`);
  const snapshots = useCarnivalData<CarnivalSnapshotSummary[]>('snapshots');

  async function run(action: () => Promise<void>) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (error) {
      setNotice(toNotice(error));
    } finally {
      setIsBusy(false);
    }
  }

  const saveSnapshot = () =>
    run(async () => {
      await sendJson('snapshots', 'POST', { ...period, note: note.trim() || null });
      setNote('');
      setNotice({ kind: 'success', text: `Snapshot saved for ${period.from} to ${period.to}.` });
      snapshots.reload();
    });

  const statement = report.data?.statement;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Carnival Profit & Loss"
        description="Income comes from POS sales unless an amount was entered for that game and day."
      >
        <PeriodPicker value={period} onChange={setPeriod} />
      </PageHeader>

      <NoticeBox notice={notice ?? (report.error ? { kind: 'error', text: report.error } : null)} />
      {statement ? (
        <>
          <Warnings items={statement.warnings} />
          <StatementTables statement={statement} onEnterAmount={setCategory} />
        </>
      ) : report.isLoading ? (
        <p className="text-sm text-slate-500">Calculating...</p>
      ) : null}

      <Card
        title="Saved Snapshots"
        description="A snapshot keeps the statement as it is now, even if sales, expenses or percentages change later. Open one to view, edit, print or download it."
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className={`${inputClass} max-w-xs`}
            placeholder="Note (optional)"
            aria-label="Snapshot note"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button type="button" onClick={() => void saveSnapshot()} disabled={isBusy || !report.data || report.isLoading}>
            <Save className="mr-1 h-4 w-4" />
            Save {period.from} to {period.to}
          </Button>
        </div>
        {snapshots.error ? <NoticeBox notice={{ kind: 'error', text: snapshots.error }} /> : null}
        {snapshots.data?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Period</th>
                  <th className={th}>Saved</th>
                  <th className={th}>Note</th>
                  <th className={`${th} text-right`}>Income</th>
                  <th className={`${th} text-right`}>Net after tax</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {snapshots.data.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      {s.from_date} to {s.to_date}
                    </td>
                    <td className={td}>{formatColomboDateTime(new Date(s.created_at))}</td>
                    <td className={`${td} text-slate-600`}>{s.note ?? '-'}</td>
                    <td className={`${td} ${num}`}>{formatAmount(Number(s.total_income))}</td>
                    <td className={`${td} ${num}`}>{formatAmount(Number(s.net_profit_after_tax))}</td>
                    <td className="text-right">
                      <Link href={`/profit-loss/carnival/snapshots/${s.id}`} className={linkButton}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : snapshots.data ? (
          <p className="text-sm text-slate-500">No snapshots saved yet.</p>
        ) : null}
      </Card>

      {category ? (
        <Modal title={category.name}>
          <div className="space-y-4">
            <ExpenseEntries period={period} category={category} onSaved={report.reload} />
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => setCategory(null)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
