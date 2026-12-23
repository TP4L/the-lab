// Pure rules engine. The server and the browser both run this file.
// Match state is always replay(events), so undo is just "drop the last event".

export const TEAMS = ['Team Blue', 'Team Red'];
export const BONUS = 5;
export const MAX_SUBS = 3;
export const MAX_TIMEOUTS = 2;
const ROSTERS = [['Pri', 'Jayson', 'Zuni', 'Rehman', 'Dave'], ['Sean', 'Brad', 'Josh', 'Carla', 'Julie']];
const PAIRS = [[0, 1], [2, 3], [4, 0], [1, 2], [3, 4]];
export const RANK_LABELS = ['Highest', 'Lowest', '2nd highest', '2nd lowest', 'Middle'];
const PLAY = ['start', 'rally', 'adjust', 'amend', 'serve', 'timeout', 'sub', 'end', 'final', 'tieStart', 'tieEnd'];

export function fresh() {
  return {
    title: 'Pickleball Basketball', date: '', public: false, ratingType: '',
    leader: null, leadChanges: 0, bestRun: { team: 0, n: 0, game: 0 },
    teams: ROSTERS.map(names => ({
      captain: '', locked: false, rank: [],
      players: names.map(name => ({ name, rating: '', duprId: '' })),
      lineups: PAIRS.map(p => p.map(i => names[i])),
    })),
    games: Array.from({ length: 5 }, () => ({
      scores: [0, 0], started: false, done: false, active: [[], []], court: '', firstServe: null, sideChoice: null, startedAt: 0, endedAt: 0, timeoutAt: 0, run: { team: 0, n: 0 },
      serving: 0, server: 2, subs: [], timeouts: [], sideOut: false,
    })),
    tie: { scores: [0, 0], started: false, done: false, serving: 0, startedAt: 0, endedAt: 0 },
    log: [], timeline: [], players: [{}, {}],
  };
}

const fail = msg => { throw new Error(msg); };
const isTeam = t => t === 0 || t === 1;
const str = (v, n) => String(v ?? '').trim().slice(0, n);

export const isFinal = ([a, b]) => {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return hi >= 11 && hi - lo >= 2 && (hi === 11 || hi - lo === 2);
};
export const started = s => s.games.some(g => g.started);
export const liveIndex = s => s.games.findIndex(g => g.started && !g.done);
export const nextIndex = s => s.games.findIndex(g => !g.done);

export function totals(s) {
  const points = [0, 0], wins = [0, 0];
  let completed = 0;
  for (const g of s.games) {
    points[0] += g.scores[0];
    points[1] += g.scores[1];
    if (g.done) { completed++; wins[g.scores[0] > g.scores[1] ? 0 : 1]++; }
  }
  return { points, wins, completed, total: points.map((p, t) => p + wins[t] * BONUS) };
}

export const tieNeeded = s => {
  const t = totals(s);
  return t.completed === 5 && t.total[0] === t.total[1];
};

export function winner(s) {
  const t = totals(s);
  if (t.completed < 5) return null;
  if (t.total[0] !== t.total[1]) return t.total[0] > t.total[1] ? 0 : 1;
  return s.tie.done ? (s.tie.scores[0] > s.tie.scores[1] ? 0 : 1) : null;
}

// Largest swing left in one game: 11-0 plus the win bonus.
export function outlook(s) {
  const t = totals(s), left = 5 - t.completed, diff = t.total[0] - t.total[1];
  const lead = diff === 0 ? null : diff > 0 ? 0 : 1;
  if (left === 0) return { lead, margin: Math.abs(diff), left, clinched: lead !== null };
  let reach = left * (11 + BONUS);
  const i = liveIndex(s);
  if (i >= 0 && lead !== null) {
    const own = s.games[i].scores[1 - lead], other = s.games[i].scores[lead];
    reach += (other <= 9 ? 11 - other : 2) - (own - other) - 11;
  }
  return { lead, margin: Math.abs(diff), left, clinched: lead !== null && Math.abs(diff) > reach };
}

// What the trailing team needs from game 5, by winning margin. Null until four games are final.
export function lastGameNeeds(s) {
  const done = s.games.filter(g => g.done);
  if (done.length !== 4) return null;
  const diff = done.reduce((d, g) => d + g.scores[0] - g.scores[1] + (g.scores[0] > g.scores[1] ? BONUS : -BONUS), 0);
  if (!diff) return { trailing: null };
  const gap = Math.abs(diff);
  return { trailing: diff > 0 ? 1 : 0, winBy: Math.max(2, gap - BONUS + 1), tieBy: gap - BONUS >= 2 ? gap - BONUS : null };
}

export function awards(s) {
  const out = [];
  const players = [0, 1].flatMap(t => Object.entries(s.players[t]).map(([name, p]) => ({ name, team: t, won: p.won, diff: p.won - p.lost })))
    .sort((a, b) => b.diff - a.diff || b.won - a.won);
  if (players[0]?.diff > 0) out.push({ label: 'MVP', team: players[0].team, text: `${players[0].name}, +${players[0].diff} on court` });
  const done = s.games.map((g, i) => ({ g, i, margin: Math.abs(g.scores[0] - g.scores[1]), ms: g.endedAt - g.startedAt })).filter(x => x.g.done);
  const closest = [...done].sort((a, b) => a.margin - b.margin || b.g.scores[0] + b.g.scores[1] - a.g.scores[0] - a.g.scores[1])[0];
  if (closest) out.push({ label: 'Closest game', team: null, text: `Game ${closest.i + 1}, ${closest.g.scores.join('–')}` });
  if (s.bestRun.n >= 3) out.push({ label: 'Biggest run', team: s.bestRun.team, text: `${TEAMS[s.bestRun.team]}, ${s.bestRun.n} straight in game ${s.bestRun.game + 1}` });
  const longest = done.filter(x => x.ms > 0).sort((a, b) => b.ms - a.ms)[0];
  if (longest) out.push({ label: 'Longest game', team: null, text: `Game ${longest.i + 1}`, ms: longest.ms });
  out.push({ label: 'Lead changes', team: null, text: String(s.leadChanges) });
  return out;
}

// First serve to last finished point; endedAt is 0 while the match is still running.
export function matchClock(s) {
  const last = s.tie.started ? s.tie.endedAt : s.games.every(g => g.done) && !tieNeeded(s) ? s.games[4].endedAt : 0;
  return { startedAt: s.games[0].startedAt, endedAt: last };
}

export const tieRound = s => {
  const points = s.tie.scores[0] + s.tie.scores[1];
  return Math.floor((points - (isFinal(s.tie.scores) ? 1 : 0)) / 3);
};
export const tiePair = s => s.teams.map(t => t.rank[tieRound(s) % 5] || '');

export function rankPlayers(team) {
  const a = [...team.players].sort((x, y) => Number(y.rating) - Number(x.rating) || x.name.localeCompare(y.name));
  return [a[0], a[4], a[1], a[3], a[2]].map(p => p.name);
}

export function startCounts(team) {
  const c = Object.fromEntries(team.players.map(p => [p.name, 0]));
  team.lineups.flat().forEach(n => { if (n in c) c[n]++; });
  return c;
}

export function lineupProblems(team) {
  const out = [];
  const names = team.players.map(p => p.name.toLowerCase());
  if (names.some(n => !n) || new Set(names).size !== 5) out.push('Give all five players unique names.');
  if (team.players.some(p => !(Number(p.rating) > 0 && Number(p.rating) <= 10))) out.push('Enter a rating for every player.');
  if (!team.captain) out.push('Choose a captain.');
  if (team.lineups.some(l => l[0] === l[1])) out.push('A player cannot partner with themselves.');
  if (Object.values(startCounts(team)).some(n => n !== 2)) out.push('Every player must start exactly twice.');
  return out;
}

// A random legal schedule: each player starts twice, no pair repeats.
export function shuffleLineup(names, random = Math.random) {
  const order = [...names];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return PAIRS.map(p => p.map(i => order[i]));
}

export const canSubNow = (g, injury) => injury || Math.max(...g.scores) >= 6;
export const subsUsed = (s, t) => s.games.reduce((n, g) => n + g.subs.filter(x => x.team === t && !x.injury).length, 0);
export const timeoutsUsed = (s, t) => s.games.reduce((n, g) => n + g.timeouts.filter(x => x === t).length, 0);

function cleanTeam(input, lock) {
  if (!input || !Array.isArray(input.players) || input.players.length !== 5) fail('Exactly five players are required.');
  if (!Array.isArray(input.lineups) || input.lineups.length !== 5) fail('Exactly five lineups are required.');
  const players = input.players.map(p => ({ name: str(p?.name, 40), rating: str(p?.rating, 8), duprId: str(p?.duprId, 40) }));
  const names = players.map(p => p.name);
  if (names.some(n => !n) || new Set(names.map(n => n.toLowerCase())).size !== 5) fail('All five names must be filled and unique.');
  if (players.some(p => p.rating !== '' && !(Number(p.rating) > 0 && Number(p.rating) <= 10))) fail('Ratings must be between 0 and 10.');
  const lineups = input.lineups.map(pair => {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some(n => !names.includes(n))) fail('Lineup contains an unknown player.');
    return [pair[0], pair[1]];
  });
  const team = { players, lineups, captain: names.includes(input.captain) ? input.captain : '', locked: false, rank: [] };
  if (lock) {
    const problems = lineupProblems(team);
    if (problems.length) fail(problems[0]);
    team.locked = true;
    team.rank = rankPlayers(team);
  }
  return team;
}

const note = (s, at, text, team = null, kind = '') => { s.log.unshift({ at, text, team, kind }); if (s.log.length > 150) s.log.pop(); };

function credit(s, game, team, delta) {
  const g = s.games[game];
  for (const t of [0, 1]) {
    for (const name of g.active[t]) {
      const p = s.players[t][name] ||= { won: 0, lost: 0 };
      if (t === team) p.won += delta; else p.lost += delta;
    }
  }
}

// Records the running margin and notes when the overall lead changes hands.
function mark(s, game, at) {
  const t = totals(s), margin = t.total[0] - t.total[1];
  s.timeline.push({ game, margin });
  if (!margin) return;
  const leader = margin > 0 ? 0 : 1;
  if (s.leader !== null && s.leader !== leader) {
    s.leadChanges++;
    note(s, at, `${TEAMS[leader]} takes the overall lead`, leader, 'lead');
  }
  s.leader = leader;
}

function liveGame(s) {
  const i = liveIndex(s);
  if (i < 0) fail('No game is live.');
  return [s.games[i], i];
}

function finish(s, at, g, i) {
  if (!isFinal(g.scores)) fail('A game ends at 11, win by two.');
  g.done = true;
  g.endedAt = at;
  const w = g.scores[0] > g.scores[1] ? 0 : 1;
  note(s, at, `Game ${i + 1} to ${TEAMS[w]}, ${g.scores[0]}–${g.scores[1]} (+${BONUS} bonus)`, w);
  mark(s, i, at);
}

// Mutates a state with one event, throwing if the rules do not allow it.
export function apply(s, ev) {
  const at = ev.at || 0, t = ev.team;
  switch (ev.type) {
    case 'settings': {
      if ('title' in ev) s.title = str(ev.title, 80) || 'Pickleball Basketball';
      if ('date' in ev) s.date = /^\d{4}-\d{2}-\d{2}$/.test(ev.date) ? ev.date : '';
      if ('public' in ev) s.public = !!ev.public;
      if ('ratingType' in ev) s.ratingType = ['singles', 'doubles'].includes(ev.ratingType) ? ev.ratingType : '';
      break;
    }
    case 'court': {
      if (!Number.isInteger(ev.game) || !s.games[ev.game]) fail('Unknown game.');
      s.games[ev.game].court = str(ev.court, 20);
      break;
    }
    case 'preset': {
      const pick = v => (isTeam(v) ? v : null);
      if ('all' in ev) {
        // Alternate from game 1; the team not serving chooses the side. Anything else clears.
        s.games.forEach((g, i) => {
          if (g.started) return;
          g.firstServe = isTeam(ev.all) ? (i % 2 ? 1 - ev.all : ev.all) : null;
          g.sideChoice = isTeam(ev.all) ? 1 - g.firstServe : null;
        });
        break;
      }
      const g = s.games[ev.game];
      if (!Number.isInteger(ev.game) || !g) fail('Unknown game.');
      if (g.started) fail('That game has already started.');
      if ('serve' in ev) g.firstServe = pick(ev.serve);
      if ('side' in ev) g.sideChoice = pick(ev.side);
      break;
    }
    case 'team': {
      if (!isTeam(t)) fail('Unknown team.');
      if (started(s)) fail('Rosters are frozen once play starts.');
      const was = s.teams[t].locked;
      s.teams[t] = cleanTeam(ev.data, !!ev.lock);
      if (s.teams[t].locked !== was) note(s, at, `${TEAMS[t]} ${was ? 'reopened' : 'locked'} their lineup`, t);
      break;
    }
    case 'start': {
      const i = nextIndex(s);
      if (i < 0) fail('All five games are final.');
      if (liveIndex(s) >= 0) fail('A game is already live.');
      if (!s.teams.every(x => x.locked)) fail('Both captains must lock their lineups first.');
      if (!isTeam(t)) fail('Choose who serves first.');
      const g = s.games[i];
      Object.assign(g, { started: true, startedAt: at, serving: t, server: 2, sideOut: true, active: s.teams.map(x => [...x.lineups[i]]) });
      note(s, at, `Game ${i + 1} started · ${TEAMS[t]} serves`, t);
      break;
    }
    case 'rally': {
      if (!isTeam(t)) fail('Unknown team.');
      const [g, i] = liveGame(s);
      if (isFinal(g.scores)) fail('Game point is reached. Confirm the final or undo.');
      g.sideOut = false;
      g.timeoutAt = 0;
      if (g.serving === t) {
        g.scores[t]++;
        credit(s, i, t, 1);
        g.run = { team: t, n: g.run.team === t ? g.run.n + 1 : 1 };
        if (g.run.n > s.bestRun.n) s.bestRun = { ...g.run, game: i };
        if (g.run.n === 5) note(s, at, `${TEAMS[t]} on a 5–0 run`, t, 'run');
        mark(s, i, at);
      } else if (g.server === 1) {
        g.server = 2;
      } else {
        g.serving = t;
        g.server = 1;
        g.sideOut = true;
      }
      break;
    }
    case 'adjust': {
      if (!isTeam(t) || ![1, -1].includes(ev.delta)) fail('Invalid correction.');
      const [g, i] = liveGame(s);
      if (g.scores[t] + ev.delta < 0) fail('Score cannot go below zero.');
      g.scores[t] += ev.delta;
      credit(s, i, t, ev.delta);
      g.run = { team: 0, n: 0 };
      note(s, at, `Correction: ${TEAMS[t]} ${ev.delta > 0 ? '+1' : '−1'}`, t);
      mark(s, i, at);
      break;
    }
    case 'amend': {
      const g = s.games[ev.game], scores = ev.scores;
      if (!g || !g.done) fail('Only a finished game can be corrected.');
      if (s.tie.started) fail('Undo the Showdown before correcting a game.');
      if (!Array.isArray(scores) || scores.length !== 2 || !scores.every(n => Number.isInteger(n) && n >= 0 && n < 100)) fail('Invalid score.');
      if (!isFinal(scores)) fail('A game ends at 11, win by two.');
      for (const k of [0, 1]) credit(s, ev.game, k, scores[k] - g.scores[k]);
      g.scores = [...scores];
      note(s, at, `Game ${ev.game + 1} corrected to ${scores[0]}–${scores[1]}`);
      mark(s, ev.game, at);
      break;
    }
    case 'serve': {
      const [g] = liveGame(s);
      if (!isTeam(t) || ![1, 2].includes(ev.server)) fail('Invalid server.');
      Object.assign(g, { serving: t, server: ev.server });
      break;
    }
    case 'timeout': {
      const [g] = liveGame(s);
      if (!isTeam(t)) fail('Unknown team.');
      if (timeoutsUsed(s, t) >= MAX_TIMEOUTS) fail(`${TEAMS[t]} has no timeouts left.`);
      g.timeouts.push(t);
      g.sideOut = true;
      g.timeoutAt = at;
      note(s, at, `${TEAMS[t]} timeout`, t);
      break;
    }
    case 'sub': {
      const [g] = liveGame(s);
      if (!isTeam(t)) fail('Unknown team.');
      const injury = !!ev.injury;
      if (!canSubNow(g, injury)) fail('Starters stay in until a team reaches 6.');
      if (!injury && subsUsed(s, t) >= MAX_SUBS) fail(`${TEAMS[t]} has used all ${MAX_SUBS} substitutions.`);
      const slot = g.active[t].indexOf(ev.out);
      if (slot < 0 || g.active[t].includes(ev.in) || !s.teams[t].players.some(p => p.name === ev.in)) fail('That substitution is not possible.');
      g.active[t][slot] = ev.in;
      g.subs.push({ team: t, out: ev.out, in: ev.in, injury });
      note(s, at, `${TEAMS[t]}: ${ev.in} in for ${ev.out}${injury ? ' (injury)' : ''}`, t);
      break;
    }
    case 'end': {
      const [g, i] = liveGame(s);
      finish(s, at, g, i);
      break;
    }
    case 'final': {
      const [g, i] = liveGame(s);
      const scores = ev.scores;
      if (!Array.isArray(scores) || scores.length !== 2 || !scores.every(n => Number.isInteger(n) && n >= 0 && n < 100)) fail('Invalid score.');
      if (!isFinal(scores)) fail('A game ends at 11, win by two.');
      for (const k of [0, 1]) credit(s, i, k, scores[k] - g.scores[k]);
      g.scores = [...scores];
      finish(s, at, g, i);
      break;
    }
    case 'tieStart': {
      if (!tieNeeded(s)) fail('The Showdown needs five finished games and level totals.');
      if (s.tie.started) fail('The Showdown has already started.');
      if (!isTeam(t)) fail('Choose who serves first.');
      Object.assign(s.tie, { started: true, startedAt: at, serving: t });
      note(s, at, 'Singles Showdown started', t);
      break;
    }
    case 'tieRally': {
      if (!isTeam(t)) fail('Unknown team.');
      if (!s.tie.started || s.tie.done) fail('The Showdown is not live.');
      if (isFinal(s.tie.scores)) fail('Match point is reached. Confirm the result or undo.');
      if (s.tie.serving === t) s.tie.scores[t]++; else s.tie.serving = t;
      break;
    }
    case 'tieEnd': {
      if (!s.tie.started || s.tie.done || !isFinal(s.tie.scores)) fail('The Showdown ends at 11, win by two.');
      s.tie.done = true;
      s.tie.endedAt = at;
      const w = winner(s);
      note(s, at, `${TEAMS[w]} wins the Showdown ${s.tie.scores[0]}–${s.tie.scores[1]}`, w);
      break;
    }
    default: fail('Unknown action.');
  }
  return s;
}

export const replay = events => events.reduce(apply, fresh());

const UNDOABLE = new Set([...PLAY, 'tieRally']);
// Court and event settings can change mid-game, so undo looks past them.
const lastPlay = events => {
  let i = events.length - 1;
  while (i >= 0 && ['court', 'preset', 'settings'].includes(events[i].type)) i--;
  return i >= 0 && UNDOABLE.has(events[i].type) ? i : -1;
};
export const canUndo = events => lastPlay(events) >= 0;

// Rules for new actions only, so matches saved before a rule was added still load.
export function check(s, a) {
  if (a.type === 'settings' && 'ratingType' in a && a.ratingType !== s.ratingType && s.teams.some(t => t.locked)) {
    fail('Reopen both lineups before changing the rating type.');
  }
  const i = liveIndex(s);
  if (i < 0) return;
  const g = s.games[i];
  if ((a.type === 'sub' || a.type === 'timeout') && isFinal(g.scores)) fail('The game is over. Confirm the final or undo.');
  if (a.type === 'sub' && !a.injury && canSubNow(g, false) && !g.sideOut) fail('Substitute at a side-out or timeout.');
  if (a.type === 'adjust' && isTeam(a.team) && a.delta === 1) {
    const next = g.scores.map((n, t) => n + (t === a.team ? 1 : 0));
    if (Math.max(...next) > 11 && Math.abs(next[0] - next[1]) > 2) fail('That score is past the end of the game.');
  }
}

// Returns [newEvents, newState]; never mutates the input list.
export function dispatch(events, action) {
  if (action.type === 'undo') {
    if (!canUndo(events)) fail('Nothing to undo.');
    const next = events.toSpliced(lastPlay(events), 1);
    return [next, replay(next)];
  }
  if (action.type === 'reset') return [[], fresh()];
  if (events.length >= 4000) fail('Match history is full. Export a backup and reset.');
  const before = replay(events);
  check(before, action);
  const state = apply(before, action);
  return [[...events, action], state];
}

export function allowed(role, action) {
  if (role === 'owner' || role === 'admin') return true;
  const t = role === 'blue' ? 0 : role === 'red' ? 1 : null;
  return t !== null && action.type === 'team' && action.team === t;
}

// What each audience may see. Opposing lineups stay secret until the first serve.
export function view(s, role) {
  if (role === 'owner' || role === 'admin') return s;
  const own = role === 'blue' ? 0 : role === 'red' ? 1 : null;
  const out = structuredClone(s);
  out.teams = out.teams.map((team, t) => {
    if (t === own) return team;
    const players = team.players.map(p => ({ name: p.name, rating: '', duprId: '' }));
    return started(s)
      ? { ...team, players }
      : { captain: '', locked: team.locked, rank: [], players, lineups: team.lineups.map(() => ['', '']) };
  });
  return out;
}

// Small deterministic command grammar. Returns an action, {type:'show'} or null.
export function parseCommand(input, s) {
  const x = String(input).trim().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
  const side = w => (w.toLowerCase() === 'blue' ? 0 : 1);
  let m;
  if (/^(show |what'?s |what is )?(the )?(score|scores|standings)\??$/i.test(x)) return { type: 'show' };
  if (/^undo$/i.test(x)) return { type: 'undo' };
  if ((m = x.match(/^(blue|red) wins? (\d{1,2}) ?[-:] ?(\d{1,2})$/i))) {
    const scores = side(m[1]) === 0 ? [+m[2], +m[3]] : [+m[3], +m[2]];
    return +m[2] > +m[3] ? { type: 'final', scores } : null;
  }
  if ((m = x.match(/^(blue|red) (wins? )?(the )?rally$/i))) return { type: 'rally', team: side(m[1]) };
  if ((m = x.match(/^(blue|red) ?\+ ?1$/i))) return { type: 'adjust', team: side(m[1]), delta: 1 };
  if ((m = x.match(/^(blue|red) timeout$/i))) return { type: 'timeout', team: side(m[1]) };
  if ((m = x.match(/^start (game )?.*?(blue|red) serves?$/i))) return { type: 'start', team: side(m[2]) };
  if ((m = x.match(/^sub(stitute)? (.+?) for (.+)$/i))) {
    const i = liveIndex(s);
    if (i < 0) return null;
    const find = (list, n) => list.find(v => v.toLowerCase() === n.toLowerCase());
    for (const t of [0, 1]) {
      const out = find(s.games[i].active[t], m[3]);
      const inn = find(s.teams[t].players.map(p => p.name), m[2]);
      if (out && inn) return { type: 'sub', team: t, out, in: inn };
    }
  }
  return null;
}
