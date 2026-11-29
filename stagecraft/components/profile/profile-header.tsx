'use client';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { LogOut, Calendar } from 'lucide-react';
import { signOutCurrentUser } from '@/app/actions/auth';
import { useCartStore } from '@/lib/store/cart-store';
import { formatRentalDate } from '@/lib/pricing';
import { useRouter } from 'next/navigation';

interface ProfileHeaderProps {
  profile: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
    role: string | null;
    bio?: string | null;
    created_at?: string | null;
  };
}

function getInitials(fullName: string | null, email: string): string {
  const clean = (fullName || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  return (email.split('@')[0] || 'SC').slice(0, 2).toUpperCase();
}

export function ProfileHeader({ profile }: ProfileHeaderProps) {
  const router = useRouter();
  const { clearCart } = useCartStore();

  const handleSignOut = async () => {
    await signOutCurrentUser();
    clearCart();
    window.dispatchEvent(new Event('stagecraft:auth-changed'));
    router.push('/login');
    router.refresh();
  };

  const initials = getInitials(profile.full_name, profile.email);

  return (
    <Card className="mb-8 border-border bg-card shadow-xs">
      <CardContent className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <Avatar className="h-16 w-16 sm:h-20 sm:w-20 border border-border mx-auto sm:mx-0">
            <AvatarImage src={profile.avatar_url || ''} />
            <AvatarFallback className="bg-primary text-primary-foreground text-xl font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1 text-center sm:text-left space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold font-heading tracking-tight text-foreground">
                {profile.full_name || 'Theater Professional'}
              </h1>
              <Badge variant="secondary" className="capitalize">
                {profile.role || 'Member'}
              </Badge>
            </div>

            <p className="text-sm text-muted-foreground break-all">
              {profile.email}
            </p>

            {profile.bio && (
              <p className="text-sm text-muted-foreground max-w-2xl pt-1">
                {profile.bio}
              </p>
            )}

            {profile.created_at && (
              <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5 pt-1">
                <Calendar className="h-3.5 w-3.5" />
                Member since {formatRentalDate(profile.created_at)}
              </p>
            )}
          </div>

          <div className="flex justify-center sm:justify-end shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
