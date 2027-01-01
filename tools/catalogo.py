#!/usr/bin/env python3
"""Genera js/catalog.js dai dati aperti di OpenSkiMap (© OpenStreetMap, licenza ODbL).

Uso: python3 tools/catalogo.py CARTELLA
La cartella deve contenere:
  ski_areas.csv, lifts.geojson       da https://tiles.openskimap.org/ (csv/ e geojson/)
  tn_st.xml, tn.xml                  Meteotrentino: listaCampiNeve, tuttiUltimiRilieviNeve
  b_st, b_se                         Provincia di Bolzano: stations, sensors
"""
import csv, json, math, pathlib, re, sys, unicodedata, xml.etree.ElementTree as ET

SRC = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(__file__).resolve().parent.parent / 'js' / 'catalog.js'

# zona: [(inizio del nome in OpenSkiMap, nome da mostrare)]
TABLE = {
 'dolomiti': [('Alta Badia','Alta Badia'),('Arabba','Arabba'),('Auronzo','Auronzo di Cadore'),('Belvedere - Col Rodella','Canazei – Belvedere e Col Rodella'),('Buffaure - Ciampac','Buffaure – Ciampac'),
  ('Carezza','Carezza'),('Cortina Tofane','Cortina – Tofane'),('Cristallo - Faloria','Cortina – Faloria e Cristallo'),('Lagazuoi - 5 Torri','Cortina – Lagazuoi e 5 Torri'),('Ski Civetta','Civetta (Alleghe, Zoldo, Selva)'),
  ('Latemar Dolomites','Predazzo – Pampeago (Latemar)'),('Marmolada','Marmolada'),('Misurina','Misurina'),('Passo Rolle','Passo Rolle'),('San Martino di Castrozza','San Martino di Castrozza'),('San Vito di Cadore','San Vito di Cadore'),
  ('Seiser Alm','Alpe di Siusi'),('Val Comelico','Padola – Val Comelico'),('Val Gardena','Val Gardena'),('Vigo di Fassa','Vigo di Fassa – Ciampedie'),('Brixen Plose','Plose (Bressanone)'),('Jochgrimm','Passo Oclini'),('Passo Lavazè','Passo Lavazè')],
 'trentino': [('Brentonico','Brentonico – Polsa e San Valentino'),('Folgarida-Marilleva','Folgarida – Marilleva'),('Folgaria','Folgaria'),('Lagorai','Passo Brocon – Lagorai'),('Mendel','Passo Mendola'),('Monte Bondone','Monte Bondone'),
  ('Paganella','Paganella (Andalo, Fai)'),('Pejo 3000','Pejo 3000'),('Pinzolo','Pinzolo'),('Ponte di Legno','Ponte di Legno – Tonale'),('Ski Center Lavarone','Lavarone'),('Prà Alpesina','Malcesine – Prà Alpesina')],
 'altoadige': [('Gitschberg Jochtal','Gitschberg Jochtal (Rio Pusteria)'),('Gsieser Tal','Val Casies'),('Klausberg - Monte','Klausberg (Valle Aurina)'),('Ladurns','Ladurns'),('Meran 2000','Merano 2000'),('Pfelders','Plan in Passiria'),
  ('Ratschings','Racines – Giovo'),('Reinswald','San Martino in Sarentino'),('Rittner Horn','Corno del Renon'),('Rosskopf','Monte Cavallo (Vipiteno)'),('San Vigilio','Monte San Vigilio (Lana)'),('Schwemmalm','Schwemmalm (Val d’Ultimo)'),
  ('Schöneben','Belpiano – Malga San Valentino'),('Speikboden','Speikboden (Campo Tures)'),('Sulden','Solda'),('Trafoi','Trafoi'),('Watles - Vatles','Watles'),('Schnalstal','Val Senales'),('Passo Stelvio','Passo dello Stelvio (sci estivo)')],
 'aosta': [('Antagnod','Antagnod'),('Brusson','Brusson'),('Chamois','Chamois'),('Champorcher','Champorcher'),('Cogne','Cogne'),('Courmayeur','Courmayeur'),('Crévacol','Crévacol'),('Gressoney-Saint-Jean','Gressoney-Saint-Jean'),
  ('La Thuile','La Thuile'),('Monterosa Ski','Monterosa Ski (Champoluc, Gressoney, Alagna)'),('Pila','Pila'),('Rhemes','Rhêmes-Notre-Dame'),('Torgnon','Torgnon'),('Valgrisenche','Valgrisenche'),('Valtournenche','Valtournenche')],
 'piemonte': [('Ala di Stura','Ala di Stura'),('Alpe Devero','Alpe Devero'),('Argentera','Argentera'),('Artesina','Artesina (Mondolè)'),('Bardonecchia','Bardonecchia'),('Bardonecchia - Jafferau','Bardonecchia – Jafferau'),('Bielmonte','Bielmonte'),
  ('Claviere','Claviere'),('Crissolo','Crissolo'),('Domobianca','Domobianca'),('Frabosa Soprana','Frabosa Soprana'),('Lurisia','Lurisia'),('Macugnaga - Belvedere','Macugnaga – Belvedere'),('Macugnaga - Moro','Macugnaga – Monte Moro'),
  ('Mottarone','Mottarone'),('Pian Benot','Usseglio – Pian Benot'),('Pian Munè','Pian Munè'),('Piana di Vigezzo','Piana di Vigezzo'),('Pontechianale','Pontechianale'),('Pragelato','Pragelato'),('Prali','Prali'),
  ('Prato Nevoso','Prato Nevoso'),('Riserva Bianca','Limone Piemonte'),('Rucaski','Rucas di Bagnolo'),('Sampeyre','Sampeyre'),('Sangiacomo Cardini','San Giacomo di Roburent'),('Sansicario','Sansicario – Cesana'),('Sauze','Sauze d’Oulx'),
  ('Scopello','Alpe di Mera'),('Sestriere','Sestriere'),('Skiarea San Domenico','San Domenico di Varzo'),('Val Formazza','Val Formazza')],
 'lombardia': [('Aprica','Aprica'),('Bormio Ski','Bormio'),('Borno','Borno'),('Cima Piazzi','Cima Piazzi – San Colombano'),('Colere','Colere'),('Foppolo-Carona','Foppolo – Carona'),('Livigno','Livigno'),('Maniva','Maniva'),('Monte Pora','Monte Pora'),
  ('Montecampione','Montecampione'),('Nuova Lizzola','Lizzola'),('Pescegallo','Pescegallo'),('Pian delle Betulle','Pian delle Betulle'),('Piani di Artavaggio','Piani di Artavaggio'),('Piani di Bobbio','Piani di Bobbio – Valtorta'),('Piazzatorre','Piazzatorre'),
  ('Presolana','Passo della Presolana'),('Santa Caterina','Santa Caterina Valfurva'),('Skiarea Valchiavenna','Madesimo – Campodolcino'),('Spiazzi di Gromo','Spiazzi di Gromo'),('Valmalenco','Valmalenco')],
 'nordest': [('Alpe del Nevegàl','Nevegal'),('Forni di Sopra','Forni di Sopra'),('Monte Avena','Monte Avena'),('Monte Valbella','Asiago – Monte Valbella'),('Kaberlaba','Asiago – Kaberlaba'),('leMelette','Gallio – Le Melette'),('Verena','Monte Verena'),
  ('Val Formica','Val Formica'),('Piancavallo','Piancavallo'),('Sappada','Sappada'),('Sauris','Sauris'),('Sella Nevea','Sella Nevea'),('Tarvisio','Tarvisio'),('Zoncolan','Zoncolan')],
 'appnord': [('Area Sciistica Abetone','Abetone'),('Cimone','Monte Cimone (Sestola)'),('Corno alle Scale','Corno alle Scale'),('Doganaccia','Doganaccia'),('Area Sciistica Cerreto','Cerreto Laghi'),('Area Sciisitica Febbio','Febbio'),
  ('Area Sciistica Ventasso','Ventasso Laghi'),('Area Sciistica Pratospilla','Prato Spilla'),('Area Sciistica Schia','Schia – Monte Caio'),('Area Scistica Zum','Zum Zeri'),('Area Sciistica Piane','Piane di Mocogno'),('Area Sciistica Sant','Sant’Annapelago'),
  ('Val d\'Aveto','Santo Stefano d’Aveto'),('Area Sciistica Campigna','Campigna')],
 'appcentro': [('Area Sciistica Ussita','Frontignano di Ussita'),('Bolognola','Bolognola'),('Monte Catria','Monte Catria'),('Monte Carpegna','Monte Carpegna – Eremo'),('Monte Piselli','Monte Piselli'),('Monte Prata','Monte Prata'),('Sarnano','Sarnano – Sassotetto'),
  ('Campo Felice','Campo Felice'),('Campo Imperatore','Campo Imperatore'),('Campo di Giove','Campo di Giove'),('Ovindoli','Ovindoli'),('Passo Godi','Passo Godi'),('Passo Lanciano','Passo Lanciano – Majelletta'),('Passo San Leonardo','Passo San Leonardo'),
  ('Pescasseroli','Pescasseroli'),('Prati di Tivo','Prati di Tivo'),('Roccaraso','Roccaraso – Rivisondoli'),('Scanno','Scanno'),('Campo Staffi','Campo Staffi'),('Campocatino','Campocatino'),('Livata','Monte Livata'),('Terminillo','Terminillo'),
  ('Campo Stella','Campo Stella (Leonessa)')],
 'appsud': [('Campitello Matese','Campitello Matese'),('Capracotta','Capracotta'),('Laceno','Lago Laceno'),('Sellata','Sellata – Arioso'),('Sirino','Monte Sirino'),('Viggiano','Viggiano'),('Camigliatello','Camigliatello Silano'),('Villaggio Palumbo','Villaggio Palumbo'),
  ('Gambarie','Gambarie'),('Etna Nord','Etna Nord – Piano Provenzana'),('Etna Sud','Etna Sud – Nicolosi'),('Piano Battaglia','Piano Battaglia'),('Bruncu Spina','Bruncu Spina (Sardegna)')],
 'estero': [('Montgenèvre','Montgenèvre (Francia)'),('La Rosière','La Rosière (Francia)'),('Nauders','Nauders (Austria)'),('Nassfeld','Nassfeld – Pramollo (Austria)'),('Kranjska Gora','Kranjska Gora (Slovenia)')],
}

def km(a, b):
    return math.hypot((a[1] - b[1]) * 111.2, (a[0] - b[0]) * 111.2 * math.cos(math.radians(a[1])))

def utm32(e, n):  # da UTM 32N a (lon, lat), serie standard WGS84
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f); ep = e2 / (1 - e2); x = e - 500000; m = n / k0
    mu = m / (a * (1 - e2/4 - 3*e2**2/64 - 5*e2**3/256)); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    p = mu + (3*e1/2 - 27*e1**3/32)*math.sin(2*mu) + (21*e1**2/16)*math.sin(4*mu) + (151*e1**3/96)*math.sin(6*mu)
    c, t = ep*math.cos(p)**2, math.tan(p)**2
    nn = a / math.sqrt(1 - e2*math.sin(p)**2); r = a*(1 - e2)/(1 - e2*math.sin(p)**2)**1.5; d = x/(nn*k0)
    lat = p - (nn*math.tan(p)/r)*(d*d/2 - (5 + 3*t + 10*c - 4*c*c - 9*ep)*d**4/24)
    lon = (d - (1 + 2*t + c)*d**3/6)/math.cos(p)
    return 9 + math.degrees(lon), math.degrees(lat)

def stations():
    ns = '{http://www.meteotrentino.it/}'
    live = {r.findtext(ns+'codStaz') for r in ET.parse(SRC/'tn.xml').getroot() if (r.findtext(ns+'hs') or '').strip().isdigit()}
    for a in ET.parse(SRC/'tn_st.xml').getroot():
        if a.findtext(ns+'codice') in live:
            yield {'source': 'trentino', 'code': a.findtext(ns+'codice'), 'name': a.findtext(ns+'nome').title(), 'alt': int(a.findtext(ns+'quota'))}, utm32(float(a.findtext(ns+'utmlat')), float(a.findtext(ns+'utmlon')))
    props = {f['properties']['SCODE']: f['properties'] for f in json.load(open(SRC/'b_st'))['features']}
    for s in json.load(open(SRC/'b_se')):
        if s.get('TYPE') == 'HS' and s.get('VALUE') is not None and s['SCODE'] in props:
            p = props[s['SCODE']]
            yield {'source': 'bolzano', 'code': s['SCODE'], 'name': p['NAME_I'], 'alt': round(p['ALT'])}, (p['LONG'], p['LAT'])

slug = lambda s: re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFD', s.lower().replace('’', ' ')).encode('ascii', 'ignore').decode()).strip('-')[:50]
number = lambda x: float(x or 0)

areas = [r for r in csv.DictReader(open(SRC/'ski_areas.csv', encoding='utf-8')) if r['has_downhill'] == 'yes' and r['name'] and r['status'] == 'operating'
         and any(c in r['countries'] for c in ('Italy', 'France', 'Austria', 'Slovenia'))]
ends = {}
for l in json.load(open(SRC/'lifts.geojson', encoding='utf-8'))['features']:
    p = l['properties']
    if p['status'] != 'operating' or l['geometry']['type'] != 'LineString' or p['liftType'] in ('magic_carpet', 'rope_tow'): continue
    for a in p['skiAreas']: ends.setdefault(a['properties']['id'], []).extend([l['geometry']['coordinates'][0], l['geometry']['coordinates'][-1]])

snow, out, missing, area_of = list(stations()), [], [], {}
for zone, rows in TABLE.items():
    for prefix, name in rows:
        found = [r for r in areas if r['name'].startswith(prefix) and len(ends.get(r['id'], [])) >= 2]
        exact = [r for r in found if r['name'] == prefix]
        if not found: missing.append(name); continue
        area = max(exact or found, key=lambda r: number(r['lift_count']))
        pts = [p for p in ends[area['id']] if len(p) > 2]
        low, high = min(pts, key=lambda p: p[2]), max(pts, key=lambda p: p[2])
        place = lambda label, p: {'name': label, 'lat': round(p[1], 4), 'lon': round(p[0], 4), 'alt': round(p[2] / 10) * 10}
        item = {'id': slug(name), 'zone': zone, 'name': name, 'base': place('base impianti', low), 'top': place('punto più alto', high), 'km': round(number(area['downhill_distance_km']))}
        site = next((w for w in area['websites'].split() if w.startswith(('https://', 'http://'))), None)
        if site: item['site'] = site
        if snow:
            st, pos = min(snow, key=lambda s: min(km(s[1], p) for p in pts))
            dist = min(km(pos, p) for p in pts)
            if dist <= 6: item['station'] = {**st, **({'near': True} if dist > 2 else {})}
        out.append(item); area_of[item['id']] = area['id']
# Presenti negli impianti ma senza un comprensorio in OpenSkiMap.
out.append({'id': 'monte-amiata', 'zone': 'appcentro', 'name': 'Monte Amiata', 'base': {'name': 'base impianti', 'lat': 42.8905, 'lon': 11.6066, 'alt': 1370}, 'top': {'name': 'punto più alto', 'lat': 42.8879, 'lon': 11.6239, 'alt': 1720}, 'km': 0})
ids = [o['id'] for o in out]
assert len(ids) == len(set(ids)), 'id ripetuti'
body = ',\n'.join('  ' + json.dumps(o, ensure_ascii=False) for o in out)
OUT.write_text('// Generato da tools/catalogo.py: non modificare a mano.\n// Dati © OpenStreetMap, tramite OpenSkiMap, licenza ODbL.\nexport const CATALOG_DATA = [\n' + body + ',\n];\n', encoding='utf-8')
(SRC / 'aree.json').write_text(json.dumps(area_of))  # serve a parcheggi.py
print(len(out), 'comprensori; non trovati:', missing)
