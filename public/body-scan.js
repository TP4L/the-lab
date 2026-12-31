/* THE LAB · Body Scan — page behaviour. Logic lives in body-scan-core.js. */
(function () {
  'use strict';
  var C = window.BodyScanCore, KEY = 'lab.bodyscan.v1';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---------- state ---------- */
  var state = load();
  var tip = $('#tip');
  var ui = {
    tab: 'scan', region: null, queue: [], mapMetric: 'tight', mapMode: 'latest',
    draft: {}, feel: newFeelDraft(), work: null, trendRegion: null, status: '', storageOk: true
  };
  function newFeelDraft() { return { feeling: '', custom: '', intensity: null, regions: [], trigger: '', note: '', when: '' }; }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return C.sanitize(JSON.parse(raw));
    } catch (e) { /* fall through to a fresh state */ }
    return C.emptyState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); ui.storageOk = true; }
    catch (e) { ui.storageOk = false; }
  }
  function profile() { return state.profiles.filter(function (p) { return p.id === state.activeProfile; })[0] || state.profiles[0]; }
  function myReadings() { var id = state.activeProfile; return state.readings.filter(function (r) { return r.profile === id; }); }
  function myCheckins() { var id = state.activeProfile; return state.checkins.filter(function (c) { return c.profile === id; }); }
  function say(msg) { ui.status = msg; var el = $('#status'); if (el) el.textContent = msg; }

  /* ---------- formatting ---------- */
  function fmtMetric(id, v, withUnit) {
    if (!C.isNum(v)) return '–';
    var u = '', out;
    if (id === 'force') { out = C.forceOut(v, state.settings.force).toFixed(1); u = ' ' + state.settings.force; }
    else if (id === 'temp') { out = C.tempOut(v, state.settings.temp).toFixed(1); u = ' °' + state.settings.temp; }
    else if (id === 'emg') { out = String(Math.round(v)); u = ' mV'; }
    else { out = String(Math.round(v * 10) / 10); u = '/10'; }
    return withUnit === false ? out : out + u;
  }
  function fmtChange(id, change, score) {
    var m = C.METRIC_BY_ID[id], sign = change > 0 ? '+' : '−';
    if (m.rel) return sign + Math.round(Math.abs(score) * 100) + '%';
    if (id === 'temp') return sign + (Math.abs(change) * (state.settings.temp === 'F' ? 9 / 5 : 1)).toFixed(1) + ' °' + state.settings.temp;
    return sign + (Math.round(Math.abs(change) * 10) / 10);
  }
  function fmtDate(t) { return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
  function fmtDateTime(t) { return new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function localInput(t) { var d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
  function whenToTime(v) { var t = v ? new Date(v).getTime() : NaN; return isFinite(t) && t <= Date.now() + 60000 ? t : Date.now(); }

  /* ---------- body map ---------- */
  function shapeTag(reg, attrs) {
    var s = reg.shape;
    return s.e ? '<ellipse cx="' + s.e[0] + '" cy="' + s.e[1] + '" rx="' + s.e[2] + '" ry="' + s.e[3] + '" ' + attrs + '/>'
      : '<rect x="' + s.r[0] + '" y="' + s.r[1] + '" width="' + s.r[2] + '" height="' + s.r[3] + '" rx="' + s.r[4] + '" ' + attrs + '/>';
  }
  function bodySvg(view, paint) {
    var regs = C.REGIONS.filter(function (r) { return r.view === view; });
    return '<svg class="body" viewBox="28 0 144 400" role="group" aria-label="' + (view === 'f' ? 'Front of body' : 'Back of body') + '">' +
      regs.map(function (reg) {
        var p = paint(reg);
        return shapeTag(reg, 'class="reg ' + (p.cls || '') + '" data-region="' + reg.id + '" data-act="' + p.act + '" tabindex="0" role="button" aria-pressed="' + (p.on ? 'true' : 'false') + '" aria-label="' + esc(reg.label + (p.tip ? ', ' + p.tip : '')) + '" data-tip="' + esc(reg.label + (p.tip ? ' · ' + p.tip : '')) + '"');
      }).join('') + '</svg>';
  }
  function mapValues() {
    var readings = myReadings(), metric = ui.mapMetric, vals = {}, lo = Infinity, hi = -Infinity;
    C.REGIONS.forEach(function (reg) {
      var s = C.summarize(readings, reg.id, metric);
      if (!s) return;
      vals[reg.id] = s;
      if (s.latest < lo) lo = s.latest; if (s.latest > hi) hi = s.latest;
    });
    var m = C.METRIC_BY_ID[metric];
    if (C.isNum(m.min)) { lo = m.min; hi = m.max; }
    return { vals: vals, lo: lo, hi: hi, metric: m };
  }
  function seqStep(v, lo, hi) { if (hi <= lo) return 3; return Math.max(1, Math.min(6, Math.ceil((v - lo) / (hi - lo) * 6) || 1)); }
  function divStep(score, notable) {
    if (score <= -notable) return 1; if (score <= -notable / 3) return 2;
    if (score < notable / 3) return 3; if (score < notable) return 4; return 5;
  }
  function scanPaint(mv) {
    return function (reg) {
      var s = mv.vals[reg.id], cls = '', tip = 'no reading yet';
      if (s) {
        tip = mv.metric.label.toLowerCase() + ' ' + fmtMetric(mv.metric.id, s.latest);
        if (ui.mapMode === 'latest') cls = 'seq' + seqStep(s.latest, mv.lo, mv.hi);
        else if (s.score !== null) { cls = 'div' + divStep(s.score, mv.metric.notable); tip += ' · ' + fmtChange(mv.metric.id, s.change, s.score) + ' vs baseline'; }
        else { cls = 'pending'; tip += ' · baseline needs ' + Math.max(1, 4 - s.n) + ' more'; }
      }
      var on = ui.region === reg.id;
      return { cls: cls + (on ? ' sel' : ''), act: 'pick-region', on: on, tip: tip };
    };
  }
  function legend(mv) {
    if (ui.mapMode === 'latest') {
      var lo = mv.lo, hi = mv.hi, has = isFinite(lo) && isFinite(hi);
      return '<div class="legend" aria-hidden="true"><span>' + (has ? fmtMetric(mv.metric.id, lo) : 'low') + '</span><i class="sw seq1"></i><i class="sw seq2"></i><i class="sw seq3"></i><i class="sw seq4"></i><i class="sw seq5"></i><i class="sw seq6"></i><span>' + (has ? fmtMetric(mv.metric.id, hi) : 'high') + '</span></div>';
    }
    return '<div class="legend" aria-hidden="true"><span>lower than baseline</span><i class="sw div1"></i><i class="sw div2"></i><i class="sw div3"></i><i class="sw div4"></i><i class="sw div5"></i><span>higher</span></div>';
  }

  /* ---------- shared controls ---------- */
  function scale(name, value, label) {
    var b = '';
    for (var i = 0; i <= 10; i++) b += '<button type="button" class="sc' + (value === i ? ' on' : '') + '" data-act="scale" data-name="' + name + '" data-v="' + i + '" aria-pressed="' + (value === i) + '">' + i + '</button>';
    return '<div class="field"><span class="lab">' + label + ' <em>0 none · 10 worst</em></span><div class="scale" role="group" aria-label="' + esc(label) + '">' + b + '</div></div>';
  }
  function tabs() {
    var t = [['scan', 'Scan'], ['feel', 'Feelings'], ['trends', 'Trends'], ['insights', 'Insights'], ['probe', 'Probe'], ['data', 'Data']];
    return t.map(function (x) { return '<button type="button" role="tab" data-act="tab" data-tab="' + x[0] + '" aria-selected="' + (ui.tab === x[0]) + '">' + x[1] + '</button>'; }).join('');
  }
  function empty(text) { return '<p class="empty">' + text + '</p>'; }

  /* ---------- Scan tab ---------- */
  function regionForm() {
    var reg = C.REGION_BY_ID[ui.region];
    if (!reg) {
      return '<div class="panel"><p class="eyebrow">Reading</p><h2>Pick a spot on the body.</h2><p class="soft">Tap any area on the front or back picture, or start a guided scan to be walked through a set of sites.</p>' +
        '<div class="field"><label class="lab" for="preset">Guided scan</label><div class="row"><select id="preset">' + C.PRESETS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + ' (' + p.regions.length + ')</option>'; }).join('') + '</select><button type="button" class="btn" data-act="start-scan">Start</button></div></div></div>';
    }
    var d = ui.draft, readings = myReadings().filter(function (r) { return r.region === reg.id; }).sort(function (a, b) { return b.t - a.t; });
    var q = ui.queue.length ? '<p class="queue">Guided scan · ' + ui.queue.length + ' site' + (ui.queue.length === 1 ? '' : 's') + ' left after this <button type="button" class="link" data-act="skip-region">Skip</button> <button type="button" class="link" data-act="stop-scan">Stop</button></p>' : '';
    var fu = state.settings.force, tu = state.settings.temp, live = probe.connected || probe.sim;
    return '<div class="panel"><p class="eyebrow">Reading</p><h2>' + esc(reg.label) + '</h2>' + q +
      scale('tight', d.tight, 'Tightness') + scale('pain', d.pain, 'Pain') +
      '<div class="grid3">' +
      '<div class="field"><label class="lab" for="f-force">Pressure tolerated <em>' + fu + '</em></label><input id="f-force" inputmode="decimal" data-draft="force" value="' + esc(d.force || '') + '" placeholder="–">' + (live ? '<button type="button" class="mini" data-act="cap-force">Use peak</button>' : '') + '</div>' +
      '<div class="field"><label class="lab" for="f-emg">Resting activity <em>mV</em></label><input id="f-emg" inputmode="decimal" data-draft="emg" value="' + esc(d.emg || '') + '" placeholder="–">' + (live ? '<button type="button" class="mini" data-act="cap-emg">5 s average</button>' : '') + '</div>' +
      '<div class="field"><label class="lab" for="f-temp">Skin temperature <em>°' + tu + '</em></label><input id="f-temp" inputmode="decimal" data-draft="temp" value="' + esc(d.temp || '') + '" placeholder="–">' + (live ? '<button type="button" class="mini" data-act="cap-temp">Use now</button>' : '') + '</div>' +
      '</div>' +
      (live ? '<p class="soft small">Probe ' + (probe.sim ? '<b class="simtag">SIMULATED</b>' : 'connected') + ' · pressure <b data-live="force">–</b>, peak <b data-live="peak">–</b> <button type="button" class="link" data-act="reset-peak">reset peak</button></p>' : '<p class="soft small">No probe connected: type the numbers in, or leave them blank and log ratings only.</p>') +
      '<div class="field"><label class="lab" for="f-note">Note</label><textarea id="f-note" data-draft="note" maxlength="2000" rows="2" placeholder="What you noticed">' + esc(d.note || '') + '</textarea></div>' +
      '<div class="field"><label class="lab" for="f-when">When <em>leave as is for now</em></label><input id="f-when" type="datetime-local" data-draft="when" value="' + esc(d.when || '') + '"></div>' +
      '<div class="row"><button type="button" class="btn" data-act="save-reading">Save reading</button><button type="button" class="btn ghost" data-act="close-region">Close</button><button type="button" class="btn ghost" data-act="see-trend">See trend</button></div>' +
      '<h3>Earlier readings here</h3>' + (readings.length ? '<ul class="log">' + readings.slice(0, 6).map(readingRow).join('') + '</ul>' : empty('None yet. The first three readings set this spot’s baseline.')) + '</div>';
  }
  function readingRow(r) {
    var bits = C.METRICS.filter(function (m) { return C.isNum(r[m.id]); }).map(function (m) { return m.short + ' ' + fmtMetric(m.id, r[m.id]); });
    return '<li><span class="when">' + fmtDateTime(r.t) + '</span><span>' + esc(bits.join(' · ') || 'note only') + (r.sim ? ' <b class="simtag">SIM</b>' : '') + (r.note ? '<br><span class="soft">' + esc(r.note) + '</span>' : '') + '</span><button type="button" class="link" data-act="del-reading" data-id="' + esc(r.id) + '" aria-label="Delete reading from ' + fmtDateTime(r.t) + '">Delete</button></li>';
  }
  function regionTable(mv) {
    var readings = myReadings(), rows = C.REGIONS.map(function (reg) {
      var cells = C.METRICS.map(function (m) { var s = C.summarize(readings, reg.id, m.id); return '<td>' + (s ? fmtMetric(m.id, s.latest, false) : '') + '</td>'; });
      return cells.join('').replace(/<td><\/td>/g, '').length ? '<tr><th scope="row"><button type="button" class="link" data-act="pick-region" data-region="' + reg.id + '">' + esc(reg.label) + '</button></th>' + cells.join('') + '</tr>' : '';
    }).join('');
    return '<details class="tableview"><summary>Latest readings as a table</summary>' + (rows ? '<div class="scroll"><table><thead><tr><th scope="col">Area</th>' + C.METRICS.map(function (m) { return '<th scope="col">' + m.short + ' <em>' + (m.id === 'force' ? state.settings.force : m.id === 'temp' ? '°' + state.settings.temp : m.unit) + '</em></th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : empty('No readings yet.')) + '</details>';
  }
  function scanTab() {
    var mv = mapValues(), paint = scanPaint(mv);
    return '<div class="split"><div class="panel map">' +
      '<div class="row controls"><div class="field"><label class="lab" for="map-metric">Colour by</label><select id="map-metric" data-ui="mapMetric">' + C.METRICS.map(function (m) { return '<option value="' + m.id + '"' + (ui.mapMetric === m.id ? ' selected' : '') + '>' + m.label + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label class="lab" for="map-mode">Show</label><select id="map-mode" data-ui="mapMode"><option value="latest"' + (ui.mapMode === 'latest' ? ' selected' : '') + '>Latest reading</option><option value="change"' + (ui.mapMode === 'change' ? ' selected' : '') + '>Change from baseline</option></select></div></div>' +
      '<div class="bodies"><figure>' + bodySvg('f', paint) + '<figcaption>Front<br><span>your right is on the left</span></figcaption></figure><figure>' + bodySvg('b', paint) + '<figcaption>Back<br><span>your left is on the left</span></figcaption></figure></div>' +
      legend(mv) + regionTable(mv) + '</div>' + regionForm() + '</div>';
  }

  /* ---------- Feelings tab ---------- */
  function feelForm() {
    var d = ui.feel;
    var chips = C.FEELINGS.map(function (g) {
      return '<div class="chipgroup"><span class="lab">' + g.group + '</span><div class="chips">' + g.items.map(function (it) {
        return '<button type="button" class="chip' + (d.feeling === it[0] ? ' on' : '') + '" data-act="feeling" data-v="' + esc(it[0]) + '" aria-pressed="' + (d.feeling === it[0]) + '">' + esc(it[0]) + '</button>';
      }).join('') + '</div></div>';
    }).join('');
    var pick = function (reg) { var on = d.regions.indexOf(reg.id) >= 0; return { cls: on ? 'picked' : '', act: 'feel-region', on: on, tip: on ? 'selected' : '' }; };
    return '<div class="panel"><p class="eyebrow">Check-in</p><h2>What are you feeling?</h2>' + chips +
      '<div class="field"><label class="lab" for="feel-custom">Or in your own words</label><input id="feel-custom" maxlength="60" data-feel="custom" value="' + esc(d.custom) + '" placeholder="e.g. let down"></div>' +
      scale('feel-intensity', d.intensity, 'How strong is it') +
      '<div class="field"><span class="lab">Where do you feel it in your body? <em>tap every area that applies</em></span><div class="bodies small">' + '<figure>' + bodySvg('f', pick) + '<figcaption>Front</figcaption></figure><figure>' + bodySvg('b', pick) + '<figcaption>Back</figcaption></figure></div>' +
      '<p class="soft small">' + (d.regions.length ? esc(d.regions.map(function (id) { return C.REGION_BY_ID[id].label; }).join(', ')) : 'Nowhere selected.') + '</p></div>' +
      '<div class="field"><label class="lab" for="feel-trigger">What was happening?</label><input id="feel-trigger" maxlength="500" data-feel="trigger" value="' + esc(d.trigger) + '" placeholder="The situation, in a few words"></div>' +
      '<div class="field"><label class="lab" for="feel-note">Note</label><textarea id="feel-note" rows="2" maxlength="2000" data-feel="note">' + esc(d.note) + '</textarea></div>' +
      '<div class="field"><label class="lab" for="feel-when">When <em>leave as is for now</em></label><input id="feel-when" type="datetime-local" data-feel="when" value="' + esc(d.when) + '"></div>' +
      '<div class="row"><button type="button" class="btn" data-act="save-feel" data-work="1">Save and work through it</button><button type="button" class="btn ghost" data-act="save-feel">Save only</button></div></div>';
  }
  var STEPS = ['Settle', 'Process', 'Replace', 'Re-rate'];
  function workPanel() {
    var w = ui.work, c = state.checkins.filter(function (x) { return x.id === w.id; })[0];
    if (!c) { ui.work = null; return feelHistory(); }
    var body = '';
    if (w.step === 0) body = '<p>Sit somewhere quiet. Breathe in slowly through your nose and out through your mouth, twice. On the second breath, hold for a count of three at the top before letting it go.</p><p class="soft">You are working on <b>' + esc(c.feeling) + '</b>, rated ' + c.intensity + '/10' + (c.regions.length ? ', felt in ' + esc(c.regions.map(function (id) { return C.REGION_BY_ID[id].label.toLowerCase(); }).join(', ')) : '') + '.</p>';
    if (w.step === 1) body = '<p>Do your process for this feeling now. The timer is running so the session length is logged.</p>' +
      '<p class="timer" data-live="timer">0:00</p>' +
      '<div class="field"><label class="lab" for="w-script">Your wording <em>saved on this device, shown here each time</em></label><textarea id="w-script" rows="7" maxlength="6000" data-setting="script" placeholder="Paste or type the words you use: for example the Script from the Introduction of Healing Feelings… From Your Heart, with your feeling in the first blank.">' + esc(state.settings.script) + '</textarea></div>' +
      '<label class="check"><input type="checkbox" data-work="mirror"' + (w.mirror ? ' checked' : '') + '> I did this looking into my own eyes in a mirror</label>';
    if (w.step === 2) body = '<p>Name what takes the place of <b>' + esc(c.feeling) + '</b>. Say it as something true of you now.</p><div class="field"><label class="lab" for="w-rep">In its place <em>edit it until it fits</em></label><input id="w-rep" maxlength="200" data-work="replacement" value="' + esc(w.replacement) + '"></div>';
    if (w.step === 3) body = '<p>Check the feeling again. It was ' + c.intensity + '/10 when you started.</p>' + scale('work-after', w.after, 'How strong is it now') + (c.regions.length ? '<label class="check"><input type="checkbox" data-work="remeasure"' + (w.remeasure ? ' checked' : '') + '> Re-measure the ' + c.regions.length + ' area' + (c.regions.length === 1 ? '' : 's') + ' I felt it in next</label>' : '');
    return '<div class="panel"><p class="eyebrow">Work-through · step ' + (w.step + 1) + ' of 4</p><h2>' + STEPS[w.step] + '</h2><ol class="steps" aria-hidden="true">' + STEPS.map(function (s, i) { return '<li class="' + (i === w.step ? 'now' : i < w.step ? 'done' : '') + '">' + s + '</li>'; }).join('') + '</ol>' + body +
      '<div class="row">' + (w.step > 0 ? '<button type="button" class="btn ghost" data-act="work-back">Back</button>' : '') + (w.step < 3 ? '<button type="button" class="btn" data-act="work-next">Next</button>' : '<button type="button" class="btn" data-act="work-finish">Finish</button>') + '<button type="button" class="btn ghost" data-act="work-cancel">Stop without saving</button></div></div>';
  }
  function feelHistory() {
    var list = myCheckins().sort(function (a, b) { return b.t - a.t; }), st = C.streaks(myCheckins(), Date.now()).filter(function (s) { return s.days > 0; });
    var streakHtml = st.length ? '<h3>Days in a row</h3><ul class="streaks">' + st.map(function (s) {
      var pct = Math.min(100, Math.round(s.days / 21 * 100));
      return '<li><span class="sname">' + esc(s.feeling) + '</span><span class="meter" role="img" aria-label="' + s.days + ' of 21 days"><i style="width:' + pct + '%"></i></span><span class="snum">' + s.days + ' / 21</span></li>';
    }).join('') + '</ul><p class="soft small">The book suggests working on the same feeling 21 days in a row. This counts days with a finished work-through.</p>' : '';
    return '<div class="panel"><p class="eyebrow">History</p><h2>Your check-ins</h2>' + streakHtml + (list.length ? '<ul class="log">' + list.slice(0, 30).map(function (c) {
      var w = c.work ? ' → ' + (C.isNum(c.work.after) ? c.work.after + '/10' : 'worked through') + (c.work.replacement ? ' · “' + esc(c.work.replacement) + '”' : '') : '';
      return '<li><span class="when">' + fmtDateTime(c.t) + '</span><span><b>' + esc(c.feeling) + '</b> ' + (C.isNum(c.intensity) ? c.intensity + '/10' : '') + w + (c.sim ? ' <b class="simtag">SIM</b>' : '') + (c.regions.length ? '<br><span class="soft">' + esc(c.regions.map(function (id) { return C.REGION_BY_ID[id].label; }).join(', ')) + '</span>' : '') + (c.trigger ? '<br><span class="soft">' + esc(c.trigger) + '</span>' : '') + '</span><span class="acts">' + (c.work ? '' : '<button type="button" class="link" data-act="work-start" data-id="' + esc(c.id) + '">Work through</button> ') + '<button type="button" class="link" data-act="del-checkin" data-id="' + esc(c.id) + '" aria-label="Delete check-in from ' + fmtDateTime(c.t) + '">Delete</button></span></li>';
    }).join('') + '</ul>' : empty('Nothing logged yet. A check-in takes about a minute.')) + '</div>';
  }
  function feelTab() { return '<div class="split">' + feelForm() + (ui.work ? workPanel() : feelHistory()) + '</div>'; }

  /* ---------- charts ---------- */
  var SIDE_COLOR = { L: 'var(--series-1)', R: 'var(--series-2)', C: 'var(--series-3)' };
  var SIDE_NAME = { L: 'Left', R: 'Right', C: '' };
  function lineChart(metric, series, baseline) {
    var m = C.METRIC_BY_ID[metric], W = 340, H = 170, pl = 38, pr = 46, pt = 12, pb = 24;
    var all = []; series.forEach(function (s) { s.points.forEach(function (p) { all.push(p); }); });
    if (!all.length) return '';
    var conv = function (v) { return metric === 'force' ? C.forceOut(v, state.settings.force) : metric === 'temp' ? C.tempOut(v, state.settings.temp) : v; };
    var t0 = Math.min.apply(null, all.map(function (p) { return p.t; })), t1 = Math.max.apply(null, all.map(function (p) { return p.t; }));
    var vals = all.map(function (p) { return conv(p.v); }); if (C.isNum(baseline)) vals.push(conv(baseline));
    var lo, hi;
    if (C.isNum(m.min)) { lo = m.min; hi = m.max; } else { lo = Math.min.apply(null, vals); hi = Math.max.apply(null, vals); var pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad; if (metric !== 'temp') lo = Math.max(0, lo); }
    var x = function (t) { return t1 === t0 ? pl + (W - pl - pr) / 2 : pl + (t - t0) / (t1 - t0) * (W - pl - pr); };
    var y = function (v) { return pt + (1 - (conv(v) - lo) / (hi - lo)) * (H - pt - pb); };
    var dec = metric === 'emg' || C.isNum(m.min) ? 0 : 1, g = '';
    [lo, (lo + hi) / 2, hi].forEach(function (v) { var yy = pt + (1 - (v - lo) / (hi - lo)) * (H - pt - pb); g += '<line class="grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '"/><text class="tick" x="' + (pl - 6) + '" y="' + (yy + 3.5) + '" text-anchor="end">' + v.toFixed(dec) + '</text>'; });
    g += '<text class="tick" x="' + pl + '" y="' + (H - 6) + '">' + fmtDate(t0) + '</text>' + (t1 > t0 + C.DAY / 2 ? '<text class="tick" x="' + (W - pr) + '" y="' + (H - 6) + '" text-anchor="end">' + fmtDate(t1) + '</text>' : '');
    if (C.isNum(baseline)) { var by = y(baseline); g += '<line class="base" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + by + '" y2="' + by + '"/><text class="tick" x="' + (W - pr + 4) + '" y="' + (by + 3.5) + '">baseline</text>'; }
    var ends = [];
    series.forEach(function (s) {
      if (!s.points.length) return;
      var col = SIDE_COLOR[s.side];
      g += '<polyline class="line" style="stroke:' + col + '" points="' + s.points.map(function (p) { return x(p.t).toFixed(1) + ',' + y(p.v).toFixed(1); }).join(' ') + '"/>';
      s.points.forEach(function (p) {
        var tip = (SIDE_NAME[s.side] ? SIDE_NAME[s.side] + ' · ' : '') + fmtMetric(metric, p.v) + ' · ' + fmtDateTime(p.t) + (p.sim ? ' · simulated' : '');
        g += '<circle class="dot" style="fill:' + col + '" cx="' + x(p.t).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="4"/><circle class="hit" cx="' + x(p.t).toFixed(1) + '" cy="' + y(p.v).toFixed(1) + '" r="11" tabindex="0" data-tip="' + esc(tip) + '" aria-label="' + esc(tip) + '"/>';
      });
      var last = s.points[s.points.length - 1]; ends.push({ side: s.side, y: y(last.v), x: x(last.t) });
    });
    if (ends.length === 2 && Math.abs(ends[0].y - ends[1].y) >= 11) ends.forEach(function (e) { g += '<text class="endlab" x="' + (W - pr + 4) + '" y="' + (e.y + 3.5) + '">' + SIDE_NAME[e.side] + '</text>'; });
    var sim = all.some(function (p) { return p.sim; });
    return '<figure class="chart"><figcaption><b>' + m.label + '</b> <em>' + (metric === 'force' ? state.settings.force : metric === 'temp' ? '°' + state.settings.temp : m.unit) + ' · ' + m.source + (sim ? ' · includes simulated data' : '') + '</em></figcaption><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.label) + ' over time">' + g + '</svg></figure>';
  }
  function trendsTab() {
    var readings = myReadings(), have = {};
    readings.forEach(function (r) { have[r.region] = true; });
    var ids = C.REGIONS.filter(function (r) { return have[r.id]; }).map(function (r) { return r.id; });
    if (!ids.length) return '<div class="panel">' + empty('No readings yet. Log a few on the Scan tab and each spot’s history will chart here.') + '</div>';
    if (!have[ui.trendRegion]) ui.trendRegion = ui.region && have[ui.region] ? ui.region : ids[0];
    var reg = C.REGION_BY_ID[ui.trendRegion], sides = reg.pair && have[reg.pair] ? [reg.id, reg.pair].sort(function (a, b) { return C.REGION_BY_ID[a].side < C.REGION_BY_ID[b].side ? -1 : 1; }) : [reg.id];
    var charts = C.METRICS.map(function (m) {
      var series = sides.map(function (id) { return { side: C.REGION_BY_ID[id].side, points: C.seriesFor(readings, id, m.id) }; });
      return lineChart(m.id, series, sides.length === 1 ? C.baselineOf(series[0].points) : null);
    }).join('');
    var leg = sides.length === 2 ? '<div class="legend keys"><span><i class="key" style="background:var(--series-1)"></i>Left</span><span><i class="key" style="background:var(--series-2)"></i>Right</span></div>' : '';
    var rows = readings.filter(function (r) { return sides.indexOf(r.region) >= 0; }).sort(function (a, b) { return b.t - a.t; });
    return '<div class="panel"><div class="row controls"><div class="field"><label class="lab" for="trend-region">Area</label><select id="trend-region" data-ui="trendRegion">' + ids.map(function (id) { return '<option value="' + id + '"' + (id === ui.trendRegion ? ' selected' : '') + '>' + esc(C.REGION_BY_ID[id].label) + '</option>'; }).join('') + '</select></div>' + leg + '</div>' +
      (sides.length === 2 ? '<p class="soft small">Both sides are drawn together so you can see the gap between them.</p>' : '') +
      '<div class="charts">' + (charts || empty('No numbers logged for this area yet.')) + '</div>' +
      '<details class="tableview"><summary>These readings as a table</summary><div class="scroll"><table><thead><tr><th scope="col">When</th><th scope="col">Side</th>' + C.METRICS.map(function (m) { return '<th scope="col">' + m.short + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + fmtDateTime(r.t) + '</th><td>' + (SIDE_NAME[C.REGION_BY_ID[r.region].side] || 'Centre') + '</td>' + C.METRICS.map(function (m) { return '<td>' + (C.isNum(r[m.id]) ? fmtMetric(m.id, r[m.id], false) : '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></details></div>';
  }

  /* ---------- Insights tab ---------- */
  function diffBar(diff, max) {
    var w = Math.min(50, Math.abs(diff) / max * 50);
    return '<span class="dbar" aria-hidden="true"><i class="' + (diff > 0 ? 'pos' : 'neg') + '" style="width:' + w.toFixed(1) + '%;' + (diff > 0 ? 'left:50%' : 'right:50%') + '"></i></span>';
  }
  function insightsTab() {
    var readings = myReadings(), checkins = myCheckins();
    if (!readings.length && !checkins.length) return '<div class="panel">' + empty('Nothing to compare yet. Insights appear once there are a few days of readings and check-ins.') + '</div>';
    var asym = C.asymmetries(readings), chg = C.changesFromBaseline(readings), links = C.feelingLinks(checkins, readings), places = C.feelingPlaces(checkins), eff = C.workEffect(checkins);
    var sim = readings.some(function (r) { return r.sim; }) || checkins.some(function (c) { return c.sim; });
    var out = sim ? '<p class="notice"><b class="simtag">SIMULATED</b> This profile contains made-up or simulator data, so the patterns below are not real.</p>' : '';

    out += '<div class="panel"><p class="eyebrow">Left against right</p><h2>Side-to-side gaps</h2>' + (asym.length ? '<ul class="finds">' + asym.slice(0, 12).map(function (a) {
      var m = C.METRIC_BY_ID[a.metric];
      return '<li><b>' + esc(a.name.charAt(0).toUpperCase() + a.name.slice(1)) + '</b> · ' + m.label.toLowerCase() + ' is higher on the ' + (a.higher === 'L' ? 'left' : 'right') + ': left ' + fmtMetric(a.metric, a.left) + ', right ' + fmtMetric(a.metric, a.right) + '.</li>';
    }).join('') + '</ul>' : empty('No notable gaps in the latest paired readings. A gap is listed when both sides were measured within a day and a half of each other and differ by 2 points, 20% pressure, 30% muscle activity or 0.5 °C.')) + '</div>';

    out += '<div class="panel"><p class="eyebrow">Against your own baseline</p><h2>What has moved</h2>' + (chg.length ? '<ul class="finds">' + chg.slice(0, 14).map(function (c) {
      var m = C.METRIC_BY_ID[c.metric];
      return '<li><span class="tag ' + (c.improved ? 'good' : 'warn') + '">' + (c.improved ? '▼ eased' : '▲ watch') + '</span> <b>' + esc(c.label) + '</b> · ' + m.label.toLowerCase() + ' ' + fmtMetric(c.metric, c.latest) + ', baseline ' + fmtMetric(c.metric, c.baseline) + ' (' + fmtChange(c.metric, c.change, c.score) + ').</li>';
    }).join('') + '</ul>' : empty('Nothing has moved past its threshold. Each spot needs four readings: the first three set the baseline.')) + '</div>';

    var max = links.ready.reduce(function (a, l) { return Math.max(a, Math.abs(l.diff)); }, 1);
    out += '<div class="panel"><p class="eyebrow">Feelings and tension</p><h2>Tightness on days with each feeling</h2>' + (links.ready.length ? '<div class="scroll"><table class="links"><thead><tr><th scope="col">Feeling</th><th scope="col">Days with</th><th scope="col">Avg tightness with</th><th scope="col">Without</th><th scope="col">Difference</th><th scope="col" class="barcol"><span class="soft">lower · higher</span></th></tr></thead><tbody>' + links.ready.map(function (l) {
      return '<tr><th scope="row">' + esc(l.feeling) + '</th><td>' + l.daysWith + '</td><td>' + l.meanWith.toFixed(1) + '</td><td>' + l.meanWithout.toFixed(1) + '</td><td>' + (l.diff > 0 ? '+' : '−') + Math.abs(l.diff).toFixed(1) + '</td><td class="barcol">' + diffBar(l.diff, max) + '</td></tr>';
    }).join('') + '</tbody></table></div><p class="soft small">Average self-rated tightness across all areas, on days the feeling was logged against days it was not. This shows what moved together, not what caused what.</p>' : empty('Not enough days yet. A feeling is compared once there are at least 3 days with it and 3 days without, each with a tightness reading.')) +
      (links.waiting.length ? '<p class="soft small">Still collecting: ' + links.waiting.slice(0, 6).map(function (w) { return esc(w.feeling) + ' (' + w.daysWith + ' with, ' + w.daysWithout + ' without)'; }).join(', ') + '.</p>' : '') + '</div>';

    out += '<div class="panel"><p class="eyebrow">Where it lands</p><h2>Body areas you named for each feeling</h2>' + (places.length ? '<ul class="finds">' + places.slice(0, 10).map(function (p) { return '<li><b>' + esc(p.feeling) + '</b> · ' + p.places.slice(0, 4).map(function (x) { return esc(x.label.toLowerCase()) + ' ×' + x.n; }).join(', ') + '</li>'; }).join('') + '</ul>' : empty('Select body areas in a check-in to build your own feeling-to-body map.')) + '</div>';

    out += '<div class="panel"><p class="eyebrow">Work-throughs</p><h2>Before and after</h2>' + (eff.n ? '<div class="tiles"><div class="tile"><span class="lab">Sessions</span><b>' + eff.n + '</b></div><div class="tile"><span class="lab">Avg intensity before</span><b>' + eff.before.toFixed(1) + '</b></div><div class="tile"><span class="lab">Avg intensity after</span><b>' + eff.after.toFixed(1) + '</b></div></div><ul class="finds">' + eff.byFeeling.slice(0, 8).map(function (f) { return '<li><b>' + esc(f.feeling) + '</b> · ' + f.n + ' session' + (f.n === 1 ? '' : 's') + ', ' + f.before.toFixed(1) + ' → ' + f.after.toFixed(1) + '</li>'; }).join('') + '</ul>' : empty('Finish a work-through and re-rate the feeling to see the change here.')) + '</div>';
    return '<div class="stack">' + out + '</div>';
  }

  /* ---------- Probe ---------- */
  var BLE = { service: '7a1e0001-5b0d-4c8e-9f3a-2d6c1b9e4a10', data: '7a1e0002-5b0d-4c8e-9f3a-2d6c1b9e4a10', cmd: '7a1e0003-5b0d-4c8e-9f3a-2d6c1b9e4a10' };
  var probe = { connected: false, sim: false, device: null, cmd: null, force: null, peak: 0, emg: null, temp: null, emgBuf: null, timer: null, simT: 0 };
  function onSample(forceKg, emg, temp) {
    probe.force = Math.max(0, forceKg * state.settings.forceScale); probe.emg = emg; probe.temp = temp;
    if (probe.force > probe.peak) probe.peak = probe.force;
    if (probe.emgBuf && C.isNum(emg)) probe.emgBuf.push(emg);
    liveUpdate();
  }
  function liveUpdate() {
    var set = function (k, v) { $$('[data-live="' + k + '"]').forEach(function (el) { el.textContent = v; }); };
    set('force', fmtMetric('force', probe.force)); set('peak', fmtMetric('force', probe.peak));
    set('emg', C.isNum(probe.emg) ? fmtMetric('emg', probe.emg) : 'no sensor'); set('temp', C.isNum(probe.temp) ? fmtMetric('temp', probe.temp) : 'no sensor');
  }
  function connectProbe() {
    if (!navigator.bluetooth) { say('This browser has no Web Bluetooth. Use Chrome or Edge on Android, Windows, Mac or Linux.'); return; }
    stopSim();
    navigator.bluetooth.requestDevice({ filters: [{ services: [BLE.service] }] }).then(function (dev) {
      probe.device = dev;
      dev.addEventListener('gattserverdisconnected', function () { probe.connected = false; probe.cmd = null; say('Probe disconnected.'); render(); });
      return dev.gatt.connect();
    }).then(function (gatt) { return gatt.getPrimaryService(BLE.service); }).then(function (svc) {
      return Promise.all([svc.getCharacteristic(BLE.data), svc.getCharacteristic(BLE.cmd)]);
    }).then(function (ch) {
      probe.cmd = ch[1];
      ch[0].addEventListener('characteristicvaluechanged', function (ev) {
        var v = ev.target.value; if (v.byteLength < 12) return;
        var e = v.getFloat32(4, true), t = v.getFloat32(8, true);
        onSample(v.getFloat32(0, true), isFinite(e) ? e : null, isFinite(t) ? t : null);
      });
      return ch[0].startNotifications();
    }).then(function () { probe.connected = true; probe.peak = 0; say('Probe connected.'); render(); })
      .catch(function (err) { probe.connected = false; say(err && err.name === 'NotFoundError' ? 'No probe chosen.' : 'Could not connect: ' + (err && err.message ? err.message : 'unknown error')); render(); });
  }
  function disconnectProbe() { if (probe.device && probe.device.gatt.connected) probe.device.gatt.disconnect(); probe.connected = false; render(); }
  function startSim() {
    if (probe.connected) disconnectProbe();
    probe.sim = true; probe.peak = 0; probe.simT = 0;
    probe.timer = setInterval(function () {
      probe.simT += 0.05;
      var press = Math.max(0, Math.sin(probe.simT * 0.9)) * 3.6;
      onSample(press / state.settings.forceScale, 38 + Math.sin(probe.simT * 0.4) * 8 + (Math.random() - 0.5) * 10, 33.4 + Math.sin(probe.simT * 0.1) * 0.3);
    }, 50);
    say('Simulator running. Its numbers are made up.'); render();
  }
  function stopSim() { if (probe.timer) clearInterval(probe.timer); probe.timer = null; probe.sim = false; }
  function sendCmd(ch) {
    if (probe.sim) { probe.simT = Math.PI / 0.9; probe.peak = 0; say('Simulator zeroed.'); return; }
    if (!probe.cmd) return;
    probe.cmd.writeValue(new TextEncoder().encode(ch)).then(function () { probe.peak = 0; say('Zeroed. Keep the tip off the skin while it settles.'); }).catch(function () { say('The probe did not accept the command.'); });
  }
  function probeTab() {
    var live = probe.connected || probe.sim, bt = !!navigator.bluetooth;
    return '<div class="split"><div class="panel"><p class="eyebrow">Handheld probe</p><h2>' + (probe.connected ? 'Connected' : probe.sim ? 'Simulator running' : 'Not connected') + (probe.sim ? ' <b class="simtag">SIMULATED</b>' : '') + '</h2>' +
      '<p class="soft">The probe is the ESP32 build in this repo: a load cell for pressure, a muscle sensor and a skin thermometer, sending readings over Bluetooth.</p>' +
      (bt ? '' : '<p class="notice">This browser cannot use Bluetooth from a web page. Chrome or Edge on Android or a computer can; iPhone and iPad browsers cannot. Everything else works here by typing numbers in.</p>') +
      '<div class="row">' + (probe.connected ? '<button type="button" class="btn" data-act="probe-disconnect">Disconnect</button>' : '<button type="button" class="btn" data-act="probe-connect"' + (bt ? '' : ' disabled') + '>Connect probe</button>') +
      (probe.sim ? '<button type="button" class="btn ghost" data-act="sim-stop">Stop simulator</button>' : '<button type="button" class="btn ghost" data-act="sim-start">Try with simulator</button>') + '</div>' +
      (live ? '<div class="tiles"><div class="tile"><span class="lab">Pressure</span><b data-live="force">–</b></div><div class="tile"><span class="lab">Peak</span><b data-live="peak">–</b></div><div class="tile"><span class="lab">Muscle activity</span><b data-live="emg">–</b></div><div class="tile"><span class="lab">Skin temperature</span><b data-live="temp">–</b></div></div>' +
        '<div class="row"><button type="button" class="btn ghost" data-act="probe-tare">Zero the pressure tip</button><button type="button" class="btn ghost" data-act="reset-peak">Reset peak</button></div>' : '') + '</div>' +
      '<div class="panel"><p class="eyebrow">Calibration</p><h2>Make the pressure reading true</h2><p class="soft">Zero the tip, rest a known weight on it (a full 1 litre bottle is about 1 kg), type the weight and press Calibrate.</p>' +
      '<div class="field"><label class="lab" for="cal-w">Known weight <em>' + state.settings.force + '</em></label><div class="row"><input id="cal-w" inputmode="decimal" placeholder="1.0"><button type="button" class="btn" data-act="calibrate"' + (live ? '' : ' disabled') + '>Calibrate</button></div></div>' +
      '<p class="soft small">Current correction factor: ' + state.settings.forceScale.toFixed(3) + ' <button type="button" class="link" data-act="cal-reset">reset to 1</button></p>' +
      '<h3>How to take each reading</h3><ul class="finds"><li><b>Pressure tolerated</b> · press the tip in slowly and stop the moment it turns from pressure to discomfort. Use the peak. Lower means more tender.</li><li><b>Resting activity</b> · electrodes on the muscle, person fully relaxed, then take the 5 second average.</li><li><b>Skin temperature</b> · hold the sensor about 2 cm off bare skin after the area has been uncovered for a few minutes.</li></ul>' +
      '<p class="notice">Battery only. Never use the electrodes while the probe is plugged into a charger or computer.</p></div></div>';
  }

  /* ---------- Data tab ---------- */
  function dataTab() {
    var p = profile(), r = myReadings().length, c = myCheckins().length;
    return '<div class="split"><div class="panel"><p class="eyebrow">This profile</p><h2>' + esc(p.name) + '</h2><p class="soft">' + r + ' reading' + (r === 1 ? '' : 's') + ' and ' + c + ' check-in' + (c === 1 ? '' : 's') + '. Everything is stored in this browser on this device and is not sent anywhere.</p>' +
      (ui.storageOk ? '' : '<p class="notice">This browser is not letting the page save. Entries will be lost when the tab closes: export a backup before you leave.</p>') +
      '<div class="row"><button type="button" class="btn" data-act="export-json">Back up everything (JSON)</button><button type="button" class="btn ghost" data-act="export-readings">Readings (CSV)</button><button type="button" class="btn ghost" data-act="export-checkins">Check-ins (CSV)</button></div>' +
      '<div class="row"><button type="button" class="btn ghost" data-act="copy-json">Copy backup as text</button></div>' +
      '<div class="field"><label class="lab" for="import">Restore from a backup <em>replaces what is here</em></label><input id="import" type="file" accept="application/json,.json"></div>' +
      (ui.pendingImport ? '<p class="notice">This backup holds ' + ui.pendingImport.readings.length + ' readings and ' + ui.pendingImport.checkins.length + ' check-ins. Restoring it replaces everything here. <button type="button" class="link" data-act="import-yes">Replace everything</button> · <button type="button" class="link" data-act="import-no">Cancel</button></p>' : '') +
      '<h3>People</h3><div class="row"><input id="new-profile" maxlength="60" placeholder="Name" aria-label="New profile name"><button type="button" class="btn ghost" data-act="add-profile">Add person</button></div>' +
      '<div class="row"><button type="button" class="btn ghost" data-act="sample">Add a sample person with made-up data</button><button type="button" class="btn danger" data-act="del-profile">Delete ' + esc(p.name) + ' and their data</button></div></div>' +
      '<div class="panel"><p class="eyebrow">Settings</p><h2>Units</h2><div class="grid3"><div class="field"><label class="lab" for="set-force">Pressure</label><select id="set-force" data-setting="force"><option value="kg"' + (state.settings.force === 'kg' ? ' selected' : '') + '>kilograms</option><option value="lb"' + (state.settings.force === 'lb' ? ' selected' : '') + '>pounds</option></select></div><div class="field"><label class="lab" for="set-temp">Temperature</label><select id="set-temp" data-setting="temp"><option value="C"' + (state.settings.temp === 'C' ? ' selected' : '') + '>Celsius</option><option value="F"' + (state.settings.temp === 'F' ? ' selected' : '') + '>Fahrenheit</option></select></div></div>' +
      '<h3>Your work-through wording</h3><div class="field"><label class="lab" for="set-script">Shown during the Process step</label><textarea id="set-script" rows="8" maxlength="6000" data-setting="script" placeholder="Paste or type the words you use.">' + esc(state.settings.script) + '</textarea></div>' +
      '<h3>What this is and is not</h3><p class="soft">A personal log of tension, tenderness and feelings, compared against your own baseline. It does not diagnose injury or illness. New, severe or worsening pain, numbness, weakness, or chest pain needs a clinician, not a logbook.</p></div></div>';
  }

  /* ---------- render ---------- */
  function render() {
    $('#tabs').innerHTML = tabs();
    $('#profile').innerHTML = state.profiles.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === state.activeProfile ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('');
    var html = ui.tab === 'scan' ? scanTab() : ui.tab === 'feel' ? feelTab() : ui.tab === 'trends' ? trendsTab() : ui.tab === 'insights' ? insightsTab() : ui.tab === 'probe' ? probeTab() : dataTab();
    $('#view').innerHTML = html;
    $('#status').textContent = ui.status;
    if (tip) tip.hidden = true;
    if (probe.connected || probe.sim) liveUpdate();
  }
  function download(name, text, type) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function num(v) { if (v === undefined || v === null || String(v).trim() === '') return null; var n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; }
  function openRegion(id) { ui.region = id; ui.draft = { when: '' }; }

  function saveReading() {
    var d = ui.draft, force = num(d.force), emg = num(d.emg), temp = num(d.temp);
    if ([force, emg, temp].some(function (v) { return v !== null && isNaN(v); })) return say('One of the numbers is not a number.');
    if (force !== null) force = C.forceIn(force, state.settings.force);
    if (temp !== null) temp = C.tempIn(temp, state.settings.temp);
    if (force !== null && (force < 0 || force > 50)) return say('Pressure looks out of range.');
    if (emg !== null && (emg < 0 || emg > 5000)) return say('Muscle activity looks out of range.');
    if (temp !== null && (temp < 10 || temp > 45)) return say('Skin temperature looks out of range. Check the unit in Data → Settings.');
    var tight = C.isNum(d.tight) ? d.tight : null, pain = C.isNum(d.pain) ? d.pain : null, note = (d.note || '').trim();
    if (tight === null && pain === null && force === null && emg === null && temp === null && !note) return say('Nothing to save yet: rate it, type a number or add a note.');
    state.readings.push({ id: C.uid(), profile: state.activeProfile, t: whenToTime(d.when), region: ui.region, tight: tight, pain: pain, force: force, emg: emg, temp: temp, note: note, sim: !!d.sim });
    save();
    var label = C.REGION_BY_ID[ui.region].label;
    if (ui.queue.length) { openRegion(ui.queue.shift()); say('Saved ' + label + '. Next: ' + C.REGION_BY_ID[ui.region].label + '.'); }
    else { ui.draft = { when: '' }; say('Saved ' + label + '.'); }
    render();
  }
  function saveFeel(thenWork) {
    var d = ui.feel, feeling = (d.custom.trim() || d.feeling).toLowerCase().slice(0, 60);
    if (!feeling) return say('Choose a feeling or type one.');
    if (!C.isNum(d.intensity)) return say('Rate how strong it is.');
    var c = { id: C.uid(), profile: state.activeProfile, t: whenToTime(d.when), feeling: feeling, intensity: d.intensity, regions: d.regions.slice(), trigger: d.trigger.trim(), note: d.note.trim(), work: null, sim: false };
    state.checkins.push(c); save(); ui.feel = newFeelDraft();
    if (thenWork) startWork(c.id); else say('Check-in saved.');
    render();
  }
  function startWork(id) {
    var c = state.checkins.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var rep = C.replacementFor(c.feeling);
    ui.work = { id: id, step: 0, started: null, replacement: rep ? (/^I /.test(rep) ? rep : 'I feel ' + rep) : 'I feel ', after: null, mirror: false, remeasure: c.regions.length > 0 };
    ui.tab = 'feel'; say('');
  }
  function finishWork() {
    var w = ui.work, c = state.checkins.filter(function (x) { return x.id === w.id; })[0];
    if (!C.isNum(w.after)) return say('Rate how strong the feeling is now.');
    var rep = w.replacement.trim();
    c.work = { replacement: /^I feel\s*$/.test(rep) ? '' : rep, after: w.after, minutes: w.started ? Math.max(1, Math.round((Date.now() - w.started) / 60000)) : null, mirror: !!w.mirror };
    save(); ui.work = null;
    if (w.remeasure && c.regions.length) { ui.queue = c.regions.slice(); openRegion(ui.queue.shift()); ui.tab = 'scan'; say('Work-through saved: ' + c.intensity + ' → ' + w.after + '. Now re-measure the areas you felt it in.'); }
    else say('Work-through saved: ' + c.intensity + ' → ' + w.after + '.');
    render();
  }

  /* ---------- events ---------- */
  var actions = {
    'tab': function (el) { ui.tab = el.dataset.tab; say(''); render(); },
    'pick-region': function (el) { openRegion(el.dataset.region); ui.tab = 'scan'; say(''); render(); var h = $('.split > .panel:last-child h2'); if (h && window.innerWidth < 860) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    'close-region': function () { ui.region = null; ui.queue = []; render(); },
    'start-scan': function () { var p = C.PRESETS.filter(function (x) { return x.id === $('#preset').value; })[0]; ui.queue = p.regions.slice(); openRegion(ui.queue.shift()); say('Guided scan started.'); render(); },
    'skip-region': function () { if (ui.queue.length) openRegion(ui.queue.shift()); else ui.region = null; render(); },
    'stop-scan': function () { ui.queue = []; say('Guided scan stopped.'); render(); },
    'see-trend': function () { ui.trendRegion = ui.region; ui.tab = 'trends'; render(); },
    'scale': function (el) {
      var v = +el.dataset.v, n = el.dataset.name;
      if (n === 'feel-intensity') ui.feel.intensity = ui.feel.intensity === v ? null : v;
      else if (n === 'work-after') ui.work.after = ui.work.after === v ? null : v;
      else ui.draft[n] = ui.draft[n] === v ? null : v;
      render();
    },
    'save-reading': saveReading,
    'del-reading': function (el) { if (!sure(el, 'Press Delete again to remove this reading.')) return; state.readings = state.readings.filter(function (r) { return r.id !== el.dataset.id; }); save(); say('Reading deleted.'); render(); },
    'cap-force': function () { if (!probe.peak) return say('Press the tip in first.'); ui.draft.force = C.forceOut(probe.peak, state.settings.force).toFixed(2); ui.draft.sim = ui.draft.sim || probe.sim; $('#f-force').value = ui.draft.force; say('Peak pressure captured.'); },
    'cap-temp': function () { if (!C.isNum(probe.temp)) return say('No temperature from the probe.'); ui.draft.temp = C.tempOut(probe.temp, state.settings.temp).toFixed(1); ui.draft.sim = ui.draft.sim || probe.sim; $('#f-temp').value = ui.draft.temp; say('Temperature captured.'); },
    'cap-emg': function (el) {
      if (probe.emgBuf) return; if (!C.isNum(probe.emg)) return say('No muscle signal from the probe.');
      probe.emgBuf = []; el.disabled = true; say('Measuring for 5 seconds. Keep the muscle relaxed.');
      var region = ui.region;
      setTimeout(function () {
        var buf = probe.emgBuf; probe.emgBuf = null;
        if (!buf.length || ui.region !== region) { say('Capture cancelled.'); return render(); }
        ui.draft.emg = String(Math.round(C.mean(buf))); ui.draft.sim = ui.draft.sim || probe.sim; say('5 second average captured.'); render();
      }, 5000);
    },
    'reset-peak': function () { probe.peak = 0; liveUpdate(); },
    'feeling': function (el) { ui.feel.feeling = ui.feel.feeling === el.dataset.v ? '' : el.dataset.v; ui.feel.custom = ''; render(); },
    'feel-region': function (el) { var i = ui.feel.regions.indexOf(el.dataset.region); if (i >= 0) ui.feel.regions.splice(i, 1); else ui.feel.regions.push(el.dataset.region); render(); },
    'save-feel': function (el) { saveFeel(!!el.dataset.work); },
    'del-checkin': function (el) { if (!sure(el, 'Press Delete again to remove this check-in.')) return; state.checkins = state.checkins.filter(function (c) { return c.id !== el.dataset.id; }); save(); say('Check-in deleted.'); render(); },
    'work-start': function (el) { startWork(el.dataset.id); render(); },
    'work-next': function () { ui.work.step++; if (ui.work.step === 1 && !ui.work.started) ui.work.started = Date.now(); render(); },
    'work-back': function () { ui.work.step--; render(); },
    'work-cancel': function () { ui.work = null; say('Stopped. The check-in itself is still saved.'); render(); },
    'work-finish': finishWork,
    'probe-connect': connectProbe, 'probe-disconnect': disconnectProbe,
    'sim-start': startSim, 'sim-stop': function () { stopSim(); say('Simulator stopped.'); render(); },
    'probe-tare': function () { sendCmd('t'); },
    'calibrate': function () {
      var w = num($('#cal-w').value); if (!w || isNaN(w) || w <= 0) return say('Type the known weight first.');
      var raw = probe.force / state.settings.forceScale; if (!(raw > 0.02)) return say('The tip is reading zero. Rest the weight on it and try again.');
      var f = C.forceIn(w, state.settings.force) / raw; if (!(f > 0.01 && f < 100)) return say('That gives an unreasonable correction. Zero the tip and try again.');
      state.settings.forceScale = f; save(); say('Calibrated.'); render();
    },
    'cal-reset': function () { state.settings.forceScale = 1; save(); render(); },
    'export-json': function () { download('body-scan-backup-' + C.dayKey(Date.now()) + '.json', JSON.stringify(state, null, 1), 'application/json'); say('Backup downloaded.'); },
    'copy-json': function () {
      var text = JSON.stringify(state);
      if (!navigator.clipboard) return say('This browser will not let the page copy. Use the JSON backup button instead.');
      navigator.clipboard.writeText(text).then(function () { say('Backup copied. Paste it somewhere safe, such as a note or an email to yourself.'); }, function () { say('Copy was blocked. Use the JSON backup button instead.'); });
    },
    'import-yes': function () { if (!ui.pendingImport) return; state = ui.pendingImport; ui.pendingImport = null; save(); resetUi(); say('Backup restored.'); render(); },
    'import-no': function () { ui.pendingImport = null; say('Restore cancelled.'); render(); },
    'export-readings': function () { download('body-scan-readings-' + C.dayKey(Date.now()) + '.csv', C.readingsCSV(state, state.activeProfile), 'text/csv'); say('Readings downloaded.'); },
    'export-checkins': function () { download('body-scan-checkins-' + C.dayKey(Date.now()) + '.csv', C.checkinsCSV(state, state.activeProfile), 'text/csv'); say('Check-ins downloaded.'); },
    'add-profile': function () { var n = $('#new-profile').value.trim(); if (!n) return say('Type a name first.'); var p = { id: C.uid(), name: n.slice(0, 60) }; state.profiles.push(p); state.activeProfile = p.id; save(); resetUi(); say('Added ' + n + '.'); render(); },
    'sample': function () {
      var p = { id: C.uid(), name: 'Sample (made-up data)', sample: true }, s = C.sampleData(p.id, Date.now(), 7);
      state.profiles.push(p); state.activeProfile = p.id; state.readings = state.readings.concat(s.readings.map(function (r) { r.id = C.uid(); return r; })); state.checkins = state.checkins.concat(s.checkins.map(function (c) { c.id = C.uid(); return c; }));
      save(); resetUi(); ui.tab = 'insights'; say('Sample person added. All of their data is made up.'); render();
    },
    'del-profile': function (el) {
      var p = profile(); if (!sure(el, 'Press the button again to delete ' + p.name + ' and all of their readings and check-ins. This cannot be undone.')) return;
      state.readings = state.readings.filter(function (r) { return r.profile !== p.id; }); state.checkins = state.checkins.filter(function (c) { return c.profile !== p.id; });
      state.profiles = state.profiles.filter(function (x) { return x.id !== p.id; }); if (!state.profiles.length) state.profiles = [{ id: 'me', name: 'Me' }];
      state.activeProfile = state.profiles[0].id; save(); resetUi(); say('Deleted ' + p.name + '.'); render();
    }
  };
  /* Two-press confirmation, built into the page so it works where browser dialogs are blocked. */
  function sure(el, msg) {
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; el.classList.add('armed'); say(msg);
    setTimeout(function () { if (el.isConnected) { delete el.dataset.armed; el.classList.remove('armed'); } }, 6000);
    return false;
  }
  function resetUi() { ui.region = null; ui.queue = []; ui.draft = {}; ui.feel = newFeelDraft(); ui.work = null; ui.trendRegion = null; }

  document.addEventListener('click', function (ev) {
    var el = ev.target.closest('[data-act]'); if (!el || el.disabled) return;
    var fn = actions[el.dataset.act]; if (fn) fn(el);
  });
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('svg [data-act]')) { ev.preventDefault(); var id = ev.target.dataset.region; actions[ev.target.dataset.act](ev.target); var again = $('#view [data-region="' + id + '"]'); if (again) again.focus(); }
  });
  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (el.dataset.draft) ui.draft[el.dataset.draft] = el.value;
    else if (el.dataset.feel) { ui.feel[el.dataset.feel] = el.value; if (el.dataset.feel === 'custom' && el.value && ui.feel.feeling) { ui.feel.feeling = ''; $$('.chip.on').forEach(function (c) { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); }); } }
    else if (el.dataset.work) ui.work[el.dataset.work] = el.type === 'checkbox' ? el.checked : el.value;
    else if (el.dataset.setting === 'script') { state.settings.script = el.value; save(); }
  });
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'profile') { state.activeProfile = el.value; save(); resetUi(); say(''); render(); }
    else if (el.dataset.ui) { ui[el.dataset.ui] = el.value; render(); }
    else if (el.dataset.setting && el.dataset.setting !== 'script') { state.settings[el.dataset.setting] = el.value; ui.draft = { tight: ui.draft.tight, pain: ui.draft.pain, note: ui.draft.note, when: ui.draft.when }; save(); render(); }
    else if (el.id === 'import' && el.files[0]) {
      var file = el.files[0], reader = new FileReader();
      reader.onload = function () {
        try {
          var next = C.sanitize(JSON.parse(reader.result));
          ui.pendingImport = next; say('Backup read. Confirm below to replace what is here.'); render();
        } catch (e) { say(e instanceof SyntaxError ? 'That file is not valid JSON.' : e.message); }
      };
      reader.readAsText(file);
    }
  });

  /* tooltip */
  function showTip(el, x, y) {
    tip.textContent = el.dataset.tip; tip.hidden = false;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2)) + 'px';
    tip.style.top = (y - h - 14 < 6 ? y + 18 : y - h - 14) + 'px';
  }
  document.addEventListener('pointermove', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el && ev.pointerType !== 'touch') showTip(el, ev.clientX, ev.clientY); else tip.hidden = true; });
  document.addEventListener('focusin', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) { var r = el.getBoundingClientRect(); showTip(el, r.left + r.width / 2, r.top); } else tip.hidden = true; });
  document.addEventListener('scroll', function () { tip.hidden = true; }, true);

  /* work-through timer */
  setInterval(function () {
    var el = $('[data-live="timer"]'); if (!el || !ui.work || !ui.work.started) return;
    var s = Math.floor((Date.now() - ui.work.started) / 1000); el.textContent = Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }, 500);

  save();
  render();
})();
