// The share card: a definition's board drawn as a 1200x630 PNG through
// workers-og (satori + resvg wired for workerd, wasm included). The design
// follows gen-og.mjs: the dark room, Graduate counts, serif names, mono
// small print. Fonts ride in the bundle (OFL; the same four the site uses).

import { ImageResponse } from 'workers-og';
// wrangler's Data rule hands these over as ArrayBuffers
import graduate from './fonts/Graduate-Regular.ttf';
import mono from './fonts/IBMPlexMono-Regular.ttf';
import monoBold from './fonts/IBMPlexMono-SemiBold.ttf';
import serif from './fonts/SourceSerif4-Regular.ttf';

const BG = '#282127';
const INK = '#efe6d9';
const MUTED = '#bfb2a6';
const FAINT = '#857a75';
const LINE = '#453a42';
const CREAM = '#f3e2bc';
const RUST = '#c36c36';

/** The site's address as a card's footer prints it, so an image saved off the page still says where it came from. */
export const ADDRESS = 'drewhoover.com/cfb-streak-king';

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
  /** "1936–2026 · 63,855 games · drewhoover.com/cfb-streak-king" */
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
    <div style="display:flex; flex-direction:row; align-items:center; gap:14px; padding:6px 0; border-bottom:1px dashed ${LINE};">
      <div style="display:flex; justify-content:flex-end; width:64px; font-family:'Graduate'; font-size:24px; color:${r.bad ? RUST : CREAM};">${esc(r.count)}</div>
      ${r.logo
        ? `<img src="${r.logo}" width="32" height="32" />`
        : `<div style="display:flex; justify-content:center; width:32px; font-family:'Graduate'; font-size:18px; color:${MUTED};">${esc(r.initial)}</div>`}
      <div style="display:flex; flex-direction:column; flex-grow:1; width:${r.chips?.length ? 300 : 590}px;">
        <div style="display:flex; font-family:'Source Serif 4'; font-size:18px; color:${INK}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(r.name)}</div>
        <div style="display:flex; font-family:'IBM Plex Mono'; font-size:11px; letter-spacing:1px; color:${FAINT}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px;">${esc((r.sub ?? '').toUpperCase())}</div>
      </div>
      ${r.chips?.length ? `<div style="display:flex; flex-direction:row; justify-content:flex-end; gap:6px; width:276px;">${r.chips.map((c) => `
        <div style="display:flex; flex-direction:row; align-items:center; gap:4px; padding:2px 8px 2px 4px; border:1px solid ${LINE}; border-radius:999px; font-family:'IBM Plex Mono'; font-weight:600; font-size:13px; color:${MUTED};">
          ${c.logo ? `<img src="${c.logo}" width="20" height="20" />` : `<span style="font-family:'Graduate'; font-size:12px;">${esc(c.initial)}</span>`}<span>${c.n}</span>
        </div>`).join('')}</div>` : ''}
    </div>`).join('')
    : card.rows.map((r) => `
    <div style="display:flex; flex-direction:row; align-items:center; gap:16px; border-bottom:1px dashed ${LINE}; ${r.open ? LIT : 'padding:7px 0;'}">
      <div style="display:flex; justify-content:flex-end; width:80px; font-family:'Graduate'; font-size:28px; color:${CREAM};">${esc(r.count)}</div>
      ${r.logo
        ? `<img src="${r.logo}" width="38" height="38" />`
        : `<div style="display:flex; justify-content:center; width:38px; font-family:'Graduate'; font-size:20px; color:${MUTED};">${esc(r.initial)}</div>`}
      <div style="display:flex; flex-grow:1; font-family:'Source Serif 4'; font-size:25px; color:${INK};">${esc(r.name)}</div>
      <div style="display:flex; flex-direction:row; align-items:center; gap:6px; font-family:'IBM Plex Mono'; font-size:14px; letter-spacing:1px; color:${r.live ? RUST : FAINT};">
        <span>${esc(r.span.toUpperCase())}</span>
        ${r.next ? `<span>· NEXT ${esc(r.next.word.toUpperCase())}</span>${r.next.logo
          ? `<img src="${r.next.logo}" width="20" height="20" />`
          : `<span style="font-family:'Graduate'; font-size:13px; color:${MUTED};">${esc(r.next.initial)}</span>`}<span>${esc(r.next.date)}</span>` : ''}
      </div>
    </div>`).join('');

  // one small line under the rows: what they leave out, or the day a board is true on
  const underRows = card.more ?? card.updated;

  // every meaningful glyph stays inside the centered 720px column: Reddit's
  // compact feed center-crops the 1.91:1 card to a near-square thumbnail,
  // and a safe-zone layout survives any such crop
  const html = `
  <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; background-color:${BG}; padding:40px 0 32px;
              background-image: radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
    <div style="display:flex; font-family:'IBM Plex Mono'; font-weight:600; font-size:16px; letter-spacing:4px; color:${RUST};">COLLEGE FOOTBALL STREAK KING</div>
    <div style="display:flex; flex-direction:row; align-items:center; gap:14px; margin-top:10px; max-width:720px;">
      ${card.logo ? `<img src="${card.logo}" width="44" height="44" />` : ''}
      <div style="display:flex; font-family:'Graduate'; font-size:34px; color:${CREAM};">${esc(card.heading.toUpperCase())}</div>
    </div>
    <div style="display:flex; font-family:'Source Serif 4'; font-size:22px; color:${MUTED}; margin-top:2px; max-width:720px;">${esc(card.words)}</div>
    <div style="display:flex; flex-direction:column; margin-top:12px; flex-grow:1; width:720px;">${rows}
      ${underRows ? `<div style="display:flex; justify-content:center; font-family:'IBM Plex Mono'; font-size:13px; letter-spacing:2px; color:${MUTED}; margin-top:8px;">${esc(underRows.toUpperCase())}</div>` : ''}
    </div>
    <div style="display:flex; font-family:'IBM Plex Mono'; font-size:14px; letter-spacing:2px; color:${FAINT}; margin-top:10px;">${esc(card.footer.toUpperCase())}</div>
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
    <div style="display:flex; justify-content:center; font-family:'Source Serif 4'; font-size:${name.length > 18 ? 24 : 30}px; color:${INK}; text-align:center;">${esc(name)}</div>
  </div>`;
  const vs = c.neutral ? 'VS' : 'AT';
  const dateline = [c.rivalry, c.when, c.neutral ? 'Neutral site' : null].filter(Boolean).join(' · ');
  return png(`
    <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; padding:38px 0 28px; background-color:${BG}; background-image:radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
      <div style="display:flex; font-family:'IBM Plex Mono'; font-weight:600; font-size:16px; letter-spacing:4px; color:${RUST};">COLLEGE FOOTBALL STREAK KING</div>
      <div style="display:flex; max-width:720px; text-align:center; font-family:'IBM Plex Mono'; font-size:18px; color:${MUTED}; margin-top:12px;">${esc(dateline.toUpperCase())}</div>
      <div style="display:flex; align-items:center; justify-content:center; width:720px; margin-top:24px;">
        ${side(c.away.name, awayLogo)}
        <div style="display:flex; flex-direction:column; align-items:center; width:218px; font-family:'IBM Plex Mono'; font-size:18px; letter-spacing:3px; color:${MUTED};">
          ${c.score ? `<span>FINAL</span><span style="font-family:'Graduate'; font-size:48px; color:${CREAM}; letter-spacing:0;">${c.score[1]}–${c.score[0]}</span>` : vs}
        </div>
        ${side(c.home.name, homeLogo)}
      </div>
      ${c.line ? `<div style="display:flex; margin-top:10px; font-family:'IBM Plex Mono'; font-size:15px; color:${MUTED};">${esc(c.line.toUpperCase())}</div>` : ''}
      <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; width:700px; flex-grow:1; border-top:1px solid ${LINE}; margin-top:22px; text-align:center;">
        <div style="display:flex; font-family:'IBM Plex Mono'; font-size:17px; font-weight:600; letter-spacing:2px; color:${MUTED};">${esc(c.label.toUpperCase())}</div>
        ${c.claim ? `<div style="display:flex; justify-content:center; font-family:'Source Serif 4'; font-size:${c.claim.length > 95 ? 30 : 36}px; line-height:1.16; color:${CREAM}; margin-top:12px;">${esc(c.claim)}</div>` : ''}
        ${c.detail ? `<div style="display:flex; font-family:'IBM Plex Mono'; font-size:15px; color:${MUTED}; margin-top:12px;">${esc(c.detail.toUpperCase())}</div>` : ''}
      </div>
      <div style="display:flex; font-family:'IBM Plex Mono'; font-size:14px; letter-spacing:2px; color:${FAINT};">${ADDRESS.toUpperCase()}</div>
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
  /** "ALL-TIME SERIES SINCE 1903 · 108 GAMES" */
  sub: string;
  /** the lead's second sentence: who won the last one */
  words: string;
  /** the last ten meetings, oldest first: whose win it was (0 name, 1 opp, null a tie) and the season */
  last: { winner: 0 | 1 | null; year: number }[];
  footer: string;
}

/** A series card, read as the series': each team's win count beside its mark, and the last ten meetings as the winner's mark over the year. */
export function renderSeriesCard(c: SeriesCard): Response {
  const [w, l, t] = c.rec;
  const count = (n: number, lead: boolean) => `<div style="display:flex; font-family:'Graduate'; font-size:110px; line-height:1; color:${lead ? CREAM : MUTED};">${n}</div>`;
  const side = (src: string | null, name: string) => `<div style="display:flex; flex-direction:column; align-items:center; gap:8px; width:200px;">
      ${mark(src, name, 92)}
      <div style="display:flex; font-family:'Source Serif 4'; font-size:24px; color:${INK};">${esc(name)}</div>
    </div>`;
  const game = (g: SeriesCard['last'][number]) => `<div style="display:flex; flex-direction:column; align-items:center; gap:6px; width:62px;">
      ${g.winner == null
        ? `<div style="display:flex; width:48px; height:48px; margin:4px; border:2px dashed ${FAINT}; border-radius:5px;"></div>`
        : mark(g.winner === 0 ? c.logo : c.oppLogo, g.winner === 0 ? c.name : c.opp, 56)}
      <div style="display:flex; font-family:'IBM Plex Mono'; font-size:12px; color:${FAINT};">${g.year}</div>
    </div>`;
  const html = `
  <div style="display:flex; flex-direction:column; align-items:center; width:1200px; height:630px; background-color:${BG}; padding:40px 0 32px;
              background-image: radial-gradient(circle at 600px -126px, rgba(243,226,188,0.13) 0%, rgba(243,226,188,0) 65%);">
    <div style="display:flex; font-family:'IBM Plex Mono'; font-weight:600; font-size:16px; letter-spacing:4px; color:${RUST};">COLLEGE FOOTBALL STREAK KING · ALL-TIME SERIES</div>
    <div style="display:flex; flex-direction:row; align-items:center; justify-content:center; gap:30px; margin-top:24px;">
      ${side(c.logo, c.name)}
      ${count(w, w >= l)}
      <div style="display:flex; font-family:'IBM Plex Mono'; font-size:15px; letter-spacing:3px; color:${FAINT}; width:90px; justify-content:center;">${t ? `${t} ${t === 1 ? 'TIE' : 'TIES'}` : 'WINS'}</div>
      ${count(l, l >= w)}
      ${side(c.oppLogo, c.opp)}
    </div>
    <div style="display:flex; font-family:'IBM Plex Mono'; font-size:14px; letter-spacing:2px; color:${MUTED}; margin-top:14px;">${esc(c.sub.toUpperCase())}</div>
    <div style="display:flex; font-family:'Source Serif 4'; font-size:24px; color:${INK}; margin-top:10px; max-width:820px; text-align:center;">${esc(c.words)}</div>
    <div style="display:flex; flex-direction:column; align-items:center; flex-grow:1; justify-content:center;">
      <div style="display:flex; font-family:'IBM Plex Mono'; font-size:12px; letter-spacing:3px; color:${FAINT}; margin-bottom:10px;">THE LAST ${c.last.length} · EACH THE WINNER</div>
      <div style="display:flex; flex-direction:row; gap:10px;">${c.last.map(game).join('')}</div>
    </div>
    <div style="display:flex; font-family:'IBM Plex Mono'; font-size:14px; letter-spacing:2px; color:${FAINT};">${esc(c.footer.toUpperCase())}</div>
  </div>`;
  return png(html);
}
