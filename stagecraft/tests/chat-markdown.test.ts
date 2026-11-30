import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSimpleMarkdown,
  sanitizeAssistantText,
} from '../components/chat/chat-message';

test('parseSimpleMarkdown parses headings, paragraphs, unordered lists, and ordered lists', () => {
  const input = [
    '### Scene Recommendations',
    '',
    'For a **1920s noir Hamlet**, try these pieces:',
    '',
    '- 1920s Black Tuxedo ($45/day)',
    '* Replica Human Skull (Yorick) ($15/day)',
    '• Art Deco Cufflinks Set ($8/day)',
    '',
    '1. Check weekend availability',
    '2) Add selected pieces to cart',
    '',
    'Let me know if you want alternate dates.',
  ].join('\r\n');

  const blocks = parseSimpleMarkdown(input);
  assert.deepEqual(blocks, [
    {
      type: 'heading',
      level: 3,
      text: 'Scene Recommendations',
    },
    {
      type: 'paragraph',
      text: 'For a **1920s noir Hamlet**, try these pieces:',
    },
    {
      type: 'unordered_list',
      items: [
        '1920s Black Tuxedo ($45/day)',
        'Replica Human Skull (Yorick) ($15/day)',
        'Art Deco Cufflinks Set ($8/day)',
      ],
    },
    {
      type: 'ordered_list',
      items: [
        'Check weekend availability',
        'Add selected pieces to cart',
      ],
    },
    {
      type: 'paragraph',
      text: 'Let me know if you want alternate dates.',
    },
  ]);
});

test('parseSimpleMarkdown ignores blank lines and returns empty array for whitespace', () => {
  assert.deepEqual(parseSimpleMarkdown('   \n\n  \r\n '), []);
});

test('sanitizeAssistantText strips markdown links, raw UUID parentheticals, and inline backticks', () => {
  const dirty =
    'Try [1920s Black Tuxedo](https://stagecraft.com/products/123) (`9f7732e3-fa29-4659-999b-8a9bb205514c`) — see `Costume` options.';
  assert.equal(
    sanitizeAssistantText(dirty),
    'Try 1920s Black Tuxedo — see Costume options.',
  );
});
