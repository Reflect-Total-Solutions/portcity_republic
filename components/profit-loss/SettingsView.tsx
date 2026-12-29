'use client';

import { Fragment, useState } from 'react';

import { Button } from '@/components/ui/button';
import { DEFAULT_TAX_PERCENT, groupByVendor, rateOn } from '@/lib/carnival-pl';
import type { CarnivalExpenseCategory, CarnivalGame, CarnivalSettings } from '@/types/carnival-pl';

import { CategoryForm, GameForm, RateHistory, TaxForm } from './SettingsForms';
import {
  callApi,
  Card,
  colomboToday,
  type Notice,
  NoticeBox,
  num,
  PageHeader,
  Tabs,
  td,
  th,
  toNotice,
  useCarnivalData,
} from './shared';

const GROUP_LABELS = { direct: 'Direct / variable', admin: 'Administration / fixed', finance: 'Finance' } as const;
const METHOD_LABELS = {
  manual: 'Amounts entered',
  percent_card: '% of card sales',
  percent_income: '% of total income',
} as const;

function Status({ disabledFrom, today }: { disabledFrom: string | null; today: string }) {
  const off = disabledFrom !== null && disabledFrom <= today;
  return (
    <span
      className={`rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
        off ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-800'
      }`}
    >
      {off ? `Disabled from ${disabledFrom}` : disabledFrom ? `Enabled until ${disabledFrom}` : 'Enabled'}
    </span>
  );
}

export default function SettingsView() {
  const today = colomboToday();
  const [tab, setTab] = useState<'games' | 'expenses' | 'tax'>('games');
  const [game, setGame] = useState<CarnivalGame | 'new' | null>(null);
  const [category, setCategory] = useState<CarnivalExpenseCategory | 'new' | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const { data, error, reload } = useCarnivalData<CarnivalSettings>('settings');

  function handleSaved(text: string) {
    setGame(null);
    setCategory(null);
    setNotice({ kind: 'success', text });
    reload();
  }

  async function deleteTaxRate(id: string) {
    if (!window.confirm('Delete this tax rate? Statements for those days will change.')) return;
    try {
      await callApi(`settings/rates?kind=tax&id=${id}`, { method: 'DELETE' });
      handleSaved('Tax rate deleted.');
    } catch (err) {
      setNotice(toNotice(err));
    }
  }

  const linked = new Set(data?.games.flatMap((g) => g.activity_ids));
  const unlinked = (data?.activities ?? []).filter((a) => a.is_active && !linked.has(a.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profit & Loss Settings"
        description="Games and shares, expense categories and income tax. A new percentage applies from its own date, so earlier days keep the old one."
      />
      <Tabs
        value={tab}
        onChange={(value) => {
          setTab(value);
          setNotice(null);
        }}
        tabs={[
          { value: 'games', label: 'Games' },
          { value: 'expenses', label: 'Expenses' },
          { value: 'tax', label: 'Income tax' },
        ]}
      />
      <NoticeBox notice={notice ?? (error ? { kind: 'error', text: error } : null)} />
      {!data && !error ? <p className="text-sm text-slate-500">Loading...</p> : null}

      {data && tab === 'games' ? (
        <Card
          title="Games by Vendor"
          description="A game's vendor comes from its POS activities. Change an activity's vendor in Admin > Activities."
          actions={
            <Button type="button" onClick={() => setGame('new')}>
              Add game
            </Button>
          }
        >
          {data.games.length === 0 ? (
            <p className="mb-3 text-sm text-slate-600">
              No games yet. Choose Add game to set a share % and tick its POS activities.
            </p>
          ) : null}
          {unlinked.length ? (
            <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Active POS activities without a game: {unlinked.map((a) => a.name).join(', ')}. Their sales count as income with
              no partner share.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Game</th>
                  <th className={th}>Applies to</th>
                  <th className={`${th} text-right`}>Revenue share</th>
                  <th className={`${th} text-right`}>Sponsorship</th>
                  <th className={th}>POS activities</th>
                  <th className={th}>Status</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupByVendor(data.games).map((group) => (
                  <Fragment key={group.vendor}>
                    <tr className="bg-emerald-50/60">
                      <td colSpan={7} className={`${td} pl-2 font-semibold text-slate-900`}>
                        {group.vendor}
                      </td>
                    </tr>
                    {group.rows.map((g) => {
                      const rate = rateOn(g.rates, today);
                      return (
                        <tr key={g.id}>
                          <td className={`${td} pl-6 font-medium text-slate-900`}>{g.name}</td>
                          <td className={`${td} text-slate-600`}>
                            {g.share_basis === 'total_income' ? 'Total Carnival income' : 'Its own income'}
                          </td>
                          <td className={`${td} ${num}`}>{rate ? `${rate.revenue_share_percent}%` : 'Not set'}</td>
                          <td className={`${td} ${num}`}>{rate ? `${rate.sponsorship_percent}%` : '-'}</td>
                          <td className={`${td} text-xs text-slate-600`}>
                            {g.activity_ids
                              .map((id) => data.activities.find((a) => a.id === id)?.name)
                              .filter(Boolean)
                              .join(', ') || '-'}
                          </td>
                          <td className={td}>
                            <Status disabledFrom={g.disabled_from} today={today} />
                          </td>
                          <td className="text-right">
                            <Button type="button" size="sm" variant="outline" onClick={() => setGame(g)}>
                              Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {data && tab === 'expenses' ? (
        <Card
          title="Expense Categories"
          description="Enter hand-entered amounts on the Profit & Loss tab, with the button beside each expense."
          actions={
            <Button type="button" onClick={() => setCategory('new')}>
              Add category
            </Button>
          }
        >
          {data.categories.length === 0 ? (
            <p className="mb-3 text-sm text-slate-600">
              No categories yet. Choose Add category, for example Salaries &amp; Allowances, Electricity or Card Commission.
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className={th}>Category</th>
                  <th className={th}>Group</th>
                  <th className={th}>Calculation</th>
                  <th className={`${th} text-right`}>Rate</th>
                  <th className={th}>Status</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(['direct', 'admin', 'finance'] as const).flatMap((group) =>
                  data.categories
                    .filter((c) => c.expense_group === group)
                    .map((c) => {
                      const rate = c.calc_method === 'manual' ? null : rateOn(c.rates, today);
                      return (
                        <tr key={c.id}>
                          <td className={`${td} font-medium text-slate-900`}>{c.name}</td>
                          <td className={`${td} text-slate-600`}>{GROUP_LABELS[group]}</td>
                          <td className={`${td} text-slate-600`}>{METHOD_LABELS[c.calc_method]}</td>
                          <td className={`${td} ${num}`}>
                            {rate ? `${rate.percent}%` : c.calc_method === 'manual' ? '-' : 'Not set'}
                          </td>
                          <td className={td}>
                            <Status disabledFrom={c.disabled_from} today={today} />
                          </td>
                          <td className="text-right">
                            <Button type="button" size="sm" variant="outline" onClick={() => setCategory(c)}>
                              Edit
                            </Button>
                          </td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {data && tab === 'tax' ? (
        <Card
          title="Provision for Income Tax"
          description="Each month uses the rate in force on its last day. A month with a loss has no tax."
        >
          <p className="mb-4 text-3xl font-bold text-slate-900">{rateOn(data.tax_rates, today)?.percent ?? DEFAULT_TAX_PERCENT}%</p>
          {data.tax_rates.length === 0 ? (
            <p className="mb-4 text-sm text-slate-500">
              This is the default until you save a rate. A saved rate applies from its own date.
            </p>
          ) : null}
          <TaxForm onSaved={handleSaved} />
          <RateHistory
            rows={data.tax_rates.map((r) => ({ id: r.id, from: r.effective_from, label: `${r.percent}%` }))}
            onDelete={(id) => void deleteTaxRate(id)}
          />
        </Card>
      ) : null}

      {data && game ? (
        <GameForm
          key={game === 'new' ? 'new' : game.id}
          game={game === 'new' ? null : game}
          settings={data}
          onClose={() => setGame(null)}
          onSaved={handleSaved}
        />
      ) : null}
      {data && category ? (
        <CategoryForm
          key={category === 'new' ? 'new' : category.id}
          category={category === 'new' ? null : category}
          settings={data}
          onClose={() => setCategory(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}
