/* Divisions router: shows the introduction or one division at a time, driven by the URL hash.
   Only toggles visibility; every element, data file and the saved browser history stay as they are. */
(function () {
  const divs = Array.from(document.querySelectorAll('.division'));
  const tabs = Array.from(document.querySelectorAll('#div-tabs a'));
  const ids = divs.map((d) => d.dataset.div);
  let current = null;

  // Find which division a hash belongs to: a division name (#reliability) or any element inside one (#frequency, old links).
  function resolve(hash) {
    const h = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!h || h === 'home') return { div: 'home', target: null };
    if (ids.includes(h)) return { div: h, target: null };
    const el = document.getElementById(h);
    const box = el && el.closest('.division');
    if (box) return { div: box.dataset.div, target: el };
    return { div: 'home', target: null };
  }

  // Subsections inside a division (Plant history: Timeline, Capacity). A link to anything inside one opens it.
  // Returns where to scroll: the bar of subsections when the link is the subsection itself.
  function subsection(name, target) {
    const box = divs.find((d) => d.dataset.div === name), panels = box ? Array.from(box.querySelectorAll('.sub-panel')) : [];
    if (!panels.length) return target;
    const inside = target && target.closest('.sub-panel');
    const open = inside || (target ? panels.find((p) => !p.hidden) : null) || panels[0];
    for (const p of panels) p.hidden = p !== open;
    const bar = box.querySelector('.sub-tabs');
    for (const a of bar.querySelectorAll('a')) { if (a.dataset.sub === open.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
    return target && target === open ? bar : target;
  }

  function show(name, target) {
    const changed = name !== current;
    current = name;
    for (const d of divs) d.hidden = d.dataset.div !== name;
    const top = changed || (!target && !!document.querySelector('#div-' + name + ' .sub-panel'));
    target = subsection(name, target);
    // Mark the open subsection in the menu under its tab.
    const sub = document.querySelector('#div-' + name + ' .sub-panel:not([hidden])');
    for (const a of document.querySelectorAll('.nav-menu a')) { if (sub && a.dataset.sub === sub.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
    for (const t of tabs) {
      if (t.dataset.tab === name) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    }
    // Keep the active tab visible in the horizontally scrolling bar (without moving the page).
    const bar = document.getElementById('div-tabs'), tab = tabs.find((t) => t.dataset.tab === name);
    if (bar && tab) {
      const l = tab.offsetLeft - bar.offsetLeft, more = tab.nextElementSibling, r = l + tab.offsetWidth + (more && more.matches('.nav-more') ? more.offsetWidth : 0);
      if (l < bar.scrollLeft) bar.scrollLeft = l - 8;
      else if (r > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = r - bar.clientWidth + 8;
    }
    // Charts size themselves from their box when drawn; redraw now that this division has real width.
    if (changed) window.dispatchEvent(new Event('resize'));
    const place = () => {
      if (target) target.scrollIntoView({ block: 'start' });
      else if (top) window.scrollTo({ top: 0 });
    };
    place();
    // The redraw is debounced (150 ms) and can change heights; place again once it has run.
    clearTimeout(show.t);
    show.t = setTimeout(place, 260);
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  function route() { const r = resolve(location.hash); show(r.div, r.target); }
  window.addEventListener('hashchange', route);
  route();
})();

/* Menu under the History tab. It sits outside the scrolling bar, so the bar cannot cut it off.
   Mouse: opens on hover. Touch and keyboard: the arrow button opens it. */
(function () {
  const btn = document.getElementById('nav-history-btn'), menu = document.getElementById('nav-history');
  if (!btn || !menu) return;
  const link = btn.previousElementSibling, nav = btn.closest('.site-nav'), bar = document.getElementById('div-tabs');
  const items = Array.from(menu.querySelectorAll('a'));
  let timer = null, pinned = false;
  function open(pin) {
    clearTimeout(timer);
    pinned = pinned || pin;
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const n = nav.getBoundingClientRect(), left = link.getBoundingClientRect().left - n.left;
    menu.style.left = Math.max(8, Math.min(left, n.width - menu.offsetWidth - 8)) + 'px';
  }
  function close() {
    clearTimeout(timer);
    pinned = false;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
  for (const el of [link, btn, menu]) {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') open(false); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned) { clearTimeout(timer); timer = setTimeout(close, 200); } });
  }
  btn.addEventListener('click', (e) => {
    if (!menu.hidden && (pinned || e.detail === 0)) return close();
    open(true);
    if (e.detail === 0) items[0].focus(); // opened from the keyboard
  });
  link.addEventListener('click', close);
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    const i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { close(); if (i >= 0) btn.focus(); }
    else if (i < 0) return;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus(); }
    else if (e.key === 'Tab' && e.shiftKey && i === 0) { e.preventDefault(); close(); btn.focus(); }
    else if (e.key === 'Tab' && !e.shiftKey && i === items.length - 1) { btn.focus(); close(); } // then Tab moves on to the next tab
  });
  bar.addEventListener('scroll', close);
  window.addEventListener('resize', close);
  window.addEventListener('hashchange', close);
})();

/* Glossary search: hides terms (and empty groups) that do not match. */
(function () {
  const q = document.getElementById('gl-q');
  if (!q) return;
  const items = Array.from(document.querySelectorAll('.gl-item'));
  const groups = Array.from(document.querySelectorAll('.gl-group'));
  const count = document.getElementById('gl-count'), empty = document.getElementById('gl-empty');
  function run() {
    const s = q.value.trim().toLowerCase();
    let n = 0;
    for (const it of items) { const hit = !s || it.textContent.toLowerCase().includes(s); it.hidden = !hit; if (hit) n++; }
    for (const g of groups) g.hidden = !g.querySelector('.gl-item:not([hidden])');
    count.textContent = s ? `${n} of ${items.length} terms` : `${items.length} terms`;
    empty.hidden = n > 0;
  }
  q.addEventListener('input', run);
  run();
})();
