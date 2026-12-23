// Decode a payload into per-team game lists and evaluate definitions on them.
// Pure: everything hangs off the payload passed in, so tests can build a
// model from a fixture. model.ts builds the one the app uses. Streak
// semantics live in streaks.ts.

import type { BoardRow, ChipRef, Dir, GameContext, GameRow, NextGame, NextHow, Payload, Stint, UpcomingRow } from './types.ts';
import { FLAG, NO_LINE, RANK_UNKNOWN, UNKNOWN } from './schema.ts';
import { weekIdx, weekOffset } from './weekNumber.ts';
import { chipByKey, qualifies, qualifiesPregame } from './chips.ts';
import { activeRun, runsOf, decided, matches, againstSpread } from './streaks.ts';
import { underFullMoon } from './moon.ts';
import { inGtaWeek } from './gta.ts';
import { daggerFor } from './dagger.ts';
import { isPowerConf, isPowerOpp } from './power.ts';

const DAY_MS = 86400000;
const monthOf = (ep: number) => {
  const m = new Date(ep * DAY_MS).getUTCMonth() + 1;
  return m === 8 ? 9 : m; // week 0 folds into September
};
const sameState = (a: string | undefined, b: string | undefined) => a != null && a === b;
// a mid-season taker's "first season" is his first season opener
const firstSeasonOf = (s: Stint) => (s[2] === 0 ? s[1] : s[1] + 1);
// sorts before any real game day, including negative (pre-1970) ones
const EDGE = -Infinity;
const rank = (r: number) => (r === RANK_UNKNOWN ? null : r);
// margin plus our spread (+ = we were underdogs): above zero covered, zero a push
// the first season with closing lines (Repole's files)
const LINES_FROM = 1978;
const coverOf = (m: number) => (m > 0 ? 'W' : m < 0 ? 'L' : 'P');
// stored in half-points from the home side; ours is + when we're the underdogs
const lineOf = (raw: number | undefined, home: boolean) => (raw == null || raw === NO_LINE ? null : (home ? raw : -raw) / 2);

export type Model = ReturnType<typeof createModel>;

export function createModel(P: Payload) {
  const { teams, confs } = P;
  const g = P.games;
  const N = g.se.length;
  /** The first season in the data; a team's window starts here at the earliest. */
  const firstSeason = N ? g.se[0] : P.currentSeason;

  // streak holders: this season's FBS teams
  const fbsNow = new Set<number>();
  teams.forEach((t, i) => {
    if (t.major?.some(([a, b]) => a <= P.currentSeason && b >= P.currentSeason)) fbsNow.add(i);
  });

  const confOf = (ti: number, season: number): string | null => {
    const runs = teams[ti]?.conf;
    if (!runs) return null;
    for (const [a, b, ci] of runs) if (season >= a && season <= b) return confs[ci];
    return null;
  };

  /**
   * The first season of a team's own list: its latest major (FBS) stint.
   * Games it played before, as an FCS team, stay in the payload for the FBS
   * opponent but never count toward its own streaks.
   */
  const windowStartOf = (ti: number) => Math.max(firstSeason, teams[ti]?.major?.at(-1)?.[0] ?? firstSeason);

  // --- coach stints ---
  // t.hc = [[ci, startSe, startOrd, interim]] sorted; a stint runs until the
  // next one starts. Ordinals are a team's game count within a season (the
  // arrays are in ep order), tracked for every team so opponents resolve too.
  const hOrd = new Int32Array(N);
  const aOrd = new Int32Array(N);
  {
    const cnt = new Map<string, number>();
    const next = (ti: number, se: number) => {
      const k = `${ti}|${se}`;
      const n = cnt.get(k) ?? 0;
      cnt.set(k, n + 1);
      return n;
    };
    for (let i = 0; i < N; i++) {
      hOrd[i] = next(g.hi[i], g.se[i]);
      aOrd[i] = next(g.ai[i], g.se[i]);
    }
  }
  function stintAt(ti: number, se: number, ord: number): Stint | null {
    const hc = teams[ti]?.hc;
    if (!hc) return null;
    let cur: Stint | null = null;
    for (const s of hc) {
      if (s[1] < se || (s[1] === se && s[2] <= ord)) cur = s;
      else break;
    }
    return cur;
  }
  const lastStint = (ti: number) => teams[ti]?.hc?.at(-1) ?? null;
  const known = (s: Stint | null): s is Stint => !!s && s[0] >= 0;

  // shared empty list: rows without traits all point at the same array
  const NO_MASCOTS: readonly number[] = [];

  /** The fields of a game knowable before kickoff, from team ti's side. */
  function base(
    cols: { ep: number[]; fl: number[]; hr: number[]; ar: number[]; hh: number[]; rv: number[]; hi: number[]; ai: number[]; vs?: number[] },
    i: number, ti: number, home: boolean, se: number,
  ): Omit<GameContext, 'sp' | 'hcCur' | 'hcNew' | 'vsNew'> {
    const oppIdx = home ? cols.ai[i] : cols.hi[i];
    const oppConf = confOf(oppIdx, se);
    return {
      i,
      ep: cols.ep[i],
      se,
      home,
      neutral: !!(cols.fl[i] & FLAG.neutral),
      conf: !!(cols.fl[i] & FLAG.conf),
      regularSeason: !(cols.fl[i] & (FLAG.post | FLAG.conferenceTitle)),
      post: !!(cols.fl[i] & FLAG.post),
      oppIdx,
      oppRank: rank(home ? cols.ar[i] : cols.hr[i]),
      ownRank: rank(home ? cols.hr[i] : cols.ar[i]),
      hh: cols.hh[i],
      rv: cols.rv[i],
      vst: P.states[cols.vs?.[i] ?? 0] || null,
      month: monthOf(cols.ep[i]),
      wday: ((cols.ep[i] % 7) + 11) % 7, // 1970-01-01 was a Thursday
      moon: underFullMoon(cols.ep[i]),
      gta: inGtaWeek(cols.ep[i]),
      oppConf,
      ownConf: confOf(ti, se),
      oppPower: isPowerOpp(teams[oppIdx]?.id, oppConf, se),
      ownPower: isPowerConf(confOf(ti, se), se),
      oppMascots: teams[oppIdx]?.mg ?? NO_MASCOTS,
      oppColor: teams[oppIdx]?.kc ?? -1,
      inState: sameState(teams[oppIdx]?.st, teams[ti]?.st),
      ownSt: teams[ti]?.st ?? null,
    };
  }

  // --- per-team game lists (current-FBS teams only; ascending) ---
  const byTeam = new Map<number, GameRow[]>();
  for (const ti of fbsNow) byTeam.set(ti, []);
  for (let i = 0; i < N; i++) {
    for (const home of [true, false]) {
      const ti = home ? g.hi[i] : g.ai[i];
      const list = byTeam.get(ti);
      if (!list) continue;
      const se = g.se[i];
      if (se < windowStartOf(ti)) continue;
      const us = home ? g.hs[i] : g.as[i];
      const them = home ? g.as[i] : g.hs[i];
      const spRaw = g.sp[i];
      const ctx = base(g, i, ti, home, se);
      const st = stintAt(ti, se, home ? hOrd[i] : aOrd[i]);
      const ost = stintAt(ctx.oppIdx, se, home ? aOrd[i] : hOrd[i]);
      const cc = lastStint(ti);
      list.push({
        ...ctx,
        hcCur: known(st) && known(cc) && st[0] === cc[0],
        hcNew: known(st) && !st[3] && firstSeasonOf(st) === se,
        vsNew: known(ost) && !ost[3] && firstSeasonOf(ost) === se,
        hcKnown: known(st),
        vsHcKnown: known(ost),
        us,
        them,
        r: us > them ? 'W' : us < them ? 'L' : 'T',
        margin: Math.abs(us - them),
        total: us + them,
        sp: lineOf(spRaw, home),
        cover: spRaw === NO_LINE ? null : coverOf(us - them + (home ? spRaw : -spRaw) / 2),
        ot: g.ot?.[i] ?? UNKNOWN,
        h1: g.hf[i] >= 0 ? (home ? g.hf[i] - g.af[i] : g.af[i] - g.hf[i]) : null,
        pos: g.hp[i] >= 0 && g.hp[i] + g.ap[i] > 0 ? (home ? g.hp[i] : g.ap[i]) / (g.hp[i] + g.ap[i]) : null,
        prevR: null,
        rest: null,
      });
    }
  }
  for (const [, list] of byTeam) {
    list.sort((a, b) => a.ep - b.ep);
    // context fields need the team's own timeline
    let prev: GameRow | null = null;
    for (const game of list) {
      game.prevR = prev && prev.se >= game.se - 1 ? prev.r : null;
      game.rest = prev ? game.ep - prev.ep : null;
      prev = game;
    }
  }
  const gamesOf = (ti: number): GameRow[] => byTeam.get(ti) ?? [];

  // --- scheduled games of the running season ---
  const upc = P.upcoming;
  const offset = weekOffset(P);
  const upcomingByTeam = new Map<number, UpcomingRow[]>();
  for (let i = 0; i < (upc?.ep.length ?? 0); i++) {
    for (const home of [true, false]) {
      const ti = home ? upc.hi[i] : upc.ai[i];
      if (!fbsNow.has(ti)) continue;
      const ctx = base(upc, i, ti, home, P.currentSeason);
      // scheduled games are by definition under both teams' current coaches
      const own = lastStint(ti);
      const opp = lastStint(ctx.oppIdx);
      const arr = upcomingByTeam.get(ti) ?? [];
      arr.push({
        ...ctx,
        // The feed numbers the postseason separately. A bowl keeps the same
        // week on the schedule when its result replaces the scheduled game.
        wk: ctx.post ? weekIdx(ctx.ep) + offset : upc.wk[i],
        sp: lineOf(upc.sp?.[i], home),
        hcCur: known(own),
        hcNew: known(own) && !own[3] && firstSeasonOf(own) === P.currentSeason,
        vsNew: known(opp) && !opp[3] && firstSeasonOf(opp) === P.currentSeason,
      });
      upcomingByTeam.set(ti, arr);
    }
  }
  for (const arr of upcomingByTeam.values()) arr.sort((a, b) => a.ep - b.ep);
  const upcomingOf = (ti: number): UpcomingRow[] => upcomingByTeam.get(ti) ?? [];
  // A team's last regular-season game can already be final with its title game still ahead.
  for (const [ti, played] of byTeam) {
    const bySeason = new Map<number, { first: GameContext; last: GameContext }>();
    for (const g of [...played, ...upcomingOf(ti)]) {
      if (!g.regularSeason) continue;
      const ends = bySeason.get(g.se);
      if (!ends) bySeason.set(g.se, { first: g, last: g });
      else {
        if (g.ep < ends.first.ep) ends.first = g;
        if (g.ep > ends.last.ep) ends.last = g;
      }
    }
    for (const { first, last } of bySeason.values()) { first.opener = true; last.finale = true; }
  }

  // --- evaluating a definition ---
  function makeFilter(active: ChipRef[]) {
    const fns = active.map(({ key, param }) => {
      const c = chipByKey.get(key)!;
      return (x: GameRow) => qualifies(c, x, param);
    });
    return (x: GameRow) => fns.every((f) => f(x));
  }
  /**
   * A team's next scheduled game that a definition admits, and how sure that
   * is (`NextHow`). A pregame chip reads the game itself. A chip that reads
   * the game before it (after a loss, a win, a bye) can be read for the
   * team's next game, from its last result. A betting chip reads the line as
   * of the build, which moves until kickoff, so the game is `likely`. A chip
   * settled during the game (the score, the half, the clock) leaves it
   * `open`. Null when no scheduled game qualifies, or when one can't be told
   * (a later game after a loss, a game without a line). A scheduled game
   * stays the next one until a build records its result, even past its
   * date: the payload is rebuilt weekly, and a game played Saturday is
   * unknown until then, not gone.
   */
  function nextGame(ti: number, active: readonly ChipRef[]): NextGame | null {
    const cs = active.map(({ key, param }) => ({ c: chipByKey.get(key)!, p: param }));
    const ups = upcomingOf(ti);
    const last = gamesOf(ti).at(-1) ?? null;
    for (let k = 0; k < ups.length; k++) {
      const u = ups[k];
      let how: NextHow = 'sure';
      let ok = true;
      for (const { c, p } of cs) {
        if (c.pregame) { if (!qualifiesPregame(c, u, p)) { ok = false; break; } continue; }
        if (c.group === 'context') {
          // the game before a later one is unplayed
          if (k > 0) return null;
          const x = { ...u, prevR: last && last.se >= u.se - 1 ? last.r : null, rest: last ? u.ep - last.ep : null } as unknown as GameRow;
          if (!c.test(x, p)) { ok = false; break; }
        } else if (c.group === 'betting') {
          if (u.sp == null) return null;
          if (!c.test(u as unknown as GameRow, p)) { ok = false; break; }
          if (how === 'sure') how = 'likely';
        } else {
          how = 'open';
        }
      }
      if (ok) return { next: u, how };
    }
    return null;
  }
  // the board's next game: one a definition admits before kickoff, sure or likely, and whether it's within 8 days
  function nextQualifying(ti: number, active: readonly ChipRef[], todayEp: number) {
    const n = nextGame(ti, active);
    const next = n && n.how !== 'open' ? n.next : null;
    return { next, onTheLine: !!next && next.ep - todayEp <= 8 };
  }

  /**
   * The active board: each team's current streak, if it runs in `dir`,
   * longest first, then the one whose previous run ended earliest.
   */
  function activeBoard(active: ChipRef[], dir: Dir, todayEp: number): BoardRow[] {
    const rows: BoardRow[] = [];
    const filter = makeFilter(active);
    for (const ti of fbsNow) {
      const qual = gamesOf(ti).filter((g) => filter(g) && decided(dir, g));
      if (!qual.length) continue;
      const run = activeRun(qual, dir);
      if (!run) continue;
      const s = { ...run, unsure: daggerOf(ti, qual, active, dir).unsure(qual.length - run.len, qual.length - 1) };
      rows.push({ ti, s, qual, ...nextQualifying(ti, active, todayEp) });
    }
    const enderEp = (r: BoardRow) => (r.s.ender ? r.s.ender.ep : EDGE);
    rows.sort((a, b) => b.s.len - a.s.len || enderEp(a) - enderEp(b));
    return rows;
  }

  /**
   * The all-time board: every run of `dir` in every team's qualifying list,
   * ended or not, so a team can appear more than once. Rows carry the same
   * shape as activeBoard() plus `ended` (the game that broke the run, null
   * when it's live), `live`, and `key` (team + start, unique per run).
   */
  function allTimeBoard(active: ChipRef[], dir: Dir, todayEp: number): BoardRow[] {
    const rows: BoardRow[] = [];
    const filter = makeFilter(active);
    for (const ti of fbsNow) {
      const qual = gamesOf(ti).filter((g) => filter(g) && decided(dir, g));
      const dagger = daggerOf(ti, qual, active, dir);
      for (const [startIdx, endIdx] of runsOf(qual, dir)) {
        const live = endIdx === qual.length - 1;
        const s = {
          dir, len: endIdx - startIdx + 1, unsure: dagger.unsure(startIdx, endIdx), last: qual[endIdx],
          ender: startIdx > 0 ? qual[startIdx - 1] : null,
          start: qual[startIdx], end: qual[endIdx], startIdx, endIdx,
        };
        const nx = live ? nextQualifying(ti, active, todayEp) : { next: null, onTheLine: false };
        rows.push({ ti, s, qual, ...nx, ended: live ? null : qual[endIdx + 1], live, key: `${teams[ti].id}:${s.start.ep}` });
      }
    }
    rows.sort((a, b) => b.s.len - a.s.len || b.s.end!.ep - a.s.end!.ep);
    return rows;
  }

  /**
   * The by-opponent board ("as [team]"): one column per opponent `ti` has
   * played, holding ti's run under the definition against that opponent, so
   * a column is ti's row on the board for the definition plus "vs [that
   * opponent]" (the same run, the same words). Rows carry `vs`, the
   * opponent, and `ti` stays the run's owner; the active board has one row
   * per opponent, the all-time board one per run, longest first.
   */
  function asBoard(ti: number, active: ChipRef[], dir: Dir, scope: 'active' | 'all', todayEp: number): BoardRow[] {
    const rows: BoardRow[] = [];
    const filter = makeFilter(active);
    const opps = [...new Set(gamesOf(ti).map((g) => g.oppIdx))];
    for (const vs of opps) {
      const def = [...active.filter((a) => a.key !== 'vsteam'), { key: 'vsteam', param: vs }];
      const qual = gamesOf(ti).filter((g) => g.oppIdx === vs && filter(g) && decided(dir, g));
      if (!qual.length) continue;
      const oppId = teams[vs].id;
      const dagger = daggerOf(ti, qual, def, dir);
      if (scope === 'active') {
        const run = activeRun(qual, dir);
        if (!run) continue;
        const s = { ...run, unsure: dagger.unsure(qual.length - run.len, qual.length - 1) };
        rows.push({ ti, vs, s, qual, ...nextQualifying(ti, def, todayEp), key: `as:${oppId}` });
        continue;
      }
      for (const [startIdx, endIdx] of runsOf(qual, dir)) {
        const live = endIdx === qual.length - 1;
        const s = {
          dir, len: endIdx - startIdx + 1, unsure: dagger.unsure(startIdx, endIdx), last: qual[endIdx],
          ender: startIdx > 0 ? qual[startIdx - 1] : null,
          start: qual[startIdx], end: qual[endIdx], startIdx, endIdx,
        };
        const nx = live ? nextQualifying(ti, def, todayEp) : { next: null, onTheLine: false };
        rows.push({ ti, vs, s, qual, ...nx, ended: live ? null : qual[endIdx + 1], live, key: `as:${oppId}:${s.start.ep}` });
      }
    }
    if (scope === 'active') {
      const enderEp = (r: BoardRow) => (r.s.ender ? r.s.ender.ep : EDGE);
      rows.sort((a, b) => b.s.len - a.s.len || enderEp(a) - enderEp(b));
    } else {
      rows.sort((a, b) => b.s.len - a.s.len || b.s.end!.ep - a.s.end!.ep);
    }
    return rows;
  }

  /**
   * How often the outcome happens under a definition: every current FBS
   * team's qualifying games, pooled. `n` counts the games that can decide it
   * (lined ones for a spread outcome), `from` is the first season among them.
   * Null when no game qualifies.
   */
  function baseRate(active: ChipRef[], dir: Dir) {
    const filter = makeFilter(active);
    let n = 0, hit = 0, from = Infinity;
    for (const ti of fbsNow) {
      for (const g of gamesOf(ti)) {
        if (!filter(g) || !decided(dir, g)) continue;
        n++;
        if (matches(dir, g)) hit++;
        if (g.se < from) from = g.se;
      }
    }
    return n ? { hit, n, from } : null;
  }

  /** A team's runs under a definition, as the dagger reads them (dagger.ts). */
  function daggerOf(ti: number, qual: GameRow[], active: ChipRef[], dir: Dir) {
    const vs = active.find((a) => a.key === 'vsteam')?.param;
    const all = vs == null ? gamesOf(ti) : gamesOf(ti).filter((g) => g.oppIdx === vs);
    return daggerFor(all, qual, active, dir, windowStartOf(ti) === firstSeason, firstSeason);
  }
  /** What makes a board row's length unsure: the dagger's note reads it. `active` is the row's own definition (an "as" column's includes its opponent). */
  function unsureWhy(row: BoardRow, active: ChipRef[], dir: Dir) {
    const end = row.s.endIdx ?? row.qual.length - 1;
    const start = row.s.startIdx ?? end - row.s.len + 1;
    return daggerOf(row.ti, row.qual, active, dir).why(start, end);
  }

  /**
   * Where a streak that reaches the start of a team's list actually stops:
   * the latest data floor among the definition's chips (kickoff times from
   * 2002, say) or the outcome's (a spread streak needs lines, from 1978),
   * or the first season a chip's condition can hold at all (the first GTA,
   * 1997), else the team's first FBS season, else the first season in the
   * data. `what` names the missing data; `joined` says it's the team's FBS
   * entry; `begins` says nothing earlier could qualify.
   */
  function edgeFor(active: ChipRef[], dir: Dir = 'W') {
    let floor = firstSeason;
    let what: string | null = null;
    let begins = false;
    if (againstSpread(dir) && LINES_FROM > floor) { floor = LINES_FROM; what = 'closing-line'; }
    for (const a of active) {
      const c = chipByKey.get(a.key);
      if (c?.floor && c.floor.season > floor) { floor = c.floor.season; what = c.floor.what; begins = false; }
      if (c?.begins != null && c.begins > floor) { floor = c.begins; what = null; begins = true; }
    }
    return (ti: number) => {
      const joined = windowStartOf(ti);
      return joined > floor ? { year: joined, word: null, joined: true, begins: false } : { year: floor, word: what, joined: false, begins };
    };
  }

  return { P, teams, confs, firstSeason, fbsNow, confOf, windowStartOf, gamesOf, upcomingOf, nextGame, activeBoard, allTimeBoard, asBoard, baseRate, edgeFor, unsureWhy };
}
