import { MODELS, atLeast, windowTotal, reliability, summarizeDay, scoreDay, bestDay, rankPlaces, verdict, today, windLevel } from './calc.js';
import { AVALANCHE_DEFAULT, CATALOG, PASSES, ZONES, accessOf, fromCatalog, passOf } from './resorts.js';
import { createStore } from './store.js';
import { createSync, parseCode, showCode } from './sync.js';
import { FRESH, JUST_LOADED, isRecentData, loadForecasts, loadSnowDepth, missingModels, searchPlaces } from './data.js';

const $ = (id) => document.getElementById(id);
const store = createStore(localStorage);
const sync = createSync(localStorage, store);
const CACHE = 'neve-dati';
const CACHE_KEY = new URL('dati-salvati.json', location.href).href;
const EXTRA_KEY = new URL('dati-extra/', location.href).href;
const ND = 'n.d.';
let state = { time: null, forecasts: {}, depth: {} };
let problem = '';
let syncProblem = '';
let loading = null;
let depthTime = null; // quando è stata scaricata la neve al suolo
let pressedEarly = false; // "Aggiorna" premuto con dati appena scaricati

// Crea elementi con testo sicuro (mai HTML da fonti esterne).
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  for (const [k, v] of Object.entries(props)) if (k.startsWith('aria-')) node.setAttribute(k, v);
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const nowSec = () => Math.floor(Date.now() / 1000);
const num = (x, unit = '', digits = 0) => (x === null || x === undefined ? ND : `${x.toFixed(digits).replace(/^-(0(\.0+)?)$/, '$1').replace('.', ',')}${unit}`);
const cm = (x) => (x === null ? ND : x > 0 && x < 0.5 ? '<1 cm' : `${Math.round(x)} cm`);
const WIND_TEXT = { ok: 'vento ok per gli impianti', warn: 'qualche impianto può chiudere', stop: 'impianti a rischio chiusura' };
const windMark = (level, text) => (level ? el('span', { className: `gust ${level}`, title: WIND_TEXT[level] }, text) : text);
// Raffiche colorate: verde, arancione o rosso secondo il rischio di chiusura degli impianti.
const gustMark = (gust, unit = ' km/h') => windMark(windLevel(gust), num(gust, unit));
const dayDate = (day) => new Date(day * 864e5);
const dayName = (day, style = 'short') => new Intl.DateTimeFormat('it', { weekday: style, timeZone: 'UTC' }).format(dayDate(day));
const fullDay = (day) => new Intl.DateTimeFormat('it', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dayDate(day));
const when = (day, ahead) => (ahead === 0 ? 'oggi' : ahead === 1 ? 'domani' : fullDay(day));
const clock = (t, offset) => (t ? new Date((t + offset) * 1000).toISOString().slice(11, 16) : ND);

function sky(code) {
  if (code === null || code === undefined) return ['–', 'cielo n.d.'];
  if (code === 0) return ['☀️', 'sereno'];
  if (code === 1) return ['🌤️', 'quasi sereno'];
  if (code === 2) return ['⛅', 'in parte nuvoloso'];
  if (code === 3) return ['☁️', 'coperto'];
  if (code <= 48) return ['🌫️', 'nebbia'];
  if (code >= 95) return ['⛈️', 'temporale'];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['🌨️', 'neve'];
  if ([56, 57, 66, 67].includes(code)) return ['🌧️', 'pioggia gelata'];
  return ['🌧️', 'pioggia'];
}
const skyIcon = (code) => el('span', { className: 'sky', role: 'img', 'aria-label': sky(code)[1], title: sky(code)[1] }, sky(code)[0]);

// Previsioni fuori dalle schede (altre zone, quota del paese), chieste solo quando servono.
// Ognuna è salvata a parte, così riaprendo la pagina non si riscarica.
const extra = {};
const isFresh = (time) => isRecentData(time, nowSec(), FRESH);
const extraId = (id, level) => `${id}/${level}`;
const extraUrl = (key) => EXTRA_KEY + key;
const extraOf = (key) => (isFresh(extra[key]?.time) ? extra[key].forecast : undefined);
const forecastOf = (id, level = 'top') => state.forecasts[id]?.[level] ?? extraOf(extraId(id, level));
async function readExtra(key) {
  try {
    const saved = await (await (await caches.open(CACHE)).match(extraUrl(key)))?.json();
    if (isFresh(saved?.time)) extra[key] = saved;
  } catch { /* si riscarica */ }
}
async function writeExtra(key) {
  try { await (await caches.open(CACHE)).put(extraUrl(key), new Response(JSON.stringify(extra[key]), { headers: { 'X-Time': String(extra[key].time) } })); } catch { /* senza salvataggio la pagina funziona comunque */ }
}
async function dropOldExtra() {
  try {
    const cache = await caches.open(CACHE);
    for (const req of await cache.keys()) {
      if (req.url.startsWith(EXTRA_KEY) && !isFresh(Number((await cache.match(req))?.headers.get('X-Time')))) await cache.delete(req);
    }
  } catch { /* pulizia rimandata alla prossima apertura */ }
}
async function loadExtra(resorts, level) {
  await Promise.all(resorts.map((r) => readExtra(extraId(r.id, level))));
  const needed = resorts.filter((r) => !forecastOf(r.id, level));
  if (!needed.length) return;
  const got = await loadForecasts(needed, [level]);
  const keys = Object.entries(got).map(([id, f]) => {
    const key = extraId(id, level);
    extra[key] = { time: nowSec(), forecast: f[level] };
    return key;
  });
  await Promise.all(keys.map(writeExtra));
}
const weatherError = (e) => (e.status === 429 ? 'Troppe richieste al servizio meteo: riprova più tardi.' : 'Non riesco a scaricare le previsioni: controlla la connessione.');

// Ora dei dati più vecchi tra le schede: l'archivio comune può averli scaricati prima di questo dispositivo.
const dataTime = () => Math.min(state.time, ...loaded().map((r) => state.forecasts[r.id].top?.time ?? state.time));
const loaded = () => store.list().filter((r) => state.forecasts[r.id]);
function daysOf(f) { const first = today(f.offset, nowSec()); return Array.from({ length: 7 }, (_, i) => first + i); }
const spot = (p) => `${p.name}, ${p.alt} m`;
const snowIn = (f, hours) => windowTotal(f.hours, nowSec(), nowSec() + hours * 3600, 'snowfall');
const snow72 = (f) => atLeast(snowIn(f, 72), snowIn(f, 48));
function weatherScore(f) {
  const s = daysOf(f).slice(0, 3).map((d) => scoreDay(f.hours, d, { withSnow: false })?.score).filter(Number.isFinite);
  return s.length ? s.reduce((a, b) => a + b) / s.length : -Infinity;
}

function snowText(total) {
  if (!total.count) return ND;
  const range = total.count > 1 && Math.round(total.min) !== Math.round(total.max) ? ` (da ${Math.round(total.min)} a ${Math.round(total.max)})` : '';
  return `${cm(total.median)}${range}`;
}

const depthOf = (r) => state.depth[r.station?.source]?.[r.station.code];
// Scarica la neve al suolo solo se manca o è vecchia. Non passa da Open-Meteo, quindi non pesa sul suo limite.
async function ensureDepth(resorts) {
  const sources = new Set(resorts.map((r) => r.station?.source).filter(Boolean));
  if (!sources.size || (isFresh(depthTime) && [...sources].every((s) => state.depth[s]))) return;
  const got = await loadSnowDepth();
  state.depth = Object.fromEntries(Object.entries(got).map(([s, v]) => [s, v ?? state.depth[s] ?? null]));
  if ([...sources].every((s) => got[s])) depthTime = nowSec();
}
function depthText(r) {
  if (!r.station) return null;
  const d = depthOf(r);
  const where = `${r.station.name}, ${r.station.alt} m${r.station.near ? ', stazione vicina' : ''}`;
  if (!d) return `Neve al suolo: n.d. (${where})`;
  const date = new Intl.DateTimeFormat('it', { day: 'numeric', month: 'short', ...(d.hasTime && { hour: '2-digit', minute: '2-digit' }), timeZone: d.hasTime ? 'Europe/Rome' : undefined }).format(d.when);
  return `Neve al suolo: ${d.cm} cm (${where}; ${date})`;
}

// Etichetta dello skipass: inclusi in Dolomiti Superski o convenzionati. Niente per gli altri.
function passMark(r) {
  const p = passOf(r.id);
  return p && el('span', { className: `pass ${p.id}`, title: p.about }, p.label);
}

const windLegend = () => el('p', { className: 'soft legend' }, 'Impianti e raffiche: ', windMark('ok', 'sotto 40 ok'), ' · ', windMark('warn', '40–59 qualche chiusura'), ' · ', windMark('stop', 'da 60 a rischio'));

function card(r) {
  const f = state.forecasts[r.id]?.top;
  if (!f) {
    return el('article', { className: 'card' }, el('h2', {}, r.name), el('p', { className: 'soft' }, loading ? 'Carico…' : 'Previsioni non disponibili.'),
      el('button', { type: 'button', onclick: () => removeResort(r) }, 'Togli'));
  }
  const days = daysOf(f);
  const t = summarizeDay(f.hours, days[0]);
  const best = bestDay(f.hours, days, nowSec());
  const s48 = snowIn(f, 48);
  return el('article', { className: 'card' },
    el('div', {}, el('h2', {}, r.name), el('p', { className: 'soft' }, `In quota: ${spot(r.top)}`), passMark(r)),
    t && el('div', { className: 'now' }, skyIcon(t.code), el('div', {},
      el('strong', {}, `${num(t.tmin)}° / ${num(t.tmax)}°`), ` oggi, ${sky(t.code)[1]}`,
      el('p', { className: 'soft' }, `Percepita fino a ${num(t.feels, '°')} · raffiche `, gustMark(t.gust), ' tra le 9 e le 16'),
      el('p', { className: 'soft' }, `Sole ${num(t.sun, ' h')} · pioggia ${num(t.rain.median, ' mm', 1)}`))),
    el('div', { className: 'snow' },
      el('p', {}, el('b', {}, cm(s48.median)), ' di neve in 48 ore', s48.count > 1 && Math.round(s48.min) !== Math.round(s48.max) ? ` (da ${Math.round(s48.min)} a ${Math.round(s48.max)})` : ''),
      el('p', { className: 'soft' }, `In 3 giorni: ${snowText(snow72(f))} · affidabilità neve: ${reliability(s48) ?? ND}`),
      depthText(r) && el('p', { className: 'soft' }, depthText(r))),
    el('div', { className: 'days' }, days.map((d) => {
      const s = summarizeDay(f.hours, d);
      return el('div', { className: d === best?.day ? 'best' : '' }, el('span', { title: fullDay(d) }, dayName(d), el('b', { className: 'date' }, dayDate(d).getUTCDate())), skyIcon(s?.code),
        el('span', {}, `${num(s?.tmax)}°`), el('span', { className: 'soft' }, `${num(s?.tmin)}°`),
        el('span', { className: 'cm' }, !s?.snow.count ? ND : s.snow.median < 0.5 ? '–' : cm(s.snow.median)),
        el('span', { title: 'pioggia' }, s?.rain.median >= 0.5 ? `${Math.round(s.rain.median)} mm` : '\u00a0'),
        el('span', { className: 'soft' }, gustMark(s?.gust, '')));
    })),
    el('p', { className: 'soft legend' }, 'Per giorno: massima, minima, neve, pioggia, raffiche in km/h tra le 9 e le 16'),
    windLegend(),
    best && el('p', {}, `${best.serious ? 'Nessun giorno adatto, il meno peggio è' : '★ Giorno migliore:'} ${when(best.day, best.day - days[0])}`, best.reasons.length ? ` (${best.reasons.join(', ')})` : ''),
    el('div', { className: 'actions' }, el('button', { type: 'button', onclick: () => openDetail(r) }, 'Ora per ora'), el('button', { type: 'button', onclick: () => openGuide(r) }, 'Guidami')));
}

function render() {
  const list = store.list();
  const value = {
    snow: (r) => -(state.forecasts[r.id] ? snow72(state.forecasts[r.id].top).median ?? -1 : -2),
    weather: (r) => -(state.forecasts[r.id] ? weatherScore(state.forecasts[r.id].top) : -Infinity),
  }[$('sort').value];
  list.sort((a, b) => (value ? (value(a) - value(b)) || 0 : 0) || a.name.localeCompare(b.name, 'it'));
  $('cards').replaceChildren(...(list.length ? list.map(card) : [el('article', { className: 'card' }, el('h2', {}, 'Scegli i tuoi comprensori'), el('p', {}, 'Qui vedrai meteo e neve dei tuoi preferiti.'), el('button', { type: 'button', className: 'primary', onclick: openCatalog }, 'Apri il catalogo'))]));
  $('refresh').disabled = Boolean(loading);
  $('updated').textContent = loading ? 'Carico le previsioni…' : state.time
    && loaded().length ? `Aggiornato ${new Intl.DateTimeFormat('it', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(dataTime() * 1000)}${pressedEarly && isRecentData(state.time, nowSec(), JUST_LOADED) ? ' · sono già i dati più recenti' : ''}` : list.length ? 'Nessun dato' : '';
  $('sync').textContent = sync.code() && !syncProblem ? 'Sincronizzato ✓' : 'Sincronizza';
  const notes = [problem, syncProblem];
  if (!loading && state.time) {
    const missing = missingModels(state.forecasts, loaded());
    if (loaded().length && missing.length) notes.push(`Modelli non disponibili ora: ${missing.join(', ')}.`);
    const names = { trentino: 'Trentino', bolzano: 'Alto Adige' };
    const silent = Object.keys(names).filter((k) => state.depth[k] === null);
    if (silent.length) notes.push(`Neve al suolo non disponibile ora per: ${silent.map((k) => names[k]).join(', ')}.`);
  }
  $('notice').textContent = notes.filter(Boolean).join(' ');
  $('notice').hidden = !$('notice').textContent;
}

async function readCache() {
  try { return await (await (await caches.open(CACHE)).match(CACHE_KEY))?.json(); } catch { return null; }
}
async function writeCache() {
  try { await (await caches.open(CACHE)).put(CACHE_KEY, new Response(JSON.stringify(state))); } catch { /* senza salvataggio la pagina funziona comunque */ }
}

// Scarica tutto oppure, se i dati sono recenti, solo i comprensori che mancano.
async function refresh({ onlyMissing = false } = {}) {
  if (loading) return loading;
  const partial = onlyMissing && isFresh(state.time);
  pressedEarly = false;
  const wanted = store.list().filter((r) => !partial || !state.forecasts[r.id]);
  if (!wanted.length) { problem = ''; render(); return null; }
  loading = (async () => {
    render();
    try {
      const [forecasts, depth] = await Promise.all([loadForecasts(wanted), partial ? state.depth : loadSnowDepth()]);
      state = partial ? { ...state, forecasts: { ...state.forecasts, ...forecasts } } : { time: nowSec(), forecasts, depth };
      if (!partial) depthTime = state.time;
      problem = '';
      await writeCache();
    } catch (error) {
      console.error(error);
      problem = weatherError(error) + (state.time ? ' Sotto vedi gli ultimi dati salvati.' : '');
    }
  })();
  await loading;
  loading = null;
  render();
}

// Tasto "Aggiorna": con dati appena scaricati prende solo ciò che manca e lo dice.
async function refreshByHand() {
  const early = isRecentData(state.time, nowSec(), JUST_LOADED);
  const complete = loaded().length === store.list().length;
  const before = dataTime();
  await refresh({ onlyMissing: early });
  if (!problem && complete && (early || dataTime() === before)) { pressedEarly = true; render(); }
}

// Scambia i preferiti con gli altri dispositivi; se arriva un comprensorio nuovo, ne scarica le previsioni.
async function syncNow() {
  if (!sync.code()) return;
  try {
    await sync.run();
    syncProblem = '';
  } catch (error) {
    console.error(error);
    syncProblem = error.status === 404 ? 'Il codice di sincronizzazione non è più valido: premi “Sincronizza”.' : 'Sincronizzazione non riuscita: riproverò alla prossima apertura.';
  }
  render();
  await loading;
  if (loaded().length < store.list().length) await refresh({ onlyMissing: true });
}

const closeButton = (d) => el('button', { type: 'button', onclick: () => d.close() }, 'Chiudi');
function open(dialog, title, ...content) {
  dialog.replaceChildren(el('div', { className: 'head' }, el('h2', {}, title), closeButton(dialog)), ...content.filter(Boolean));
  if (!dialog.open) dialog.showModal();
}

function segment(options, current, pick) {
  return el('div', { className: 'seg' }, options.map(([v, label]) => el('button', { type: 'button', 'aria-pressed': String(v === current), onclick: () => pick(v) }, label)));
}

let detailRun = 0; // cambia a ogni apertura o chiusura: una risposta lenta non deve sostituire un'altra scheda
function openDetail(r, level = 'top', day = null) {
  const mine = ++detailRun;
  const f = forecastOf(r.id, level);
  if (!f) {
    open($('detail'), r.name, el('p', { role: 'status' }, 'Carico le previsioni…'));
    loadExtra([r], level).then(() => { if (mine === detailRun) openDetail(r, level, day); }, (error) => {
      console.error(error);
      if (mine !== detailRun) return;
      open($('detail'), r.name, el('p', { role: 'alert' }, weatherError(error)),
        level === 'base' && forecastOf(r.id) && el('button', { type: 'button', style: 'margin-top:12px', onclick: () => openDetail(r, 'top', day) }, 'Torna ai dati in alto'));
    });
    return;
  }
  const days = daysOf(f);
  day ??= days[0];
  const index = f.sunrise.findIndex((t) => Math.floor((t + f.offset) / 86400) === day);
  const row = (h) => el('tr', {}, el('td', {}, `${String(h.hour).padStart(2, '0')}:00 `, skyIcon(h.v.weather_code)),
    ...[num(h.v.temperature_2m, '°'), num(h.v.apparent_temperature, '°'), num(h.v.snowfall, ' cm', 1), num(h.v.rain, ' mm', 1), num(h.v.wind_speed_10m), gustMark(h.v.wind_gusts_10m, ''),
      num(h.v.cloud_cover, '%'), num(h.v.relative_humidity_2m, '%'), h.v.visibility === null ? ND : num(h.v.visibility / 1000, ' km', h.v.visibility < 10000 ? 1 : 0),
      num(h.v.freezing_level_height, ' m'), num(h.v.uv_index)].map((x) => el('td', {}, x)));
  const heads = ['Ora', 'Temp.', 'Percepita', 'Neve', 'Pioggia', 'Vento km/h', 'Raffiche km/h', 'Nuvole', 'Umidità', 'Visibilità', 'Zero termico', 'UV'];
  const s48 = snowIn(f, 48);
  const d = summarizeDay(f.hours, day);
  open($('detail'), r.name,
    passOf(r.id) && el('p', { className: 'soft' }, passMark(r), ` ${passOf(r.id).about}`),
    segment([['base', `In basso: ${spot(r.base)}`], ['top', `In alto: ${spot(r.top)}`]], level, (v) => openDetail(r, v, day)),
    segment(days.map((d, i) => [d, `${i === 0 ? 'oggi' : dayName(d, 'long')} ${dayDate(d).getUTCDate()}`]), day, (v) => openDetail(r, level, v)),
    el('p', { className: 'soft' }, `${fullDay(day)} · alba ${clock(f.sunrise[index], f.offset)} · tramonto ${clock(f.sunset[index], f.offset)}`),
    d && el('div', { className: 'now summary' }, skyIcon(d.code), el('div', {},
      el('strong', {}, `${num(d.tmin)}° / ${num(d.tmax)}°`), ` ${sky(d.code)[1]}`,
      el('p', {}, `Neve: ${snowText(d.snow)} · affidabilità: ${reliability(d.snow) ?? ND} · pioggia ${num(d.rain.median, ' mm', 1)} · sole ${num(d.sun, ' h')}`),
      el('p', { className: 'soft' }, `Percepita fino a ${num(d.feels, '°')} · raffiche `, gustMark(d.gust), ' tra le 9 e le 16'))),
    windLegend(),
    el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, heads.map((h) => el('th', {}, h)))), el('tbody', {}, f.hours.filter((h) => h.day === day).map(row)))),
    el('h3', {}, 'Neve nelle prossime 48 ore, modello per modello'),
    el('div', { className: 'scroll' }, el('table', {}, el('tbody', {}, MODELS.map((m) => el('tr', {}, el('td', {}, m.label), el('td', {}, m.id in s48.perModel ? num(s48.perModel[m.id], ' cm', 1) : 'nessun dato per 48 ore')))))),
    depthText(r) && el('p', { style: 'margin-top:12px' }, depthText(r)),
    el('p', { className: 'links' },
      el('button', { type: 'button', className: 'primary', onclick: () => openGuide(r) }, 'Guidami'),
      r.site && el('a', { href: r.site, target: '_blank', rel: 'noopener' }, 'Piste aperte e sito ufficiale'),
      el('a', { href: r.avalanche ?? AVALANCHE_DEFAULT, target: '_blank', rel: 'noopener' }, 'Bollettino valanghe')),
    store.has(r.id) ? el('button', { type: 'button', onclick: () => removeResort(r) }, 'Togli dai preferiti')
      : el('button', { type: 'button', onclick: () => { store.add(r); render(); openDetail(r, level, day); favoritesChanged(); } }, '☆ Aggiungi ai preferiti'));
}

// Indicazioni stradali: km e tempo li calcola l'app di mappe, con il traffico e dalla posizione attuale.
function openGuide(r) {
  const { note, exact, parking } = accessOf(r);
  const go = (href, label, className) => el('a', { href, target: '_blank', rel: 'noopener', className }, label);
  open($('guide'), `Come arrivare: ${r.name}`,
    el('p', {}, exact ? (parking.length > 1 ? `Ci sono ${parking.length} parcheggi: sotto quello più comodo per te premi l’app con cui farti guidare.` : 'Il parcheggio è uno solo per tutti gli impianti qui sotto: premi l’app con cui farti guidare.') : 'Per questo comprensorio non conosco i parcheggi: ti porto alla partenza più bassa degli impianti.'),
    note && el('p', { className: 'note' }, note),
    el('ul', { className: 'list' }, parking.map((p, i) => {
      const to = `${p.lat},${p.lon}`;
      const facts = [p.size && `${p.size} posti`, p.fee === true ? 'a pagamento' : p.fee === false ? 'gratuito' : null].filter(Boolean).join(' · ');
      return el('li', {}, el('b', {}, exact ? `Parcheggio${parking.length > 1 ? ` ${i + 1}` : ''}${p.name ? `: ${p.name}` : ''}` : 'Partenza degli impianti'),
        facts && el('p', { className: 'soft' }, facts), exact && el('p', { className: 'soft' }, `Da qui partono: ${p.lifts.join(', ')}`),
        el('div', { className: 'seg' }, go(`https://www.google.com/maps/dir/?api=1&destination=${to}&travelmode=driving`, 'Google Maps', 'go primary'), go(`https://waze.com/ul?ll=${to}&navigate=yes`, 'Waze', 'go'), go(`https://maps.apple.com/?daddr=${to}&dirflg=d`, 'Mappe di Apple', 'go')));
    })),
    el('p', { className: 'soft', style: 'margin-top:12px' }, 'Nella mappa vedi chilometri, tempo e traffico da dove ti trovi. Parcheggi e tariffe vengono da OpenStreetMap: controlla sul posto, e verifica che l’impianto sia aperto.'));
}

function removeResort(r) {
  if (!confirm(`Togliere ${r.name} dai preferiti?`)) return;
  store.remove(r.id);
  syncNow();
  $('detail').close();
  $('adviser').close();
  render();
}

// Motivi del giudizio, con il vento colorato. Restituisce pezzi da passare a el().
const reasonsOf = (x) => [...(x.reasons.length ? x.reasons.flatMap((r, i) => [i ? ', ' : '', /^(raffiche|poco vento)/.test(r) ? windMark(windLevel(x.gust), r) : r]) : ['condizioni nella media']), x.ahead >= 3 ? ' (tendenza)' : ''];

// Nome cliccabile: apre la scheda sul giorno indicato, sopra i consigli. Chiudendola si torna lì.
function resortLink(x, prefix = '') {
  const r = fromCatalog(x.id) ?? store.list().find((y) => y.id === x.id);
  return el('button', { type: 'button', className: 'link', onclick: () => openDetail(r, 'top', x.day) }, `${prefix}${r.name}`);
}

const PRIORITY_TEXT = {
  balanced: ['Equilibrato', 'Sole e neve fresca contano quasi allo stesso modo.'],
  sun: ['Sole', 'Conta soprattutto il sole, la neve fresca quasi niente.'],
  snow: ['Neve fresca', 'Contano soprattutto i centimetri caduti nelle 24 ore prima delle 9, il sole poco.'],
  ground: ['Neve a terra', 'Conta soprattutto la neve misurata adesso al suolo, il sole poco. La misura c’è quasi solo in Trentino e Alto Adige.'],
};

function openAdviser() {
  let scope = loaded().length ? 'fav' : ZONES[0].id;
  let resorts = []; let boxes = []; let run = 0;
  let wanted = null; // null = qualsiasi giorno, altrimenti quanti giorni da oggi
  const all = el('input', { type: 'checkbox', onchange: () => { boxes.forEach((b) => { b.checked = all.checked; }); sync(); } });
  const ask = el('button', { type: 'button', className: 'primary', onclick: answer }, 'Dimmi dove e quando');
  const result = el('div', { 'aria-live': 'polite' });
  const checks = el('div', { className: 'checks' });
  const dateBox = el('div');
  let priority = 'balanced';
  const priorityBox = el('div');
  const where = el('select', { onchange: () => { scope = where.value; drawPlaces(); } },
    loaded().length > 0 && el('option', { value: 'fav' }, 'I miei preferiti'), PASSES.map((p) => el('option', { value: p.id }, p.name)), ZONES.map((z) => el('option', { value: z.id }, z.name)));

  function drawPlaces() {
    resorts = scope === 'fav' ? loaded() : CATALOG.filter((r) => r.zone === scope || passOf(r.id)?.id === scope);
    boxes = resorts.map((r) => el('input', { type: 'checkbox', value: r.id, checked: scope !== 'fav', onchange: sync }));
    checks.replaceChildren(el('label', {}, all, el('b', {}, 'Seleziona tutti')), ...resorts.map((r, i) => el('label', {}, boxes[i], el('span', {}, r.name, ' ', passMark(r)))));
    sync();
  }
  function drawDates() {
    const now = new Date();
    const first = today(-now.getTimezoneOffset() * 60, nowSec());
    // Oggi sparisce da metà mattina, come nei consigli.
    const days = Array.from({ length: 7 }, (_, i) => i).slice(now.getHours() < 11 ? 0 : 1);
    dateBox.replaceChildren(segment([[null, 'Qualsiasi giorno'], ...days.map((i) => [i, `${i === 0 ? 'oggi' : i === 1 ? 'domani' : dayName(first + i, 'long')} ${dayDate(first + i).getUTCDate()}`])], wanted, (v) => {
      wanted = v;
      drawDates();
      if (result.hasChildNodes()) answer();
    }));
  }
  function drawPriority() {
    priorityBox.replaceChildren(segment(Object.entries(PRIORITY_TEXT).map(([id, [label]]) => [id, label]), priority, (v) => {
      priority = v;
      drawPriority();
      if (result.hasChildNodes()) answer();
    }), el('p', { className: 'soft' }, `${PRIORITY_TEXT[priority][1]} Vento forte, pioggia, nebbia e gelo tolgono sempre punti.`));
  }
  function dayRanking(ranked, chosen, station) {
    const missing = chosen.filter((r) => !ranked.some((x) => x.id === r.id));
    return [
      el('h3', {}, `Classifica per ${when(ranked[0].day, ranked[0].ahead)}`),
      el('ol', { className: 'list' }, ranked.map((x, i) => {
        const d = summarizeDay(forecastOf(x.id).hours, x.day);
        return el('li', {}, resortLink(x, `${i + 1}. `), `: ${verdict(x)}`,
          el('p', { className: 'soft' }, reasonsOf(x)),
          el('p', { className: 'soft' }, `${num(d.tmin)}° / ${num(d.tmax)}° · sole ${num(d.sun, ' h')} · neve ${cm(d.snow.median)} · raffiche `, gustMark(x.gust), ' tra le 9 e le 16'), station(x.id));
      })),
      missing.length > 0 && el('p', { className: 'soft' }, `Senza dati per questo giorno: ${missing.map((r) => r.name).join(', ')}.`),
    ].filter(Boolean);
  }
  function sync() {
    const n = boxes.filter((b) => b.checked).length;
    all.checked = n > 0 && n === boxes.length;
    all.indeterminate = n > 0 && n < boxes.length;
    ask.disabled = !n;
    run += 1; // una risposta ancora in arrivo riguarderebbe la scelta precedente
    result.replaceChildren();
  }
  async function answer() {
    const mine = ++run;
    const chosen = resorts.filter((r, i) => boxes[i].checked);
    const ground = priority === 'ground';
    if (ground) {
      result.replaceChildren(el('p', {}, 'Leggo la neve al suolo…'));
      await ensureDepth(chosen);
      if (mine !== run) return;
    }
    // Con "Neve a terra" chi non ha una misura resta fuori: nessun dato non vuol dire zero neve.
    const usable = ground ? chosen.filter(depthOf) : chosen;
    const unmeasured = chosen.filter((r) => !usable.includes(r));
    const unmeasuredText = unmeasured.length > 0 && el('p', { className: 'soft', style: 'margin-top:12px' }, `Fuori classifica perché manca la neve misurata: ${unmeasured.map((r) => r.name).join(', ')}.`);
    if (!usable.length) { result.replaceChildren(el('p', {}, 'Per i comprensori scelti non ho la neve misurata al suolo. Scegli un altro tasto in “Cosa conta di più?”, oppure una zona in Trentino o Alto Adige.')); return; }
    const station = (id) => ground && el('p', { className: 'soft' }, depthText(usable.find((r) => r.id === id)));
    const needed = usable.filter((r) => !forecastOf(r.id));
    if (needed.length) {
      result.replaceChildren(el('p', {}, `Scarico le previsioni di ${needed.length} ${needed.length === 1 ? 'comprensorio' : 'comprensori'}…`));
      try { await loadExtra(needed, 'top'); } catch (error) {
        console.error(error);
        if (mine === run) result.replaceChildren(el('p', { role: 'alert' }, weatherError(error)));
        return;
      }
      if (mine !== run) return;
    }
    const ranked = rankPlaces(usable.map((r) => ({ id: r.id, depth: depthOf(r)?.cm, ...forecastOf(r.id) })), nowSec(), priority).filter((x) => wanted === null || x.ahead === wanted);
    if (!ranked.length) { result.replaceChildren(el('p', {}, 'Dati insufficienti: premi “Aggiorna” e riprova.')); return; }
    const top = ranked[0];
    const good = top.score >= 20;
    const places = [...new Set(ranked.map((x) => x.id))];
    const days = [...new Set(ranked.map((x) => x.day))].sort((a, b) => a - b);
    result.replaceChildren(
      el('div', { className: 'winner' }, good ? 'La scelta migliore' : wanted === null ? 'Nessun giorno davvero buono. Il meno peggio è' : 'Giornata poco adatta ovunque. Il meno peggio è',
        el('strong', {}, resortLink(top), `, ${when(top.day, top.ahead)}`), `Giudizio: ${verdict(top)}, `, reasonsOf(top), '.', station(top.id) || ''),
      ...(wanted !== null ? dayRanking(ranked, usable, station) : [el('h3', {}, 'I giorni consigliati per comprensorio'),
        el('ul', { className: 'list' }, places.map((id) => {
          const own = ranked.filter((x) => x.id === id);
          const fine = own.filter((x) => x.score >= 40).slice(0, 3);
          return el('li', {}, resortLink(own[0]), (fine.length ? fine : own.slice(0, 1)).map((x) => el('p', { className: 'soft' }, `${when(x.day, x.ahead)}: ${verdict(x)}, `, reasonsOf(x))), station(id));
        })),
        el('h3', {}, 'Il posto migliore giorno per giorno'),
        el('ul', { className: 'list' }, days.map((d) => {
          const x = ranked.find((y) => y.day === d);
          return el('li', {}, el('b', {}, when(d, x.ahead)), el('p', {}, resortLink(x)), el('p', { className: 'soft' }, `${verdict(x)}, `, reasonsOf(x)));
        }))]),
      unmeasuredText || '',
      el('p', { className: 'soft', style: 'margin-top:12px' }, (ground ? 'La neve a terra è quella misurata adesso, uguale per tutti i giorni: stazioni a quote diverse non sono del tutto confrontabili. Il meteo vale in quota, tra le 9 e le 16.' : 'Valuta meteo e neve fresca in quota, tra le 9 e le 16.') + ' Non tiene conto di piste e impianti aperti, affollamento o rischio valanghe.'));
    result.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  open($('adviser'), 'Dove e quando sciare?', el('h3', {}, 'Quando vuoi sciare?'), dateBox, el('h3', {}, 'Cosa conta di più?'), priorityBox,
    el('label', { className: 'field' }, el('b', {}, 'Dove?'), where), checks, ask, result);
  where.value = scope;
  drawDates();
  drawPriority();
  drawPlaces();
}

// Dopo una modifica ai preferiti: la manda agli altri dispositivi e scarica le previsioni che mancano.
async function favoritesChanged() {
  syncNow();
  await loading;
  await refresh({ onlyMissing: true });
}

const plain = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').toLowerCase();

let drawStars = () => {}; // ridisegna le stelle del catalogo dopo una modifica fatta dalla scheda
function openCatalog() {
  let touched = false;
  const body = el('div');
  const search = el('input', { type: 'search', placeholder: 'Es. Livigno', autocomplete: 'off', oninput: draw });
  const opened = new Set();
  let pass = null; // null = tutti, altrimenti lo skipass scelto
  const filter = el('div');
  const drawFilter = () => filter.replaceChildren(segment([[null, 'Tutti'], ...PASSES.map((p) => [p.id, p.name])], pass, (v) => { pass = v; drawFilter(); draw(); }));
  function row(r) {
    const star = el('button', { type: 'button', className: 'star', onclick: () => {
      if (store.has(r.id)) store.remove(r.id); else store.add(r);
      touched = true;
      paint();
      for (const u of updaters) u();
    } });
    const paint = () => { const on = store.has(r.id); star.textContent = on ? '★' : '☆'; star.setAttribute('aria-pressed', on); star.setAttribute('aria-label', `${r.name}: preferito`); };
    paint();
    stars.push(paint);
    return el('li', { className: 'pick' }, star, el('div', {}, resortLink({ id: r.id, day: null }), el('p', { className: 'soft' }, `${r.base.alt}–${r.top.alt} m${r.km ? ` · ${r.km} km di piste` : ''}`), passMark(r)));
  }
  let updaters = [];
  let stars = [];
  drawStars = () => { for (const f of [...stars, ...updaters]) f(); };
  function draw() {
    const q = plain(search.value.trim());
    updaters = [];
    stars = [];
    if (q || pass) {
      const found = CATALOG.filter((r) => (!pass || passOf(r.id)?.id === pass) && plain(`${r.name} ${r.base.name} ${r.top.name}`).includes(q));
      body.replaceChildren(...[pass && el('p', { className: 'soft' }, `${found.length} ${found.length === 1 ? 'comprensorio' : 'comprensori'}. ${PASSES.find((p) => p.id === pass).about}`),
        found.length ? el('ul', { className: 'list' }, found.map(row)) : el('p', {}, pass ? 'Nessun comprensorio con questo nome: prova con “Tutti”.' : 'Nessun comprensorio con questo nome.')].filter(Boolean));
      return;
    }
    body.replaceChildren(...ZONES.map((z) => {
      const list = CATALOG.filter((r) => r.zone === z.id);
      const count = el('span', { className: 'soft' });
      const update = () => { const n = list.filter((r) => store.has(r.id)).length; count.textContent = ` ${list.length}${n ? ` · ★ ${n}` : ''}`; };
      update();
      updaters.push(update);
      const box = el('details', { open: opened.has(z.id) }, el('summary', {}, el('b', {}, z.name), count));
      const fill = () => { if (box.open && box.children.length === 1) box.append(el('ul', { className: 'list' }, list.map(row))); opened[box.open ? 'add' : 'delete'](z.id); };
      box.addEventListener('toggle', fill);
      if (box.open) fill();
      return box;
    }));
  }
  const dialog = $('catalog');
  open(dialog, 'Catalogo dei comprensori', el('p', { className: 'soft' }, 'Tocca la stella per aggiungere o togliere un preferito, il nome per vedere le previsioni. Il catalogo non dice se gli impianti sono aperti.'),
    el('label', { className: 'field' }, 'Cerca', search), filter, body,
    el('p', { style: 'margin-top:16px' }, el('button', { type: 'button', onclick: openAdder }, 'Non lo trovi? Aggiungilo a mano')));
  dialog.onclose = () => { dialog.onclose = null; drawStars = () => {}; render(); if (touched) favoritesChanged(); };
  drawFilter();
  draw();
}

function openAdder() {
  const input = el('input', { type: 'search', placeholder: 'Es. Livigno', autocomplete: 'off' });
  const out = el('div', { className: 'results', 'aria-live': 'polite' });
  const go = async () => {
    const q = input.value.trim();
    if (q.length < 2) return;
    out.replaceChildren('Cerco…');
    try {
      const found = (await searchPlaces(q)).filter((p) => Number.isFinite(p.elevation));
      out.replaceChildren(...(found.length ? found.map((p) => el('button', { type: 'button', onclick: () => choose(p) }, [p.name, p.admin1, p.country].filter(Boolean).join(', '), ` · ${Math.round(p.elevation)} m`))
        : ['Nessun risultato. Prova con il nome del paese vicino alle piste.']));
    } catch { out.replaceChildren('Ricerca non riuscita. Controlla la connessione e riprova.'); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  function choose(p) {
    const base = Math.round(p.elevation);
    const alt = el('input', { type: 'number', min: base, max: 6000, step: 1, value: base + 1000, inputMode: 'numeric' });
    const error = el('p', { role: 'alert' });
    const save = async () => {
      const top = Number(alt.value);
      if (!Number.isInteger(top) || top < base || top > 6000) { error.textContent = `Scrivi una quota tra ${base} e 6000 metri.`; return; }
      const point = { lat: p.latitude, lon: p.longitude };
      store.add({ id: `geo-${p.id}`, name: p.name, base: { name: p.name, alt: base, ...point }, top: { name: 'cima', alt: top, ...point } });
      $('adder').close();
      $('catalog').close();
      render();
      await favoritesChanged();
    };
    open($('adder'), `Aggiungi ${p.name}`, el('p', {}, `Quota del paese: ${base} m`),
      el('label', { className: 'field' }, 'Quota della cima delle piste, in metri', alt), error,
      el('div', { className: 'seg' }, el('button', { type: 'button', className: 'primary', onclick: save }, 'Salva'), el('button', { type: 'button', onclick: openAdder }, 'Indietro')));
    alt.select();
  }
  open($('adder'), 'Aggiungi comprensorio', el('label', { className: 'field' }, 'Nome della località', input),
    el('button', { type: 'button', className: 'primary', onclick: go }, 'Cerca'), el('div', { style: 'height:12px' }), out);
  input.focus();
}

const syncError = (e) => (e.status === 404 ? 'Codice non riconosciuto. Controlla di averlo copiato tutto.' : e.status === 429 ? 'Troppi tentativi. Aspetta un minuto e riprova.' : 'Collegamento non riuscito. Controlla la connessione e riprova.');

function openSync(message = '') {
  const status = el('p', { role: 'status' }, message);
  const attempt = async (job) => {
    status.textContent = 'Un momento…';
    try { await job(); } catch (error) { console.error(error); status.textContent = syncError(error); return; }
    openSync('Dispositivo collegato.');
    syncNow();
  };
  const code = sync.code();
  if (code) {
    const link = `${location.origin}${location.pathname}#codice=${showCode(code)}`;
    const copy = async (value, done) => { try { await navigator.clipboard.writeText(value); status.textContent = done; } catch { status.textContent = 'Copia non riuscita: seleziona il codice e copialo a mano.'; } };
    open($('syncer'), 'Sincronizzazione attiva', el('p', {}, 'Quello che aggiungi o togli qui compare anche sugli altri dispositivi collegati.'),
      el('p', { className: 'code' }, showCode(code)),
      el('p', { className: 'soft' }, 'Sull’altro dispositivo apri il link, oppure premi “Sincronizza” e incolla il codice. Chi ha il codice può vedere e cambiare la tua lista.'),
      el('div', { className: 'seg' }, el('button', { type: 'button', className: 'primary', onclick: () => copy(link, 'Link copiato.') }, 'Copia il link'),
        el('button', { type: 'button', onclick: () => copy(showCode(code), 'Codice copiato.') }, 'Copia il codice'),
        el('button', { type: 'button', onclick: () => { if (confirm('Scollegare questo dispositivo? La lista resta, ma non si aggiornerà più.')) { sync.leave(); syncProblem = ''; render(); openSync('Dispositivo scollegato.'); } } }, 'Scollega')), status);
    return;
  }
  const input = el('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'XXXX-XXXX-XXXX-XXXX' });
  const join = () => { const c = parseCode(input.value); if (c) attempt(() => sync.join(c)); else status.textContent = 'Il codice ha 16 caratteri. Controlla di averlo copiato tutto.'; };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
  open($('syncer'), 'Sincronizza i dispositivi', el('p', {}, 'Con un codice personale ritrovi gli stessi comprensori su telefono e Mac.'),
    el('label', { className: 'field' }, 'Hai già un codice o un link? Incollalo qui', input), el('button', { type: 'button', className: 'primary', onclick: join }, 'Collega'),
    el('h3', {}, 'È il primo dispositivo?'), el('button', { type: 'button', onclick: () => attempt(() => sync.create()) }, 'Crea un codice nuovo'), el('div', { style: 'height:12px' }), status);
}

// Link con il codice: lo toglie subito dalla barra dell'indirizzo e chiede conferma.
async function joinFromLink() {
  if (!/codice=/i.test(location.hash)) return;
  const code = parseCode(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  if (code && code === sync.code()) return;
  if (!code) { openSync('Il link non è completo: incolla il codice qui sopra.'); return; }
  if (!confirm('Collegare questo dispositivo alla lista sincronizzata? I comprensori di questo dispositivo si uniranno a quelli della lista.')) return;
  try { await sync.join(code); openSync('Dispositivo collegato.'); } catch (error) { console.error(error); openSync(syncError(error)); }
}

$('sync').onclick = () => openSync();
$('refresh').onclick = async () => { await Promise.all([refreshByHand(), syncNow()]); };
$('advise').onclick = openAdviser;
$('add').onclick = openCatalog;
$('sort').value = localStorage.getItem('neve.ordine') ?? 'snow';
if (!$('sort').value) $('sort').value = 'snow';
$('sort').onchange = () => { localStorage.setItem('neve.ordine', $('sort').value); render(); };
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { 
  if (e.target !== d) return;
  const box = d.getBoundingClientRect(); // il bordo interno fa parte della finestra: si chiude solo toccando fuori
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) d.close();
});
$('detail').addEventListener('close', () => { detailRun += 1; drawStars(); });

const isStale = () => Boolean(problem) || !isFresh(state.time) || loaded().length < store.list().length;
document.addEventListener('visibilitychange', () => { if (document.hidden) return; syncNow(); if (isStale()) refresh({ onlyMissing: true }); });
window.addEventListener('hashchange', async () => { await joinFromLink(); syncNow(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);

const saved = await readCache();
if (saved?.forecasts) { state = saved; depthTime = saved.time; }
store.migrate(Boolean(saved || sync.code() || ['neve.preferiti', 'neve.ordine'].some((k) => localStorage.getItem(k) !== null)));
render();
dropOldExtra();
await joinFromLink();
await Promise.all([syncNow(), isStale() ? refresh({ onlyMissing: true }) : null]);
