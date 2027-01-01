// Archivio della lista dei comprensori (Cloudflare Worker + D1).
// POST /lists crea una lista e restituisce il codice. POST /sync (Authorization: Bearer codice) unisce e restituisce le voci.
// Nel database c'è solo l'impronta del codice, mai il codice.
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; // 32 simboli, senza I, L, O, U
const MAX_BODY = 64 * 1024;
const MAX_ENTRIES = 200;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };

const reply = (status, body) => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });
const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => ALPHABET[b % 32]).join('');
async function fingerprint(code) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const text = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max;
const between = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
function cleanPlace(p) {
  if (!p || !text(p.name, 120) || !between(p.lat, -90, 90) || !between(p.lon, -180, 180) || !between(p.alt, -500, 9000)) return null;
  return { name: p.name, lat: p.lat, lon: p.lon, alt: p.alt };
}
function cleanEntry(id, e, now) {
  if (!text(id, 64) || !e || !between(e.t, 0, Number.MAX_SAFE_INTEGER)) return null;
  const t = Math.min(Math.floor(e.t), now + 60000); // un orologio sbagliato non deve bloccare le modifiche future
  if (e.s === 'hidden' || e.s === 'gone') return { id, t, data: JSON.stringify({ s: e.s }) };
  if (e.s !== 'added' || !text(e.r?.name, 120)) return null;
  const base = cleanPlace(e.r.base);
  const top = cleanPlace(e.r.top);
  return base && top ? { id, t, data: JSON.stringify({ s: 'added', r: { id, name: e.r.name, base, top } }) } : null;
}

async function createList(env) {
  const code = newCode();
  await env.DB.prepare('INSERT INTO lists (id, created) VALUES (?, ?)').bind(await fingerprint(code), Date.now()).run();
  return reply(201, { code });
}

async function sync(request, env) {
  const code = /^Bearer ([A-Z0-9]{16})$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!code) return reply(401, { error: 'codice mancante' });
  if (!(Number(request.headers.get('Content-Length')) <= MAX_BODY)) return reply(413, { error: 'troppi dati' });
  const list = await fingerprint(code);
  if (!(await env.DB.prepare('SELECT id FROM lists WHERE id = ?').bind(list).first())) return reply(404, { error: 'codice sconosciuto' });

  const body = await request.text();
  if (body.length > MAX_BODY) return reply(413, { error: 'troppi dati' });
  let incoming;
  try { incoming = Object.entries(JSON.parse(body).entries); } catch { return reply(400, { error: 'richiesta non valida' }); }
  if (incoming.length > MAX_ENTRIES) return reply(413, { error: 'troppi dati' });
  const now = Date.now();
  const clean = incoming.map(([id, e]) => cleanEntry(id, e, now));
  if (clean.includes(null)) return reply(400, { error: 'voce non valida' });

  const upsert = env.DB.prepare(`INSERT INTO entries (list, id, t, data)
    SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM entries WHERE list = ?1 AND id = ?2) OR (SELECT COUNT(*) FROM entries WHERE list = ?1) < ${MAX_ENTRIES}
    ON CONFLICT (list, id) DO UPDATE SET t = excluded.t, data = excluded.data WHERE excluded.t > entries.t`);
  const read = env.DB.prepare('SELECT id, t, data FROM entries WHERE list = ?').bind(list);
  const results = await env.DB.batch([...clean.map((e) => upsert.bind(list, e.id, e.t, e.data)), read]);
  return reply(200, { entries: Object.fromEntries(results.at(-1).results.map((r) => [r.id, { t: r.t, ...JSON.parse(r.data) }])) });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const { pathname } = new URL(request.url);
    if (request.method !== 'POST' || !['/lists', '/sync'].includes(pathname)) return reply(404, { error: 'non trovato' });
    try {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'sconosciuto';
      const limiter = pathname === '/lists' ? env.LIMIT_CREATE : env.LIMIT_SYNC;
      if (!(await limiter.limit({ key: ip })).success) return reply(429, { error: 'troppe richieste' });
      return pathname === '/lists' ? await createList(env) : await sync(request, env);
    } catch (error) {
      console.error(JSON.stringify({ message: 'errore', path: pathname, error: String(error?.message ?? error) }));
      return reply(500, { error: 'errore interno' });
    }
  },
};
