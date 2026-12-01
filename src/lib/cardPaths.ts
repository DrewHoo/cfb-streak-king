// Where each page's card is, under the site's base: the image a pasted link
// unfurls as (the page's og:image) and the one its "Save image" button hands
// over. The prerender names its og:image from these, the worker names a
// rewritten board's from boardCard, and App.jsx asks for the page on screen,
// so the three can't drift apart. Pure: the worker imports it.
import { parseDir } from './outcome.ts';
import { boardQuery } from './shareWords.ts';

/** The name a credit uses ("per Streak King", llms.txt's) and the address every card's footer prints. */
export const CREDIT_NAME = 'Streak King';
export const SITE_ADDRESS = 'drewhoover.com/cfb-streak-king';

/** The front page's: this week's rows (the worker's frontCard). */
export const FRONT_CARD = 'share/og.png?front=1';

/** A team page's: a file gen-og.mjs draws for each current FBS team. */
export const teamCard = (id: string) => `og/team/${id}.png`;

/** A series': each team's wins and the last ten meetings. */
export const seriesCard = (id: string, opp: string) => `share/og.png?series=${id}&vs=${opp}`;

/**
 * A running-season game's: `rev` is the hash of the game's card.json, which the
 * prerender writes, so a final gets a fresh image address. Without it the
 * worker keys the card by the day.
 */
export const gameCard = (key: string, rev: string | null) => `share/og.png?game=${encodeURIComponent(key)}${rev ? `&rev=${rev}` : ''}`;

/** A week's broken streaks, or the running week's at-risk streaks. */
export const weekCard = (kind: 'broken' | 'risk', wk: number) => `share/og.png?${kind}=${wk}`;

/** The streak-breakers, or one team's; the running season's by the prerender's addresses, a past season's by the worker's. */
export const breakersCard = (season: number, current: boolean, id: string | null) =>
  id
    ? `share/og.png?breaker=${id}${current ? '' : `&season=${season}`}`
    : `share/og.png?breakers=${season}`;

/**
 * A board's query, in one stable order: the by-opponent board's team, the
 * conditions, the outcome and the scope. `open` adds the open team, whose row
 * the card lights, and on an all-time board which of its runs.
 */
export function boardCardQuery(q: URLSearchParams, open: boolean): string {
  const out = new URLSearchParams();
  if (q.get('as') != null) out.set('as', q.get('as')!);
  if (q.get('c') != null) out.set('c', q.get('c')!);
  const d = parseDir(q.get('dir'));
  if (d && d !== 'W') out.set('dir', d);
  if (q.get('scope') === 'active') out.set('scope', 'active');
  const t = q.get('t');
  if (open && t) {
    out.set('t', t);
    const run = q.get('run');
    if (q.get('scope') !== 'active' && /^-?\d+$/.test(run ?? '')) out.set('run', run!);
  }
  return out.toString();
}

/** A board's card at an address: a named definition's or a by-opponent page's path says its definition (boardQuery). */
export function boardCard(pathname: string, q: URLSearchParams, open: boolean): string {
  const s = boardCardQuery(boardQuery(pathname, q), open);
  return `share/og.png${s ? `?${s}` : ''}`;
}

/**
 * The name a saved card takes: the site's, then the page's own address under the site's base,
 * "streak-king-longest-home-win-streaks.png". A card isn't a file the page
 * names, so a browser would otherwise save "og.png".
 */
export function cardFileName(address: string): string {
  const words = address.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
  return `streak-king${words ? `-${words}` : ''}.png`;
}
