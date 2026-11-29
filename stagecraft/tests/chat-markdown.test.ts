import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSimpleMarkdown } from '../components/chat/chat-message';

test('parseSimpleMarkdown parses paragraphs, unordered lists, and ordered lists', () => {
  const input = [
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
