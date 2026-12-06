const day=86400000;
// Joint top/bottom fit in log USD, with one shared decay factor.
function fitCurves(pairs){
 if(pairs.length<3)return null;
 const n=pairs.length,mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
 function fit(r){
  const x=pairs.map((_,i)=>r**i),xm=mean(x),ss=x.reduce((s,v)=>s+(v-xm)**2,0);
  const lines=pairs[0].map((_,k)=>{const y=pairs.map(p=>Math.log(p[k])),ym=mean(y);
   const b=x.reduce((s,v,i)=>s+(v-xm)*(y[i]-ym),0)/ss,a=ym-b*xm;
   return {a,b,e:y.map((v,i)=>v-a-b*x[i]),next:Math.exp(a+b*r**n)}});
  return {r,lines,loss:lines.reduce((s,l)=>s+l.e.reduce((q,v)=>q+v*v,0),0)};
 }
 let best=fit(.01);for(let i=2;i<1000;i++){const f=fit(i/1000);if(f.loss<best.loss)best=f}
 return best;
}
function fitTurns(pairs,peak){
 const best=fitCurves(pairs);if(!best)return null;
 const [t,l]=best.lines,den=t.e.reduce((s,v)=>s+v*v,0);
 if(den<1e-8||!Number.isFinite(t.next+l.next))return null;
 const beta=t.e.reduce((s,v,i)=>s+v*l.e[i],0)/den;
 const value=l.next*(peak/t.next)**beta;
 return Number.isFinite(value)?{...best,beta,value}:null;
}
function analyse(rows){
 const n=rows.length,last=n-1,stamp=i=>Date.parse(rows[i][0])/day,price=i=>rows[i][1],age=(i,j)=>stamp(i)-stamp(j);
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length, prefix=[0],count=[0];
 rows.forEach((r,i)=>{prefix.push(prefix[i]+(r[2]||0));count.push(count[i]+(r[2]>0?1:0))});
 const mean=(a,b)=>a>=0&&count[b+1]-count[a]===b-a+1?(prefix[b+1]-prefix[a])/(b-a+1):null;
 const volume=i=>{const a=mean(i-13,i),b=mean(i-103,i-14);return a&&b?a/b:null};
 let peak=0,low=0,locked=false,cycles=[];
 for(let i=1;i<n;i++){
  if(price(i)>=price(peak)){
   if(locked)cycles.push({peak,low,end:i});
   peak=low=i;locked=false;
  }else{
   if(price(i)<price(low))low=i;
   if(age(i,peak)>=270&&price(low)<=.65*price(peak))locked=true;
  }
 }
 const dd=1-price(last)/price(peak), elapsed=age(last,peak),vol=volume(last);
 const analogues=cycles.map(c=>{
  const seq=[];for(let i=c.peak;i<c.end;i++){
   const h=volume(i),terms=[((age(i,c.peak)-elapsed)/180)**2,((1-price(i)/price(c.peak)-dd)/.2)**2];
   if(h&&vol)terms.push((Math.log(h/vol)/Math.log(2))**2);
   seq.push({distance:avg(terms),i});
  }
  seq.sort((a,b)=>a.distance-b.distance);const pick=seq.slice(0,30);
  return {...c,hits:pick.filter(x=>x.i>=c.low).length,k:pick.length,pick:pick.map(x=>rows[x.i][0])};
 });
 const prob=locked&&analogues.length>=2?avg(analogues.map(x=>x.hits/x.k)):null;
 // Compare whole completed cycles, including their advance towards the eventual peak.
 const cycleAge=age(last,cycles.at(-1)?.end??0);
 const topAnalogues=cycles.map((c,index)=>{
  const start=index?cycles[index-1].end:0, candidates=[];
  let record=start;
  for(let i=start;i<c.end;i++){
   if(price(i)>=price(record))record=i;
   const terms=[((age(i,start)-cycleAge)/365)**2,((age(i,record)-elapsed)/180)**2,
    ((1-price(i)/price(record)-dd)/.2)**2];
   const h=volume(i);if(h&&vol)terms.push(Math.log2(h/vol)**2);
   candidates.push({i,distance:avg(terms)});
  }
  const pick=candidates.sort((a,b)=>a.distance-b.distance).slice(0,30);
  return {peak:c.peak,k:pick.length,hits:pick.filter(x=>x.i>=c.peak).length};
 });
 const topProb=cycles.length>=2?avg(topAnalogues.map(c=>c.hits/c.k)):null;
 const samples=cycles.map((c,i)=>[Math.log(i+1),Math.log(price(c.low)/price(c.peak))]);
 let forecast=null;
 if(samples.length>=2){const x=avg(samples.map(p=>p[0])),y=avg(samples.map(p=>p[1])),b=samples.reduce((s,p)=>s+(p[0]-x)*(p[1]-y),0)/samples.reduce((s,p)=>s+(p[0]-x)**2,0),a=y-b*x;forecast={a,b,value:price(peak)*Math.exp(a+b*Math.log(samples.length+1))}}
 const anchors=cycles.map(c=>c.peak);if(locked)anchors.push(peak);
 const intervals=anchors.slice(1).map((v,i)=>age(v,anchors[i])).slice(-3);
 const window=intervals.length>=2?[Math.min(...intervals),Math.max(...intervals)].map(d=>new Date((stamp(anchors.at(-1))+d)*day).toISOString().slice(0,10)):null;
 const ma=n>=200?avg(rows.slice(-200).map(x=>x[1])):null;
 const joint=fitTurns(cycles.map(c=>[price(c.peak),price(c.low)]),price(peak));
 // While a peak is unconfirmed it may still be the next top after the last confirmed one.
 const step=cycles.length+(locked?1:0);
 const estimate=(line,index)=>joint?Math.exp(line.a+line.b*joint.r**index):null;
 const nextTop=joint?estimate(joint.lines[0],step):null;
 const nextBottom=joint?estimate(joint.lines[1],step):null;
 const durations=cycles.slice(-3).map(c=>age(c.low,c.peak));
 const shift=(dateString,days)=>new Date(Date.parse(dateString)+days*day).toISOString().slice(0,10);
 const durationWindow=(startRange)=>durations.length>=2&&startRange?
   [shift(startRange[0],Math.min(...durations)),shift(startRange[1],Math.max(...durations))]:null;
 // The same anchor list drives the price and date projections at every historical cutoff.
 const anchorPrices=anchors.map(price),latest=anchorPrices.at(-1),previous=anchorPrices.at(-2);
 const lastRatio=previous?latest/previous:null;
 const lastStepTop=joint&&lastRatio?latest*lastRatio**joint.r:null;
 const peaksFit=fitCurves(anchorPrices.map(value=>[value]));
 const previousModelTop=joint?estimate(joint.lines[0],step-1):null;
 const anchoredTop=previousModelTop?latest*(nextTop/previousModelTop):null;
 const damping={anchors,lastRatio,lastStepTop,peaksFit,peaksOnlyTop:peaksFit?.lines[0].next??null,previousModelTop,anchoredTop};
 const projection={damping,nextTop,nextBottom,topWindow:window,bottomWindow:durationWindow(window),
  currentWindow:durationWindow([rows[peak][0],rows[peak][0]]),durations,step,cycle:step+1};
 return {topProb,topAnalogues,projection,joint,peak,low,locked,cycles,prob,analogues,forecast,window,intervals,anchor:anchors.at(-1),ma,dd,elapsed,vol,v14:mean(last-13,last),v90:mean(last-103,last-14),regime:ma?(price(last)>=ma?'Bull':'Bear'):'Insufficient data'};
}
