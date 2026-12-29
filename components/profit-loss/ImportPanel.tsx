'use client';

import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';

import { callApi, Card, type Notice, NoticeBox, toNotice } from './shared';

export default function ImportPanel({ onSaved }: { onSaved: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [isImporting, setIsImporting] = useState(false);

  async function handleImport() {
    if (!file) return;
    setIsImporting(true);
    setNotice(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await callApi<{ saved: number; from: string; to: string }>('entries/import', {
        method: 'POST',
        body,
      });
      setNotice({ kind: 'success', text: `Imported ${result.saved} row(s), ${result.from} to ${result.to}.` });
      setFile(null);
      if (input.current) input.current.value = '';
      onSaved();
    } catch (error) {
      setNotice(toNotice(error));
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <Card
      title="Import Daily Income"
      description="For income that is not in the POS. Imported amounts replace POS sales for that game and day."
      actions={
        <a
          href="/api/profit-loss/carnival/entries/import"
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Download template
        </a>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Columns: Date (Excel date or yyyy-MM-dd), Game, Income, and optionally Card Income, Direct Cost and Note. One row
          per game per day. If any row is wrong, nothing is saved.
        </p>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv"
          aria-label="Income file"
          className="block text-sm text-slate-700"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <NoticeBox notice={notice} />
        <Button type="button" disabled={!file || isImporting} onClick={() => void handleImport()}>
          {isImporting ? 'Importing...' : 'Import file'}
        </Button>
      </div>
    </Card>
  );
}
