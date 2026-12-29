import { Fragment } from 'react';

import { Button } from '@/components/ui/button';
import { groupByVendor } from '@/lib/carnival-pl';
import type { CarnivalCostLine, CarnivalGameLine, CarnivalStatement } from '@/types/carnival-pl';

import { amountColor, Card, formatAmount, formatPercent, num, td, th } from './shared';

function Row({
  label,
  percent,
  amount,
  strong = false,
  action,
}: {
  label: string;
  percent?: string | null;
  amount: number;
  strong?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <tr className={strong ? 'bg-slate-50 font-bold' : undefined}>
      <td className={`${td} pl-2 text-slate-800`}>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {label}
          {action}
        </span>
      </td>
      <td className={`${td} ${num} text-slate-600`}>{percent ?? ''}</td>
      <td className={`${td} ${num} ${amountColor(amount)}`}>{formatAmount(amount)}</td>
    </tr>
  );
}

function AmountTable({ percentHeader, children }: { percentHeader: string; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200">
            <th className={`${th} pl-2`}>Description</th>
            <th className={`${th} text-right`}>{percentHeader}</th>
            <th className={`${th} text-right`}>Amount (LKR)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export type EnterAmount = (category: { id: string; name: string }) => void;

/** Hand-entered lines get a button; a saved snapshot passes no onEnter, so it stays read-only. */
const lines = (items: CarnivalCostLine[], onEnter?: EnterAmount) =>
  items.map((line) => {
    const id = line.manual_category_id;
    return (
      <Row
        key={line.key}
        label={line.label}
        percent={line.percent_label}
        amount={line.amount}
        action={
          id && onEnter ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Enter amount for ${line.label}`}
              onClick={() => onEnter({ id, name: line.label })}
            >
              {line.amount === 0 ? 'Enter amount' : 'Add / edit amount'}
            </Button>
          ) : undefined
        }
      />
    );
  });

function GameRow({ game, nested }: { game: CarnivalGameLine; nested: boolean }) {
  return (
    <tr>
      <td className={`${td} ${nested ? 'pl-6' : 'pl-2'} font-medium text-slate-900`}>{game.name}</td>
      <td className={`${td} ${num}`}>{formatAmount(game.income)}</td>
      <td className={`${td} ${num} text-slate-600`}>{game.percent_label}</td>
      <td className={`${td} ${num}`}>{formatAmount(game.direct_cost)}</td>
      <td className={`${td} ${num} ${amountColor(game.gross_profit)}`}>{formatAmount(game.gross_profit)}</td>
      <td className={`${td} ${num} text-slate-600`}>{formatPercent(game.gross_margin)}</td>
    </tr>
  );
}

/** The vendor's name and totals, above its games. */
function VendorRow({ vendor, games }: { vendor: string; games: CarnivalGameLine[] }) {
  const sum = (key: 'income' | 'direct_cost' | 'gross_profit') => games.reduce((total, g) => total + g[key], 0);
  const income = sum('income');
  const gross = sum('gross_profit');
  return (
    <tr className="bg-emerald-50/60 font-semibold text-slate-900">
      <td className={`${td} pl-2`}>{vendor}</td>
      <td className={`${td} ${num}`}>{formatAmount(income)}</td>
      <td />
      <td className={`${td} ${num}`}>{formatAmount(sum('direct_cost'))}</td>
      <td className={`${td} ${num} ${amountColor(gross)}`}>{formatAmount(gross)}</td>
      <td className={`${td} ${num}`}>{formatPercent(income > 0 ? gross / income : null)}</td>
    </tr>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <tr>
    <td colSpan={3} className="pt-4 pb-1.5 pl-2 text-xs font-bold uppercase tracking-wide text-slate-500">
      {children}
    </td>
  </tr>
);

export default function StatementTables({
  statement: s,
  onEnterAmount,
}: {
  statement: CarnivalStatement;
  onEnterAmount?: EnterAmount;
}) {
  const assigned = s.games.filter((g) => g.game_id !== null);
  const unassigned = s.games.filter((g) => g.game_id === null);
  // Snapshots saved before vendors were added have no vendor names: list those games plainly.
  const hasVendors = assigned.some((g) => g.vendor_name !== undefined);
  return (
    <>
      <Card title="Summary" description={`${s.from_date} to ${s.to_date} (Asia/Colombo)`}>
        <AmountTable percentHeader="% of income">
          <Row label="Total Income" amount={s.total_income} strong />
          <Row label="Less: Direct Expenses" amount={s.total_direct} />
          <Row label="Gross Profit" percent={formatPercent(s.gross_margin)} amount={s.gross_profit} strong />
          <Row label="Less: Administration Expenses" amount={s.total_admin} />
          <Row label="Less: Finance Expenses" amount={s.total_finance} />
          <Row
            label="Net Profit Before Tax"
            percent={formatPercent(s.net_before_tax_margin)}
            amount={s.net_before_tax}
            strong
          />
          <Row label="Less: Provision for Income Tax" amount={s.tax} />
          <Row
            label="Net Profit After Tax"
            percent={formatPercent(s.net_after_tax_margin)}
            amount={s.net_after_tax}
            strong
          />
        </AmountTable>
      </Card>

      <Card title="Income by Vendor and Game" description="Gross profit here is before venue charges and shared direct costs.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className={`${th} pl-2`}>{hasVendors ? 'Vendor / game' : 'Game'}</th>
                <th className={`${th} text-right`}>Income</th>
                <th className={`${th} text-right`}>Share %</th>
                <th className={`${th} text-right`}>Direct cost</th>
                <th className={`${th} text-right`}>Gross profit</th>
                <th className={`${th} text-right`}>Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {hasVendors
                ? groupByVendor(assigned).map((group) => (
                    <Fragment key={group.vendor}>
                      <VendorRow vendor={group.vendor} games={group.rows} />
                      {group.rows.map((game) => (
                        <GameRow key={game.game_id} game={game} nested />
                      ))}
                    </Fragment>
                  ))
                : assigned.map((game) => <GameRow key={game.game_id} game={game} nested={false} />)}
              {unassigned.map((game) => (
                <GameRow key="unassigned" game={game} nested={false} />
              ))}
              <tr className="bg-slate-50 font-bold">
                <td className={`${td} pl-2`}>Total Income</td>
                <td className={`${td} ${num}`}>{formatAmount(s.total_income)}</td>
                <td colSpan={4} />
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Direct Expenses / Revenue Share">
        <AmountTable percentHeader="Rate">
          {lines(s.direct_lines, onEnterAmount)}
          <Row label="Total Direct Expenses" amount={s.total_direct} strong />
          <Row label="Gross Profit" percent={formatPercent(s.gross_margin)} amount={s.gross_profit} strong />
        </AmountTable>
      </Card>

      <Card title="Administration & Finance Expenses">
        <AmountTable percentHeader="Rate">
          <Heading>Administration expenses</Heading>
          {lines(s.admin_lines, onEnterAmount)}
          <Row label="Total Administration Expenses" amount={s.total_admin} strong />
          <Heading>Finance expenses</Heading>
          {lines(s.finance_lines, onEnterAmount)}
          <Row label="Total Finance Expenses" amount={s.total_finance} strong />
        </AmountTable>
      </Card>

      <Card
        title="Tax & Net Profit"
        description="Tax is worked out for each calendar month. A month with a loss has no tax."
      >
        <AmountTable percentHeader="%">
          <Row
            label="Net Profit Before Tax"
            percent={formatPercent(s.net_before_tax_margin)}
            amount={s.net_before_tax}
            strong
          />
          <Row label="Provision for Income Tax" percent={s.tax_percent_label} amount={s.tax} />
          <Row
            label="Net Profit After Tax"
            percent={formatPercent(s.net_after_tax_margin)}
            amount={s.net_after_tax}
            strong
          />
        </AmountTable>
      </Card>
    </>
  );
}
