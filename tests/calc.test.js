import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, mergeHours, windowTotal, reliability, summarizeDay, scoreDay, bestDay, windLevel, verdict } from '../js/calc.js';
import * as calc from '../js/calc.js';

const MODEL_LIST = calc.MODELS;

const H = 3600;
// Crea una risposta finta di Open-Meteo: series = { variabile_modello: valori }
const raw = (n, series) => ({ utc_offset_seconds: 0, hourly: { time: Array.from({ length: n }, (_, i) => i * H), ...series } });
const fill = (n, v) => Array(n).fill(v);

test('mediana: ignora i mancanti e non inventa zeri', () => {
  assert.equal(median([3, null, 1, 2]), 2);
  assert.equal(median([1, 3]), 2);
  assert.equal(median([null, undefined]), null);
});

test('CH1 e CH2 contano come un solo modello, CH1 ha la precedenza', () => {
  const { hours } = mergeHours(raw(2, {
    temperature_2m_meteoswiss_icon_ch1: [10, null],
    temperature_2m_meteoswiss_icon_ch2: [0, 4],
    temperature_2m_ecmwf_ifs: [20, 6],
  }));
  assert.equal(hours[0].v.temperature_2m, 15);
  assert.equal(hours[1].v.temperature_2m, 5);
});

test('best_match si usa solo se mancano tutti gli altri', () => {
  const { hours } = mergeHours(raw(2, { uv_index_best_match: [3, null], rain_ecmwf_ifs: [1, 1], rain_best_match: [9, 9] }));
  assert.equal(hours[0].v.uv_index, 3);
  assert.equal(hours[1].v.uv_index, null);
  assert.equal(hours[0].v.rain, 1);
});

test('totale: un modello che finisce prima è escluso, non vale zero', () => {
  const { hours } = mergeHours(raw(5, {
    snowfall_icon_d2: [0, 5, 5, null, null],
    snowfall_ecmwf_ifs: fill(5, 1),
    snowfall_italia_meteo_arpae_icon_2i: fill(5, 2),
  }));
  const t = windowTotal(hours, 0, 4 * H, 'snowfall');
  assert.deepEqual([t.median, t.min, t.max, t.count], [6, 4, 8, 2]);
});

test('totale: senza dati completi è null', () => {
  const { hours } = mergeHours(raw(3, { snowfall_ecmwf_ifs: [1, null, 1] }));
  assert.equal(windowTotal(hours, 0, 2 * H, 'snowfall').median, null);
  assert.equal(windowTotal(hours, 0, 9 * H, 'snowfall').median, null);
});

test('affidabilità: soglie del progetto', () => {
  const r = (median, min, max, count = 4) => reliability({ median, min, max, count });
  assert.equal(r(2, 0, 3), 'alta');
  assert.equal(r(20, 17, 23), 'alta');
  assert.equal(r(15, 11, 21), 'media');
  assert.equal(r(20, 10, 40), 'bassa');
  assert.equal(r(5, 5, 5, 1), 'tendenza');
  assert.equal(r(null, null, null, 0), null);
});

const weather = (n, over = {}) => Object.fromEntries(Object.entries({
  temperature_2m: -5, apparent_temperature: -8, rain: 0, snowfall: 0, weather_code: 0, cloud_cover: 0,
  sunshine_duration: 3600, wind_gusts_10m: 10, wind_speed_10m: 5, visibility: 20000, ...over,
}).map(([k, v]) => [k + '_ecmwf_ifs', Array.isArray(v) ? v : fill(n, v)]));

test('riassunto del giorno', () => {
  const temps = Array.from({ length: 24 }, (_, i) => i - 20);
  const { hours } = mergeHours(raw(24, weather(24, { temperature_2m: temps, snowfall: 0.5, weather_code: 73 })));
  const d = summarizeDay(hours, 0);
  assert.deepEqual([d.tmin, d.tmax, d.snow.median, d.code], [-20, 3, 12, 73]);
  assert.equal(summarizeDay(hours, 5), null);
});

test('punteggio: raffiche, freddo e pioggia abbassano, neve fresca alza', () => {
  const s = (over) => scoreDay(mergeHours(raw(48, weather(48, over))).hours, 1).score;
  const base = s({});
  assert.ok(s({ wind_gusts_10m: 90 }) < base);
  assert.ok(s({ apparent_temperature: -30 }) < base);
  assert.ok(s({ rain: 2 }) < base);
  assert.ok(s({ visibility: 300 }) < base);
  assert.ok(s({ snowfall: 1 }) > base);
  assert.equal(s({ wind_gusts_10m: 39, apparent_temperature: -20 }), base);
});

test('sole con cielo coperto: vale meno e si chiama velato', () => {
  const s = (cloud) => scoreDay(mergeHours(raw(24, weather(24, { cloud_cover: cloud }))).hours, 0);
  assert.ok(s(100).score < s(10).score);
  assert.ok(s(100).reasons.includes('sole velato') && !s(100).reasons.includes('tanto sole'));
  assert.ok(s(10).reasons.includes('tanto sole'));
});

test('le raffiche del consiglio riguardano solo le ore di sci', () => {
  const gusts = Array.from({ length: 24 }, (_, i) => (i < 9 ? 90 : 20));
  const s = scoreDay(mergeHours(raw(24, weather(24, { wind_gusts_10m: gusts }))).hours, 0);
  assert.equal(s.gust, 20);
  assert.ok(s.reasons.includes('poco vento'));
});

test('giorno migliore: esclude oggi da metà mattina in poi', () => {
  const sun = [...fill(24, 3600), ...fill(24, 600)];
  const { hours } = mergeHours(raw(48, weather(48, { sunshine_duration: sun })));
  assert.equal(bestDay(hours, [0, 1], 8 * H).day, 0);
  assert.equal(bestDay(hours, [0, 1], 13 * H).day, 1);
});

test('dove e quando: ordina località e giorni insieme, a parità vince il più vicino', async () => {
  const { rankPlaces } = await import('../js/calc.js');
  const place = (id, over) => ({ id, offset: 0, hours: mergeHours(raw(48, weather(48, over))).hours });
  const ranked = rankPlaces([
    place('vento', { wind_gusts_10m: 95 }),
    place('sole', {}),
    place('nuvolo', { sunshine_duration: [...fill(24, 0), ...fill(24, 1800)] }),
  ], 8 * H);
  assert.deepEqual([ranked[0].id, ranked[0].ahead], ['sole', 0]);
  assert.equal(ranked.length, 6);
  assert.equal(ranked.at(-1).id, 'vento');
  assert.equal(verdict(ranked[0]), 'buono');
  assert.deepEqual(rankPlaces([], 0), []);
});

test('cosa conta di più: sole e neve cambiano la classifica, il vento rosso resta sconsigliato', async () => {
  const { rankPlaces, PRIORITIES } = await import('../js/calc.js');
  const place = (id, over) => ({ id, offset: 0, hours: mergeHours(raw(48, weather(48, over))).hours });
  const places = [place('sole', { sunshine_duration: 3600, snowfall: 0 }), place('neve', { sunshine_duration: 0, snowfall: 1 })];
  const first = (p) => rankPlaces(places, 12 * H, p)[0].id;
  assert.equal(first('sun'), 'sole');
  assert.equal(first('snow'), 'neve');
  assert.deepEqual(rankPlaces(places, 12 * H), rankPlaces(places, 12 * H, 'balanced'));
  for (const p of Object.keys(PRIORITIES)) {
    const storm = rankPlaces([place('vento', { sunshine_duration: 3600, snowfall: 2, wind_gusts_10m: 60 })], 12 * H, p)[0];
    assert.equal(verdict(storm), 'sconsigliato', p);
  }
});

test('neve a terra: vince chi ne ha di più, e il vento rosso resta sconsigliato', async () => {
  const { rankPlaces } = await import('../js/calc.js');
  const place = (id, depth, over) => ({ id, depth, offset: 0, hours: mergeHours(raw(48, weather(48, over))).hours });
  const ranked = rankPlaces([place('poca', 20, { sunshine_duration: 3600 }), place('tanta', 110, { sunshine_duration: 0 })], 12 * H, 'ground');
  assert.deepEqual(ranked.map((x) => x.id), ['tanta', 'poca']);
  assert.ok(ranked[0].reasons.includes('110 cm a terra'));
  assert.ok(!rankPlaces([place('a', 110, {})], 12 * H)[0].reasons.some((r) => r.includes('a terra')));
  assert.equal(verdict(rankPlaces([place('vento', 300, { sunshine_duration: 3600, wind_gusts_10m: 60 })], 12 * H, 'ground')[0]), 'sconsigliato');
});

const dayOf = (over) => scoreDay(mergeHours(raw(48, weather(48, over))).hours, 1);

test('vento: verde sotto 40, arancione da 40, rosso da 60, sul numero che si legge', () => {
  assert.deepEqual([0, 39.4, 39.5, 59.4, 59.5, 110].map(windLevel), ['ok', 'ok', 'warn', 'warn', 'stop', 'stop']);
  assert.equal(windLevel(null), null);
});

test('vento rosso: sempre sconsigliato, anche con sole e tanta neve fresca', () => {
  const s = dayOf({ wind_gusts_10m: 60, snowfall: 2 });
  assert.equal(verdict(s), 'sconsigliato');
  assert.ok(s.reasons.some((r) => r.includes('60 km/h')));
});

test('giornata grigia ma sciabile: non è sconsigliata e dice perché', () => {
  const s = dayOf({ cloud_cover: 100, sunshine_duration: 2000, wind_gusts_10m: 47 });
  assert.ok(s.score < 20);
  assert.equal(verdict(s), 'così così');
  assert.ok(s.reasons.includes('niente neve fresca'));
  assert.ok(s.reasons.some((r) => r.includes('47 km/h')));
  assert.ok(dayOf({ sunshine_duration: 0 }).reasons.includes('poco sole'));
});

test('sconsigliato ha sempre un motivo serio scritto accanto', () => {
  for (const [over, why] of [[{ rain: 1 }, 'pioggia'], [{ visibility: 300 }, 'visibilità scarsa'], [{ apparent_temperature: -30 }, 'percepiti -30°']]) {
    const s = dayOf({ sunshine_duration: 0, ...over });
    assert.equal(verdict(s), 'sconsigliato');
    assert.ok(s.reasons.includes(why));
  }
});

test('raffiche mancanti: nessun colore e nessun "poco vento"', () => {
  const s = dayOf({ wind_gusts_10m: null });
  assert.equal(s.gust, null);
  assert.ok(!s.reasons.includes('poco vento'));
});

test('le raffiche del giorno riguardano le ore di sci', () => {
  const gusts = Array.from({ length: 24 }, (_, i) => (i < 9 ? 90 : 20));
  assert.equal(summarizeDay(mergeHours(raw(24, weather(24, { wind_gusts_10m: gusts }))).hours, 0).gust, 20);
});

const flakes = (v) => Array.from({ length: 24 }, (_, hour) => ({ t: hour * 3600, day: 0, hour, v: { weather_code: 71, sunshine_duration: 0, cloud_cover: 40, snowfall: 0.07, rain: 0, ...v(hour) }, models: Object.fromEntries(MODEL_LIST.map((m) => [m.id, { snowfall: v(hour).snowfall ?? 0.07, rain: 0 }])) }));
const sunny = (hour) => ({ sunshine_duration: hour >= 9 && hour <= 16 ? 3600 : 0 });

test('simbolo: due fiocchi in una giornata di sole non fanno una giornata di neve', () => {
  assert.ok(calc.summarizeDay(flakes(sunny), 0).code <= 2);
  assert.equal(calc.summarizeDay(flakes(() => ({})), 0).code, 71); // senza sole resta neve
  assert.equal(calc.summarizeDay(flakes((h) => ({ ...sunny(h), snowfall: 0.5 })), 0).code, 71); // neve vera
});

test('la neve in 3 giorni non è mai meno di quella in 48 ore', () => {
  const short = { median: 2, min: 1, max: 2.1, count: 3, perModel: {} };
  const long = { median: 1.5, min: 1, max: 1.9, count: 2, perModel: {} };
  assert.deepEqual(calc.atLeast(long, short), { ...long, median: 2, max: 2 });
  assert.equal(calc.atLeast({ ...long, median: 5, max: 6 }, short).median, 5);
  assert.equal(calc.atLeast({ median: null, min: null, max: null, count: 0, perModel: {} }, short).median, null);
});
