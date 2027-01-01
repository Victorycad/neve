// Calcoli puri: nessun accesso a rete o pagina, così si possono provare con i test.

export const MODELS = [
  { id: 'swiss', label: 'MeteoSvizzera ICON-CH', keys: ['meteoswiss_icon_ch1', 'meteoswiss_icon_ch2'], minLat: 44.5 },
  { id: 'italy', label: 'ItaliaMeteo ICON-2I', keys: ['italia_meteo_arpae_icon_2i'] },
  { id: 'germany', label: 'DWD ICON-D2', keys: ['icon_d2'], minLat: 44.5 },
  { id: 'europe', label: 'ECMWF IFS', keys: ['ecmwf_ifs'] },
];
export const FALLBACK = 'best_match';
export const VARIABLES = [
  'temperature_2m', 'apparent_temperature', 'rain', 'snowfall', 'weather_code', 'cloud_cover', 'sunshine_duration',
  'wind_speed_10m', 'wind_gusts_10m', 'relative_humidity_2m', 'visibility', 'freezing_level_height', 'uv_index',
];

// Oltre quest'ora la giornata di oggi non si consiglia più: sarebbe già a metà.
const LAST_START = 11;

const known = (x) => x !== null && x !== undefined;
const values = (list) => list.filter(known);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const maxOf = (list) => (values(list).length ? Math.max(...values(list)) : null);
const minOf = (list) => (values(list).length ? Math.min(...values(list)) : null);
const mean = (list) => (values(list).length ? sum(values(list)) / values(list).length : null);

export function median(list) {
  const s = values(list).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Unisce i modelli ora per ora. Ogni ora ha v (valore scelto) e models (valore di ogni modello).
export function mergeHours(raw) {
  const offset = raw.utc_offset_seconds;
  const at = (name, key, i) => raw.hourly[`${name}_${key}`]?.[i] ?? null;
  const hours = raw.hourly.time.map((t, i) => {
    const local = t + offset;
    const hour = { t, day: Math.floor(local / 86400), hour: Math.floor((local % 86400) / 3600), v: {}, models: {} };
    for (const name of VARIABLES) {
      const perModel = MODELS.map((m) => m.keys.map((k) => at(name, k, i)).find(known) ?? null);
      MODELS.forEach((m, j) => { (hour.models[m.id] ??= {})[name] = perModel[j]; });
      // Il simbolo del cielo è un codice: la mediana non avrebbe senso.
      const chosen = name === 'weather_code' ? perModel.find(known) ?? null : median(perModel);
      hour.v[name] = chosen ?? at(name, FALLBACK, i);
    }
    return hour;
  });
  return { offset, hours };
}

function totalOf(slice, expected, name) {
  const none = { median: null, min: null, max: null, count: 0, perModel: {} };
  if (!slice.length || slice.length < expected) return none;
  const perModel = {};
  for (const m of MODELS) {
    const list = slice.map((h) => h.models[m.id][name]);
    if (list.every(known)) perModel[m.id] = sum(list);
  }
  const totals = Object.values(perModel);
  if (totals.length) return { median: median(totals), min: Math.min(...totals), max: Math.max(...totals), count: totals.length, perModel };
  const list = slice.map((h) => h.v[name]);
  if (!list.every(known)) return none;
  return { median: sum(list), min: sum(list), max: sum(list), count: 1, perModel };
}

// Totale tra due istanti. Ogni valore orario riguarda l'ora precedente, quindi "from" è escluso.
export function windowTotal(hours, from, to, name) {
  const slice = hours.filter((h) => h.t > from && h.t <= to);
  return totalOf(slice, Math.floor((to - from) / 3600), name);
}

// I modelli a corto raggio non arrivano a 72 ore: il totale più lungo non può risultare minore di quello più breve.
export function atLeast(longer, shorter) {
  if (!longer.count || !shorter.count || longer.median >= shorter.median) return longer;
  return { ...longer, median: shorter.median, max: Math.max(longer.max, shorter.median) };
}

export function reliability({ median: mid, min, max, count }) {
  if (!count) return null;
  if (count === 1) return 'tendenza';
  const spread = max - min;
  if (spread <= Math.max(3, 0.3 * mid)) return 'alta';
  if (spread <= Math.max(10, 0.7 * mid)) return 'media';
  return 'bassa';
}

// Ore di sole tra le 9 e le 16. Il modello conta anche quello che filtra dalle nuvole: con cielo coperto vale metà.
const clearSunOf = (list) => sum(list.filter(isSkiHour).map((h) => (h.v.sunshine_duration ?? 0) * (h.v.cloud_cover >= 80 ? 0.5 : 1))) / 3600;
const SUNNY = 5; // da qui si dice "tanto sole"

// Simbolo della giornata: precipitazioni se durano almeno 3 ore, altrimenti nebbia o nuvolosità.
// A lungo termine il modello spalma poche gocce su molte ore: in una giornata di sole non contano.
function dayCode(list) {
  const codes = values(list.map((h) => h.v.weather_code));
  if (!codes.length) return null;
  const wet = codes.filter((c) => c >= 51);
  const amount = (name) => sum(values(list.map((h) => h.v[name])));
  const traces = clearSunOf(list) >= SUNNY && amount('snowfall') < 3 && amount('rain') < 3;
  if (wet.length >= 3 && !traces) {
    const count = (c) => wet.filter((x) => x === c).length;
    return wet.reduce((a, b) => (count(b) > count(a) || (count(b) === count(a) && b > a) ? b : a));
  }
  if (codes.filter((c) => c === 45 || c === 48).length >= 3) return 45;
  const cloud = mean(list.map((h) => h.v.cloud_cover));
  if (cloud === null) return codes[codes.length >> 1];
  return cloud < 20 ? 0 : cloud < 45 ? 1 : cloud < 75 ? 2 : 3;
}

export function summarizeDay(hours, day) {
  const list = hours.filter((h) => h.day === day);
  if (!list.length) return null;
  const col = (name) => list.map((h) => h.v[name]);
  const sun = values(col('sunshine_duration'));
  return {
    day,
    code: dayCode(list.filter((h) => h.hour >= 8 && h.hour <= 17)),
    tmin: minOf(col('temperature_2m')),
    tmax: maxOf(col('temperature_2m')),
    feels: minOf(col('apparent_temperature')),
    wind: maxOf(col('wind_speed_10m')),
    gust: maxOf(list.filter(isSkiHour).map((h) => h.v.wind_gusts_10m)), // solo ore di sci: di notte non conta
    sun: sun.length ? sum(sun) / 3600 : null,
    rain: totalOf(list, 24, 'rain'),
    snow: totalOf(list, 24, 'snowfall'),
  };
}

const isSkiHour = (h) => h.hour >= 9 && h.hour <= 16;

// Raffiche in km/h. Da circa 40 scatta di solito il preavviso vento sugli impianti, a 60 l'allarme (fonti in docs/superpowers/specs).
// Si giudica il numero arrotondato, lo stesso che si legge nella pagina.
const GUST_WARN = 40;
const GUST_STOP = 60;
export function windLevel(gust) {
  if (!known(gust)) return null;
  const g = Math.round(gust);
  return g >= GUST_STOP ? 'stop' : g >= GUST_WARN ? 'warn' : 'ok';
}
// Il rosso toglie 75 punti su 90: un giorno con gli impianti a rischio non può risultare consigliato.
function windPenalty(gust) {
  const level = windLevel(gust);
  return level === 'stop' ? 75 + Math.min(gust - GUST_STOP, 40) / 4 : level === 'warn' ? Math.max(gust - GUST_WARN, 0) : 0;
}

// Punti massimi per sole e neve fresca, secondo cosa conta di più per chi chiede. La somma resta 90:
// così con il vento rosso (almeno 75 punti in meno) il giudizio non supera mai "sconsigliato".
export const PRIORITIES = {
  balanced: { sun: 50, snow: 40 },
  sun: { sun: 80, snow: 10 },
  snow: { sun: 10, snow: 80 },
  ground: { sun: 10, snow: 0, ground: 80 }, // neve misurata al suolo, in cm: vedi depth
};
const DEEP = 150; // cm al suolo che valgono il massimo

// Punteggio delle ore 9-16: sole e neve fresca alzano, vento, pioggia, nebbia e gelo abbassano.
export function scoreDay(hours, day, { withSnow = true, priority = 'balanced', depth = 0 } = {}) {
  const list = hours.filter((h) => h.day === day && isSkiHour(h));
  if (list.length < 8) return null;
  const col = (name) => list.map((h) => h.v[name]);
  if (!values(col('temperature_2m')).length) return null;
  const sunHours = sum(values(col('sunshine_duration'))) / 3600;
  const clearSun = clearSunOf(list);
  const start = list[0].t;
  const snow = withSnow ? windowTotal(hours, start - 86400, start, 'snowfall').median : null;
  const fresh = snow ?? 0;
  const gust = maxOf(col('wind_gusts_10m'));
  const level = windLevel(gust);
  const rain = sum(values(col('rain')));
  const visibility = mean(col('visibility'));
  const feels = minOf(col('apparent_temperature')) ?? 0;

  const weight = PRIORITIES[priority];
  let score = Math.min(clearSun / 7, 1) * weight.sun + (Math.min(fresh, 30) / 30) * weight.snow
    + (Math.min(depth, DEEP) / DEEP) * (weight.ground ?? 0);
  score -= windPenalty(gust);
  score -= Math.min(rain * 5, 30);
  if (visibility !== null && visibility < 2000) score -= 20 * (1 - visibility / 2000);
  score -= Math.min(Math.max(-20 - feels, 0) * 2, 20);

  const reasons = weight.ground ? [`${depth} cm a terra`] : [];
  if (clearSun >= SUNNY) reasons.push('tanto sole');
  else if (sunHours >= 3 && clearSun < sunHours * 0.75) reasons.push('sole velato');
  else if (sunHours >= 3) reasons.push('un po’ di sole');
  else if (values(col('sunshine_duration')).length) reasons.push('poco sole');
  if (fresh >= 5) reasons.push(`${Math.round(fresh)} cm freschi`);
  else if (weight.snow && snow !== null && snow < 1 && score < 40) reasons.push('niente neve fresca');
  if (level) {
    const risk = { ok: '', warn: ' (qualche impianto può chiudere)', stop: ' (impianti a rischio chiusura)' }[level];
    reasons.push(gust <= 30 ? 'poco vento' : `raffiche a ${Math.round(gust)} km/h${risk}`);
  }
  if (rain >= 1) reasons.push('pioggia');
  if (visibility !== null && visibility < 2000) reasons.push('visibilità scarsa');
  if (feels < -20) reasons.push(`percepiti ${Math.round(feels)}°`);
  // "Sconsigliato" si dice solo per un ostacolo vero, che compare sempre tra i motivi.
  const serious = level === 'stop' || rain >= 5 || (visibility !== null && visibility < 1000) || feels < -25;
  return { day, score, reasons, gust, serious };
}

export function bestDay(hours, days, now) {
  const scored = days
    .filter((day) => hours.some((h) => h.day === day && h.hour === LAST_START && h.t > now))
    .map((day) => scoreDay(hours, day))
    .filter(Boolean);
  return scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null;
}

export const today = (offset, now) => Math.floor((now + offset) / 86400);

// Confronta ogni comprensorio in ogni giorno. places: [{ id, offset, hours, depth }] con le ore della cima.
// depth (cm al suolo) serve solo con la priorità 'ground'.
export function rankPlaces(places, now, priority = 'balanced') {
  const all = places.flatMap(({ id, offset, hours, depth }) => {
    const first = today(offset, now);
    return Array.from({ length: 7 }, (_, i) => first + i)
      .filter((day) => hours.some((h) => h.day === day && h.hour === LAST_START && h.t > now))
      .map((day) => scoreDay(hours, day, { priority, depth }))
      .filter(Boolean)
      .map((s) => ({ id, ahead: s.day - first, ...s }));
  });
  return all.sort((a, b) => b.score - a.score || a.ahead - b.ahead);
}

export function verdict({ score, serious }) {
  return score >= 60 ? 'ottimo' : score >= 40 ? 'buono' : score >= 20 ? 'discreto' : serious ? 'sconsigliato' : 'così così';
}
