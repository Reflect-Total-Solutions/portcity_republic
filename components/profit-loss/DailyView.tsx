'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import type { CarnivalPeriodRow, CarnivalReport } from '@/types/carnival-pl';

import DayEntryForm from './DayEntryForm';
import ExpenseEntries from './ExpenseEntries';
import ImportPanel from './ImportPanel';
import PeriodPicker, { monthPeriod } from './PeriodPicker';
import {
  amountColor,
  Card,
  colomboToday,
  formatAmount,
  formatPercent,
  NoticeBox,
  num,
  PageHeader,
  Tabs,
  td,
  th,
  useCarnivalData,
  Warnings,
} from './shared';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });

function PeriodTable({
  rows,
  total,
  firstColumn,
  renderPeriod,
  selected,
}: {
  rows: CarnivalPeriodRow[];
  total?: CarnivalPeriodRow;
  firstColumn: string;
  renderPeriod: (period: string) => React.ReactNode;
  selected?: string | null;
}) {
  const cells = (row: CarnivalPeriodRow) => (
    <>
      <td className={`${td} ${num}`}>{formatAmount(row.total_income)}</td>
      <td className={`${td} ${num}`}>{formatAmount(row.total_direct)}</td>
      <td className={`${td} ${num} ${amountColor(row.gross_profit)}`}>{formatAmount(row.gross_profit)}</td>
      <td className={`${td} ${num} text-slate-500`}>{formatPercent(row.gross_margin)}</td>
      <td className={`${td} ${num}`}>{formatAmount(row.total_admin)}</td>
      <td className={`${td} ${num}`}>{formatAmount(row.total_finance)}</td>
      <td className={`${td} ${num} ${amountColor(row.net_before_tax)}`}>{formatAmount(row.net_before_tax)}</td>
      <td className={`${td} ${num}`}>{formatAmount(row.tax)}</td>
      <td className={`${td} ${num} font-semibold ${amountColor(row.net_after_tax)}`}>
        {formatAmount(row.net_after_tax)}
      </td>
      <td className={`${td} ${num} text-slate-500`}>{formatPercent(row.net_after_tax_margin)}</td>
    </>
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className={`${th} pl-2`}>{firstColumn}</th>
            {['Income', 'Direct', 'Gross profit', 'Gross %', 'Admin', 'Finance', 'Before tax', 'Tax', 'After tax', 'Net %'].map(
              (name) => (
                <th key={name} className={`${th} text-right whitespace-nowrap`}>
                  {name}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={row.period} className={row.period === selected ? 'bg-emerald-50' : 'hover:bg-slate-50'}>
              <td className={`${td} pl-2 whitespace-nowrap`}>{renderPeriod(row.period)}</td>
              {cells(row)}
            </tr>
          ))}
          {total ? (
            <tr className="bg-slate-50 font-bold">
              <td className={`${td} pl-2`}>{total.period}</td>
              {cells(total)}
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

export default function DailyView() {
  const [tab, setTab] = useState<'profit' | 'expenses' | 'import'>('profit');
  const [period, setPeriod] = useState(() => monthPeriod(colomboToday().slice(0, 7)));
  const [day, setDay] = useState<string | null>(null);
  const report = useCarnivalData<CarnivalReport>(`statement?from=${period.from}&to=${period.to}`);
  const { data } = report;

  return (
    <div className="space-y-6">
      <PageHeader title="Daily Profit" description="Profit for each day and month. Choose a day to see or enter its income.">
        <PeriodPicker value={period} onChange={setPeriod} />
      </PageHeader>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'profit', label: 'Daily profit' },
          { value: 'expenses', label: 'Expenses' },
          { value: 'import', label: 'Import income' },
        ]}
      />

      {tab === 'expenses' ? (
        // A new month starts a fresh form, so a bill is not saved with the old month's dates.
        <ExpenseEntries key={period.from.slice(0, 7)} period={period} onSaved={report.reload} />
      ) : null}
      {tab === 'import' ? <ImportPanel onSaved={report.reload} /> : null}

      {tab === 'profit' ? (
        <>
          {report.error ? <NoticeBox notice={{ kind: 'error', text: report.error }} /> : null}
          {!data && report.isLoading ? <p className="text-sm text-slate-500">Calculating...</p> : null}

          {day ? (
            <Card
              title={`Income on ${day}`}
              description="Leave Income empty to use POS sales. An amount, 0 included, replaces them for that game and day."
              actions={
                <div className="flex gap-2">
                  <Link
                    href={`/profit-loss/carnival?from=${day}&to=${day}`}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Full P&amp;L for this day
                  </Link>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDay(null)}>
                    Close
                  </Button>
                </div>
              }
            >
              <DayEntryForm key={day} date={day} onSaved={report.reload} />
            </Card>
          ) : null}

          {data ? (
            <>
              <Warnings items={data.statement.warnings} />
              <Card title="Monthly Totals" description="Same steps as the November P&L statement.">
                <PeriodTable
                  rows={data.months}
                  firstColumn="Month"
                  renderPeriod={(month) => <span className="font-semibold">{month}</span>}
                />
              </Card>
              <Card
                title="Daily Breakdown"
                description="Expenses entered for a longer period are spread evenly over its days. A losing day lowers the month's tax, so its tax is shown as a minus."
              >
                <PeriodTable
                  rows={data.days}
                  total={{ period: 'Total', ...data.statement }}
                  firstColumn="Date"
                  selected={day}
                  renderPeriod={(date) => (
                    <button
                      type="button"
                      className="font-semibold text-emerald-700 underline-offset-2 hover:underline"
                      onClick={() => {
                        setDay(date);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                    >
                      {date} {weekday.format(new Date(`${date}T00:00:00Z`))}
                    </button>
                  )}
                />
              </Card>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
