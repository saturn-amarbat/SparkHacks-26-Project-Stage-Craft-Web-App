import Link from 'next/link';
import { StageCraftLogo } from '@/components/brand/stagecraft-logo';

const FOOTER_LINKS = [
  { href: '/marketplace', label: 'Marketplace' },
  { href: '/gigs', label: 'Gigs' },
  { href: '/chat', label: 'AI Assistant' },
  { href: '/profile', label: 'Profile' },
];

export function Footer() {
  return (
    <footer className="border-t border-border bg-card/40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <Link
            href="/"
            className="group inline-flex items-center gap-1.5 font-heading font-semibold text-sm text-foreground shrink-0"
          >
            <StageCraftLogo size="sm" className="opacity-85" />
            <span>StageCraft</span>
          </Link>
          <p className="leading-relaxed">
            Demo catalog — reservation requests are saved for demonstration
            without billing or physical fulfillment.
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 shrink-0"
        >
          {FOOTER_LINKS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="hover:text-foreground transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
