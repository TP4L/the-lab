/* Shared helpers for THE LAB coaching tools. No network calls. */
(function () {
  const PAGES = [
    ['./', 'Decision engine'],
    ['decision-index.html', 'Decision index'],
    ['catalogue.html', 'Catalogue'],
    ['session-builder.html', 'Session builder'],
    ['record.html', 'Record'],
    ['field-cards.html', 'Field cards'],
    ['school.html', 'School'],
    ['method.html', 'Method'],
  ];

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      n.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return n;
  }

  function nav() {
    const here = location.pathname.split('/').pop() || './';
    const bar = el('nav', { class: 'labnav', 'aria-label': 'THE LAB tools' },
      el('a', { class: 'brand', href: './', text: 'THE LAB' }));
    for (const [href, label] of PAGES.slice(1)) {
      bar.append(el('a', { href, text: label, 'aria-current': href === here ? 'page' : null }));
    }
    const slot = document.getElementById('nav');
    if (slot) slot.replaceWith(bar);
  }

  // Look up an activity by ID: N### in the coaching library, G## in games and drills.
  let actIndex = null;
  function activity(id) {
    const c = window.LAB_CATALOGUE;
    if (!c) return null;
    if (!actIndex) {
      actIndex = new Map();
      c.names.forEach(x => actIndex.set(x.id, { ...x, kind: 'name', path: c.paths.names }));
      c.drills.forEach(x => actIndex.set(x.id, { ...x, kind: 'drill', path: c.paths.drills }));
    }
    return actIndex.get(id) || null;
  }

  function activityLine(id) {
    const a = activity(id);
    if (!a) return el('div', { class: 'act', text: id });
    const detail = a.kind === 'drill' ? [a.setup, a.how].filter(Boolean).join('. ') : a.use;
    const meta = a.kind === 'drill' ? `${a.type} · ${a.parent}` : `${a.type} · ${a.basis}`;
    return el('div', { class: 'act' },
      el('b', { text: a.name }), ' ',
      el('a', { class: 'tag', href: 'catalogue.html?q=' + encodeURIComponent(a.id), text: a.id }), ' ',
      el('span', { class: 'tag', text: meta }),
      el('p', { class: 'small muted', text: detail }));
  }

  function cites(list) {
    return el('ul', { class: 'cites' },
      list.map(c => el('li', {}, el('b', { text: c.label }), ' · ', c.path, ' · ', c.locator)));
  }

  function situation(id) {
    const d = window.LAB_SITUATIONS;
    return d ? d.situations.find(s => s.id === id) || null : null;
  }

  function matches(haystack, query) {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const h = haystack.toLowerCase();
    return terms.every(t => h.includes(t));
  }

  // Local record store. Everything stays in this browser unless exported.
  const KEY = 'lab.records.v1';
  const store = {
    all() {
      try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; }
    },
    save(list) { localStorage.setItem(KEY, JSON.stringify(list)); },
    add(rec) { const l = store.all(); l.push(rec); store.save(l); return rec; },
    update(id, patch) {
      const l = store.all(); const r = l.find(x => x.id === id);
      if (r) Object.assign(r, patch); store.save(l); return r;
    },
    remove(id) { store.save(store.all().filter(x => x.id !== id)); },
  };

  window.LAB = { el, nav, activity, activityLine, cites, situation, matches, store };
  document.addEventListener('DOMContentLoaded', nav);
})();
