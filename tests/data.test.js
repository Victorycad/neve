import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrentino, parseBolzano, addSuffix, loadForecasts, missingModels, isRecentData, FRESH, JUST_LOADED } from '../js/data.js';
import { createStore } from '../js/store.js';
import { BASE_RESORTS, CATALOG, PASSES, ZONES, accessOf, passOf } from '../js/resorts.js';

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

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const p = { name: 'X', lat: 1, lon: 1, alt: 1 };

test('preferiti: chi è nuovo parte da zero, chi usava già la pagina ritrova i suoi', () => {
  const fresh = createStore(memory()); fresh.migrate(false);
  assert.equal(fresh.list().length, 0);
  const m = memory();
  m.setItem('neve.preferiti', JSON.stringify({ entries: { zermatt: { t: 5, s: 'hidden' }, cervinia: { t: 9, s: 'gone' }, mio: { t: 5, s: 'added', r: { id: 'mio', name: 'Mio', base: p, top: p } } } }));
  const old = createStore(m); old.migrate(true); old.migrate(true);
  const ids = old.list().map((r) => r.id);
  assert.equal(ids.length, BASE_RESORTS.length);
  assert.ok(!ids.includes('zermatt') && ids.includes('cervinia') && ids.includes('mio'));
  old.remove('cervinia'); old.migrate(true);
  assert.ok(!old.has('cervinia'));
});

test('preferiti: il catalogo dà i dati completi, i salvataggi rovinati non bloccano', () => {
  const m = memory(); const s = createStore(m);
  s.add(CATALOG.find((r) => r.id === 'livigno'));
  assert.ok(s.list()[0].zone === 'lombardia' && s.has('livigno'));
  m.setItem('neve.preferiti', '{rotto');
  assert.equal(s.list().length, 0);
});

test('catalogo: id unici, zone note, quote e coordinate sensate', () => {
  assert.ok(CATALOG.length >= 200);
  assert.equal(new Set(CATALOG.map((r) => r.id)).size, CATALOG.length);
  for (const r of CATALOG) {
    assert.ok(ZONES.some((z) => z.id === r.zone), r.name);
    assert.ok(r.id.length <= 64 && r.avalanche.startsWith('https://') && r.top.alt > r.base.alt, r.name);
    for (const q of [r.base, r.top]) assert.ok(q.lat > 36 && q.lat < 47.2 && q.lon > 6 && q.lon < 17 && q.alt < 3900, r.name);
    if (r.site) assert.match(r.site, /^https?:\/\//);
  }
  for (const z of ZONES) assert.ok(CATALOG.some((r) => r.zone === z.id), z.name);
});

test('Dolomiti Superski: comprensori inclusi, convenzionati ed esclusi', () => {
  const ids = PASSES.flatMap((p) => p.ids);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(CATALOG.some((r) => r.id === id), id);
  for (const r of CATALOG.filter((x) => x.zone === 'dolomiti')) assert.equal(passOf(r.id)?.id, 'superski', r.name);
  assert.equal(passOf('gitschberg-jochtal-rio-pusteria').id, 'superski');
  for (const id of ['campiglio', 'passo-brocon-lagorai', 'brentonico-polsa-e-san-valentino']) assert.equal(passOf(id).id, 'partner');
  for (const id of ['livigno', 'nevegal', 'passo-mendola', 'geo-123']) assert.equal(passOf(id), undefined);
});

test('parcheggi: ogni comprensorio ha una destinazione vicina ai suoi impianti', () => {
  let exact = 0;
  for (const r of CATALOG) {
    const a = accessOf(r);
    exact += a.exact;
    assert.ok(a.parking.length > 0, r.name);
    for (const q of a.parking) {
      assert.ok(q.lifts.length > 0 && q.lifts.every(Boolean), r.name);
      const km = Math.hypot((q.lat - r.base.lat) * 111, (q.lon - r.base.lon) * 78);
      assert.ok(km < 30, `${r.name}: ${Math.round(km)} km`);
    }
  }
  assert.ok(exact >= 185);
  assert.match(accessOf(BASE_RESORTS.find((r) => r.id === 'zermatt')).note, /Täsch/);
});

test('in Appennino i modelli solo alpini non sono segnalati come guasti', () => {
  const only = (id) => ({ top: { hours: [{ models: Object.fromEntries(['swiss', 'italy', 'germany', 'europe'].map((k) => [k, { temperature_2m: k === 'italy' || k === 'europe' ? 1 : null }])) }] } });
  assert.deepEqual(missingModels({ a: only() }, [{ id: 'a', top: { lat: 42 } }]), []);
  assert.equal(missingModels({ a: only() }, [{ id: 'a', top: { lat: 46 } }]).length, 2);
});

const answer = (suffix) => ({ utc_offset_seconds: 3600, hourly: { time: [0], [`temperature_2m${suffix}`]: [1] }, daily: { time: [0] } });

test('se un modello è guasto, gli altri funzionano e il guasto è segnalato', async () => {
  globalThis.fetch = async (url) => {
    const models = new URL(url).searchParams.get('models');
    if (models.includes('icon_d2')) return { ok: false, status: 400 };
    return { ok: true, json: async () => [answer(''), answer('')] };
  };
  const f = await loadForecasts([BASE_RESORTS[0]], ['top'], null);
  assert.equal(f.lusia.top.hours[0].v.temperature_2m, 1);
  assert.deepEqual(missingModels(f, [BASE_RESORTS[0]]), ['DWD ICON-D2']);
});

test('limite di richieste: non insiste', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return { ok: false, status: 429 }; };
  await assert.rejects(loadForecasts([BASE_RESORTS[0]], ['top'], null));
  assert.equal(calls, 1);
});

test('scarica solo la cima', async () => {
  const asked = [];
  globalThis.fetch = async (url) => { asked.push(new URL(url).searchParams.get('elevation')); return { ok: true, json: async () => [answer('_ecmwf_ifs')] }; };
  const f = await loadForecasts([BASE_RESORTS[0]], ['top'], null);
  assert.deepEqual(asked, [String(BASE_RESORTS[0].top.alt)]);
  assert.deepEqual(Object.keys(f.lusia), ['top']);
});

test('età dei dati: recenti, vecchi, assenti o con orologio spostato', () => {
  assert.equal(isRecentData(1000, 1000 + FRESH, FRESH), true);
  assert.equal(isRecentData(1000, 1001 + FRESH, FRESH), false);
  assert.equal(isRecentData(null, 1000, FRESH), false);
  assert.equal(isRecentData(5000, 1000, FRESH), false);
  assert.ok(JUST_LOADED < FRESH);
});

test('addSuffix non duplica il nome del modello', () => {
  assert.deepEqual(addSuffix({ time: [], a: 1, b_icon_d2: 2 }, 'icon_d2'), { time: [], a_icon_d2: 1, b_icon_d2: 2 });
});
