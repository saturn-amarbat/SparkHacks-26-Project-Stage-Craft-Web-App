import { redirect } from 'next/navigation';
import { getHeaderAuthStatus } from '@/app/actions/auth';
import { AuthTabsCard } from '@/components/auth/auth-tabs-card';
import { hasConfiguredDemoAccount } from '@/lib/demo/fixtures';
import { safeRedirect } from '@/lib/validation';

export const dynamic = 'force-dynamic';

interface LoginPageProps {
  searchParams: Promise<{ redirectTo?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const redirectTo = safeRedirect(params.redirectTo ?? null);
  const auth = await getHeaderAuthStatus();

  if (auth.authenticated) {
    redirect(params.redirectTo ? redirectTo : '/profile');
  }

  return (
    <AuthTabsCard
      defaultTab="login"
      demoAvailable={hasConfiguredDemoAccount()}
      redirectTo={redirectTo}
    />
  );
}
