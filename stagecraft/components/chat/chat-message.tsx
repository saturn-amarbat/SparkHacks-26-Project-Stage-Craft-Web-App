import React from 'react';
import { cn } from '@/lib/utils';

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'unordered_list'; items: string[] }
  | { type: 'ordered_list'; items: string[] };

const UUID_PAREN_REGEX =
  /\s*\(\s*`?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`?\s*\)/gi;
const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\(\s*(?:https?:\/\/|\/)[^)\s]+\s*\)/gi;
const BARE_URL_PAREN_REGEX = /\(\s*https?:\/\/[^)\s]+\s*\)/gi;

export function sanitizeAssistantText(text: string): string {
  return text
    .replace(MARKDOWN_LINK_REGEX, '$1')
    .replace(UUID_PAREN_REGEX, '')
    .replace(BARE_URL_PAREN_REGEX, '')
    .replace(/`([^`]+)`/g, '$1');
}

export function parseSimpleMarkdown(content: string): MarkdownBlock[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];
  let ulItems: string[] = [];
  let olItems: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paragraphLines.join('\n') });
      paragraphLines = [];
    }
  };
  const flushUl = () => {
    if (ulItems.length > 0) {
      blocks.push({ type: 'unordered_list', items: ulItems });
      ulItems = [];
    }
  };
  const flushOl = () => {
    if (olItems.length > 0) {
      blocks.push({ type: 'ordered_list', items: olItems });
      olItems = [];
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const headingMatch = rawLine.match(/^\s*(#{1,3})\s+(.+)$/);
    const ulMatch = rawLine.match(/^\s*[-*•]\s+(.+)$/);
    const olMatch = rawLine.match(/^\s*\d+[.)]\s+(.+)$/);

    if (!trimmed) {
      flushParagraph();
      flushUl();
      flushOl();
      continue;
    }

    if (headingMatch) {
      flushParagraph();
      flushUl();
      flushOl();
      blocks.push({
        type: 'heading',
        level: Math.min(3, headingMatch[1].length) as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      continue;
    }

    if (ulMatch) {
      flushParagraph();
      flushOl();
      ulItems.push(ulMatch[1]);
      continue;
    }

    if (olMatch) {
      flushParagraph();
      flushUl();
      olItems.push(olMatch[1]);
      continue;
    }

    flushUl();
    flushOl();
    paragraphLines.push(rawLine);
  }

  flushParagraph();
  flushUl();
  flushOl();

  return blocks;
}

function renderInlineBold(text: string): React.ReactNode[] {
  const cleaned = sanitizeAssistantText(text);
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface ChatMessageProps {
  role: 'user' | 'assistant';
  content: string;
}

export function ChatMessage({ role, content }: ChatMessageProps) {
  const isUser = role === 'user';

  if (isUser) {
    return (
      <div className="flex w-full mb-3 justify-end sc-chat-enter">
        <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 bg-primary text-primary-foreground shadow-xs">
          <p className="text-sm whitespace-pre-wrap leading-relaxed">
            {content}
          </p>
        </div>
      </div>
    );
  }

  const blocks = parseSimpleMarkdown(content);

  return (
    <div className="flex w-full mb-3 justify-start sc-chat-enter">
      <div
        className={cn(
          'max-w-[92%] sm:max-w-[80%] rounded-2xl px-4 py-3 border border-border bg-card text-foreground space-y-2.5 text-sm leading-relaxed shadow-xs',
        )}
      >
        {blocks.length === 0 ? (
          <p className="whitespace-pre-wrap">{sanitizeAssistantText(content)}</p>
        ) : (
          blocks.map((block, index) => {
            if (block.type === 'heading') {
              return (
                <p
                  key={index}
                  className={cn(
                    'font-semibold text-foreground tracking-tight',
                    block.level === 1 ? 'text-base' : 'text-sm',
                    index > 0 && 'pt-1',
                  )}
                >
                  {renderInlineBold(block.text)}
                </p>
              );
            }
            if (block.type === 'unordered_list') {
              return (
                <ul key={index} className="list-disc pl-5 space-y-1">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>{renderInlineBold(item)}</li>
                  ))}
                </ul>
              );
            }
            if (block.type === 'ordered_list') {
              return (
                <ol key={index} className="list-decimal pl-5 space-y-1">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx}>{renderInlineBold(item)}</li>
                  ))}
                </ol>
              );
            }
            return (
              <p key={index} className="whitespace-pre-wrap">
                {renderInlineBold(block.text)}
              </p>
            );
          })
        )}
      </div>
    </div>
  );
}
