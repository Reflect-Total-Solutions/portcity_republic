'use client';

import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { inputClass, LOCKED_EVENT, NoticeBox } from './shared';

/** Asks for the same 6-digit access code as the P&L overview page. The API checks it too. */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'checking' | 'locked' | 'open'>('checking');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/profit-loss/auth', { cache: 'no-store' })
      .then((res) => res.json())
      .then(
        (data: { authenticated?: boolean }) => active && setState(data.authenticated ? 'open' : 'locked'),
        () => active && setState('locked')
      );
    const lock = () => setState('locked');
    window.addEventListener(LOCKED_EVENT, lock);
    return () => {
      active = false;
      window.removeEventListener(LOCKED_EVENT, lock);
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsVerifying(true);
    try {
      const res = await fetch('/api/profit-loss/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const payload = (await res.json()) as { authenticated?: boolean; error?: string };
      if (!res.ok || !payload.authenticated) {
        setError(payload.error ?? 'Invalid access code');
        return;
      }
      setCode('');
      setState('open');
    } catch {
      setError('Unable to verify access code. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  }

  if (state === 'open') return children;

  if (state === 'checking') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-8 py-6 text-sm text-slate-600 shadow-sm">
        Checking Profit &amp; Loss access session...
      </div>
    );
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-white">
        <Lock className="h-6 w-6" />
      </div>
      <h1 className="mt-4 text-center text-xl font-bold text-slate-900">Profit &amp; Loss Access</h1>
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">6-Digit Access Code</span>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className={`${inputClass} mt-1.5 text-center text-2xl tracking-[0.5em]`}
          />
        </label>
        <NoticeBox notice={error ? { kind: 'error', text: error } : null} />
        <Button type="submit" className="w-full" disabled={isVerifying || code.length !== 6}>
          {isVerifying ? 'Verifying...' : 'Unlock Profit & Loss'}
        </Button>
      </form>
    </div>
  );
}
