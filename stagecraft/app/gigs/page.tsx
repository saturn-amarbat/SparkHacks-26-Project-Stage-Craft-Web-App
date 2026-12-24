import { getHeaderAuthStatus } from '@/app/actions/auth';
import { getGigs } from '@/app/actions/gigs';
import { GigCard } from '@/components/gig/gig-card';
import { PostGigForm } from '@/components/gig/post-gig-form';

export const dynamic = 'force-dynamic';

export default async function GigsPage() {
  const [{ data: gigs, error }, auth] = await Promise.all([getGigs(), getHeaderAuthStatus()]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 pb-6 border-b border-border">
        <div>
          <h1 className="text-3xl sm:text-4xl font-bold font-heading mb-1.5">
            Gigs
          </h1>
          <p className="text-muted-foreground">
            Casting calls, production design roles, and crew opportunities.
          </p>
        </div>

        <PostGigForm isAuthenticated={auth.authenticated} />
      </div>

      {error ? (
        <div className="text-center py-12 bg-destructive/5 rounded-xl border border-destructive/30">
          <p className="text-destructive font-medium">Error loading gigs.</p>
        </div>
      ) : !gigs || gigs.length === 0 ? (
        <div className="text-center py-20 bg-muted/20 rounded-xl border border-dashed border-border space-y-3">
          <h3 className="text-xl font-bold text-foreground">No gigs yet</h3>
          <p className="text-sm text-muted-foreground">
            Post the first casting call or crew listing for your production.
          </p>
          <PostGigForm isAuthenticated={auth.authenticated} />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {gigs.map((gig) => (
            <GigCard key={gig.id} gig={gig} />
          ))}
        </div>
      )}
    </div>
  );
}
