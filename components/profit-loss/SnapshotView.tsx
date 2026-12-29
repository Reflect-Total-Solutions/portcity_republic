'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, FileText, Pencil, RefreshCw, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalSnapshot } from '@/types/carnival-pl';

import { callApi, linkButton, type Notice, NoticeBox, PageHeader, sendJson, toNotice, useCarnivalData, Warnings } from './shared';
import SnapshotEditor from './SnapshotEditor';
import StatementTables from './StatementTables';

export default function SnapshotView({ id }: { id: string }) {
  const router = useRouter();
  const { data: snapshot, error, reload } = useCarnivalData<CarnivalSnapshot>(`snapshots/${id}`);
  const [isEditing, setIsEditing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setIsBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setNotice(toNotice(err));
    } finally {
      setIsBusy(false);
    }
  }

  const recalculate = () => {
    if (!snapshot) return;
    if (!window.confirm('Replace all figures in this snapshot with the current sales, expenses and percentages? The old figures cannot be brought back.')) return;
    void run(async () => {
      await sendJson(`snapshots/${id}`, 'PUT', { note: snapshot.note, recalculate: true });
      setNotice({ kind: 'success', text: 'Snapshot recalculated from the current data.' });
      reload();
    });
  };

  const remove = () => {
    if (!window.confirm('Delete this snapshot? This cannot be undone. Sales and expenses are not affected.')) return;
    void run(async () => {
      await callApi(`snapshots/${id}`, { method: 'DELETE' });
      router.push('/profit-loss/carnival');
    });
  };

  const changed = snapshot?.statement.changed;
  const exportUrl = `/api/profit-loss/carnival/snapshots/${id}/export?format=`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={snapshot ? `Snapshot: ${snapshot.from_date} to ${snapshot.to_date}` : 'Snapshot'}
        description={
          snapshot
            ? `Saved ${formatColomboDateTime(new Date(snapshot.created_at))}${snapshot.note ? ` - ${snapshot.note}` : ''}`
            : 'A saved copy of the statement.'
        }
      >
        {changed ? (
          <p className="mt-1 text-sm font-medium text-amber-700">
            Figures {changed.how === 'edited' ? 'edited by hand' : 'recalculated'} on {formatColomboDateTime(new Date(changed.at))}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Link href="/profit-loss/carnival" className={linkButton}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          {snapshot && !isEditing ? (
            <>
              <a href={`${exportUrl}pdf`} target="_blank" rel="noopener" className={linkButton}>
                <FileText className="h-4 w-4" /> View PDF
              </a>
              <a href={`${exportUrl}xlsx`} className={linkButton}>
                <Download className="h-4 w-4" /> Excel
              </a>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  setNotice(null);
                  setIsEditing(true);
                }}
              >
                <Pencil className="mr-1 h-4 w-4" /> Edit
              </Button>
              <Button type="button" variant="outline" disabled={isBusy} onClick={recalculate}>
                <RefreshCw className="mr-1 h-4 w-4" /> Recalculate
              </Button>
              <Button type="button" variant="destructive" disabled={isBusy} onClick={remove}>
                <Trash2 className="mr-1 h-4 w-4" /> Delete
              </Button>
            </>
          ) : null}
        </div>
      </PageHeader>

      <NoticeBox notice={notice ?? (error ? { kind: 'error', text: error } : null)} />
      {!snapshot && !error ? <p className="text-sm text-slate-500">Loading...</p> : null}
      {snapshot && isEditing ? (
        <SnapshotEditor
          snapshot={snapshot}
          onCancel={() => setIsEditing(false)}
          onSaved={() => {
            setIsEditing(false);
            setNotice({ kind: 'success', text: 'Snapshot saved.' });
            reload();
          }}
        />
      ) : snapshot ? (
        <>
          <Warnings items={snapshot.statement.warnings} />
          <StatementTables statement={snapshot.statement} />
        </>
      ) : null}
    </div>
  );
}
