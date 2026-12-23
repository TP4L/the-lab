import test from 'node:test';
import assert from 'node:assert/strict';
import { allowed, apply, awards, dispatch, lastGameNeeds, fresh, lineupProblems, outlook, parseCommand, replay, shuffleLineup, tiePair, totals, view, winner } from '../public/engine.js';
import { createApp } from '../src/server.mjs';
import { memoryStore, pgStore } from '../src/store.mjs';

const locked = team => {
  const data = structuredClone(fresh().teams[team]);
  data.players.forEach((p, i) => { p.rating = String(3 + i / 10); });
  data.captain = data.players[0].name;
  return { type: 'team', team, data, lock: true };
};
const run = (actions, events = []) => actions.reduce((ev, a) => dispatch(ev, a)[0], events);
const ready = () => run([locked(0), locked(1)]);
const game = (a, b) => [{ type: 'start', team: 0 }, { type: 'final', scores: [a, b] }];

test('doubles side-out: opening serve, second server, side out, point', () => {
  let ev = run([{ type: 'start', team: 0 }], ready());
  const rally = team => { ev = run([{ type: 'rally', team }], ev); const g = replay(ev).games[0]; return [g.scores.join('-'), g.serving, g.server]; };
  assert.deepEqual(rally(0), ['1-0', 0, 2]);
  assert.deepEqual(rally(1), ['1-0', 1, 1]); // opening team gets one server only
  assert.deepEqual(rally(1), ['1-1', 1, 1]);
  assert.deepEqual(rally(0), ['1-1', 1, 2]);
  assert.deepEqual(rally(0), ['1-1', 0, 1]);
});

test('a won game blocks more rallies until confirmed, and undo reverses it', () => {
  let ev = run([{ type: 'start', team: 0 }, ...Array(11).fill({ type: 'rally', team: 0 })], ready());
  assert.throws(() => dispatch(ev, { type: 'rally', team: 0 }), /Confirm the final/);
  ev = run([{ type: 'end' }], ev);
  assert.deepEqual(totals(replay(ev)).total, [16, 0]);
  ev = run([{ type: 'undo' }], ev);
  assert.equal(replay(ev).games[0].done, false);
  assert.throws(() => dispatch(ready(), { type: 'undo' }), /Nothing to undo/);
});

test('rulebook aggregate example: 62-56', () => {
  const s = replay(run([[11, 8], [6, 11], [11, 9], [8, 11], [11, 7]].flatMap(([a, b]) => game(a, b)), ready()));
  assert.deepEqual(totals(s).total, [62, 56]);
  assert.equal(winner(s), 0);
  assert.equal(outlook(s).clinched, true);
});

test('rulebook tie example goes to a rotating Showdown', () => {
  let ev = run([[11, 9], [6, 11], [11, 9], [5, 11], [11, 9]].flatMap(([a, b]) => game(a, b)), ready());
  assert.deepEqual(totals(replay(ev)).total, [59, 59]);
  assert.equal(winner(replay(ev)), null);
  ev = run([{ type: 'tieStart', team: 0 }], ev);
  assert.deepEqual(tiePair(replay(ev)), ['Dave', 'Julie']);
  ev = run(Array(3).fill({ type: 'tieRally', team: 0 }), ev);
  assert.deepEqual(tiePair(replay(ev)), ['Pri', 'Sean']);
  ev = run([...Array(8).fill({ type: 'tieRally', team: 0 }), { type: 'tieEnd' }], ev);
  assert.equal(winner(replay(ev)), 0);
});

test('substitutions and timeouts follow the limits', () => {
  let ev = run([{ type: 'start', team: 0 }], ready());
  const sub = { type: 'sub', team: 0, out: 'Pri', in: 'Dave' };
  assert.throws(() => dispatch(ev, sub), /reaches 6/);
  assert.doesNotThrow(() => dispatch(ev, { ...sub, injury: true }));
  ev = run(Array(6).fill({ type: 'rally', team: 0 }), ev);
  const back = { type: 'sub', team: 0, out: 'Dave', in: 'Pri' };
  assert.throws(() => dispatch(ev, sub), /side-out or timeout/);
  ev = run([{ type: 'rally', team: 1 }, sub, back, sub], ev); // a side-out opens the window
  assert.throws(() => dispatch(ev, back), /all 3/);
  ev = run([{ type: 'timeout', team: 1 }, { type: 'timeout', team: 1 }], ev);
  assert.throws(() => dispatch(ev, { type: 'timeout', team: 1 }), /no timeouts/);
});

test('lineups: rules, shuffle, secrecy and permissions', () => {
  const bad = locked(0);
  bad.data.lineups[0] = ['Pri', 'Pri'];
  assert.throws(() => dispatch([], bad));
  const team = locked(0).data;
  for (let i = 0; i < 50; i++) assert.deepEqual(lineupProblems({ ...team, lineups: shuffleLineup(team.players.map(p => p.name)) }), []);
  const s = replay(ready());
  assert.deepEqual(view(s, 'red').teams[0].lineups[0], ['', '']);
  assert.equal(view(s, 'public').teams[1].players[0].rating, '');
  assert.equal(view(s, 'red').teams[1].players[0].rating, '3');
  assert.equal(allowed('blue', locked(1)), false);
  assert.equal(allowed('blue', { type: 'rally', team: 0 }), false);
  assert.throws(() => dispatch(run([{ type: 'start', team: 0 }], ready()), locked(0)), /frozen/);
});

test('courts and durations, and undo looks past a court change', () => {
  let ev = run([{ type: 'court', game: 0, court: '2' }, { type: 'start', team: 0, at: 1000 }, { type: 'rally', team: 0 }], ready());
  ev = run([{ type: 'court', game: 1, court: '4' }, { type: 'undo' }], ev);
  assert.equal(replay(ev).games[0].scores[0], 0);
  assert.equal(replay(ev).games[1].court, '4');
  const g = replay(run([{ type: 'final', scores: [11, 3], at: 601000 }], ev)).games[0];
  assert.deepEqual([g.court, g.endedAt - g.startedAt], ['2', 600000]);
  assert.throws(() => dispatch(ev, { type: 'court', game: 9, court: '1' }), /Unknown game/);
  assert.equal(allowed('blue', { type: 'court', game: 0, court: '1' }), false);
});

test('no rotation on the winning point, and no correcting past the end', () => {
  const tied = [[11, 9], [6, 11], [11, 9], [5, 11], [11, 9]].flatMap(([a, b]) => game(a, b));
  let ev = run([...tied, { type: 'tieStart', team: 0 }], ready());
  const point = team => ({ type: 'tieRally', team });
  // Red reaches 1, then Blue wins 11-1: 12 combined points, the last of them the winner.
  ev = run([point(1), point(1), point(0), ...Array(10).fill(point(0))], ev);
  assert.deepEqual(replay(ev).tie.scores, [10, 1]);
  const before = tiePair(replay(ev));
  ev = run([point(0)], ev);
  assert.deepEqual(tiePair(replay(ev)), before);

  let live = run([{ type: 'start', team: 0 }, ...Array(11).fill({ type: 'rally', team: 0 })], ready());
  assert.throws(() => dispatch(live, { type: 'adjust', team: 0, delta: 1 }), /past the end/);
  assert.throws(() => dispatch(live, { type: 'timeout', team: 1 }), /game is over/);
});

test('clinch allows for a comeback inside the live game', () => {
  const s = replay(ready());
  Object.assign(s.games[0], { started: true, done: true, scores: [11, 1] });
  Object.assign(s.games[1], { started: true, done: true, scores: [11, 1] });
  Object.assign(s.games[2], { started: true, done: true, scores: [11, 1] });
  Object.assign(s.games[3], { started: true, done: true, scores: [11, 1] });
  Object.assign(s.games[4], { started: true, scores: [10, 0] });
  apply(s, { type: 'serve', team: 0, server: 1 });
  assert.equal(outlook(s).clinched, true);
});

test('rating type is fixed once a lineup is locked', () => {
  const ev = run([{ type: 'settings', ratingType: 'doubles' }, locked(0)]);
  assert.throws(() => dispatch(ev, { type: 'settings', ratingType: 'singles' }), /Reopen/);
});

test('runs, lead changes, corrected games and the game-5 scenario', () => {
  let ev = run([{ type: 'start', team: 0 }, ...Array(5).fill({ type: 'rally', team: 0 })], ready());
  let s = replay(ev);
  assert.equal(s.log[0].kind, 'run');
  assert.deepEqual(s.bestRun, { team: 0, n: 5, game: 0 });
  ev = run([{ type: 'final', scores: [11, 8] }, ...game(0, 11)], ev);
  s = replay(ev);
  assert.equal(s.leadChanges, 1);
  assert.equal(s.log[0].kind, 'lead');

  // Blue 16 + 0, Red 8 + 16: Red leads by 8. Correcting game 2 to 9-11 puts Blue ahead by 1.
  ev = run([{ type: 'amend', game: 1, scores: [9, 11] }], ev);
  assert.deepEqual(totals(replay(ev)).total, [25, 24]);
  assert.throws(() => dispatch(ev, { type: 'amend', game: 1, scores: [9, 10] }), /win by two/);
  assert.throws(() => dispatch(ev, { type: 'amend', game: 4, scores: [11, 0] }), /finished game/);
  assert.deepEqual(totals(replay(run([{ type: 'undo' }], ev))).total, [16, 24]);

  ev = run([...game(11, 5), ...game(11, 4)], ev); // Blue now leads 57-33 after four games
  assert.deepEqual(lastGameNeeds(replay(ev)), { trailing: 1, winBy: 20, tieBy: 19 });
  ev = run([{ type: 'amend', game: 2, scores: [11, 9] }, { type: 'amend', game: 3, scores: [0, 11] }], ev); // 41-49: Red leads by 8
  assert.deepEqual(totals(replay(ev)).total, [41, 49]);
  assert.deepEqual(lastGameNeeds(replay(ev)), { trailing: 0, winBy: 4, tieBy: 3 });
  const s5 = replay(run(game(11, 8), ev)); // Blue wins by 3: 57-57
  assert.equal(winner(s5), null);
  assert.deepEqual(totals(s5).total, [57, 57]);
  assert.equal(awards(s5).find(a => a.label === 'Biggest run').text, 'Team Blue, 5 straight in game 1');
});

test('first serve and side choice can be preset per game', () => {
  let ev = run([{ type: 'preset', all: 1 }], ready());
  assert.deepEqual(replay(ev).games.map(g => [g.firstServe, g.sideChoice]), [[1, 0], [0, 1], [1, 0], [0, 1], [1, 0]]);
  ev = run([{ type: 'preset', game: 1, serve: 1, side: 1 }, { type: 'start', team: 1 }, { type: 'rally', team: 1 }, { type: 'preset', all: null }], ev);
  const s = replay(ev);
  assert.deepEqual([s.games[0].firstServe, s.games[1].firstServe, s.games[1].sideChoice], [1, null, null], 'a started game keeps its preset');
  assert.throws(() => dispatch(ev, { type: 'preset', game: 0, serve: 0 }), /already started/);
  assert.equal(replay(run([{ type: 'undo' }], ev)).games[0].scores[1], 0, 'undo looks past a preset');
  assert.equal(allowed('red', { type: 'preset', all: 0 }), false);
});

test('command grammar', () => {
  const s = fresh();
  assert.deepEqual(parseCommand('Red wins 11–7', s), { type: 'final', scores: [7, 11] });
  assert.deepEqual(parseCommand('blue rally', s), { type: 'rally', team: 0 });
  assert.equal(parseCommand('delete database', s), null);
});

async function serve(store) {
  const origin = 'http://lab.test', secret = 'x'.repeat(32);
  const app = await createApp({ store, origin, secret });
  await new Promise(done => app.server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (path, data, from = origin) => {
      const r = await fetch(base + path, {
        method: data ? 'POST' : 'GET', headers: { cookie, origin: from, 'content-type': 'application/json' }, body: data && JSON.stringify(data),
      });
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return [r.status, await r.json()];
    };
  };
  return { app, client, secret };
}

async function fullFlow(store) {
  const { app, client, secret } = await serve(store);
  const host = client(), blue = client(), fan = client();
  try {
    assert.equal((await host('/api/match'))[0], 401);
    assert.equal((await host('/api/login', { code: 'wrong' }))[0], 403);
    assert.equal((await host('/api/login', { code: secret }, 'http://evil.test'))[0], 403);
    assert.equal((await host('/api/login', { code: secret }))[0], 200);
    let [, m] = await host('/api/match');
    assert.equal(m.role, 'owner');

    const [, invite] = await host('/api/invite', { role: 'blue' });
    const token = invite.url.split('#invite=')[1];
    assert.equal((await blue('/api/login', { invite: token }))[0], 200);
    assert.equal((await client()('/api/login', { invite: token }))[0], 403, 'invites are single use');
    assert.equal((await blue('/api/action', { action: locked(1), rev: m.rev }))[0], 403);
    assert.equal((await blue('/api/action', { action: locked(0), rev: m.rev }))[0], 200);
    [, m] = await host('/api/match');
    [, m] = await host('/api/action', { action: locked(1), rev: m.rev });
    [, m] = await host('/api/action', { action: { type: 'start', team: 0 }, rev: m.rev });
    const rally = { action: { type: 'rally', team: 0 }, rev: m.rev, id: 'abc' };
    [, m] = await host('/api/action', rally);
    const [again, retry] = await host('/api/action', rally);
    assert.equal(again, 200);
    assert.deepEqual(retry.state.games[0].scores, [1, 0], 'a retried rally scores once');
    assert.equal((await host('/api/action', { ...rally, id: 'def' }))[0], 409, 'stale scorer is rejected');
    const early = Date.now() - 60e3;
    [, m] = await host('/api/action', { action: { type: 'timeout', team: 0, at: early }, rev: m.rev });
    assert.ok(m.state.log[0].at > early && m.state.log[0].at <= Date.now(), 'a tap cannot be dated before the previous one');
    [, m] = await host('/api/action', { action: { type: 'undo' }, rev: m.rev });

    assert.equal((await fan('/api/match'))[0], 401);
    [, m] = await host('/api/action', { action: { type: 'settings', public: true }, rev: m.rev });
    const [open, seen] = await fan('/api/match');
    assert.equal(open, 200);
    assert.equal(seen.state.teams[0].players[0].rating, '');
    assert.equal((await fan('/api/action', { action: { type: 'undo' }, rev: m.rev }))[0], 401);

    const [, backup] = await host('/api/backup', {});
    [, m] = await host('/api/action', { action: { type: 'reset' }, rev: m.rev });
    const [restored, after] = await host('/api/restore', backup);
    assert.equal(restored, 200);
    assert.deepEqual(after.state.games[0].scores, [1, 0]);

    await host('/api/revoke', { role: 'blue' });
    const [, revoked] = await blue('/api/match');
    assert.equal(revoked.role, 'public', 'revoked captain loses the role');
  } finally {
    await app.close();
  }
}

test('server flow (memory store)', () => fullFlow(memoryStore()));
test('server flow (PostgreSQL)', { skip: !process.env.TEST_DATABASE_URL }, () => fullFlow(pgStore(process.env.TEST_DATABASE_URL)));
