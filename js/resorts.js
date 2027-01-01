import { CATALOG_DATA } from './catalog.js';
import { PARKING } from './parking.js';

// I comprensori di partenza, curati a mano. Gli altri sono in catalog.js, generato da tools/catalogo.py.
// station: stazione ufficiale della neve al suolo. near = true se è vicina ma non dentro il comprensorio.
const AVALANCHE = { italy: 'https://aineva.it/bollettini/', apennines: 'https://meteomont.carabinieri.it', east: 'https://avalanche.report', aosta: 'https://bollettinovalanghe.regione.vda.it', swiss: 'https://www.slf.ch' };
export const AVALANCHE_DEFAULT = 'https://www.avalanches.org';

export const BASE_RESORTS = [
  { id: 'lusia', zone: 'dolomiti', name: 'Bellamonte – Moena (Alpe Lusia)',
    base: { name: 'Bellamonte', lat: 46.3136, lon: 11.6624, alt: 1370 }, top: { name: 'Le Cune', lat: 46.3443, lon: 11.6902, alt: 2270 },
    station: { source: 'trentino', code: '42LU', name: 'Lusia', alt: 2050 }, site: 'https://www.alpelusia.it', avalanche: AVALANCHE.east },
  { id: 'san-pellegrino', zone: 'dolomiti', name: 'Passo San Pellegrino',
    base: { name: 'Passo San Pellegrino', lat: 46.3784, lon: 11.7917, alt: 1918 }, top: { name: 'Col Margherita', lat: 46.3671, lon: 11.7933, alt: 2514 },
    station: { source: 'trentino', code: '26SP', name: 'Passo San Pellegrino', alt: 1980 }, site: 'https://www.skiareasanpellegrino.it', avalanche: AVALANCHE.east },
  { id: 'obereggen', zone: 'dolomiti', name: 'Obereggen',
    base: { name: 'Obereggen', lat: 46.3829, lon: 11.5249, alt: 1550 }, top: { name: 'Maierl', lat: 46.3635, lon: 11.5483, alt: 2165 },
    station: { source: 'bolzano', code: '78480SF', name: 'Obereggen', alt: 2125 }, site: 'https://www.obereggen.com', avalanche: AVALANCHE.east },
  { id: 'cermis', zone: 'dolomiti', name: 'Alpe Cermis',
    base: { name: 'Cavalese', lat: 46.2912, lon: 11.4605, alt: 1000 }, top: { name: 'Paion del Cermis', lat: 46.2414, lon: 11.5036, alt: 2229 },
    station: { source: 'trentino', code: '10NT', name: 'Pampeago Tresca', alt: 2080, near: true }, site: 'https://www.alpecermis.it', avalanche: AVALANCHE.east },
  { id: 'tre-cime', zone: 'dolomiti', name: 'Tre Cime (Sesto – Monte Elmo)',
    base: { name: 'Sesto', lat: 46.7019, lon: 12.3504, alt: 1310 }, top: { name: 'Monte Elmo', lat: 46.715, lon: 12.3871, alt: 2433 },
    station: { source: 'bolzano', code: '91180SF', name: 'Prati di Croda Rossa', alt: 1910 }, site: 'https://www.dreizinnen.com', avalanche: AVALANCHE.east },
  { id: 'cervinia', zone: 'aosta', name: 'Cervinia',
    base: { name: 'Breuil-Cervinia', lat: 45.9356, lon: 7.6304, alt: 2006 }, top: { name: 'Plateau Rosa', lat: 45.9343, lon: 7.7086, alt: 3480 },
    site: 'https://www.cervinia.it', avalanche: AVALANCHE.aosta },
  { id: 'zermatt', zone: 'estero', name: 'Zermatt',
    base: { name: 'Zermatt', lat: 46.0212, lon: 7.7493, alt: 1608 }, top: { name: 'Klein Matterhorn', lat: 45.9384, lon: 7.7299, alt: 3883 },
    site: 'https://www.matterhornparadise.ch', avalanche: AVALANCHE.swiss },
  { id: 'plan-de-corones', zone: 'dolomiti', name: 'Plan de Corones',
    base: { name: 'Brunico', lat: 46.7963, lon: 11.9355, alt: 835 }, top: { name: 'Plan de Corones', lat: 46.7388, lon: 11.9583, alt: 2275 },
    station: { source: 'bolzano', code: '62270SF', name: 'Passo Poma', alt: 2297, near: true }, site: 'https://www.kronplatz.com', avalanche: AVALANCHE.east },
  { id: 'campiglio', zone: 'trentino', name: 'Madonna di Campiglio',
    base: { name: 'Madonna di Campiglio', lat: 46.227, lon: 10.827, alt: 1520 }, top: { name: 'Grostè', lat: 46.2151, lon: 10.9009, alt: 2485 },
    station: { source: 'trentino', code: '41GR', name: 'Grostè', alt: 2265 }, site: 'https://www.campigliodolomiti.it', avalanche: AVALANCHE.east },
];

export const ZONES = [
  { id: 'dolomiti', name: 'Dolomiti', avalanche: AVALANCHE.east },
  { id: 'trentino', name: 'Trentino occidentale', avalanche: AVALANCHE.east },
  { id: 'altoadige', name: 'Alto Adige', avalanche: AVALANCHE.east },
  { id: 'aosta', name: 'Valle d’Aosta', avalanche: AVALANCHE.aosta },
  { id: 'piemonte', name: 'Piemonte', avalanche: AVALANCHE.italy },
  { id: 'lombardia', name: 'Lombardia', avalanche: AVALANCHE.italy },
  { id: 'nordest', name: 'Veneto e Friuli', avalanche: AVALANCHE.italy },
  { id: 'appnord', name: 'Appennino settentrionale', avalanche: AVALANCHE.apennines },
  { id: 'appcentro', name: 'Appennino centrale', avalanche: AVALANCHE.apennines },
  { id: 'appsud', name: 'Sud e isole', avalanche: AVALANCHE.apennines },
  { id: 'estero', name: 'Oltre confine', avalanche: AVALANCHE_DEFAULT },
];
const zoneAvalanche = Object.fromEntries(ZONES.map((z) => [z.id, z.avalanche]));

export const CATALOG = [...BASE_RESORTS, ...CATALOG_DATA.map((r) => ({ avalanche: zoneAvalanche[r.zone], ...r }))]
  .sort((a, b) => a.name.localeCompare(b.name, 'it'));

// Skipass Dolomiti Superski, stagione 2026/27. Elenchi curati a mano: fonti nel documento di progetto.
// partner: comprensori dove lo stagionale Dolomiti Superski dà 5 giornate (Skirama, Brentonico, Passo Brocon).
export const PASSES = [
  { id: 'superski', name: 'Dolomiti Superski', label: 'Dolomiti Superski', about: 'Lo skipass Dolomiti Superski vale qui.', ids: [
    'lusia', 'san-pellegrino', 'obereggen', 'cermis', 'tre-cime', 'plan-de-corones', 'alta-badia', 'arabba', 'auronzo-di-cadore',
    'canazei-belvedere-e-col-rodella', 'buffaure-ciampac', 'carezza', 'cortina-tofane', 'cortina-faloria-e-cristallo', 'cortina-lagazuoi-e-5-torri',
    'civetta-alleghe-zoldo-selva', 'predazzo-pampeago-latemar', 'marmolada', 'misurina', 'passo-rolle', 'san-martino-di-castrozza',
    'san-vito-di-cadore', 'alpe-di-siusi', 'padola-val-comelico', 'val-gardena', 'vigo-di-fassa-ciampedie', 'plose-bressanone', 'passo-oclini',
    'passo-lavaze', 'gitschberg-jochtal-rio-pusteria', 'val-casies',
  ] },
  { id: 'partner', name: 'Convenzionati Superski', label: 'Convenzione Superski', about: 'Non fa parte di Dolomiti Superski, ma lo stagionale Dolomiti Superski comprende 5 giornate nei comprensori convenzionati. Superski Family è escluso.', ids: [
    'campiglio', 'pinzolo', 'folgarida-marilleva', 'pejo-3000', 'ponte-di-legno-tonale', 'paganella-andalo-fai', 'monte-bondone', 'folgaria',
    'lavarone', 'brentonico-polsa-e-san-valentino', 'passo-brocon-lagorai',
  ] },
];
const passById = new Map(PASSES.flatMap((p) => p.ids.map((id) => [id, p])));
export const passOf = (id) => passById.get(id);

// Dove non si arriva in auto fino agli impianti.
const ACCESS = {
  zermatt: { note: 'Zermatt è chiusa alle auto: si parcheggia a Täsch e si prosegue in treno navetta.', parking: [{ lifts: ['Treno navetta Täsch – Zermatt'], name: 'Matterhorn Terminal Täsch', lat: 46.06894, lon: 7.77531, fee: true }] },
  chamois: { note: 'Chamois è senza auto: si sale in funivia da Buisson.' },
  'alpe-di-siusi': { note: 'Di norma durante il giorno la strada per l’altopiano è chiusa alle auto private: conviene salire in cabinovia. Verifica gli orari sul sito ufficiale.' },
};
// Parcheggi del comprensorio. Se non se ne conoscono, la partenza più bassa degli impianti (exact = false).
export function accessOf(r) {
  const parking = ACCESS[r.id]?.parking ?? PARKING[r.id];
  return { note: ACCESS[r.id]?.note, exact: Boolean(parking), parking: parking ?? [{ lifts: [r.name], lat: r.base.lat, lon: r.base.lon }] };
}

const byId = new Map(CATALOG.map((r) => [r.id, r]));
export const fromCatalog = (id) => byId.get(id);
