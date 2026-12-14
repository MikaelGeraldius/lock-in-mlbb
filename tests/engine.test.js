// Run: node --test tests/engine.test.js
const test = require('node:test');
const assert = require('node:assert');
const E = require('../src/engine.js');

const hero = (slug, lanes, flexLanes = []) => ({ slug, name: slug[0].toUpperCase() + slug.slice(1), roles: [], lanes, flexLanes });
const data = {
  heroes: { masha: hero('masha', ['EXP']), freya: hero('freya', ['EXP', 'Jungle']), layla: hero('layla', ['Gold']), sun: hero('sun', ['EXP']), estes: hero('estes', ['Roam']) },
  ranked: { all: { stats: { masha: { wr: 58, br: 40 }, freya: { wr: 50, br: 5 }, layla: { wr: 51, br: 0 }, sun: { wr: 53, br: 80 }, estes: { wr: 52, br: 2 } } } },
  mpl: { id: { games: 10, stats: { freya: { pick: 4, ban: 6, win: 3 } } } },
  counters: { masha: [{ slug: 'freya', adv: 3.4 }], freya: [], layla: [], sun: [], estes: [] },
  synergy: { estes: [{ slug: 'layla', score: 8 }] },
};
const opts = (pools = { blue: [], red: [] }) => ({ metaKey: 'ranked:all', pools });

test('ranked order: 5 bans each then 1-2-2-2-2-1', () => {
  const s = E.steps('mythic');
  assert.equal(s.filter((x) => x.type === 'ban').length, 10);
  assert.deepEqual(s.filter((x) => x.type === 'pick').map((x) => x.side[0]).join(''), 'brrbbrrbbr');
  assert.equal(E.steps('epic').filter((x) => x.type === 'ban').length, 6);
});

test('mpl order: 3+3 bans, 6 picks, 2+2 bans, 4 picks', () => {
  const s = E.steps('mpl');
  assert.equal(s.map((x) => x.type[0]).join(''), 'bbbbbb' + 'pppppp' + 'bbbb' + 'pppp');
  for (const side of ['blue', 'red']) {
    assert.equal(s.filter((x) => x.side === side && x.type === 'pick').length, 5);
    assert.equal(s.filter((x) => x.side === side && x.type === 'ban').length, 5);
  }
});

test('empty pools: bans follow meta ban rate', () => {
  const st = E.steps('mythic');
  assert.equal(E.suggest(data, st, 0, opts())[0].slug, 'sun');
});

test('bans target enemy list and never own list', () => {
  const st = E.steps('mythic');
  const res = E.suggest(data, st, 0, opts({ blue: ['sun'], red: ['estes'] }));
  assert.equal(res[0].slug, 'estes');
  assert.ok(!res.some((r) => r.slug === 'sun'));
});

test('pick suggests the counter of the enemy pick', () => {
  const st = E.steps('mythic');
  const firstPick = st.findIndex((x) => x.type === 'pick'); // blue
  st[firstPick].hero = 'masha';
  const res = E.suggest(data, st, firstPick + 1, opts()); // red
  assert.equal(res[0].slug, 'freya');
  assert.match(res[0].why[0].text, /Counters Masha/);
  assert.ok(!res.some((r) => r.slug === 'masha'), 'taken hero excluded');
});

test('lane already filled is penalised', () => {
  const st = E.steps('mythic');
  const i = st.findIndex((x) => x.type === 'pick');
  st[i].hero = 'sun'; // blue EXP
  const res = E.suggest(data, st, i + 3, opts()); // next blue pick
  const masha = res.find((r) => r.slug === 'masha');
  assert.ok(masha.why.some((w) => /already taken/.test(w.text)));
});

test('mpl meta model uses presence and win rate', () => {
  const m = E.metaModel(data, 'mpl:id')('freya');
  assert.equal(m.presence, 1);
  assert.equal(m.wr, 75);
});

test('ranked bans: round 1 is 3 each, round 2 is 2 each (Mythic+)', () => {
  const bans = E.steps('mythic').filter((x) => x.type === 'ban');
  for (const side of ['blue', 'red']) {
    assert.equal(bans.filter((x) => x.side === side && x.round === 1).length, 3);
    assert.equal(bans.filter((x) => x.side === side && x.round === 2).length, 2);
  }
  assert.ok(E.steps('mpl').every((x) => !x.round), 'MPL bans are sequential, not rounds');
});

test('both teams may ban the same hero in one ranked round, not across rounds', () => {
  const st = E.steps('mythic');
  const at = (side, round, n = 0) => st.map((x, i) => (x.type === 'ban' && x.side === side && x.round === round ? i : -1)).filter((i) => i >= 0)[n];
  st[at('blue', 1)].hero = 'sun';
  assert.ok(!E.blocked(st, at('red', 1)).has('sun'), 'red round-1 ban can repeat it');
  assert.ok(E.suggest(data, st, at('red', 1), opts()).some((r) => r.slug === 'sun'));
  assert.ok(E.blocked(st, at('blue', 1, 1)).has('sun'), 'blue cannot ban it twice');
  assert.ok(E.blocked(st, at('red', 2)).has('sun'), 'round 2 sees round 1 bans');
  st[at('blue', 2)].hero = 'masha';
  assert.ok(!E.blocked(st, at('red', 2)).has('masha'));
  const firstPick = st.findIndex((x) => x.type === 'pick');
  assert.ok(E.blocked(st, firstPick).has('sun') && E.blocked(st, firstPick).has('masha'));
});

test('ranked ban rounds per rank: Legend 2+2, Epic 3 in one round', () => {
  const split = (f) => [1, 2].map((r) => E.steps(f).filter((x) => x.side === 'blue' && x.round === r).length).join('+');
  assert.equal(split('legend'), '2+2');
  assert.equal(split('epic'), '3+0');
  assert.equal(split('mythic'), '3+2');
});

test('ranked bans are entered per team: Blue x3, Red x3, Blue x2, Red x2 (Mythic+)', () => {
  const order = E.steps('mythic').filter((x) => x.type === 'ban').map((x) => x.side[0] + x.round).join(' ');
  assert.equal(order, 'b1 b1 b1 r1 r1 r1 b2 b2 r2 r2');
});

test('pick suggests synergy with ally picks, either direction', () => {
  assert.equal(E.synOf(data, 'layla', 'estes'), 8);
  const st = E.steps('mythic');
  const i = st.findIndex((x) => x.type === 'pick'); // blue pick 1
  st[i].hero = 'layla';
  const blueNext = st.findIndex((x, j) => j > i && x.type === 'pick' && x.side === 'blue');
  const estes = E.suggest(data, st, blueNext, opts()).find((r) => r.slug === 'estes');
  assert.ok(estes.why.some((w) => w.text === 'Pairs with Layla' && w.tone === 'good'));
  const redBanLike = E.suggest(data, st, i + 1, opts()).find((r) => r.slug === 'estes');
  assert.ok(!redBanLike.why.some((w) => /Pairs/.test(w.text)), 'synergy is only with own allies');
});

test('pick is penalised when a hard counter is still open and the enemy has picks left', () => {
  const d = {
    heroes: { claude: hero('claude', ['Gold']), lesley: hero('lesley', ['Gold']), layla: hero('layla', ['Gold']) },
    ranked: { all: { stats: { claude: { wr: 54, br: 0 }, lesley: { wr: 50, br: 0 }, layla: { wr: 51, br: 0 } } } },
    counters: { claude: [{ slug: 'lesley', adv: 4.0 }], lesley: [], layla: [] },
  };
  const st = E.steps('mythic');
  const first = st.findIndex((x) => x.type === 'pick'); // blue; red still has 5 picks
  let res = E.suggest(d, st, first, opts());
  const claude = res.find((r) => r.slug === 'claude');
  assert.ok(claude.why.some((w) => /Lesley still open: hard counter/.test(w.text)));
  assert.equal(res[0].slug, 'layla', 'safe pick ranks above the countered one');

  st[0].hero = 'lesley'; // banned: no risk any more
  res = E.suggest(d, st, first, opts());
  assert.ok(!res.find((r) => r.slug === 'claude').why.some((w) => /still open/.test(w.text)));

  const last = E.steps('mythic'); // red's last pick: blue has no picks left, so no risk
  const lastIdx = last.length - 1;
  assert.equal(last[lastIdx].side, 'red');
  last.forEach((x, i) => { if (x.type === 'pick' && x.side === 'blue') x.hero = ['a', 'b', 'c', 'e', 'f'][i % 5]; });
  assert.deepEqual(E.openThreats(d, last, 'claude', 'blue', lastIdx), []);
});
