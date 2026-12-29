import AccessGate from '@/components/profit-loss/AccessGate';
import SectionNav from '@/components/profit-loss/SectionNav';

/** Same frame as the /profit-loss overview page. */
export default function CarnivalProfitLossLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <AccessGate>
          <SectionNav />
          {children}
        </AccessGate>
      </div>
    </main>
  );
}
