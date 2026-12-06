"""Refresh the static feeds, retaining the last usable files on provider outages."""
import csv
import datetime as dt
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public-data"
OUT.mkdir(exist_ok=True)
now = dt.datetime.now(dt.timezone.utc)
today = now.date().isoformat()
sources = {
    "prices": "https://api.blockchain.info/charts/market-price?timespan=all&sampled=false&format=json",
    "volume": "https://data.bitcoinity.org/export_data.csv?c=e&currency=USD&data_type=volume&t=b&timespan=all&r=day",
    "sentiment": "https://api.alternative.me/fng/?limit=0",
    "hourly": "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60",
}
def request(item):
    key, url = item
    try:
        req = Request(url, headers={"User-Agent": "Bitcoin-Cyclusradar/1.0"})
        with urlopen(req, timeout=40) as stream:
            raw = stream.read().decode()
        return key, raw if key == "volume" else json.loads(raw)
    except Exception as exc:
        print(f"{key}: {type(exc).__name__}; cached feed retained")
        return key, None

def load(path, fallback):
    return json.loads(path.read_text()) if path.exists() else fallback

def save(name, value):
    path = OUT / name
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, separators=(",", ":"), allow_nan=False))
    tmp.replace(path)

with ThreadPoolExecutor() as pool:
    feeds = dict(pool.map(request, sources.items()))
old = load(OUT / "data.json", {})
rows = {r[0]:r.copy() for r in old.get("rows",load(ROOT/"snapshot.json",[]))}
for point in (feeds["prices"] or {}).get("values", []):
    day = dt.datetime.fromtimestamp(point["x"],dt.timezone.utc).date().isoformat()
    if "2011-01-01" <= day < today and point["y"] > 0:
        rows[day] = [day,point["y"],rows.get(day,[None,None,None])[2]]
for line in csv.reader(io.StringIO(feeds["volume"] or "")):
    if line and line[0][:10] in rows:
        try: volume=sum(float(v) for v in line[1:] if v)
        except ValueError: continue
        if volume>0: rows[line[0][:10]][2]=round(volume,4)
fear = old.get("fear",load(ROOT/"fear.json",{}))
for item in (feeds["sentiment"] or {}).get("data",[]) or []:
    day = dt.datetime.fromtimestamp(int(item["timestamp"]),dt.timezone.utc).date().isoformat()
    if 0<=int(item["value"])<=100: fear[day]=int(item["value"])
hours = {row[0]:row for row in load(OUT/"intraday.json",[])}
for values in (feeds["hourly"] or {}).get("result",{}).values():
    if isinstance(values,list):
        for candle in values:
            t=int(candle[0])
            if float(candle[4])>0 and t <= now.timestamp(): hours[t]=[t,float(candle[4]),float(candle[3])]
save("intraday.json", [hours[t] for t in sorted(hours)])
save("data.json",{"rows":sorted(rows.values()), "fear":fear, "checked":now.isoformat(), "online":bool((feeds["prices"] or {}).get("values"))})
print("Last daily price:",max(rows),"hourly samples:",len(hours))
