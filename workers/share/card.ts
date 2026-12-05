// The share card: a definition's board drawn as a 1200x630 PNG through
// workers-og (satori + resvg wired for workerd, wasm included). The design
// follows gen-og.mjs: the dark room, Graduate counts, serif names, mono
// small print. Fonts ride in the bundle (OFL; the same four the site uses).

import { ImageResponse } from 'workers-og';
import { SITE_ADDRESS } from '../../src/lib/cardPaths.ts';
// wrangler's Data rule hands these over as ArrayBuffers
import graduate from './fonts/Graduate-Regular.ttf';
import mono from './fonts/IBMPlexMono-Regular.ttf';
import monoBold from './fonts/IBMPlexMono-SemiBold.ttf';
import serif from './fonts/SourceSerif4-Regular.ttf';

const BG = '#282127';
const INK = '#efe6d9';
const MUTED = '#bfb2a6';
const LINE = '#453a42';
const CREAM = '#f3e2bc';
const RUST = '#c36c36';
const LIGHT_RUST = '#e49b68';

export interface CardRow {
  count: string;
  name: string;
  /** A dense row's small print under the name. */
  sub?: string;
  /** The count in rust: a losing or not-covering run. */
  bad?: boolean;
  /** "’08–’21" or "since ’19"; said in mono small print. */
  span: string;
  live: boolean;
  /** The team's color mark as a data URI, when its PNG could be fetched. */
  logo: string | null;
  initial: string;
  /** A live run's next qualifying game: "next vs <mark> 10/14". */
  next?: { word: string; logo: string | null; initial: string; date: string } | null;
  /** A dense row's team chips at its right: a mark and a count each (whose streaks a breaker broke). */
  chips?: { logo: string | null; initial: string; n: number }[];
  /** The open team's row on a board (?t=): lit as the page lights its column. */
  open?: boolean;
}

export interface Card {
  heading: string;
  words: string;
  rows: CardRow[];
  /** "1936–2026 · 63,855 games", before the site's address. */
  footer: string;
  /** Rows that are a claim with small print under it (a week's broken or at-risk streaks), not a name and a span. */
  dense?: boolean;
  /** A team's mark beside the heading (a breaker's own card). */
  logo?: string | null;
  /** A line under the rows for what they leave out: "+134 more broken". */
  more?: string | null;
  /** A board's line under its rows, the day its streaks are true on, as the page's dateline says it: "updated 2026-11-29". */
  updated?: string | null;
}

// satori reads the text as-is, entities included, so only the characters
// that would open a tag or close an attribute are escaped; "A&M" stays "A&M"
const esc = (s: string) => s.replace(/</g, '&lt;').replace(/"/g, '&quot;');

// The open team's row, lit as the page lights its column (styles.css,
// .colbtn.hi): a cream wash inside a rust line. It reaches 10px past the
// column on each side, so what the row holds stays where every row has it.
const LIT = `margin:0 -10px; padding:7px 10px; border-radius:4px; background-color:rgba(243,226,188,0.1); box-shadow:0 0 0 1px ${RUST};`;

const mark = (src: string | null, name: string, size: number) => (src
  ? `<img src="${src}" width="${size}" height="${size}" />`
  : `<div style="display:flex; justify-content:center; align-items:center; width:${size}px; height:${size}px; font-family:'Graduate'; font-size:${Math.round(size / 2)}px; color:${MUTED};">${esc(name[0] ?? '?')}</div>`);

const wordmark = (text = 'COLLEGE FOOTBALL STREAK KING') =>
  `<div style="display:flex; font-family:'IBM Plex Mono'; font-weight:600; font-size:22px; line-height:1.1; letter-spacing:2px; color:${LIGHT_RUST};">${text}</div>`;

const cardFooter = (note?: string) =>
  `<div style="display:flex; flex-wrap:wrap; column-gap:12px; max-width:720px; justify-content:center; font-family:'IBM Plex Mono'; font-size:21px; line-height:1.15; color:${MUTED}; margin-top:8px;">
    ${note ? `<span>${esc(note.toUpperCase())}</span>` : ''}<span style="white-space:nowrap;">${SITE_ADDRESS.toUpperCase()}</span>
  </div>`;

function png(html: string): Response {
  return new ImageResponse(html, {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Graduate', data: graduate as ArrayBuffer, weight: 400, style: 'normal' },
      { name: 'IBM Plex Mono', data: mono as ArrayBuffer, weight: 400, style: 'normal' },
      { name: 'IBM Plex Mono', data: monoBold as ArrayBuffer, weight: 600, style: 'normal' },
      { name: 'Source Serif 4', data: serif as ArrayBuffer, weight: 400, style: 'normal' },
    ],
  });
}

export function renderCard(card: Card): Response {
  const rows = card.dense
    ? card.rows.map((r) => `
    <div style="display:flex; flex-direction:row; align-items:center; gap:8px; padding:4px 0; border-bottom:1px dashed ${LINE};">
      <div style="display:flex; justify-content:flex-end; flex-shrink:0; width:52px; font-family:'Graduate'; font-size:28px; color:${r.bad ? LIGHT_RUST : CREAM};">${esc(r.count)}</div>
      ${r.logo
        ? `<img src="${r.logo}" width="32" height="32" />`
        : `<div style="display:flex; justify-content:center; width:32px; font-family:'Graduate'; font-size:18px; color:${MUTED};">${esc(r.initial)}</div>`}
      <div style="display:flex; flex-direction:column; flex:1; min-width:0;">
        <div style="display:flex; font-family:'Source Serif 4'; font-size:20px; line-height:1.2; color:${INK}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(r.name)}</div>
        <div style="display:flex; font-family:'IBM Plex Mono'; font-size:18px; line-height:1.1; color:${MUTED}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc((r.sub ?? '').toUpperCase())}</div>
      </div>
      ${r.chips?.length ? `<div style="display:flex; flex-direction:row; justify-content:flex-end; gap:4px; flex-shrink:0;">${r.chips.map((c) => `
        <div style="display:flex; flex-direction:row; align-items:center; gap:2px; padding:2px 5px 2px 4px; border:1px solid ${LINE}; border-radius:999px; font-family:'IBM Plex Mono'; font-weight:600; font-size:19px; color:${INK};">
          ${c.logo ? `<img src="${c.logo}" width="20" height="20" />` : `<span style="font-family:'Graduate'; font-size:17px;">${esc(c.initial)}</span>`}<span>${c.n}</span>
        </div>`).join('')}</div>` : ''}
    </div>`).join('')
    : card.rows.map((r) => `
    <div style="display:flex; flex-direction:row; align-items:center; gap:16px; border-bottom:1px dashed ${LINE}; ${r.open ? LIT : 'padding:7px 0;'}">
      <div style="display:flex; justify-content:flex-end; width:80px; flex-shrink:0; font-family:'Graduate'; font-size:34px; color:${CREAM};">${esc(r.count)}</div>
      ${r.logo
        ? `<img src="${r.logo}" width="38" height="38" />`
        : `<div style="display:flex; justify-content:center; width:38px; font-family:'Graduate'; font-size:20px; color:${MUTED};">${esc(r.initial)}</div>`}
      <div style="display:flex; flex:1; min-width:0; font-family:'Source Serif 4'; font-size:29px; line-height:1.1; color:${INK};">${esc(r.name)}</div>
      <div style="display:flex; flex-direction:row; flex-shrink:0; align-items:center; gap:6px; font-family:'IBM Plex Mono'; font-size:22px; color:${r.live ? LIGHT_RUST : MUTED};">
        <span>${esc(r.span.toUpperCase())}</span>
        ${r.next ? `<span>· NEXT ${esc(r.next.word.toUpperCase())}</span>${r.next.logo
          ? `<img src="${r.next.logo}" width="20" height="20" />`
          : `<span style="font-family:'Graduate'; font-size:18px; color:${MUTED};">${esc(r.next.initial)}</span>`}<span>${esc(r.next.date)}</span>` : ''}
      </div>
    </div>`).join('');

  // one small line under the rows: what they leave out, or the day a board is true on
  const underRows = card.more ?? card.updated;

  // every meaningful glyph stays inside the centered 720px column: Reddit's
  // compact feed center-crops the 1.91:1 card to a near-square thumbnail,
  // and a safe-zone layout survives any such crop
  const html = `
  <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; background-color:${BG}; padding:26px 0 20px;
              background-image: radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
    ${wordmark()}
    <div style="display:flex; flex-direction:row; align-items:center; gap:14px; margin-top:8px; max-width:720px;">
      ${card.logo ? `<img src="${card.logo}" width="44" height="44" />` : ''}
      <div style="display:flex; font-family:'Graduate'; font-size:36px; line-height:1.1; color:${CREAM};">${esc(card.heading.toUpperCase())}</div>
    </div>
    <div style="display:flex; font-family:'Source Serif 4'; font-size:27px; line-height:1.15; color:${MUTED}; margin-top:4px; max-width:720px; text-align:center;">${esc(card.words)}</div>
    <div style="display:flex; flex-direction:column; margin-top:10px; flex-grow:1; width:720px;">${rows}
      ${underRows ? `<div style="display:flex; justify-content:center; font-family:'IBM Plex Mono'; font-size:21px; line-height:1.1; color:${MUTED}; margin-top:8px;">${esc(underRows.toUpperCase())}</div>` : ''}
    </div>
    ${cardFooter(card.footer)}
  </div>`;

  return png(html);
}

/** The prerender writes one card.json beside each running-season game's HTML. */
export interface GameCard {
  away: { name: string; espn: string | null };
  home: { name: string; espn: string | null };
  neutral: boolean;
  when: string;
  rivalry: string | null;
  score: [home: number, away: number] | null;
  line: string | null;
  label: string;
  claim: string | null;
  detail: string | null;
}

export function renderGameCard(c: GameCard, awayLogo: string | null, homeLogo: string | null): Response {
  const side = (name: string, logo: string | null) => `<div style="display:flex; flex-direction:column; align-items:center; gap:10px; width:234px;">
    ${mark(logo, name, 100)}
    <div style="display:flex; justify-content:center; font-family:'Source Serif 4'; font-size:34px; line-height:1.1; color:${INK}; text-align:center;">${esc(name)}</div>
  </div>`;
  const vs = c.neutral ? 'VS' : 'AT';
  const dateline = [c.rivalry, c.when, c.neutral ? 'Neutral site' : null].filter(Boolean).join(' · ');
  return png(`
    <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; padding:30px 0 24px; background-color:${BG}; background-image:radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
      ${wordmark()}
      <div style="display:flex; max-width:720px; text-align:center; font-family:'IBM Plex Mono'; font-size:26px; line-height:1.1; color:${MUTED}; margin-top:10px;">${esc(dateline.toUpperCase())}</div>
      <div style="display:flex; align-items:center; justify-content:center; width:720px; margin-top:18px;">
        ${side(c.away.name, awayLogo)}
        <div style="display:flex; flex-direction:column; align-items:center; width:240px; font-family:'IBM Plex Mono'; font-size:26px; line-height:1.1; color:${MUTED};">
          ${c.score ? `<span>FINAL</span><span style="font-family:'Graduate'; font-size:56px; color:${CREAM};">${c.score[1]}–${c.score[0]}</span>` : vs}
        </div>
        ${side(c.home.name, homeLogo)}
      </div>
      ${c.line ? `<div style="display:flex; margin-top:10px; font-family:'IBM Plex Mono'; font-size:24px; color:${MUTED};">${esc(c.line.toUpperCase())}</div>` : ''}
      <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; width:720px; flex-grow:1; border-top:1px solid ${LINE}; margin-top:18px; text-align:center;">
        <div style="display:flex; font-family:'IBM Plex Mono'; font-size:24px; font-weight:600; line-height:1.1; color:${MUTED};">${esc(c.label.toUpperCase())}</div>
        ${c.claim ? `<div style="display:flex; justify-content:center; font-family:'Source Serif 4'; font-size:${c.claim.length > 95 ? 30 : 36}px; line-height:1.16; color:${CREAM}; margin-top:12px;">${esc(c.claim)}</div>` : ''}
        ${c.detail ? `<div style="display:flex; font-family:'IBM Plex Mono'; font-size:22px; line-height:1.15; color:${MUTED}; margin-top:10px;">${esc(c.detail.toUpperCase())}</div>` : ''}
      </div>
      ${cardFooter()}
    </div>`);
}

export interface SeriesCard {
  /** "Alabama", "Tennessee": the page's order, left to right. */
  name: string;
  opp: string;
  logo: string | null;
  oppLogo: string | null;
  /** [name's wins, opp's wins, ties] */
  rec: [number, number, number];
  /** "All-time series since 1928 · 13 games · Miami (FL) has won the last 9" */
  summary: string;
  /** the last ten meetings, oldest first: whose win it was (0 name, 1 opp, null a tie) and the season */
  last: { winner: 0 | 1 | null; year: number }[];
}

/** A series card: the split of all-time wins and the last ten meetings, each winner's mark over the year. */
export function renderSeriesCard(c: SeriesCard): Response {
  const [wins, oppWins, ties] = c.rec;
  const totalWins = wins + oppWins;
  const barWidth = 612;
  const numerals = "font-family:'Graduate'; font-size:38px; line-height:1;";
  const side = (src: string | null, name: string, n: number, right: boolean) => `<div style="display:flex; flex-direction:${right ? 'row-reverse' : 'row'}; align-items:center; width:296px; gap:12px;">
      ${mark(src, name, 55)}
      <div style="display:flex; flex-direction:column; max-width:220px; align-items:${right ? 'flex-end' : 'flex-start'};">
        <div style="display:flex; font-family:'Source Serif 4'; font-size:30px; line-height:1.1; color:${INK}; text-align:${right ? 'right' : 'left'};">${esc(name)}</div>
        <div style="display:flex; align-items:baseline; gap:7px;">
          <span style="${numerals} color:${CREAM};">${n}</span>
          <span style="font-family:'IBM Plex Mono'; font-size:26px; line-height:1; color:${MUTED};">${n === 1 ? 'win' : 'wins'}</span>
        </div>
      </div>
    </div>`;
  const game = (g: SeriesCard['last'][number]) => `<div style="display:flex; flex-direction:column; align-items:center; gap:3px; width:120px;">
      ${g.winner == null
        ? `<div style="display:flex; width:40px; height:40px; margin:5px; border:2px dashed ${MUTED}; border-radius:5px;"></div>`
        : mark(g.winner === 0 ? c.logo : c.oppLogo, g.winner === 0 ? c.name : c.opp, 50)}
      <div style="display:flex; ${numerals} color:${INK};">${g.year}</div>
    </div>`;
  // Five years per row fit the centered crop with four digits readable in Messages.
  const pastMeetings = (games: SeriesCard['last']) =>
    `<div style="display:flex; flex-direction:row; justify-content:center; gap:22px;">${games.map(game).join('')}</div>`;
  const html = `
  <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; background-color:${BG}; padding:26px 0 20px;
              background-image: radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
    ${wordmark()}
    <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:125px; margin-top:10px; gap:4px;">
      <div style="display:flex; justify-content:space-between; width:${barWidth}px;">
        ${side(c.logo, c.name, wins, false)}
        ${side(c.oppLogo, c.opp, oppWins, true)}
      </div>
      ${totalWins ? `<div style="display:flex; width:${barWidth}px; height:12px; flex-shrink:0; border-radius:4px; overflow:hidden;">
        <div style="display:flex; background-color:${CREAM}; width:${(wins / totalWins) * 100}%; ${wins && oppWins ? `border-right:2px solid ${LINE};` : ''}"></div>
        <div style="display:flex; background-color:#968986; flex-grow:1;"></div>
      </div>` : ''}
      ${ties ? `<div style="display:flex; justify-content:center; font-family:'IBM Plex Mono'; font-size:23px; line-height:1; color:${MUTED};">${ties} ${ties === 1 ? 'tie' : 'ties'}</div>` : ''}
    </div>
    <div style="display:flex; font-family:'Source Serif 4'; font-size:23px; line-height:1.15; color:${MUTED}; margin-top:12px; max-width:720px; text-align:center;">${esc(c.summary)}</div>
    <div style="display:flex; flex-direction:column; align-items:center; flex-grow:1; justify-content:center; gap:10px; margin-top:12px;">
      <div style="display:flex; font-family:'IBM Plex Mono'; font-size:24px; line-height:1.1; font-weight:600; color:${MUTED};">WINNERS · LAST ${c.last.length} MEETINGS</div>
      ${pastMeetings(c.last.slice(0, 5))}
      ${c.last.length > 5 ? pastMeetings(c.last.slice(5)) : ''}
    </div>
    ${cardFooter()}
  </div>`;
  return png(html);
}
