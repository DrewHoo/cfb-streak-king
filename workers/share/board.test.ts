// A board's card says where it came from and the day it is true on, and an
// address with a team open (?t=) gets a card of its own with that team's row
// lit. The teams are found in the payload, never named: a week's games change
// who is where on a board.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import worker from './index.ts';
import payload from '../../src/data/payload.json';
import { P, teams, activeBoard, allTimeBoard, todayEpochDay } from '../../src/lib/model.ts';
import { DEFAULT_CHIPS } from '../../src/lib/definition.ts';

// Read the card's markup at the rasterizer boundary, as game.test.ts does.
vi.mock('workers-og', () => ({ ImageResponse: Response }));

const origin = 'https://pages.example';
const base = '/cfb-streak-king';
const ctx = { waitUntil() {} } as unknown as ExecutionContext;
const get = (path: string) => worker.fetch(new Request(`https://share.example${base}/${path}`), { ORIGIN: origin, NO_REPORT: '1' }, ctx);
const card = async (query: string) => (await get(`share/og.png?${query}`)).text();

/** What the worker's head rewrite set, by selector: the test stands in for the Workers runtime's HTMLRewriter. */
class HeadRewrite {
  set: Record<string, string> = {};
  on(selector: string, handler: { element(e: { setAttribute(k: string, v: string): void; setInnerContent(v: string): void }): void }) {
    handler.element({ setAttribute: (_k, v) => { this.set[selector] = v; }, setInnerContent: (v) => { this.set[selector] = v; } });
    return this;
  }
  transform() { return Response.json(this.set); }
}
const ogImage = async (path: string) => ((await (await get(path)).json()) as Record<string, string>)['meta[property="og:image"]'];

beforeEach(() => {
  const cache = new Map<string, Response>();
  vi.stubGlobal('caches', { default: {
    match: (key: Request) => cache.get(key.url)?.clone(),
    put: (key: Request, res: Response) => cache.set(key.url, res),
  } });
  vi.stubGlobal('HTMLRewriter', HeadRewrite);
  vi.stubGlobal('fetch', (input: Request | string) => {
    const path = new URL(typeof input === 'string' ? input : input.url).pathname;
    if (path === `${base}/share/payload.json`) return Response.json(payload);
    if (path === `${base}/share/meta.json`) return Response.json({ site: 'College Football Streak King', teams: Object.fromEntries(teams.map((t) => [t.id, t.name])), mascots: [], colors: [] });
    // no marks: a row shows its team's initial
    if (path.startsWith(`${base}/logos-color/`)) return new Response(null, { status: 404 });
    return new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

// every team's active losing streak in all games, a team a row
const LOSING = 'c=all&dir=L&scope=active';
const losing = activeBoard([], 'L', todayEpochDay());
const idOf = (row: { ti: number }) => teams[row.ti].id;
const nameOf = (row: { ti: number }) => teams[row.ti].name;
/** The card's rows as markup, top to bottom; the last one runs on into the card's foot. */
const rowsOf = (html: string) => html.split('align-items:center; gap:16px;').slice(1);
const isLit = (row: string) => row.includes('box-shadow');
const saysName = (row: string, name: string) => row.includes(`>${name}</div>`);

test('a board’s card ends on the site’s address and says the day its streaks are true on', async () => {
  const html = await card(LOSING);
  expect(html).toContain('DREWHOOVER.COM/CFB-STREAK-KING');
  expect(html).toContain(`UPDATED ${String(P.builtAt).slice(0, 10)}`);
  expect(rowsOf(html).filter(isLit)).toHaveLength(0);
});

test.runIf(losing.length > 6)('a team open among the first rows lights its row where it stands', async () => {
  const rows = rowsOf(await card(`${LOSING}&t=${idOf(losing[1])}`));
  expect(rows).toHaveLength(6);
  expect(rows.map(isLit)).toEqual([false, true, false, false, false, false]);
  expect(saysName(rows[1], nameOf(losing[1]))).toBe(true);
  // the board's order says its place
  expect(rows[1]).not.toContain('#2 OF');
});

test.runIf(losing.length > 6)('a team further down takes the last row and says where it stands', async () => {
  const at = losing.length - 1;
  const rows = rowsOf(await card(`${LOSING}&t=${idOf(losing[at])}`));
  expect(rows).toHaveLength(6);
  expect(rows.map(isLit)).toEqual([false, false, false, false, false, true]);
  expect(saysName(rows[5], nameOf(losing[at]))).toBe(true);
  expect(rows[5]).toContain(`#${at + 1} OF ${losing.length} · SINCE`);
  // the fifth row keeps its place; the sixth gave its row up
  expect(saysName(rows[4], nameOf(losing[4]))).toBe(true);
  expect(rows.some((r) => saysName(r, nameOf(losing[5])))).toBe(false);
});

test('an all-time board opens the run the address names, else the team’s longest', async () => {
  // the default board: every winning run against unranked opponents, so a team has many rows
  const board = allTimeBoard(DEFAULT_CHIPS, 'W', todayEpochDay());
  // a run past the first six whose team has a longer one
  const at = board.findIndex((r, i) => i >= 6 && board.findIndex((o) => o.ti === r.ti) < i);
  const longest = board.findIndex((o) => o.ti === board[at].ti);
  const named = rowsOf(await card(`t=${idOf(board[at])}&run=${board[at].s.start!.ep}`));
  expect(isLit(named[5])).toBe(true);
  expect(named[5]).toContain(`#${(at + 1).toLocaleString('en-US')} OF ${board.length.toLocaleString('en-US')} · `);
  const unnamed = rowsOf(await card(`t=${idOf(board[at])}`));
  expect(unnamed.findIndex(isLit)).toBe(Math.min(longest, 5));
});

test('a team that holds no streak on the board lights nothing', async () => {
  const off = teams.find((t, ti) => !losing.some((r) => r.ti === ti))!;
  expect(rowsOf(await card(`${LOSING}&t=${off.id}`)).filter(isLit)).toHaveLength(0);
  expect(rowsOf(await card(`${LOSING}&t=no-such-team`)).filter(isLit)).toHaveLength(0);
});

test('a board address with a team open points its og:image at that team’s card', async () => {
  const id = idOf(losing[0]);
  expect(await ogImage(`?${LOSING}`)).toBe(`${origin}${base}/share/og.png?c=all&dir=L&scope=active`);
  expect(await ogImage(`?${LOSING}&t=${id}`)).toBe(`${origin}${base}/share/og.png?c=all&dir=L&scope=active&t=${id}`);
  // an all-time board carries the open run too; an active board has one row a team, so it drops it
  expect(await ogImage(`?c=all&t=${id}&run=12345`)).toBe(`${origin}${base}/share/og.png?c=all&t=${id}&run=12345`);
  expect(await ogImage(`?${LOSING}&t=${id}&run=12345`)).toBe(`${origin}${base}/share/og.png?c=all&dir=L&scope=active&t=${id}`);
  // a named definition's page says its board in the path, and a by-opponent page its team
  expect(await ogImage(`longest-active-losing-streaks/?t=${id}`)).toBe(`${origin}${base}/share/og.png?c=all&dir=L&scope=active&t=${id}`);
  const [a, b] = losing.map(idOf);
  expect(await ogImage(`team/${a}/losing-streaks-by-opponent/?t=${b}`)).toBe(`${origin}${base}/share/og.png?as=${a}&dir=L&t=${b}`);
});
