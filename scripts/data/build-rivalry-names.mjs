// What a rivalry is called: the name ("Iron Bowl", "The Game"), its other
// names ("Red River Shootout") and its trophy ("Paul Bunyan's Axe"), for the
// series pages. Two FBS teams only.
//
//   node scripts/data/build-rivalry-names.mjs --fetch   refetch the list first
//   node scripts/data/build-rivalry-names.mjs
//
// The name and the trophy are the row of Wikipedia's "List of NCAA college
// football rivalry games" ({{Trophy game|name|trophy|team|team|…}}; a name
// that is only the two teams, "Alabama–Florida", is no name). The other names
// are the bold names the rivalry's own article gives in its lead after "known
// as", "referred to as" and the like (data/raw/wikipedia/rivalries.json,
// fetch-wp-rivalries.mjs). data/ref/rivalry-rulings.json drops a name that
// isn't one, respells a trophy and says which of two names leads, each with
// its reason.
//
// Writes data/ref/rivalry-names.json (every name with the line it was read
// from and that page's permalink) and src/data/rivalry-names.json (the names
// alone, keyed "a|b" with the ids sorted, which the app reads).

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';
import { lookup, slug } from '../lib/names.mjs';

const RAW = path.join(ROOT, 'data', 'raw', 'wikipedia');
const LIST = path.join(RAW, 'rivalry-list.json');
const LIST_TITLE = 'List of NCAA college football rivalry games';
const permalink = (revid) => `https://en.wikipedia.org/w/index.php?oldid=${revid}`;

if (process.argv.includes('--fetch') || !fs.existsSync(LIST)) {
  const params = new URLSearchParams({ format: 'json', formatversion: '2', action: 'query', prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', titles: LIST_TITLE });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${params}`, { headers: { 'User-Agent': 'cfb-series-research/1.0 (static site build)' } });
  if (!res.ok) throw new Error(`the list: ${res.status}`);
  const p = (await res.json()).query.pages[0];
  fs.writeFileSync(LIST, JSON.stringify({ title: p.title, revid: p.revisions[0].revid, text: p.revisions[0].slots.main.content }));
}

const payload = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'data', 'payload.json'), 'utf8'));
const fbs = new Set(payload.teams.filter((t) => (t.major ?? []).some(([, b]) => b >= payload.currentSeason)).map((t) => t.id));
const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
const articles = JSON.parse(fs.readFileSync(path.join(RAW, 'rivalries.json'), 'utf8'));
const known = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ref', 'series-known.json'), 'utf8')).rows;
const rulings = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ref', 'rivalry-rulings.json'), 'utf8'));

// the text a reader sees: references and templates out, a link as its words
const shown = (s) => s.replace(/<ref[\s\S]*?(?:<\/ref>|\/>|$)/g, '').replace(/<[^>]+>/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/'''?/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// a template call's fields: the pipes outside a link or a nested template
function fields(call) {
  const out = [];
  let depth = 0, cur = '';
  const s = call.slice(2, -2);
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '[[' || two === '{{') { depth++; cur += two; i++; } else if (two === ']]' || two === '}}') { depth--; cur += two; i++; } else if (s[i] === '|' && depth === 0) { out.push(cur); cur = ''; } else cur += s[i];
  }
  return [...out, cur];
}
const key = (a, b) => [a, b].sort().join('|');
// "Alabama–Florida", "Texas–Texas A&M football rivalry", "Clemson–South Carolina rivalry": the two teams and no more
const isPair = (name) => {
  const parts = name.replace(/\s*\((?:American )?football\)$/i, '').replace(/ (?:football )?(?:rivalry|series)$/i, '').split(/\s*(?:[–—-]|\bvs\.?)\s*/);
  return parts.length >= 2 && parts.every((x) => lookup(x) || /^[A-Z][A-Za-z.&' ]+$/.test(x)) && parts.some((x) => lookup(x));
};
const same = (x, y) => slug(x.replace(/^the /i, '')) === slug(y.replace(/^the /i, ''));

const rows = new Map(); // key -> { a, b, name, aka, trophy }
const rowOf = (a, b) => rows.get(key(a, b)) ?? rows.set(key(a, b), { a: [a, b].sort()[0], b: [a, b].sort()[1], name: null, aka: [], trophy: null }).get(key(a, b));

// --- the list: a name and a trophy a row ---
for (const call of list.text.match(/\{\{Trophy game\|[\s\S]*?\}\}(?=\s*\n)/g) ?? []) {
  const f = fields(call);
  if (f.length < 5) continue;
  const [, rawName, rawTrophy, rawA, rawB] = f;
  const a = lookup(shown(rawA)), b = lookup(shown(rawB));
  if (!a || !b || a === b || !fbs.has(a) || !fbs.has(b)) continue;
  const name = shown(rawName), trophy = shown(rawTrophy);
  const quote = [name, trophy, shown(rawA), shown(rawB)].join(' | ');
  const from = { url: permalink(list.revid), quote };
  const r = rowOf(a, b);
  if (name && !isPair(name) && !r.name) r.name = { text: name, ...from };
  if (trophy && !r.trophy) r.trophy = { text: trophy, ...from };
}

// --- the articles: the lead's bold names after "known as" and the like ---
const SAYS = /(?:known(?: \w+)? as|referred to(?: by [\w ]+?)? as|called|dubbed|named|nicknamed?(?: of)?|branded(?: as)?|name given to|associated with)(?: simply)?(?: the| an?)?[\s"“(]*$/i;
// "…the Red River Shootout, the Red River Rivalry, or the Red River Showdown": the next name in a run of them
const NEXT = /^["”]?,?\s*(?:and|or)?\s*(?:the)?\s*["“]?$/i;
const NOT = /\b(?:formerly|previously|originally)\b[^.]*$/i;
for (const k of known) {
  const p = articles.find((x) => x.title === k.title);
  if (!p || !fbs.has(k.a) || !fbs.has(k.b)) continue;
  let lead = p.text.split(/\n==/)[0];
  for (let i = 0; i < 6; i++) lead = lead.replace(/\{\{[^{}]*\}\}/g, '');
  lead = lead.replace(/<ref[\s\S]*?(?:<\/ref>|\/>)/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\[\[(?:File|Image):[^\n]*\]\]\n?/g, '');
  const r = rowOf(k.a, k.b);
  const from = (m) => {
    // the sentence the name is in, as a reader sees it
    const start = Math.max(lead.lastIndexOf('. ', m.index) + 2, lead.lastIndexOf('\n', m.index) + 1, 0);
    const end = m.index + m[0].length, stop = lead.slice(end).search(/(?<!vs|St|Mt)\.(?:\s|$)/);
    return { url: permalink(p.revid), quote: shown(lead.slice(start, stop < 0 ? undefined : end + stop + 1)) };
  };
  const bolds = [...lead.matchAll(/'''(.+?)'''/g)];
  let said = -1; // where the last bold a phrase introduced ended
  for (const m of bolds) {
    const text = shown(m[1]).replace(/[.,]$/, '');
    const before = lead.slice(Math.max(0, m.index - 80), m.index);
    const first = m === bolds[0];
    // the article's own subject in bold, when it is a name ("The '''Iron Bowl''' is…"), or a later bold a phrase introduces
    const intro = (SAYS.test(before) && !NOT.test(before)) || (said >= 0 && NEXT.test(lead.slice(said, m.index).trim()));
    said = intro ? m.index + m[0].length : -1;
    if (!text || isPair(text) || lookup(text) || !(first || intro)) continue;
    if (r.trophy && same(text, r.trophy.text)) continue;
    if (!r.name) r.name = { text, ...from(m) };
    else if (!same(text, r.name.text) && !r.aka.some((x) => same(x.text, text))) r.aka.push({ text, ...from(m) });
  }
}

// --- the rulings: a name dropped, a name added ---
for (const d of rulings.drop) {
  const r = rows.get(key(d.a, d.b));
  const hit = r && (r.name && same(r.name.text, d.text) ? 'name' : r.aka.some((x) => same(x.text, d.text)) ? 'aka' : r.trophy && same(r.trophy.text, d.text) ? 'trophy' : null);
  if (!hit) throw new Error(`rivalry-rulings: a drop that matches no name: ${d.a}|${d.b} "${d.text}"`);
  if (hit === 'aka') r.aka = r.aka.filter((x) => !same(x.text, d.text));
  else if (hit === 'trophy') r.trophy = null;
  else r.name = r.aka.shift() ?? null;
}
for (const t of rulings.trophy) {
  const r = rows.get(key(t.a, t.b));
  if (!r?.trophy || !same(r.trophy.text, t.from)) throw new Error(`rivalry-rulings: a trophy that matches none: ${t.a}|${t.b} "${t.from}"`);
  r.trophy = { text: t.text, url: t.url, quote: t.quote };
}
for (const s of rulings.set) {
  const r = rows.get(key(s.a, s.b));
  if (!r) throw new Error(`rivalry-rulings: a set for a pair with no row: ${s.a}|${s.b}`);
  const all = [r.name, ...r.aka].filter(Boolean);
  const hit = all.find((x) => same(x.text, s.name));
  if (!hit) throw new Error(`rivalry-rulings: a set that matches no name: ${s.a}|${s.b} "${s.name}"`);
  r.aka = all.filter((x) => x !== hit);
  r.name = hit;
}

// a trophy with the rivalry's own name ("Textile Bowl") says nothing more
for (const r of rows.values()) if (r.name && r.trophy && same(r.name.text, r.trophy.text)) r.trophy = null;

const out = [...rows.values()].filter((r) => r.name || r.aka.length || r.trophy).sort((x, y) => key(x.a, x.b).localeCompare(key(y.a, y.b)));
fs.writeFileSync(path.join(ROOT, 'data', 'ref', 'rivalry-names.json'), JSON.stringify({ source: 'Wikipedia: the list of NCAA college football rivalry games (name | trophy | team | team) and each rivalry article\'s lead sentence, quoted', rows: out }, null, 1) + '\n');
const slim = Object.fromEntries(out.map((r) => [key(r.a, r.b), { ...(r.name ? { name: r.name.text } : {}), ...(r.aka.length ? { aka: r.aka.map((x) => x.text) } : {}), ...(r.trophy ? { trophy: r.trophy.text } : {}) }]));
fs.writeFileSync(path.join(ROOT, 'src', 'data', 'rivalry-names.json'), JSON.stringify(slim, null, 1) + '\n');
console.log(`rivalry names: ${out.length} pairs, ${out.filter((r) => r.name).length} with a name, ${out.reduce((n, r) => n + r.aka.length, 0)} other names, ${out.filter((r) => r.trophy).length} trophies`);
