import { handleChatRequest } from "@/lib/ai/chat-handler";

export async function POST(req: Request) {
  return handleChatRequest(req);
}
