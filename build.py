"""Bundle the same Pages build for the existing private preview."""
from pathlib import Path
import base64,json,mimetypes
src=Path('www')
data=json.loads((src/'data.json').read_text())
raw={'page':(src/'index.html').read_text(),'seed':data['rows'],'seedFear':data['fear'],'seedHours':json.loads((src/'intraday.json').read_text())}
files={}
for name in ['assets','downloads']:
    for f in (src/name).rglob('*'):
        if f.is_file():
            mime='application/vnd.android.package-archive' if f.suffix=='.apk' else mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
            files['/'+str(f.relative_to(src))]=[mime,base64.b64encode(f.read_bytes()).decode()]
raw['binaries']=files
Path('dist/server').mkdir(parents=True,exist_ok=True)
Path('dist/server/index.js').write_text(''.join('const '+k+'='+json.dumps(v,separators=(',',':'))+';\n' for k,v in raw.items())+Path('model.js').read_text()+Path('server.js').read_text())
