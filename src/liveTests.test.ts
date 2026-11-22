// A refresh runs the live tests (*.live.test.*) on the morning's data and
// ships nothing when one fails, so a live test holds for any week's data. One
// that names a team is about that team's number, which the next game changes:
// the refresh of 2026-11-22 failed on Alabama's 90 straight at home against
// unranked opponents, 91 by then. A named case goes in the file beside it,
// which a push runs (CLAUDE.md, "Tests").

import { expect, test } from 'vitest';
import { teams } from './lib/model.ts';

const sources = import.meta.glob<string>('./**/*.live.test.*', { query: '?raw', import: 'default', eager: true });

test('a live test names no team', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(0);
  const ids = new Set(teams.map((t) => t.id));
  for (const [file, source] of Object.entries(sources)) {
    const named = [...source.matchAll(/['"`]([a-z][a-z0-9-]*)['"`]/g)].map((m) => m[1]).filter((id) => ids.has(id));
    expect(named, file).toEqual([]);
  }
});
