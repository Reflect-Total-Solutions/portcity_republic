import { redirect } from 'next/navigation';

// Overview is hidden for now. Its code is kept in components/profit-loss/OverviewPage.tsx.
// To show it again: export that component here, and add its tab back in SectionNav.tsx.
export default function ProfitLossPage() {
  redirect('/profit-loss/carnival');
}
