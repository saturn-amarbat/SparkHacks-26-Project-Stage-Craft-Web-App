import { cookies } from "next/headers";
import { handleChatRequest } from "@/lib/ai/chat-handler";
import {
  DEMO_SESSION_COOKIE,
  createFixtureChatDeps,
  isDemoFixturesEnabled,
} from "@/lib/demo/fixtures";

export async function POST(req: Request) {
  if (isDemoFixturesEnabled()) {
    const cookieStore = await cookies();
    const isAuthenticated =
      cookieStore.get(DEMO_SESSION_COOKIE)?.value === "1";
    return handleChatRequest(req, createFixtureChatDeps(isAuthenticated));
  }
  return handleChatRequest(req);
}
