// Small DOM toolkit: elements, icons, dialogs, files.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
}
export const put = (el, ...kids) => { el.replaceChildren(); add(el, kids); return el; };

const ICON = {
  home: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z', book: 'M4 5h7v14H4zM13 5h7v14h-7z',
  board: 'M4 3h16v18H4zM4 12h16M12 3v5M12 16v5', freeze: 'M3 6h18v12H3zM10 9v6M14 9v6',
  fix: 'M4 4h16v12h-9l-5 4v-4H4zM12 7v4M12 13v.5',
  calls: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h4', cards: 'M3 7h13v13H3zM7 7V4h14v13h-5',
  studio: 'M4 20l4-1L20 7l-3-3L5 16zM14 7l3 3', session: 'M12 7v5l4 2M12 3a9 9 0 1 0 .01 0',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  play: 'M7 4v16l13-8z', pause: 'M8 5v14M16 5v14', undo: 'M9 7H15a5 5 0 0 1 0 10H8M9 7l3-3M9 7l3 3',
  redo: 'M15 7H9a5 5 0 0 0 0 10h7M15 7l-3-3M15 7l-3 3', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  save: 'M12 4v11M7 11l5 5 5-5M4 20h16', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6',
  copy: 'M8 8h12v12H8zM4 16V4h12', gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6', check: 'M5 13l5 5L20 7',
  shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3', image: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 4',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICON[name] || ''); s.append(p);
  return s;
}
export const btn = (label, onclick, { ic, kind = '', title, disabled, pressed } = {}) =>
  h('button', { type: 'button', class: `btn ${kind}`, onclick, disabled, title: title || null,
    'aria-label': label ? null : title, 'aria-pressed': pressed == null ? null : String(pressed) }, ic && icon(ic), label);

export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));
}
export const text = (value, oninput, props = {}) =>
  h('input', { type: 'text', value: value ?? '', oninput: e => oninput(e.target.value), ...props });
export const area = (value, oninput, props = {}) =>
  h('textarea', { rows: 4, value: value ?? '', oninput: e => oninput(e.target.value), ...props });
export function select(value, options, onchange, props = {}) {
  const el = h('select', { onchange: e => onchange(e.target.value), ...props },
    options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: String(v) }, l); }));
  el.value = String(value);
  return el;
}
export const check = (label, value, onchange) =>
  h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!value, onchange: e => onchange(e.target.checked) }), label);
export function seg(value, options, onpick, label) {
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const draw = v => put(box, options.map(([id, l]) =>
    h('button', { type: 'button', 'aria-pressed': String(id === v), onclick: () => { draw(id); onpick(id); } }, l)));
  draw(value);
  return box;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600);
}

/** Open a dialog. body(close) returns nodes. Resolves with whatever close() is given. */
export function dialog(title, body, { wide } = {}) {
  return new Promise(resolve => {
    const d = h('dialog', { class: wide ? 'wide' : '' });
    const close = v => { d.close(); d.remove(); resolve(v); };
    d.addEventListener('cancel', e => { e.preventDefault(); close(); });
    d.addEventListener('click', e => { if (e.target === d) close(); });
    d.append(h('div', { class: 'dlg' }, h('header', {}, h('h2', {}, title), btn('', () => close(), { ic: 'x', title: 'Close', kind: 'quiet' })),
      h('div', { class: 'dlg-body' }, body(close))));
    document.body.append(d); d.showModal();
  });
}
export const confirmBox = (title, message, ok = 'Delete') => dialog(title, close => [h('p', {}, message),
  h('div', { class: 'row end' }, btn('Cancel', () => close(false)), btn(ok, () => close(true), { kind: 'hot' }))]);
export const promptBox = (title, label, value = '', ok = 'Save') => dialog(title, close => {
  const i = h('input', { type: 'text', value });
  return h('form', { onsubmit: e => { e.preventDefault(); close(i.value.trim()); } }, field(label, i),
    h('div', { class: 'row end' }, h('button', { class: 'btn hot', type: 'submit' }, ok)));
});
export const choose = (title, options) => dialog(title, close =>
  h('div', { class: 'choices' }, options.map(([v, l, d]) => h('button', { type: 'button', onclick: () => close(v) }, h('b', {}, l), d && h('span', {}, d)))));

export function pickFile(accept) {
  return new Promise(resolve => {
    const i = h('input', { type: 'file', accept, style: { display: 'none' } });
    i.addEventListener('change', () => { resolve(i.files[0] || null); i.remove(); });
    i.addEventListener('cancel', () => { resolve(null); i.remove(); });
    document.body.append(i); i.click();
  });
}
let saver;
export const setSaver = s => { saver = s; };
export async function download(blob, filename) {
  if (saver) {
    try { await saver.save({ filename, data: blob }); } catch (e) { toast('Not saved: ' + (e?.message || 'the download was declined')); }
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export const slug = s => (s || 'lab').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'lab';
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const debounce = (fn, ms) => { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(...a); }, ms); }; f.flush = () => { if (t) { clearTimeout(t); t = 0; fn(); } }; return f; };
export const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; };
export const clone = v => JSON.parse(JSON.stringify(v));
