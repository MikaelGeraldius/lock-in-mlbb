// Draft order + pick/ban scoring. Plain script (works from file://) and a CommonJS module for tests.
(function (root) {
  const LANES = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];

  const FORMATS = {
    // round1: bans per team in the first simultaneous ban round; the rest go to round 2.
    epic: { label: 'Ranked · Epic', bans: 3, round1: 3, meta: 'ranked:epic' },
    legend: { label: 'Ranked · Legend', bans: 4, round1: 2, meta: 'ranked:legend' },
    mythic: { label: 'Ranked · Mythic+', bans: 5, round1: 3, meta: 'ranked:mythical_glory' },
    mpl: { label: 'MPL tournament', bans: 5, meta: 'mpl:id' },
  };

  const B = 'blue', R = 'red';
  const RANKED_PICKS = [B, R, R, B, B, R, R, B, B, R]; // 1-2-2-2-2-1
  // MPL: 3 bans each, 3 picks each, 2 bans each, 2 picks each.
  // shortcut: phase-2 side order (Red first) follows the standard MOBA tournament draft; verify on an MPL VOD.
  const MPL_ORDER = [
    ...[B, R, B, R, B, R].map((side) => ({ type: 'ban', side })),
    ...[B, R, R, B, B, R].map((side) => ({ type: 'pick', side })),
    ...[R, B, R, B].map((side) => ({ type: 'ban', side })),
    ...[R, B, B, R].map((side) => ({ type: 'pick', side })),
  ];

  // Ranked bans are global: both teams ban at once in round 1, then round 2 (Mythic+ 3+2, Legend 2+2, Epic 3 in one round).
  // Each round is entered as Blue's bans, then Red's.
  function steps(format) {
    if (format === 'mpl') return MPL_ORDER.map((s) => ({ ...s, hero: null }));
    const { bans: n, round1 } = FORMATS[format];
    const bans = [];
    for (const [round, count] of [[1, round1], [2, n - round1]])
      for (const side of [B, R])
        for (let i = 0; i < count; i++) bans.push({ type: 'ban', side, round, hero: null });
    return [...bans, ...RANKED_PICKS.map((side) => ({ type: 'pick', side, hero: null }))];
  }

  const other = (side) => (side === B ? R : B);
  const nextEmpty = (st, from = 0) => {
    for (let i = from; i < st.length; i++) if (!st[i].hero) return i;
    for (let i = 0; i < from; i++) if (!st[i].hero) return i;
    return -1;
  };
  const taken = (st) => new Set(st.filter((s) => s.hero).map((s) => s.hero));
  // Heroes the step at `index` cannot take. Within a simultaneous ban round the other team's bans are
  // hidden, so both teams may ban the same hero.
  function blocked(st, index) {
    const me = st[index];
    const hidden = (s) => me && me.round && s.round === me.round && s.side !== me.side;
    return new Set(st.filter((s, i) => s.hero && i !== index && !hidden(s)).map((s) => s.hero));
  }
  const picksOf = (st, side) => st.filter((s) => s.type === 'pick' && s.side === side && s.hero).map((s) => s.hero);

  // Meta model: strength roughly -1..+1, banPressure 0..1, plus a short label for reasons.
  function metaModel(data, key) {
    const [kind, id] = key.split(':');
    if (kind === 'ranked') {
      const src = data.ranked[id] || data.ranked.all;
      return (slug) => {
        const s = src.stats[slug];
        if (!s) return { strength: 0, banPressure: 0, wr: null };
        return { strength: clamp((s.wr - 50) / 5, -1, 1), banPressure: s.br / 100, wr: s.wr, br: s.br };
      };
    }
    const src = data.mpl[id];
    return (slug) => {
      const s = src.stats[slug];
      if (!s || !src.games) return { strength: -0.3, banPressure: 0, wr: null };
      const presence = (s.pick + s.ban) / src.games;
      const wr = s.pick >= 3 ? (s.win / s.pick) * 100 : null; // under 3 games the rate is noise
      return { strength: clamp(presence * 1.5 + (wr == null ? 0 : (wr - 50) / 25), -1, 1.5), banPressure: s.ban / src.games, wr, br: (s.ban / src.games) * 100, presence };
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const counterOf = (data, target, by) => (data.counters[target] || []).find((c) => c.slug === by);
  const advOf = (c) => (c.adv == null ? 1.5 : c.adv);
  // Synergy 0-10, either hero's partner list counts.
  const synOf = (data, a, b) => {
    const find = (x, y) => ((data.synergy || {})[x] || []).find((p) => p.slug === y)?.score || 0;
    return Math.max(find(a, b), find(b, a));
  };

  // Greedy lane claim: each pick takes its first listed lane still free.
  function openLanes(data, picks) {
    const open = new Set(LANES);
    for (const p of picks) {
      const h = data.heroes[p];
      const lane = h && [...h.lanes, ...h.flexLanes].find((l) => open.has(l));
      if (lane) open.delete(lane);
    }
    return open;
  }


  const HARD = 3; // win-rate edge (points) that counts as a hard counter: top quarter of mlbbhub matchups
  /**
   * Counters of `slug` that `foe` can still pick: not banned or picked, and `foe` has pick slots left
   * (other than `exceptIndex`). Weighted by whether the counter fits a lane `foe` still needs.
   */
  function openThreats(data, st, slug, foe, exceptIndex = -1) {
    const left = st.filter((s, i) => i !== exceptIndex && s.type === 'pick' && s.side === foe && !s.hero).length;
    if (!left) return [];
    const gone = taken(st);
    const foeOpen = openLanes(data, picksOf(st, foe));
    return (data.counters[slug] || [])
      .filter((c) => c.adv != null && !gone.has(c.slug) && c.slug !== slug)
      .map((c) => {
        const h = data.heroes[c.slug];
        const fit = h.lanes.some((l) => foeOpen.has(l)) ? 1 : h.flexLanes.some((l) => foeOpen.has(l)) ? 0.6 : 0.3;
        return { slug: c.slug, adv: c.adv, fit, hard: c.adv >= HARD && fit >= 0.6 };
      })
      .sort((a, b) => b.adv * b.fit - a.adv * a.fit);
  }

  /** Ranked suggestions for the step at `index`. pools: { blue: [slugs], red: [slugs] } */
  function suggest(data, st, index, { metaKey, pools, names = { blue: "Blue's", red: "Red's" } }) {
    const step = st[index];
    if (!step) return [];
    const side = step.side, foe = other(side);
    const meta = metaModel(data, metaKey);
    const gone = blocked(st, index);
    const ownPool = new Set(pools[side] || []), foePool = new Set(pools[foe] || []);
    const mine = picksOf(st, side), theirs = picksOf(st, foe);
    const open = openLanes(data, mine);
    const name = (s) => data.heroes[s].name;
    const out = [];

    for (const slug of Object.keys(data.heroes)) {
      if (gone.has(slug)) continue;
      const m = meta(slug);
      const why = [];
      let score = 0;
      const add = (pts, text, tone) => { score += pts; if (text) why.push({ pts, text, tone }); };

      if (step.type === 'ban') {
        if (ownPool.has(slug)) continue; // never ban your own heroes
        if (foePool.has(slug)) add(4, `In ${names[foe]} hero list`, 'bad');
        add(m.banPressure * 4, m.br >= 10 ? `Banned ${m.br.toFixed(0)}% of games` : '', 'meta');
        add(m.strength * 1.5, m.wr != null && m.wr >= 52 ? `${m.wr.toFixed(1)}% win rate` : '', 'meta');
        for (const p of mine) {
          const c = counterOf(data, p, slug);
          if (c) add(advOf(c) * 0.8, `Counters ${names[side]} ${name(p)}`, 'bad');
        }
        for (const p of ownPool) {
          if (gone.has(p)) continue;
          const c = counterOf(data, p, slug);
          if (c && c.adv >= HARD) add(c.adv * 0.4, `Hard counter to ${name(p)} (${names[side]} hero list)`, 'bad');
        }
        for (const e of theirs) {
          const syn = synOf(data, e, slug);
          if (syn) add((syn / 10) * 1.2, `Pairs with ${names[foe]} ${name(e)}`, 'bad');
        }
      } else {
        add(m.strength * 2, m.wr != null && m.wr >= 52 ? `${m.wr.toFixed(1)}% win rate` : '', 'meta');
        for (const e of theirs) {
          const c = counterOf(data, e, slug);
          if (c) add(advOf(c) * 0.8, `Counters ${name(e)}${c.adv != null ? ` · +${c.adv.toFixed(1)}% WR` : ''}`, 'good');
          const r = counterOf(data, slug, e);
          if (r) add(-advOf(r) * 0.8, `Countered by ${name(e)}`, 'bad');
        }
        for (const a of mine) {
          const syn = synOf(data, a, slug);
          if (syn) add((syn / 10) * 2, `Pairs with ${name(a)}`, 'good');
        }
        const h = data.heroes[slug];
        if (h.lanes.some((l) => open.has(l))) add(1.5, '');
        else if (h.flexLanes.some((l) => open.has(l))) add(0.5, '');
        else add(-3, `${h.lanes.join('/')} already taken`, 'bad');
        if (ownPool.has(slug)) add(2, `In ${names[side]} hero list`, 'good');
        // Counter risk: the enemy still has picks and a hard counter to this hero is open.
        const threats = openThreats(data, st, slug, foe, index);
        if (threats.length) {
          const [top, ...rest] = threats;
          const plays = foePool.has(top.slug) ? 1.5 : 1;
          // Hard counters weigh fully and get a warning line; soft ones only nudge the score.
          const pts = top.adv * top.fit * plays * (top.hard ? 0.9 : 0.4) + rest.slice(0, 3).reduce((t, c) => t + c.adv * c.fit * 0.15, 0);
          add(-pts, top.hard ? `${name(top.slug)} still open: hard counter +${top.adv.toFixed(1)}% WR${plays > 1 ? `, in ${names[foe]} hero list` : ''}` : '', 'bad');
        }
      }
      why.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
      out.push({ slug, score: +score.toFixed(2), why: why.slice(0, 4), meta: m });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  const api = { LANES, FORMATS, HARD, steps, other, nextEmpty, taken, blocked, synOf, openThreats, picksOf, openLanes, metaModel, suggest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(this);
