// A definition is up to four chips plus a direction. This module owns how it
// round-trips through the URL, the defaults a new chip takes, what a chip can
// be changed to, and how a chip reads as a word in the definition sentence.

import type { ChipRef, Dir } from './types.ts';
import { P, teams, confs } from './model.ts';
import { CHIPS, chipByKey, conflicts, fitsDir } from './chips.ts';
import type { Chip, ParamKind } from './chips.ts';
import { stateName } from './format.ts';

// the definition a bare URL opens on: all-time winning streaks vs unranked
// opponents, the board Alabama's 100 tops
export const DEFAULT_CHIPS: ChipRef[] = [{ key: 'unranked' }];
export const DEFAULT_SCOPE = 'all';
export const MAX_CHIPS = 4;

export const GROUPS = ['site', 'opp rank', 'own rank', 'betting', 'conference', 'opponent', 'coach', 'calendar', 'context', 'shape', 'half', 'possession', 'kickoff', 'almanac'];

// data-coverage notes for the group headings in the + menu
const RANK_NOTE = 'AP rank at kickoff. The AP ranked 20 teams through 1960, 10 in 1961–67, 20 through 1988 and 25 since. There was no preseason poll before 1950; games before a season’s first poll can’t qualify.';
export const GROUP_NOTES: Record<string, string> = {
  calendar: 'Regular-season streaks exclude conference championship games, bowls and playoff games. A conference championship still counts in an all-games streak.',
  conference: 'Power conferences go by the sport’s own lines: the six BCS automatic-qualifying conferences from 1998 (the American inheriting the Big East’s place for 2013), the Power 5 from 2014 and the Power 4 from 2024. Notre Dame counts throughout, as the power conferences themselves count it. The term has no formal meaning earlier, so older games can’t qualify.',
  'opp rank': RANK_NOTE,
  'own rank': RANK_NOTE,
  betting: 'Closing lines cover 1978–2025 plus this season. Earlier games and games without a line can’t qualify.',
  coach: 'Head-coach tenures from CollegeFootballData, with mid-season changes resolved to the exact game. Some opposing coaches before 1978 are unknown; those games can’t qualify as vs a first-year head coach.',
  half: 'Halftime scores are known from 2001 and solid from 2003. Earlier games can’t qualify.',
  possession: 'Time of possession is known from 2004. Earlier games can’t qualify.',
  kickoff: 'Kickoff times are known from 2002 and solid from 2014. Earlier games can’t qualify as night games.',
  almanac: 'Weekend and weekday go by the game’s date. A full-moon game is played within a day of the moment the moon is full, counted from 8pm Eastern on game day, with full moons worked out to the minute by Meeus’s lunar-phase method. A GTA release week is the seven days starting on the day a mainline Grand Theft Auto first came out, from November 1997 to GTA VI on November 19, 2026.',
  shape: 'Overtime comes from quarter-by-quarter line scores, known from 2001 and solid from 2002. FBS overtime began in 1996, but no source here marks 1996–2000 overtime games, so they can’t qualify.',
};

// parameter choices, by chip param kind
export const MONTHS: [number, string][] = [[9, 'September'], [10, 'October'], [11, 'November'], [12, 'December'], [1, 'January']];
export const HMARGINS: [number, string][] = [[1, 'by any'], [3, 'by 3+'], [7, 'by 7+'], [10, 'by 10+'], [14, 'by 14+']];
export const STATE_OPTIONS = [...P.states].filter(Boolean).sort();
export const CONF_OPTIONS = ['SEC', 'Big Ten', 'Big 12', 'ACC', 'Pac-12', 'Big East', 'American', 'Mountain West', 'C-USA', 'MAC', 'Sun Belt', 'WAC', 'Big 8', 'SWC', 'Big West', 'Southern', 'Border', 'Skyline', 'MVC', 'Independent'].filter((o) => confs.includes(o));

// the "vs [team]" choices: every team that was ever major
export const teamOptions = teams
  .map((t, i) => ({ t, i }))
  .filter(({ t }) => t.major)
  .sort((a, b) => a.t.name.localeCompare(b.t.name));

// mascot kinds: name-group labels as the payload ships them ("Bulldogs",
// "Yellow Jackets"), classes said as a kind of mascot
const MASCOT_CLASS_WORDS: Record<string, string> = {
  animal: 'animal mascots', people: 'human mascots', bird: 'bird mascots', cat: 'cat mascots',
  canine: 'dog & wolf mascots', myth: 'mythical mascots', force: 'forces of nature',
};
const mascotWord = (entry: string) => MASCOT_CLASS_WORDS[entry] ?? entry;
const mascotKey = (entry: string) => entry.toLowerCase().replace(/[^a-z0-9]+/g, '-');

type Value = string | number;
interface ParamSpec {
  /** [value, menu label] for the chip's own menu. */
  options: (c: Chip) => [Value, string][];
  default: () => Value;
  /** The value as it appears in the URL. */
  encode: (v: Value) => string;
  /** undefined when the URL value is no good. */
  decode: (s: string) => Value | undefined;
  /** The chip as a word in the definition line. */
  word: (c: Chip, v: Value) => string;
}
const asNumber = (s: string) => (s === '' || Number.isNaN(Number(s)) ? undefined : Number(s));
const halfWord = (c: Chip, v: Value) => ((v as number) > 1 ? `${c.label} by ${v}+` : c.label);

/** Everything about a chip's choice, by kind: menus, default, URL form, word. */
export const PARAMS: Record<ParamKind, ParamSpec> = {
  month: {
    options: () => MONTHS.map(([n, name]) => [n, `in ${name}`]),
    default: () => 11,
    encode: String,
    decode: asNumber,
    word: (_c, v) => `in ${MONTHS.find(([n]) => n === v)?.[1] ?? v}`,
  },
  hmargin: {
    options: (c) => HMARGINS.map(([n, name]) => [n, `${c.label} ${name}`]),
    default: () => 1,
    encode: String,
    decode: asNumber,
    word: halfWord,
  },
  state: {
    options: () => STATE_OPTIONS.map((o) => [o, `in ${o}`]),
    default: () => 'TX',
    encode: String,
    decode: (s) => s || undefined,
    word: (_c, v) => `in ${stateName(v as string)}`,
  },
  conf: {
    options: () => CONF_OPTIONS.map((o) => [o, `vs the ${o}`]),
    default: () => 'SEC',
    encode: String,
    decode: (s) => s || undefined,
    word: (_c, v) => `vs the ${v}`,
  },
  // an index into the payload's mascot table, its slug in the URL
  mascot: {
    options: () => (P.mascots ?? []).map((m, i) => [i, `vs ${mascotWord(m)}`] as [number, string]),
    default: () => Math.max(0, (P.mascots ?? []).findIndex((m) => m === 'Bulldogs')),
    encode: (v) => mascotKey(P.mascots?.[v as number] ?? ''),
    decode: (s) => { const i = (P.mascots ?? []).findIndex((m) => mascotKey(m) === s); return i < 0 ? undefined : i; },
    word: (_c, v) => `vs ${mascotWord(P.mascots?.[v as number] ?? '?')}`,
  },
  // an index into the payload's color table, the word in the URL
  color: {
    options: () => (P.colors ?? []).map((c, i) => [i, `vs ${c} schools`] as [number, string]),
    default: () => Math.max(0, (P.colors ?? []).indexOf('red')),
    encode: (v) => P.colors?.[v as number] ?? '',
    decode: (s) => { const i = (P.colors ?? []).indexOf(s); return i < 0 ? undefined : i; },
    word: (_c, v) => `vs ${P.colors?.[v as number] ?? '?'} schools`,
  },
  // an index into teams in memory, the team's id in the URL
  team: {
    options: () => teamOptions.map(({ t, i }) => [i, `vs ${t.name}`]),
    default: () => teams.findIndex((t) => t.id === 'alabama'),
    encode: (v) => teams[v as number]?.id ?? '',
    decode: (s) => { const i = teams.findIndex((t) => t.id === s); return i < 0 ? undefined : i; },
    word: (_c, v) => `vs ${teams[v as number]?.name ?? '?'}`,
  },
};

export const defaultParam = (c: Chip) => (c.param ? PARAMS[c.param].default() : undefined);

/**
 * How many definitions of up to 4 chips there are once every chip that takes
 * a choice is counted per choice: PLAIN_DEFINITIONS in chips.ts, with the
 * parameter menus multiplied in. Same walk, same conflict rule.
 */
export const ALL_DEFINITIONS = (() => {
  const choices = CHIPS.map((c) => (c.param ? PARAMS[c.param].options(c).length : 1));
  let defs = 0;
  (function walk(start: number, chosen: number[], mult: number) {
    defs += mult;
    if (chosen.length === MAX_CHIPS) return;
    for (let i = start; i < CHIPS.length; i++) {
      if (chosen.some((j) => conflicts(CHIPS[j], CHIPS[i]))) continue;
      walk(i + 1, [...chosen, i], mult * choices[i]);
    }
  })(0, [], 1);
  return defs;
})();

export function encodeChips(active: ChipRef[]): string {
  return active.map(({ key, param }) => {
    const kind = chipByKey.get(key)?.param;
    return kind && param != null ? `${key}:${PARAMS[kind].encode(param)}` : key;
  }).join(',');
}
export function decodeChips(s: string | null | undefined): ChipRef[] {
  if (!s) return [];
  const out: ChipRef[] = [];
  for (const part of s.split(',')) {
    const [key, ...rest] = part.split(':');
    const c = chipByKey.get(key);
    if (!c) continue;
    if (!c.param) { out.push({ key }); continue; }
    const param = rest.length ? PARAMS[c.param].decode(rest.join(':')) : undefined;
    if (param !== undefined) out.push({ key, param });
  }
  return out.slice(0, MAX_CHIPS);
}

/** The `c` URL param: absent = the default, "all" = no constraints. */
export const chipsToParam = (active: ChipRef[]) => {
  const enc = encodeChips(active);
  return enc === encodeChips(DEFAULT_CHIPS) ? null : enc || 'all';
};
export const chipsFromParam = (c: string | null) => (c === 'all' ? [] : c ? decodeChips(c) : DEFAULT_CHIPS);

/** How a chip reads as a word in the definition line. */
export function chipWord({ key, param }: ChipRef): string {
  const c = chipByKey.get(key)!;
  return c.param && param != null ? PARAMS[c.param].word(c, param) : c.label;
}

/** Add a chip to a definition; an exclusive chip replaces its group-mate. */
export function withChip(active: ChipRef[], key: string): ChipRef[] {
  const c = chipByKey.get(key)!;
  const rest = active.filter((a) => !conflicts(chipByKey.get(a.key)!, c));
  if (rest.length >= MAX_CHIPS) return active;
  return [...rest, c.param ? { key, param: defaultParam(c) } : { key }];
}
export function swapChip(active: ChipRef[], oldKey: string, newKey: string): ChipRef[] {
  const c = chipByKey.get(newKey)!;
  return active.map((a) => (a.key === oldKey ? (c.param ? { key: newKey, param: defaultParam(c) } : { key: newKey }) : a));
}
export const withoutChip = (active: ChipRef[], key: string) => active.filter((a) => a.key !== key);

/**
 * What one constraint can be changed to: any chip not already in the
 * definition that no *other* constraint excludes. Changing "on a weekday" to
 * "at home" while "on the road" is in the definition would drop two words, so
 * "at home" isn't offered. Given the outcome, it also leaves out chips that
 * can't define it (one-score or shootout for a spread streak).
 */
export function swapTargets(active: ChipRef[], key: string, dir?: Dir): Chip[] {
  const others = active.filter((a) => a.key !== key).map((a) => chipByKey.get(a.key)!);
  return CHIPS.filter((c) => c.key !== key && !active.some((a) => a.key === c.key) && !others.some((o) => conflicts(o, c)) && (!dir || fitsDir(c, dir)));
}
export const withParam = (active: ChipRef[], key: string, param: string | number) => active.map((a) => (a.key === key ? { ...a, param } : a));
