import { redirect } from 'next/navigation';
import { getHeaderAuthStatus } from '@/app/actions/auth';
import { AuthTabsCard } from '@/components/auth/auth-tabs-card';
import { hasConfiguredDemoAccount } from '@/lib/demo/fixtures';
import { safeRedirect } from '@/lib/validation';

export const dynamic = 'force-dynamic';

interface SignupPageProps {
  searchParams: Promise<{ redirectTo?: string }>;
}

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const redirectTo = safeRedirect(params.redirectTo ?? null);
  const auth = await getHeaderAuthStatus();

  if (auth.authenticated) {
    redirect(params.redirectTo ? redirectTo : '/profile');
  }

  return (
    <AuthTabsCard
      defaultTab="signup"
      demoAvailable={hasConfiguredDemoAccount()}
      redirectTo={redirectTo}
    />
  );
}
