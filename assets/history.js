/* Plant history tab: when each plant and unit entered service, its age, capacity, ownership and funding.
   Reads data/unit_history.json (public record) and data/live_units.json (current output). */
(function () {
  const root = document.getElementById('div-history');
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const NOW = new Date().getFullYear();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mw1 = (n) => (n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString('en-US'));
  const fmt = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));
  const state = { sector: 'all', type: 'all', q: '', order: 'old', miles: true };
  let H = null, live = {}, metrics = null, events = null;

  const typeGroup = (u) => (u.type === 'Hydro' ? 'Hydro' : u.type.startsWith('Steam') ? 'Steam' : u.type.startsWith('Cogeneration') ? 'Steam'
    : u.type === 'Combined cycle' ? 'Combined cycle' : u.type === 'Gas turbine' ? 'Gas turbine' : 'Renewable');
  const retired = (u) => /^Retired/.test(u.status);
  const liveMW = (u) => {
    if (!u.live || !u.live.length) return null;
    const v = u.live.map((id) => live[id]).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  const yearLabel = (u) => u.year_note || (u.date && u.date.length > 7 ? new Date(u.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : u.year ?? 'Year not found');
  const srcLinks = (keys) => keys.map((k) => { const s = H.sources[k]; return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>` : ''; }).join('; ');

  function matches(u) {
    if (state.sector !== 'all' && u.sector !== state.sector) return false;
    if (state.type !== 'all' && typeGroup(u) !== state.type) return false;
    if (state.q) { const t = `${u.plant} ${u.unit} ${u.place} ${u.type} ${u.fuel} ${u.owner} ${u.story}`.toLowerCase(); if (!t.includes(state.q)) return false; }
    return true;
  }
  const sortKey = (x) => (x.year == null ? 9999 : x.year) + (x.date ? Number(x.date.slice(5, 7) || 0) / 100 : 0);

  function kpis() {
    const withYear = H.units.filter((u) => u.year && !retired(u));
    const oldest = withYear.reduce((a, b) => (b.year < a.year ? b : a));
    const pub = H.units.filter((u) => u.sector === 'public' && !retired(u)), pri = H.units.filter((u) => u.sector === 'private');
    const mw = (a) => a.reduce((s, u) => s + (u.mw || 0), 0);
    const thermal = withYear.filter((u) => u.sector === 'public' && u.type !== 'Hydro');
    const wAge = thermal.reduce((s, u) => s + (NOW - u.year) * u.mw, 0) / mw(thermal);
    const old50 = withYear.filter((u) => NOW - u.year >= 50), totalYear = mw(withYear);
    const k = [
      ['Oldest still on the grid', `${oldest.year}`, `${oldest.plant}, ${NOW - oldest.year} years old`],
      ['Average age, public fossil fleet', `${Math.round(wAge)} years`, 'Weighted by capacity (MW)'],
      ['Capacity 50+ years old', `${Math.round(100 * mw(old50) / totalYear)}%`, `${fmt(mw(old50))} of ${fmt(totalYear)} MW listed`],
      ['Public vs. private capacity', `${Math.round(100 * mw(pub) / (mw(pub) + mw(pri)))}% public`, `${fmt(mw(pub))} MW public · ${fmt(mw(pri))} MW private`],
    ];
    $('hi-kpis').innerHTML = k.map(([l, v, s]) => `<div class="gx-kpi"><div class="gx-kpi-l">${l}</div><div class="gx-kpi-v">${v}</div><div class="gx-kpi-s">${s}</div></div>`).join('');
  }

  function decades() {
    const d = {};
    for (const u of H.units) {
      if (!u.year || retired(u)) continue;
      const k = Math.floor(u.year / 10) * 10; d[k] = d[k] || { public: 0, private: 0 }; d[k][u.sector] += u.mw || 0;
    }
    const keys = Object.keys(d).map(Number).sort((a, b) => a - b);
    const max = Math.max(...keys.map((k) => d[k].public + d[k].private));
    $('hi-decades').innerHTML = keys.map((k) => {
      const p = d[k].public, r = d[k].private, t = p + r;
      return `<div class="hi-dec"><span class="hi-dec-l">${k}s</span><span class="hi-dec-bar"><span class="pub" style="width:${100 * p / max}%" title="Public ${fmt(p)} MW"></span><span class="pri" style="width:${100 * r / max}%" title="Private ${fmt(r)} MW"></span></span><span class="hi-dec-v">${fmt(t)} MW</span></div>`;
    }).join('');
  }

  /* Units still counted in the fleet that have produced nothing for as long as the event log goes back (about 30 days) */
  function waiting() {
    if (!events || !events.length || !Object.keys(live).length) return { list: [], mw: 0, days: 0 };
    const seen = new Set(events.map((e) => `${e.plant}|${e.unit}`));
    const start = events.reduce((m, e) => (e.detected_at < m ? e.detected_at : m), events[0].detected_at);
    const days = Math.floor((Date.now() - new Date(start)) / 864e5), parts = (H.parts || { mw: {} }).mw, notes = H.waiting || {}, list = [];
    if (days < 14) return { list, mw: 0, days };
    for (const u of H.units) {
      const kept = (u.mw || 0) - (u.out || []).reduce((t, o) => t + o.mw, 0);
      if (kept <= 0.1 || !u.live || !u.live.length) continue;
      const still = u.live.filter((id) => live[id] != null && live[id] < 0.3 && !seen.has(id));
      if (!still.length) continue;
      const mw = still.length === u.live.length ? kept : still.reduce((t, id) => t + (parts[id] || 0), 0);
      if (mw > 0) list.push({ u, mw, ids: still, all: still.length === u.live.length, notes: still.map((id) => notes[id]).filter(Boolean) });
    }
    list.sort((a, b) => b.mw - a.mw);
    return { list, mw: list.reduce((t, x) => t + x.mw, 0), days };
  }

  /* Running total: what entered service minus what left for good, decade by decade */
  function running() {
    const D = {}, dec = (y) => Math.floor(y / 10) * 10, get = (k) => (D[k] = D[k] || { add: [], out: [] });
    for (const u of H.units) {
      if (!u.year) continue;
      get(dec(u.year)).add.push({ u, mw: u.mw || 0, when: u.year });
      for (const o of u.out || []) get(dec(o.year)).out.push({ u, mw: o.mw, when: o.label, why: o.why, y: o.year, src: o.src });
    }
    const first = Math.min(...Object.keys(D).map(Number)), last = dec(NOW), rows = [], tot = { public: 0, private: 0 };
    const sum = (a, s) => a.reduce((t, x) => t + (!s || x.u.sector === s ? x.mw : 0), 0);
    for (let k = first; k <= last; k += 10) {
      const d = get(k);
      for (const s of ['public', 'private']) tot[s] += sum(d.add, s) - sum(d.out, s);
      rows.push({ k, add: d.add, out: d.out, a: sum(d.add), o: sum(d.out), pub: tot.public, pri: tot.private, total: tot.public + tot.private });
    }
    const built = rows.reduce((t, x) => t + x.a, 0), lost = rows.reduce((t, x) => t + x.o, 0), now = rows[rows.length - 1].total;
    const max = Math.max(...rows.map((x) => x.total + x.o)), w = (v) => `width:${(100 * v / max).toFixed(2)}%`;
    const W = waiting(), wOut = { public: 0, private: 0 }; for (const x of W.list) wOut[x.u.sector] += x.mw;
    const name = (x) => `${esc(x.u.plant)}, ${esc(x.u.unit)}`;
    const list = (a, f) => a.length ? `<ul>${a.map(f).join('')}</ul>` : '<p>None</p>';
    const m = (n) => { const r = (metrics || []).find((x) => x.metric_en === n); return r && r.value != null ? { v: r.value, t: r.snapshot } : null; };
    const av = m('Available capacity (MW)'), dem = m('Total generation (MW)');
    const A = H.available || { decades: {}, rows: [] }, about = (r) => (r.est ? '~' : '') + fmt(r.mw);
    const avCell = (k) => {
      if (k === last && av) return `<span class="hi-run-v on"><i>Available </i><span>${fmt(av.v)}<small>right now</small></span></span>`;
      const r = A.rows.find((x) => x.y === A.decades[k] && x.mw);
      return r ? `<span class="hi-run-v on"><i>Available </i><span>${about(r)}<small>${r.day ? esc(r.when.split(',')[0].split(' ')[0]) + ' ' + r.y : 'in ' + r.y}</small></span></span>` : '<span class="hi-run-v" title="No published figure found for this decade">—</span>';
    };
    const bar = (x) => { const c = x.k === last; return `<span class="pub" style="${w(x.pub - (c ? wOut.public : 0))}"></span><span class="pri" style="${w(x.pri - (c ? wOut.private : 0))}"></span>${c && W.mw ? `<span class="wait" style="${w(W.mw)}"></span>` : ''}`; };
    $('hi-running').innerHTML = rows.map((x) => {
      const label = `${x.k}s${x.k === last ? ' so far' : ''}`;
      return `<details class="hi-run"><summary>
        <span class="hi-dec-l">${label}</span>
        <span class="hi-dec-bar">${bar(x)}<span class="lost" style="${w(x.o)}"></span></span>
        <span class="hi-run-a"><i>Added </i>${x.a ? '+' + fmt(x.a) : '0'}</span><span class="hi-run-o${x.o ? ' on' : ''}"><i>Left </i>${x.o ? '−' + fmt(x.o) : '0'}</span>${avCell(x.k)}<span class="hi-run-t"><i>Total </i>${fmt(x.total)}</span></summary>
        <div class="hi-run-body"><div><h5>Entered service</h5>${list(x.add.slice().sort((a, b) => a.when - b.when), (i) => `<li><b>${i.when}</b> ${name(i)} <span>${mw1(i.mw)} MW</span></li>`)}</div>
        <div><h5>Left and never came back</h5>${list(x.out.slice().sort((a, b) => a.y - b.y), (i) => `<li><b>${esc(i.when)}</b> ${name(i)} <span>${mw1(i.mw)} MW</span><small>${esc(i.why)} Source: ${srcLinks(i.src)}</small></li>`)}</div></div></details>`;
    }).join('');
    const pts = rows.map((x, i) => {
      const r = x.k === last ? av && { mw: av.v } : A.rows.find((q) => q.y === A.decades[x.k] && q.mw);
      return r ? { i, mw: r.mw } : null;
    }).filter(Boolean);
    trendLine($('hi-running'), pts, max);
    const at = av ? new Date(av.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Puerto_Rico' }) : '';
    availability(av, now, at);
    const T = [['Added since ' + Math.min(...H.units.map((u) => u.year || NOW)), built, 'all', 0], ['Left for good', lost, 'lost', now, 1], ['Still in the fleet', now, 'pub', 0]];
    const rest = av ? now - W.mw - av.v : 0;
    if (W.mw) T.push([`Not running for ${W.days}+ days`, W.mw, 'wait', now - W.mw, 1]);
    if (rest > 0) T.push(['Other units off or limited', rest, 'rest', now - W.mw - rest, 1]);
    if (av) T.push(['Available now', av.v, 'av', 0]);
    if (dem) T.push(['Demand now', dem.v, 'dem', 0]);
    const tm = Math.max(...T.map((x) => x[1]));
    $('hi-today').innerHTML = T.map(([l, v, c, off, minus]) => `<div class="hi-dec hi-now-row"><span class="hi-dec-l">${l}</span><span class="hi-dec-bar"><span class="${c}" style="margin-left:${(100 * off / tm).toFixed(2)}%;width:${(100 * v / tm).toFixed(2)}%"></span></span><span class="hi-dec-v ${minus ? 't-' + c : ''}">${minus ? '−' : ''}${fmt(v)} MW</span></div>`).join('');
    const unitIds = (x) => (x.all ? '' : ` (${x.ids.map((i) => esc(i.split('|')[1])).join(', ')})`);
    $('hi-waiting').innerHTML = W.mw ? `<details class="hi-run hi-wait"><summary><span class="hi-dec-l">Which units are still in the fleet but not running? ${fmt(W.mw)} MW</span></summary><div class="hi-run-body one"><div>${list(W.list, (x) => `<li>${name(x)}${unitIds(x)} <span>${mw1(x.mw)} MW</span>${x.notes.map((n) => `<small>${esc(n.why)} Source: ${srcLinks(n.src)}</small>`).join('')}</li>`)}</div></div></details>` : '';
    const te = H.testing, tmw = te ? te.projects.reduce((t, x) => t + x.mw, 0) : 0;
    $('hi-running-note').innerHTML = (av ? `Of the ${fmt(now)} MW still in the fleet, PREPA reports ${fmt(av.v)} MW (${Math.round(100 * av.v / now)}%) available at ${esc(at)}. ${W.mw ? `Units with ${fmt(W.mw)} MW have shown no output in PREPA's feed for at least ${W.days} days; the feed does not say why, and a few may be on standby. ` : ''}The remainder is off, under repair or limited right now, or is solar and wind without sun or wind. ` : '')
      + 'Megawatts are nameplate ratings, which old units often can no longer reach. A unit under repair with an expected return still counts. When no exact date was found, the year is the first in which a public report lists the unit as out. '
      + (te ? `Not counted yet: ${fmt(tmw)} MW of new solar connected to the grid but not confirmed in commercial operation (${te.projects.map((x) => `${esc(x.name)} ${fmt(x.mw)} MW`).join(', ')}). ${srcLinks(te.src)}. ` : '')
      + 'Left out for lack of data: the Isabela and Patillas hydro plants, small diesel sets, private plants from before the public system, and rooftop solar.';
  }

  /* Line over the decade bars, on the same scale, through the available megawatts of each decade */
  function trendLine(box, pts, max) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'hi-trend'); svg.setAttribute('aria-hidden', 'true'); box.append(svg);
    const rowsEl = box.querySelectorAll('.hi-run');
    const draw = () => {
      const o = box.getBoundingClientRect(); if (!o.width) return;
      const P = pts.map((p) => { const d = rowsEl[p.i], b = d.querySelector('.hi-dec-bar').getBoundingClientRect(); return { x: b.left - o.left + b.width * p.mw / max, y: b.top - o.top + b.height / 2, open: d.open }; });
      let l = ''; for (let i = 1; i < P.length; i++) if (!P[i - 1].open) l += `M${P[i - 1].x.toFixed(1)} ${P[i - 1].y.toFixed(1)}L${P[i].x.toFixed(1)} ${P[i].y.toFixed(1)}`;
      svg.innerHTML = `<path class="halo" d="${l}"/><path d="${l}"/>${P.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"/>`).join('')}`;
    };
    if (box._ro) box._ro.disconnect();
    if (window.ResizeObserver) { box._ro = new ResizeObserver(draw); box._ro.observe(box); }
    draw();
  }

  /* Share of the fleet that could really run, year by year */
  function availability(av, now, at) {
    const A = H.available; if (!A) return;
    const R = A.rows.slice(); if (av) R.push({ y: NOW, when: `${at}, ${NOW} (one reading)`, pct: 100 * av.v / now, mw: av.v, live: true, day: true });
    const a = R[0].y, n = NOW - a + 1, by = {}; for (const r of R) by[r.y] = r;
    const top = R.reduce((m, r) => (r.pct > m.pct ? r : m)), low = R[R.length - 1], label = new Set([R[0], top, low]);
    const tick = (y) => y === a || y === NOW || (y % 5 === 0 && y - a > 2 && NOW - y > 2);
    let h = '';
    for (let y = a; y <= NOW; y++) {
      const r = by[y], t = tick(y) ? `<em>${y}</em>` : '';
      h += r ? `<button type="button" class="hi-av-c${r.day ? ' day' : ''}" data-y="${y}" aria-label="${esc(r.when)}: ${Math.round(r.pct)}% available${r.mw ? `, ${fmt(r.mw)} MW` : ''}"><span class="hi-av-f" style="height:${r.pct.toFixed(1)}%">${label.has(r) ? `<b>${Math.round(r.pct)}%</b>` : ''}</span>${t}</button>` : `<span class="hi-av-c none">${t}</span>`;
    }
    const el = $('hi-avail'), C = Object.values(by), line = [];
    for (let y = a; y <= NOW; y += 0.25) { let w = 0, v = 0; for (const r of C) { const g = Math.exp(-((r.y - y) ** 2) / 8); w += g; v += g * r.pct; } line.push(`${(y - a + 0.5).toFixed(2)},${(100 - v / w).toFixed(2)}`); }
    const trend = `<svg class="hi-av-line" viewBox="0 0 ${n} 100" preserveAspectRatio="none" aria-hidden="true"><polyline class="halo" points="${line.join(' ')}"/><polyline points="${line.join(' ')}"/></svg>`;
    el.innerHTML = `<div class="hi-av-plot" style="grid-template-columns:repeat(${n},minmax(0,1fr))"><span class="hi-av-g" style="bottom:100%"><u>100%</u></span><span class="hi-av-g" style="bottom:50%"><u>50%</u></span>${h}${trend}<div class="hi-av-tip" hidden></div></div>`;
    const plot = el.firstChild, tip = plot.lastChild;
    const show = (c) => {
      const r = by[c.dataset.y]; tip.innerHTML = `<b>${Math.round(r.pct)}% available</b><span>${esc(r.when)}</span>${r.mw ? `<span>${r.est ? 'About ' : ''}${fmt(r.mw)} MW</span>` : ''}`;
      tip.hidden = false; const x = c.offsetLeft + c.offsetWidth / 2, half = tip.offsetWidth / 2;
      tip.style.left = Math.max(half, Math.min(plot.clientWidth - half, x)) + 'px';
    };
    plot.querySelectorAll('button').forEach((c) => { c.onpointerenter = c.onfocus = c.onclick = () => show(c); c.onblur = () => { tip.hidden = true; }; });
    plot.onpointerleave = () => { tip.hidden = true; };
    $('hi-avail-table').innerHTML = `<details class="hi-run hi-av-d"><summary><span class="hi-dec-l">See every figure and its source</span></summary><div class="hi-av-scroll"><table><thead><tr><th>Period</th><th>Available</th><th>MW</th><th>Source</th></tr></thead><tbody>${R.slice().reverse().map((r) => `<tr><td>${esc(r.when)}</td><td>${Math.round(r.pct)}%</td><td>${r.mw ? (r.est ? '~' : '') + fmt(r.mw) : '—'}</td><td>${r.live ? 'PREPA live feed' : srcLinks(r.src)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div></details><p class="gx-note hi-av-src"><b>Sources:</b> ${srcLinks([...new Set(A.rows.flatMap((r) => r.src))])}; PREPA live feed for the current reading.</p>`;
  }

  function timeline() {
    const items = H.units.filter(matches).map((u) => ({ ...u, k: 'unit' }));
    if (state.miles && state.sector === 'all' && state.type === 'all' && !state.q) items.push(...H.milestones.map((m) => ({ ...m, k: 'mile' })));
    items.sort((a, b) => sortKey(a) - sortKey(b) || (a.k === 'mile' ? -1 : 1));
    if (state.order === 'new') { const nul = items.filter((x) => x.year == null); const rest = items.filter((x) => x.year != null).reverse(); items.length = 0; items.push(...rest, ...nul); }
    let dec = null, html = '';
    for (const x of items) {
      const dk = x.year == null ? 'Year not found' : `${Math.floor(x.year / 10) * 10}s`;
      if (dk !== dec) { html += `<li class="hi-decade" aria-hidden="false"><span>${dk}</span></li>`; dec = dk; }
      if (x.k === 'mile') {
        html += `<li class="hi-item mile"><div class="hi-year">${x.year}</div><div class="hi-body"><h4>${esc(x.title)}</h4><p>${esc(x.text)}</p><p class="hi-src">Source: ${srcLinks(x.src)}</p></div></li>`;
        continue;
      }
      const lm = liveMW(x), age = x.year && !retired(x) ? NOW - x.year : null;
      const left = (x.out || []).map((o) => `<span class="hi-tag left">${mw1(o.mw)} MW left service: ${esc(o.label)}</span>`).join('');
      const now = lm == null ? '' : lm >= 1 ? `<span class="hi-now on">Generating ${fmt(lm)} MW now</span>` : '<span class="hi-now off">Off now</span>';
      html += `<li class="hi-item ${x.sector}${retired(x) ? ' retired' : ''}">
        <div class="hi-year">${esc(yearLabel(x))}${age != null ? `<small>${age} years old</small>` : ''}</div>
        <div class="hi-body">
          <div class="hi-tags"><span class="hi-tag ${x.sector}">${x.sector === 'public' ? 'Public' : 'Private'}</span><span class="hi-tag">${esc(x.type)}</span><span class="hi-tag">${esc(x.fuel)}</span>${left}${now}</div>
          <h4>${esc(x.plant)} <span>· ${esc(x.unit)}</span></h4>
          <p class="hi-meta"><b>${fmt(x.mw)} MW</b>${x.mw_note ? ` (${esc(x.mw_note)})` : ''} · ${esc(x.place)} · ${esc(x.status)}</p>
          <p>${esc(x.story)}</p>
          <dl class="hi-dl"><div><dt>Owner</dt><dd>${esc(x.owner)}</dd></div><div><dt>Operator</dt><dd>${esc(x.operator)}</dd></div><div><dt>Where the money came from</dt><dd>${esc(x.funding)}</dd></div></dl>
          <p class="hi-src">Source: ${srcLinks(x.src)}${x.live_note ? ` · <i>${esc(x.live_note)}</i>` : ''}</p>
        </div></li>`;
    }
    $('hi-timeline').innerHTML = html || '<li class="gx-note">No plants match these filters.</li>';
    $('hi-count').textContent = `${items.filter((x) => x.k === 'unit').length} of ${H.units.length} plants and units`;
  }

  function table() {
    const rows = H.units.filter(matches).slice().sort((a, b) => sortKey(a) - sortKey(b));
    if (state.order === 'new') rows.reverse();
    $('hi-table').querySelector('tbody').innerHTML = rows.map((u) => {
      const lm = liveMW(u);
      return `<tr class="${retired(u) ? 'hi-ret' : ''}"><td>${esc(yearLabel(u))}</td><td class="num">${u.year && !retired(u) ? NOW - u.year : '—'}</td><td>${esc(u.plant)}</td><td>${esc(u.unit)}</td><td class="num">${fmt(u.mw)}</td><td>${esc(u.type)}</td><td>${esc(u.fuel)}</td><td><span class="hi-tag ${u.sector}">${u.sector === 'public' ? 'Public' : 'Private'}</span></td><td>${esc(u.status)}</td><td class="num">${lm == null ? '—' : fmt(lm)}</td></tr>`;
    }).join('');
  }

  function sources() {
    $('hi-sources').innerHTML = Object.values(H.sources).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></li>`).join('');
  }

  function render() { timeline(); table(); }

  function seg(id, key) {
    const el = $(id);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      state[key] = b.dataset.v; render();
    });
  }

  async function load() {
    try {
      const [h, lu, me, ev] = await Promise.all([
        fetch('data/unit_history.json', { cache: 'no-cache' }).then((r) => r.json()),
        fetch('data/live_units.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => []),
        fetch('data/live_metrics.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null),
        fetch('data/unit_events.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => null),
      ]);
      H = h; metrics = me; events = ev; live = {}; for (const u of lu) live[u.unit_id] = u.mw;
      kpis(); decades(); running(); sources(); render();
    } catch (e) {
      console.error('history', e);
      $('hi-timeline').innerHTML = '<li class="gx-note">Could not load the plant history file.</li>';
    }
  }

  seg('hi-sector', 'sector'); seg('hi-type', 'type'); seg('hi-order', 'order');
  $('hi-q').addEventListener('input', (e) => { state.q = e.target.value.trim().toLowerCase(); render(); });
  $('hi-miles').addEventListener('change', (e) => { state.miles = e.target.checked; render(); });
  load();
  setInterval(() => fetch('data/live_units.json', { cache: 'no-cache' }).then((r) => r.json()).then((lu) => { for (const u of lu) live[u.unit_id] = u.mw; if (H) render(); }).catch(() => {}), 5 * 60 * 1000);
})();
