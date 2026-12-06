const priceURL='https://api.blockchain.info/charts/market-price?timespan=all&sampled=false&format=json';
const volURL='https://data.bitcoinity.org/export_data.csv?c=e&currency=USD&data_type=volume&t=b&timespan=all&r=day';
let cache=null,until=0;
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error('bron');return r}
async function data(){
 if(cache&&Date.now()<until)return cache;
 let map=new Map((cache?.rows||seed).map(r=>[r[0],[...r]])),updates=0;
 const today=new Date().toISOString().slice(0,10);
 const [p,v,f]=await Promise.allSettled([get(priceURL).then(r=>r.json()),get(volURL).then(r=>r.text()),get("https://api.alternative.me/fng/?limit=0").then(r=>r.json())]);
 if(p.status==='fulfilled'&&Array.isArray(p.value.values))for(const x of p.value.values){if(!(x.y>0)||!Number.isFinite(x.x))continue;const d=new Date(x.x*1000).toISOString().slice(0,10);if(d<'2011-01-01'||d>=today)continue;map.set(d,[d,x.y,map.get(d)?.[2]??null]);updates++}
 if(v.status==='fulfilled')for(const line of v.value.split(/\r?\n/)){const [date,...cells]=line.split(','),r=map.get(date.slice(0,10));if(r&&cells.length){const value=cells.reduce((s,x)=>s+Number(x),0);if(value>0&&Number.isFinite(value))r[2]=value}}
 const fear={...seedFear,...cache?.fear};if(f.status==='fulfilled'&&Array.isArray(f.value.data))for(const x of f.value.data){const t=Number(x.timestamp),v=Number(x.value);if(t>0&&Number.isFinite(t)&&v>=0&&v<=100)fear[new Date(t*1000).toISOString().slice(0,10)]=v}cache={fear,rows:[...map.values()].sort((a,b)=>a[0].localeCompare(b[0])),checked:new Date().toISOString(),online:updates>0};until=Date.now()+(updates?3600000:60000);return cache;
}
let intradayCache;
async function hourly(){
 if(intradayCache && Date.now()<intradayCache.until)return intradayCache.rows;
 try{
  const result=await (await get('https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=60')).json();
  const candles=Object.values(result.result||{}).find(Array.isArray);
  if(!candles?.length)throw Error('intraday unavailable');
  const data=new Map((intradayCache?.rows||seedHours).map(row=>[row[0],row]));
  for(const c of candles)if(c[0]>0 && Number(c[4])>0)data.set(Number(c[0]),[Number(c[0]),Number(c[4]),Number(c[3])]);
  intradayCache={rows:[...data.values()].sort((a,b)=>a[0]-b[0]),until:Date.now()+300000};
  return intradayCache.rows;
 }catch{return intradayCache?.rows||seedHours}
}
export default {async fetch(req){
 const path=new URL(req.url).pathname;
 if(path==='/data.json')return Response.json(await data(),{headers:{'Cache-Control':'no-store'}});
 if(path==='/intraday.json')return Response.json(await hourly());
 if(path==='/snapshot.json')return Response.json({rows:seed,fear:seedFear,online:false});
 if(path==='/radar.json'){const d=await data(),r=analyse(d.rows),l=d.rows.at(-1);
 return Response.json({asOf:l[0],price:l[1],topScore:r.topProb===null?null:100*r.topProb,score:r.prob===null?null:100*r.prob,floor:r.joint?.value??r.forecast?.value??null,regime:r.regime,topStart:r.window?.[0]??null,topEnd:r.window?.[1]??null})}
 if(path==='/'||path==='/index.html')return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8'}});
 const asset=binaries[path];if(!asset)return new Response('Not found',{status:404});
 const headers={'Content-Type':asset[0]};if(path.endsWith('.apk'))headers['Content-Disposition']='attachment; filename="cyclusradar.apk"';
 return new Response(Uint8Array.from(atob(asset[1]),c=>c.charCodeAt(0)),{headers});
}};
