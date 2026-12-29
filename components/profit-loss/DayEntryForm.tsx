'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { CarnivalDayGame } from '@/types/carnival-pl';

import { formatAmount, inputClass, type Notice, NoticeBox, num, sendJson, td, th, toNotice, useCarnivalData } from './shared';

type Draft = { income: string; card: string; cost: string; note: string };

const toDraft = ({ entry }: CarnivalDayGame): Draft => ({
  income: entry?.income?.toString() ?? '',
  card: entry?.card_income?.toString() ?? '',
  cost: entry?.expense_adjustment ? String(entry.expense_adjustment) : '',
  note: entry?.note ?? '',
});

const toNumber = (text: string) => (text.trim() === '' ? null : Number(text));

export default function DayEntryForm({ date, onSaved }: { date: string; onSaved: () => void }) {
  const { data, error, isLoading, reload } = useCarnivalData<CarnivalDayGame[]>(`entries?date=${date}`);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (error) return <NoticeBox notice={{ kind: 'error', text: error }} />;
  if (!data) return <p className="text-sm text-slate-500">Loading...</p>;

  const change = (game: CarnivalDayGame, values: Partial<Draft>) =>
    setDrafts((all) => ({ ...all, [game.game_id]: { ...(all[game.game_id] ?? toDraft(game)), ...values } }));

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setNotice(null);
    try {
      // Only rows that were edited are sent.
      const rows = Object.entries(drafts).map(([game_id, d]) => ({
        game_id,
        income: toNumber(d.income),
        card_income: d.income.trim() === '' ? null : toNumber(d.card),
        expense_adjustment: toNumber(d.cost) ?? 0,
        note: d.note.trim() || null,
      }));
      await sendJson('entries', 'PUT', { date, rows });
      setDrafts({});
      setNotice({ kind: 'success', text: `Saved ${date}.` });
      reload();
      onSaved();
    } catch (err) {
      setNotice(toNotice(err));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className={th}>Game</th>
              <th className={`${th} text-right`}>POS sales</th>
              <th className={th}>Income</th>
              <th className={th}>Of which card</th>
              <th className={th}>Other direct cost</th>
              <th className={th}>Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.map((game) => {
              const draft = drafts[game.game_id] ?? toDraft(game);
              const field = (key: 'income' | 'card' | 'cost', label: string, placeholder: string) => (
                <input
                  type="number"
                  step="0.01"
                  min={key === 'cost' ? undefined : 0}
                  className={`${inputClass} min-w-28`}
                  aria-label={`${label} for ${game.name}`}
                  placeholder={placeholder}
                  disabled={key === 'card' && draft.income.trim() === ''}
                  value={draft[key]}
                  onChange={(e) => change(game, { [key]: e.target.value })}
                />
              );
              return (
                <tr key={game.game_id} className={drafts[game.game_id] ? 'bg-amber-50' : undefined}>
                  <td className={`${td} font-medium text-slate-900`}>
                    {game.name}
                    {game.entry?.income != null ? (
                      <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-[11px] text-sky-800">
                        {game.entry.source === 'import' ? 'imported' : 'entered'}
                      </span>
                    ) : null}
                  </td>
                  <td className={`${td} ${num}`}>{formatAmount(game.pos_income)}</td>
                  <td className={td}>{field('income', 'Income', 'Use POS')}</td>
                  <td className={td}>{field('card', 'Card income', 'Same as POS')}</td>
                  <td className={td}>{field('cost', 'Other direct cost', '0.00')}</td>
                  <td className={td}>
                    <input
                      className={`${inputClass} min-w-32`}
                      aria-label={`Note for ${game.name}`}
                      maxLength={300}
                      value={draft.note}
                      onChange={(e) => change(game, { note: e.target.value })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <NoticeBox notice={notice} />
      <Button type="submit" disabled={isSaving || isLoading || Object.keys(drafts).length === 0}>
        {isSaving ? 'Saving...' : 'Save day'}
      </Button>
    </form>
  );
}
