const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/body-scan-core.js');

const H = 3600000, T0 = new Date(2026, 0, 10, 9).getTime();
const rd = (region, dayOffset, v) => Object.assign({ id: region + dayOffset, profile: 'me', t: T0 + dayOffset * C.DAY, region }, v);

test('regions: every side region has a mirrored partner on the other side', () => {
  assert.equal(C.REGIONS.length, 50);
  for (const r of C.REGIONS) {
    if (r.side === 'C') { assert.equal(r.pair, null); continue; }
    const p = C.REGION_BY_ID[r.pair];
    assert.ok(p, r.id); assert.equal(p.pair, r.id); assert.notEqual(p.side, r.side); assert.equal(p.key, r.key);
  }
  // Front view: the person's right is drawn on the left. Back view: the reverse.
  assert.ok(C.REGION_BY_ID['f-shoulder-R'].shape.e[0] < 100);
  assert.ok(C.REGION_BY_ID['b-trap-L'].shape.r[0] < 100);
  assert.ok(C.REGION_BY_ID['b-trap-R'].shape.r[0] >= 100);
});

test('baseline is the median of the first three, and change starts at the fourth reading', () => {
  const rs = [5, 3, 4].map((v, i) => rd('b-trap-L', i, { tight: v }));
  let s = C.summarize(rs, 'b-trap-L', 'tight');
  assert.equal(s.baseline, 4); assert.equal(s.change, null); assert.equal(s.notable, false);
  rs.push(rd('b-trap-L', 3, { tight: 7 }));
  s = C.summarize(rs, 'b-trap-L', 'tight');
  assert.equal(s.change, 3); assert.equal(s.notable, true);
  assert.equal(C.summarize(rs, 'b-trap-R', 'tight'), null);
});

test('a drop in pressure tolerated is flagged, a rise counts as eased', () => {
  const base = [3, 3, 3].map((v, i) => rd('b-neckb-C', i, { force: v }));
  const worse = C.changesFromBaseline(base.concat(rd('b-neckb-C', 3, { force: 2.2 })));
  assert.equal(worse.length, 1); assert.equal(worse[0].improved, false);
  const better = C.changesFromBaseline(base.concat(rd('b-neckb-C', 3, { force: 3.9 })));
  assert.equal(better[0].improved, true);
  assert.equal(C.changesFromBaseline(base.concat(rd('b-neckb-C', 3, { force: 2.8 }))).length, 0);
});

test('asymmetry needs both sides measured close together and a gap past the threshold', () => {
  const a = [rd('b-trap-L', 0, { tight: 6, temp: 33.9 }), rd('b-trap-R', 0, { tight: 3, temp: 33.6 })];
  const found = C.asymmetries(a);
  assert.equal(found.length, 1); assert.equal(found[0].metric, 'tight'); assert.equal(found[0].higher, 'L');
  const apart = [rd('b-trap-L', 0, { tight: 6 }), rd('b-trap-R', 3, { tight: 3 })];
  assert.equal(C.asymmetries(apart).length, 0);
});

test('feeling links wait for enough days, then compare days with and without', () => {
  const readings = [], checkins = [];
  for (let d = 0; d < 8; d++) {
    const stressed = d % 2 === 0;
    readings.push(rd('b-trap-L', d, { tight: stressed ? 7 : 3 }));
    if (stressed) checkins.push({ id: 'c' + d, profile: 'me', t: T0 + d * C.DAY + H, feeling: 'stressed', intensity: 8, regions: ['b-trap-L'] });
  }
  const few = C.feelingLinks(checkins.slice(0, 2), readings);
  assert.equal(few.ready.length, 0); assert.equal(few.waiting[0].needWith, 1);
  const all = C.feelingLinks(checkins, readings);
  assert.equal(all.ready[0].feeling, 'stressed'); assert.equal(all.ready[0].diff, 4);
  assert.ok(all.ready[0].r > 0.99);
  assert.deepEqual(C.feelingPlaces(checkins)[0].places[0], { region: 'b-trap-L', label: 'Left upper trapezius', n: 4 });
});

test('work-through effect and streaks', () => {
  const now = new Date(2026, 0, 20, 15).getTime();
  const mk = (daysAgo, work) => ({ id: 'w' + daysAgo, profile: 'me', t: now - daysAgo * C.DAY, feeling: 'anxious', intensity: 8, regions: [], work });
  const cs = [mk(0, { after: 4 }), mk(1, { after: 2 }), mk(2, { after: 3 }), mk(4, { after: 3 }), mk(5, null)];
  const e = C.workEffect(cs);
  assert.equal(e.n, 4); assert.equal(e.before, 8); assert.equal(e.after, 3);
  assert.equal(C.streak(cs, 'anxious', now), 3);
  assert.equal(C.streak(cs.slice(1), 'anxious', now), 2, 'a streak still counts if today is not done yet');
  assert.equal(C.streak(cs.slice(2), 'anxious', now), 0);
});

test('units round-trip', () => {
  assert.ok(Math.abs(C.forceIn(C.forceOut(2.5, 'lb'), 'lb') - 2.5) < 1e-9);
  assert.ok(Math.abs(C.tempOut(37, 'F') - 98.6) < 1e-9);
  assert.ok(Math.abs(C.tempIn(98.6, 'F') - 37) < 1e-9);
});

test('sanitize drops bad rows and rejects non-exports', () => {
  assert.throws(() => C.sanitize({ hello: 1 }), /not a Body Scan export/);
  const clean = C.sanitize({
    profiles: [{ id: 'me', name: 'Me' }], activeProfile: 'gone',
    readings: [rd('b-trap-L', 0, { tight: 99, pain: 4, note: 7 }), rd('nowhere', 0, { tight: 1 }), { profile: 'other', region: 'b-trap-L', t: 1 }],
    checkins: [{ profile: 'me', t: T0, feeling: '  sad ', intensity: 5, regions: ['b-trap-L', 'bogus'], work: { after: 50 } }, { profile: 'me', t: T0, feeling: '' }],
    settings: { force: 'stone', forceScale: -4 }
  });
  assert.equal(clean.activeProfile, 'me');
  assert.equal(clean.readings.length, 1); assert.equal(clean.readings[0].tight, null); assert.equal(clean.readings[0].pain, 4); assert.equal(clean.readings[0].note, '');
  assert.equal(clean.checkins.length, 1); assert.equal(clean.checkins[0].feeling, 'sad'); assert.deepEqual(clean.checkins[0].regions, ['b-trap-L']); assert.equal(clean.checkins[0].work.after, null);
  assert.equal(clean.settings.force, 'kg'); assert.equal(clean.settings.forceScale, 1);
});

test('CSV escapes quotes, commas and spreadsheet formulas', () => {
  const state = C.emptyState();
  state.readings.push(rd('f-jaw-C', 0, { tight: 2, note: '=SUM(A1), "quoted"' }));
  const csv = C.readingsCSV(state, 'me').split('\r\n');
  assert.equal(csv.length, 3);
  assert.ok(csv[1].endsWith(',"\'=SUM(A1), ""quoted"""'));
});

test('sample data is flagged as simulated and survives sanitize', () => {
  const s = C.sampleData('p', new Date(2026, 5, 1).getTime(), 7);
  assert.ok(s.readings.length > 100 && s.checkins.length > 5);
  assert.ok(s.readings.every(r => r.sim) && s.checkins.every(c => c.sim));
  const st = C.emptyState(); st.profiles = [{ id: 'p', name: 'S' }]; st.readings = s.readings; st.checkins = s.checkins;
  const clean = C.sanitize(st);
  assert.equal(clean.readings.length, s.readings.length); assert.equal(clean.checkins.length, s.checkins.length);
});
