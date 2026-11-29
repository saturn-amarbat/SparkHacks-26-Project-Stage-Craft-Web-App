"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Send, ShoppingCart, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DemoSignInButton } from "@/components/auth/demo-signin-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SearchMode } from "@/lib/search/hybrid";
import { useCartStore } from "@/lib/store/cart-store";
import { ChatMessage } from "./chat-message";
import { ChatProductCard, type ChatProduct } from "./chat-product-card";

const PENDING_PROMPT_STORAGE_KEY = "stagecraft_pending_chat_prompt";

interface Message {
  role: "user" | "assistant";
  content: string;
  products?: ChatProduct[];
  searchMode?: SearchMode;
  availabilityChecked?: boolean;
}

const STARTER_BRIEFS = [
  "1920s noir Hamlet — period tuxedo & Yorick skull",
  "Victorian gothic manor props",
  "DMX lighting & audio kit for black-box theater",
];

const REFINEMENT_CHIPS = [
  "Check availability for next weekend",
  "Show cheaper options",
  "Add matching lighting",
];

interface ChatInterfaceProps {
  initialAuthenticated: boolean;
  demoAvailable: boolean;
  initialQuery?: string;
}

export default function ChatInterface({
  initialAuthenticated,
  demoAvailable,
  initialQuery = "",
}: ChatInterfaceProps) {
  const [isAuthenticated, setIsAuthenticated] = useState(initialAuthenticated);
  const [pendingPrompt, setPendingPrompt] = useState<string>(initialQuery.trim());
  const [showAuthNotice, setShowAuthNotice] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "Tell me about your scene, character, or technical setup and I will search our inventory, check rental dates, or add items to your cart.",
    },
  ]);
  const [input, setInput] = useState(initialQuery.trim());
  const [isLoading, setIsLoading] = useState(false);
  const latestMessageRef = useRef<HTMLDivElement>(null);
  const didAutoRunRef = useRef(false);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const { refreshCart } = useCartStore();

  useEffect(() => {
    setIsAuthenticated(initialAuthenticated);
  }, [initialAuthenticated]);

  useEffect(() => {
    if (messages.length > 1) {
      latestMessageRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [messages.length, isLoading]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const textToSend = rawText.trim();
      if (!textToSend || isLoading) return;

      if (!isAuthenticated) {
        try {
          window.sessionStorage.setItem(PENDING_PROMPT_STORAGE_KEY, textToSend);
        } catch {
          // Ignore storage unavailability
        }
        setPendingPrompt(textToSend);
        setShowAuthNotice(true);
        setInput(textToSend);
        return;
      }

      const currentHistory = messagesRef.current;
      const userMessage: Message = { role: "user", content: textToSend };
      setMessages((prev) => [...prev, userMessage]);
      setInput("");
      setIsLoading(true);

      try {
        // Collect recently shown product IDs (newest first, capped at 12) so follow-up
        // turns preserve authoritative catalog references from the database.
        const allMessages = [...currentHistory, userMessage];
        const recentProductIds: string[] = [];
        const seenProductIds = new Set<string>();
        for (let i = currentHistory.length - 1; i >= 0; i--) {
          const msg = currentHistory[i];
          if (msg.role === "assistant" && msg.products?.length) {
            for (const product of msg.products) {
              if (product.id && !seenProductIds.has(product.id)) {
                seenProductIds.add(product.id);
                recentProductIds.push(product.id);
                if (recentProductIds.length >= 12) break;
              }
            }
          }
          if (recentProductIds.length >= 12) break;
        }

        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: allMessages.map((msg) => ({
              role: msg.role,
              content: msg.content,
            })),
            ...(recentProductIds.length > 0 && { recentProductIds }),
          }),
        });

        const data = await response.json();

        if (response.status === 401) {
          setIsAuthenticated(false);
          setPendingPrompt(textToSend);
          setShowAuthNotice(true);
          try {
            window.sessionStorage.setItem(PENDING_PROMPT_STORAGE_KEY, textToSend);
          } catch {
            // Ignore storage unavailability
          }
          throw new Error(
            data?.error || "Please sign in to use the AI Assistant.",
          );
        }

        if (!response.ok) {
          throw new Error(data?.error || "Failed to get response");
        }

        const assistantMessage: Message = {
          role: "assistant",
          content: data.message,
          products: Array.isArray(data.products) ? data.products : undefined,
          searchMode: data.searchMode,
          availabilityChecked: Boolean(data.availabilityChecked),
        };

        setMessages((prev) => [...prev, assistantMessage]);

        if (data.cartUpdated === true) {
          void refreshCart();
          toast.success("Items added to cart", {
            description: "Review rental dates and submit in your Shopping Cart.",
            icon: <ShoppingCart className="h-4 w-4" />,
          });
        }
      } catch (error) {
        console.error("Error sending message:", error);
        const errorMessage: Message = {
          role: "assistant",
          content:
            error instanceof Error
              ? error.message
              : "Something went wrong. Please try again.",
        };
        setMessages((prev) => [...prev, errorMessage]);
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated, isLoading, refreshCart],
  );

  // Resume pending handoff prompt (?q=... or saved sessionStorage prompt) after authentication
  useEffect(() => {
    if (!isAuthenticated || didAutoRunRef.current) return;

    let queued = initialQuery.trim();
    if (!queued) {
      try {
        queued =
          window.sessionStorage.getItem(PENDING_PROMPT_STORAGE_KEY)?.trim() ||
          "";
      } catch {
        queued = "";
      }
    }

    if (queued) {
      didAutoRunRef.current = true;
      try {
        window.sessionStorage.removeItem(PENDING_PROMPT_STORAGE_KEY);
      } catch {
        // Ignore storage unavailability
      }
      setPendingPrompt("");
      void sendMessage(queued);
    }
  }, [initialQuery, isAuthenticated, sendMessage]);

  const handleDemoSuccess = async () => {
    setIsAuthenticated(true);
    setShowAuthNotice(false);

    let promptToRun = pendingPrompt.trim() || input.trim();
    if (!promptToRun) {
      try {
        promptToRun =
          window.sessionStorage.getItem(PENDING_PROMPT_STORAGE_KEY)?.trim() ||
          "";
      } catch {
        promptToRun = "";
      }
    }

    try {
      window.sessionStorage.removeItem(PENDING_PROMPT_STORAGE_KEY);
    } catch {
      // Ignore storage unavailability
    }

    if (promptToRun) {
      didAutoRunRef.current = true;
      setPendingPrompt("");
      // Call directly using fresh cookie-authenticated session
      setInput("");
      const currentHistory = messagesRef.current;
      const userMessage: Message = { role: "user", content: promptToRun };
      setMessages((prev) => [...prev, userMessage]);
      setIsLoading(true);
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [...currentHistory, userMessage].map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || "Failed to get response");
        }
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.message,
            products: Array.isArray(data.products) ? data.products : undefined,
            searchMode: data.searchMode,
            availabilityChecked: Boolean(data.availabilityChecked),
          },
        ]);
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              err instanceof Error ? err.message : "Failed to run prompt.",
          },
        ]);
      } finally {
        setIsLoading(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const lastMessage = messages[messages.length - 1];
  const showRefinements =
    isAuthenticated &&
    !isLoading &&
    messages.length > 1 &&
    lastMessage?.role === "assistant" &&
    Boolean(lastMessage.products?.length);

  return (
    <div className="flex flex-col h-full">
      {/* Inline Authentication Banner (Preserves workspace + pending prompt) */}
      {!isAuthenticated && (
        <div className="border-b border-border bg-secondary/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm space-y-0.5">
            <p className="font-medium text-foreground">
              {showAuthNotice && pendingPrompt
                ? "Sign in to run your saved scene search:"
                : "Sign in to search live inventory and save items to your cart."}
            </p>
            {showAuthNotice && pendingPrompt && (
              <p className="text-muted-foreground italic truncate max-w-md">
                &ldquo;{pendingPrompt}&rdquo;
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DemoSignInButton
              demoAvailable={demoAvailable}
              redirectTo="/chat"
              variant="default"
              className="h-8 text-xs px-3"
              onSuccess={handleDemoSuccess}
            />
            <Link
              href={
                pendingPrompt
                  ? `/login?redirectTo=${encodeURIComponent(`/chat?q=${pendingPrompt}`)}`
                  : "/login?redirectTo=/chat"
              }
            >
              <Button variant="outline" size="sm" className="h-8 text-xs">
                Sign in with Email
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Messages Viewport */}
      <div
        data-lenis-prevent
        className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4"
      >
        {messages.map((message, index) => {
          const isLast = index === messages.length - 1;
          const hasProducts = Boolean(message.products?.length);

          return (
            <div
              key={index}
              ref={isLast ? latestMessageRef : undefined}
              className="space-y-2.5"
            >
              <ChatMessage role={message.role} content={message.content} />

              {message.role === "assistant" &&
                (message.searchMode ||
                  hasProducts ||
                  message.availabilityChecked) && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-1">
                    {message.searchMode && (
                      <Badge
                        variant="outline"
                        className="text-[11px] font-normal text-muted-foreground"
                      >
                        {message.searchMode === "hybrid"
                          ? "Hybrid Vector + FTS"
                          : "Lexical Fallback"}
                      </Badge>
                    )}
                    {hasProducts && (
                      <Badge
                        variant="secondary"
                        className="text-[11px] font-normal"
                      >
                        {message.products!.length}{" "}
                        {message.products!.length === 1 ? "match" : "matches"}
                      </Badge>
                    )}
                    {message.availabilityChecked && (
                      <Badge
                        variant="secondary"
                        className="text-[11px] font-normal text-emerald-700"
                      >
                        Availability Checked
                      </Badge>
                    )}
                  </div>
                )}

              {hasProducts && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
                  {message.products!.map((product) => (
                    <ChatProductCard key={product.id} product={product} />
                  ))}
                </div>
              )}
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-card border border-border rounded-2xl px-4 py-3 text-xs text-muted-foreground flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-violet-700 animate-pulse" />
              Searching catalog &amp; verifying details...
            </div>
          </div>
        )}

        {/* Starter Briefs */}
        {messages.length === 1 && (
          <div className="pt-4 space-y-3">
            <p className="text-xs uppercase tracking-wider font-medium text-muted-foreground text-center">
              Start with a theatrical scene brief
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {STARTER_BRIEFS.map((brief) => (
                <button
                  key={brief}
                  type="button"
                  onClick={() => void sendMessage(brief)}
                  className="text-xs sm:text-sm rounded-full border border-border bg-card px-3.5 py-1.5 text-foreground hover:bg-secondary transition-colors text-left"
                >
                  {brief}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Follow-up Refinement Chips */}
        {showRefinements && (
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground mr-1">
              Refine:
            </span>
            {REFINEMENT_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void sendMessage(chip)}
                className="text-xs rounded-full border border-border bg-secondary/50 px-3 py-1 text-foreground hover:bg-secondary transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-border p-3 sm:p-4 bg-card/50">
        <div className="flex items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe your role..."
            aria-label="Describe your production needs"
            disabled={isLoading}
            rows={1}
            className="flex-1 min-h-10 max-h-32 resize-none bg-background"
          />
          <Button
            type="button"
            onClick={() => void sendMessage(input)}
            disabled={!input.trim() || isLoading}
            size="icon"
            aria-label="Send message"
            className="h-10 w-10 shrink-0"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground mt-1.5 hidden sm:block">
          Press <kbd className="font-mono">Enter</kbd> to send,{" "}
          <kbd className="font-mono">Shift + Enter</kbd> for a new line.
        </p>
      </div>
    </div>
  );
}
