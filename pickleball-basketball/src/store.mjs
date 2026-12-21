// Persistence. One JSON document holds the match; grants and sessions sit beside it.
import pg from 'pg';

const blank = () => ({ events: [], gen: { blue: 0, red: 0, admin: 0 }, seen: [] });

export function memoryStore() {
  let doc = blank(), rev = 0;
  const grants = new Map(), sessions = new Map();
  return {
    async init() {},
    async ping() {},
    async read() { return { doc: structuredClone(doc), rev }; },
    async write(next, expected) {
      if (expected !== rev) return false;
      doc = structuredClone(next);
      rev++;
      return true;
    },
    async addGrant(digest, role, gen) { grants.set(digest, { role, gen, expires: Date.now() + 48 * 3600e3 }); },
    async takeGrant(digest) {
      const g = grants.get(digest);
      grants.delete(digest);
      return g && g.expires > Date.now() ? g : null;
    },
    async addSession(digest, role, gen) { sessions.set(digest, { role, gen, expires: Date.now() + 12 * 3600e3 }); },
    async getSession(digest) {
      const s = sessions.get(digest);
      return s && s.expires > Date.now() ? s : null;
    },
    async dropSession(digest) { sessions.delete(digest); },
    async close() {},
  };
}

export function pgStore(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 8 });
  pool.on('error', err => console.error('Database connection error:', err.message));
  const one = async (sql, args) => (await pool.query(sql, args)).rows[0] || null;
  return {
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS lab_match (id integer PRIMARY KEY, doc jsonb NOT NULL, rev integer NOT NULL);
        CREATE TABLE IF NOT EXISTS lab_grants (digest text PRIMARY KEY, role text NOT NULL, gen integer NOT NULL, expires_at timestamptz NOT NULL);
        CREATE TABLE IF NOT EXISTS lab_sessions (digest text PRIMARY KEY, role text NOT NULL, gen integer NOT NULL, expires_at timestamptz NOT NULL);`);
      await pool.query('INSERT INTO lab_match(id, doc, rev) VALUES (1, $1, 0) ON CONFLICT (id) DO NOTHING', [JSON.stringify(blank())]);
    },
    async ping() { await pool.query('SELECT 1'); },
    async read() { return one('SELECT doc, rev FROM lab_match WHERE id = 1'); },
    async write(next, expected) {
      const r = await pool.query('UPDATE lab_match SET doc = $1, rev = rev + 1 WHERE id = 1 AND rev = $2', [JSON.stringify(next), expected]);
      return r.rowCount === 1;
    },
    async addGrant(digest, role, gen) {
      await pool.query("INSERT INTO lab_grants VALUES ($1, $2, $3, now() + interval '48 hours')", [digest, role, gen]);
    },
    async takeGrant(digest) {
      return one('DELETE FROM lab_grants WHERE digest = $1 AND expires_at > now() RETURNING role, gen', [digest]);
    },
    async addSession(digest, role, gen) {
      await pool.query("INSERT INTO lab_sessions VALUES ($1, $2, $3, now() + interval '12 hours')", [digest, role, gen]);
    },
    async getSession(digest) {
      return one('SELECT role, gen FROM lab_sessions WHERE digest = $1 AND expires_at > now()', [digest]);
    },
    async dropSession(digest) { await pool.query('DELETE FROM lab_sessions WHERE digest = $1', [digest]); },
    async close() { await pool.end(); },
  };
}
