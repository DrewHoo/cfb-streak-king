// An assistant's fetch for a person is counted, and nothing else is: not its
// crawlers, not a browser, not a link preview, not a file.
import { expect, test } from 'vitest';
import { aiFetchEvent, assistantOf } from './ai.ts';

const AT = { site: 'cfb-streak-king', base: '/cfb-streak-king', token: 't' };
const html = (status = 200) => new Response('<html>', { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
const get = (ua: string, path = '/cfb-streak-king/longest-home-win-streaks/?t=alabama', method = 'GET') =>
  new Request(`https://drewhoover.com${path}`, { method, headers: { 'user-agent': ua } });

// the strings each company publishes for its user-triggered fetcher
const ASKED: [string, string][] = [
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot', 'chatgpt'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)', 'claude'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)', 'perplexity'],
  ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; MistralAI-User/1.0; +https://docs.mistral.ai/robots)', 'mistral'],
  ['meta-externalfetcher/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)', 'meta'],
  ['DuckAssistBot/1.2; (+http://duckduckgo.com/duckassistbot.html)', 'duckduckgo'],
];
// crawlers on their own schedule, a browser and a link preview
const NOT_ASKED = [
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +Claude-SearchBot@anthropic.com)',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  'facebookexternalhit/1.1 Facebot Twitterbot/1.0',
];

test('names the assistant whose fetch a person asked for', () => {
  for (const [ua, name] of ASKED) expect(assistantOf(ua), ua).toBe(name);
  for (const ua of NOT_ASKED) expect(assistantOf(ua), ua).toBeNull();
  expect(assistantOf(null)).toBeNull();
});

test('an assistant reading a page is one ai fetch event, with the page', () => {
  const e = aiFetchEvent(get(ASKED[1][0]), html(), AT)!;
  expect(e.event).toBe('ai fetch');
  expect(e.properties).toMatchObject({
    token: 't', site: 'cfb-streak-king', assistant: 'claude', distinct_id: 'ai:claude', status: 200,
    path: '/longest-home-win-streaks/', url: 'https://drewhoover.com/cfb-streak-king/longest-home-win-streaks/?t=alabama',
  });
  // the shell an old game's address is answered with is still a page read
  expect(aiFetchEvent(get(ASKED[0][0], '/cfb-streak-king/game/1971-11-25/nebraska-at-oklahoma/'), html(404), AT)!.properties.status).toBe(404);
  // a site at its domain's root keeps the whole path, and carries its own props
  expect(aiFetchEvent(get(ASKED[0][0], '/nfl/'), html(), { site: 'puttingupnumbers', token: 't', props: { sport: 'nfl' } })!.properties)
    .toMatchObject({ path: '/nfl/', sport: 'nfl' });
});

test('nothing for a crawler, a browser, a file, a HEAD or a local run', () => {
  for (const ua of NOT_ASKED) expect(aiFetchEvent(get(ua), html(), AT), ua).toBeNull();
  const claude = ASKED[1][0];
  const file = (type: string) => new Response('', { headers: { 'content-type': type } });
  expect(aiFetchEvent(get(claude, '/cfb-streak-king/share/og.png?c=home'), file('image/png'), AT)).toBeNull();
  expect(aiFetchEvent(get(claude, '/cfb-streak-king/crowns/alabama.json'), file('application/json'), AT)).toBeNull();
  expect(aiFetchEvent(get(claude, '/cfb-streak-king/llms.txt'), file('text/plain'), AT)).not.toBeNull();
  expect(aiFetchEvent(get(claude, undefined, 'HEAD'), html(), AT)).toBeNull();
  expect(aiFetchEvent(get(claude), html(), { ...AT, off: true })).toBeNull();
});
