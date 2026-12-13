import csv, datetime as dt, json, math, sys, urllib.request as web
from pathlib import Path
path=Path('scripts/features.json')
data=json.loads(path.read_text())
dates=[dt.date.fromisoformat(d) for d in sys.argv[1:] if d not in data]
if not dates: sys.exit()
def read(url):
    with web.urlopen(url,timeout=12) as res: return res.read().decode()
cm={r['time']:r for r in csv.DictReader(read('https://raw.githubusercontent.com/coinmetrics/data/master/csv/btc.csv').splitlines())}
ds={dt.datetime.fromtimestamp(r['x'],dt.timezone.utc).date():r['y'] for r in json.loads(read('https://api.blockchain.info/charts/difficulty?timespan=all&format=json'))['values']}
def diff(d):
    t=max(t for t in ds if t<=d)
    if (d-t).days>7: raise ValueError('stale difficulty')
    return ds[t]
def rp(d):
    a=cm[str(d)]
    return float(a['PriceUSD'])/float(a['CapMVRVCur'])
for d in dates:
    try: data[str(d)]=[math.log(f(d)/f(d-dt.timedelta(days=180))) for f in (diff,rp)]
    except (ValueError,TypeError,KeyError,ZeroDivisionError): print('Missing series',d)
path.write_text(json.dumps(data)+'\n')
