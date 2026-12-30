'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import { TIMEZONE_COLOMBO } from '@/lib/constants';

export const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none';
export const labelClass = 'block text-xs font-semibold uppercase tracking-wide text-slate-500';

/** Sent when the server says the access-code session has ended; the gate listens for it. */
export const LOCKED_EVENT = 'profit-loss-locked';

export function colomboToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE_COLOMBO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatAmount = (value: number) => money.format(value);
export const formatPercent = (value: number | null) => (value === null ? '-' : `${(value * 100).toFixed(2)}%`);
export const amountColor = (value: number) => (value < 0 ? 'text-red-700' : 'text-slate-900');

export class ApiError extends Error {
  constructor(
    message: string,
    readonly details: string[] = []
  ) {
    super(message);
  }
}

/** Reads a typed amount; commas and spaces are allowed ("25,000.50"). Null when it is not a number. */
export function parseAmount(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  return /^-?(\d+\.?\d{0,2}|\.\d{1,2})$/.test(clean) ? Number(clean) : null;
}

const TIMEOUT_MS = 60_000;

export async function callApi<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  // Without a limit, a request that never answers would leave the page silent.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    response = await fetch(`/api/profit-loss/carnival/${path}`, {
      cache: 'no-store',
      signal: controller.signal,
      ...init,
    });
  } catch {
    if (!controller.signal.aborted) throw new ApiError('Unable to reach the server. Please try again.');
    throw new ApiError(
      init?.method
        ? 'The server did not answer in time. It may still have been saved: reload the page and check before trying again.'
        : 'The server did not answer in time. Please try again.'
    );
  } finally {
    clearTimeout(timer);
  }
  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
    details?: string[];
    more?: number;
  };
  if (response.status === 401) window.dispatchEvent(new Event(LOCKED_EVENT));
  if (!response.ok) {
    const details = Array.isArray(payload.details) ? payload.details : [];
    if (payload.more) details.push(`...and ${payload.more} more.`);
    throw new ApiError(payload.error ?? 'Something went wrong. Please try again.', details);
  }
  return payload.data as T;
}

export const sendJson = <T,>(path: string, method: 'POST' | 'PUT', body: unknown) =>
  callApi<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Loads data for a path and reloads when the path changes. */
export function useCarnivalData<T>(path: string) {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null } | null>(null);
  const key = `${path}#${version}`;

  useEffect(() => {
    let active = true;
    callApi<T>(path).then(
      (data) => active && setResult({ key, data, error: null }),
      (error: Error) => active && setResult({ key, data: null, error: error.message })
    );
    return () => {
      active = false;
    };
  }, [path, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const samePath = result?.key.startsWith(`${path}#`) ?? false;
  return {
    // Old figures are kept during a reload, but never shown for another period.
    data: samePath ? (result?.data ?? null) : null,
    error: result?.key === key ? result.error : null,
    isLoading: result?.key !== key,
    reload,
  };
}

export function Card({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-slate-500">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-600">Profit &amp; Loss</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      {children}
    </section>
  );
}

export type Notice = { kind: 'success' | 'error'; text: string; details?: string[] } | null;

export const toNotice = (error: unknown): Notice => ({
  kind: 'error',
  text: error instanceof Error ? error.message : 'Something went wrong.',
  details: error instanceof ApiError ? error.details : undefined,
});

export function NoticeBox({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const ok = notice.kind === 'success';
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div
      role={ok ? 'status' : 'alert'}
      className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p>{notice.text}</p>
        {notice.details?.length ? (
          <ul className="mt-1 list-disc pl-4 text-xs">
            {notice.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export function Warnings({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab.value === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

export function Modal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
      >
        <h2 className="mb-4 text-lg font-bold text-slate-900">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/** A link that looks like an outline button. */
export const linkButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-100';

/** Column header and cell classes shared by the P&L tables. */
export const th = 'py-2.5 pr-4 text-xs uppercase text-slate-500';
export const td = 'py-2.5 pr-4';
export const num = 'text-right tabular-nums whitespace-nowrap';
