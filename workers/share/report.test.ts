// The share worker reports a link preview, and a person's browser asking for a
// card: no search engine, AI crawler or other bot counts as a share
// (2026-10-26), and a browser's visit to a page is the embed's to count.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const worker = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

test('sends Mixpanel nothing for a crawler, only for a link preview', () => {
  expect(worker).toMatch(/if \(!PREVIEWS\.has\(agent\) && !\(browsers && agent === 'browser'\)\) return;/);
  const previews = worker.match(/const PREVIEWS = new Set\(\[([^\]]*)\]\)/)![1];
  for (const bot of ['google', 'bing', 'apple', 'other-bot', 'browser']) expect(previews).not.toContain(`'${bot}'`);
  for (const preview of ['imessage', 'google-messages', 'slack', 'discord']) expect(previews).toContain(`'${preview}'`);
  // Google Messages sends iMessage's tokens too, so it has to match first
  expect(worker.indexOf("'google-messages']")).toBeLessThan(worker.indexOf("'imessage']"));
});

test("a browser counts only where it asks for a card, a save, and the card's event says how it asked", () => {
  // every report that lets a browser through is a `share card`, and each says `how`
  const lettingBrowsers = [...worker.matchAll(/report\(env, ctx, request, '([a-z ]+)', \{[^\n]*\}, true\);/g)];
  expect(lettingBrowsers.length).toBe(2);
  for (const [line, event] of lettingBrowsers) {
    expect(event).toBe('share card');
    expect(line).toContain('how: howOf(request)');
  }
  // the page's unfurl stays a link preview's alone
  for (const [line] of worker.matchAll(/report\(env, ctx, request, 'share unfurl'[^\n]*/g)) expect(line).not.toMatch(/, true\);$/);
});
