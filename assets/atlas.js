let atlasScenario='joint', atlasFrame=0, atlasSelection=null, atlasPlaying=!matchMedia('(prefers-reduced-motion: reduce)').matches;
function atlasPanel(){
 return '<section class="atlas"><header><span class="atlas-tag">BTC / USD</span><h2>Cycle Radar</h2><label>Peak forecast <select id="atlas-scenario"><option value="joint">Shared damping</option><option value="step">Latest growth step</option><option value="peaks">All peaks</option></select></label></header><div id="atlas-screen"></div><div class="atlas-controls"><button type="button" id="atlas-play"></button><label>Turning point <input type="range" min="0" step="1" id="atlas-index"></label></div><p class="atlas-note">USD on a logarithmic scale · turning points spaced evenly</p></section>';
}
function atlasTurns(rows,m,scenario){
 const points=[], add=(label,value,date,model=false)=>{if(Number.isFinite(value)&&value>0)points.push({label,value,date,model})};
 for(const [i,c] of m.cycles.entries()){
  add('Peak '+(i+1),rows[c.peak][1],rows[c.peak][0]);
  add('Bottom '+(i+1),rows[c.low][1],rows[c.low][0]);
 }
 const p=m.projection,num=p.cycle;
 if(m.locked){
  add('Peak '+(num-1),rows[m.peak][1],rows[m.peak][0]);
  add('Bottom '+(num-1),m.joint?.value??m.forecast?.value,p.currentWindow,true);
 }
 const top={joint:p.nextTop,step:p.damping.lastStepTop,peaks:p.damping.peaksOnlyTop}[scenario];
 add('Peak '+num,top,p.topWindow,true);
 if(scenario==='joint')add('Bottom '+num,p.nextBottom,p.bottomWindow,true);
 return points;
}
function atlasGlobe(){
 const rings=[61,82,101,110,122,138].map((r,i)=>'<circle cx="250" cy="147" r="'+r+'" fill="none" stroke="'+(i%2?'#579fff':'#9b69f5')+'" opacity="'+(i===3?.8:.32)+'" '+(i===4?'stroke-dasharray="1 5"':'')+'/>').join('');
 const ticks=Array.from({length:96},(_,i)=>'<path d="M250 9v'+(i%8?3:7)+'" transform="rotate('+i*3.75+' 250 147)"/>').join('');
 return '<defs><radialGradient id="sphere" cx=".35" cy=".35"><stop stop-color="#23437b"/><stop offset=".73" stop-color="#101c47"/><stop offset="1" stop-color="#346ad0"/></radialGradient><linearGradient id="neon"><stop stop-color="#51e8ff"/><stop offset=".64" stop-color="#a1adff"/><stop offset="1" stop-color="#c88cff"/></linearGradient><clipPath id="disk"><circle cx="250" cy="147" r="101"/></clipPath></defs><g aria-hidden="true"><circle cx="250" cy="147" r="101" fill="url(#sphere)"/><g clip-path="url(#disk)" stroke="#819ef9" stroke-width=".7" fill="none" opacity=".48">'+[-65,-32,0,32,65].map(y=>'<ellipse cx="250" cy="'+(147+y)+'" rx="102" ry="17"/>').join('')+[24,58,87].map(x=>'<ellipse cx="250" cy="147" rx="'+x+'" ry="101"/>').join('')+'</g>'+rings+'<g stroke="#75cfff" opacity=".64">'+ticks+'</g><ellipse cx="250" cy="147" rx="183" ry="56" transform="rotate(-13 250 147)" fill="none" stroke="url(#neon)" opacity=".6"/><ellipse cx="250" cy="147" rx="178" ry="52" transform="rotate(-14 250 147)" fill="none" stroke="#6885ff" opacity=".27"/><text x="250" y="160" fill="#ffbc72" opacity=".9" font-size="52" text-anchor="middle">₿</text></g>';
}
function mountAtlas(){
 cancelAnimationFrame(atlasFrame);
 const screen=el('atlas-screen'),selector=el('atlas-scenario'),slider=el('atlas-index'),play=el('atlas-play');
 selector.value=atlasScenario;
 selector.onchange=()=>{atlasScenario=selector.value;atlasSelection=null;mountAtlas()};
 const points=atlasTurns(view.r,view.m,atlasScenario);
 if(!points.length){screen.textContent='No confirmed turning points as of this date.';slider.disabled=play.disabled=true;play.textContent='Play';return}
 slider.disabled=false;play.disabled=points.length<2;
 const logs=points.map(p=>Math.log(p.value)),min=Math.min(...logs),span=Math.max(...logs)-min;
 const coords=logs.map((v,i)=>[34+432*i/Math.max(1,points.length-1),span?233-167*(v-min)/span:147]);
 const paths=coords.slice(1).map(([x,y],i)=>{
  const [a,b]=coords[i],mid=(a+x)/2,model=points[i+1].model;
  return '<path d="M'+a+' '+b+' C'+mid+' '+b+' '+mid+' '+y+' '+x+' '+y+'" stroke="'+(model?'#ffb55e':'#64e5ff')+'" '+(model?'stroke-dasharray="4 4"':'')+'/>';
 }).join('');
 const dots=coords.map(([x,y],i)=>'<circle data-point="'+i+'" cx="'+x+'" cy="'+y+'" r="4" fill="'+(points[i].model?'#ffb55e':'#a2f5ff')+'"/><circle data-point="'+i+'" cx="'+x+'" cy="'+y+'" r="11" fill="transparent"/>').join('');
 screen.innerHTML='<svg viewBox="0 0 500 290" aria-label="Observed peaks and bottoms with model projections">'+atlasGlobe()+'<line id="atlas-beam" x1="250" y1="147" stroke="#ffb665" opacity=".45" stroke-dasharray="2 4"/><g fill="none" stroke-width="2.7" class="turn-line">'+paths+'</g>'+dots+'<circle id="atlas-marker" r="6" fill="white" pointer-events="none"/></svg><div class="atlas-key"><span>━ Observed</span><span>┄ Model</span></div><output id="atlas-read"></output>';
 const marker=el('atlas-marker'),out=el('atlas-read');
 slider.max=points.length-1;
 function display(i){
  const p=points[i];slider.value=i;
  out.innerHTML='<b>'+p.label+' · '+usd(p.value)+'</b><small>'+(p.model?'Model · ':'Observed · ')+(Array.isArray(p.date)?windowText(p.date):p.date?dateText(p.date):'Time window unknown')+'</small>';
  slider.setAttribute('aria-valuetext',out.textContent);
 }
 const beam=el('atlas-beam');
 function locate(x,y){marker.setAttribute('cx',x);marker.setAttribute('cy',y);beam.setAttribute('x2',x);beam.setAttribute('y2',y)}
 function place(i){locate(...coords[i]);display(i)}
 let index=Math.min(atlasSelection??Math.max(0,points.findLastIndex(p=>!p.model)),points.length-1);
 place(index);
 function button(){play.textContent=atlasPlaying?'Pause':'Play';play.setAttribute('aria-pressed',String(atlasPlaying))}
 function start(){
  cancelAnimationFrame(atlasFrame);button();if(!atlasPlaying||points.length<2)return;
  let begin=performance.now();
  function frame(t){
   if(!screen.isConnected)return;
   if(document.hidden){begin=t;atlasFrame=requestAnimationFrame(frame);return}
   const part=(t-begin)/2600;
   if(part>=1){index=(index+1)%points.length;place(index);begin=t}
   else if(index<points.length-1){
    const u=part,v=1-u,[x,y]=coords[index],[a,b]=coords[index+1],mid=(x+a)/2;
    locate(v**3*x+3*v*u*mid+u**3*a,(v**3+3*v*v*u)*y+(3*v*u*u+u**3)*b);
   }
   atlasFrame=requestAnimationFrame(frame);
  }
  atlasFrame=requestAnimationFrame(frame);
 }
 function select(i){atlasPlaying=false;atlasSelection=index=i;cancelAnimationFrame(atlasFrame);place(i);button()}
 slider.oninput=()=>select(Number(slider.value));screen.onclick=e=>{const dot=e.target.closest('[data-point]');if(dot)select(Number(dot.dataset.point))};
 screen.onpointerover=e=>{const dot=e.target.closest('[data-point]');if(e.pointerType==='mouse'&&dot)select(Number(dot.dataset.point))};
 play.onclick=()=>{atlasPlaying=!atlasPlaying;atlasSelection=index;place(index);start()};start();
}
