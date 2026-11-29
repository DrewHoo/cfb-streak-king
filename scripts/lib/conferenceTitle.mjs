import { FLAG } from '../../src/lib/schema.ts';

// Howell and cfbfastR name the conference in the game note. A sponsor can
// precede it ("Dr Pepper Big 12 Championship"). A CFP title is a playoff game.
export const isConferenceTitle = (note) =>
  /\b(?:SEC|ACC|Big (?:Ten|12)|Pac[- ]12|MAC|Mid-American|WAC|C-?USA|Conference USA|American(?: Athletic| Conference)?|Mountain West|MWC|Sun Belt)(?: Football)? Championship\b/i.test(note ?? '');

export function markHowellConferenceTitles(games, teams, howell, lastSeason) {
  const key = (ep, a, b) => `${ep}|${[a, b].sort().join('|')}`;
  const titles = new Set();
  for (const r of howell) {
    // A campus title game sometimes has the note in Howell's city column.
    if (r.se <= lastSeason && (isConferenceTitle(r.note) || isConferenceTitle(r.city))) {
      titles.add(key(Date.parse(r.date) / 86400000, r.team, r.opp));
    }
  }
  const total = titles.size;
  for (let i = 0; i < games.ep.length; i++) {
    if (titles.delete(key(games.ep[i], teams[games.hi[i]].id, teams[games.ai[i]].id))) {
      games.fl[i] = (games.fl[i] & ~FLAG.post) | FLAG.conferenceTitle;
    }
  }
  if (titles.size) throw new Error(`Conference title games absent from the payload: ${[...titles].join(', ')}`);
  if (lastSeason === 2025 && total !== 191) throw new Error(`Expected 191 conference title games through 2025, found ${total}`);
  return total;
}
