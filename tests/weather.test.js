import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { upstreamUrl } from '../server/worker.js';
import { forecastUrl, loadForecasts } from '../js/data.js';
import { MODELS, FALLBACK } from '../js/calc.js';
import { BASE_RESORTS, CATALOG } from '../js/resorts.js';

const SERVER = 'https://x.test';
const KEYS = [...MODELS.flatMap((m) => m.keys), FALLBACK];
const forecast = { utc_offset_seconds: 3600, hourly: { time: [0], temperature_2m_ecmwf_ifs: [1] }, daily: { time: [0] } };
const realFetch = globalThis.fetch;
const realNow = Date.now;
let env; let calls; let status; let serverDown; let allowed;

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({ bind: (...a) => prepare(sql, a), all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) ?? null, run: async () => db.prepare(sql).run(...args) });
  return { db, prepare, batch: async (list) => { const out = []; for (const s of list) out.push(await s.all()); return out; } };
}

beforeEach(() => {
  calls = []; status = 200; serverDown = false; allowed = true;
  env = { DB: fakeD1(), LIMIT_WEATHER: { limit: async () => ({ success: allowed }) } };
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(SERVER)) {
      if (serverDown) throw new TypeError('rete');
      return worker.fetch(new Request(url, { method: init?.method }), env);
    }
    calls.push(String(url));
    const many = new URL(url).searchParams.get('latitude').includes(',');
    return new Response(JSON.stringify(status === 200 ? (many ? new URL(url).searchParams.get('latitude').split(',').map(() => forecast) : forecast) : { error: true }), { status });
  };
});
afterEach(() => { globalThis.fetch = realFetch; Date.now = realNow; });
const load = (n = 1) => loadForecasts(BASE_RESORTS.slice(0, n), ['top'], SERVER);

test('server e pagina chiedono al servizio meteo le stesse cose', () => {
  const p = BASE_RESORTS[0].top;
  assert.equal(upstreamUrl(p), forecastUrl([p], KEYS));
});

test('tanti amici, una sola richiesta al servizio meteo per comprensorio', async () => {
  for (let i = 0; i < 5; i += 1) assert.equal((await load(3)).lusia.top.hours[0].v.temperature_2m, 1);
  assert.equal(calls.length, 3);
});

test('dopo 3 ore il server riscarica; se il servizio rifiuta dà i dati salvati con la loro ora', async () => {
  const start = Math.floor(realNow() / 1000);
  await load();
  Date.now = () => realNow() + 4 * 3600e3;
  status = 429;
  const f = await load();
  assert.equal(calls.length, 2);
  assert.ok(Math.abs(f.lusia.top.time - start) < 5);
  status = 200;
  assert.ok((await load()).lusia.top.time > start + 3 * 3600);
  assert.equal(calls.length, 3);
});

test('dati più vecchi di un giorno non si danno e si cancellano', async () => {
  await load();
  Date.now = () => realNow() + 25 * 3600e3;
  status = 429;
  await assert.rejects(load(), { status: 429 });
  status = 200;
  await loadForecasts([BASE_RESORTS[1]], ['top'], SERVER);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM weather').get().n, 1);
});

test('server fermo o pieno: la pagina chiede direttamente al servizio meteo', async () => {
  serverDown = true;
  assert.equal(Object.keys(await load(3)).length, 3);
  assert.equal(calls.length, 1);
  serverDown = false; allowed = false;
  assert.equal(Object.keys(await load(3)).length, 3);
  assert.equal(calls.length, 2);
});

test('database guasto: il server dà comunque le previsioni', async () => {
  env.DB = { prepare() { throw new Error('guasto'); } };
  assert.ok((await load()).lusia);
  assert.equal(calls.length, 1);
});

test('il server rifiuta punti non validi', async () => {
  for (const q of ['', '?punto=1', '?punto=a,b,c', '?punto=46,11,99999', '?punto=46,-120,1000', '?punto=46,11,', '?punto=46,11,1,1']) {
    assert.equal((await fetch(`${SERVER}/meteo${q}`)).status, 400, q);
  }
  assert.equal(calls.length, 0);
});

test('"troppe richieste insieme": il server aspetta un attimo e riprova', async () => {
  let first = true;
  const ok = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith(SERVER) && first) { first = false; calls.push('rifiutata'); return new Response('{"error":true,"reason":"Too many concurrent requests"}', { status: 429 }); }
    return ok(url, init);
  };
  assert.equal((await fetch(`${SERVER}/meteo?punto=46,11,2000`)).status, 200);
  assert.equal(calls.length, 2);
});

test('la pagina chiede al server pochi punti alla volta', async () => {
  let open = 0; let most = 0;
  const ok = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    open += 1; most = Math.max(most, open);
    await new Promise((r) => { setTimeout(r, 2); });
    try { return await ok(url, init); } finally { open -= 1; }
  };
  const f = await loadForecasts(CATALOG.slice(0, 40), ['top'], SERVER);
  assert.equal(Object.keys(f).length, 40);
  assert.ok(most <= 12, String(most)); // 6 della pagina, ognuna con la sua richiesta dal server
});
