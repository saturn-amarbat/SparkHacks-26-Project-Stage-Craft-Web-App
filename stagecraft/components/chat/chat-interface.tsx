"use client";

import { useState, useRef, useEffect } from "react";
import { Send, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChatMessage } from "./chat-message";
import { ChatProductCard, ChatProduct } from "./chat-product-card";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/lib/store/cart-store";
import { toast } from "sonner";

interface Message {
  role: "user" | "assistant";
  content: string;
  products?: ChatProduct[];
}

const SUGGESTED_PROMPTS = [
  "I'm playing Hamlet in a 1920s NYC production",
  "I need props for a Victorian drama",
  "Looking for costumes for a medieval fantasy play",
  "What do I need for a 1950s housewife character?",
];

export default function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "Hi. Tell me about your role and I'll find what you need.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { refreshCart } = useCartStore();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async (messageText?: string) => {
    const textToSend = messageText || input;
    if (!textToSend.trim() || isLoading) return;

    const userMessage: Message = { role: "user", content: textToSend };
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsLoading(true);

    try {
      // Collect recently shown product IDs (newest first, capped at 12) so follow-up
      // turns and clarification turns preserve authoritative catalog references.
      const allMessages = [...messages, userMessage];
      const recentProductIds: string[] = [];
      const seenProductIds = new Set<string>();
      for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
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

      if (!response.ok) {
        throw new Error(data?.error || "Failed to get response");
      }
      const assistantMessage: Message = {
        role: "assistant",
        content: data.message,
        products: Array.isArray(data.products) ? data.products : undefined,
      };

      setMessages((prev) => [...prev, assistantMessage]);

      // Show toast and sync header cart store when items were persisted
      if (data.cartUpdated === true) {
        void refreshCart();
        toast.success("Items added to cart", {
          description: "Check your cart to review and preview checkout",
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
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSuggestedPrompt = (prompt: string) => {
    handleSend(prompt);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {messages.map((message, index) => (
          <div key={index}>
            <ChatMessage
              role={message.role}
              content={message.content}
            />
            {message.products && message.products.length > 0 && (
              <div className="flex justify-start mb-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[80%]">
                  {message.products.map((product) => (
                    <ChatProductCard key={product.id} product={product} />
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-muted rounded-lg px-4 py-3">
              <div className="flex space-x-2">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100" />
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200" />
              </div>
            </div>
          </div>
        )}

        {/* Suggested Prompts - Show only at start */}
        {messages.length === 1 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground text-center">
              Try one of these prompts:
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {SUGGESTED_PROMPTS.map((prompt, index) => (
                <Badge
                  key={index}
                  variant="outline"
                  className="cursor-pointer hover:bg-primary hover:text-primary-foreground transition-colors px-3 py-1"
                  onClick={() => handleSuggestedPrompt(prompt)}
                >
                  {prompt}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="border-t p-4">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyPress}
            placeholder="Describe your role..."
            disabled={isLoading}
            className="flex-1"
          />
          <Button
            onClick={() => handleSend()}
            disabled={!input.trim() || isLoading}
            size="icon"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
