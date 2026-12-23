import { afterEach, expect, test, vi } from 'vitest';
import worker from './index.ts';
import type { GameCard } from './card.ts';

// Read the actual card markup at the rasterizer boundary. A generic fallback is a
// redirect, and a game card missing its pregame streak still returns a 200.
vi.mock('workers-og', () => ({ ImageResponse: Response }));

const origin = 'https://pages.example';
const base = '/cfb-streak-king';
const key = '2026-11-28/auburn-at-alabama';
const ctx = { waitUntil() {} } as unknown as ExecutionContext;
const get = (path: string) => worker.fetch(new Request(`https://share.example${base}/${path}`), { ORIGIN: origin, NO_REPORT: '1' }, ctx);
afterEach(() => vi.unstubAllGlobals());

test('the first published Buffalo bowl link goes to the result, with its query intact', async () => {
  const current = 'game/2026-12-15/buffalo-vs-north-texas/';
  vi.stubGlobal('fetch', (request: Request) => new Response(null, {
    status: new URL(request.url).pathname === `${base}/${current}` ? 200 : 404,
  }));
  const old = await get('game/2026-12-15/north-texas-vs-buffalo/?ref=link');
  expect(old.status).toBe(301);
  expect(old.headers.get('location')).toBe(`https://share.example${base}/${current}?ref=link`);
  expect((await get(current)).status).toBe(200);
  expect((await get('game/2025-12-15/north-texas-vs-buffalo/')).status).toBe(404);
});

test('the same game can unfurl before kickoff and after a shutout without reusing the pregame image', async () => {
  let card: GameCard = {
    away: { name: 'Auburn', espn: null }, home: { name: 'Alabama', espn: null },
    neutral: false, when: 'Nov 28, 2026', rivalry: 'Iron Bowl', score: null,
    line: 'Alabama -7 · line as of 11/26', label: '2 streaks on the line',
    claim: 'Alabama has won 10 straight games at home', detail: '+1 more on the line',
  };
  const cache = new Map<string, Response>();
  vi.stubGlobal('caches', { default: {
    match: (key: Request) => cache.get(key.url)?.clone(),
    put: (key: Request, res: Response) => cache.set(key.url, res),
  } });
  const source = vi.fn((url: string) => {
    if (new URL(url).pathname !== `${base}/game/${key}/card.json`) throw Error(`unexpected fetch ${url}`);
    return Response.json(card);
  });
  vi.stubGlobal('fetch', source);
  const image = (rev: string) => get(`share/og.png?${new URLSearchParams({ game: key, rev })}`);
  const preview = await image('aaaaaaaaaaaa');
  expect(preview.status).toBe(200);
  const before = await preview.text();
  for (const word of ['Auburn', 'Alabama', 'IRON BOWL', 'ALABAMA -7', card.claim!]) expect(before).toContain(word);

  card = { ...card, score: [0, 14], line: null, label: '1 streak broken', claim: 'Alabama had won 10 straight at home', detail: null };
  const final = await image('bbbbbbbbbbbb');
  expect(final.status).toBe(200);
  const after = await final.text();
  for (const word of ['FINAL', '14–0', '1 STREAK BROKEN', card.claim!]) expect(after).toContain(word);
  expect(after).not.toContain('ON THE LINE');
  expect(await (await image('bbbbbbbbbbbb')).text()).toBe(after);
  expect(source).toHaveBeenCalledTimes(2);
  expect(source.mock.calls.map(([url]) => new URL(url).searchParams.get('rev'))).toEqual(['aaaaaaaaaaaa', 'bbbbbbbbbbbb']);
});

test('old matchup links unfurl the dated game the app opens, or the team page with no game scheduled', async () => {
  const next = '2026-11-21/alabama-at-georgia';
  vi.stubGlobal('fetch', (input: Request | string) => typeof input === 'string' && input.includes('/share/weekly.json')
    ? Response.json({ matchups: { alabama: { next, auburn: key } } })
    : new Response('team page'));
  expect((await get('team/alabama/?vs=auburn')).headers.get('location')).toBe(`https://share.example${base}/game/${key}/`);
  for (const vs of ['next', 'not-scheduled']) {
    expect((await get(`team/alabama/?vs=${vs}`)).headers.get('location')).toBe(`https://share.example${base}/game/${next}/`);
  }
  expect(await (await get('team/auburn/?vs=next')).text()).toBe('team page');
});
