import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { allowed, canUndo, dispatch, replay, view } from '../public/engine.js';
import { memoryStore, pgStore } from './store.mjs';

const sha = v => createHash('sha256').update(String(v)).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const same = (a, b) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const isHost = role => role === 'owner' || role === 'admin';
const INVITABLE = ['blue', 'red', 'admin'];
const ASSETS = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/engine.js': ['engine.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'],
};
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export async function createApp({ store, origin, secret }) {
  await store.init();
  const files = {};
  for (const [path, [name, type]] of Object.entries(ASSETS)) {
    files[path] = [await readFile(new URL(`../public/${name}`, import.meta.url)), type];
  }
  const secure = origin.startsWith('https://') ? '; Secure' : '';
  const cookie = (value, age) => `lab_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure}`;
  const streams = new Set();
  const attempts = new Map();

  function send(res, status, data, headers = {}) {
    res.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers,
    });
    res.end(JSON.stringify(data));
  }

  // Render appends the real client address as the last X-Forwarded-For entry.
  function limited(req) {
    const key = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
    const now = Date.now();
    if (attempts.size > 5000) attempts.clear();
    let a = attempts.get(key);
    if (!a || now > a.until) attempts.set(key, a = { n: 0, until: now + 60e3 });
    return ++a.n > 20;
  }

  async function body(req) {
    const parts = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > 600e3) throw new Error('Request too large.');
      parts.push(part);
    }
    return JSON.parse(Buffer.concat(parts).toString() || '{}');
  }

  const sessionToken = req => /(?:^|;\s*)lab_session=([^;]+)/.exec(req.headers.cookie || '')?.[1];

  async function roleOf(req, doc) {
    const token = sessionToken(req);
    if (!token) return null;
    const s = await store.getSession(sha(token));
    if (!s) return null;
    return s.role === 'owner' || s.gen === doc.gen[s.role] ? s.role : null;
  }

  async function signIn(res, role, gen) {
    const token = newToken();
    await store.addSession(sha(token), role, gen);
    send(res, 200, { ok: true }, { 'Set-Cookie': cookie(token, 43200) });
  }

  function payload(doc, rev, role, state = replay(doc.events)) {
    return { rev, role, now: Date.now(), state: view(state, role), canUndo: isHost(role) && canUndo(doc.events) };
  }

  function broadcast(rev) {
    for (const res of streams) res.write(`data: ${rev}\n\n`);
  }

  async function handleAction(res, role, input) {
    const { action, rev: seenRev, id } = input;
    if (!action || typeof action.type !== 'string') return send(res, 400, { error: 'Missing action.' });
    if (!allowed(role, action)) return send(res, 403, { error: 'Your role cannot do that.' });
    for (let tries = 0; tries < 4; tries++) {
      const { doc, rev } = await store.read();
      // A retry after a dropped response must not score the same rally twice.
      if (id && doc.seen.includes(id)) return send(res, 200, payload(doc, rev, role));
      // Scorers must be acting on the current score. Captains only touch their own team.
      if (isHost(role) && seenRev !== rev) return send(res, 409, { error: 'Another device updated the match. Check the score and try again.' });
      let events, state;
      try {
        // Taps saved up while a scorer was offline keep the time they were made.
        const now = Date.now(), earliest = Math.max(doc.events.at(-1)?.at || 0, now - 6 * 3600e3);
        const stamped = { ...action, at: Number.isFinite(action.at) ? Math.min(now, Math.max(action.at, earliest)) : now };
        [events, state] = dispatch(doc.events, stamped);
      } catch (err) {
        return send(res, 400, { error: err.message });
      }
      const next = { ...doc, events, seen: id ? [...doc.seen.slice(-40), String(id).slice(0, 40)] : doc.seen };
      if (await store.write(next, rev)) {
        broadcast(rev + 1);
        return send(res, 200, payload(next, rev + 1, role, state));
      }
    }
    return send(res, 409, { error: 'The match is busy. Try again.' });
  }

  async function handle(req, res) {
    const path = new URL(req.url, origin).pathname;
    if (req.method === 'GET') {
      if (files[path]) {
        const [content, type] = files[path];
        res.writeHead(200, {
          'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP,
          'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        });
        return res.end(content);
      }
      if (path === '/health') { await store.ping(); return send(res, 200, { ok: true }); }
    } else if (req.method === 'POST') {
      if (req.headers.origin !== origin) return send(res, 403, { error: 'Invalid request origin.' });
    } else {
      return send(res, 405, { error: 'Method not allowed.' });
    }

    if (path === '/api/login' && req.method === 'POST') {
      if (limited(req)) return send(res, 429, { error: 'Too many attempts. Wait a minute.' });
      const { code, invite } = await body(req);
      if (invite) {
        const grant = await store.takeGrant(sha(invite));
        const { doc } = await store.read();
        if (!grant || grant.gen !== doc.gen[grant.role]) return send(res, 403, { error: 'This invite has expired, been used, or been revoked.' });
        return signIn(res, grant.role, grant.gen);
      }
      if (!code || !same(code, secret)) return send(res, 403, { error: 'That host code is not right.' });
      return signIn(res, 'owner', 0);
    }

    const { doc, rev } = await store.read();
    const role = await roleOf(req, doc);
    const audience = role || (replay(doc.events).public ? 'public' : null);

    if (path === '/api/match' && req.method === 'GET') {
      return audience ? send(res, 200, payload(doc, rev, audience)) : send(res, 401, { error: 'Sign in to see this match.' });
    }
    if (path === '/api/stream' && req.method === 'GET') {
      if (!audience) return send(res, 401, { error: 'Sign in to see this match.' });
      if (streams.size >= 300) return send(res, 503, { error: 'Too many viewers. Refresh to check the score.' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`retry: 3000\ndata: ${rev}\n\n`);
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }
    if (!role) return send(res, 401, { error: 'Sign in to continue.' });
    if (req.method !== 'POST') return send(res, 404, { error: 'Not found.' });

    if (path === '/api/logout') {
      await store.dropSession(sha(sessionToken(req)));
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
    }
    if (path === '/api/action') return handleAction(res, role, await body(req));

    if (path === '/api/invite' || path === '/api/revoke') {
      if (role !== 'owner') return send(res, 403, { error: 'Only the owner manages invites.' });
      const { role: target } = await body(req);
      if (!INVITABLE.includes(target)) return send(res, 400, { error: 'Unknown role.' });
      if (path === '/api/revoke') {
        if (!await store.write({ ...doc, gen: { ...doc.gen, [target]: doc.gen[target] + 1 } }, rev)) {
          return send(res, 409, { error: 'The match changed. Try again.' });
        }
        broadcast(rev + 1);
        return send(res, 200, { ok: true });
      }
      const token = newToken();
      await store.addGrant(sha(token), target, doc.gen[target]);
      return send(res, 200, { url: `${origin}/#invite=${token}` });
    }
    if (path === '/api/backup' || path === '/api/restore') {
      if (!isHost(role)) return send(res, 403, { error: 'Hosts only.' });
      const input = await body(req);
      if (path === '/api/backup') return send(res, 200, { type: 'lab-match-v2', events: doc.events });
      let next;
      try {
        if (input.type !== 'lab-match-v2' || !Array.isArray(input.events) || input.events.length > 4000) throw new Error();
        replay(input.events);
        next = { ...doc, events: input.events };
      } catch {
        return send(res, 400, { error: 'That file is not a valid match backup.' });
      }
      if (!await store.write(next, rev)) return send(res, 409, { error: 'The match changed. Try again.' });
      broadcast(rev + 1);
      return send(res, 200, payload(next, rev + 1, role));
    }
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => {
      console.error('Request failed:', err.message);
      if (!res.headersSent) send(res, 500, { error: 'Something went wrong on the server.' });
    });
  });
  const beat = setInterval(() => { for (const res of streams) res.write(': ping\n\n'); }, 25e3);
  beat.unref();
  const close = () => new Promise(done => {
    clearInterval(beat);
    for (const res of streams) res.end();
    server.close(() => store.close().then(done));
    server.closeIdleConnections();
  });
  return { server, close };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const env = process.env;
  const port = Number(env.PORT || 3000);
  const production = env.NODE_ENV === 'production';
  const origin = String(env.APP_ORIGIN || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, '');
  const secret = String(env.OWNER_SETUP_SECRET || '');
  if (secret.length < 32 || secret.startsWith('REPLACE')) throw new Error('Set OWNER_SETUP_SECRET to a random value of 32+ characters.');
  if (production && !env.DATABASE_URL) throw new Error('Set DATABASE_URL.');
  if (production && !origin.startsWith('https://')) throw new Error('APP_ORIGIN must use https in production.');
  if (!env.DATABASE_URL) console.warn('No DATABASE_URL: the match is kept in memory and lost on restart.');
  const { server, close } = await createApp({ store: env.DATABASE_URL ? pgStore(env.DATABASE_URL) : memoryStore(), origin, secret });
  server.listen(port, '0.0.0.0', () => console.log(`THE LAB match desk on ${origin}`));
  process.on('SIGTERM', () => close().then(() => process.exit(0)));
}
