'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

const SECTIONS = [
  // Overview is hidden: { href: '/profit-loss', label: 'Overview' }
  { href: '/profit-loss/carnival', label: 'Profit & Loss' },
  { href: '/profit-loss/settings', label: 'Settings' },
];

/** The sections inside Profit & Loss. The admin sidebar has only one link to them. */
export default function SectionNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Profit & Loss sections"
      className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm"
    >
      <Link
        href="/admin"
        className="mr-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Admin
      </Link>
      {SECTIONS.map((section) => {
        const isActive =
          pathname === section.href || (section.href !== '/profit-loss' && pathname.startsWith(`${section.href}/`));
        return (
          <Link
            key={section.href}
            href={section.href}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
