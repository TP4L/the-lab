/* THE LAB · Body Scan — core logic.
   Pure functions only: no DOM, no storage. Loaded by body-scan.html in the
   browser (as window.BodyScanCore) and by the tests in Node. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BodyScanCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;

  /* ---------- regions ----------
     Shapes are drawn for the left half of the picture and mirrored.
     Front view: the picture's left is the person's RIGHT.
     Back view:  the picture's left is the person's LEFT. */
  var FRONT = [
    ['head', 'head / face', 'C', 'upper', { e: [100, 24, 17, 20] }],
    ['jaw', 'jaw', 'C', 'upper', { r: [87, 38, 26, 13, 6] }],
    ['neck', 'front of neck', 'C', 'upper', { r: [91, 53, 18, 15, 4] }],
    ['shoulder', 'front of shoulder', 'S', 'upper', { e: [62, 84, 15, 12] }],
    ['chest', 'chest', 'S', 'upper', { r: [78, 72, 21, 36, 6] }],
    ['abdomen', 'abdomen', 'C', 'upper', { r: [80, 111, 40, 43, 8] }],
    ['upperarm', 'biceps', 'S', 'upper', { r: [48, 99, 17, 51, 8] }],
    ['forearm', 'inner forearm', 'S', 'upper', { r: [42, 153, 16, 50, 7] }],
    ['hand', 'hand / wrist', 'S', 'upper', { e: [48, 217, 9, 12] }],
    ['hip', 'hip / groin', 'S', 'lower', { r: [78, 157, 21, 25, 6] }],
    ['thigh', 'front of thigh', 'S', 'lower', { r: [74, 185, 25, 76, 10] }],
    ['knee', 'knee', 'S', 'lower', { e: [86, 274, 11, 11] }],
    ['shin', 'shin', 'S', 'lower', { r: [77, 288, 19, 80, 8] }],
    ['foot', 'ankle / foot', 'S', 'lower', { e: [86, 383, 12, 13] }]
  ];
  var BACK = [
    ['headb', 'back of head', 'C', 'upper', { e: [100, 24, 17, 20] }],
    ['neckb', 'back of neck', 'C', 'upper', { r: [91, 46, 18, 19, 4] }],
    ['trap', 'upper trapezius', 'S', 'upper', { r: [70, 67, 29, 11, 5] }],
    ['shoulderb', 'back of shoulder', 'S', 'upper', { e: [60, 90, 13, 12] }],
    ['upback', 'shoulder blade area', 'S', 'upper', { r: [76, 81, 23, 30, 6] }],
    ['midback', 'mid back', 'S', 'upper', { r: [78, 113, 21, 21, 5] }],
    ['lowback', 'lower back', 'S', 'lower', { r: [78, 136, 21, 22, 5] }],
    ['triceps', 'triceps', 'S', 'upper', { r: [46, 104, 17, 47, 8] }],
    ['forearmb', 'outer forearm', 'S', 'upper', { r: [41, 154, 16, 50, 7] }],
    ['glute', 'glute', 'S', 'lower', { r: [75, 160, 24, 29, 9] }],
    ['ham', 'hamstring', 'S', 'lower', { r: [74, 191, 25, 70, 10] }],
    ['kneeb', 'back of knee', 'S', 'lower', { e: [86, 274, 11, 11] }],
    ['calf', 'calf', 'S', 'lower', { r: [76, 288, 20, 78, 9] }],
    ['heel', 'achilles / heel', 'S', 'lower', { e: [86, 382, 11, 13] }]
  ];

  function mirror(shape) {
    if (shape.e) return { e: [200 - shape.e[0], shape.e[1], shape.e[2], shape.e[3]] };
    return { r: [200 - shape.r[0] - shape.r[2], shape.r[1], shape.r[2], shape.r[3], shape.r[4]] };
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function buildRegions() {
    var out = [];
    [['f', FRONT, 'R'], ['b', BACK, 'L']].forEach(function (v) {
      var view = v[0], nearSide = v[2], farSide = nearSide === 'R' ? 'L' : 'R';
      v[1].forEach(function (d) {
        var key = d[0], name = d[1], zone = d[3], shape = d[4];
        if (d[2] === 'C') {
          out.push({ id: view + '-' + key + '-C', key: key, view: view, side: 'C', zone: zone, name: name, label: cap(name), shape: shape, pair: null });
        } else {
          [[nearSide, shape], [farSide, mirror(shape)]].forEach(function (s) {
            var side = s[0];
            out.push({
              id: view + '-' + key + '-' + side, key: key, view: view, side: side, zone: zone, name: name,
              label: (side === 'L' ? 'Left ' : 'Right ') + name, shape: s[1],
              pair: view + '-' + key + '-' + (side === 'L' ? 'R' : 'L')
            });
          });
        }
      });
    });
    return out;
  }
  var REGIONS = buildRegions();
  var REGION_BY_ID = {};
  REGIONS.forEach(function (r) { REGION_BY_ID[r.id] = r; });

  var PRESETS = [
    { id: 'quick', label: 'Quick · neck, jaw and shoulders', regions: ['b-neckb-C', 'b-trap-L', 'b-trap-R', 'b-shoulderb-L', 'b-shoulderb-R', 'b-upback-L', 'b-upback-R', 'f-jaw-C'] },
    { id: 'upper', label: 'Upper body', regions: REGIONS.filter(function (r) { return r.zone === 'upper'; }).map(function (r) { return r.id; }) },
    { id: 'lower', label: 'Lower body', regions: REGIONS.filter(function (r) { return r.zone === 'lower'; }).map(function (r) { return r.id; }) },
    { id: 'full', label: 'Full body · every site', regions: REGIONS.map(function (r) { return r.id; }) }
  ];

  /* ---------- metrics ----------
     rel: the "notable" threshold is a fraction of the reference value.
     worse: which direction is the unwanted one. */
  var METRICS = [
    { id: 'tight', label: 'Tightness', short: 'Tight', unit: '/10', source: 'self-rated', min: 0, max: 10, notable: 2, rel: false, worse: 'up' },
    { id: 'pain', label: 'Pain', short: 'Pain', unit: '/10', source: 'self-rated', min: 0, max: 10, notable: 2, rel: false, worse: 'up' },
    { id: 'force', label: 'Pressure tolerated', short: 'Pressure', unit: 'kg', source: 'probe', notable: 0.2, rel: true, worse: 'down' },
    { id: 'emg', label: 'Resting muscle activity', short: 'EMG', unit: 'mV', source: 'probe', notable: 0.3, rel: true, worse: 'up' },
    { id: 'temp', label: 'Skin temperature', short: 'Temp', unit: '°C', source: 'probe', notable: 0.5, rel: false, worse: 'either' }
  ];
  var METRIC_BY_ID = {};
  METRICS.forEach(function (m) { METRIC_BY_ID[m.id] = m; });

  /* ---------- feelings ----------
     The app's own word list: each feeling with a suggested replacement.
     People can type their own for either. */
  var FEELINGS = [
    { group: 'Self', items: [["don't like myself", 'I like myself'], ["don't love myself", 'I love myself'], ["can't accept myself", 'I accept myself'], ["don't trust myself", 'I trust myself']] },
    { group: 'Fear', items: [['afraid', 'safe'], ['anxious', 'calm'], ['worried', 'trusting'], ['overwhelmed', 'capable'], ['insecure', 'secure'], ['panicked', 'steady']] },
    { group: 'Anger', items: [['angry', 'peaceful'], ['resentful', 'forgiving'], ['frustrated', 'patient'], ['irritated', 'at ease'], ['bitter', 'accepting'], ['jealous', 'content']] },
    { group: 'Sadness', items: [['sad', 'comforted'], ['grieving', 'consoled'], ['lonely', 'connected'], ['hopeless', 'hopeful'], ['disappointed', 'at peace with it'], ['empty', 'fulfilled']] },
    { group: 'Shame', items: [['ashamed', 'worthy'], ['guilty', 'forgiven'], ['unworthy', 'valued'], ['embarrassed', 'self-accepting'], ['rejected', 'belonging'], ['inadequate', 'enough']] },
    { group: 'Pressure', items: [['stressed', 'relaxed'], ['rushed', 'unhurried'], ['burdened', 'supported'], ['trapped', 'free'], ['controlled', 'in charge of myself'], ['exhausted', 'restored']] }
  ];
  function replacementFor(feeling) {
    for (var g = 0; g < FEELINGS.length; g++) {
      for (var i = 0; i < FEELINGS[g].items.length; i++) {
        if (FEELINGS[g].items[i][0] === feeling) return FEELINGS[g].items[i][1];
      }
    }
    return '';
  }

  /* ---------- small maths ---------- */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function mean(a) { if (!a.length) return null; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }
  function median(a) {
    if (!a.length) return null;
    var s = a.slice().sort(function (x, y) { return x - y; }), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function pearson(xs, ys) {
    var n = xs.length;
    if (n < 3 || ys.length !== n) return null;
    var mx = mean(xs), my = mean(ys), sxy = 0, sxx = 0, syy = 0;
    for (var i = 0; i < n; i++) { var dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    if (!sxx || !syy) return null;
    return sxy / Math.sqrt(sxx * syy);
  }
  function dayKey(t) {
    var d = new Date(t), m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /* ---------- per-region series ---------- */
  function seriesFor(readings, regionId, metric) {
    return readings.filter(function (r) { return r.region === regionId && isNum(r[metric]); })
      .sort(function (a, b) { return a.t - b.t; })
      .map(function (r) { return { t: r.t, v: r[metric], sim: !!r.sim }; });
  }
  /* Baseline = median of a region's first three readings. A change is only
     reported from the fourth reading on, so the latest value is never part of
     its own baseline. */
  function baselineOf(series) {
    if (series.length < 3) return null;
    return median(series.slice(0, 3).map(function (p) { return p.v; }));
  }
  function summarize(readings, regionId, metric) {
    var s = seriesFor(readings, regionId, metric);
    if (!s.length) return null;
    var m = METRIC_BY_ID[metric], base = baselineOf(s), latest = s[s.length - 1];
    var out = { n: s.length, latest: latest.v, t: latest.t, baseline: base, change: null, score: null, notable: false, sim: s.some(function (p) { return p.sim; }) };
    if (base !== null && s.length >= 4) {
      out.change = latest.v - base;
      out.score = m.rel ? (base ? out.change / base : null) : out.change;
      if (out.score !== null) {
        out.notable = m.worse === 'up' ? out.score >= m.notable : m.worse === 'down' ? out.score <= -m.notable : Math.abs(out.score) >= m.notable;
        out.improved = m.worse === 'up' ? out.score <= -m.notable : m.worse === 'down' ? out.score >= m.notable : false;
      }
    }
    return out;
  }
  function changesFromBaseline(readings) {
    var out = [];
    REGIONS.forEach(function (reg) {
      METRICS.forEach(function (m) {
        var s = summarize(readings, reg.id, m.id);
        if (s && (s.notable || s.improved)) out.push({ region: reg.id, label: reg.label, metric: m.id, latest: s.latest, baseline: s.baseline, change: s.change, score: s.score, improved: !!s.improved });
      });
    });
    return out.sort(function (a, b) { return (a.improved - b.improved) || Math.abs(b.score) - Math.abs(a.score); });
  }

  /* ---------- left vs right ---------- */
  function asymmetries(readings, maxGapMs) {
    var gap = maxGapMs || 36 * 3600000, out = [];
    REGIONS.forEach(function (reg) {
      if (reg.side !== 'L') return;
      METRICS.forEach(function (m) {
        var L = seriesFor(readings, reg.id, m.id), R = seriesFor(readings, reg.pair, m.id);
        if (!L.length || !R.length) return;
        var l = L[L.length - 1], r = R[R.length - 1];
        if (Math.abs(l.t - r.t) > gap) return;
        var diff = l.v - r.v, ref = (Math.abs(l.v) + Math.abs(r.v)) / 2;
        var score = m.rel ? (ref ? diff / ref : 0) : diff;
        if (Math.abs(score) < m.notable) return;
        out.push({ key: reg.key, view: reg.view, name: reg.name, metric: m.id, left: l.v, right: r.v, diff: diff, score: score, higher: diff > 0 ? 'L' : 'R', t: Math.max(l.t, r.t) });
      });
    });
    return out.sort(function (a, b) {
      var ma = METRIC_BY_ID[a.metric], mb = METRIC_BY_ID[b.metric];
      return Math.abs(b.score) / mb.notable - Math.abs(a.score) / ma.notable;
    });
  }

  /* ---------- feelings vs tension ----------
     For each feeling: average tightness on days the feeling was logged versus
     days it was not. Needs minDays of each before it reports anything. */
  function dailyMean(readings, metric, regionIds) {
    var by = {};
    readings.forEach(function (r) {
      if (!isNum(r[metric])) return;
      if (regionIds && regionIds.indexOf(r.region) < 0) return;
      var k = dayKey(r.t); (by[k] = by[k] || []).push(r[metric]);
    });
    var out = {};
    Object.keys(by).forEach(function (k) { out[k] = mean(by[k]); });
    return out;
  }
  function feelingLinks(checkins, readings, opts) {
    opts = opts || {};
    var minDays = opts.minDays || 3, metric = opts.metric || 'tight';
    var daily = dailyMean(readings, metric), days = Object.keys(daily), feelings = {};
    checkins.forEach(function (c) {
      var k = dayKey(c.t), f = feelings[c.feeling] = feelings[c.feeling] || {};
      f[k] = Math.max(f[k] || 0, isNum(c.intensity) ? c.intensity : 0);
    });
    var ready = [], waiting = [];
    Object.keys(feelings).forEach(function (name) {
      var withV = [], withoutV = [], xs = [], ys = [];
      days.forEach(function (k) {
        var present = Object.prototype.hasOwnProperty.call(feelings[name], k);
        (present ? withV : withoutV).push(daily[k]);
        xs.push(present ? feelings[name][k] : 0); ys.push(daily[k]);
      });
      if (withV.length >= minDays && withoutV.length >= minDays) {
        var a = mean(withV), b = mean(withoutV);
        ready.push({ feeling: name, daysWith: withV.length, daysWithout: withoutV.length, meanWith: a, meanWithout: b, diff: a - b, r: pearson(xs, ys) });
      } else {
        waiting.push({ feeling: name, daysWith: withV.length, daysWithout: withoutV.length, needWith: Math.max(0, minDays - withV.length), needWithout: Math.max(0, minDays - withoutV.length) });
      }
    });
    ready.sort(function (x, y) { return Math.abs(y.diff) - Math.abs(x.diff); });
    waiting.sort(function (x, y) { return (x.needWith + x.needWithout) - (y.needWith + y.needWithout); });
    return { ready: ready, waiting: waiting, days: days.length };
  }
  /* Where each feeling is felt: counts of body areas named in check-ins. */
  function feelingPlaces(checkins) {
    var by = {};
    checkins.forEach(function (c) {
      (c.regions || []).forEach(function (id) {
        if (!REGION_BY_ID[id]) return;
        var f = by[c.feeling] = by[c.feeling] || { feeling: c.feeling, total: 0, places: {} };
        f.total++; f.places[id] = (f.places[id] || 0) + 1;
      });
    });
    return Object.keys(by).map(function (k) {
      var f = by[k];
      return { feeling: f.feeling, total: f.total, places: Object.keys(f.places).map(function (id) { return { region: id, label: REGION_BY_ID[id].label, n: f.places[id] }; }).sort(function (a, b) { return b.n - a.n; }) };
    }).sort(function (a, b) { return b.total - a.total; });
  }
  /* Effect of working through a feeling: intensity before and after. */
  function workEffect(checkins) {
    var done = checkins.filter(function (c) { return c.work && isNum(c.work.after) && isNum(c.intensity); });
    if (!done.length) return { n: 0, before: null, after: null, byFeeling: [] };
    var by = {};
    done.forEach(function (c) { (by[c.feeling] = by[c.feeling] || []).push(c); });
    return {
      n: done.length,
      before: mean(done.map(function (c) { return c.intensity; })),
      after: mean(done.map(function (c) { return c.work.after; })),
      byFeeling: Object.keys(by).map(function (k) {
        return { feeling: k, n: by[k].length, before: mean(by[k].map(function (c) { return c.intensity; })), after: mean(by[k].map(function (c) { return c.work.after; })) };
      }).sort(function (a, b) { return b.n - a.n; })
    };
  }
  /* Consecutive days, ending today or yesterday, with a completed work-through. */
  function streak(checkins, feeling, now) {
    var days = {};
    checkins.forEach(function (c) { if (c.feeling === feeling && c.work) days[dayKey(c.t)] = true; });
    var d = new Date(now); d.setHours(12, 0, 0, 0);
    if (!days[dayKey(d.getTime())]) d.setDate(d.getDate() - 1);
    var n = 0;
    while (days[dayKey(d.getTime())]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function streaks(checkins, now) {
    var names = {};
    checkins.forEach(function (c) { if (c.work) names[c.feeling] = true; });
    return Object.keys(names).map(function (f) { return { feeling: f, days: streak(checkins, f, now) }; })
      .sort(function (a, b) { return b.days - a.days; });
  }

  /* ---------- units ---------- */
  var KG_PER_LB = 0.45359237;
  function forceOut(kg, unit) { return unit === 'lb' ? kg / KG_PER_LB : kg; }
  function forceIn(v, unit) { return unit === 'lb' ? v * KG_PER_LB : v; }
  function tempOut(c, unit) { return unit === 'F' ? c * 9 / 5 + 32 : c; }
  function tempIn(v, unit) { return unit === 'F' ? (v - 32) * 5 / 9 : v; }

  /* ---------- import / export ---------- */
  function emptyState() {
    return { version: 1, activeProfile: 'me', profiles: [{ id: 'me', name: 'Me' }], readings: [], checkins: [], settings: { force: 'kg', temp: 'C', forceScale: 1, script: '' } };
  }
  function csvCell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(rows) { return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n'; }
  function readingsCSV(state, profileId) {
    var rows = [['time', 'region', 'side', 'tightness_0_10', 'pain_0_10', 'pressure_tolerated_kg', 'resting_emg_mV', 'skin_temp_C', 'simulated', 'note']];
    state.readings.filter(function (r) { return r.profile === profileId; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (r) {
      var reg = REGION_BY_ID[r.region];
      rows.push([new Date(r.t).toISOString(), reg ? reg.label : r.region, reg ? reg.side : '', r.tight, r.pain, r.force, r.emg, r.temp, r.sim ? 'yes' : '', r.note || '']);
    });
    return toCSV(rows);
  }
  function checkinsCSV(state, profileId) {
    var rows = [['time', 'feeling', 'intensity_0_10', 'felt_in', 'what_was_happening', 'worked_through', 'replacement', 'intensity_after', 'minutes', 'mirror', 'simulated', 'note']];
    state.checkins.filter(function (c) { return c.profile === profileId; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (c) {
      var w = c.work || {};
      rows.push([new Date(c.t).toISOString(), c.feeling, c.intensity, (c.regions || []).map(function (id) { return REGION_BY_ID[id] ? REGION_BY_ID[id].label : id; }).join('; '), c.trigger || '', c.work ? 'yes' : '', w.replacement || '', w.after, w.minutes, w.mirror ? 'yes' : '', c.sim ? 'yes' : '', c.note || '']);
    });
    return toCSV(rows);
  }
  function numOrNull(v, lo, hi) { return isNum(v) && v >= lo && v <= hi ? v : null; }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
  /* Accepts anything, returns a clean state or throws with a plain reason. */
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.readings) || !Array.isArray(raw.checkins)) throw new Error('This file is not a Body Scan export.');
    var out = emptyState(), ids = {};
    out.profiles = (Array.isArray(raw.profiles) ? raw.profiles : []).filter(function (p) { return p && typeof p.id === 'string' && p.id && !ids[p.id] && (ids[p.id] = true); })
      .map(function (p) { return { id: p.id.slice(0, 40), name: str(p.name, 60) || 'Unnamed', sample: !!p.sample }; });
    if (!out.profiles.length) out.profiles = [{ id: 'me', name: 'Me' }];
    var known = {}; out.profiles.forEach(function (p) { known[p.id] = true; });
    out.activeProfile = known[raw.activeProfile] ? raw.activeProfile : out.profiles[0].id;
    out.readings = raw.readings.filter(function (r) { return r && known[r.profile] && REGION_BY_ID[r.region] && isNum(r.t); }).map(function (r) {
      return { id: str(r.id, 40) || uid(), profile: r.profile, t: r.t, region: r.region, tight: numOrNull(r.tight, 0, 10), pain: numOrNull(r.pain, 0, 10), force: numOrNull(r.force, 0, 50), emg: numOrNull(r.emg, 0, 5000), temp: numOrNull(r.temp, 10, 45), note: str(r.note, 2000), sim: !!r.sim };
    });
    out.checkins = raw.checkins.filter(function (c) { return c && known[c.profile] && isNum(c.t) && typeof c.feeling === 'string' && c.feeling.trim(); }).map(function (c) {
      var w = c.work && typeof c.work === 'object' ? { replacement: str(c.work.replacement, 200), after: numOrNull(c.work.after, 0, 10), minutes: numOrNull(c.work.minutes, 0, 1440), mirror: !!c.work.mirror } : null;
      return { id: str(c.id, 40) || uid(), profile: c.profile, t: c.t, feeling: c.feeling.trim().slice(0, 60), intensity: numOrNull(c.intensity, 0, 10), regions: (Array.isArray(c.regions) ? c.regions : []).filter(function (id) { return REGION_BY_ID[id]; }), trigger: str(c.trigger, 500), note: str(c.note, 2000), work: w, sim: !!c.sim };
    });
    var s = raw.settings || {};
    out.settings = { force: s.force === 'lb' ? 'lb' : 'kg', temp: s.temp === 'F' ? 'F' : 'C', forceScale: isNum(s.forceScale) && s.forceScale > 0 && s.forceScale < 1000 ? s.forceScale : 1, script: str(s.script, 6000) };
    return out;
  }
  var uidN = 0;
  function uid() { uidN++; return Date.now().toString(36) + '-' + uidN.toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

  /* ---------- sample data (made up, flagged sim:true) ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () { a += 0x6D2B79F5; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function sampleData(profileId, now, seed) {
    var rand = rng(seed || 7), readings = [], checkins = [], n = 0;
    var sites = [['b-trap-L', 5, 2.4, 60, 33.6], ['b-trap-R', 3, 3.3, 34, 33.2], ['b-neckb-C', 4, 2.8, 40, 33.9], ['f-jaw-C', 3, 2.2, 28, 33.4], ['b-lowback-L', 2, 4.4, 24, 32.8], ['b-lowback-R', 2, 4.5, 23, 32.8]];
    for (var d = 29; d >= 0; d--) {
      var noon = new Date(now); noon.setHours(8, 30, 0, 0); noon.setDate(noon.getDate() - d);
      var t = noon.getTime(), stressed = rand() < 0.42, angry = !stressed && rand() < 0.25, load = stressed ? 2.2 : angry ? 1.1 : 0;
      if (rand() < 0.12) continue; // a skipped day
      sites.forEach(function (s, i) {
        var up = i < 4 ? load : load * 0.2, drift = i === 0 ? (29 - d) * 0.04 : 0;
        var tight = clamp(Math.round(s[1] + up + drift + (rand() - 0.5) * 1.6), 0, 10);
        readings.push({ id: 's' + (n++), profile: profileId, t: t + i * 60000, region: s[0], tight: tight, pain: clamp(Math.round(tight - 2 + (rand() - 0.5) * 1.5), 0, 10),
          force: +clamp(s[2] - up * 0.25 - drift * 0.3 + (rand() - 0.5) * 0.5, 0.4, 9).toFixed(2), emg: Math.round(clamp(s[3] + up * 9 + drift * 12 + (rand() - 0.5) * 10, 5, 400)),
          temp: +(s[4] + (rand() - 0.5) * 0.3).toFixed(1), note: '', sim: true });
      });
      if (stressed || angry) {
        var before = clamp(Math.round(5 + rand() * 4), 0, 10), worked = rand() < 0.7;
        checkins.push({ id: 'c' + (n++), profile: profileId, t: t + 20 * 60000, feeling: stressed ? 'stressed' : 'angry', intensity: before, regions: stressed ? ['b-trap-L', 'b-neckb-C'] : ['f-jaw-C'],
          trigger: stressed ? 'Work deadline' : 'Argument', note: '', sim: true,
          work: worked ? { replacement: stressed ? 'I feel relaxed' : 'I feel peaceful', after: clamp(before - 2 - Math.round(rand() * 3), 0, 10), minutes: 5 + Math.round(rand() * 10), mirror: rand() < 0.5 } : null });
      }
    }
    return { readings: readings, checkins: checkins };
  }

  return {
    DAY: DAY, REGIONS: REGIONS, REGION_BY_ID: REGION_BY_ID, PRESETS: PRESETS, METRICS: METRICS, METRIC_BY_ID: METRIC_BY_ID,
    FEELINGS: FEELINGS, replacementFor: replacementFor,
    isNum: isNum, mean: mean, median: median, pearson: pearson, dayKey: dayKey,
    seriesFor: seriesFor, baselineOf: baselineOf, summarize: summarize, changesFromBaseline: changesFromBaseline,
    asymmetries: asymmetries, dailyMean: dailyMean, feelingLinks: feelingLinks, feelingPlaces: feelingPlaces,
    workEffect: workEffect, streak: streak, streaks: streaks,
    forceOut: forceOut, forceIn: forceIn, tempOut: tempOut, tempIn: tempIn,
    emptyState: emptyState, toCSV: toCSV, readingsCSV: readingsCSV, checkinsCSV: checkinsCSV, sanitize: sanitize, uid: uid, sampleData: sampleData
  };
});
