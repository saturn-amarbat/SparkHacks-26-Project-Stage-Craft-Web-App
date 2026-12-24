import Link from 'next/link';
import { getUserRentals } from '@/app/actions/rentals';
import { getUserProfile } from '@/app/actions/profile';
import { ProfileHeader } from '@/components/profile/profile-header';
import { RentalHistory } from '@/components/profile/rental-history';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const { data: profile, error: profileError } = await getUserProfile();

  if (profileError || !profile) {
    redirect('/login?redirectTo=/profile');
  }

  const { data: rentals } = await getUserRentals();
  const rentalRows = rentals || [];

  const pendingCount = rentalRows.filter(
    (r) => r.status === 'pending',
  ).length;
  const activeCount = rentalRows.filter(
    (r) => r.status === 'confirmed' || r.status === 'active',
  ).length;
  const pastCount = rentalRows.filter(
    (r) => r.status === 'completed' || r.status === 'cancelled',
  ).length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <ProfileHeader profile={profile} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <Card className="border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Pending Requests
            </span>
            <span className="text-2xl font-bold font-heading">
              {pendingCount}
            </span>
          </CardContent>
        </Card>
        <Card className="border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Confirmed &amp; Active
            </span>
            <span className="text-2xl font-bold font-heading">
              {activeCount}
            </span>
          </CardContent>
        </Card>
        <Card className="border-border bg-card shadow-none">
          <CardContent className="p-4 flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Completed / Past
            </span>
            <span className="text-2xl font-bold font-heading">{pastCount}</span>
          </CardContent>
        </Card>
      </div>

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold font-heading">
              Rental &amp; Reservation History
            </h2>
            <p className="text-sm text-muted-foreground">
              Track your pending reservation requests and active rentals.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/marketplace">
              <Button variant="outline" size="sm">
                Browse Marketplace
              </Button>
            </Link>
            <Link href="/chat">
              <Button size="sm">Ask AI Assistant</Button>
            </Link>
          </div>
        </div>

        <RentalHistory rentals={rentalRows} />
      </section>
    </div>
  );
}
