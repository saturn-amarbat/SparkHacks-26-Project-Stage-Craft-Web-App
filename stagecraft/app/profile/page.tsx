import Link from 'next/link';
import { getUserProfile, getUserRentals } from '@/app/actions/profile';
import { ProfileHeader } from '@/components/profile/profile-header';
import { RentalHistory } from '@/components/profile/rental-history';
import { Button } from '@/components/ui/button';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const { data: profile, error: profileError } = await getUserProfile();

  if (profileError || !profile) {
    redirect('/login?redirectTo=/profile');
  }

  const { data: rentals } = await getUserRentals();

  return (
    <div className="container mx-auto px-4 py-8 pt-24">
      <ProfileHeader profile={profile} />

      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">
              Rental &amp; Reservation History
            </h2>
            <p className="text-muted-foreground">
              Track your pending reservation requests and active rentals.
            </p>
          </div>
          <div className="flex gap-2">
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

        <RentalHistory rentals={rentals || []} />
      </section>
    </div>
  );
}
