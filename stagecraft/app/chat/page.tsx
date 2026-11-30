import { cookies } from 'next/headers';
import ChatInterface from '@/components/chat/chat-interface';
import { Badge } from '@/components/ui/badge';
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

interface ChatPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

export default async function ChatPage({ searchParams }: ChatPageProps) {
  const params = await searchParams;
  const rawQ = Array.isArray(params.q) ? params.q[0] : params.q;
  const initialQuery = (rawQ ?? '').trim().slice(0, 400);

  const isAuthenticated = await checkChatSession();
  const demoAvailable = hasConfiguredDemoAccount();
  const demoFixtures = isDemoFixturesEnabled();

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 h-[calc(100dvh-6rem)] sm:h-[calc(100dvh-4rem)] py-4">
      <div className="h-full flex flex-col rounded-2xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-4 bg-background">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-heading">
              AI Assistant
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Describe your scene, check rental availability, and add matching
              items to your cart.
            </p>
          </div>
          {demoFixtures && (
            <Badge variant="secondary" className="shrink-0">
              Local Demo Fixtures
            </Badge>
          )}
        </div>

        <div className="flex-1 min-h-0">
          <ChatInterface
            initialAuthenticated={isAuthenticated}
            demoAvailable={demoAvailable}
            initialQuery={initialQuery}
          />
        </div>
      </div>
    </div>
  );
}
