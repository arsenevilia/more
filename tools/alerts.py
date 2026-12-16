# Ретранслятор тревог: читает публичные API (у них нет CORS) и пишет alerts.json для приложения.
# Источник 1: siren.pp.ua (точнее — по району), источник 2: ubilling.net.ua (по области).
import json, urllib.request, datetime

def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'lanzheron-alerts/1.0'})
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)

def siren():
    d = get('https://siren.pp.ua/api/v3/alerts')
    for name in ('м. Одеса', 'Одеська територіальна громада', 'Одеський район', 'Одеська область'):
        for r in d:
            if r.get('regionName') == name:
                air = [a for a in r.get('activeAlerts', []) if a.get('type') in ('AIR', 'ARTILLERY', 'URBAN_FIGHTS', 'CHEMICAL', 'NUCLEAR')]
                return {'alert': bool(air), 'region': name, 'since': r.get('lastUpdate'), 'source': 'siren.pp.ua'}
    # район не найден — смотрим, есть ли тревога в любом регионе с «Одес»
    hit = [r for r in d if 'Одес' in r.get('regionName', '') and r.get('activeAlerts')]
    return {'alert': bool(hit), 'region': 'Одеська область', 'since': None, 'source': 'siren.pp.ua'}

def ubilling():
    st = get('https://ubilling.net.ua/aerialalerts/')['states']['Одеська область']
    return {'alert': bool(st['alertnow']), 'region': 'Одеська область', 'since': st.get('changed'), 'source': 'ubilling.net.ua'}

out = None
for f in (siren, ubilling):
    try:
        out = f(); break
    except Exception as e:
        print('fail', f.__name__, e)
if out is None:
    raise SystemExit('все источники недоступны')
out['updated'] = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')
json.dump(out, open('alerts.json', 'w'), ensure_ascii=False)
print(out)
