(function () {
  const D = window.MLBB, E = window.Engine;
  const $ = (s) => document.querySelector(s);
  const board = $('#board');

  if (!D) {
    board.classList.add('no-data');
    board.innerHTML = '<div class="msg"><h1>No hero data yet</h1><p>Run <code>node scripts/update-meta.mjs</code> in this folder, then reload.</p></div>';
    $('#turn-title') && ($('#turn-title').textContent = '');
    return;
  }

  const H = D.heroes;
  const slugs = Object.keys(H).sort((a, b) => H[a].name.localeCompare(H[b].name));
  const bySlugName = Object.fromEntries(slugs.map((s) => [H[s].name.toLowerCase(), s]));
  const RANK_LABEL = { all: 'all ranks', epic: 'Epic', legend: 'Legend', mythic: 'Mythic', mythical_honor: 'Mythical Honor', mythical_glory: 'Mythical Glory' };
  const metaLabel = (key) => {
    const [k, id] = key.split(':');
    return k === 'ranked' ? `Ranked · ${RANK_LABEL[id] || id}` : `${D.mpl[id].label} · ${D.mpl[id].season}`;
  };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pic = (slug, cls = '') => H[slug].portrait
    ? `<img class="${cls}" src="${esc(H[slug].portrait)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="ph ${cls}">${esc(H[slug].name[0])}</span>`;
  const x = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2 2 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  // ---------- state ----------
  const KEY = 'lockin.v1';
  const fresh = (format) => ({ format, metaKey: E.FORMATS[format].meta, steps: E.steps(format), active: 0, history: [] });
  let S = { ...fresh('mythic'), userSide: 'blue', pools: { mine: [], enemy: [] }, role: 'All', query: '' };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && E.FORMATS[saved.format] && saved.steps?.length === E.steps(saved.format).length) {
      S = { ...S, ...saved, query: '' };
      // Order fields come from the engine; carry heroes over by side and type so a changed order keeps them in place.
      const left = [...saved.steps];
      S.steps = E.steps(S.format).map((st) => {
        const j = left.findIndex((o) => o && o.side === st.side && o.type === st.type);
        const hero = j >= 0 ? left[j].hero : null;
        if (j >= 0) left[j] = null;
        return { ...st, hero };
      });
    }
  } catch { /* corrupt storage: start clean */ }
  // Drop heroes that left the data set (renamed/removed) so nothing points at a missing hero.
  S.steps.forEach((st) => { if (st.hero && !H[st.hero]) st.hero = null; });
  S.pools.mine = S.pools.mine.filter((s) => H[s]); S.pools.enemy = S.pools.enemy.filter((s) => H[s]);
  if (!validMeta(S.metaKey)) S.metaKey = E.FORMATS[S.format].meta;
  const save = () => localStorage.setItem(KEY, JSON.stringify({ ...S, query: '' }));

  function validMeta(key) {
    const [k, id] = (key || '').split(':');
    return k === 'ranked' ? !!D.ranked[id] : !!D.mpl?.[id];
  }
  const poolOf = (side) => (side === S.userSide ? S.pools.mine : S.pools.enemy);
  const sideName = (side) => (side === 'blue' ? 'Blue' : 'Red');
  const possessive = { get blue() { return S.userSide === 'blue' ? 'your' : "the enemy's"; }, get red() { return S.userSide === 'red' ? 'your' : "the enemy's"; } };

  // ---------- actions ----------
  function lock(slug) {
    if (S.active < 0 || !H[slug] || E.blocked(S.steps, S.active).has(slug)) return;
    S.steps[S.active].hero = slug;
    S.history.push(S.active);
    S.active = E.nextEmpty(S.steps, S.active + 1);
    S.query = '';
    $('#search').value = '';
    render();
  }
  function selectSlot(i) {
    if (S.steps[i].hero) { S.steps[i].hero = null; S.history = S.history.filter((h) => h !== i); }
    S.active = i;
    render();
  }
  function undo() {
    const i = S.history.pop();
    if (i == null) return;
    S.steps[i].hero = null;
    S.active = i;
    render();
  }
  function newDraft(format = S.format) {
    const keepMeta = format === S.format ? S.metaKey : null;
    Object.assign(S, fresh(format));
    if (keepMeta) S.metaKey = keepMeta;
    render();
  }

  // ---------- render ----------
  function suggestions() {
    if (S.active < 0) return [];
    return E.suggest(D, S.steps, S.active, { metaKey: S.metaKey, pools: { blue: poolOf('blue'), red: poolOf('red') }, names: possessive });
  }

  function renderBar() {
    $('#format').innerHTML = Object.entries(E.FORMATS).map(([k, f]) =>
      `<button type="button" role="radio" aria-checked="${k === S.format}" data-format="${k}">${esc(f.label.replace('Ranked · ', ''))}</button>`).join('');
    const opts = [
      ...Object.keys(D.ranked).map((id) => `ranked:${id}`),
      ...Object.keys(D.mpl).map((id) => `mpl:${id}`),
    ];
    $('#meta').innerHTML = opts.map((k) => `<option value="${k}" ${k === S.metaKey ? 'selected' : ''}>${esc(metaLabel(k))}</option>`).join('');
    document.querySelectorAll('#side button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.side === S.userSide)));
    const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    const [k, id] = S.metaKey.split(':');
    $('#fresh').textContent = k === 'ranked' ? `Stats ${day(D.ranked[id].updated)} · last ${D.ranked[id].period} days` : `${D.mpl[id].games} games · fetched ${day(D.generated)}`;
    $('#undo').disabled = !S.history.length;
  }

  function renderTeam(side) {
    const el = $(`#team-${side}`);
    el.dataset.side = side;
    const idx = (type) => S.steps.map((st, i) => (st.side === side && st.type === type ? i : -1)).filter((i) => i >= 0);
    const gone = E.taken(S.steps);
    const banSlots = idx('ban').map((i, n) => {
      const st = S.steps[i], h = st.hero;
      const label = h ? `${sideName(side)} ban ${n + 1}: ${H[h].name}. Click to clear` : `${sideName(side)} ban ${n + 1}, empty`;
      return `<button type="button" class="slot ban ${h ? 'filled' : ''} ${i === S.active ? 'is-active' : ''}" data-slot="${i}" aria-label="${esc(label)}" title="${h ? esc(H[h].name) : ''}">${h ? pic(h) : ''}</button>`;
    }).join('');
    const pickSlots = idx('pick').map((i, n) => {
      const h = S.steps[i].hero;
      const active = i === S.active;
      let sub = '', danger = false;
      if (h) {
        // A hard counter the other side can still pick is a warning; otherwise list the open counters.
        const hard = E.openThreats(D, S.steps, h, E.other(side)).filter((t) => t.hard);
        const threats = (D.counters[h] || []).filter((c) => !gone.has(c.slug)).slice(0, 2).map((c) => H[c.slug].name);
        danger = hard.length > 0;
        sub = danger ? `${hard.slice(0, 2).map((t) => H[t.slug].name).join(', ')} still open: hard counter`
          : threats.length ? `Weak to ${threats.join(', ')}` : H[h].lanes.join(' / ');
      }
      const allies = E.picksOf(S.steps, side).filter((o) => o !== h && E.synOf(D, o, h));
      const pairs = allies.length ? `Pairs with ${allies.map((o) => H[o].name).join(', ')}` : '';
      return `<li><button type="button" class="slot pick ${h ? 'filled' : ''} ${active ? 'is-active' : ''}" data-slot="${i}" aria-label="${esc(h ? `${H[h].name}. Click to clear` : `${sideName(side)} pick ${n + 1}, empty`)}">
        ${h ? pic(h) : '<span class="ph"></span>'}
        <span class="who"><b>${h ? esc(H[h].name) : active ? 'Choosing now' : `Pick ${n + 1}`}</b>${sub ? `<small class="${danger ? 'danger' : ''}">${esc(sub)}</small>` : ''}${h && pairs ? `<small class="pairs">${esc(pairs)}</small>` : ''}</span>
      </button></li>`;
    }).join('');
    const open = [...E.openLanes(D, E.picksOf(S.steps, side))];
    const pool = poolOf(side);
    const mine = side === S.userSide;
    const firstPick = S.steps.find((s) => s.type === 'pick').side === side;
    el.innerHTML = `
      <div class="team-head"><h2><span class="dot"></span>${sideName(side)} side</h2>${mine ? '<span class="tag">You</span>' : ''}<span class="order">${firstPick ? 'First pick' : 'Second pick'}</span></div>
      <div><p class="label">Bans</p><div class="bans">${banSlots}</div></div>
      <div><p class="label">Picks</p><ol class="picks">${pickSlots}</ol></div>
      <p class="lanes">${open.length ? `Open lanes: <b>${open.join(', ')}</b>` : 'All five lanes covered'}</p>
      <div class="pool">
        <p class="label">${mine ? 'Heroes you play' : 'Heroes the enemy plays'}</p>
        ${pool.length ? `<div class="chips">${pool.map((s) => `<button type="button" class="chip" data-unpool="${s}" data-side="${side}" aria-label="Remove ${esc(H[s].name)}">${pic(s)}${esc(H[s].name)}${x}</button>`).join('')}</div>`
          : `<p class="empty-note">${mine ? 'Empty: picks lean on meta. Add your best heroes.' : 'Empty: bans follow the meta.'}</p>`}
        <input list="hero-names" data-pool="${side}" id="pool-${side}" placeholder="Add a hero" aria-label="Add a hero to ${mine ? 'your' : "the enemy's"} list">
      </div>`;
  }

  function renderTurn(list) {
    const st = S.steps[S.active];
    const h1 = $('#turn-title'), sub = $('#turn-sub');
    if (!st) {
      h1.innerHTML = 'Draft complete';
      sub.textContent = 'Click any slot to change it, or start a new draft.';
      return;
    }
    const verb = st.type === 'ban' ? 'bans' : 'picks';
    const n = S.steps.slice(0, S.active + 1).filter((s) => s.type === st.type).length;
    const total = S.steps.filter((s) => s.type === st.type).length;
    const next = S.steps[E.nextEmpty(S.steps, S.active + 1)];
    h1.innerHTML = `<span class="dot" style="background:var(--${st.side})"></span>${sideName(st.side)} ${verb}${st.side === S.userSide ? ' · you' : ''}`;
    if (st.round) {
      const each = S.steps.filter((s) => s.round === st.round && s.side === st.side).length;
      const rounds = Math.max(...S.steps.map((s) => s.round || 0));
      sub.textContent = `Ban round ${st.round} of ${rounds} · both teams ban ${each} at once, enter them in any order · ${metaLabel(S.metaKey)}`;
      return;
    }
    sub.textContent = `${st.type === 'ban' ? 'Ban' : 'Pick'} ${n} of ${total}${next && next !== st ? ` · then ${sideName(next.side)} ${next.type === 'ban' ? 'bans' : 'picks'}` : ''} · ${metaLabel(S.metaKey)}`;
  }

  // Meta numbers live on the card's last line; the list carries only draft-specific reasons.
  function whyList(t) {
    const isPick = S.steps[S.active].type === 'pick';
    const items = t.why.filter((w) => w.tone !== 'meta');
    if (!items.length) return '';
    return `<ul class="why">${items.map((w) => `<li class="${w.tone === 'good' || (!isPick && w.tone === 'bad') ? 'good' : 'bad'}">${esc(w.text)}</li>`).join('')}</ul>`;
  }

  function renderSuggest(list) {
    const el = $('#suggest');
    if (S.active < 0) { el.innerHTML = ''; return; }
    const top = list.slice(0, 5);
    const best = Math.max(...top.map((t) => t.score), 0.01);
    const st = S.steps[S.active];
    const open = E.openLanes(D, E.picksOf(S.steps, st.side));
    const laneLine = (slug) => {
      if (st.type === 'ban') return H[slug].lanes.join(' / ');
      const fill = [...H[slug].lanes, ...H[slug].flexLanes].find((l) => open.has(l));
      return fill ? `Fills ${fill}` : H[slug].lanes.join(' / ');
    };
    const metaLine = (m) => [m.wr != null ? `${m.wr.toFixed(1)}% win` : null, m.br != null && m.br >= 1 ? `${m.br.toFixed(0)}% banned` : null].filter(Boolean).join(' · ') || 'Rarely played here';
    el.innerHTML = top.map((t, i) => `
      <button type="button" class="card" data-lock="${t.slug}" aria-label="Lock ${esc(H[t.slug].name)}">
        <span class="card-top">${pic(t.slug)}<span class="card-name"><b>${esc(H[t.slug].name)}</b><small>${esc(laneLine(t.slug))}</small></span></span>
        <span class="fit" title="Fit, relative to the top suggestion"><i style="width:${Math.max(6, (t.score / best) * 100).toFixed(0)}%"></i></span>
        ${whyList(t)}
        <span class="key">${esc(metaLine(t.meta))}${i === 0 ? ' · Enter' : ''}</span>
      </button>`).join('');
  }

  function renderGrid(list) {
    const gone = S.active < 0 ? E.taken(S.steps) : E.blocked(S.steps, S.active);
    const top = new Set(list.slice(0, 5).map((t) => t.slug));
    const q = S.query.trim().toLowerCase();
    const shown = slugs.filter((s) => (S.role === 'All' || H[s].roles.includes(S.role)) && (!q || H[s].name.toLowerCase().includes(q)));
    $('#grid').innerHTML = shown.length ? shown.map((s) => {
      const st = S.steps.find((x) => x.hero === s);
      const state = st ? ` (${sideName(st.side)} ${st.type})` : '';
      return `<button type="button" class="tile ${top.has(s) ? 'top' : ''}" data-lock="${s}" ${gone.has(s) || S.active < 0 ? 'disabled' : ''} title="${esc(H[s].name + state)}" aria-label="${esc(H[s].name + state)}">${pic(s)}<span>${esc(H[s].name)}</span></button>`;
    }).join('') : `<p class="none">No hero matches “${esc(S.query)}”.</p>`;
  }

  function render() {
    const focusId = document.activeElement?.id;
    if (S.active >= 0 && S.steps[S.active]?.hero) S.active = E.nextEmpty(S.steps, S.active);
    const list = suggestions();
    renderBar();
    renderTeam('blue');
    renderTeam('red');
    renderTurn(list);
    renderSuggest(list);
    renderGrid(list);
    if (focusId && focusId.startsWith('pool-')) document.getElementById(focusId)?.focus();
    save();
  }

  // ---------- static bits ----------
  const roles = ['All', 'Tank', 'Fighter', 'Assassin', 'Mage', 'Marksman', 'Support'];
  $('#roles').innerHTML = roles.map((r) => `<button type="button" role="radio" data-role="${r}">${r}</button>`).join('');
  const syncRoles = () => document.querySelectorAll('#roles button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.role === S.role)));
  $('#hero-names').innerHTML = slugs.map((s) => `<option value="${esc(H[s].name)}">`).join('');
  $('#foot').innerHTML = `Hero stats, counters and MPL numbers from <a href="https://mlbbhub.com" target="_blank" rel="noopener">mlbbhub.com</a>, fetched ${new Date(D.generated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}. Hero portraits © Moonton.`;

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.lock) lock(t.dataset.lock);
    else if (t.dataset.slot) selectSlot(+t.dataset.slot);
    else if (t.dataset.format) {
      if (t.dataset.format === S.format) return;
      if (S.history.length && !confirm('Switching format clears this draft. Continue?')) return;
      newDraft(t.dataset.format);
      S.metaKey = E.FORMATS[S.format].meta;
      render();
    } else if (t.dataset.side && t.closest('#side')) { S.userSide = t.dataset.side; render(); }
    else if (t.dataset.unpool) { const p = poolOf(t.dataset.side); p.splice(p.indexOf(t.dataset.unpool), 1); render(); }
    else if (t.dataset.role) { S.role = t.dataset.role; syncRoles(); renderGrid(suggestions()); save(); }
    else if (t.id === 'undo') undo();
    else if (t.id === 'reset') newDraft();
  });

  $('#meta').addEventListener('change', (e) => { S.metaKey = e.target.value; render(); });

  // Pool inputs: commit when the text matches a hero name (datalist pick or full typing).
  board.addEventListener('input', (e) => {
    const side = e.target.dataset.pool;
    if (!side) return;
    const slug = bySlugName[e.target.value.trim().toLowerCase()];
    if (!slug) return;
    const p = poolOf(side);
    if (!p.includes(slug)) p.push(slug);
    e.target.value = '';
    render();
  });

  $('#search').addEventListener('input', (e) => { S.query = e.target.value; renderGrid(suggestions()); });

  document.addEventListener('keydown', (e) => {
    const inField = e.target instanceof Element && e.target.matches('input, select, textarea');
    // Ctrl+Z undoes the draft unless the user is editing text (an empty search box counts as not editing).
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && (!inField || (e.target.id === 'search' && !e.target.value))) { e.preventDefault(); undo(); return; }
    if (e.target.id === 'search' && e.key === 'Escape') { e.target.value = ''; S.query = ''; renderGrid(suggestions()); return; }
    if (e.key === 'Enter' && (e.target.id === 'search' || !inField) && !(e.target instanceof Element && e.target.closest('button'))) {
      const first = S.query.trim() ? $('#grid .tile:not(:disabled)') : $('#suggest .card');
      if (first) { e.preventDefault(); lock(first.dataset.lock); }
      return;
    }
    // Type anywhere to search: the game is on the other screen, so the hands are on the keyboard.
    if (!inField && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && /[a-z0-9 .'-]/i.test(e.key)) $('#search').focus();
  });

  syncRoles();
  render();
})();
