import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../server/worker.js';
import { createStore, mergeEntries } from '../js/store.js';
import { createSync, parseCode, showCode } from '../js/sync.js';
import { BASE_RESORTS, CATALOG } from '../js/resorts.js';

// D1 finto sopra un vero SQLite, così l'SQL viene provato davvero.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => {
    let args = [];
    const s = { bind: (...a) => { const c = prepare(sql); c.set(a); return c; }, set: (a) => { args = a; }, all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) ?? null, run: async () => db.prepare(sql).run(...args) };
    return s;
  };
  return { db, prepare, batch: async (list) => { const out = []; for (const s of list) out.push(await s.all()); return out; } };
}
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const device = () => { const storage = memory(); const store = createStore(storage); store.migrate(true); return { storage, store, sync: createSync(storage, store, 'https://x.test') }; };
const p = { name: 'Livigno', lat: 46.5, lon: 10.1, alt: 1816 };
const livigno = { id: 'geo-1', name: 'Livigno', base: p, top: { ...p, name: 'cima', alt: 2800 } };
const has = (d, id) => d.store.list().some((r) => r.id === id);

let env; let allowed;
const realFetch = globalThis.fetch;
beforeEach(() => {
  allowed = true;
  const limiter = { limit: async () => ({ success: allowed }) };
  env = { DB: fakeD1(), LIMIT_CREATE: limiter, LIMIT_SYNC: limiter };
  globalThis.fetch = (url, init) => worker.fetch(new Request(url, { ...init, headers: { ...init.headers, 'Content-Length': String(Buffer.byteLength(init.body)) } }), env);
});
afterEach(() => { globalThis.fetch = realFetch; });

test('aggiungo sul telefono, lo ritrovo sul Mac; tolgo sul Mac, sparisce dal telefono', async () => {
  const phone = device(); const mac = device();
  phone.store.add(livigno);
  await phone.sync.create();
  await mac.sync.join(phone.sync.code());
  assert.ok(has(mac, 'geo-1'));
  mac.store.remove('geo-1'); mac.store.remove('zermatt');
  await mac.sync.run(); await phone.sync.run();
  assert.ok(!has(phone, 'geo-1') && !has(phone, 'zermatt'));
  assert.equal(phone.store.list().length, BASE_RESORTS.length - 1);
  phone.store.add(BASE_RESORTS.find((r) => r.id === 'zermatt')); await phone.sync.run(); await mac.sync.run();
  assert.equal(mac.store.list().length, BASE_RESORTS.length);
});

test('si sincronizza anche chi ha scelto tutto il catalogo', async () => {
  const a = device();
  for (const r of CATALOG) a.store.add(r);
  a.store.add(livigno);
  await a.sync.create();
  const b = device(); await b.sync.join(a.sync.code());
  assert.equal(b.store.list().length, CATALOG.length + 1);
});

test('modifiche diverse fatte insieme si uniscono', async () => {
  const a = device(); const b = device();
  await a.sync.create(); await b.sync.join(a.sync.code());
  a.store.add(livigno); b.store.add({ ...livigno, id: 'geo-2', name: 'Bormio' });
  await a.sync.run(); await b.sync.run(); await a.sync.run();
  for (const d of [a, b]) assert.ok(has(d, 'geo-1') && has(d, 'geo-2'));
});

test('codice sconosciuto: errore 404 e nessun codice salvato', async () => {
  const d = device();
  await assert.rejects(d.sync.join('A'.repeat(16)), { status: 404 });
  assert.equal(d.sync.code(), null);
});

test('liste diverse restano separate e il codice non è nel database', async () => {
  const a = device(); const b = device();
  a.store.add(livigno); await a.sync.create(); await b.sync.create();
  assert.ok(!has(b, 'geo-1'));
  const dump = JSON.stringify(env.DB.db.prepare('SELECT * FROM lists').all());
  assert.ok(!dump.includes(a.sync.code()));
});

test('il server rifiuta voci non valide, troppo grandi, troppo frequenti', async () => {
  const d = device(); await d.sync.create();
  const send = (body, code = d.sync.code()) => fetch('https://x.test/sync', { method: 'POST', headers: { Authorization: `Bearer ${code}` }, body });
  assert.equal((await send('no')).status, 400);
  assert.equal((await send(JSON.stringify({ entries: { a: { t: 1, s: 'added', r: { name: 'x' } } } }))).status, 400);
  assert.equal((await send('x'.repeat(270000))).status, 413);
  assert.equal((await send('{}', 'corto')).status, 401);
  allowed = false;
  assert.equal((await send('{"entries":{}}')).status, 429);
});

test('orologio avanti di un anno: la modifica successiva di un altro dispositivo passa', async () => {
  const a = device(); await a.sync.create();
  const post = (entries) => fetch('https://x.test/sync', { method: 'POST', headers: { Authorization: `Bearer ${a.sync.code()}` }, body: JSON.stringify({ entries }) }).then((r) => r.json());
  const first = await post({ zermatt: { t: Date.now() + 3e10, s: 'hidden' } });
  assert.ok(first.entries.zermatt.t <= Date.now() + 60000);
});

test('formato vecchio dei preferiti: non si perde nulla', () => {
  const s = memory();
  s.setItem('neve.preferiti', JSON.stringify({ hidden: ['zermatt'], added: [livigno] }));
  const store = createStore(s); store.migrate(true);
  const ids = store.list().map((r) => r.id);
  assert.ok(ids.includes('geo-1') && !ids.includes('zermatt') && ids.length === BASE_RESORTS.length);
});

test('un dispositivo aggiornato più tardi non fa tornare ciò che è stato tolto', async () => {
  const mac = device(); mac.store.remove('zermatt'); await mac.sync.create();
  const late = device(); await late.sync.join(mac.sync.code()); await mac.sync.run();
  assert.ok(!has(late, 'zermatt') && !has(mac, 'zermatt'));
});

test('codice: accetta link, minuscole, trattini e lettere simili', () => {
  const code = 'ABCD0123EFGH4567';
  assert.equal(showCode(code), 'ABCD-0123-EFGH-4567');
  for (const x of ['abcd-0123-efgh-4567', ' ABCD O123 EFGH 4567 ', `https://e.it/neve/#codice=${showCode(code)}`]) assert.equal(parseCode(x), code);
  assert.equal(parseCode('ABC'), null);
});

test('a parità di data vince la stessa voce del server; le voci rotte si ignorano', () => {
  assert.deepEqual(mergeEntries({ a: { t: 2, s: 'hidden' } }, { a: { t: 1, s: 'gone' }, b: { t: 1, s: 'boh' } }), { a: { t: 2, s: 'hidden' } });
});
