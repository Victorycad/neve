#!/usr/bin/env python3
"""Genera js/parking.js: per ogni comprensorio, i parcheggi vicini alla partenza degli impianti.

Uso: python3 tools/parcheggi.py CARTELLA   (la stessa di catalogo.py, da eseguire prima)
Dati © OpenStreetMap (ODbL): impianti da OpenSkiMap, parcheggi da Overpass. Le risposte restano in CARTELLA/parcheggi/.
"""
import csv, hashlib, json, math, pathlib, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

SRC = pathlib.Path(sys.argv[1]); CACHE = SRC / 'parcheggi'; CACHE.mkdir(exist_ok=True)
OUT = pathlib.Path(__file__).resolve().parent.parent / 'js' / 'parking.js'
MAX_M = 350
TYPES = {'gondola': ('Cabinovia', 0), 'cable_car': ('Funivia', 0), 'funicular': ('Funicolare', 0), 'mixed_lift': ('Telemix', 1), 'chair_lift': ('Seggiovia', 2)}
DRAG = ('Skilift', 4)

def metres(a, b):
    return math.hypot((a[1] - b[1]) * 111200, (a[0] - b[0]) * 111200 * math.cos(math.radians(a[1])))

names = {r['name']: r['id'] for r in csv.DictReader(open(SRC/'ski_areas.csv', encoding='utf-8')) if r['has_downhill'] == 'yes' and 'Ital' in r['countries'] and r['status'] == 'operating'}
start = lambda prefix: next(i for n, i in names.items() if n.startswith(prefix))
areas = json.load(open(SRC/'aree.json'))
near_obereggen = lambda p: metres(p, (11.53, 46.38)) < 4000
SPECIAL = {  # id: (area, filtro sulle partenze)
  'lusia': (start('Ski Area Alpe Lusia'), None), 'san-pellegrino': (start('Ski Area San Pellegrino'), None), 'cermis': (start('Alpe Cermis'), None),
  'tre-cime': (start('3 Zinnen'), None), 'plan-de-corones': (start('Kronplatz'), None), 'campiglio': (start('Campiglio Dolomiti'), None),
  'obereggen': (start('Latemar'), near_obereggen), 'cervinia': (start('Zermatt - Breuil'), lambda p: p[1] < 45.95 and p[0] < 7.69),
}
jobs = {i: (a, None) for i, a in areas.items()} | SPECIAL
jobs['predazzo-pampeago-latemar'] = (start('Latemar'), lambda p: not near_obereggen(p))

lifts = {}
for l in json.load(open(SRC/'lifts.geojson', encoding='utf-8'))['features']:
    p, g = l['properties'], l['geometry']
    if p['status'] != 'operating' or g['type'] != 'LineString' or p['liftType'] in ('magic_carpet', 'rope_tow'): continue
    low = min((g['coordinates'][0], g['coordinates'][-1]), key=lambda c: c[2] if len(c) > 2 else 0)
    for a in p['skiAreas']: lifts.setdefault(a['properties']['id'], []).append((p['name'], *TYPES.get(p['liftType'], DRAG), low))
starts = {i: [l for l in lifts.get(a, []) if not f or f(l[3])] for i, (a, f) in jobs.items()}

boxes = []
for i, ls in sorted(starts.items()):
    # celle di circa 500 m attorno alle partenze: evita di scaricare intere vallate
    boxes += sorted({(round(l[3][1] / .008), round(l[3][0] / .011)) for l in ls})
boxes = sorted(set(boxes))
def ask(chunk):
    q = '[out:json][timeout:50];(' + ''.join(f'nwr[amenity=parking]({y*.008-.0075:.4f},{x*.011-.0105:.4f},{y*.008+.0075:.4f},{x*.011+.0105:.4f});' for y, x in chunk) + ');out center tags;'
    f = CACHE / (hashlib.sha1(q.encode()).hexdigest() + '.json')
    for wait in (0, 8, 20, 40):
        if f.exists(): return json.load(open(f))['elements']
        time.sleep(wait)
        try:
            r = urllib.request.Request('https://overpass-api.de/api/interpreter', urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'ski-weather-page-setup/1.0'})
            body = urllib.request.urlopen(r, timeout=60).read(); json.loads(body); f.write_bytes(body)
        except Exception as e: print('riprovo:', e, flush=True)
    raise SystemExit('Overpass non risponde: rilancia, riparte da dove era arrivato')
chunks = [boxes[i:i + 60] for i in range(0, len(boxes), 60)]
print(len(boxes), 'celle,', len(chunks), 'richieste', flush=True)
found = {}
with ThreadPoolExecutor(2) as ex:
    for es in ex.map(ask, chunks):
        for e in es: found[(e['type'], e['id'])] = e
parks = []
for e in found.values():
    t, c = e.get('tags', {}), e.get('center', e)
    if t.get('access') in ('private', 'no', 'permit', 'residents', 'employees', 'delivery') or re.search(r'hotel|albergo|residence|garn|camping', t.get('name', ''), re.I) or t.get('parking') in ('street_side', 'lane') and not t.get('name'): continue
    size = int(t['capacity']) if t.get('capacity', '').isdigit() else None
    if size is not None and size < 10: continue
    parks.append({'pos': (c['lon'], c['lat']), 'name': t.get('name'), 'size': size, 'fee': t.get('fee')})
print(len(parks), 'parcheggi utilizzabili')

result = {}
for i, ls in starts.items():
    groups = []
    for name, kind, rank, pos in sorted(ls, key=lambda l: l[2]):
        name = name and name.split(', ')[0]  # OpenSkiMap ripete il nome in più lingue
        close = [(metres(pos, p['pos']) - (80 if p['name'] else 0), metres(pos, p['pos']), k) for k, p in enumerate(parks) if abs(p['pos'][1] - pos[1]) < .004 and metres(pos, p['pos']) <= MAX_M]
        if not close: continue
        park = parks[min(close)[2]]
        label = name if name and re.match(r'(?i)(funivia|cabinovia|seggiovia|telecabina|ovovia|sciovia|skilift|funicolare|telemix)', name) else f'{kind} {name}' if name else kind
        same = next((g for g in groups if metres(g['pos'], park['pos']) < 200), None)
        if same:
            if name and label not in same['lifts']: same['lifts'].append(label)
        else: groups.append({'pos': park['pos'], 'lifts': [label], 'name': park['name'], 'size': park['size'], 'fee': park['fee'], 'rank': rank})
    rows = []
    for g in sorted(groups, key=lambda g: (g['rank'], -(g['size'] or 0)))[:12]:
        r = {'lifts': g['lifts'][:4], 'lat': round(g['pos'][1], 5), 'lon': round(g['pos'][0], 5)}
        if g['name']: r['name'] = g['name']
        if g['size']: r['size'] = g['size']
        if g['fee'] in ('yes', 'no'): r['fee'] = g['fee'] == 'yes'
        rows.append(r)
    named = [r for r in rows if r['lifts'] not in (['Skilift'], ['Seggiovia'])]
    if rows: result[i] = named or rows
OUT.write_text('// Generato da tools/parcheggi.py: non modificare a mano.\n// Dati © OpenStreetMap, licenza ODbL.\nexport const PARKING = {\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in sorted(result.items())) + ',\n};\n', encoding='utf-8')
print(len(result), 'comprensori con parcheggi su', len(starts), '-', sum(map(len, result.values())), 'parcheggi; senza:', sorted(set(starts) - set(result)))
