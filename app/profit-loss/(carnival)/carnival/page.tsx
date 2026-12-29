import { monthRange, isIsoDate } from '@/lib/carnival-pl';
import { formatColomboDate } from '@/lib/dateUtils';
import StatementView from '@/components/profit-loss/StatementView';

export default async function CarnivalStatementPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { from, to } = await searchParams;
  const today = formatColomboDate(new Date(), 'yyyy-MM-dd');
  const initialPeriod =
    isIsoDate(from) && isIsoDate(to) && from <= to
      ? { from, to }
      : { from: monthRange(today.slice(0, 7)).from, to: today };

  return <StatementView key={`${initialPeriod.from}:${initialPeriod.to}`} initialPeriod={initialPeriod} />;
}
