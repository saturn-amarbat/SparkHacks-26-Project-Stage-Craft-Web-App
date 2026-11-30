'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CartButton } from '@/components/cart/cart-button';
import {
  getHeaderAuthStatus,
  type HeaderAuthStatus,
} from '@/app/actions/auth';
import { StageCraftLogo } from '@/components/brand/stagecraft-logo';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/marketplace', label: 'Marketplace' },
  { href: '/gigs', label: 'Gigs' },
  { href: '/chat', label: 'AI Assistant' },
];

const ACTIVE_PILL_CLASSES =
  'bg-white/95 text-slate-950 border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.07),inset_0_1px_0_rgba(255,255,255,1)] rounded-full font-semibold';

const INACTIVE_LINK_CLASSES =
  'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.04] border border-transparent rounded-full font-medium';

interface HeaderProps {
  initialUser: HeaderAuthStatus;
  demoFixturesEnabled: boolean;
}

export function Header({ initialUser, demoFixturesEnabled }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const ssrKey = `${initialUser.authenticated}:${initialUser.initials}:${initialUser.label}`;

  const [authOverride, setAuthOverride] = useState<{
    ssrKey: string;
    status: HeaderAuthStatus;
  } | null>(null);

  const auth =
    authOverride && authOverride.ssrKey === ssrKey
      ? authOverride.status
      : initialUser;

  const refreshAuth = useCallback(() => {
    getHeaderAuthStatus()
      .then((status) => {
        setAuthOverride({ ssrKey, status });
      })
      .catch(() => {});
  }, [ssrKey]);

  useEffect(() => {
    const onAuthChanged = () => {
      refreshAuth();
    };
    window.addEventListener('stagecraft:auth-changed', onAuthChanged);

    let unsubscribe: (() => void) | undefined;
    if (
      !demoFixturesEnabled &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      const supabase = createClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (
          event === 'SIGNED_IN' ||
          event === 'SIGNED_OUT' ||
          event === 'USER_UPDATED'
        ) {
          refreshAuth();
          router.refresh();
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    }

    return () => {
      window.removeEventListener('stagecraft:auth-changed', onAuthChanged);
      unsubscribe?.();
    };
  }, [demoFixturesEnabled, refreshAuth, router]);

  return (
    <header className="sticky top-0 z-50 w-full bg-white/86 backdrop-blur-xl backdrop-saturate-150 border-b border-slate-900/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.95),0_1px_3px_rgba(15,23,42,0.04)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Top Row (h-12 mobile, h-14 desktop) */}
        <div className="h-12 sm:h-14 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="group inline-flex items-center gap-2 hover:opacity-85 transition-opacity shrink-0"
          >
            <StageCraftLogo size="md" className="translate-y-[0.5px]" />
            <span className="text-xl sm:text-2xl font-bold tracking-tight font-heading text-slate-950 leading-none">
              StageCraft
            </span>
          </Link>

          {/* Desktop Inline Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-1"
          >
            {NAV_LINKS.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'inline-flex items-center px-3.5 py-1.5 text-sm transition-all duration-150',
                    isActive ? ACTIVE_PILL_CLASSES : INACTIVE_LINK_CLASSES,
                  )}
                >
                  {item.label}
                </Link>
              );
            })}

            <div className="w-px h-4 bg-slate-900/10 mx-2" />
            <CartButton />

            {auth.authenticated ? (
              <Link href="/profile" className="ml-1" aria-label="Open profile">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full gap-2 pl-1.5 pr-3 h-9 border-slate-200/80 bg-white/90 hover:bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                >
                  <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center justify-center">
                    {auth.initials || 'SC'}
                  </span>
                  <span className="text-xs font-medium text-slate-900 max-w-[110px] truncate">
                    {auth.label}
                  </span>
                </Button>
              </Link>
            ) : (
              <Link href="/login" className="ml-1" aria-label="Sign in">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full gap-1.5 h-9 border-slate-200/80 bg-white/90 hover:bg-white text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign In
                </Button>
              </Link>
            )}
          </nav>

          {/* Mobile Top-Right Actions (<640px) */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <CartButton />

            {auth.authenticated ? (
              <Link href="/profile" aria-label="Open profile">
                <Button
                  variant="outline"
                  size="icon"
                  className="rounded-full h-8 w-8 border-slate-200/80 bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                >
                  <span className="text-[11px] font-semibold text-slate-950">
                    {auth.initials || 'SC'}
                  </span>
                </Button>
              </Link>
            ) : (
              <Link href="/login" aria-label="Sign in">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full h-8 px-3 text-xs border-slate-200/80 bg-white/90 text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.05)]"
                >
                  Sign In
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Tier 2: Compact Segmented Glass Nav Strip (<640px) */}
        <div className="sm:hidden h-10 flex items-center border-t border-slate-900/[0.06]">
          <nav
            aria-label="Mobile navigation"
            className="grid grid-cols-3 gap-1 w-full rounded-full bg-slate-900/[0.04] p-0.5 border border-slate-900/[0.06]"
          >
            {NAV_LINKS.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center justify-center py-1 px-2 text-xs whitespace-nowrap transition-all duration-150',
                    isActive ? ACTIVE_PILL_CLASSES : INACTIVE_LINK_CLASSES,
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </header>
  );
}
