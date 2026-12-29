/** PDF and Excel copies of a saved Carnival P&L snapshot. */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

import { groupByVendor } from '@/lib/carnival-pl';
import { formatColomboDateTime } from '@/lib/dateUtils';
import type { CarnivalCostLine, CarnivalSnapshot } from '@/types/carnival-pl';

type Cell = string | number | null;
type Section = { title: string; head: string[]; rows: Array<{ cells: Cell[]; strong?: boolean }> };

const percent = (value: number | null) => (value === null ? '-' : `${(value * 100).toFixed(2)}%`);

function buildSections({ statement: s }: CarnivalSnapshot): Section[] {
  const costs = (items: CarnivalCostLine[]) =>
    items.map((l) => ({ cells: [l.label, l.percent_label ?? '', l.amount] as Cell[] }));
  const total = (label: string, rate: string, amount: number) => ({ cells: [label, rate, amount] as Cell[], strong: true });

  const assigned = s.games.filter((g) => g.game_id !== null);
  const hasVendors = assigned.some((g) => g.vendor_name !== undefined);
  const gameRow = (g: (typeof s.games)[number], indent: string) => ({
    cells: [indent + g.name, g.income, g.percent_label, g.direct_cost, g.gross_profit, percent(g.gross_margin)] as Cell[],
  });
  const gameRows: Section['rows'] = hasVendors
    ? groupByVendor(assigned).flatMap(({ vendor, rows }) => {
        const income = rows.reduce((sum, g) => sum + g.income, 0);
        const gross = rows.reduce((sum, g) => sum + g.gross_profit, 0);
        const cost = rows.reduce((sum, g) => sum + g.direct_cost, 0);
        return [
          { cells: [vendor, income, '', cost, gross, percent(income > 0 ? gross / income : null)], strong: true },
          ...rows.map((g) => gameRow(g, '   ')),
        ];
      })
    : assigned.map((g) => gameRow(g, ''));

  return [
    {
      title: 'Summary',
      head: ['Description', '% of income', 'Amount (LKR)'],
      rows: [
        total('Total Income', '', s.total_income),
        { cells: ['Less: Direct Expenses', '', s.total_direct] },
        total('Gross Profit', percent(s.gross_margin), s.gross_profit),
        { cells: ['Less: Administration Expenses', '', s.total_admin] },
        { cells: ['Less: Finance Expenses', '', s.total_finance] },
        total('Net Profit Before Tax', percent(s.net_before_tax_margin), s.net_before_tax),
        { cells: [`Less: Provision for Income Tax (${s.tax_percent_label})`, '', s.tax] },
        total('Net Profit After Tax', percent(s.net_after_tax_margin), s.net_after_tax),
      ],
    },
    {
      title: 'Income by Vendor and Game',
      head: ['Vendor / game', 'Income', 'Share %', 'Direct cost', 'Gross profit', 'Margin'],
      rows: [
        ...gameRows,
        ...s.games.filter((g) => g.game_id === null).map((g) => gameRow(g, '')),
        { cells: ['Total Income', s.total_income, '', null, null, ''], strong: true },
      ],
    },
    {
      title: 'Direct Expenses / Revenue Share',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.direct_lines), total('Total Direct Expenses', '', s.total_direct)],
    },
    {
      title: 'Administration Expenses',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.admin_lines), total('Total Administration Expenses', '', s.total_admin)],
    },
    {
      title: 'Finance Expenses',
      head: ['Description', 'Rate', 'Amount (LKR)'],
      rows: [...costs(s.finance_lines), total('Total Finance Expenses', '', s.total_finance)],
    },
  ];
}

function headerLines(snapshot: CarnivalSnapshot): string[] {
  const { changed } = snapshot.statement;
  return [
    `Period: ${snapshot.from_date} to ${snapshot.to_date} (Asia/Colombo)`,
    `Snapshot saved: ${formatColomboDateTime(new Date(snapshot.created_at))}`,
    ...(changed
      ? [`Figures ${changed.how === 'edited' ? 'edited by hand' : 'recalculated'}: ${formatColomboDateTime(new Date(changed.at))}`]
      : []),
    ...(snapshot.note ? [`Note: ${snapshot.note}`] : []),
  ];
}

const TITLE = 'Port City Republic - Carnival Profit & Loss';

export function buildSnapshotExcel(snapshot: CarnivalSnapshot): ArrayBuffer {
  const rows: Cell[][] = [[TITLE], ...headerLines(snapshot).map((line) => [line]), []];
  for (const section of buildSections(snapshot)) {
    rows.push([section.title], section.head, ...section.rows.map((r) => r.cells), []);
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  for (const [address, cell] of Object.entries(sheet)) {
    if (!address.startsWith('!') && cell.t === 'n') cell.z = '#,##0.00';
  }
  sheet['!cols'] = [44, 18, 18, 18, 18, 12].map((wch) => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Profit & Loss');
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

export function buildSnapshotPdf(snapshot: CarnivalSnapshot): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  let y = 44;
  doc.setProperties({ title: TITLE });
  doc.setFont('helvetica', 'bold').setFontSize(15).text(TITLE, margin, y);
  doc.setFont('helvetica', 'normal').setFontSize(9);
  for (const line of headerLines(snapshot)) {
    for (const part of doc.splitTextToSize(line, width) as string[]) doc.text(part, margin, (y += 13));
  }
  y += 14;

  const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  for (const section of buildSections(snapshot)) {
    autoTable(doc, {
      startY: y,
      head: [
        [{ content: section.title, colSpan: section.head.length, styles: { halign: 'left', fontSize: 10 } }],
        section.head.map((content, i) => ({
          content,
          styles: { halign: i ? 'right' : 'left', fillColor: [241, 245, 249], textColor: [71, 85, 105] },
        })),
      ],
      body: section.rows.map((row) =>
        row.cells.map((cell, i) => ({
          content: typeof cell === 'number' ? money.format(cell) : (cell ?? ''),
          styles: {
            halign: i ? ('right' as const) : ('left' as const),
            fontStyle: row.strong ? ('bold' as const) : ('normal' as const),
          },
        }))
      ),
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 3.5 },
      headStyles: { fillColor: [15, 23, 42] },
      rowPageBreak: 'avoid',
      margin: { left: margin, right: margin },
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 16;
  }
  return doc.output('arraybuffer');
}
