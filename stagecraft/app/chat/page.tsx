import { cookies } from 'next/headers';
import Link from 'next/link';
import ChatInterface from '@/components/chat/chat-interface';
import { DemoSignInButton } from '@/components/auth/demo-signin-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DEMO_SESSION_COOKIE,
  hasConfiguredDemoAccount,
  isDemoFixturesEnabled,
} from '@/lib/demo/fixtures';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

async function checkChatSession(): Promise<boolean> {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    return cookieStore.get(DEMO_SESSION_COOKIE)?.value === '1';
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return false;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user?.id);
  } catch {
    return false;
  }
}

export default async function ChatPage() {
  const isAuthenticated = await checkChatSession();
  const demoAvailable = hasConfiguredDemoAccount();
  const demoFixtures = isDemoFixturesEnabled();

  return (
    <div className="container mx-auto px-4 h-[calc(100vh-4rem)] pt-20">
      <div className="h-full flex flex-col">
        <div className="py-4 border-b flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">AI Assistant</h1>
            <p className="text-sm text-muted-foreground">
              Describe your role. We&apos;ll find matching items and add them to
              your cart when you ask.
            </p>
          </div>
          {demoFixtures && (
            <Badge variant="secondary">Local Demo Fixtures</Badge>
          )}
        </div>

        {isAuthenticated ? (
          <div className="flex-1 overflow-hidden">
            <ChatInterface />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full border rounded-2xl p-6 text-center space-y-4 bg-card">
              <h2 className="text-xl font-semibold">
                Sign in to use the AI Assistant
              </h2>
              <p className="text-sm text-muted-foreground">
                The assistant searches theatrical inventory and saves items
                directly to your account&apos;s cart.
              </p>
              <div className="flex flex-col gap-3 pt-2">
                <DemoSignInButton
                  demoAvailable={demoAvailable}
                  redirectTo="/chat"
                  variant="default"
                  className="w-full"
                />
                <Link href="/login?redirectTo=/chat">
                  <Button variant="outline" className="w-full">
                    Sign in with Email
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
