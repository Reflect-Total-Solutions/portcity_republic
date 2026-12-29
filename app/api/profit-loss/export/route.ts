import { NextResponse } from 'next/server';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import { ERROR_CODES, HTTP_STATUS, RATE_LIMITS } from '@/lib/constants';
import { formatColomboDateTime } from '@/lib/dateUtils';
import { toApiError, ValidationError } from '@/lib/errors';
import {
  buildReportFilename,
  createExcelBufferSheets,
  type ExportRow,
  type ExportSheet,
} from '@/lib/export-helpers';
import { computeProfitLossSummary } from '@/lib/profit-loss';
import { getOptionalAdminUserId, requireProfitLossAccess } from '@/lib/profit-loss-auth';
import { rateLimit } from '@/lib/rateLimit';
import type { ProfitLossSummary } from '@/types/profit-loss';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function formatLkr(amount: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

function buildProfitLossExcel(summary: ProfitLossSummary): ArrayBuffer {
  const summaryRows: ExportRow[] = [
    { Metric: 'Report Period From', Amount_LKR: summary.from_date },
    { Metric: 'Report Period To', Amount_LKR: summary.to_date },
    { Metric: 'Total Cash Sales (LKR)', Amount_LKR: summary.revenue.cash_sales },
    { Metric: 'Total Card Sales (LKR)', Amount_LKR: summary.revenue.card_sales },
    { Metric: 'Total POS Revenue (LKR)', Amount_LKR: summary.profit.total_pos_revenue },
    { Metric: 'Less: Total Vendor Payments (LKR)', Amount_LKR: summary.profit.total_vendor_payments },
    { Metric: 'Gross Profit Before Expenses (LKR)', Amount_LKR: summary.profit.gross_profit_before_expenses },
    { Metric: 'Less: Total Other Expenses (LKR)', Amount_LKR: summary.profit.total_other_expenses },
    { Metric: 'Net Profit After Expenses (LKR)', Amount_LKR: summary.profit.net_profit_after_expenses },
  ];

  const vendorRows: ExportRow[] = summary.vendor_payments.vendors.map((v) => ({
    Vendor: v.vendor_name,
    Email: v.vendor_email,
    Transactions: v.transaction_count,
    Total_Sales_LKR: v.total_sales,
    Commission_Rate: v.effective_commission_label,
    Amount_Payable_LKR: v.commission_payable,
    Missing_Rate_Warning: v.has_missing_rate ? 'YES' : 'NO',
  }));

  const expenseRows: ExportRow[] = summary.expenses.items.map((e) => ({
    Expense_Date: e.expense_date,
    Expense_Name: e.expense_name,
    Category: e.expense_category,
    Description: e.description ?? '',
    Amount_LKR: e.amount,
  }));

  const sheets: ExportSheet[] = [
    { name: 'Profit & Loss Summary', rows: summaryRows },
    { name: 'Vendor Commissions', rows: vendorRows },
    { name: 'Other Expenses', rows: expenseRows },
  ];

  return createExcelBufferSheets(sheets);
}

function buildProfitLossPdf(summary: ProfitLossSummary): ArrayBuffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const margin = 40;
  let y = 44;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Port City Republic - Profit & Loss Statement', margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(`Period: ${summary.from_date} to ${summary.to_date} (Asia/Colombo)`, margin, y);
  y += 14;
  doc.text(`Generated: ${formatColomboDateTime(new Date())}`, margin, y);
  doc.setTextColor(20, 20, 20);
  y += 20;

  // 1. Revenue & Profit Summary
  autoTable(doc, {
    startY: y,
    head: [['Profit & Loss Summary', 'Amount']],
    body: [
      ['Total Cash Sales', formatLkr(summary.revenue.cash_sales)],
      ['Total Card Sales', formatLkr(summary.revenue.card_sales)],
      ['Total POS Revenue', formatLkr(summary.profit.total_pos_revenue)],
      ['Less: Total Vendor Payments', formatLkr(summary.profit.total_vendor_payments)],
      ['Gross Profit Before Expenses', formatLkr(summary.profit.gross_profit_before_expenses)],
      ['Less: Total Other Expenses', formatLkr(summary.profit.total_other_expenses)],
      ['Net Profit After Expenses', formatLkr(summary.profit.net_profit_after_expenses)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 1: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 22;

  // 2. Vendor Payments
  autoTable(doc, {
    startY: y,
    head: [['Vendor', 'Total Sales', 'Commission %', 'Amount Payable']],
    body:
      summary.vendor_payments.vendors.length > 0
        ? [
            ...summary.vendor_payments.vendors.map((v) => [
              v.vendor_name + (v.has_missing_rate ? ' *' : ''),
              formatLkr(v.total_sales),
              v.effective_commission_label,
              formatLkr(v.commission_payable),
            ]),
            ['Total Vendor Payments', '', '', formatLkr(summary.vendor_payments.total_vendor_payments)],
          ]
        : [['No vendors found', '-', '-', formatLkr(0)]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 22;

  // 3. Other Expenses
  autoTable(doc, {
    startY: y,
    head: [['Date', 'Category', 'Expense', 'Description', 'Amount']],
    body:
      summary.expenses.items.length > 0
        ? [
            ...summary.expenses.items.map((e) => [
              e.expense_date,
              e.expense_category,
              e.expense_name,
              e.description ?? '',
              formatLkr(e.amount),
            ]),
            ['Total Other Expenses', '', '', '', formatLkr(summary.expenses.total_other_expenses)],
          ]
        : [['No expenses recorded for this period', '', '', '', formatLkr(0)]],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 4: { halign: 'right' } },
    margin: { left: margin, right: margin },
  });

  return doc.output('arraybuffer');
}

export async function GET(request: Request) {
  try {
    await requireProfitLossAccess();

    const adminUserId = await getOptionalAdminUserId();
    const allowed = rateLimit(
      `profit-loss:export:${adminUserId ?? 'session'}`,
      RATE_LIMITS.ADMIN_MUTATIONS.attempts,
      RATE_LIMITS.ADMIN_MUTATIONS.windowMs
    );

    if (!allowed) {
      return NextResponse.json(
        { error: 'Too many requests', code: ERROR_CODES.RATE_LIMIT_EXCEEDED },
        { status: HTTP_STATUS.RATE_LIMITED }
      );
    }

    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format')?.toLowerCase();
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (format !== 'xlsx' && format !== 'pdf') {
      throw new ValidationError('Invalid export format. Expected xlsx or pdf.');
    }

    const summary = await computeProfitLossSummary(from, to);

    if (format === 'xlsx') {
      const buffer = buildProfitLossExcel(summary);
      const filename = buildReportFilename(`profit-loss-${summary.from_date}-to-${summary.to_date}`, 'xlsx');
      return new Response(buffer, {
        status: HTTP_STATUS.OK,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const pdfBuffer = buildProfitLossPdf(summary);
    const filename = buildReportFilename(`profit-loss-${summary.from_date}-to-${summary.to_date}`, 'pdf');
    return new Response(pdfBuffer, {
      status: HTTP_STATUS.OK,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const apiError = toApiError(error);
    return NextResponse.json(
      { error: apiError.message, code: apiError.code },
      { status: apiError.statusCode }
    );
  }
}
