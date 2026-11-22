// Run the live tests (*.live.test.*) on a week nobody has seen yet.
//
// A refresh runs the live tests on whatever the morning's data holds, so each
// one has to hold in a week with nothing scheduled and in a season with
// nothing played, and the committed payload is neither. This writes the
// payload in such a state to a temp file and runs the live tests on it
// (vite.config.js reads PAYLOAD). Run it after writing or changing a live
// test:
//
//   node scripts/rehearse.mjs offseason   nothing scheduled: after the title game, and every run from February to August
//   node scripts/rehearse.mjs opening     nothing played this season, the schedule still ahead
//
// With --all it runs every test, the ones a push runs too: a test that needs
// a team with a game ahead passes all autumn and fails the first push of
// January.
//
// The mine reads the games and never the schedule, so `offseason` keeps the
// payload's build time and reads the build's mine (STREAK_MINED, when
// data/build/mined.json is this payload's). `opening` changes the games, so it
// mines again: about four minutes on a laptop.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'payload.json'), 'utf8'));
const columns = (block, keep) => Object.fromEntries(Object.entries(block).map(([k, col]) => [k, col.filter((_, i) => keep(i))]));

const STATES = {
  offseason: (p) => ({ ...p, upcoming: columns(p.upcoming, () => false) }),
  opening: (p) => ({
    ...p,
    games: columns(p.games, (i) => p.games.se[i] !== p.currentSeason),
    // another payload, so no mine made for the committed one is read for it
    builtAt: new Date(Date.parse(p.builtAt) + 1).toISOString(),
  }),
};

const state = process.argv[2];
if (!STATES[state]) {
  console.error(`usage: node scripts/rehearse.mjs ${Object.keys(STATES).join('|')} [--all]`);
  process.exit(2);
}
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'streak-king-rehearse-')), 'payload.json');
fs.writeFileSync(file, JSON.stringify(STATES[state](payload)));

const mined = path.join(ROOT, 'data', 'build', 'mined.json');
const env = { ...process.env, PAYLOAD: file, ...(fs.existsSync(mined) ? { STREAK_MINED: mined } : {}) };
const run = spawnSync('pnpm', ['run', process.argv.includes('--all') ? 'test' : 'test:live'], { cwd: ROOT, env, stdio: 'inherit' });
fs.rmSync(path.dirname(file), { recursive: true });
process.exit(run.status ?? 1);
