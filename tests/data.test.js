import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrentino, parseBolzano, addSuffix, loadForecasts, missingModels } from '../js/data.js';
import { createStore } from '../js/store.js';
import { BASE_RESORTS } from '../js/resorts.js';

const now = new Date(2027, 0, 1, 12).getTime();
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('Trentino: tiene il rilievo più recente e scarta illeggibili e vecchi', () => {
  const r = parseTrentino([
    { code: 'A', date: '31/12/2026 00:00:00', hs: '070' },
    { code: 'A', date: '01/01/2027 00:00:00', hs: '074' },
    { code: 'B', date: '01/01/2027 00:00:00', hs: '///' },
    { code: 'C', date: '01/12/2026 00:00:00', hs: '050' },
  ], now);
  assert.equal(r.A.cm, 74);
  assert.deepEqual(Object.keys(r), ['A']);
});

test('Bolzano: legge fuso orario e scarta valori mancanti', () => {
  const r = parseBolzano([
    { SCODE: 'X', TYPE: 'HS', DATE: '2027-01-01T10:50:00CET', VALUE: 68.1 },
    { SCODE: 'Y', TYPE: 'HS' },
    { SCODE: 'Z', TYPE: 'HS', DATE: '2026-11-01T10:50:00CET', VALUE: 10 },
  ], now);
  assert.equal(r.X.cm, 68);
  assert.equal(r.X.when, Date.UTC(2027, 0, 1, 9, 50));
  assert.deepEqual(Object.keys(r), ['X']);
});

test('preferiti: togli, aggiungi, ripristina, dati rovinati', () => {
  const m = new Map();
  const s = createStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) });
  const p = { name: 'X', lat: 1, lon: 1, alt: 1 };
  s.remove('zermatt');
  s.add({ id: 'livigno', name: 'Livigno', base: p, top: p });
  assert.ok(!s.list().some((r) => r.id === 'zermatt'));
  assert.equal(s.list().at(-1).id, 'livigno');
  s.remove('livigno');
  assert.equal(s.list().length, BASE_RESORTS.length - 1);
  s.reset();
  assert.equal(s.list().length, BASE_RESORTS.length);
  m.set('neve.preferiti', '{rotto');
  assert.equal(s.list().length, BASE_RESORTS.length);
});

const answer = (suffix) => ({ utc_offset_seconds: 3600, hourly: { time: [0], [`temperature_2m${suffix}`]: [1] }, daily: { time: [0] } });

test('se un modello è guasto, gli altri funzionano e il guasto è segnalato', async () => {
  globalThis.fetch = async (url) => {
    const models = new URL(url).searchParams.get('models');
    if (models.includes('icon_d2')) return { ok: false, status: 400 };
    return { ok: true, json: async () => [answer(''), answer('')] };
  };
  const f = await loadForecasts([BASE_RESORTS[0]]);
  assert.equal(f.lusia.top.hours[0].v.temperature_2m, 1);
  assert.deepEqual(missingModels(f), ['DWD ICON-D2']);
});

test('limite di richieste: non insiste', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return { ok: false, status: 429 }; };
  await assert.rejects(loadForecasts([BASE_RESORTS[0]]));
  assert.equal(calls, 1);
});

test('addSuffix non duplica il nome del modello', () => {
  assert.deepEqual(addSuffix({ time: [], a: 1, b_icon_d2: 2 }, 'icon_d2'), { time: [], a_icon_d2: 1, b_icon_d2: 2 });
});
