// Lista di base. Per aggiungere un comprensorio su tutti i dispositivi, copia una voce e cambia i valori.
// station: stazione ufficiale della neve al suolo. near = true se è vicina ma non dentro il comprensorio.
const AVALANCHE = { east: 'https://avalanche.report', aosta: 'https://bollettinovalanghe.regione.vda.it', swiss: 'https://www.slf.ch' };
export const AVALANCHE_DEFAULT = 'https://www.avalanches.org';

export const BASE_RESORTS = [
  { id: 'lusia', name: 'Bellamonte – Moena (Alpe Lusia)',
    base: { name: 'Bellamonte', lat: 46.3136, lon: 11.6624, alt: 1370 }, top: { name: 'Le Cune', lat: 46.3443, lon: 11.6902, alt: 2270 },
    station: { source: 'trentino', code: '42LU', name: 'Lusia', alt: 2050 }, site: 'https://www.alpelusia.it', avalanche: AVALANCHE.east },
  { id: 'san-pellegrino', name: 'Passo San Pellegrino',
    base: { name: 'Passo San Pellegrino', lat: 46.3784, lon: 11.7917, alt: 1918 }, top: { name: 'Col Margherita', lat: 46.3671, lon: 11.7933, alt: 2514 },
    station: { source: 'trentino', code: '26SP', name: 'Passo San Pellegrino', alt: 1980 }, site: 'https://www.skiareasanpellegrino.it', avalanche: AVALANCHE.east },
  { id: 'obereggen', name: 'Obereggen',
    base: { name: 'Obereggen', lat: 46.3829, lon: 11.5249, alt: 1550 }, top: { name: 'Maierl', lat: 46.3635, lon: 11.5483, alt: 2165 },
    station: { source: 'bolzano', code: '78480SF', name: 'Obereggen', alt: 2125 }, site: 'https://www.obereggen.com', avalanche: AVALANCHE.east },
  { id: 'cermis', name: 'Alpe Cermis',
    base: { name: 'Cavalese', lat: 46.2912, lon: 11.4605, alt: 1000 }, top: { name: 'Paion del Cermis', lat: 46.2414, lon: 11.5036, alt: 2229 },
    station: { source: 'trentino', code: '10NT', name: 'Pampeago Tresca', alt: 2080, near: true }, site: 'https://www.alpecermis.it', avalanche: AVALANCHE.east },
  { id: 'tre-cime', name: 'Tre Cime (Sesto – Monte Elmo)',
    base: { name: 'Sesto', lat: 46.7019, lon: 12.3504, alt: 1310 }, top: { name: 'Monte Elmo', lat: 46.715, lon: 12.3871, alt: 2433 },
    station: { source: 'bolzano', code: '91180SF', name: 'Prati di Croda Rossa', alt: 1910 }, site: 'https://www.dreizinnen.com', avalanche: AVALANCHE.east },
  { id: 'cervinia', name: 'Cervinia',
    base: { name: 'Breuil-Cervinia', lat: 45.9356, lon: 7.6304, alt: 2006 }, top: { name: 'Plateau Rosa', lat: 45.9343, lon: 7.7086, alt: 3480 },
    site: 'https://www.cervinia.it', avalanche: AVALANCHE.aosta },
  { id: 'zermatt', name: 'Zermatt',
    base: { name: 'Zermatt', lat: 46.0212, lon: 7.7493, alt: 1608 }, top: { name: 'Klein Matterhorn', lat: 45.9384, lon: 7.7299, alt: 3883 },
    site: 'https://www.matterhornparadise.ch', avalanche: AVALANCHE.swiss },
  { id: 'plan-de-corones', name: 'Plan de Corones',
    base: { name: 'Brunico', lat: 46.7963, lon: 11.9355, alt: 835 }, top: { name: 'Plan de Corones', lat: 46.7388, lon: 11.9583, alt: 2275 },
    station: { source: 'bolzano', code: '62270SF', name: 'Passo Poma', alt: 2297, near: true }, site: 'https://www.kronplatz.com', avalanche: AVALANCHE.east },
  { id: 'campiglio', name: 'Madonna di Campiglio',
    base: { name: 'Madonna di Campiglio', lat: 46.227, lon: 10.827, alt: 1520 }, top: { name: 'Grostè', lat: 46.2151, lon: 10.9009, alt: 2485 },
    station: { source: 'trentino', code: '41GR', name: 'Grostè', alt: 2265 }, site: 'https://www.campigliodolomiti.it', avalanche: AVALANCHE.east },
];
