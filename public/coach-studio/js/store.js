// Saved work. IndexedDB on the device; when the page runs as a Claude artifact it also syncs to that page's private database.
import { uid } from './ui.js';
const mem = { items: new Map(), images: new Map(), kv: new Map() };
let idb = null, cloud = null, assets = null, pack = null;
const listeners = new Set();
const urls = new Map();
export const status = { local: false, cloud: false, error: '' };

const open = () => new Promise(res => {
  try {
    const q = indexedDB.open('lab-coach-studio', 1);
    q.onupgradeneeded = () => ['items', 'images', 'kv'].forEach(s => q.result.createObjectStore(s));
    q.onsuccess = () => res(q.result); q.onerror = () => res(null); q.onblocked = () => res(null);
  } catch { res(null); }
});
const tx = (store, mode, fn) => new Promise((ok, no) => {
  const t = idb.transaction(store, mode), q = fn(t.objectStore(store));
  t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('Storage failed'));
});
async function write(store, key, val) {
  mem[store].set(key, val);
  if (idb) await tx(store, 'readwrite', s => s.put(val, key));
}
export async function init() {
  idb = await open();
  if (idb) {
    try {
      for (const s of ['items', 'kv']) {
        const keys = await tx(s, 'readonly', o => o.getAllKeys()), vals = await tx(s, 'readonly', o => o.getAll());
        keys.forEach((k, i) => mem[s].set(k, vals[i]));
      }
      status.local = true;
      navigator.storage?.persist?.().catch(() => {});
    } catch { idb = null; }
  }
}
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => listeners.forEach(f => f());

// ---- items: { id, type, name, updated, data }
export const all = () => [...mem.items.values()].filter(i => !i.deleted).sort((a, b) => b.updated - a.updated);
export const list = type => all().filter(i => i.type === type);
export const get = id => { const i = mem.items.get(id); return i && !i.deleted ? i : null; };
export async function save(item) {
  item.id ||= uid(); item.updated = Date.now();
  const copy = JSON.parse(JSON.stringify(item));
  await write('items', item.id, copy); changed(); pushItem(copy);
  return item;
}
export async function remove(id) {
  const t = { id, deleted: true, updated: Date.now(), type: 'gone', name: '' };
  await write('items', id, t); changed(); pushItem(t);
}

// ---- images: refs are "pack:<key>", "brand:<file>" or "img:<id>"
export async function addImage(blob) {
  const id = uid(); await write('images', id, blob); pushImage(id, blob);
  return 'img:' + id;
}
async function blobOf(id) {
  if (mem.images.has(id)) return mem.images.get(id);
  let b = idb && await tx('images', 'readonly', s => s.get(id)).catch(() => null);
  if (!b && cloud) {
    const snap = await cloud.doc('images/' + id).get().catch(() => null);
    const asset = snap?.exists && snap.data().asset;
    if (asset) { b = await fetch('/_blob/' + asset).then(r => r.ok ? r.blob() : null).catch(() => null); if (b) await write('images', id, b).catch(() => {}); }
  }
  if (b) mem.images.set(id, b);
  return b;
}
export async function imageFor(ref) {
  if (urls.has(ref)) return urls.get(ref);
  const [kind, key] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  let b = null;
  if (kind === 'pack') b = pack?.photos?.[key] && dataBlob(pack.photos[key]);
  else if (kind === 'brand') b = await fetch('brand/' + key).then(r => r.ok ? r.blob() : null).catch(() => null);
  else if (kind === 'img') b = await blobOf(key);
  if (!b) return null;
  const u = URL.createObjectURL(b); urls.set(ref, u); return u;
}
function dataBlob(d) {
  const [, type, b64] = d.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.*)$/s) || [];
  if (!type) return null;
  return new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type });
}
const toData = blob => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });

// ---- settings and content pack
export const setting = (k, d) => mem.kv.has(k) ? mem.kv.get(k) : d;
export const setSetting = (k, v) => write('kv', k, v);
export async function loadPack() {
  pack = setting('pack', null);
  if (!pack?.fixit) { // a pack saved before Fix it existed picks it up from the hosted copy
    const hosted = await fetch('content/lab-pack.json').then(r => r.ok ? r.json() : null).catch(() => null);
    pack = pack ? { ...pack, ...(hosted?.fixit && { fixit: hosted.fixit }) } : hosted;
  }
  return pack;
}
export const packByline = () => pack?.byline || 'PICKLEBALL COACHING';
export async function setPack(p) { pack = p; for (const k of [...urls.keys()]) if (k.startsWith('pack:')) urls.delete(k); await setSetting('pack', p); }

// ---- backup
export async function backup() {
  const items = all(), images = {};
  const refs = new Set(JSON.stringify(items).match(/img:[a-z0-9]+/g) || []);
  for (const r of refs) { const b = await blobOf(r.slice(4)); if (b) images[r.slice(4)] = await toData(b); }
  return new Blob([JSON.stringify({ kind: 'lab-backup', version: 1, made: new Date().toISOString(), items, images })], { type: 'application/json' });
}
const TYPES = ['board', 'still', 'sheet', 'deck', 'guide', 'session'];
export async function restore(b) {
  let n = 0;
  for (const [id, d] of Object.entries(b.images || {})) if (/^[a-z0-9]+$/.test(id)) { const blob = dataBlob(d); if (blob) { await write('images', id, blob); pushImage(id, blob); } }
  for (const i of b.items || []) {
    if (!i || !/^[a-z0-9]+$/.test(i.id) || !TYPES.includes(i.type) || typeof i.data !== 'object') continue;
    const mine = mem.items.get(i.id);
    if (mine && !mine.deleted && mine.updated >= i.updated) continue;
    const it = { ...i, updated: mine?.deleted ? Date.now() : i.updated };
    await write('items', i.id, it); pushItem(it); n++;
  }
  changed(); return n;
}

// ---- cloud (Claude artifact only). One document per item; the newest edit wins.
const busy = new Map();
function pushItem(item) {
  if (!cloud) return;
  busy.set(item.id, item);
  if (pushItem.on) return;
  pushItem.on = true;
  (async () => {
    while (busy.size) {
      const [id, it] = busy.entries().next().value; busy.delete(id);
      try { await cloud.doc('items/' + id).set({ updated: it.updated, json: JSON.stringify(it) }); status.error = ''; }
      catch (e) { status.error = e?.message || 'Sync failed'; }
    }
    pushItem.on = false;
  })();
}
async function pushImage(id, blob) {
  if (!cloud || !assets) return;
  try { const a = await assets.upload(blob); await cloud.doc('images/' + id).set({ asset: a.id }); }
  catch (e) { status.error = e?.message || 'Image sync failed'; }
}
export async function connect(db, as) {
  if (!db) return;
  cloud = db; assets = as; let first = true;
  db.collection('items').onSnapshot(async snap => {
    const seen = new Set();
    for (const d of snap.docs) {
      const { updated, json } = d.data(); seen.add(d.id);
      const mine = mem.items.get(d.id);
      if (!mine || mine.updated < updated) { try { await write('items', d.id, JSON.parse(json)); } catch { /* unreadable row */ } }
      else if (first && mine.updated > updated) pushItem(mine);
    }
    if (first && !snap.metadata?.fromCache) {
      first = false; status.cloud = true;
      for (const i of mem.items.values()) if (!seen.has(i.id)) {
        pushItem(i);
        for (const r of new Set(JSON.stringify(i).match(/img:[a-z0-9]+/g) || [])) { const b = await blobOf(r.slice(4)); if (b) pushImage(r.slice(4), b); }
      }
    }
    changed();
  }, e => { status.error = e?.message || 'Sync unavailable'; });
}
