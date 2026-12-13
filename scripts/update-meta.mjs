// Pulls heroes, ranked stats, counters and MPL stats from mlbbhub.com and writes data/data.js.
// Run: node scripts/update-meta.mjs   (Node 18+, ~6 min: one request every 1.2 s)
// Source rules: robots.txt allows /api/stats and pages; everything else under /api/ is off limits.
import { writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://mlbbhub.com';
const UA = 'mlbb-draft-sim/0.1 (personal draft helper)';
const RANKS = ['all', 'epic', 'legend', 'mythic', 'mythical_honor', 'mythical_glory'];
const MPL = { id: 'Indonesia', ph: 'Philippines', my: 'Malaysia' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path, asJson = false) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await sleep(1200);
    const res = await fetch(BASE + path, { headers: { 'User-Agent': UA } });
    if (res.ok) return asJson ? res.json() : res.text();
    console.warn(`  ${path} -> HTTP ${res.status} (attempt ${attempt})`);
  }
  throw new Error(`failed: ${path}`);
}

// Next.js RSC pages stream their data as JSON string chunks: decode and join them.
function rsc(html) {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) out += JSON.parse(m[1]);
  return out;
}

// Parse the balanced [...] or {...} that starts at index i.
function balanced(text, i) {
  const open = text[i], close = open === '[' ? ']' : '}';
  let depth = 0, inStr = false;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (inStr) { if (c === '\\') j++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return JSON.parse(text.slice(i, j + 1));
  }
  return null;
}

function arrayAfter(text, key) {
  const i = text.indexOf(`"${key}":[`);
  return i < 0 ? null : balanced(text, i + key.length + 3);
}

async function heroes() {
  const text = rsc(await get('/heroes'));
  const bySlug = {};
  for (const m of text.matchAll(/\{"id":\d+,"slug":/g)) {
    let h;
    try { h = balanced(text, m.index); } catch { continue; }
    if (!h?.slug || !Array.isArray(h.role) || !Array.isArray(h.lane)) continue;
    bySlug[h.slug] ??= { id: h.id, slug: h.slug, name: h.name, roles: h.role, lanes: h.lane, flexLanes: h.flexLanes ?? [], specialty: h.specialty ?? [] };
  }
  return bySlug;
}

async function counters(slug) {
  const text = rsc(await get(`/counter/${slug}`));
  const real = arrayAfter(text, 'real') ?? [];
  const est = arrayAfter(text, 'estimated') ?? [];
  const list = real.length
    ? real.map((c) => ({ slug: c.slug, adv: +c.advantagePp.toFixed(2), reason: c.reason || '' }))
    : est.map((c) => ({ slug: c.slug, adv: null, reason: c.reason || '' })); // estimated: no number on the source
  const portraits = {};
  for (const c of [...real, ...est]) if (c.portrait) portraits[c.slug] = c.portrait;
  return { list, portraits };
}

// Curated partner list on each hero page: [{ heroSlug, synergyScore (1-10), reason }].
async function synergies(slug) {
  const text = rsc(await get(`/heroes/${slug}`));
  return (arrayAfter(text, 'synergies') ?? []).map((x) => ({ slug: x.heroSlug, score: x.synergyScore }));
}

async function mpl(region) {
  const text = rsc(await get(`/mpl/${region}/stats`));
  const rows = arrayAfter(text, 'heroStats') ?? [];
  const season = (text.match(/"seasonLabel":"([^"]+)"/) ?? [])[1] ?? '';
  const games = Math.round(rows.reduce((s, r) => s + r.pick, 0) / 10); // 10 picks per game
  return { season, games, rows: rows.map((r) => ({ name: r.hero, pick: r.pick, ban: r.ban, win: r.win })) };
}

const slugOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function main() {
  console.log('heroes…');
  const H = await heroes();
  const slugs = Object.keys(H);
  if (slugs.length < 100) throw new Error(`only ${slugs.length} heroes parsed; page layout changed?`);

  console.log('ranked stats…');
  const ranked = {};
  for (const rank of RANKS) {
    const j = await get(`/api/stats?rank=${rank}`, true);
    if (j.rank !== rank) { console.warn(`  rank ${rank} not served (got ${j.rank}), skipped`); continue; }
    ranked[rank] = { updated: j.lastUpdated, period: j.period, stats: Object.fromEntries(j.heroes.map((h) => [h.slug, { wr: h.winRate, pr: h.pickRate, br: h.banRate, tier: h.tier }])) };
  }

  console.log('mpl stats…');
  const mplOut = {};
  const nameToSlug = Object.fromEntries(slugs.map((s) => [H[s].name.toLowerCase(), s]));
  for (const [region, label] of Object.entries(MPL)) {
    const m = await mpl(region);
    const stats = {};
    for (const r of m.rows) {
      const s = nameToSlug[r.name.toLowerCase()] ?? slugOf(r.name);
      if (!H[s]) { console.warn(`  mpl ${region}: unknown hero ${r.name}`); continue; }
      stats[s] = { pick: r.pick, ban: r.ban, win: r.win };
    }
    mplOut[region] = { label: `MPL ${label}`, season: m.season, games: m.games, stats };
  }

  console.log(`counters and synergies for ${slugs.length} heroes…`);
  const counterMap = {}, synergyMap = {};
  for (const [i, s] of slugs.entries()) {
    try {
      const c = await counters(s);
      counterMap[s] = c.list.filter((x) => H[x.slug]);
      for (const [p, url] of Object.entries(c.portraits)) if (H[p]) H[p].portrait = url;
    } catch (e) { console.warn(`  ${s}: ${e.message}`); counterMap[s] = []; }
    try { synergyMap[s] = (await synergies(s)).filter((x) => H[x.slug] && x.slug !== s && x.score > 0); }
    catch (e) { console.warn(`  ${s} synergy: ${e.message}`); synergyMap[s] = []; }
    if (i % 20 === 19) console.log(`  ${i + 1}/${slugs.length}`);
  }

  const data = { generated: new Date().toISOString(), source: 'mlbbhub.com', heroes: H, ranked, mpl: mplOut, counters: counterMap, synergy: synergyMap };
  // Self-checks: every counter and stat points at a known hero; every hero has a portrait or is reported.
  for (const [s, list] of Object.entries(counterMap)) for (const c of list) console.assert(H[c.slug], `counter ${s}->${c.slug}`);
  const noPic = slugs.filter((s) => !H[s].portrait);
  if (noPic.length) console.warn(`  no portrait: ${noPic.join(', ')}`);

  await mkdir(new URL('../data/', import.meta.url), { recursive: true });
  // A .js file (not .json) so index.html also works when opened straight from disk.
  await writeFile(new URL('../data/data.js', import.meta.url), `window.MLBB = ${JSON.stringify(data)};\n`);
  const withSyn = Object.values(synergyMap).filter((l) => l.length).length;
  if (withSyn < slugs.length / 2) throw new Error(`synergy found for only ${withSyn} heroes; page layout changed?`);
  console.log(`done: ${slugs.length} heroes, ${Object.keys(ranked).length} ranked brackets, ${Object.keys(mplOut).length} MPL regions, synergy for ${withSyn}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
