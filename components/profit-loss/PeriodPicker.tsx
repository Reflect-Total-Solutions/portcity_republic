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

export default function PeriodPicker({ value, onChange }: { value: Period; onChange: (value: Period) => void }) {
  const month = value.from.slice(0, 7);
  const isMonth = monthPeriod(month).from === value.from && monthPeriod(month).to === value.to;

  // A date input is empty while a date is being typed; keep the last valid date.
  const setFrom = (from: string) => from && onChange({ from, to: value.to < from ? from : value.to });
  const setTo = (to: string) => to && onChange({ from: value.from > to ? to : value.from, to });

  return (
    <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-3">
      <Field label="Month">
        <input
          type="month"
          className={inputClass}
          value={isMonth ? month : ''}
          onChange={(e) => e.target.value && onChange(monthPeriod(e.target.value))}
        />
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
