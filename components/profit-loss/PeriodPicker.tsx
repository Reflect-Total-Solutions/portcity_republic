'use client';

import { monthRange } from '@/lib/carnival-pl';

import { colomboToday, Field, inputClass } from './shared';

export type Period = { from: string; to: string };

/** A month, stopping at today for the current month so future costs are not counted. */
export function monthPeriod(month: string): Period {
  const { from, to } = monthRange(month);
  const today = colomboToday();
  return { from, to: from <= today && today < to ? today : to };
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Month and year are lists because Safari has no month picker: it shows a plain text box. */
export default function PeriodPicker({ value, onChange }: { value: Period; onChange: (value: Period) => void }) {
  const month = value.from.slice(0, 7);
  const isMonth = monthPeriod(month).from === value.from && monthPeriod(month).to === value.to;

  const [year, monthNo] = month.split('-');
  const thisYear = Number(colomboToday().slice(0, 4));
  const years = Array.from(new Set([year, ...[1, 0, -1, -2, -3, -4].map((n) => String(thisYear + n))]))
    .sort()
    .reverse();

  // A date input is empty while a date is being typed; keep the last valid date.
  const setFrom = (from: string) => from && onChange({ from, to: value.to < from ? from : value.to });
  const setTo = (to: string) => to && onChange({ from: value.from > to ? to : value.from, to });

  return (
    <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Month">
        <select
          className={inputClass}
          value={isMonth ? monthNo : ''}
          onChange={(e) => e.target.value && onChange(monthPeriod(`${year}-${e.target.value}`))}
        >
          <option value="">Choose...</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={String(i + 1).padStart(2, '0')}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Year">
        <select
          className={inputClass}
          value={year}
          onChange={(e) => onChange(monthPeriod(`${e.target.value}-${monthNo}`))}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </Field>
      <Field label="From date">
        <input type="date" className={inputClass} value={value.from} onChange={(e) => setFrom(e.target.value)} />
      </Field>
      <Field label="To date">
        <input type="date" className={inputClass} value={value.to} onChange={(e) => setTo(e.target.value)} />
      </Field>
    </div>
  );
}
