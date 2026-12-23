import {
  TEAMS, BONUS, MAX_SUBS, MAX_TIMEOUTS, RANK_LABELS,
  apply, awards, canSubNow, canUndo, check, dispatch, fresh, isFinal, lastGameNeeds, lineupProblems, liveIndex, matchClock, nextIndex, outlook, parseCommand,
  rankPlayers, replay, shuffleLineup, startCounts, started, subsUsed, tieNeeded, tiePair, tieRound,
  timeoutsUsed, totals, view as viewAs, winner,
} from './engine.js';

const $ = sel => document.querySelector(sel);
const main = $('#main');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const side = t => (t ? 'red' : 'blue');
const isHost = () => S.role === 'owner' || S.role === 'admin';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode or sandbox */ } },
};

const S = { state: fresh(), rev: -1, role: null, canUndo: false };
let demo = !!window.LAB_DEMO, events = [];
let lastRally = 0, clockSkew = 0, connected = false;
let confirmed = null; // the last match the server (or this device, in demo mode) saved
let pending = [];     // actions shown on screen but not yet saved by the server
let pumping = false;
let capTab = 0, draft = null, sound = store.get('lab-sound') !== 'off';

/* ---------- data ---------- */

async function api(path, data) {
  const r = await fetch(path, data === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(out.error || 'Request failed.'), { status: r.status });
  return out;
}

function accept(next) {
  if (next.now) clockSkew = next.now - Date.now(); // game clocks follow the server
  confirmed = next;
  display();
}

// Undo and reset need the server's history, so they are never shown ahead of it.
const shownEarly = action => action.type !== 'undo' && action.type !== 'reset';

// The screen shows the saved match plus any taps still waiting to be saved.
function display() {
  const before = S.rev < 0 ? null : S.state;
  let state = confirmed.state, early = 0;
  if (pending.length) {
    state = structuredClone(state);
    for (const p of pending) {
      if (!shownEarly(p.action)) break;
      try { check(state, p.action); apply(state, p.action); early++; } catch { break; }
    }
  }
  Object.assign(S, confirmed, { state, canUndo: confirmed.canUndo || early > 0 });
  celebrate(before, S.state);
  render();
  setConn(connected);
}

const localView = () => ({ rev: S.rev + 1, role: 'owner', state: viewAs(replay(events), 'owner'), canUndo: canUndo(events) });

async function refresh() {
  if (demo) return;
  try {
    const out = await api('api/match');
    setConn(true);
    if (out.rev !== confirmed?.rev || out.role !== S.role) accept(out);
  } catch (err) {
    if (err.status === 401) { confirmed = null; Object.assign(S, { role: null, rev: -1 }); render(); } else setConn(false);
  }
}

// Resolves true once the action is saved, false if it was rejected or dropped.
function act(input) {
  const action = { ...input, at: Date.now() + clockSkew };
  if (demo) {
    try {
      [events] = dispatch(events, action);
      store.set('lab-demo-events', JSON.stringify(events));
      accept(localView());
      return Promise.resolve(true);
    } catch (err) {
      toast(err.message);
      return Promise.resolve(false);
    }
  }
  // Refuse here what the rules refuse, so nothing invalid waits in the queue.
  if (shownEarly(action) && pending.every(p => shownEarly(p.action))) {
    try {
      const s = structuredClone(S.state);
      check(s, action);
      apply(s, action);
    } catch (err) {
      toast(err.message);
      return Promise.resolve(false);
    }
  }
  return new Promise(done => {
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    pending.push({ action, id, done });
    display();
    pump();
  });
}

// Saves waiting actions in order. With no connection it keeps them and keeps trying.
async function pump() {
  if (pumping) return;
  pumping = true;
  while (pending.length) {
    const head = pending[0];
    try {
      const out = await api('api/action', { action: head.action, rev: confirmed.rev, id: head.id });
      pending.shift();
      connected = true;
      accept(out);
      head.done(true);
    } catch (err) {
      if (!err.status || err.status >= 500) {
        setConn(false);
        await new Promise(r => setTimeout(r, 2000));
        continue; // the id makes a repeat safe if the first try did reach the server
      }
      const dropped = pending;
      pending = [];
      toast(dropped.length > 1 ? `${err.message} ${dropped.length - 1} later tap${dropped.length > 2 ? 's were' : ' was'} dropped.` : err.message);
      dropped.forEach(p => p.done(false));
      if (confirmed) display();
      refresh();
    }
  }
  pumping = false;
}

function listen() {
  const es = new EventSource('api/stream');
  es.onopen = () => setConn(true);
  es.onmessage = e => { if (Number(e.data) !== confirmed?.rev) refresh(); };
  es.onerror = () => setConn(false);
}

async function boot() {
  const invite = location.hash.startsWith('#invite=') && location.hash.slice(8);
  if (invite) history.replaceState(null, '', location.pathname);
  if (!demo) {
    try {
      if (invite) await api('api/login', { invite });
      accept(await api('api/match'));
      setConn(true);
      listen();
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 429) { render(); if (invite) toast(err.message); }
      else demo = true; // opened as a file or on a static host
    }
  }
  if (demo) {
    try {
      events = JSON.parse(store.get('lab-demo-events') || '[]');
      replay(events);
    } catch { events = []; }
    accept(localView());
    setConn(true);
  } else {
    setInterval(refresh, 15000);
  }
}

/* ---------- feedback ---------- */

function setConn(ok) {
  const el = $('#conn');
  connected = ok;
  el.className = `conn${ok ? ' on' : ''}`;
  el.textContent = demo ? 'This device only' : ok ? 'Live' : pending.length ? `Offline · ${pending.length} to save` : 'Reconnecting';
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

let audio;
function tones(notes) {
  if (!sound) return;
  try {
    audio ||= new AudioContext();
    audio.resume();
    notes.forEach((freq, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + i * 0.11;
      o.type = 'triangle';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.18, at);
      g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(at);
      o.stop(at + 0.22);
    });
  } catch { /* audio unavailable */ }
}

function say(text) {
  if (!sound || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { rate: 1.05 }));
}

function splash(text, color) {
  const el = $('#splash'), span = document.createElement('span');
  span.textContent = text;
  if (color) span.style.color = color;
  el.replaceChildren(span);
  setTimeout(() => span.remove(), 1600);
}

function confetti(colors) {
  const c = $('#fx'), x = c.getContext('2d');
  c.width = innerWidth;
  c.height = innerHeight;
  const bits = Array.from({ length: 220 }, () => ({
    x: Math.random() * c.width, y: -Math.random() * c.height, vx: Math.random() * 4 - 2, vy: 2 + Math.random() * 4,
    s: 5 + Math.random() * 8, a: Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const end = performance.now() + 4500;
  (function frame(now) {
    x.clearRect(0, 0, c.width, c.height);
    if (now > end) return;
    for (const b of bits) {
      b.x += b.vx; b.y += b.vy; b.a += 0.12;
      x.fillStyle = b.c;
      x.fillRect(b.x, b.y, b.s, b.s * Math.abs(Math.cos(b.a)));
    }
    requestAnimationFrame(frame);
  })(performance.now());
}

const HEX = ['#4d8dff', '#ff5d57'];
function celebrate(a, b) {
  if (!a) return;
  const champion = winner(b);
  if (champion !== null && winner(a) === null) {
    splash(`${TEAMS[champion]} wins!`, HEX[champion]);
    confetti([HEX[champion], '#d4ff3f', '#ffffff']);
    tones([523, 659, 784, 1047, 784, 1047]);
    return say(`${TEAMS[champion]} wins the match`);
  }
  const done = b.games.findIndex((g, i) => g.done && !a.games[i].done);
  if (done >= 0) {
    const g = b.games[done], w = g.scores[0] > g.scores[1] ? 0 : 1;
    splash(tieNeeded(b) ? 'Showdown!' : `${TEAMS[w]} takes game ${done + 1}`, tieNeeded(b) ? '#d4ff3f' : HEX[w]);
    confetti([HEX[w], '#ffffff']);
    return tones([523, 659, 784]);
  }
  if (b.tie.started && !b.tie.done) {
    if (tieRound(b) > tieRound(a)) { splash('Rotate!'); tones([880, 880]); }
    else if (b.tie.scores.join() !== a.tie.scores.join()) tones([740]);
    return;
  }
  const i = liveIndex(b);
  if (i < 0 || !a.games[i].started) return;
  const g = b.games[i], was = a.games[i];
  const call = `${g.scores[g.serving]}, ${g.scores[1 - g.serving]}, ${g.server}`;
  if (g.scores[0] + g.scores[1] > was.scores[0] + was.scores[1]) {
    tones([660, 990]);
    say(call);
    const news = b.log[0];
    if (news?.kind && (news.text !== a.log[0]?.text || b.log[1]?.text !== a.log[1]?.text)) {
      splash(news.kind === 'run' ? '🔥 5–0 run' : 'Lead change', HEX[news.team]);
    }
  }
  else if (g.serving !== was.serving) { splash('Side out'); tones([330, 247]); say(`Side out. ${call}`); }
  else if (g.server !== was.server) { tones([392]); say(`Second server. ${call}`); }
}

/* ---------- shared pieces ---------- */

function span(from, to) {
  const sec = Math.max(0, Math.floor(((to || Date.now() + clockSkew) - from) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, ss = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
// A running clock is re-written every second by the timer at the bottom of this file.
const clock = ({ startedAt, endedAt }) => (!startedAt ? '' : endedAt ? span(startedAt, endedAt)
  : `<span data-since="${startedAt}">${span(startedAt)}</span>`);
const courtName = g => (!g.court ? '' : /^court/i.test(g.court) ? esc(g.court) : `Court ${esc(g.court)}`);
const courtInput = (g, i) => `<input id="court${i}" data-court="${i}" value="${esc(g.court)}" maxlength="20" placeholder="Court number or name" aria-label="Game ${i + 1} court">`;

const TIMEOUT_MS = 30e3;
const remaining = until => Math.max(0, Math.ceil((until - Date.now() - clockSkew) / 1000));

function banner(s) {
  if (winner(s) !== null) return `<div class="banner">${TEAMS[winner(s)]} wins the match</div>`;
  if (s.tie.started) return isFinal(s.tie.scores) ? '<div class="banner">Confirm the Showdown result</div>' : '';
  if (tieNeeded(s)) return '<div class="banner">Level totals · Singles Showdown</div>';
  const i = liveIndex(s);
  if (i < 0) return '';
  const g = s.games[i];
  if (isFinal(g.scores)) return `<div class="banner">Game ${i + 1} is won · confirm the final</div>`;
  const until = g.timeoutAt + TIMEOUT_MS;
  if (g.timeoutAt && remaining(until)) return `<div class="banner">Timeout · <span data-until="${until}">${remaining(until)}</span></div>`;
  const t = g.serving;
  if (g.scores[t] >= 10 && g.scores[t] > g.scores[1 - t]) {
    return `<div class="banner">${i === 4 ? 'Final game point' : 'Game point'} · ${TEAMS[t]}</div>`;
  }
  return '';
}

function board(s) {
  const t = totals(s), i = liveIndex(s);
  if (s.tie.started) {
    const pair = tiePair(s);
    return `<section class="board">${[0, 1].map(k => `<div class="side s${k}" style="order:${k * 2}">
      <div class="name">${TEAMS[k]}</div><div class="num" data-score="tie${k}">${s.tie.scores[k]}</div>
      <div class="pair">${esc(pair[k])}</div><div class="serving">${s.tie.serving === k && !s.tie.done ? '<i class="ball"></i>Serving' : ''}</div></div>`).join('')}
      <div class="mid" style="order:1"><span class="tag${s.tie.done ? '' : ' live'}">${s.tie.done ? 'Final' : 'Showdown'}</span>
      <strong>${s.tie.done ? '✓' : 3 - (s.tie.scores[0] + s.tie.scores[1]) % 3}</strong><strong>${clock(s.tie)}</strong><span class="small muted">${s.tie.done ? '' : 'pts to rotate'}</span><strong><span class="blue-t">${t.total[0]}</span> : <span class="red-t">${t.total[1]}</span></strong><span class="small muted">team total</span></div></section>`;
  }
  const g = i >= 0 ? s.games[i] : null;
  return `<section class="board">${[0, 1].map(k => `<div class="side s${k}" style="order:${k * 2}">
    <div class="name">${TEAMS[k]}</div>
    <div class="num" data-score="g${k}">${g ? g.scores[k] : t.total[k]}</div>
    <div class="pair">${g ? esc(g.active[k].join(' · ')) : `${t.wins[k]} game${t.wins[k] === 1 ? '' : 's'} won`}</div>
    <div class="serving">${g && g.serving === k ? `<i class="ball"></i>Server ${g.server}` : ''}</div></div>`).join('')}
    <div class="mid" style="order:1">${g
    ? `<span class="tag live">Game ${i + 1}</span><span class="small">${courtName(g)}</span><strong>⏱ ${clock(g)}</strong><span class="call">${g.scores[g.serving]}-${g.scores[1 - g.serving]}-${g.server}</span><strong><span class="blue-t">${t.total[0]}</span> : <span class="red-t">${t.total[1]}</span></strong><span class="small muted">team total</span>`
    : `<span class="tag">${t.completed === 5 ? 'Final' : t.completed ? `${t.completed} of 5` : 'Pre-match'}</span><span class="small">${t.completed < 5 ? courtName(s.games[nextIndex(s)]) : ''}</span><strong>VS</strong><span class="small muted">team total</span>`}</div></section>`;
}

function strip(s) {
  const current = nextIndex(s);
  return `<div class="strip">${s.games.map((g, i) => `<div class="cell ${g.done ? `w${g.scores[0] > g.scores[1] ? 0 : 1}` : i === current ? 'now' : ''}">
    Game ${i + 1}<b>${g.started ? g.scores.join('–') : '·'}</b>${courtName(g)}<br>${clock(g)}</div>`).join('')}</div>`;
}

function story(s) {
  const o = outlook(s);
  if (winner(s) !== null) return '';
  if (!started(s)) return 'Five games. Every point counts, plus 5 for each game won.';
  const need = lastGameNeeds(s);
  if (need && !o.clinched) {
    if (need.trailing === null) return 'Level on totals. Whoever wins game 5 wins the match.';
    const team = TEAMS[need.trailing];
    if (need.winBy > 11) return `${team} can only force the Showdown, by winning game 5 11–0.`;
    if (need.winBy === 2) return `Whoever wins game 5 wins the match.`;
    return `${team} must win game 5 by ${need.winBy}${need.winBy < 11 ? ' or more' : ''} to take the match${need.tieBy ? `. A win by exactly ${need.tieBy} forces the Showdown` : ''}.`;
  }
  if (o.lead === null) return 'All square.';
  if (o.clinched) return `${TEAMS[o.lead]} has clinched on totals. All five games are still played.`;
  return `${TEAMS[o.lead]} leads by ${o.margin}${o.left ? ` with ${o.left} game${o.left === 1 ? '' : 's'} to finish` : ''}.`;
}

const teamWord = t => `<b class="${side(t)}-t">${TEAMS[t]}</b>`;
// "Team Blue serves first · Team Red chooses side", or '' when nothing is preset.
const plan = g => [g.firstServe === null ? '' : `${teamWord(g.firstServe)} serves first`, g.sideChoice === null ? '' : `${teamWord(g.sideChoice)} chooses side`].filter(Boolean).join(' · ');
const presetSelect = (g, i, kind, label) => {
  const value = kind === 'serve' ? g.firstServe : g.sideChoice;
  return `<select id="${kind}${i}" data-preset="${kind}" data-i="${i}" aria-label="Game ${i + 1} ${label}"${g.started ? ' disabled' : ''}>
    <option value="">${label}: not set</option>${[0, 1].map(t => `<option value="${t}"${value === t ? ' selected' : ''}>${label}: ${t ? 'Red' : 'Blue'}</option>`).join('')}</select>`;
};
const pairs = (s, t, i) => esc(s.teams[t].lineups[i].join(' / '));

function onDeck(s) {
  const n = liveIndex(s) + 1;
  if (n < 1 || n > 4) return '';
  const g = s.games[n];
  return `<p class="small"><b>On deck:</b> Game ${n + 1}${g.court ? ` · ${courtName(g)}` : ''} · <span class="blue-t">${pairs(s, 0, n)}</span> vs <span class="red-t">${pairs(s, 1, n)}</span>${plan(g) ? `<br>${plan(g)}` : ''}</p>`;
}

function resultText(s) {
  const t = totals(s), w = winner(s);
  const lines = [`${s.title}${s.date ? ` · ${s.date}` : ''}`, `Team Blue ${t.total[0]} – Team Red ${t.total[1]}${w === null ? '' : ` · ${TEAMS[w]} wins`}`];
  s.games.forEach((g, i) => {
    if (!g.done) return;
    const time = g.endedAt > g.startedAt ? ` (${span(g.startedAt, g.endedAt)})` : '';
    lines.push(`Game ${i + 1}${g.court ? `, ${courtName(g)}` : ''}: ${s.teams[0].lineups[i].join('/')} ${g.scores[0]}–${g.scores[1]} ${s.teams[1].lineups[i].join('/')}${time}`);
  });
  lines.push(`Points ${t.points[0]}–${t.points[1]} · Game wins ${t.wins[0]}–${t.wins[1]} · Bonus ${t.wins[0] * BONUS}–${t.wins[1] * BONUS}`);
  if (s.tie.done) lines.push(`Singles Showdown ${s.tie.scores[0]}–${s.tie.scores[1]}`);
  for (const a of awards(s)) lines.push(`${a.label}: ${a.text}${a.ms ? ` (${span(0, a.ms)})` : ''}`);
  return lines.join('\n');
}

function recap(s) {
  const t = totals(s), w = winner(s), clockOf = matchClock(s);
  const sum = (label, a, b) => `<tr><td colspan="4">${label}</td><td class="n"><b><span class="blue-t">${a}</span> – <span class="red-t">${b}</span></b></td><td></td></tr>`;
  return `<div class="card recap"><div class="row"><h2>Result sheet</h2><span class="small muted">${esc(s.title)}${s.date ? ` · ${esc(s.date)}` : ''}</span></div>
    <p class="print-only"><b>${TEAMS[w]} wins.</b></p>
    <div class="scroll"><table><thead><tr><th>Game</th><th>Court</th><th>Blue</th><th>Red</th><th class="n">Score</th><th class="n">Time</th></tr></thead><tbody>
    ${s.games.map((g, i) => `<tr><td><b>${i + 1}</b></td><td>${courtName(g) || '–'}</td><td class="blue-t">${pairs(s, 0, i)}</td><td class="red-t">${pairs(s, 1, i)}</td><td class="n"><b>${g.scores.join('–')}</b></td><td class="n">${clock(g) || '–'}</td></tr>`).join('')}
    ${sum('Points', t.points[0], t.points[1])}${sum(`Game-win bonus (${t.wins[0]}–${t.wins[1]} games)`, t.wins[0] * BONUS, t.wins[1] * BONUS)}${sum('Team total', t.total[0], t.total[1])}
    ${s.tie.done ? sum('Singles Showdown', s.tie.scores[0], s.tie.scores[1]) : ''}</tbody></table></div>
    <div class="chips awards">${awards(s).map(a => `<span class="chip"><b class="${a.team === null ? '' : `${side(a.team)}-t`}">${a.label}</b> ${esc(a.text)}${a.ms ? ` · ${span(0, a.ms)}` : ''}</span>`).join('')}
    ${clockOf.endedAt ? `<span class="chip"><b>Match time</b> ${clock(clockOf)}</span>` : ''}</div>
    <p class="print-only">Blue captain: ____________________ &nbsp; Red captain: ____________________ &nbsp; Host: ____________________</p>
    <div class="actions"><button class="btn primary" data-do="copyResult">Copy result</button><button class="btn" data-do="print">Print result sheet</button></div></div>`;
}

function amendCard(s) {
  const done = s.games.map((g, i) => (g.done ? i : -1)).filter(i => i >= 0);
  if (!done.length || s.tie.started) return '';
  return `<details class="card"><summary><b>Fix a finished game</b></summary><form data-form="amend">
    <label for="amendGame">Game</label><select id="amendGame">${done.map(i => `<option value="${i}">Game ${i + 1} (${s.games[i].scores.join('–')})</option>`).join('')}</select>
    <div class="grid" style="margin:0"><div><label for="amendBlue">Blue</label><input id="amendBlue" type="number" inputmode="numeric" min="0" max="99" required></div>
    <div><label for="amendRed">Red</label><input id="amendRed" type="number" inputmode="numeric" min="0" max="99" required></div></div>
    <div class="actions"><button class="btn">Save corrected score</button></div></form></details>`;
}

function chart(s) {
  if (s.timeline.length < 2) return '<p>The momentum line appears once points are on the board.</p>';
  const pts = [{ game: s.timeline[0].game, margin: 0 }, ...s.timeline];
  const max = Math.max(5, ...pts.map(p => Math.abs(p.margin)));
  const W = 600, H = 180, x = i => (i / (pts.length - 1)) * W, y = m => H / 2 - (m / max) * (H / 2 - 16);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.margin).toFixed(1)}`).join(' ');
  const marks = pts.map((p, i) => (i && p.game !== pts[i - 1].game ? `<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${H}" stroke="#283248"/>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Lead over time">
    <defs><linearGradient id="mg" x1="0" x2="0" y1="0" y2="${H}" gradientUnits="userSpaceOnUse"><stop offset=".5" stop-color="#4d8dff"/><stop offset=".5" stop-color="#ff5d57"/></linearGradient></defs>
    ${marks}<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#4a5a7d" stroke-dasharray="4 4"/>
    <polygon points="0,${H / 2} ${line} ${W},${H / 2}" fill="url(#mg)" opacity=".3"/>
    <polyline points="${line}" fill="none" stroke="url(#mg)" stroke-width="3" stroke-linejoin="round"/>
    <text x="4" y="12">Blue ahead</text><text x="4" y="${H - 4}">Red ahead</text></svg>`;
}

function leaders(s) {
  const rows = [0, 1].flatMap(t => Object.entries(s.players[t]).map(([name, p]) => ({ name, t, ...p, diff: p.won - p.lost })))
    .sort((a, b) => b.diff - a.diff || b.won - a.won);
  if (!rows.length) return '<p>Player plus/minus builds as rallies are scored.</p>';
  return `<table><thead><tr><th>Player</th><th class="n">For</th><th class="n">Against</th><th class="n">+/−</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td><span class="${side(r.t)}-t">●</span> ${esc(r.name)}${i === 0 && r.diff > 0 ? ' ⭐' : ''}</td>
    <td class="n">${r.won}</td><td class="n">${r.lost}</td><td class="n"><b>${r.diff > 0 ? '+' : ''}${r.diff}</b></td></tr>`).join('')}</tbody></table>
    <p class="small">Team points scored and conceded while on court.</p>`;
}

const feed = s => (s.log.length
  ? `<ul class="log">${s.log.map(x => `<li class="t${x.team}">${esc(x.text)}</li>`).join('')}</ul>`
  : '<p>Nothing yet.</p>');

function schedule(s) {
  const show = (t, i) => esc(s.teams[t].lineups[i].filter(Boolean).join(' / ') || 'Hidden until first serve');
  return `<div class="scroll"><table><thead><tr><th>Game</th><th>Court</th><th>Blue</th><th>Red</th><th>Serve / side</th><th class="n">Time</th></tr></thead><tbody>
    ${s.games.map((g, i) => `<tr><td><b>${i + 1}</b></td><td>${courtName(g) || '–'}</td><td class="blue-t">${show(0, i)}</td><td class="red-t">${show(1, i)}</td><td>${[g.firstServe, g.sideChoice].map(t => (t === null ? '–' : `<span class="${side(t)}-t">${t ? 'Red' : 'Blue'}</span>`)).join(' / ')}</td><td class="n">${clock(g) || '–'}</td></tr>`).join('')}</tbody></table></div>
    ${started(s) ? `<p class="small">Match time ${clock(matchClock(s))}</p>` : ''}`;
}

/* ---------- views ---------- */

function liveView() {
  const s = S.state;
  return `${banner(s)}${board(s)}${strip(s)}<p>${esc(story(s))}</p>${onDeck(s)}${winner(s) === null ? '' : recap(s)}
    <div class="grid"><div class="card"><h2>Momentum</h2>${chart(s)}</div><div class="card"><h2>Impact players</h2>${leaders(s)}</div></div>
    <div class="grid"><div class="card"><h2>Matchups</h2>${schedule(s)}</div><div class="card"><h2>Play by play</h2>${feed(s)}</div></div>
    <div class="actions"><button class="btn" data-do="tv">📺 Big screen mode</button><button class="btn" data-do="share">Share the score</button></div>`;
}

function tvView() {
  const s = S.state;
  return `${banner(s)}${board(s)}${strip(s)}<div class="row"><h2>${esc(s.title)}</h2><button class="btn ghost" data-do="tv">Exit big screen</button></div>`;
}

const serveButtons = (action, label) => `<div class="actions">${[0, 1].map(t =>
  `<button class="btn big ${side(t)}" data-do="${action}" data-t="${t}">${label}: ${TEAMS[t]} serves</button>`).join('')}</div>`;

const undoButton = () => `<button class="btn" data-do="undo"${S.canUndo ? '' : ' disabled'}>↶ Undo</button>`;

function scoreView() {
  const s = S.state;
  if (!isHost()) return '<div class="card"><p>Scoring is for hosts.</p></div>';
  if (tieNeeded(s)) return showdownView();
  const i = liveIndex(s), n = nextIndex(s);
  if (i < 0) {
    if (n < 0) return `${banner(s)}${board(s)}${strip(s)}<div class="actions"><a class="btn primary" href="#live">See the result sheet</a>${undoButton()}</div>${amendCard(s)}`;
    const ready = s.teams.every(t => t.locked);
    return `${board(s)}${strip(s)}<div class="card"><h2>Game ${n + 1}</h2>
      <p><b class="blue-t">${esc(s.teams[0].lineups[n].join(' & '))}</b> vs <b class="red-t">${esc(s.teams[1].lineups[n].join(' & '))}</b></p>
      <label for="court${n}">Court</label>${courtInput(s.games[n], n)}
      ${plan(s.games[n]) ? `<p>${plan(s.games[n])}</p>` : ''}
      ${!ready ? '' : s.games[n].firstServe === null ? `<p>Coin toss done? Pick who serves first.</p>${serveButtons('start', 'Start')}`
    : `<div class="actions"><button class="btn big ${side(s.games[n].firstServe)}" data-do="start" data-t="${s.games[n].firstServe}">Start game ${n + 1}</button></div>
      <p class="small">Changed at the court? <button class="btn ghost" data-do="start" data-t="${1 - s.games[n].firstServe}">Start with ${TEAMS[1 - s.games[n].firstServe]} serving</button></p>`}
      ${ready ? ''
    : `<div class="callout warn">Waiting on ${s.teams.map((t, k) => (t.locked ? null : TEAMS[k])).filter(Boolean).join(' and ')} to lock a lineup.</div><a class="btn primary" href="#teams">Go to lineups</a>`}
      <div class="actions">${undoButton()}</div></div>${amendCard(s)}`;
  }
  const g = s.games[i], over = isFinal(g.scores);
  return `${banner(s)}${board(s)}
    ${over ? `<div class="actions"><button class="btn primary big" data-do="end">✓ Confirm final ${g.scores.join('–')}</button>${undoButton()}</div>` : `
    <p class="small">Tap whoever <b>won the rally</b>. Points, second server and side-outs are handled for you.</p>
    <div class="rally">${[0, 1].map(t => `<button class="r${t}" data-do="rally" data-t="${t}">${TEAMS[t]}<span>${g.serving === t ? 'Point' : g.server === 1 ? 'To second server' : 'Side out'} · press ${t ? 'R' : 'B'}</span></button>`).join('')}</div>
    <div class="actions" style="margin:0 0 14px">${undoButton()}</div>`}
    <div class="grid">${[0, 1].map(t => bench(s, g, t)).join('')}</div>
    <details class="card"><summary><b>Fix the score or server</b></summary>
      <div class="actions">${[0, 1].map(t => `<button class="btn" data-do="adjust" data-t="${t}" data-d="1">${TEAMS[t]} +1</button><button class="btn" data-do="adjust" data-t="${t}" data-d="-1">${TEAMS[t]} −1</button>`).join('')}</div>
      <div class="actions">${[0, 1].flatMap(t => [1, 2].map(n2 => `<button class="btn ghost" data-do="serve" data-t="${t}" data-n="${n2}">${TEAMS[t]} server ${n2}</button>`)).join('')}</div>
    </details>
    ${strip(s)}${amendCard(s)}${commandCard()}`;
}

function bench(s, g, t) {
  const off = s.teams[t].players.map(p => p.name).filter(p => !g.active[t].includes(p));
  const opts = list => list.map(n => `<option>${esc(n)}</option>`).join('');
  return `<div class="card"><h3 class="${side(t)}-t">${TEAMS[t]} bench</h3>
    <div class="row small"><span>Subs ${subsUsed(s, t)}/${MAX_SUBS}</span><span>Timeouts ${timeoutsUsed(s, t)}/${MAX_TIMEOUTS}</span></div>
    <label>Out → in</label><div class="lineup" style="grid-template-columns:1fr 1fr"><select id="out${t}">${opts(g.active[t])}</select><select id="in${t}">${opts(off)}</select></div>
    <label class="check"><input type="checkbox" id="injury${t}"> Injury (no count, any score)</label>
    <div class="actions"><button class="btn" data-do="sub" data-t="${t}">Substitute</button>
    <button class="btn" data-do="timeout" data-t="${t}"${timeoutsUsed(s, t) >= MAX_TIMEOUTS ? ' disabled' : ''}>⏱ Timeout 30s</button></div>
    ${canSubNow(g, false) ? (g.sideOut ? '' : '<p class="small">Tactical subs go in at a side-out or timeout.</p>') : '<p class="small">Tactical subs open when a team reaches 6.</p>'}</div>`;
}

function commandCard() {
  return `<details class="card"><summary><b>Type a command</b></summary>
    <form data-form="command"><label for="command">Command</label><input id="command" placeholder="Blue wins 11-7" autocomplete="off">
    <p class="small">Try: score · Blue rally · Red timeout · Substitute Dave for Pri · Blue wins 11-7 · undo</p><button class="btn">Run</button></form></details>`;
}

function showdownView() {
  const s = S.state, pair = tiePair(s);
  const order = `<div class="card"><h2>Rotation order</h2><table><thead><tr><th>Rotation</th><th>Blue</th><th>Red</th></tr></thead><tbody>
    ${RANK_LABELS.map((r, i) => `<tr><td>${tieRound(s) % 5 === i && s.tie.started ? '▶ ' : ''}${r}</td><td class="blue-t">${esc(s.teams[0].rank[i])}</td><td class="red-t">${esc(s.teams[1].rank[i])}</td></tr>`).join('')}</tbody></table></div>`;
  if (!s.tie.started) {
    return `${banner(s)}${board(s)}<div class="card"><h2>Singles Showdown</h2><p>One game to 11, win by two. Players rotate every three points.</p>${serveButtons('tieStart', 'Start')}<div class="actions">${undoButton()}</div></div>${amendCard(s)}${order}`;
  }
  const over = isFinal(s.tie.scores);
  return `${banner(s)}${board(s)}${s.tie.done ? '' : over
    ? '<div class="actions"><button class="btn primary big" data-do="tieEnd">✓ Confirm result</button></div>'
    : `<div class="rally">${[0, 1].map(t => `<button class="r${t}" data-do="tieRally" data-t="${t}">${esc(pair[t])}<span>${s.tie.serving === t ? 'Point' : 'Takes the serve'}</span></button>`).join('')}</div>`}
    <div class="actions" style="margin:0 0 14px">${undoButton()}</div>${order}`;
}

const draftFor = t => (draft && draft.t === t ? draft.data : structuredClone(S.state.teams[t]));

function teamsView() {
  const s = S.state;
  if (S.role === 'public') return '<div class="card"><p>Lineups are managed by the captains.</p></div>';
  const mine = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : null;
  const t = mine ?? capTab;
  const data = draftFor(t), frozen = started(s), off = data.locked || frozen ? ' disabled' : '';
  const names = data.players.map(p => p.name);
  const problems = lineupProblems(data);
  const options = selected => `<option value="">Pick…</option>${names.map(n => `<option${n === selected ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;
  const tabs = mine === null ? `<div class="actions" style="margin:0 0 14px">${[0, 1].map(k =>
    `<button class="btn ${k === t ? side(k) : ''}" data-do="tab" data-t="${k}">${TEAMS[k]} ${s.teams[k].locked ? '🔒' : ''}</button>`).join('')}</div>` : '';
  return `<h1 class="${side(t)}-t">${TEAMS[t]}</h1>${tabs}
    ${frozen ? '<div class="callout">Play has started. Rosters are frozen.</div>' : data.locked ? '<div class="callout">Locked in. Your lineup stays hidden from the other captain until the first serve.</div>' : ''}
    <div class="grid"><div class="card"><h2>Roster</h2><label>Name · ${s.ratingType ? `${s.ratingType} rating` : 'rating'} · DUPR ID</label>
      ${data.players.map((p, i) => `<div class="roster">
        <input aria-label="Player ${i + 1} name" value="${esc(p.name)}" id="name${i}" data-field="name" data-i="${i}"${off}>
        <input aria-label="${esc(p.name)} rating" value="${esc(p.rating)}" type="number" inputmode="decimal" min="0.1" max="10" step="0.001" placeholder="Rating" id="rating${i}" data-field="rating" data-i="${i}"${off}>
        <input aria-label="${esc(p.name)} DUPR ID" value="${esc(p.duprId)}" placeholder="DUPR ID" id="duprId${i}" data-field="duprId" data-i="${i}"${off}></div>`).join('')}
      <label for="captain">Captain</label><select id="captain" data-field="captain"${off}>${options(data.captain)}</select>
      ${data.players.every(p => Number(p.rating) > 0) ? `<label>Showdown order</label><div class="chips">${rankPlayers(data).map((n, i) => `<span class="chip">${i + 1}. ${esc(n)}</span>`).join('')}</div>` : ''}
    </div>
    <div class="card"><div class="row"><h2>Starting pairs</h2><button class="btn ghost" data-do="shuffle"${off}>🎲 Shuffle</button></div>
      ${data.lineups.map((pair, i) => `<div class="lineup"><b>G${i + 1}</b>${pair.map((n, j) => `<select aria-label="Game ${i + 1} player ${j + 1}" id="line${i}-${j}" data-field="lineup" data-i="${i}" data-j="${j}"${off}>${options(n)}</select>`).join('')}</div>`).join('')}
      <label>Starts</label><div class="chips">${Object.entries(startCounts(data)).map(([n, c]) => `<span class="chip ${c === 2 ? 'ok' : 'bad'}">${esc(n)} ${c}/2</span>`).join('')}</div>
      ${frozen ? '' : data.locked
    ? '<div class="actions"><button class="btn" data-do="unlock">Reopen lineup</button></div>'
    : `${problems.length ? `<div class="callout warn">${esc(problems[0])}</div>` : '<div class="callout">Ready to lock.</div>'}
      <div class="actions"><button class="btn primary big" data-do="lock"${problems.length ? ' disabled' : ''}>🔒 Lock lineup</button></div>`}
    </div></div>`;
}

function setupView() {
  const s = S.state;
  if (!isHost()) return '<div class="card"><p>Setup is for hosts.</p></div>';
  const invites = S.role === 'owner' && !demo ? `<div class="card"><h2>Invite links</h2><p>Single use, valid 48 hours. Send each one privately.</p>
    ${[['blue', 'Blue captain'], ['red', 'Red captain'], ['admin', 'Co-host']].map(([r, l]) => `<div class="row" style="margin-bottom:8px"><b>${l}</b>
    <span><button class="btn" data-do="invite" data-r="${r}">Create link</button> <button class="btn ghost" data-do="revoke" data-r="${r}">Revoke access</button></span></div>`).join('')}</div>` : '';
  return `<h1>Setup</h1><div class="grid"><div class="card"><h2>Event</h2>
    <label for="title">Name</label><input id="title" value="${esc(s.title)}" data-setting="title">
    <label for="date">Date</label><input id="date" type="date" value="${esc(s.date)}" data-setting="date">
    <label for="ratingType">DUPR rating used for the Showdown</label><select id="ratingType" data-setting="ratingType">
    ${[['', 'Not decided'], ['singles', 'Singles'], ['doubles', 'Doubles']].map(([v, l]) => `<option value="${v}"${s.ratingType === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    ${demo ? '' : `<label class="check"><input type="checkbox" data-setting="public"${s.public ? ' checked' : ''}> Anyone with the address can watch the scoreboard</label>
    <p class="small">Spectators see names and scores, never ratings or DUPR IDs.</p>`}</div>
    <div class="card"><h2>Game plan</h2><p class="small">Court, who serves first and who chooses the side for each game. Change any of them until that game starts.</p>
    <div class="actions" style="margin:0"><button class="btn ghost" data-do="alternate" data-t="0">Alternate, Blue serves game 1</button><button class="btn ghost" data-do="alternate" data-t="1">Alternate, Red serves game 1</button><button class="btn ghost" data-do="alternate" data-t="">Clear</button></div>
    ${s.games.map((g, i) => `<label for="court${i}">Game ${i + 1}</label><div class="plan">${courtInput(g, i)}${presetSelect(g, i, 'serve', 'Serves')}${presetSelect(g, i, 'side', 'Side')}</div>`).join('')}</div>
    <div class="card"><h2>Match file</h2><p>Download a backup after the match.</p><div class="actions">
    <button class="btn" data-do="export">Download backup</button><button class="btn" data-do="import">Restore backup</button>
    <button class="btn" data-do="reset">Reset match</button></div></div></div>${invites}`;
}

function rulesView() {
  const card = (h, items) => `<div class="card"><h2>${h}</h2><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></div>`;
  return `<h1>How it works</h1><div class="grid">
    ${card('Five doubles games', ['Five players a side, two on court.', 'Every player starts exactly twice.', 'To 11, win by two, side-out scoring.', 'All five games are always played.', 'First serve and choice of side can be preset for each game.'])}
    ${card('One team total', [`Every point counts, plus ${BONUS} for each game won.`, 'Higher total wins the match.', 'Level totals go to the Singles Showdown.'])}
    ${card('Subs and timeouts', [`${MAX_SUBS} tactical subs per team per match.`, 'Starters stay until a team reaches 6, injury excepted.', 'Tactical subs only at a side-out or timeout.', 'Injury subs do not use up a tactical sub.', `${MAX_TIMEOUTS} timeouts of 30 seconds per team.`])}
    ${card('Singles Showdown', ['One game to 11, win by two.', 'Order: highest, lowest, 2nd highest, 2nd lowest, middle.', 'Rotate every three combined points.', 'Serve carries through each rotation.', 'No rotation on the winning point.', 'Decide singles or doubles DUPR before locking.'])}</div>`;
}

function signInView() {
  return `<div class="card" style="max-width:440px;margin:30px auto"><h1>Sign in</h1><p>Captains: open the invite link you were sent. Hosts: enter the host code.</p>
    <form data-form="login"><label for="code">Host code</label><input id="code" type="password" autocomplete="current-password">
    <div class="actions"><button class="btn primary big">Sign in</button></div></form></div>`;
}

const VIEWS = { live: liveView, score: scoreView, teams: teamsView, setup: setupView, rules: rulesView, tv: tvView, signin: signInView };

function currentView() {
  const v = location.hash.slice(1);
  if (!S.role) return v === 'rules' ? 'rules' : 'signin';
  return VIEWS[v] && v !== 'signin' ? v : S.role === 'blue' || S.role === 'red' ? 'teams' : 'live';
}

let shownScores = {};
function render() {
  const v = currentView();
  const links = !S.role ? [] : [['live', 'Live'], ...(isHost() ? [['score', 'Score']] : []), ...(S.role !== 'public' ? [['teams', 'Lineups']] : []), ...(isHost() ? [['setup', 'Setup']] : []), ['rules', 'Rules']];
  $('#nav').innerHTML = links.map(([k, l]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  $('#who').hidden = demo || !S.role;
  $('#who').textContent = S.role === 'public' ? 'Sign in' : 'Sign out';
  $('#sound').textContent = sound ? '🔊' : '🔇';
  document.body.classList.toggle('tv', v === 'tv');
  // Keep what the user has open or typed across a live update.
  const open = [...main.querySelectorAll('details')].map(d => d.open);
  const focus = document.activeElement?.id, typed = focus && document.activeElement.value;
  main.innerHTML = VIEWS[v]();
  main.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
  if (focus && $(`#${focus}`)) { const el = $(`#${focus}`); if (el.type !== 'checkbox' && typed) el.value = typed; el.focus(); }
  main.querySelectorAll('[data-score]').forEach(el => {
    const key = el.dataset.score;
    if (key in shownScores && shownScores[key] !== el.textContent) el.classList.add('pop');
    shownScores[key] = el.textContent;
  });
  keepAwake(v === 'score' || v === 'tv');
}

let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; });
    } else if (!on && wake) await wake.release();
  } catch { /* not supported */ }
}

/* ---------- input ---------- */

function ask(title, body, okLabel = 'Confirm') {
  const d = $('#dialog');
  d.innerHTML = `<h2>${esc(title)}</h2>${body}<form method="dialog" class="actions"><button class="btn primary" value="ok">${esc(okLabel)}</button><button class="btn" value="no">Cancel</button></form>`;
  d.returnValue = 'no';
  d.showModal();
  return new Promise(res => d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }));
}

async function saveTeam(data, lock) {
  const t = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : capTab;
  const sent = draft = { t, data };
  // Keep newer edits if the user typed more while this one was saving.
  if (await act({ type: 'team', team: t, data: structuredClone(data), lock }) && draft === sent) draft = null;
  render();
}

function download(data, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// No two rallies end within a third of a second, so this only swallows double taps.
function rally(type, team) {
  if (Date.now() - lastRally < 350) return;
  lastRally = Date.now();
  navigator.vibrate?.(20);
  act({ type, team });
}

const HANDLERS = {
  rally: d => rally('rally', +d.t),
  tieRally: d => rally('tieRally', +d.t),
  start: d => act({ type: 'start', team: +d.t }),
  tieStart: d => act({ type: 'tieStart', team: +d.t }),
  tieEnd: () => act({ type: 'tieEnd' }),
  end: () => act({ type: 'end' }),
  undo: () => act({ type: 'undo' }),
  timeout: d => act({ type: 'timeout', team: +d.t }),
  adjust: d => act({ type: 'adjust', team: +d.t, delta: +d.d }),
  serve: d => act({ type: 'serve', team: +d.t, server: +d.n }),
  sub: d => act({ type: 'sub', team: +d.t, out: $(`#out${d.t}`).value, in: $(`#in${d.t}`).value, injury: $(`#injury${d.t}`).checked }),
  alternate: d => act({ type: 'preset', all: d.t === '' ? null : +d.t }),
  tab: d => { capTab = +d.t; draft = null; render(); },
  lock: () => { const t = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : capTab; saveTeam(draftFor(t), true); },
  unlock: () => { const t = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : capTab; saveTeam(draftFor(t), false); },
  shuffle: () => {
    const t = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : capTab, data = draftFor(t);
    data.lineups = shuffleLineup(data.players.map(p => p.name));
    saveTeam(data, false);
  },
  sound: () => { sound = !sound; store.set('lab-sound', sound ? 'on' : 'off'); render(); if (sound) tones([660, 990]); },
  tv: () => {
    const entering = currentView() !== 'tv';
    location.hash = entering ? 'tv' : 'live';
    if (entering) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen();
  },
  share: async () => {
    const s = S.state, t = totals(s);
    const text = winner(s) !== null ? resultText(s)
      : `${s.title}: Blue ${t.total[0]} – Red ${t.total[1]} (${t.completed}/5 games)${s.tie.started ? `, Showdown ${s.tie.scores[0]}–${s.tie.scores[1]}` : ''}${s.public ? ` ${location.origin}` : ''}`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Score copied'); }
    } catch (err) { if (err.name !== 'AbortError') toast(text); }
  },
  copyResult: async () => {
    const text = resultText(S.state);
    try { await navigator.clipboard.writeText(text); toast('Result copied'); } catch { ask('Result', `<textarea readonly rows="10" style="width:100%">${esc(text)}</textarea>`, 'Done'); }
  },
  print: () => window.print(),
  account: async () => {
    if (S.role === 'public') { Object.assign(S, { role: null }); render(); return; }
    await api('api/logout', {}).catch(() => {});
    location.reload();
  },
  invite: async d => {
    try {
      const { url } = await api('api/invite', { role: d.r });
      if (await ask('Private invite link', `<p>Single use, valid 48 hours.</p><input readonly value="${esc(url)}">`, 'Copy')) {
        await navigator.clipboard.writeText(url);
        toast('Invite copied');
      }
    } catch (err) { toast(err.message); }
  },
  revoke: async d => {
    if (!await ask('Revoke access?', '<p>Signs that person out and cancels their unused links.</p>', 'Revoke')) return;
    try { await api('api/revoke', { role: d.r }); toast('Access revoked'); refresh(); } catch (err) { toast(err.message); }
  },
  export: async () => {
    try { download(demo ? { type: 'lab-match-v2', events } : await api('api/backup', {}), 'the-lab-match.json'); } catch (err) { toast(err.message); }
  },
  import: () => { $('#file').value = ''; $('#file').click(); },
  reset: async () => {
    if (await ask('Reset the match?', '<p>Clears lineups, ratings and scores. This cannot be undone, so download a backup first.</p>', 'Reset')) { draft = null; act({ type: 'reset' }); }
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-do]');
  if (el && !el.disabled) HANDLERS[el.dataset.do]?.(el.dataset);
});

main.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.setting) {
    act({ type: 'settings', [el.dataset.setting]: el.type === 'checkbox' ? el.checked : el.value });
    return;
  }
  if (el.dataset.preset) {
    const game = +el.dataset.i, team = el.value === '' ? null : +el.value, g = S.state.games[game];
    // By default the team that is not serving gets the choice of side.
    act(el.dataset.preset === 'side' ? { type: 'preset', game, side: team }
      : { type: 'preset', game, serve: team, ...(g.sideChoice === null && team !== null ? { side: 1 - team } : {}) });
    return;
  }
  if (el.dataset.court) {
    act({ type: 'court', game: +el.dataset.court, court: el.value });
    return;
  }
  if (!el.dataset.field) return;
  const t = S.role === 'blue' ? 0 : S.role === 'red' ? 1 : capTab;
  const data = draftFor(t), { field, i, j } = el.dataset;
  if (field === 'captain') data.captain = el.value;
  else if (field === 'lineup') data.lineups[i][j] = el.value;
  else if (field === 'name') {
    const old = data.players[i].name, name = el.value.trim();
    if (!name || data.players.some((p, k) => k !== +i && p.name.toLowerCase() === name.toLowerCase())) { toast('Names must be filled and unique.'); render(); return; }
    data.players[i] = { name, rating: '', duprId: '' };
    data.lineups = data.lineups.map(pair => pair.map(n => (n === old ? name : n)));
    if (data.captain === old) data.captain = '';
  } else data.players[i][field] = el.value;
  draft = { t, data };
  // Unfilled lineup slots stay local until they can be saved.
  setTimeout(() => {
    if (data.lineups.every(p => p.every(Boolean))) saveTeam(data, false); else render();
  });
});

main.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.dataset.form === 'login') {
    try {
      await api('api/login', { code: $('#code').value });
      location.hash = 'score';
      location.reload();
    } catch (err) { toast(err.message); }
    return;
  }
  if (e.target.dataset.form === 'amend') {
    const game = +$('#amendGame').value, scores = [+$('#amendBlue').value, +$('#amendRed').value];
    if (await ask(`Correct game ${game + 1}?`, `<p>Change ${S.state.games[game].scores.join('–')} to ${scores.join('–')}. Team totals update to match.</p>`, 'Save')) act({ type: 'amend', game, scores });
    return;
  }
  const input = $('#command'), action = parseCommand(input.value, S.state);
  if (!action) return toast('Command not recognised.');
  if (action.type === 'show') {
    const t = totals(S.state);
    return toast(`Blue ${t.total[0]} · Red ${t.total[1]} · ${t.completed}/5 games`);
  }
  if (await ask('Run this command?', `<p>${esc(input.value)}</p>`) && await act(action)) { const el = $('#command'); if (el) el.value = ''; }
});

document.addEventListener('keydown', e => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || currentView() !== 'score' || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || $('#dialog').open) return;
  const k = e.key.toLowerCase(), team = k === 'b' ? 0 : k === 'r' ? 1 : null;
  if (team !== null && liveIndex(S.state) >= 0) rally('rally', team);
  else if (team !== null && S.state.tie.started) rally('tieRally', team);
  else if (k === 'u' && S.canUndo) act({ type: 'undo' });
});

$('#file').addEventListener('change', async e => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (data.type !== 'lab-match-v2' || !Array.isArray(data.events)) throw new Error('That file is not a match backup.');
    if (!await ask('Replace the current match?', '<p>Everything on screen is replaced by the backup.</p>', 'Restore')) return;
    draft = null;
    if (demo) {
      replay(data.events);
      events = data.events;
      store.set('lab-demo-events', JSON.stringify(events));
      accept(localView());
    } else accept(await api('api/restore', data));
    toast('Backup restored');
  } catch (err) { toast(err.message); }
});

setInterval(() => document.querySelectorAll('[data-since]').forEach(el => { el.textContent = span(+el.dataset.since); }), 1000);
setInterval(() => document.querySelectorAll('[data-until]').forEach(el => {
  const left = remaining(+el.dataset.until);
  el.textContent = left || 'Play on';
  if (!left) { el.removeAttribute('data-until'); tones([880, 880, 880]); }
}), 250);
addEventListener('beforeunload', e => { if (pending.length) e.preventDefault(); });
addEventListener('hashchange', () => { draft = null; render(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refresh(); render(); } });
boot();
