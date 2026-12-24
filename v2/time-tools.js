// Detect the two-dot shapes independently of the application or its presumed font.
function clockSource(f,d){
 if(!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(f.original))return {};
 const im=loadedImages.get(d.src);
 const fromImage=im&&extractClock(f,im);
 const parts=fromImage||estimatedClock(f);
 const colon=parts.filter(p=>p.s===':'),digits=union(parts.filter(p=>p.s!==':'));
 const center=digits.y+digits.h/2, tolerance=Math.max(1,digits.h*.075);
 const centered=fromImage?colon.every(p=>Math.abs(p.y+p.h/2-center)<=tolerance):d.app==='微信';
 return {clock:{parts,extracted:Boolean(fromImage),centered,digits},centeredColon:centered,fullTime:false};
}
function extractClock(f,im){
 const c=makeCanvas(f.w,f.h),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,f.x,f.y,f.w,f.h,0,0,f.w,f.h);
 const data=ctx.getImageData(0,0,f.w,f.h).data;
 const luma=hex=>[1,3,5].reduce((n,i,j)=>n+parseInt(hex.slice(i,i+2),16)*[.2126,.7152,.0722][j],0);
 const bg=luma(f.bg),delta=luma(f.color)-bg;if(Math.abs(delta)<18)return null;
 const coverage=(i)=>Math.max(0,Math.min(1,(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722-bg)/delta));
 const columns=Array.from({length:f.w},(_,x)=>{let t=f.h,b=-1;for(let y=0;y<f.h;y++)if(coverage((y*f.w+x)*4)>.48){t=Math.min(t,y);b=y}return {t,b}});
 let start=-1;const runs=[];
 for(let x=0;x<=f.w;x++){const ink=x<f.w&&columns[x].b>=0;if(ink&&start<0)start=x;if(!ink&&start>=0){runs.push([start,x]);start=-1}}
 function bounds(a,b){const xs=columns.slice(a,b),t=Math.min(...xs.map(v=>v.t)),bottom=Math.max(...xs.map(v=>v.b));return {x:f.x+a,y:f.y+t,w:b-a,h:bottom-t+1}}
 const colons=runs.filter(([a,b])=>{
  if(b-a>Math.max(2,f.h*.32))return false;
  let bands=0,last=false;
  for(let y=0;y<f.h;y++){let ink=false;for(let x=a;x<b;x++)if(coverage((y*f.w+x)*4)>.48){ink=true;break}if(ink&&!last)bands++;last=ink}
  return bands===2;
 });
 if(colons.length!==f.original.split(':').length-1)return null;
 const groups=f.original.split(':').map((_,i)=>runs.filter(r=>(!i||r[0]>=colons[i-1][1])&&(i===colons.length||r[1]<=colons[i][0])));
 if(groups.some(g=>!g.length))return null;
 const original=f.original.split(':');const parts=[];
 groups.forEach((group,i)=>{
  parts.push({...bounds(group[0][0],group.at(-1)[1]),s:original[i],slot:i});
  if(i<colons.length){
   const p={...bounds(...colons[i]),s:':',locked:true};
   const tile=makeCanvas(p.w+6,p.h+6),t=tile.getContext('2d'),mask=t.createImageData(tile.width,tile.height);
   for(let y=0;y<tile.height;y++)for(let x=0;x<tile.width;x++){
    const sx=p.x-f.x+x-3,sy=p.y-f.y+y-3;if(sx<0||sy<0||sx>=f.w||sy>=f.h)continue;
    mask.data[(y*tile.width+x)*4+3]=Math.round(coverage((sy*f.w+sx)*4)*255);
   }
   t.putImageData(mask,0,0);p.ink={c:tile,w:p.w,h:p.h};parts.push(p);
  }
 });
 return parts;
}
function estimatedClock(f){
 const ctx=metricCtx;ctx.font=canvasFont(f.font);const m=measure(f.font,f.original);
 const sx=f.w/m.w,sy=f.h/m.h;let prefix='',slot=0;
 return f.original.match(/\d+|:/g).map(s=>{
  const box=measure(f.font,s);const start=ctx.measureText(prefix+s).width-ctx.measureText(s).width;prefix+=s;
  const p={s,x:f.x+(m.left+start-box.left)*sx,y:f.y+(m.asc-box.asc)*sy,w:box.w*sx,h:box.h*sy};
  if(s!==':')p.slot=slot++;
  return p;
 });
}
function colonTop(f,p){
 const model=f.clock,ratio=f.px/f.basePx;
 if(model.extracted&&f.centeredColon===model.centered&&ratio===1)return p.y;
 const box=model.digits,h=model.extracted?p.h:p.h*ratio;
 return Math.round(f.centeredColon?box.y+(box.h*ratio-h)/2:box.y+box.h*ratio-h);
}
function normalTime(s){return s.normalize('NFKC').trim().replace(/\s*:\s*/g,':')}
function shuffleClockButton(slot,compact){
 const unit=slot===1?'分':'秒',name='随机'+unit;
 return '<button type="button" class="clockShuffle" title="'+name+'" aria-label="'+name+'" data-shuffle-slot="'+slot+'">'+
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h2c4.5 0 5.5 4.5 7 7s3.5 5 7 5h2m-3-3 3 3-3 3M3 18h2c2.8 0 4.4-2.2 5.5-4m3-4.4C15 7.3 16.6 6 19 6h2m-3-3 3 3-3 3"/></svg>'+
  (compact?'':'<small>'+unit+'</small>')+'</button>';
}
function clockInputs(f,scope){
 if(!f.clock||f.statusMode&&f.statusMode!=='custom'){
  const id=scope==='side'?'val':'inlineValue';
  return '<div class="fullClock"><input id="'+id+'" class="value" aria-label="完整时分秒" value="'+esc(f.value)+'" autocomplete="off" spellcheck="false"><div class="shufflePair">'+(f.statusMode&&f.statusMode!=='custom'?'':shuffleClockButton(1,false)+(f.original.split(':').length===3?shuffleClockButton(2,false):''))+'</div></div>';
 }
 const values=f.value.split(':');
 return '<div class="clockInputs" role="group" aria-label="分段输入时间">'+['时','分','秒'].slice(0,f.original.split(':').length).map((unit,i)=>{
  const id=scope+['Hour','Minute','Second'][i];
  return '<div class="clockPart"><label for="'+id+'">'+unit+'</label><div class="clockBox"><input id="'+id+'" inputmode="numeric" maxlength="2" data-clock-scope="'+scope+'" data-slot="'+i+'" value="'+esc(values[i]||'')+'">'+(i?shuffleClockButton(i,true):'')+'</div></div>';
 }).join('<b aria-hidden="true">:</b>')+'</div>';
}
function fullClockControl(f){
 if(!f.clock||f.statusMode&&f.statusMode!=='custom')return '';
 return '<label class="control"><span>全文输入</span><input id="val" class="value" aria-label="完整时间" value="'+esc(f.value)+'" autocomplete="off" spellcheck="false"></label>';
}
function colonControl(f){
 if(!f.clock&&!f.stableNumericRow)return '';
 return '<div class="colonControl"><label><input id="centerColon" type="checkbox" role="switch" '+(f.centeredColon?'checked':'')+'> 居中冒号</label><small>'+ (f.stableNumericRow?'整行基线':f.clock.extracted?'原图取样':'字体冒号 · 取样不清晰')+'</small></div>';
}
function bindClock(f,scope){
 const root=$(scope==='side'?'#inspector':'.inlineEdit');
 for(const b of root.querySelectorAll('[data-shuffle-slot]')){
  const shuffle=()=>randomClockPart(f,Number(b.dataset.shuffleSlot));
  let press=null;
  b.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary)return;
   e.preventDefault();e.stopPropagation();
   press={id:e.pointerId,x:e.clientX,y:e.clientY};
   b.setPointerCapture(e.pointerId);
  };
  b.onpointerup=e=>{
   if(!press||e.pointerId!==press.id)return;
   const start=press;press=null;
   e.preventDefault();e.stopPropagation();
   if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<8||b.contains(document.elementFromPoint(e.clientX,e.clientY)))shuffle();
  };
  b.onpointercancel=b.onlostpointercapture=()=>{press=null};
  // Keyboard and assistive activation have no preceding pointer sequence.
  b.onclick=e=>{e.preventDefault();e.stopPropagation();if(e.detail===0)shuffle()};
 }
 const fields=all('[data-clock-scope="'+scope+'"]');
 if(fields.length){
  fields.forEach((input,i)=>{
   wheelStep(input,delta=>{
    const limit=i===0?24:60;
    input.value=String(((Number(input.value)||0)+delta+limit)%limit).padStart(2,'0');
    setValue(fields.map(n=>n.value).join(':'),scope);
   });
   input.onfocus=()=>input.select();
   input.oninput=e=>{
    if(e.isComposing)return;
    input.value=input.value.normalize('NFKC').replace(/\D/g,'').slice(0,2);
    setValue(fields.map(n=>n.value).join(':'),scope);
    if(input.value.length===2&&i+1<fields.length&&e.inputType==='insertText')fields[i+1].focus({preventScroll:true});
   };
   input.onpaste=e=>{const time=normalTime(e.clipboardData.getData('text'));if(!isValid({...f,value:time}))return;e.preventDefault();setValue(time)};
  });
 }
 const full=root.querySelector(scope==='side'?'#val':'#inlineValue');
 if(full)full.oninput=()=>setValue(normalTime(full.value),scope);
 if(scope!=='side'||!f.clock)return;
 $('#centerColon').onchange=e=>{remember(f,'colon');f.centeredColon=e.target.checked;paint()};
}

function wholeClock(f,text){
 const values=text.split(':'),layers=[];let dx=0;
 for(const part of f.clock.parts){
  const colon=part.s===':', sampled=colon&&part.ink&&f.px===f.basePx;
  const glyph=sampled?part.ink:raster(f,part,colon?':':values[part.slot]||'',f.color);
  const x=part.x-f.x+dx,y=(colon?colonTop(f,part):part.y)-f.y;
  layers.push({x,y,glyph,sampled,image:sampled?tint(glyph,f.color):glyph.c});
  dx+=glyph.w-part.w+f.tracking;
 }
 const w=Math.max(1,...layers.map(l=>l.x+l.glyph.w)),h=Math.max(1,...layers.map(l=>l.y+l.glyph.h));
 const c=makeCanvas(w+6,h+6),ctx=c.getContext('2d');
 for(const l of layers)ctx.drawImage(l.image,Math.round(l.x),Math.round(l.y));
 return {c,w,h,sampled:layers.filter(l=>l.sampled).map(l=>({x:l.x,y:l.y,w:l.glyph.w,h:l.glyph.h}))};
}
