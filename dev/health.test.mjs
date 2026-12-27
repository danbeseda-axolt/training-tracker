// Health data from the phone (build 5-22). Pure rules in health.js.
// node --test "tracker/dev/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../health.js';
import * as E from '../engine.js';

const TZ = 'Europe/Prague';

test('localDay uses the time zone: 23:30 UTC on the 24th is the 25th in Prague (summer time)', () => {
  assert.equal(H.localDay('2026-10-24T23:30:00Z', TZ), '2026-10-25');
  assert.equal(H.localDay('nonsense', TZ), null);
});

test('asleepMinutes: stages without awake and in-bed time; a plain sample by its value unless marked awake', () => {
  assert.equal(H.asleepMinutes({ value: 480, stages: [{ stage: 'light', durationMinutes: 200 }, { stage: 'deep', durationMinutes: 90 }, { stage: 'rem', durationMinutes: 100 }, { stage: 'awake', durationMinutes: 30 }, { stage: 'inBed', durationMinutes: 60 }] }), 390);
  assert.equal(H.asleepMinutes({ value: 420 }), 420);
  assert.equal(H.asleepMinutes({ value: 30, sleepState: 'awake' }), 0);
});

test('dailyRows: sleep on the morning it ends, averages per day, last weight of the day, impossible values dropped', () => {
  const rows = H.dailyRows({
    sleep: [{ value: 400, startDate: '2026-10-23T21:30:00Z', endDate: '2026-10-24T05:10:00Z' }],
    restingHeartRate: [{ value: 56, startDate: '2026-10-24T06:00:00Z' }, { value: 58, startDate: '2026-10-24T18:00:00Z' }, { value: 900, startDate: '2026-10-24T19:00:00Z' }],
    heartRateVariability: [{ value: 41, startDate: '2026-10-24T03:00:00Z' }],
    steps: [{ value: 8000, startDate: '2026-10-23T22:00:00Z' }],
    weight: [{ value: 82.4, startDate: '2026-10-24T05:00:00Z' }, { value: 81.9, startDate: '2026-10-24T20:00:00Z' }]
  }, TZ);
  assert.deepEqual(rows, [{ day: '2026-10-24', sleep_min: 400, resting_hr: 57, hrv_ms: 41, steps: 8000, weight_kg: 81.9 }]);
});

test('recovery: usual level from the 28 days before the last week; flags only on a pattern', () => {
  const rows = [];
  for (let i = 34; i >= 0; i--) {
    const day = E.addDays('2026-10-25', -i);
    const recent = i < 7;
    rows.push({ day, sleep_min: recent && i < 3 && i !== 1 ? 330 : 450, resting_hr: recent ? 60 : 54, hrv_ms: recent ? 34 : 45, steps: 9000, weight_kg: 82 });
  }
  const r = H.recovery(rows, '2026-10-25', E.addDays);
  assert.equal(r.lastNight, 330);
  assert.equal(r.rhrUsual, 54); assert.equal(r.rhr7, 60);
  assert.deepEqual(r.flags, ['short-sleep', 'rhr-high', 'hrv-low']);
  const calm = H.recovery(rows.map(x => ({ ...x, sleep_min: 450, resting_hr: 54, hrv_ms: 45 })), '2026-10-25', E.addDays);
  assert.deepEqual(calm.flags, []);
  assert.equal(H.recovery([], '2026-10-25', E.addDays).lastNight, null);
});

test('hm formats minutes', () => {
  assert.equal(H.hm(400), '6 h 40');
  assert.equal(H.hm(null), '—');
});

test('advice: lighter on a pattern with the numbers; a single short night is only a note; nothing otherwise', () => {
  const mk = (sleeps) => sleeps.map((m, i) => ({ day: E.addDays('2026-10-26', -i), sleep_min: m, resting_hr: null, hrv_ms: null, steps: null, weight_kg: null }));
  const a = H.advice(mk([330, 450, 340, 450, 450]), '2026-10-26', E.addDays);
  assert.equal(a.level, 'lighter');
  assert.deepEqual(a.why, ['Short sleep: 5 h 30, 7 h 30, 5 h 40 in the last three nights.']);
  assert.deepEqual(H.advice(mk([320, 450, 450]), '2026-10-26', E.addDays), { level: 'note', why: ['Short night: 5 h 20. Fine to train; end a set when form breaks.'] });
  assert.equal(H.advice(mk([450, 450, 450]), '2026-10-26', E.addDays), null);
  assert.equal(H.advice([], '2026-10-26', E.addDays), null);
});

test('restingFromHourly: lowest hourly average inside the night, on the wake day; 01-06 local when no sleep; short naps and junk ignored', () => {
  const hour = (iso, v) => ({ startDate: iso, value: v });
  const sleep = [{ value: 420, startDate: '2026-10-24T21:00:00Z', endDate: '2026-10-25T04:30:00Z' }, { value: 40, startDate: '2026-10-25T13:00:00Z', endDate: '2026-10-25T13:40:00Z' }];
  const hourly = [hour('2026-10-24T20:00:00Z', 70), hour('2026-10-24T22:00:00Z', 58), hour('2026-10-25T01:00:00Z', 52), hour('2026-10-25T03:00:00Z', 55), hour('2026-10-25T13:00:00Z', 40),
    hour('2026-10-25T23:30:00Z', 61), hour('2026-10-26T01:00:00Z', 54), hour('2026-10-26T03:00:00Z', 57), hour('2026-10-26T02:00:00Z', 900)];
  const r = H.restingFromHourly(hourly, sleep, TZ);
  assert.deepEqual(r.map(x => [x.startDate.slice(0, 10), x.value]), [['2026-10-25', 52], ['2026-10-26', 54]]);
  assert.deepEqual(H.restingFromHourly([], sleep, TZ), []);
});

/* 5-28 */
test('syncWindow: whole local days, from the last good sync plus three, sleep from half a day earlier', () => {
  const now = new Date(2026, 9, 26, 17, 40).getTime();
  const w = H.syncWindow(now, new Date(2026, 9, 26, 9, 0).toISOString());
  assert.equal(new Date(w.start).getHours(), 0);
  assert.equal(w.firstDay, '2026-10-22');
  assert.equal(Date.parse(w.start) - Date.parse(w.sleepStart), 12 * 3600e3);
  assert.equal(H.syncWindow(now, new Date(2026, 9, 16, 17, 0).toISOString()).firstDay, '2026-10-12', 'ten days away: all of them, plus three');
  assert.equal(H.syncWindow(now, null).firstDay, '2026-09-26');
  assert.equal(H.syncWindow(now, 'nonsense').firstDay, '2026-09-26');
});
test('healthStopped: says since when, and whether access or the watch is the cause; quiet for 3 days, without history, when hidden, off Android', () => {
  const a = { plugin: true, connected: false, granted: null, lastDay: '2026-10-26' };
  const t = (o, d = '2026-12-27') => H.healthStopped({ ...a, ...o }, d, E.addDays);
  assert.deepEqual(t({}), { kind: 'reconnect', since: '2026-10-26' });
  assert.deepEqual(t({ connected: true }), { kind: 'stopped', since: '2026-10-26' });
  assert.equal(t({ connected: true, granted: [] }).kind, 'reconnect', 'access taken away in Health Connect');
  assert.equal(t({}, '2026-10-29'), null);
  assert.ok(t({}, '2026-10-30'));
  for (const o of [{ lastDay: null }, { hidden: '2026-10-26' }, { plugin: false }]) assert.equal(t(o), null);
  assert.equal(H.lastHealthDay([{ day: '2026-10-26', sleep_min: 400 }, { day: '2026-10-28', steps: 900, sleep_min: null, resting_hr: null }]), '2026-10-26', 'steps alone do not count');
  assert.equal(H.lastHealthDay([], '2026-10-20'), '2026-10-20');
});
