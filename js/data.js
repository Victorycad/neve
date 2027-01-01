// Scarica previsioni, neve al suolo e località.
import { MODELS, FALLBACK, VARIABLES, mergeHours } from './calc.js';
import { SERVER } from './sync.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const SEARCH = 'https://geocoding-api.open-meteo.com/v1/search';
const TRENTINO = 'https://dati.meteotrentino.it/service.asmx/tuttiUltimiRilieviNeve';
const BOLZANO = 'https://geoservices.buergernetz.bz.it/services/meteo/v1/sensors?sensor_code=HS';
const KEYS = [...MODELS.flatMap((m) => m.keys), FALLBACK];
const MAX_AGE_DAYS = 7;

// Il servizio gratuito ha un limite di richieste: dati recenti non si riscaricano. Età in secondi.
export const FRESH = 2 * 3600; // le previsioni cambiano poche volte al giorno
export const JUST_LOADED = 10 * 60; // sotto questa età non riscarica nemmeno il tasto "Aggiorna"
export const isRecentData = (time, now, maxAge) => Boolean(time) && now >= time && now - time <= maxAge;

async function get(url, as = 'json') {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000), cache: 'no-store' });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res[as]();
}

export function forecastUrl(points, keys) {
  const list = (k) => points.map((p) => p[k]).join(',');
  const q = new URLSearchParams({
    latitude: list('lat'), longitude: list('lon'), elevation: list('alt'), hourly: VARIABLES.join(','),
    daily: 'sunrise,sunset', past_days: 1, forecast_days: 7, timezone: 'auto', timeformat: 'unixtime', models: keys.join(','),
  });
  return `${FORECAST}?${q}`;
}

// Con un solo modello Open-Meteo non aggiunge il nome del modello alle variabili: lo si aggiunge qui.
export function addSuffix(block, key) {
  return Object.fromEntries(Object.entries(block).map(([k, v]) => [k === 'time' || k.endsWith(`_${key}`) ? k : `${k}_${key}`, v]));
}

// Previsioni dall'archivio comune (server/worker.js): non consumano il limite di chi apre la pagina.
// null se il server non le ha: in quel caso si chiedono direttamente al servizio meteo.
async function fetchShared(p, server) {
  try {
    const res = await fetch(`${server}/meteo?punto=${p.lat},${p.lon},${p.alt}`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    if (!res.ok) return null;
    const raw = await res.json();
    return raw.hourly && raw.daily ? { ...raw, time: Number(res.headers.get('X-Time')) || null } : null;
  } catch { return null; }
}

// Esegue i lavori pochi alla volta: il servizio meteo rifiuta troppe richieste nello stesso istante.
const AT_ONCE = 6;
async function inTurn(items, job) {
  const queue = [...items];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length) await job(queue.shift()); }));
}

async function fetchPoints(points) {
  const asList = (x) => (Array.isArray(x) ? x : [x]);
  try {
    return asList(await get(forecastUrl(points, KEYS)));
  } catch (error) {
    // Limite di richieste o rete assente: riprovare modello per modello peggiorerebbe solo le cose.
    if (error.status === 429 || !error.status) throw error;
    const parts = await Promise.allSettled(KEYS.map(async (k) => [k, asList(await get(forecastUrl(points, [k])))]));
    const good = parts.filter((p) => p.status === 'fulfilled').map((p) => p.value);
    if (!good.length) throw error;
    return points.map((_, i) => ({
      utc_offset_seconds: good[0][1][i].utc_offset_seconds,
      hourly: Object.assign({}, ...good.map(([k, r]) => addSuffix(r[i].hourly, k))),
      daily: Object.assign({}, ...good.map(([k, r]) => addSuffix(r[i].daily, k))),
    }));
  }
}

function prepare(raw) {
  const pick = (name) => KEYS.map((k) => raw.daily[`${name}_${k}`]).find((l) => l?.some(Boolean)) ?? [];
  return { ...mergeHours(raw), time: raw.time ?? Math.floor(Date.now() / 1000), sunrise: pick('sunrise'), sunset: pick('sunset') };
}

// Restituisce { idComprensorio: { top } }, o i livelli chiesti ('base', 'top'). time è l'ora in cui i dati sono stati scaricati.
// Prima l'archivio comune, poi il servizio meteo per ciò che manca. server = null salta l'archivio.
export async function loadForecasts(resorts, levels = ['top'], server = SERVER) {
  const out = {};
  const missing = [];
  await inTurn(resorts, async (r) => {
    const raws = server ? await Promise.all(levels.map((l) => fetchShared(r[l], server))) : [null];
    if (raws.every(Boolean)) out[r.id] = Object.fromEntries(levels.map((l, i) => [l, prepare(raws[i])]));
    else missing.push(r);
  });
  const groups = [];
  const size = Math.floor(20 / levels.length);
  for (let i = 0; i < missing.length; i += size) groups.push(missing.slice(i, i + size));
  await Promise.all(groups.map(async (group) => {
    const data = await fetchPoints(group.flatMap((r) => levels.map((l) => r[l])));
    group.forEach((r, i) => { out[r.id] = Object.fromEntries(levels.map((l, j) => [l, prepare(data[levels.length * i + j])])); });
  }));
  return out;
}

// Modelli che non hanno dato nessun valore dove avrebbero dovuto (due coprono solo le Alpi).
export function missingModels(forecasts, resorts) {
  return MODELS.filter((m) => {
    const places = resorts.filter((r) => forecasts[r.id] && r.top.lat >= (m.minLat ?? -90) && (!m.minLat || r.top.lat < 49));
    return places.length && !places.some((r) => forecasts[r.id].top.hours.some((h) => h.models[m.id].temperature_2m !== null));
  }).map((m) => m.label);
}

const isRecent = (date, now) => now - date < MAX_AGE_DAYS * 864e5 && date - now < 864e5;

// rows: [{ code, date: 'gg/mm/aaaa ...', hs: '074' }] → ultimo rilievo valido per stazione
export function parseTrentino(rows, now) {
  const out = {};
  for (const { code, date, hs } of rows) {
    const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(date ?? '');
    if (!m || !/^\d+$/.test((hs ?? '').trim())) continue;
    const when = new Date(+m[3], m[2] - 1, +m[1]).getTime();
    if (isRecent(when, now) && !(out[code]?.when >= when)) out[code] = { cm: Number(hs), when, hasTime: false };
  }
  return out;
}

export function parseBolzano(rows, now) {
  const out = {};
  for (const r of rows) {
    if (r.TYPE !== 'HS' || !Number.isFinite(r.VALUE) || r.VALUE < 0) continue;
    const iso = (r.DATE ?? '').replace(/CEST$/, '+02:00').replace(/CET$/, '+01:00');
    const when = Date.parse(iso);
    if (isRecent(when, now)) out[r.SCODE] = { cm: Math.round(r.VALUE), when, hasTime: true };
  }
  return out;
}

// Neve misurata: se una fonte non risponde, le altre restano valide.
export async function loadSnowDepth(now = Date.now()) {
  const trentino = async () => {
    const xml = new DOMParser().parseFromString(await get(TRENTINO, 'text'), 'text/xml');
    const text = (n, tag) => n.getElementsByTagName(tag)[0]?.textContent;
    return parseTrentino([...xml.getElementsByTagName('rilievo_neve')].map((n) => ({ code: text(n, 'codStaz'), date: text(n, 'dataMis'), hs: text(n, 'hs') })), now);
  };
  const [t, b] = await Promise.allSettled([trentino(), get(BOLZANO).then((rows) => parseBolzano(rows, now))]);
  return { trentino: t.value ?? null, bolzano: b.value ?? null };
}

export async function searchPlaces(name) {
  const q = new URLSearchParams({ name, count: 8, language: 'it' });
  return (await get(`${SEARCH}?${q}`)).results ?? [];
}
