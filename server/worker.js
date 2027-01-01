// Archivio della lista dei comprensori (Cloudflare Worker + D1).
// POST /lists crea una lista e restituisce il codice. POST /sync (Authorization: Bearer codice) unisce e restituisce le voci.
// Nel database c'è solo l'impronta del codice, mai il codice.
// GET /meteo?punto=lat,lon,quota dà le previsioni da un archivio comune: il servizio meteo limita le richieste
// per connessione, così invece una località si scarica una volta sola per tutti.
const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; // 32 simboli, senza I, L, O, U
const MAX_BODY = 256 * 1024;
const MAX_ENTRIES = 500; // più di tutto il catalogo
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Expose-Headers': 'X-Time', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };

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

// Stessi modelli e variabili di js/calc.js (lo controlla un test): il programma si pubblica come file unico.
const MODELS = 'meteoswiss_icon_ch1,meteoswiss_icon_ch2,italia_meteo_arpae_icon_2i,icon_d2,ecmwf_ifs,best_match';
const VARIABLES = 'temperature_2m,apparent_temperature,rain,snowfall,weather_code,cloud_cover,sunshine_duration,wind_speed_10m,wind_gusts_10m,relative_humidity_2m,visibility,freezing_level_height,uv_index';
const WEATHER_FRESH = 3 * 3600; // secondi: entro quest'età non si riscarica
const WEATHER_KEEP = 24 * 3600; // oltre quest'età non si dà più, nemmeno se il servizio rifiuta

export function upstreamUrl({ lat, lon, alt }) {
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, elevation: alt, hourly: VARIABLES,
    daily: 'sunrise,sunset', past_days: 1, forecast_days: 7, timezone: 'auto', timeformat: 'unixtime', models: MODELS,
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

// Solo Europa e dintorni: fuori da qui la pagina chiede direttamente al servizio meteo.
function parsePoint(value) {
  if (!/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){2}$/.test(value ?? '')) return null;
  const [lat, lon, alt] = value.split(',').map(Number);
  return between(lat, 30, 72) && between(lon, -25, 45) && between(alt, -500, 9000) ? { lat, lon, alt } : null;
}

const logError = (path, error) => console.error(JSON.stringify({ message: 'errore', path, error: String(error?.message ?? error) }));

// Il servizio meteo rifiuta troppe richieste nello stesso istante: in quel caso basta riprovare poco dopo.
async function askUpstream(point) {
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(upstreamUrl(point), { signal: AbortSignal.timeout(6000) });
    const data = await res.text();
    if (res.ok) return data;
    if (res.status !== 429 || !/concurrent/i.test(data) || attempt === 4) throw new Error(`servizio meteo ${res.status}: ${data.slice(0, 200)}`);
    await new Promise((done) => { setTimeout(done, attempt * 300 + Math.random() * 300); });
  }
}

async function weather(url, env) {
  const point = parsePoint(url.searchParams.get('punto'));
  if (!point) return reply(400, { error: 'punto non valido' });
  const key = `${point.lat},${point.lon},${point.alt}`;
  const now = Math.floor(Date.now() / 1000);
  const give = (data, time) => new Response(data, { headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Time': String(time) } });
  let saved = null;
  try { saved = await env.DB.prepare('SELECT time, data FROM weather WHERE point = ?').bind(key).first(); } catch (error) { logError('/meteo lettura', error); }
  if (saved && now - saved.time < WEATHER_FRESH) return give(saved.data, saved.time);
  let data;
  try {
    data = await askUpstream(point);
  } catch (error) {
    logError('/meteo', error);
    return saved && now - saved.time < WEATHER_KEEP ? give(saved.data, saved.time) : reply(503, { error: 'servizio meteo non disponibile' });
  }
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO weather (point, time, data) VALUES (?1, ?2, ?3) ON CONFLICT (point) DO UPDATE SET time = excluded.time, data = excluded.data').bind(key, now, data),
      env.DB.prepare('DELETE FROM weather WHERE time < ?').bind(now - WEATHER_KEEP),
    ]);
  } catch (error) { logError('/meteo scrittura', error); }
  return give(data, now);
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    const { pathname } = url;
    const isWeather = request.method === 'GET' && pathname === '/meteo';
    if (!isWeather && (request.method !== 'POST' || !['/lists', '/sync'].includes(pathname))) return reply(404, { error: 'non trovato' });
    try {
      const ip = request.headers.get('CF-Connecting-IP') ?? 'sconosciuto';
      const limiter = isWeather ? env.LIMIT_WEATHER : pathname === '/lists' ? env.LIMIT_CREATE : env.LIMIT_SYNC;
      if (!(await limiter.limit({ key: ip })).success) return reply(429, { error: 'troppe richieste' });
      if (isWeather) return await weather(url, env);
      return pathname === '/lists' ? await createList(env) : await sync(request, env);
    } catch (error) {
      logError(pathname, error);
      return reply(500, { error: 'errore interno' });
    }
  },
};
