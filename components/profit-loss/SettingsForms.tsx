'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { groupByVendor, rateOn } from '@/lib/carnival-pl';
import type { CarnivalExpenseCategory, CarnivalGame, CarnivalSettings } from '@/types/carnival-pl';

import { callApi, colomboToday, Field, inputClass, Modal, type Notice, NoticeBox, sendJson, toNotice } from './shared';

type FormProps = { settings: CarnivalSettings; onClose: () => void; onSaved: (message: string) => void };

const nextOrder = (items: Array<{ display_order: number }>) =>
  Math.max(0, ...items.map((item) => item.display_order)) + 10;

/** The first percentage starts on 1 January, so sales already made this year are covered. */
const firstRateDate = () => `${colomboToday().slice(0, 4)}-01-01`;

function useSave(onSaved: (message: string) => void) {
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);
  async function save(action: () => Promise<unknown>, message: string) {
    setIsSaving(true);
    setNotice(null);
    try {
      await action();
      onSaved(message);
    } catch (error) {
      setNotice(toNotice(error));
    } finally {
      setIsSaving(false);
    }
  }
  return { notice, isSaving, save };
}

export function RateHistory({
  rows,
  onDelete,
}: {
  rows: Array<{ id: string; from: string; label: string }>;
  onDelete: (id: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold uppercase text-slate-500">Saved percentages</p>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm text-slate-700">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center justify-between gap-3">
            <span>
              <strong>{row.label}</strong> from {row.from}
            </span>
            {/* The last one stays, so there is always a rate to use. */}
            {rows.length > 1 ? (
              <button type="button" className="text-xs text-red-700 hover:underline" onClick={() => onDelete(row.id)}>
                Delete
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusFields({ value, onChange, hint }: { value: string; onChange: (value: string) => void; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
        <input type="checkbox" checked={value === ''} onChange={(e) => onChange(e.target.checked ? '' : colomboToday())} />
        Enabled
      </label>
      {value !== '' ? (
        <div className="mt-2 max-w-xs">
          <Field label="Disabled from">
            <input type="date" required className={inputClass} value={value} onChange={(e) => onChange(e.target.value || value)} />
          </Field>
        </div>
      ) : null}
      <p className="mt-2 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function FormButtons({
  isSaving,
  onClose,
  onDelete,
}: {
  isSaving: boolean;
  onClose: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      {onDelete ? (
        <Button type="button" variant="destructive" className="mr-auto" disabled={isSaving} onClick={onDelete}>
          Delete
        </Button>
      ) : null}
      <Button type="button" variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button type="submit" disabled={isSaving}>
        {isSaving ? 'Saving...' : 'Save'}
      </Button>
    </div>
  );
}

const percentInput = (value: string, onChange: (value: string) => void) => (
  <input
    type="number"
    step="0.01"
    min="0"
    max="100"
    required
    className={inputClass}
    value={value}
    onChange={(e) => onChange(e.target.value)}
  />
);

const RATE_HINT = 'Changing a percentage affects only days from the date you choose. To correct a past percentage, choose its original date.';

/** A game is named after its POS activities; a long list is shortened. */
function nameFromActivities(ids: string[], settings: CarnivalSettings): string {
  const names = settings.activities.filter((a) => ids.includes(a.id)).map((a) => a.name.trim());
  const all = names.join(', ');
  const short = all.length <= 60 ? all : `${names[0]} + ${names.length - 1} more`;
  return (names.length === 1 ? names[0] : short).slice(0, 120);
}

export function GameForm({ game, settings, onClose, onSaved }: FormProps & { game: CarnivalGame | null }) {
  const today = colomboToday();
  const current = game ? rateOn(game.rates, today) : null;
  // Not on the form: new games use their own income and no sponsorship; saved ones keep theirs.
  const basis = game?.share_basis ?? 'game_income';
  const sponsorship = current?.sponsorship_percent ?? 0;
  const [order, setOrder] = useState(String(game?.display_order ?? nextOrder(settings.games)));
  const [disabledFrom, setDisabledFrom] = useState(game?.disabled_from ?? '');
  const [notes, setNotes] = useState(game?.notes ?? '');
  const [activityIds, setActivityIds] = useState(game?.activity_ids ?? []);
  const [share, setShare] = useState(String(current?.revenue_share_percent ?? 0));
  const [effectiveFrom, setEffectiveFrom] = useState(game?.rates.length ? today : firstRateDate);
  const [dateTouched, setDateTouched] = useState(false);
  const [needsActivity, setNeedsActivity] = useState(false);
  const { notice, isSaving, save } = useSave(onSaved);

  // A name typed before the Name field was removed is kept; an automatic one follows the ticks.
  const hasOwnName = game !== null && game.name !== nameFromActivities(game.activity_ids, settings);
  const name = hasOwnName ? game.name : nameFromActivities(activityIds, settings) || (game?.name ?? '');

  // A new rate is stored only when a percentage or its date was changed.
  const rateChanged =
    !current ||
    dateTouched ||
    Number(share) !== current.revenue_share_percent;

  const ownerOf = (activityId: string) =>
    settings.games.find((g) => g.id !== game?.id && g.activity_ids.includes(activityId))?.name;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name) {
      setNeedsActivity(true);
      return;
    }
    const body = {
      name,
      share_basis: basis,
      display_order: Number(order),
      disabled_from: disabledFrom || null,
      notes: notes.trim() || null,
      activity_ids: basis === 'game_income' ? activityIds : [],
      rate: rateChanged
        ? {
            effective_from: effectiveFrom,
            revenue_share_percent: Number(share),
            sponsorship_percent: sponsorship,
          }
        : null,
    };
    void save(
      () => (game ? sendJson(`settings/games/${game.id}`, 'PUT', body) : sendJson('settings/games', 'POST', body)),
      `${body.name} saved.`
    );
  }

  return (
    <Modal title={game ? `Edit ${game.name}` : 'Add Game'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Revenue share %">{percentInput(share, setShare)}</Field>
          <Field label="Percentage from">
            <input
              type="date"
              required
              className={inputClass}
              value={effectiveFrom}
              onChange={(e) => {
                setEffectiveFrom(e.target.value);
                setDateTouched(true);
              }}
            />
          </Field>
          <Field label="Order in the list">
            <input type="number" min="0" step="1" required className={inputClass} value={order} onChange={(e) => setOrder(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">{RATE_HINT}</p>

        {basis === 'game_income' ? (
          <fieldset className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold uppercase text-slate-500">POS activities in this game</legend>
            <div className="max-h-64 space-y-3 overflow-y-auto">
              {groupByVendor(settings.activities).map((group) => {
                const ids = group.rows.map((a) => a.id);
                const allTicked = ids.every((id) => activityIds.includes(id));
                const others = activityIds.filter((id) => !ids.includes(id));
                return (
                  <div key={group.vendor}>
                    <p className="flex items-center gap-3 text-sm font-semibold text-slate-900">
                      {group.vendor}
                      <button
                        type="button"
                        className="text-xs font-medium text-emerald-700 hover:underline"
                        aria-label={`${allTicked ? 'Untick' : 'Tick'} all of ${group.vendor}`}
                        onClick={() => setActivityIds(allTicked ? others : [...others, ...ids])}
                      >
                        {allTicked ? 'Untick all' : 'Tick all'}
                      </button>
                    </p>
                    <div className="mt-1 grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {group.rows.map((activity) => {
                        const checked = activityIds.includes(activity.id);
                        const owner = ownerOf(activity.id);
                        return (
                          <label key={activity.id} className="flex items-start gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={checked}
                              onChange={() =>
                                setActivityIds(checked ? activityIds.filter((id) => id !== activity.id) : [...activityIds, activity.id])
                              }
                            />
                            <span>
                              {activity.name}
                              {activity.is_active ? '' : ' (inactive)'}
                              {owner ? <span className="block text-xs text-slate-500">Now in {owner}; ticking moves it</span> : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            {name ? (
              <p className="mt-2 text-sm text-slate-700">
                Shown as: <strong>{name}</strong>
              </p>
            ) : null}
            <p className="mt-2 text-xs text-slate-500">Moving an activity also moves its past sales in live statements.</p>
          </fieldset>
        ) : null}

        <Field label="Notes (optional)">
          <input maxLength={300} className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <StatusFields
          value={disabledFrom}
          onChange={setDisabledFrom}
          hint={
            basis === 'total_income'
              ? 'When disabled, this charge stops from that date. Earlier days keep it.'
              : 'When disabled, the game is no longer offered for entry. Past income, and any POS sales it still has, keep counting.'
          }
        />
        {game ? (
          <RateHistory
            rows={game.rates.map((r) => ({
              id: r.id,
              from: r.effective_from,
              label: r.sponsorship_percent
                ? `${r.revenue_share_percent}% + ${r.sponsorship_percent}%`
                : `${r.revenue_share_percent}%`,
            }))}
            onDelete={(id) => {
              if (!window.confirm('Delete this percentage? Statements for those days will change.')) return;
              void save(() => callApi(`settings/rates?kind=game&id=${id}`, { method: 'DELETE' }), 'Percentage deleted.');
            }}
          />
        ) : null}
        <NoticeBox
          notice={needsActivity && !name ? { kind: 'error', text: 'Tick at least one POS activity for this game.' } : notice}
        />
        <FormButtons
          isSaving={isSaving}
          onClose={onClose}
          onDelete={
            game
              ? () => {
                  if (!window.confirm(`Delete ${game.name}? Its percentages are removed and its POS sales become unassigned, for past days too. This cannot be undone.`)) return;
                  void save(() => callApi(`settings/games/${game.id}`, { method: 'DELETE' }), `${game.name} deleted.`);
                }
              : undefined
          }
        />
      </form>
    </Modal>
  );
}

export function CategoryForm({
  category,
  settings,
  onClose,
  onSaved,
}: FormProps & { category: CarnivalExpenseCategory | null }) {
  const today = colomboToday();
  const current = category ? rateOn(category.rates, today) : null;
  const [name, setName] = useState(category?.name ?? '');
  const [group, setGroup] = useState(category?.expense_group ?? 'admin');
  const [method, setMethod] = useState(category?.calc_method ?? 'manual');
  const [order, setOrder] = useState(String(category?.display_order ?? nextOrder(settings.categories)));
  const [disabledFrom, setDisabledFrom] = useState(category?.disabled_from ?? '');
  const [percent, setPercent] = useState(String(current?.percent ?? 0));
  const [effectiveFrom, setEffectiveFrom] = useState(category?.rates.length ? today : firstRateDate);
  const [dateTouched, setDateTouched] = useState(false);
  const { notice, isSaving, save } = useSave(onSaved);

  const rateChanged = method !== 'manual' && (!current || dateTouched || Number(percent) !== current.percent);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name: name.trim(),
      expense_group: group,
      calc_method: method,
      display_order: Number(order),
      disabled_from: disabledFrom || null,
      rate: rateChanged ? { effective_from: effectiveFrom, percent: Number(percent) } : null,
    };
    void save(
      () =>
        category
          ? sendJson(`settings/categories/${category.id}`, 'PUT', body)
          : sendJson('settings/categories', 'POST', body),
      `${body.name} saved.`
    );
  }

  return (
    <Modal title={category ? `Edit ${category.name}` : 'Add Expense Category'}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label="Name">
              <input required maxLength={120} className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <Field label="Order in the list">
            <input type="number" min="0" step="1" required className={inputClass} value={order} onChange={(e) => setOrder(e.target.value)} />
          </Field>
          <Field label="Group">
            <select className={inputClass} value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
              <option value="direct">Direct / variable</option>
              <option value="admin">Administration / fixed</option>
              <option value="finance">Finance</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Calculation">
              <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="manual">Amounts entered by hand</option>
                <option value="percent_card">Automatic: % of card sales</option>
                <option value="percent_income">Automatic: % of total income</option>
              </select>
            </Field>
          </div>
        </div>
        {method !== 'manual' ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Rate %">{percentInput(percent, setPercent)}</Field>
              <Field label="Rate from">
                <input
                  type="date"
                  required
                  className={inputClass}
                  value={effectiveFrom}
                  onChange={(e) => {
                    setEffectiveFrom(e.target.value);
                    setDateTouched(true);
                  }}
                />
              </Field>
            </div>
            <p className="text-xs text-slate-500">{RATE_HINT}</p>
          </>
        ) : (
          <p className="text-xs text-slate-500">
            After saving, enter the amount on the Profit &amp; Loss tab with the button beside this expense.
          </p>
        )}
        <StatusFields
          value={disabledFrom}
          onChange={setDisabledFrom}
          hint="When disabled, it is not offered for new expenses from that date, and an automatic rate stops. Amounts already entered keep counting."
        />
        {category ? (
          <RateHistory
            rows={category.rates.map((r) => ({ id: r.id, from: r.effective_from, label: `${r.percent}%` }))}
            onDelete={(id) => {
              if (!window.confirm('Delete this rate? Statements for those days will change.')) return;
              void save(() => callApi(`settings/rates?kind=category&id=${id}`, { method: 'DELETE' }), 'Rate deleted.');
            }}
          />
        ) : null}
        <NoticeBox notice={notice} />
        <FormButtons
          isSaving={isSaving}
          onClose={onClose}
          onDelete={
            category
              ? () => {
                  if (!window.confirm(`Delete ${category.name}? Its percentages are removed, for past days too. This cannot be undone.`)) return;
                  void save(() => callApi(`settings/categories/${category.id}`, { method: 'DELETE' }), `${category.name} deleted.`);
                }
              : undefined
          }
        />
      </form>
    </Modal>
  );
}

export function TaxForm({ onSaved }: { onSaved: (message: string) => void }) {
  const [percent, setPercent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(`${colomboToday().slice(0, 7)}-01`);
  const { notice, isSaving, save } = useSave(onSaved);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save(
          () => sendJson('settings/rates', 'POST', { effective_from: effectiveFrom, percent: Number(percent) }),
          `Income tax set to ${Number(percent)}% from ${effectiveFrom}.`
        );
      }}
    >
      <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="New rate %">{percentInput(percent, setPercent)}</Field>
        <Field label="From">
          <input type="date" required className={inputClass} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save rate'}
        </Button>
      </div>
      <NoticeBox notice={notice} />
    </form>
  );
}
