import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8'),json=p=>JSON.parse(read(p));
const analyse=new Function(read('model.js')+';return analyse')();
const rows=json('public-data/data.json').rows,m=analyse(rows),asOf=rows.at(-1)[0],day=86400000;
import {spawnSync} from 'node:child_process';
const featureDates=[...m.cycles.flatMap(c=>[c.peak,c.low]),m.peak].map(i=>rows[i][0]);
if(process.env.GITHUB_ACTIONS)spawnSync('python3',['scripts/features.py',...featureDates],{stdio:'inherit',timeout:35000});
const features=json('scripts/features.json');
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const turns=[...m.cycles.flatMap(c=>[c.peak,c.low]),m.peak].map(i=>{
 const window=rows.slice(i-103,i+1).map(z=>z[2]);
 const volume=window.length===104&&window.every(v=>v>0)?Math.log(avg(window.slice(90))/avg(window.slice(0,90))):null;
 return {date:rows[i][0],p:rows[i][1],volume,difficulty:features[rows[i][0]]?.[0]??null,realized:features[rows[i][0]]?.[1]??null};
});
const names={shared:'Shared damping',adaptive:'Changing damping',log:'Logarithmic',power:'Power law',wave:'Calendar cosine',volume:'Trading volume',difficulty:'Mining difficulty',realized:'Realized price'};
const date=(t,d)=>new Date(Date.parse(t)+Math.round(d)*day).toISOString().slice(0,10);
function forecast(train){
 const n=train.length,dates=train.map(t=>t.date),models={};
 const dur=[0,1].map(k=>{
  const a=dates.slice(1).map((d,i)=>(Date.parse(d)-Date.parse(dates[i]))/day).filter((_,i)=>i%2===k).sort((a,b)=>a-b);
  return Math.round((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2);
 });
 for(let i=0;i<3;i++)dates.push(date(dates.at(-1),dur[(dates.length-1)%2]));
 for(const id in names){
  const extra=['volume','difficulty','realized'].includes(id);
  if(extra&&train.some(t=>t[id]==null))continue;
  const lag=i=>id==='wave'?Math.cos(2*Math.PI*(Date.parse(dates[i])-Date.parse(dates[0]))/(day*(dur[0]+dur[1]))):i&&extra?train[i-1][id]:0;
  let best;
  const fixed=['log','power','wave'].includes(id);
  for(let j=1;j<=(fixed?1:199);j++){
   const rho=j/200,period=dur[0]+dur[1];
   const basis=i=>{
    const k=Math.floor(i/2);
    if(id==='wave')return Math.log(1+(Date.parse(dates[i])-Date.parse(dates[0]))/(period*day));
    if(fixed)return Math.log1p(k);
    return rho**(id==='adaptive'?k**1.25:k);
   };
   const lines=[0,1].map(side=>{
    const indices=train.map((_,i)=>i).filter(i=>id==='wave'||i%2===side);
    const x=indices.map(basis),v=indices.map(lag),y=indices.map(i=>id==='log'?train[i].p:Math.log(train[i].p));
    const X=avg(x),V=avg(v),Y=avg(y),cov=(u,w,a,b)=>u.reduce((s,z,i)=>s+(z-a)*(w[i]-b),0);
    const xx=cov(x,x,X,X),xv=cov(x,v,X,V),xy=cov(x,y,X,Y);
    const c=(cov(v,y,V,Y)-xv*xy/xx)/(1+cov(v,v,V,V)-xv*xv/xx),b=(xy-c*xv)/xx,a=Y-b*X-c*V;
    return {a,b,c,loss:c*c+y.reduce((s,z,i)=>s+(z-a-b*x[i]-c*v[i])**2,0)};
   });
   const loss=lines[0].loss+lines[1].loss;
   if(best&&best.loss<=loss)continue;
   const predictions=dates.slice(n,extra?n+1:undefined).map((d,h)=>{
    const i=n+h;
    const fn=l=>l.a+l.b*basis(i)+l.c*lag(i);
    const w=i%2;
    const z=(1-w)*fn(lines[0])+w*fn(lines[1]);
    return id==='log'?z:Math.exp(z);
   });
   best={rho:fixed?null:rho,lines,loss,predictions};
  }
  if(best.predictions.every(p=>Number.isFinite(p)&&p>0))models[id]=best;
 }
 return {models,dates:dates.slice(n)};
}
const n=turns.length;
if(n<6)throw Error('Insufficient turns');
const checks=turns.slice(6).map((actual,j)=>({...forecast(turns.slice(0,j+6)),actual}));
const {models,dates}=forecast(turns);
const ids=Object.keys(models),err=(a,b)=>Math.abs(a/b-1);
const errors=Object.fromEntries(ids.map(id=>[id,checks.map(c=>err(c.models[id]?.predictions[0],c.actual.p)).filter(Number.isFinite)]));
const scores=ids.map(id=>1/(.25+avg([.5,.5,...errors[id]])));
const weights=ids.map((_,i)=>scores[i]/scores.reduce((a,b)=>a+b,0));
const blend=dates.map((_,i)=>{
 let sum=0,w=0;
 ids.forEach((id,j)=>{const p=models[id].predictions[i];if(p){sum+=weights[j]*Math.log(p);w+=weights[j]}});
 return Math.exp(sum/w);
});
const file='forecasts.json',archive=fs.existsSync(file)?json(file):[];
const version=1,issued=new Date().toISOString();
const snapshot={version,issued,asOf,turns,models,weights:Object.fromEntries(ids.map((id,i)=>[id,weights[i]])),dates,blend};
if(!archive.some(a=>a.version===version&&JSON.stringify(a.turns)===JSON.stringify(turns))){
 archive.push(snapshot);
 fs.writeFileSync(file,JSON.stringify(archive,null,2)+'\n');
}
fs.writeFileSync('www/forecasts.json',JSON.stringify(archive));
const usd=v=>'$'+Math.round(v).toLocaleString('en-US'),pct=v=>(100*v).toFixed(1)+'%',label=i=>(i%2?'Low ':'Peak ')+(1+Math.floor(i/2));
function page(path,title,body){
fs.writeFileSync('www/'+path+'.html',`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Bitcoin Cycle Radar</title>
<style>*{box-sizing:border-box}body{margin:auto;max-width:1050px;padding:20px;color:#daeafa;background:radial-gradient(ellipse at 75% 0,#102b53,transparent 55%),#040915;font:16px/1.55 system-ui}nav,.cards{display:flex;flex-wrap:wrap;gap:12px}nav{align-items:center;padding:12px 0;border-bottom:1px solid #264362}nav b{margin-right:auto;letter-spacing:2px}a,summary,b{color:#69deff}a{padding:5px}h1{font-size:clamp(28px,5vw,46px);margin:26px 0 0;letter-spacing:-1px}h2{font-size:21px;margin-top:28px}article,details,section{border:1px solid #294364;background:#081427dc;border-radius:12px;padding:16px;margin:12px 0}article{flex:1 1 200px;margin:0}strong{display:block;color:#ffb664;font:700 29px/1.6 monospace}small,p{color:#b0c6df}summary{cursor:pointer}section{overflow:auto;padding:6px}table{width:100%;border-collapse:collapse;white-space:nowrap;font-variant-numeric:tabular-nums}td,th{text-align:right;border-bottom:1px solid #233955;padding:11px 8px}td:first-child,th:first-child{text-align:left}th{font-size:13px;color:#9ebbd6}i{display:block;height:4px;background:#51cdff;border-radius:6px;margin-top:5px}code{overflow-wrap:anywhere}nav [aria-current]{color:#ffb664}@media(max-width:600px){body{padding:14px}nav{gap:4px;font-size:14px}nav b{width:100%}td,th{padding:8px 5px;font-size:13px}}</style>
<nav><b>₿ CYCLE RADAR</b><a href="./">Dashboard</a><a href="models.html" ${path==='models'?'aria-current="page"':''}>Models</a><a href="history.html" ${path==='history'?'aria-current="page"':''}>History</a></nav>
<h1>${title}</h1><p>BTC / USD · Last daily observation ${asOf}</p>${body}
<p>Experimental estimates. Historical errors can be large. These figures are independent of the dashboard scenarios.</p></html>`);
}
const table=(head,body)=>'<section><table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
const cards=blend.map((p,i)=>'<article><b>'+label(n+i)+'</b><strong>'+usd(p)+'</strong><small>'+dates[i]+' · '+ids.filter(id=>models[id].predictions[i]).length+' models'+(dates[i]<=issued.slice(0,10)?' · date passed':'')+'</small></article>').join('');
const leaderboard=ids.map((id,j)=>[names[id],usd(models[id].predictions[0]),pct(weights[j])+'<i style="width:'+Math.min(100,weights[j]*400)+'%"></i>',errors[id].length?pct(avg(errors[id])):'—']).sort((a,b)=>parseFloat(b[2])-parseFloat(a[2]));
page('models','Model Intelligence',`
<p>Weighted estimates from ${n} turns. The latest high can change. <a href="history.html">See saved forecasts →</a></p>
<div class="cards">${cards}</div>
<p>Dates use median rise and fall durations. Low observed since the peak · ${usd(rows[m.low][1])} on ${rows[m.low][0]}. It stays outside the fit until recovery.</p>
<h2>What drives ${label(n)}?</h2>
<p>Weights reflect historical error across ${checks.length} reconstructed tests. They are not probabilities. Model designs were chosen with the historical results already visible, so even a low error can reflect overfitting.</p>
${table(['Model','Estimate','Weight','Avg. error'],leaderboard)}
${ids.length<8?'<p>Missing or invalid inputs excluded · '+Object.keys(names).filter(k=>!models[k]).map(k=>names[k]).join(', ')+'</p>':''}
<h2>How damping has changed</h2>
${table(['Through','Turns','Shared ρ'],[...checks,{models}].map((c,j)=>[turns[j+5].date,j+6,c.models.shared.rho.toFixed(3)]))}
<p>Lower ρ means the fitted log-price trend flattens faster. Each row is a new fit to overlapping history.</p>
<details open><summary>Historical tests · one turn ahead</summary><p>Each column uses only earlier turns for fitting. Turn dates were identified in hindsight. These are simulations, not saved predictions.</p>
${table(['Model',...checks.map(c=>c.actual.date)],[['Observed',...checks.map(c=>usd(c.actual.p))],...ids.map(id=>[names[id],...checks.map(c=>c.models[id]?usd(c.models[id].predictions[0]):'—')])])}</details>
<details><summary>Equations and weighting</summary>
<p>For cycle k starting at 0, fit separate peak and low lines ln P = a + b x. Shared damping uses x = ρᵏ. Changing damping uses x = ρ^(k^1.25), a fixed curvature assumption. Refit ρ on a 0.005 grid by minimum combined squared log error. Power law uses ln(1+k) as x. Logarithmic uses that same input with price in dollars.</p>
<p>The calendar model fits ln P = a + b ln(1+t/T) + c cos(2πt/T), with days t from the first peak and period T equal to the sum of median swing durations. This tests a fixed phase, not proof of periodicity.</p>
<p>Three shared-damping variants add c times a log ratio at the preceding turn. Volume uses 14 days versus the preceding 90. Difficulty and realized price use 180-day growth. The first turn uses zero. Coefficients c incur a c² penalty. <a href="https://www.blockchain.com/explorer/charts/difficulty">Difficulty</a> uses the latest sample at or before each date. <a href="https://github.com/coinmetrics/data">Coin Metrics</a> price divided by MVRV gives realized price. Missing feeds omit the affected model. Future indicator values are unknown, so only the first target uses them.</p>
<p>Absolute error = |forecast / actual − 1|. Start each model with two hypothetical 50% errors to soften small samples. Score = 1 / (0.25 + mean error including those two). Normalize available scores per horizon and combine prices by weighted geometric mean. These are design choices. New completed turns extend the tests automatically.</p></details>`);
const history=archive.slice().reverse().map(a=>{
 const first=a.turns.length;
 return '<details open><summary>'+a.issued.slice(0,10)+' · '+a.turns.length+' turns · v'+a.version+'</summary><p>Issued '+a.issued+' · Data through '+a.asOf+' · Peak anchor '+usd(a.turns.at(-1).p)+'</p>'+table(['Target','Estimate','Actual','Error'],a.blend.map((p,j)=>{
 const k=first+j,t=turns[k],known=k<n-1||(k===n-1&&m.locked);
 const valid=known&&t.date>a.issued.slice(0,10)&&a.dates[j]>a.issued.slice(0,10);
 return [label(k)+'<br>'+a.dates[j],usd(p),known?usd(t.p)+'<br>'+t.date:'Pending',valid?pct(err(p,t.p)):a.dates[j]<=a.issued.slice(0,10)||known?'Predates issue':'—'];
 }))+'<details><summary>Original estimates and weights</summary>'+table(['Model','Weight',...a.dates],Object.entries(a.models).map(([id,f])=>[names[id]||id,pct(a.weights[id]),...a.dates.map((_,j)=>f.predictions[j]?usd(f.predictions[j]):'—')]))+'</details></details>';
}).join('');
page('history','Forecast History','<p>First archived on '+archive[0].issued.slice(0,10)+'. Each changed set of turn inputs or model version gets a new record. <a href="forecasts.json" download>Download inputs, coefficients and forecasts ↓</a></p><p>Peaks need 270 days without recovery and a drop of at least 35%. Lows need a subsequent recovery to the peak. Both the target date and observed turn must follow issue for a score. Earlier targets are shown for context.</p>'+history);
