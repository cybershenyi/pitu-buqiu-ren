const ticketValidation={
 ticketIndex:s=>/^[1-9]\d{0,2}$/.test(s),ticketCount:s=>/^[1-9]\d{0,2}$/.test(s),
 countDays:s=>/^\d{2}$/.test(s),countHours:s=>/^(?:[01]\d|2[0-3])$/.test(s),
 countMinutes:s=>/^[0-5]\d$/.test(s),countSeconds:s=>/^[0-5]\d$/.test(s),
 showYear:s=>/^\d{4}$/.test(s),showMonth:s=>/^(0[1-9]|1[0-2])$/.test(s),showDay:s=>/^(0[1-9]|[12]\d|3[01])$/.test(s),
 zoneNumber:s=>/^\d+$/.test(s),seatRow:s=>/^\d{1,4}$/.test(s),seatNo:s=>/^\d{1,4}$/.test(s),price:s=>/^\d+(\.\d{1,2})?$/.test(s),
 idFirst:s=>/^\d{1,6}$/.test(s),idLast:s=>/^\d{0,5}[\dXx]$/.test(s),showTime:s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s),
 showDate:s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const dt=new Date(s+'T12:00:00Z');return Number.isFinite(+dt)&&dt.toISOString().startsWith(s)},
 weekday:s=>/^周[一二三四五六日天]$/.test(s)
};
function ticketLayoutGroups(d){
 const groups=d.ticketGroups||[];
 if(d.layout!=='收支明细列表')return groups;
 const isSummary=p=>/^(outSum|inSum)(Run\d+)?$/.test(p.key);
 const summary=groups.filter(g=>g.parts.length&&g.parts.every(isSummary));
 const parts=summary.flatMap(g=>g.parts);
 for(const f of d.fields.filter(isSummary))if(!parts.some(p=>p.key===f.key))parts.push(f);
 if(!parts.some(p=>p.key.startsWith('outSum'))||!parts.some(p=>p.key.startsWith('inSum')))return groups;
 parts.sort((a,b)=>a.x-b.x);
 return [...groups.filter(g=>!summary.includes(g)),{parts,right:true,summary:true}];
}
function groupAnchor(d,group){
 const owner=group.parts.map(p=>findField(d,p.key)).find(Boolean);
 const preset=trainingSamples[d.trainingId||d.importHash]?.groups.find(g=>g.keys[0]===group.parts[0]?.key);
 return {owner,align:owner?.textAlign||(group.summary?'right':null)||preset?.align||(group.right?'right':group.center?'center':'left'),pageCenter:preset?.align==='center'};
}
function layoutTicket(d,item,parts,byKey,grouped,alignmentKey){
 for(const group of ticketLayoutGroups(d)){
  const anchor=groupAnchor(d,group);
  const start=parts.length;let delta=0;
  const compareBand=group.eraseBand&&group.parts.some(p=>p.key===alignmentKey);
  const redrawRow=!compareBand&&group.redrawTogether&&group.parts.some(p=>{const f=findField(d,p.key);return f&&changed(f)});
  const reflowBand=redrawRow&&group.eraseBand&&group.parts.every(p=>findField(d,p.key)?.bulkRedraw!==false||!d.redrawAll);
  const redrawLine=group.parts.some(p=>{
   const f=findField(d,p.key);
   return f&&f.value!==p.original&&(f.renderMethod!=='cutout'||!sampledDigitRun(loadedImages.get(d.src),d,{...p,s:p.original},f,f.value));
  });
  for(const p of group.parts){
   const f=findField(d,p.key);
   const field=f||{...p,dx:0,dy:0,edgeX:0,edgeY:0,tracking:0};
   grouped.add(p.key);
   const originalSeparator=f&&f.key!==alignmentKey&&f.groupKey&&/^商品说明(?: · |$)/.test(f.role)&&
    /^[-‐‑‒–—−]+$/.test(p.original)&&!changed(f);
   const change=item({...p,s:p.original},{...field,textAlign:'left',redrawLine:redrawLine||reflowBand},f?f.value:p.original,p.followGroupStart||compareBand?0:delta,!f||originalSeparator);
   if(originalSeparator&&reflowBand)parts.at(-1).dirty=true;
   // Redrawing unchanged neighbours should not move the start of the user's edit.
   if(reflowBand||group.summary||f&&changed(f))delta+=change;
  }
  const groupParts=parts.slice(start);
  if(reflowBand){
   groupParts[0].rowErase=union(group.parts);
   for(const part of groupParts)part.erasedWithRow=true;
  }
  if(compareBand){
   for(const part of groupParts)part.dirty=false;
   continue;
  }
  if(group.pill&&groupParts.some(part=>part.dirty&&!part.align&&!part.excluded)){
   const pill=group.pill;
   groupParts[0].rewardPill={...pill,targetWidth:Math.max(pill.h,pill.w+delta)};
   for(const part of groupParts)if(!part.excluded&&part.g){
    part.dirty=true;part.reuse=false;
   }
  }
  const pill=groupParts[0]?.rewardPill;
  const pillCenterOffset=pill?.centered
   ? pill.x+pill.w/2-(Math.min(...groupParts.map(p=>p.target.x))+Math.max(...groupParts.map(p=>p.target.x+p.target.w)))/2
   : null;
  for(const part of groupParts){
   if(pillCenterOffset!==null)part.target.x+=pillCenterOffset;
   else if(anchor.align==='right'||anchor.align==='justify-right')part.target.x-=delta;
   else if(anchor.align==='center'||anchor.align==='justify-center'){
    part.target.x-=delta/2;
    if(anchor.pageCenter&&Math.abs(delta)>.01){const b=union(group.parts);part.target.x+=d.w/2-b.x-b.w/2}
   }
   if(d.ride){part.gradient=true;if(redrawRow&&!part.src.vectorDivider){part.target.x=Math.round(part.target.x);part.target.y=Math.round(part.target.y)}}
   if(Math.abs(part.target.x-part.src.x)>.5)part.dirty=true;
   if(redrawRow&&(part.src.vectorDivider||!part.locked)){part.dirty=true;part.reuse=false}
   if(part.src.vectorDivider&&d.redrawAll)part.dirty=true;
   part.ticket=true;
   if(part.locked&&part.key==='idStars'&&part.dirty)part.target.x=Math.round(part.target.x);
  }
 }
}
function ticketRegion(image,r,w=r.w,h=r.h){
 const c=makeCanvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,r.x,r.y,r.w,r.h,0,0,c.width,c.height);return ctx.getImageData(0,0,c.width,c.height);
}
// Compare ink masks after scaling both copies to the same physical display size.
function ticketSimilarity(source,r,im,box,light){
 const w=Math.max(4,Math.min(120,Math.round(box.w))),h=Math.max(4,Math.min(40,Math.round(box.h)));
 const a=ticketRegion(source,r,w,h).data,b=ticketRegion(im,box,w,h).data,threshold=light?183:((parseInt(r.color?.slice(1,3)||'20',16)+parseInt(r.bg?.slice(1,3)||'ff',16))/2);
 let mismatch=0,ink=0;for(let i=0;i<a.length;i+=4){const u=light?a[i]>threshold:a[i]<threshold,v=light?b[i]>threshold:b[i]<threshold;if(u||v)ink++;if(u!==v)mismatch++}
 return ink?1-mismatch/ink:0;
}
async function detectTicket(d,im){
 if(await readRouteStrip(d,im))return true;
 const references=samples.filter(s=>s.ticketGroups);
 // Try the nearest calibrated screen size first when the same layout has two references.
 const ranked=references.map((ref,index)=>({ref,index,score:ref.ticketAnchor?Math.abs(d.w/ref.w-d.h/ref.h):0}));
 const blue=ranked.filter(entry=>entry.ref.ticketAnchor).sort((a,b)=>a.score-b.score||a.index-b.index).map(entry=>entry.ref);
 for(const ref of [...blue,...references.filter(s=>!s.ticketAnchor)]){
  const src=loadedImages.get(ref.src);if(!src||Math.abs(d.w/d.h-ref.w/ref.h)>.035)continue;
  const xscale=d.w/ref.w,yscale=d.h/ref.h,scale=p=>({x:Math.round(p.x*xscale),y:Math.round(p.y*yscale),w:Math.max(1,Math.round(p.w*xscale)),h:Math.max(1,Math.round(p.h*yscale))});
  if(ref.ride){
   const normalized=makeCanvas(d.w,d.h);normalized.getContext('2d').drawImage(src,0,0,d.w,d.h);
   // Match stable layout landmarks, then read changed text from the incoming image.
   const landmarks=[{x:37,y:26,w:30,h:112},{x:1178,y:62,w:51,h:50},{x:48,y:346,w:64,h:59}];
   if(!landmarks.every(r=>sameTicketPixels(normalized,im,scale(r))))continue;
   const groups=[],fields=[];
   for(const group of ref.ticketGroups){
    const parts=[];
    for(const p of group.parts){
     let box=scale(p),value=p.original,locked=p.locked;
     if(!p.vectorDivider&&!sameTicketPixels(normalized,im,box)){
      let left=box.x,right=box.x+box.w;
      if(p.key==='start'||p.key==='end')right=Math.round(d.w*.79);
      const y=Math.max(0,box.y-4),w=right-left,h=box.h+8;
      const mask=makeCanvas(w,h),ctx=mask.getContext('2d');ctx.drawImage(im,-left,-y);
      const pic=ctx.getImageData(0,0,w,h),bytes=pic.data;
      let x0=w,x1=-1,y0=h,y1=-1;
      for(let col=0;col<w;col++){
       const bg=Array.from(bytes.slice(col*4,col*4+3));
       for(let row=h-1;row>=0;row--){
        const k=(row*w+col)*4,delta=Math.max(...bg.map((v,c)=>Math.abs(bytes[k+c]-v)));
        const v=delta>42?0:255;if(!v){x0=Math.min(x0,col);x1=Math.max(x1,col);y0=Math.min(y0,row);y1=Math.max(y1,row)}
        bytes[k]=bytes[k+1]=bytes[k+2]=v;
       }
      }
      if(x1<x0)continue;ctx.putImageData(pic,0,0);
      const local={x:x0,y:y0,w:x1-x0+1,h:y1-y0+1,bg:'#fff'};
      const read=locked?null:await readBodyValue(mask,local,['rPaid','rFare'].includes(p.key)?'0123456789.,':'');
      value=read?.text||'';locked=!value;box={x:left+x0,y:y+y0,w:local.w,h:local.h};
     }
     const part={...p,...box,original:value,locked};parts.push(part);if(!locked)fields.push(prepare(part,d));
    }
    groups.push({...group,parts});
   }
   Object.assign(d,{ride:true,app:ref.app,layout:ref.layout,device:ref.device,system:ref.system,theme:ref.theme,evidence:'行程版式匹配 · 待复核',ticketGroups:groups,fields});await readRouteStrip(d,im,true);return true;
  }
  const web=ref.layout==='网页票品详情';
  const anchor=ref.ticketAnchor||(web?{x:75,y:681,w:294,h:52}:ref.w===1280?{x:395,y:893,w:490,h:56}:{x:371,y:911,w:437,h:52});
  if(ticketSimilarity(src,anchor,im,scale(anchor),false)<.71)continue;
  d.app='猫眼';d.layout=ref.layout;d.ticketGroups=[];d.theme='浅色';d.evidence='票夹版式匹配 · 本机识别';d.ocrRead=true;
  if(ref.ticketAnchor){d.device='苹果';d.system='iOS'}
  const normalized=makeCanvas(d.w,d.h);normalized.getContext('2d').drawImage(src,0,0,d.w,d.h);
  for(const group of ref.ticketGroups){
   const g=await readTicketGroup(ref,src,im,group,scale,xscale,yscale,normalized);
   if(!g)continue;
   d.ticketGroups.push(g);for(const p of g.parts)if(!p.locked)d.fields.push(prepare(p,d));
  }
  const clock=ref.statusPreset,geo=statusGeometry(im);
  if(clock&&geo&&sameTicketPixels(normalized,im,scale(clock))&&Math.abs(geo.box.w-scale(clock).w)<4){
   attachStatus(d,im,geo,clock.original);
  }
  if(d.fields.length)return true;
  delete d.ticketGroups;delete d.layout;d.app='待确认';d.ocrRead=false;
 }
 return false;
}
function sameTicketPixels(normalized,im,r){
 const a=ticketRegion(normalized,r).data,b=ticketRegion(im,r).data;
 // A changed glyph in a long line must still invalidate the match.
 const tile=7,cols=Math.ceil(r.w/tile),sums=new Uint32Array(cols*Math.ceil(r.h/tile));
 for(let y=0;y<r.h;y++)for(let x=0;x<r.w;x++){
  const i=4*(y*r.w+x),diff=Math.abs(a[i]-b[i]);if(diff>100)return false;
  if(diff>12){const k=Math.floor(y/tile)*cols+Math.floor(x/tile);sums[k]+=diff-12;if(sums[k]>380)return false}
 }
 return true;
}
async function readTicketGroup(ref,source,im,group,scale,kx,ky,normalized,located=null){
 if(!located&&group.parts.every(p=>sameTicketPixels(normalized,im,scale(p))))return {...group,parts:group.parts.map(p=>({...p,...scale(p)}))};
 if(group.fixedRegion){
  const part=group.parts[0],region=scale(group.fixedRegion);
  const pixels=ticketRegion(im,region),ink=makeCanvas(region.w,region.h),ctx=ink.getContext('2d');
  const bg=parseInt(part.bg.slice(1,3),16),fg=parseInt(part.color.slice(1,3),16);
  let left=region.w,top=region.h,right=0,bottom=0;
  for(let y=0;y<region.h;y++)for(let x=0;x<region.w;x++){
   const i=(y*region.w+x)*4,opacity=Math.max(0,Math.min(1,(pixels.data[i]-bg)/(fg-bg)));
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=Math.round(255*(1-opacity));
   if(opacity>.53){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1)}
  }
  if(right<=left||bottom<=top)return null;
  ctx.putImageData(pixels,0,0);
  const box={x:left,y:top,w:right-left,h:bottom-top,bg:'#fff'};
  const original=(await readBodyValue(ink,box,'0123456789'))?.text;
  if(!original||!ticketValidation[part.key]?.(original))return null;
  return {...group,parts:[{...part,...box,x:region.x+left,y:region.y+top,bg:part.bg,original}]};
 }
 const ps=group.parts.filter(p=>p.key!=='seatIcon'),first=ps[0],last=ps.at(-1),web=ref.layout==='网页票品详情',date=first.key==='showYear',white=date&&!web;
 const originalArea=union(ps),mid=originalArea.y+originalArea.h/2;
 const mx=date?Math.round(13*kx):Math.round(ref.w*kx*.17);
 const icon=group.parts.find(p=>p.key==='seatIcon');
 const roi=located?.line,pad=roi?Math.max(2,Math.round(roi.h*.14)):0;
 const x=Math.max(0,roi?Math.floor(roi.x)-pad:Math.round(first.x*kx)-mx),y=Math.max(0,roi?Math.floor(roi.y)-pad:Math.floor((mid-originalArea.h*.80)*ky));
 const right=Math.min(im.width,roi?Math.ceil(roi.x+roi.w)+pad:Math.ceil((last.x+last.w)*kx)+(date?Math.round(70*kx):mx));
 const width=right-x,height=Math.max(5,Math.min(im.height-y,roi?Math.ceil(roi.h)+2*pad:Math.ceil(originalArea.h*1.6*ky)));
 const r=ticketRegion(im,{x,y,w:width,h:height}),rows=r.data,t=(parseInt(first.bg.slice(1,3),16)+parseInt(first.color.slice(1,3),16))/2;
 const runs=[];
 for(let i=0;i<width;i++){let top=height,bot=-1;
  for(let j=0;j<height;j++){const v=rows[(j*width+i)*4];if(white?v>t:v<t){top=Math.min(top,j);bot=j}}
  if(bot<top)continue;
  const prev=runs.at(-1);if(prev&&prev.b===i){prev.b++;prev.y=Math.min(prev.y,top);prev.end=Math.max(prev.end,bot+1)}else runs.push({a:i,b:i+1,y:top,end:bot+1});
 }
 if(!runs.length)return null;
 function bounds(rs){const a=rs[0].a,b=rs.at(-1).b,ys=Math.min(...rs.map(q=>q.y)),bottom=Math.max(...rs.map(q=>q.end));return {x:x+a,y:y+ys,w:b-a,h:bottom-ys}}
 if(located&&(first.key==='zone'||first.key==='zoneNumber')){
  const fitted=fitLocatedSeat(ps,located.values,runs,bounds,kx);
  if(fitted)return {center:group.center,parts:fitted};
 }
 // Locate fixed Chinese units from their ink. This permits variable-width row and seat numbers.
 function locate(p,from){
  let best=null;const target=scale(p);
  for(let i=from;i<runs.length;i++){for(let j=i;j<Math.min(i+5,runs.length);j++){
   const box=bounds(runs.slice(i,j+1));if(box.w>target.w*1.17+2)break;
   if(box.w<target.w*.84-1||Math.abs(box.h-target.h)>target.h*.23+2)continue;
   const score=ticketSimilarity(source,p,im,box,white);if(score>.64&&(!best||score>best.score))best={i,j,score};
  }}return best;
 }
 const seg=new Map();let detectedIcon=null;
 const put=(key,rs)=>{if(rs.length)seg.set(key,bounds(rs))};
 if(first.key==='holderStar'){put('holderStar',runs.slice(0,1));put('holder',runs.slice(1))}
 else if(first.key==='holder')put(first.key,runs);
 else if(ps.some(p=>p.key==='idStars')){
  const hi=Math.max(...runs.map(q=>q.end-q.y)),stars=runs.map((q,i)=>q.end-q.y<hi*.67?i:-1).filter(i=>i>=0);
  if(stars.length<3||stars.at(-1)-stars[0]+1!==stars.length)return null;
  const a=stars[0],b=stars.at(-1)+1;if(a<3||b>=runs.length)return null;
  put('idLabel',runs.slice(0,a-3));put('idFirst',runs.slice(a-3,a));put('idStars',runs.slice(a,b));put('idLast',runs.slice(b));
 }else if(first.key==='zone'||first.key==='zoneNumber'){
  const [zone,area,number,rowUnit,,seatUnit]=ps.filter(p=>p.key!=='zoneUnit');const unit=ps.find(p=>p.key==='zoneUnit');
  const row=locate(rowUnit,0),seat=row&&locate(seatUnit,row.j+1);if(!row||!seat||row.i<2||row.j+1>=seat.i)return null;
  let begin=row.i-1;const gap=Math.max(3,(number.x-area.x-area.w)*kx*.58+scale(number).h*.09);
  while(begin>0&&row.i-begin<4&&runs[begin].a-runs[begin-1].b<gap)begin--;
  // The space between the section and seating type is wider than the bearings within a word.
  let split=0,bestGap=0;
  for(let i=1;i<begin;i++){
   const gap=runs[i].a-runs[i-1].b;
   if(gap>bestGap){bestGap=gap;split=i}
  }
  if(!split||bestGap<(area.x-(unit||zone).x-(unit||zone).w)*kx*.45)return null;
  if(unit){const match=locate(unit,1);if(!match||match.j+1!==split)return null;put('zoneNumber',runs.slice(0,match.i));put('zoneUnit',runs.slice(match.i,split))}else put('zone',runs.slice(0,split));put('seatArea',runs.slice(split,begin));put('seatRow',runs.slice(begin,row.i));put('rowUnit',runs.slice(row.i,row.j+1));put('seatNo',runs.slice(row.j+1,seat.i));put('seatUnit',runs.slice(seat.i,seat.j+1));
  if(icon&&!located){const s=seg.get('seatUnit'),base=scale(last),ic=scale(icon);detectedIcon={...icon,...ic,x:ic.x+s.x+s.w-base.x-base.w}}
 }else if(date){
  if(runs.length<16)return null;for(const [k,a,b] of [['showYear',0,4],['dash1',4,5],['showMonth',5,7],['dash2',7,8],['showDay',8,10]])put(k,runs.slice(a,b));put('weekday',runs.slice(10,-5));put('showTime',runs.slice(-5));
 }else{
  const fixed=ps.find(p=>p.locked),at=locate(fixed,0);if(!at)return null;
  put('priceUnit',runs.slice(at.i,at.j+1));put('price',first.locked?runs.slice(at.j+1):runs.slice(0,at.i));
 }
 const parts=[];
 for(const p of ps){
  const box=seg.get(p.key);if(!box)return null;
  let val=p.original,locked=p.locked;
  if(located&&located.values[p.key]!==undefined){val=located.values[p.key]}
  else if(!locked){
   const geom=Math.abs(box.w-scale(p).w)<Math.max(2,kx*2);
   if(!geom||ticketSimilarity(source,p,im,box,white)<.93){
    const pad=4,c=makeCanvas(box.w+pad*2,box.h+pad*2),ct=c.getContext('2d');ct.fillStyle='#fff';ct.fillRect(0,0,c.width,c.height);
    const mask=ticketRegion(im,box),bg=parseInt(p.bg.slice(1,3),16),fg=parseInt(p.color.slice(1,3),16);
    for(let i=0;i<mask.data.length;i+=4){const gray=Math.round(255*(1-Math.max(0,Math.min(1,(mask.data[i]-bg)/(fg-bg)))));mask.data[i]=mask.data[i+1]=mask.data[i+2]=gray}
    ct.putImageData(mask,pad,pad);
    const allowed=({zoneNumber:'0123456789',idFirst:'0123456789',idLast:'0123456789X',seatRow:'0123456789',seatNo:'0123456789',price:'0123456789.',showDate:'0123456789-',showTime:'0123456789:'})[p.key]||'';
    const line=await readBodyValue(c,{x:pad,y:pad,w:box.w,h:box.h,bg:'#fff'},allowed);
    val=line?.text||'';if(!val||(ticketValidation[p.key]&&!ticketValidation[p.key](val)))locked=true;
   }
  }
  parts.push({...p,...box,original:val,locked});
 }
 if(detectedIcon)parts.push(detectedIcon);
 return {parts,center:group.center};
}

// The green route marker stays at the same distance below the white marker
// when the surrounding screenshot is cropped.
function routeMarkers(im){
 const w=im.width,h=Math.min(im.height,Math.ceil(w*.24)),strip=ticketRegion(im,{x:0,y:0,w:Math.ceil(w*.065),h});
 function center(green){
  let count=0,xs=0,ys=0;const rows=[];
  for(let y=0;y<h;y++){let n=0,xsum=0;
   for(let x=0;x<strip.width;x++){const i=(y*strip.width+x)*4,[r,g,b]=strip.data.subarray(i,i+3);
    if(green?r<105&&g>200&&g-b>12:r>215&&g>225&&b>225){n++;xsum+=x}}
   if(n>=2&&n<w*.022)rows.push({y,n,xsum});
  }
  const bands=[];for(const row of rows){if(!bands.length||row.y>bands.at(-1).at(-1).y+1)bands.push([]);bands.at(-1).push(row)}
  for(const band of bands){if(band.length<w*.004||band.length>w*.017)continue;
   for(const row of band){count+=row.n;xs+=row.xsum;ys+=row.y*row.n}return {x:xs/count,y:ys/count}}
 }
 const a=center(false),b=center(true);
 return a&&b&&Math.abs(a.x-b.x)<w*.009&&b.y-a.y>w*.032&&b.y-a.y<w*.09?{x:a.x,y:a.y,step:b.y-a.y}:null;
}
async function readRouteStrip(d,im,addressesOnly=false){
 if(!addressesOnly&&d.w/d.h<3.1)return false;
 const marker=routeMarkers(im);if(!marker)return false;
 const choices=samples.filter(s=>s.ride).map(ref=>{
  const src=loadedImages.get(ref.src),anchor=routeMarkers(src),measured=marker.step/anchor.step,widthScale=d.w/ref.w;
  const scale=Math.abs(widthScale/measured-1)<.025?widthScale:measured;
  return {ref,src,anchor,scale,error:Math.abs(marker.x-anchor.x*scale)};
 }).sort((a,b)=>a.error-b.error);
 const {ref,src,anchor,scale}=choices[0],dx=marker.x-scale*anchor.x,dy=marker.y-scale*anchor.y;
 const rect=p=>({x:Math.round(p.x*scale+dx),y:Math.round(p.y*scale+dy),w:Math.max(1,Math.round(p.w*scale)),h:Math.max(1,Math.round(p.h*scale))});
 const norm=makeCanvas(d.w,d.h);norm.getContext('2d').drawImage(src,dx,dy,ref.w*scale,ref.h*scale);
 const groups=[],fields=[];
 function addressMask(group,source=im){
  const first=group.parts[0],region=rect({x:first.x-5,y:Math.min(...group.parts.map(p=>p.y))-6,w:ref.w*.77-first.x,h:Math.max(...group.parts.map(p=>p.y+p.h))-Math.min(...group.parts.map(p=>p.y))+12});
  const data=ticketRegion(source,region),mask=makeCanvas(region.w,region.h),ctx=mask.getContext('2d');let l=region.w,r=-1,t=region.h,b=-1;
  for(let x=0;x<region.w;x++){
   const bg=data.data[x*4];for(let y=0;y<region.h;y++){
    const i=(y*region.w+x)*4,ink=Math.max(0,Math.min(1,(data.data[i]-bg)/(245-bg)));
    if(ink>.34){l=Math.min(x,l);r=Math.max(x,r);t=Math.min(t,y);b=Math.max(b,y)}
    data.data[i]=data.data[i+1]=data.data[i+2]=Math.round(255*(1-ink));data.data[i+3]=255;
   }}
  if(r<l)return null;ctx.putImageData(data,0,0);return {mask,l,r,t,b,region,data};
 }
 for(const group of ref.ticketGroups.slice(0,addressesOnly?2:4)){
  const key=group.parts[0].key,parts=[];
  const add=(p,box,value,locked=p.locked)=>{const part={...p,...box,original:value,locked};parts.push(part);if(!locked)fields.push(prepare(part,d))};
  if(key==='start'||key==='end'){
   const sample=addressMask(group);if(!sample)continue;
   const {l,r,t,b,mask,data,region}=sample;
   const refMask=addressMask(group,norm);if(!refMask)continue;
   const original={x:refMask.region.x+refMask.l,y:refMask.region.y+refMask.t,w:refMask.r-refMask.l+1,h:refMask.b-refMask.t+1};
   const bounds={x:region.x+l,y:region.y+t,w:r-l+1,h:b-t+1};
   const actual=ticketRegion(im,bounds,original.w,original.h),expected=ticketRegion(norm,original);
   let error=0,ink=0;for(let i=0;i<actual.data.length;i+=4){const a=actual.data[i]>130,b=expected.data[i]>130;if(a||b)ink++;if(a!==b)error++}
   const tilesMatch=()=>{const step=Math.max(5,Math.round(12*scale));for(let left=0;left<original.w;left+=step){
    let n=0,delta=0;for(let y=0;y<original.h;y++)for(let x=left;x<Math.min(left+step,original.w);x++){const i=(y*original.w+x)*4,a=actual.data[i]>130,b=expected.data[i]>130;if(a||b)n++;if(a!==b)delta++}
    if(n>step&&delta/n>.42)return false;
   }return true};
   if(Math.abs(bounds.w-original.w)<=3*scale&&error/Math.max(1,ink)<.26&&tilesMatch()){
    for(const p of group.parts){const box=rect(p);box.x+=bounds.x-original.x;box.y+=bounds.y-original.y;add(p,box,p.original)}
   }else{
    const read=await readBodyValue(mask,{x:l,y:t,w:r-l+1,h:b-t+1,bg:'#fff'});
    if(read){
     const city=/^(.{2,6}?市)[,，、·•.。’”\s]*(.+)$/.exec(read.text);
     if(city){
      let left=-1,top=b,bottom=t;
      for(let x=l;x<=l+bounds.w*.45;x++){
       let hasInk=false;
       for(let y=t;y<=b;y++)if(data.data[(y*region.w+x)*4]<130){hasInk=true;top=Math.min(top,y);bottom=Math.max(bottom,y)}
       if(hasInk&&left<0)left=x;
       if(!hasInk&&left>=0){
        const mid=(top+bottom)/2;
        if(x-left<bounds.h*.3&&bottom-top+1<bounds.h*.3&&mid>t+bounds.h*.28&&mid<t+bounds.h*.7){read.text=city[1]+' · '+city[2];break}
        left=-1;top=b;bottom=t;
       }
      }
     }
     const tokens=read.text.match(/[0-9]+|[A-Za-z]+|[-－–—()]|[^0-9A-Za-z－–—()\-]+/g)||[];
     const face=s=>/^[0-9A-Za-z]+$/.test(s)?'sfSemi':'pfSemi';
     const widths=tokens.map(s=>{metricCtx.font=canvasFont(face(s));return metricCtx.measureText(s).width}),sum=widths.reduce((a,b)=>a+b,0);
     let start=l,advance=0;tokens.forEach((s,i)=>{advance+=widths[i];let end=r+1;
      if(i+1<tokens.length){const guess=l+advance/sum*bounds.w;let best=Infinity;
       for(let x=Math.max(start+1,Math.floor(guess-6*scale));x<=Math.min(r,Math.ceil(guess+6*scale));x++){let cost=Math.abs(x-guess)*.5;for(let y=t;y<=b;y++)cost+=(255-data.data[(y*region.w+x)*4])/255;if(cost<best){end=x;best=cost}}}
      let left=end,right=start-1,top=b,bot=t;
      for(let x=start;x<end;x++)for(let y=t;y<=b;y++)if(data.data[(y*region.w+x)*4]<170){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bot=Math.max(bot,y)}
      if(right>=left)add({...group.parts[0],key:i?key+'Part'+i:key,role:group.parts[0].role+(tokens.length>1?' · '+s:''),font:face(s)}, {x:region.x+left,y:region.y+top,w:right-left+1,h:bot-top+1},s,false);start=end;
     });
    }
   }
  }else{
   for(const p of group.parts){
    const box=rect(p);if(box.y<0||box.y+box.h>d.h||box.x<0||box.x+box.w>d.w)continue;
    if(p.vectorDivider){add(p,box,p.original,true);continue}
    const a=ticketRegion(im,box),b=ticketRegion(norm,box);
    const threshold=key==='rCurrency'?145:85;
    let best=null;const margin=Math.max(2,Math.ceil(scale*2)),outer=ticketRegion(im,{x:box.x-margin,y:box.y-margin,w:box.w+2*margin,h:box.h+2*margin});
    for(let oy=-margin;oy<=margin;oy++)for(let ox=-margin;ox<=margin;ox++){
     let diff=0,ink=0;
     for(let y=0;y<box.h;y++)for(let x=0;x<box.w;x++){
      const one=outer.data[((y+margin+oy)*outer.width+x+margin+ox)*4]>threshold,two=b.data[(y*box.w+x)*4]>threshold;
      if(one||two)ink++;if(one!==two)diff++;
     }
     const score=diff/Math.max(1,ink)+.004*(Math.abs(ox)+Math.abs(oy));
     if(ink&&(!best||score<best.score))best={score,ox,oy};
    }
    if(best&&best.score<.27){add(p,{...box,x:box.x+best.ox,y:box.y+best.oy},p.original);continue}
    const pad=Math.max(2,Math.round(scale*2)),c=makeCanvas(box.w+2*pad,box.h+2*pad),ct=c.getContext('2d');ct.fillStyle='white';ct.fillRect(0,0,c.width,c.height);
    for(let i=0;i<a.data.length;i+=4){const v=255-Math.min(255,Math.max(0,(a.data[i]-15)*(key==='rCurrency'?1.1:1.7)));a.data[i]=a.data[i+1]=a.data[i+2]=v}
    ct.putImageData(a,pad,pad);const read=await readBodyValue(c,{x:pad,y:pad,w:box.w,h:box.h,bg:'#fff'},/^[0-9.:]+$/.test(p.original)?'0123456789.:':'');
    add(p,box,read?.text||'',!read);
   }
  }
  if(parts.length)groups.push({...group,parts});
 }
 if(addressesOnly){for(const group of groups){
  const key=group.parts[0].key;if(key!=='start'&&key!=='end')continue;
  const pos=d.ticketGroups.findIndex(g=>g.parts[0]?.key===key);if(pos<0)continue;
  const old=new Set(d.ticketGroups[pos].parts.map(p=>p.key)),at=d.fields.findIndex(f=>old.has(f.key));
  d.fields=d.fields.filter(f=>!old.has(f.key));d.fields.splice(Math.max(0,at),0,...fields.filter(f=>group.parts.some(p=>p.key===f.key)));d.ticketGroups[pos]=group;
 }return true}
 if(!fields.some(f=>f.key==='start'||f.key==='end')||!fields.some(f=>f.key==='rTime'||f.key==='rFare'))return false;
 Object.assign(d,{ride:true,shortRide:true,app:ref.app,layout:'行程卡横条',theme:'浅色',evidence:'路线标记与行程字段匹配',ticketGroups:groups,fields});return true;
}

// When the poster, banner or top safe area changes height, register each
// ticket line by its own OCR box, then reuse the ordinary glyph layout engine.
async function readLocatedTicket(d,im,lines){
 const text=lines.map(l=>l.text).join('\n');
 if(!/身份证件?入场|身份证入场/.test(text)||!/演出开始|票夹|生成纪念票|场馆周边/.test(text))return false;
 const refs=samples.filter(s=>s.app==='猫眼'),groupList=[],fieldList=[];
 for(const raw of lines){
  let l=raw;
  // A seat pictogram can be returned as one extra OCR word after 座.
  const last=raw.words.findIndex(w=>w.text==='座');
  if(last>=0&&last===raw.words.length-2){
   const words=raw.words.slice(0,last+1);
   l={...raw,...union(words),words,text:words.map(w=>w.text).join('')};
  }
  let index,values,ref;
  if(l.confidence<45)continue;
  const seat=l.text.match(/^(\d+区|内场[一二三四五六七八九十\d]+区)(看台|内场)(\d{1,3})排(\d{1,3})座$/);
  const date=l.text.match(/^(\d{4})-(\d{2})-(\d{2})(周[一二三四五六日天])((?:[01]\d|2[0-3]):[0-5]\d)$/);
  const price=l.text.match(/^(\d{2,6})元$/);
  if(seat){
   const numeric=/^\d/.test(seat[1]);ref=refs.find(s=>s.ticketGroups[2].parts.some(p=>p.key===(numeric?'zoneNumber':'zone'))&&s.layout!=='网页票品详情');
   index=2;values={zone:seat[1],zoneNumber:seat[1].slice(0,-1),zoneUnit:'区',seatArea:seat[2],seatRow:seat[3],rowUnit:'排',seatNo:seat[4],seatUnit:'座'};
  }else if(date&&validDay(date.slice(1,4).join(''))){
   index=4;ref=refs.find(s=>s.layout==='胶囊导航票夹');
   values={showYear:date[1],showMonth:date[2],showDay:date[3],weekday:date[4],showTime:date[5]};
  }else if(price&&l.y>d.h*.40&&l.y<d.h*.87){
   index=3;ref=refs.find(s=>s.layout==='胶囊导航票夹');values={price:price[1]};
  }else continue;
  if(!ref||groupList.some(g=>g.index===index))continue;
  const group=ref.ticketGroups[index],src=loadedImages.get(ref.src),box=union(group.parts.filter(p=>p.key!=='seatIcon'));
  const ink=index===4?null:readInkLine(im,l,l.text,'ticket');
  const line=ink?.field||l;
  const k=line.h/box.h;if(!src||k<.25||k>3.5)continue;
  const transform=p=>({x:Math.round(l.x+(p.x-box.x)*k),y:Math.round(l.y+(p.y-box.y)*k),w:Math.max(1,Math.round(p.w*k)),h:Math.max(1,Math.round(p.h*k))});
  const parsed=await readTicketGroup(ref,src,im,group,transform,k,k,null,{line,values});if(!parsed)continue;
  groupList.push({...parsed,index});for(const p of parsed.parts)if(!p.locked)fieldList.push(prepare(p,d));
 }
 if(!groupList.length)return false;
 Object.assign(d,{app:'猫眼',layout:'电子票夹 · 按行识别',fields:fieldList,ticketGroups:groupList,theme:'浅色',ocrRead:true,evidence:'票面正文与字形匹配'});
 return true;
}

// A ticket number occupies one horizontal ink run per digit. Chinese characters
// can occupy several; choose their boundaries using the width of the reference
// glyphs and the group of words actually read on this line.
function fitLocatedSeat(parts,values,runs,bounds,k){
 if(runs.length>80)return null;
 let states=new Map([[0,{cost:0,boxes:[]}]]);
 for(const p of parts){
  const value=values[p.key],numeric=/^\d+$/.test(value),next=new Map();
  const model=p.font||'pfSemi';
  const want=p.w*k*measure(model,value).w/measure(model,p.original).w;
  for(const [start,state] of states){
   const count=numeric?value.length:1,max=numeric?count:Math.min(16,value.length*5);
   for(let n=count;n<=max&&start+n<=runs.length;n++){
    const end=start+n,box=bounds(runs.slice(start,end));
    const ratio=box.w/want,vertical=box.h/(p.h*k);
    if(ratio<.62||ratio>1.48||vertical<.63||vertical>1.45)continue;
    const cost=state.cost+Math.log(ratio)**2+Math.log(vertical)**2;
    if(!next.has(end)||cost<next.get(end).cost)next.set(end,{cost,boxes:[...state.boxes,box]});
   }
  }
  states=next;
 }
 const best=states.get(runs.length);
 if(!best||best.cost/parts.length>.075)return null;
 return parts.map((p,i)=>({...p,...best.boxes[i],original:values[p.key]}));
}
