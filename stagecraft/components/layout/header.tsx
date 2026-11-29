'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Menu, LogIn, LogOut, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CartButton } from '@/components/cart/cart-button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  getHeaderAuthStatus,
  signOutCurrentUser,
  type HeaderAuthStatus,
} from '@/app/actions/auth';
import { useCartStore } from '@/lib/store/cart-store';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { href: '/marketplace', label: 'Marketplace' },
  { href: '/gigs', label: 'Gigs' },
  { href: '/chat', label: 'AI Assistant' },
];

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { clearCart } = useCartStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [auth, setAuth] = useState<HeaderAuthStatus>({
    authenticated: false,
    initials: '',
    label: '',
  });

  useEffect(() => {
    let cancelled = false;
    const refreshAuth = () => {
      getHeaderAuthStatus()
        .then((status) => {
          if (!cancelled) {
            setAuth(status);
          }
        })
        .catch(() => {});
    };

    refreshAuth();
    window.addEventListener('stagecraft:auth-changed', refreshAuth);
    return () => {
      cancelled = true;
      window.removeEventListener('stagecraft:auth-changed', refreshAuth);
    };
  }, [pathname]);

  const handleMobileSignOut = async () => {
    await signOutCurrentUser();
    clearCart();
    setAuth({ authenticated: false, initials: '', label: '' });
    setMobileOpen(false);
    window.dispatchEvent(new Event('stagecraft:auth-changed'));
    router.push('/login');
    router.refresh();
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 glass">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex justify-between items-center gap-3">
        <Link
          href="/"
          className="hover:opacity-80 transition-opacity shrink-0"
        >
          <span className="text-xl sm:text-2xl font-bold tracking-tight font-heading text-foreground">
            StageCraft
          </span>
        </Link>

        {/* Desktop Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1"
        >
          {NAV_LINKS.map((item) => {
            const isActive = pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href}>
                <Button
                  variant="ghost"
                  className={cn(
                    'rounded-full text-sm font-medium',
                    isActive
                      ? 'bg-secondary text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-secondary/60',
                  )}
                >
                  {item.label}
                </Button>
              </Link>
            );
          })}

          <div className="w-px h-4 bg-border mx-2" />
          <CartButton />

          {auth.authenticated ? (
            <Link href="/profile" className="ml-1">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full gap-2 pl-1.5 pr-3 h-9 border-border hover:bg-secondary/60"
                aria-label="Open profile"
              >
                <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-[11px] font-semibold flex items-center justify-center">
                  {auth.initials || 'SC'}
                </span>
                <span className="text-xs font-medium max-w-[110px] truncate">
                  {auth.label}
                </span>
              </Button>
            </Link>
          ) : (
            <Link href="/login" className="ml-1">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full gap-1.5 h-9 border-border text-foreground hover:bg-secondary/60"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In
              </Button>
            </Link>
          )}
        </nav>

        {/* Mobile Controls (Fits comfortably inside 390px) */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          <CartButton />

          {auth.authenticated ? (
            <Link href="/profile" aria-label="Open profile">
              <Button
                variant="outline"
                size="icon"
                className="rounded-full h-9 w-9 border-border"
              >
                <span className="text-xs font-semibold text-foreground">
                  {auth.initials || 'SC'}
                </span>
              </Button>
            </Link>
          ) : (
            <Link href="/login" aria-label="Sign in">
              <Button
                variant="outline"
                size="sm"
                className="rounded-full h-9 px-3 text-xs border-border"
              >
                Sign In
              </Button>
            </Link>
          )}

          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 rounded-full"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[280px] sm:w-[320px]">
              <SheetHeader className="text-left border-b pb-4">
                <SheetTitle className="font-heading text-xl">
                  StageCraft
                </SheetTitle>
                <SheetDescription className="text-xs">
                  Theatrical rentals, props &amp; casting
                </SheetDescription>
              </SheetHeader>

              <nav
                aria-label="Mobile navigation"
                className="flex flex-col gap-1.5 px-4 py-2"
              >
                {NAV_LINKS.map((item) => {
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-secondary text-foreground font-semibold'
                          : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}

                <Link
                  href="/cart"
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    pathname.startsWith('/cart')
                      ? 'bg-secondary text-foreground font-semibold'
                      : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                  )}
                >
                  Shopping Cart
                </Link>

                <div className="my-2 border-t border-border" />

                {auth.authenticated ? (
                  <>
                    <Link
                      href="/profile"
                      onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground hover:bg-secondary/60"
                    >
                      <User className="h-4 w-4 text-muted-foreground" />
                      <span>{auth.label} (Profile)</span>
                    </Link>
                    <Button
                      variant="ghost"
                      className="justify-start gap-2 px-3 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={handleMobileSignOut}
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </Button>
                  </>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground bg-secondary hover:bg-secondary/80"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>Sign In / Create Account</span>
                  </Link>
                )}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
