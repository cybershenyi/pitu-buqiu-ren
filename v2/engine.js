// All layout measurements use source-image pixels. Canvas zoom is view-only.
const metricCanvas=document.createElement('canvas'), metricCtx=metricCanvas.getContext('2d');
const inkCache=new Map(), loadedImages=new Map();
function makeCanvas(w,h){const c=document.createElement('canvas');c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c}
function fontWeight(id){return faces.find(face=>face.id===id)?.weight||400}
function canvasFont(id){return fontWeight(id)+' 100px '+fontFamily({font:id})}
function fontFamily(f,declared=false){
 const stack=declaredFontFamily(f);
 if(!declared&&typeof localMissingFaces!=='undefined'&&localMissingFaces.has(stack.split(',')[0]))return 'system-ui,sans-serif';
 return stack;
}
function declaredFontFamily(f){if(f.font==='sfRounded700')return 'sfRounded700,ui-rounded,system-ui,sans-serif';if(/^sfRounded[0-9]+$/.test(f.font))return 'ui-rounded,system-ui,sans-serif';if(isOppoFace(f.font))return 'glyphOppo,pf,sans-serif';return f.font==='system'?'"PingFang SC",sans-serif':f.font+({sfSemi:',pfSemi,localPfSemi',pfMedium:',localPfMedium',pfSemi:',localPfSemi'}[f.font]||'')+',pf,"PingFang SC",sans-serif'}
const metricStore=new Map();
function missingFontNames(ids){
 return [...new Set((ids||[]).map(id=>{
  const primary=fontFamily({font:id},true).split(',')[0];
  const names=typeof localProductFontNames==='undefined'?null:localProductFontNames[primary]?.names;
  const face=faces.find(face=>face.id===id);
  return names?.at(-1)||[face?.family,face?.style].filter(Boolean).join(' ')||id;
 }))];
}
async function ensureTrainingFonts(d,fields){
 await window.loadLocalProductFonts?.();
 const ids=new Set(fields.flatMap(f=>[f.font,f.refFont,f.latinFont,...(Array.isArray(f.charFonts)?f.charFonts:[])]).filter(Boolean));
 const failed=[];
 await Promise.all([...ids].map(async id=>{
  if(id==='system'||/^sfRounded(500|600|650)$/.test(id))return;
  try{
   if(typeof resolveLocalRenderFont==='function'){
    const samples=fields.filter(f=>[f.font,f.refFont,f.latinFont,...(Array.isArray(f.charFonts)?f.charFonts:[])].includes(id)).map(f=>fieldFontSample(f,f.original||f.value)||'0123456789').join('');
    if(await resolveLocalRenderFont(id,samples||'0123456789')==='fallback')failed.push(id);
    return;
   }
   const loaded=await document.fonts.load(canvasFont(id),'0123456789:');
   const primary=fontFamily({font:id}).split(',')[0];
   if(!loaded.some(face=>face.family.replace(/['"]/g,'')===primary))failed.push(id);
  }catch{failed.push(id)}
 }));
 metricStore.clear();inkMidpoints.clear();inkCache.clear();ocrGlyphs.clear();
 if(!window.__PITU_LOCAL_FONTS__&&ids.has('sfText')&&!failed.includes('sfText')){
  const width=id=>{metricCtx.font=canvasFont(id);return metricCtx.measureText('0123456789:').width};
  if(Math.abs(width('sfText')-width('pf'))<.01)failed.push('sfText');
 }
 d.missingFonts=failed;
 if(failed.length)msg(window.__PITU_LOCAL_FONTS__
  ?'缺少本机字体。已使用替代字体显示，请自行下载并安装 '+missingFontNames(failed).join('、')
  :'字体未加载，已保留训练字段 · '+failed.join('、'));
}
function measure(font,text){const id=font+'|'+text;if(metricStore.has(id))return metricStore.get(id);metricCtx.font=canvasFont(font);const m=metricCtx.measureText(text);
 const r={w:m.actualBoundingBoxLeft+m.actualBoundingBoxRight||m.width||1,h:m.actualBoundingBoxAscent+m.actualBoundingBoxDescent||1,left:m.actualBoundingBoxLeft,asc:m.actualBoundingBoxAscent};metricStore.set(id,r);return r}
function prepare(f,d){const tune=f.key==='amount'?weights[d.hash]||{}:{};const font=deviceFace(d,f)||(f.key==='order'?weights[d.hash]?.orderFont:null)||tune.font||(f.key==='amount'?(d.app==='支付宝'?'aliBill':'wcMedium'):(d.app==='支付宝'?'sfDisplay':'sfText'));
 const m=measure(font,f.key==='md'?'01':f.original);const cap=f.key==='md'&&d.dateParts?d.dateParts[2].h:f.h;
 const em=f.designPx?f.designPx*d.w/1239:Math.round(100*cap/m.h*10)/10;
 const sample=sampledGray(f.color,d,f);
 return {...f,...clockSource({...f,font},d),value:f.original,font,refFont:font,px:em,basePx:em,dx:0,dy:0,edge:tune.edge??f.edge??0,baseEdge:tune.edge??f.edge??0,edgeX:tune.ox??f.edgeX??0,edgeY:tune.oy??f.edgeY??0,refColor:sample.hex,color:sample.hex,sampleNote:sample.note,tracking:f.baseTracking??0,aa:"smooth"};
}
function changed(f){return !!f.charFonts||f.textAlign?.startsWith('justify-')||f.value!==f.original||f.px!==f.basePx||f.font!==f.refFont||f.dx!==0||f.dy!==0||f.color!==f.refColor||f.edge!==f.baseEdge||f.tracking!==(f.baseTracking??0)||f.aa!=='smooth'||Boolean(f.clock&&f.centeredColon!==f.clock.centered||f.stableNumericRow&&f.centeredColon)}
// Preserve the original whole-run shaping at zero tracking. For spaced runs,
 // measure prefix advances so the positions retain the font's pair kerning.
// Only the unedited comparison layer has a one-to-one mapping to source ink.
// Keep the font outlines and size. Never carry those positions to a replacement.
const comparisonCache=new WeakMap();
// WebKit's text metrics may include side bearings outside the visible strokes.
const inkMidpoints=new Map();
function glyphMidpoint(font,text,sx){
 const scale=Math.max(1,Math.min(4,sx*4));
 const id=font+'|'+text+'|'+scale;
 if(inkMidpoints.has(id))return inkMidpoints.get(id);
 const size=Math.ceil(200*scale),c=makeCanvas(size,size),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.scale(scale,scale);ctx.font=canvasFont(font);
 ctx.fillText(text,40,140);
 const a=ctx.getImageData(0,0,size,size).data;
 let left=size,right=-1,top=size,bottom=-1;
 for(let i=3;i<a.length;i+=4){
  if(a[i]<128)continue;
  const j=i>>2,x=j%size,y=Math.floor(j/size);
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 const m=measure(font,text);
 const point=right<left?{x:m.w/2-m.left,y:m.h/2-m.asc}:{x:(left+right+1)/(2*scale)-40,y:(top+bottom+1)/(2*scale)-140};
 if(inkMidpoints.size>=4096)inkMidpoints.clear();
 inkMidpoints.set(id,point);
 return point;
}
function comparisonCenters(im,p,f){
 if(!im||!p.s||/[\r\n]/.test(p.s)||![f.bg,f.color].every(c=>/^#[0-9a-f]{6}$/i.test(c)))return null;
 const x=Math.round(p.x),y=Math.round(p.y),w=Math.round(p.w),h=Math.round(p.h);
 if(w<1||h<1||w*h>2000000||x<0||y<0||x+w>im.width||y+h>im.height)return null;
 let cache=comparisonCache.get(im);
 if(!cache)comparisonCache.set(im,cache=new Map());
 const key=[x,y,w,h,p.s,f.bg,f.color].join('|');
 if(cache.has(key))return cache.get(key);
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
 const bg=rgb(f.bg),v=rgb(f.color).map((n,i)=>n-bg[i]),norm=v.reduce((n,a)=>n+a*a,0);
 if(norm<400)return null;
 const ctx=makeCanvas(w,h).getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,x,y,w,h,0,0,w,h);
 const data=ctx.getImageData(0,0,w,h).data,runs=[];
 for(let i=0;i<w;i++){
  let top=h,bottom=-1;
  for(let j=i*4;j<data.length;j+=4*w){
   if((data[j]-bg[0])*v[0]+(data[j+1]-bg[1])*v[1]+(data[j+2]-bg[2])*v[2]<norm*.5)continue;
   const row=Math.floor(j/(4*w));top=Math.min(top,row);bottom=row;
  }
  if(bottom<0)continue;
  const last=runs.at(-1);
  if(last?.end===i){
   last.end++;last.top=Math.min(last.top,top);last.bottom=Math.max(last.bottom,bottom);
  }else runs.push({start:i,end:i+1,top,bottom});
 }
 const chars=Array.from(p.s).filter(ch=>ch.trim());
 // A gap between radicals is not necessarily a character boundary.
 if(/^\p{Script=Han}+$/u.test(p.s)&&runs.length>chars.length&&w/chars.length>h*.65){
  const pitch=w/chars.length,cells=[];
  for(const r of runs){
   const slot=Math.floor((r.start+r.end)/2/pitch);
   if(r.start<slot*pitch-.18*pitch||r.end>(slot+1.18)*pitch){cells.length=0;break}
   const prev=cells[slot];
   cells[slot]=prev?{start:prev.start,end:r.end,top:Math.min(prev.top,r.top),bottom:Math.max(prev.bottom,r.bottom)}:r;
  }
  if(cells.filter(Boolean).length===chars.length)runs.splice(0,runs.length,...cells);
 }
 const plausible=chars.length&&runs.length===chars.length&&chars.every((ch,i)=>{
  const run=runs[i],width=run.end-run.start;
  if(/[：:]/.test(ch))return width<h*.45;
  if(/\p{Script=Han}/u.test(ch))return width>h*.36;
  return true;
 });
 const centers=plausible?runs.map(r=>[(r.start+r.end)/2,(r.top+r.bottom+1)/2]):null;
 cache.set(key,centers);
 return centers;
}
// Preserve the unchanged prefix. Position new characters by their font advances,
// using a single estimate of tracking from the original run, never the new length.
function editedRun(font,original,value,centers,scale,asc){
 metricCtx.font=canvasFont(font);
 const advance=ch=>metricCtx.measureText(ch).width;
 const pen=Array.from(original,(ch,i)=>centers[i][0]/scale-glyphMidpoint(font,ch,scale).x);
 const gaps=pen.slice(1).map((x,i)=>x-pen[i]-advance(original[i])).sort((a,b)=>a-b);
 const spacing=Math.max(-5,Math.min(15,gaps[Math.floor(gaps.length/2)]||0));
 let stable=true,x=pen[0],right=0;
 const items=Array.from(value,(text,i)=>{
  stable=stable&&original[i]===text;
  const mid=glyphMidpoint(font,text,scale);
  if(stable)x=pen[i];
  const m=metricCtx.measureText(text);
  const item={text,x,y:stable?centers[i][1]/scale-mid.y:asc};
  right=Math.max(right,x+m.actualBoundingBoxRight);
  x+=m.width+spacing;
  return item;
 });
 return {items,width:right*scale};
}
function timestampRun(f,value,centers,scale){
 const original=Array.from(f.original.replace(/\s/g,''));
 const chars=Array.from(value.replace(/\s/g,''));
 metricCtx.font=canvasFont(f.font);
 let right=0,previousSourceRight=0;
 const items=chars.map((text,i)=>{
  const source=measure(f.font,original[i]),target=measure(f.font,text);
  const midpoint=glyphMidpoint(f.font,original[i],scale);
  const sourceLeft=centers[i][0]/scale-midpoint.x-source.left;
  const gap=i?Math.max(0,sourceLeft-previousSourceRight):0;
  const x=right+gap+target.left;
  const y=centers[i][1]/scale-midpoint.y;
  right+=gap+target.w;
  previousSourceRight=sourceLeft+source.w;
  return {text,x,y};
 });
 return {items,width:right*scale};
}
function trackedRun(f,value,sx,metric,splitGlyphs=false,trainedStarts=null){
 if((!f.tracking&&!splitGlyphs&&!trainedStarts)||Array.from(value).length<2)
  return {width:metric.w*sx,items:[{text:value,x:metric.left}]};
 metricCtx.font=canvasFont(f.font);
 const items=[];let prefix='',left=Infinity,right=-Infinity;
 const gap=f.tracking/sx;
 for(const char of value){
  prefix+=char;
  const m=metricCtx.measureText(char);
  const i=items.length,inkStart=trainedStarts?.[i];
  const x=inkStart==null?metricCtx.measureText(prefix).width-m.width+i*gap:
   (inkStart*f.px/f.basePx+i*(f.tracking-(f.baseTracking||0)))/sx+m.actualBoundingBoxLeft;
  if(!trainedStarts||inkStart!=null){
   left=Math.min(left,x-m.actualBoundingBoxLeft);
   right=Math.max(right,x+m.actualBoundingBoxRight);
  }
  items.push({text:char,x});
 }
 for(const item of items)item.x-=left;
 return {width:(right-left)*sx,items};
}
function applyEdgeProfile(ctx,w,h,mode){
 if(mode==='smooth')return;
 const data=ctx.getImageData(0,0,w,h);
 for(let i=3;i<data.data.length;i+=4){
  const alpha=data.data[i]/255;
  if(alpha===0||alpha===1)continue;
  const coverage=mode==='none'?(alpha>=.5?1:0):mode==='strong'?1-(1-alpha)**1.65:alpha*alpha*(3-2*alpha);
  data.data[i]=Math.round(coverage*255);
 }
 ctx.putImageData(data,0,0);
}
// Average coverage once at the output pixel grid.
function smoothGlyph(hi,ctx,w,h,s,color){
 const source=hi.getContext('2d'),rowsPerStrip=32;
 const mask=ctx.createImageData(w,h);
 for(let top=0;top<h;top+=rowsPerStrip){
  const rows=Math.min(rowsPerStrip,h-top);
  const rgba=source.getImageData(0,top*s,w*s,rows*s).data;
  for(let y=0;y<rows;y++){
   for(let x=0;x<w;x++){
    let sum=0;
    for(let j=0;j<s;j++){
     let i=((y*s+j)*w*s+x*s)*4+3;
     for(let k=0;k<s;k++,i+=4)sum+=rgba[i];
    }
    mask.data[((top+y)*w+x)*4+3]=Math.round(sum/(s*s));
   }
  }
 }
 ctx.putImageData(mask,0,0);ctx.globalCompositeOperation='source-in';ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
 ctx.globalCompositeOperation='source-over';
}
function styledParagraph(f,p,value,color,sx){
 const sy=sx;
 const justify=f.textAlign?.startsWith('justify-'),limit=justify?p.w/sx:Infinity,lines=[];
 let line=[],width=0,index=0,asc=1,desc=0;
 function flush(){lines.push({line,width});line=[];width=0}
 for(const ch of value){
  const font=canvasFont(f.charFonts?.[index]||f.font);index+=ch.length;metricCtx.font=font;
  const metrics=metricCtx.measureText(ch),advance=metrics.width+f.tracking/sx;
  if(ch==='\n'){flush();continue}
  if(justify&&line.length&&width+advance>limit)flush();
  line.push({ch,font,advance});width+=advance;asc=Math.max(asc,metrics.actualBoundingBoxAscent);desc=Math.max(desc,metrics.actualBoundingBoxDescent);
 }
 flush();const step=Math.max(asc+desc,116),w=justify?p.w:Math.max(1,...lines.map(l=>l.width*sx)),h=(step*(lines.length-1)+asc+desc)*sy;
 const c=makeCanvas(Math.ceil(w)+6,Math.ceil(h)+6),t=c.getContext('2d');t.translate(3,3);t.scale(sx,sx);t.fillStyle=color;
 lines.forEach((row,i)=>{const last=i===lines.length-1,space=justify?Math.max(0,limit-row.width):0,gap=!last&&row.line.length>1?space/(row.line.length-1):0;
 let x=last&&justify?(f.textAlign==='justify-right'?space:f.textAlign==='justify-center'?space/2:0):0;
 for(const g of row.line){t.font=g.font;t.fillText(g.ch,x,asc+i*step);x+=g.advance+gap}
 });return {c,w,h};
}
function raster(f,p,val,color,dateFit=null,phaseX=0,phaseY=0){
 const calibratedRuns=f.dashRuns||f.phoneRuns;
 if(calibratedRuns && f.font===f.refFont && !f.charFonts?.some(Boolean) && !f.tracking && !f.edge && !f.textAlign?.startsWith('justify-')){
  const pattern=/^(\d+)([-–])(\d+)(\*+)(\d+)$/;
  const segments=text=>f.dashRuns ? text.split(/([-–])/) : text.match(pattern)?.slice(1);
  const current=segments(val),original=segments(p.s);
  if(current?.length===calibratedRuns.length&&original?.length===calibratedRuns.length){
   const ratio=f.px/f.basePx, pieces=[];
   let delta=0;
   for(const [i,box] of calibratedRuns.entries()){
    const x=box.x*ratio+delta,y=box.y*ratio;
    if(f.dashRuns ? i%2===1 : i===1){pieces.push({x,y,w:box.w*ratio,h:box.h*ratio,box});continue}
    const part=raster({...f,phoneRuns:null,dashRuns:null},{...box,s:original[i]},current[i],color);
    pieces.push({x,y,...part});
    if(current[i]!==original[i])delta+=part.w-box.w*ratio;
   }
   const w=Math.max(p.w*ratio+delta,...pieces.map(v=>v.x+v.w)),h=Math.max(p.h*ratio,...pieces.map(v=>v.y+v.h));
   const c=makeCanvas(w+6,h+6),ctx=c.getContext('2d');ctx.fillStyle=color;
   for(const piece of pieces){
    if(piece.c)ctx.drawImage(piece.c,piece.x,piece.y);
    else if(piece.box.coverage){
     const {w,h,coverage}=piece.box,mask=makeCanvas(w,h),m=mask.getContext('2d');
     m.fillStyle=color;
     coverage.forEach((alpha,index)=>{m.globalAlpha=alpha/255;m.fillRect(index%w,Math.floor(index/w),1,1)});
     ctx.drawImage(mask,3+piece.x,3+piece.y,piece.w,piece.h);
    }else ctx.fillRect(3+piece.x,3+piece.y,piece.w,piece.h);
   }
   return {c,w,h,sampled:pieces.filter(piece=>piece.box?.coverage)};
  }
 }
 const ref=measure(f.refFont,p.s),m=measure(f.font,val),ratio=f.px/f.basePx;
 // Shape at one uniform size, regardless of the old selection width.
 const sy=(dateFit?dateFit.sy:f.basePx/100)*ratio,sx=sy;
 if(f.charFonts?.some(Boolean)||f.textAlign?.startsWith('justify-'))return styledParagraph(f,p,val,color,sx);
 const alignClockColon=Boolean(f.clock&&typeof f.centeredColon==='boolean'&&/^\d{1,2}:\d{2}(?::\d{2})?$/.test(val));
 const trainedStarts=f.font===f.refFont&&p.s===f.original&&f.trainedGlyphStarts&&
  val===p.s?f.trainedGlyphStarts:null;
 const centers=f.comparisonCenters;
 const stable=f.preserveGlyphSlots&&centers;
 const originalChars=stable?Array.from(p.s).filter(ch=>ch.trim()):null;
 const run=f.timestampSourceGaps&&centers&&fullPaymentParts(val)?timestampRun(f,val,centers,sx):centers&&!stable&&val!==p.s?editedRun(f.font,p.s,val,centers,sx,m.asc):centers?{width:p.w,items:Array.from(val).filter(ch=>ch.trim()).map((text,i)=>{
  const mid=glyphMidpoint(f.font,text,sx);
  const original=originalChars?.[i]||text;
  const originalMid=original===text?mid:glyphMidpoint(f.font,original,sx);
  const x=centers[i][0]/sx-mid.x;
  const y=centers[i][1]/sy-originalMid.y;
  if(!stable||original===text)return {text,x,y};
  const metrics=measure(f.font,text);
  return {text,x:Math.max(metrics.left,Math.min(x,p.w/sx-metrics.w+metrics.left)),y};
 })}:trackedRun(f.designTracking?{...f,tracking:f.tracking+f.designTracking*f.px/f.designPx}:f,val,sx,m,alignClockColon,trainedStarts),w=Math.max(.1,run.width),h=centers?Math.max(p.h,m.h*sy):Math.max(.1,m.h*sy);
 let colonBaseline=m.asc;
 if(alignClockColon){
  const digits=measure(f.font,val.replaceAll(':','')),colon=measure(f.font,':');
  const align=f.centeredColon?.5:1;
  colonBaseline=m.asc-digits.asc+digits.h*align+colon.asc-colon.h*align;
 }
 const trainedTops=trainedStarts&&f.trainedGlyphTops;
 const rowBaseline=f.stableNumericRow?ref.asc:m.asc;
 const baseline=(item,index)=>{
  if(f.stableNumericRow&&f.centeredColon&&item.text===':'){
   const digit=measure(f.font,'0');
   return (item.y??rowBaseline)-digit.asc+digit.h/2-glyphMidpoint(f.font,':',sx).y;
  }
  if(item.y!=null)return item.y;
  if(alignClockColon&&item.text===':')return colonBaseline;
  const y=trainedTops?.[index];
  if(y!=null)return y*ratio/sy+measure(f.font,item.text).asc;
  return alignClockColon&&item.text===':'?colonBaseline:rowBaseline;
 };
 const id=[f.sourceGlyphs&&sourceGlyphIds.get(f.sourceGlyphs),centers?.join(','),f.font,p.s,val,p.w,p.h,f.px,f.basePx,f.refFont,f.edge,f.tracking,f.aa,color,sx,sy,phaseX,phaseY,Boolean(dateFit),rowBaseline,f.preserveGlyphSlots,f.stableNumericRow&&f.centeredColon,alignClockColon?f.centeredColon:'font',trainedStarts?.join(','),trainedTops?.join(',')].join('|');
 let c=inkCache.get(id);
 if(!c){
  const pad=3,cw=Math.ceil(w)+pad*2,ch=Math.ceil(h)+pad*2,s=Math.max(1,Math.floor(Math.min(4,8192/cw,4096/ch)));
  const hi=makeCanvas(cw*s,ch*s),t=hi.getContext('2d');
  t.scale(s,s);t.translate(pad+phaseX,pad+phaseY);t.scale(sx,sy);t.font=canvasFont(f.font);
  t.fillStyle=color;
  const sourceGlyph=(item,index)=>{
   const sample=f.sourceGlyphs?.[index];
   return sample?.digit===item.text&&!(f.centeredColon&&item.text===':')?sample:null;
  };
  run.items.forEach((item,index)=>{if(!sourceGlyph(item,index))t.fillText(item.text,item.x,baseline(item,index))});
  if(f.edge){
   t.lineJoin='round';t.lineWidth=Math.abs(f.edge)*2/Math.max(.01,(sx+sy)/2);
   t.strokeStyle=color;if(f.edge<0)t.globalCompositeOperation='destination-out';
   run.items.forEach((item,index)=>{if(!sourceGlyph(item,index))t.strokeText(item.text,item.x,baseline(item,index))});
  }
  c=makeCanvas(cw,ch);const ctx=c.getContext('2d');
  if(f.aa==='smooth')smoothGlyph(hi,ctx,cw,ch,s,color);
  else{ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(hi,0,0,cw,ch);applyEdgeProfile(ctx,cw,ch,f.aa)}
  if(f.sourceGlyphs){
   const mask=makeCanvas(cw,ch),mctx=mask.getContext('2d');
   run.items.forEach((item,index)=>{
    const sample=sourceGlyph(item,index);
    if(sample)mctx.drawImage(sample.c,pad+sample.x+phaseX,pad+phaseY-sample.topPadding);
   });
   mctx.globalCompositeOperation='source-in';mctx.fillStyle=color;mctx.fillRect(0,0,cw,ch);
   ctx.drawImage(mask,0,0);
  }
  inkCache.set(id,c);if(inkCache.size>100)inkCache.delete(inkCache.keys().next().value);
 }
 return {c,w,h};
}
function union(boxes){if(!boxes.length)return null;const x=Math.min(...boxes.map(p=>p.x)),y=Math.min(...boxes.map(p=>p.y));return {x,y,w:Math.max(...boxes.map(p=>p.x+p.w))-x,h:Math.max(...boxes.map(p=>p.y+p.h))-y}}
function dateTokens(d){const tokens=(d.dateParts||[]).map((p,i)=>({...p,k:i<2?'year':'md',locked:!/^\d+$/.test(p.s),slot:i===2?0:1}));const time=d.fields.find(f=>f.key==='time');
 if(time){const linked=tokens.length&&Math.abs(time.y-tokens[0].y)<time.h*.7;
  const pieces=time.clock?time.clock.parts:[{...time,s:time.original}];
  pieces.forEach((p,i)=>tokens.push({...p,k:'time',newRow:!linked&&i===0}));
 }return tokens}
// Fit one numeric type size and baseline to the entire observed date.
function dateDigitFit(d){
 const year=d.fields.find(f=>f.key==='year'),monthDay=d.fields.find(f=>f.key==='md');
 if(!year||!monthDay||!d.dateParts?.length)return null;
 if(!d.redrawAll&&!changed(year)&&!changed(monthDay))return null;
 const digits=d.dateParts.filter(p=>/^\d+$/.test(p.s));
 if(digits.length!==3)return null;
 const metrics=digits.map(p=>measure(year.refFont,p.s));
 const sy=digits.reduce((sum,p,i)=>sum+p.h*metrics[i].h,0)/
          metrics.reduce((sum,m)=>sum+m.h*m.h,0);
 const baseline=digits.reduce((sum,p,i)=>sum+p.y+metrics[i].asc*sy,0)/digits.length;
 return {sy,baseline};
}
function textAnchor(d,f){
 if(f.textAlign)return f.textAlign;
 if(f.key==='statusClock')return statusAnchor(d,f);
 if(f.defaultAlign)return f.defaultAlign;
 if(f.key==='amountCopy')return 'right';
 if(f.key==='amount'||(!f.transferHeading&&!f.receiptRow&&f.key.startsWith('body')&&Math.abs(f.x+f.w/2-d.w/2)<d.w*.025))return 'center';
 return 'left';
}
const digitSamples=new WeakMap();
function sourceDigits(im,run,verticalPadding=0){
 if(![run.bg,run.refColor||run.color].every(c=>/^#[0-9a-f]{6}$/i.test(c)))return null;
 let cache=digitSamples.get(im);
 if(!cache){cache=new Map();digitSamples.set(im,cache)}
 const id=[run.x,run.y,run.w,run.h,run.original,run.bg,run.refColor||run.color,verticalPadding].join('/');
 if(cache.has(id))return cache.get(id);
 const topPadding=Math.min(verticalPadding,Math.max(0,run.y));
 const bottomPadding=Math.min(verticalPadding,Math.max(0,im.height-run.y-run.h));
 const {data,width,height}=ticketRegion(im,{...run,y:run.y-topPadding,h:run.h+topPadding+bottomPadding});
 const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
 const bg=rgb(run.bg),fg=rgb(run.refColor||run.color);
 const channel=[0,1,2].sort((a,b)=>Math.abs(fg[b]-bg[b])-Math.abs(fg[a]-bg[a]))[0];
 const contrast=fg[channel]-bg[channel];
 if(Math.abs(contrast)<24)return null;
 const coverage=(x,y)=>(data[4*(y*width+x)+channel]-bg[channel])/contrast;
 const columns=[];
 for(let x=0;x<width;x++){
  let hit=false;
  for(let y=0;y<height&&!hit;y++)hit=coverage(x,y)>.45;
  if(hit){if(columns.at(-1)?.end===x)columns.at(-1).end++;else columns.push({x,end:x+1})}
 }
 if(verticalPadding&&/^\p{Script=Han}+$/u.test(run.original)&&columns.length>run.original.length){
  const pitch=width/run.original.length,cells=[];
  for(const r of columns){
   const slot=Math.floor((r.x+r.end)/2/pitch);
   if(r.x<(slot-.22)*pitch||r.end>(slot+1.22)*pitch){cells.length=0;break}
   if(cells[slot])cells[slot].end=r.end;
   else cells[slot]={...r};
  }
  if(cells.filter(Boolean).length===run.original.length)columns.splice(0,columns.length,...cells);
 }
 const samples=columns.length===run.original.length?columns.map(({x,end},i)=>{
  const left=Math.max(0,x-2,i?Math.ceil((columns[i-1].end+x)/2):0);
  const right=Math.min(width,end+2,columns[i+1]?Math.ceil((end+columns[i+1].x)/2):width);
  const w=right-left,c=makeCanvas(w,height),ctx=c.getContext('2d'),mask=ctx.createImageData(w,height);
  for(let y=0;y<height;y++)for(let j=0;j<w;j++)mask.data[4*(y*w+j)+3]=255*coverage(left+j,y);
  ctx.putImageData(mask,0,0);
  let top=height,bottom=-1;
  for(let y=0;y<height;y++)for(let j=x;j<end;j++)if(coverage(j,y)>.45){top=Math.min(top,y);bottom=Math.max(bottom,y)}
  return {digit:run.original[i],x:left,inkLeft:x,inkRight:end,w,c,top:top-topPadding,bottom:bottom-topPadding,topPadding,sourceX:run.x+left,sourceY:run.y-topPadding,bg:run.bg};
 }):null;
 cache.set(id,samples);return samples;
}
const sourceGlyphIds=new WeakMap();
let sourceGlyphSequence=0;
function xiaomiBillBody(d,f){
 return d.app==='支付宝'&&d.device==='小米'&&f.refFont==='packmiRegular400'&&
  /^(?:付款方式|支付方式|商品说明|收款方全称)(?: · |$)/.test(f.role)&&/^\p{Script=Han}+$/u.test(f.original);
}
function stableSourceGlyphs(im,p,f,sampleBody=false){
 const original=p.s.replace(/\s/g,'');
 if(!sampleBody&&!hasPaymentEditor(f)&&!(f.stableNumericRow&&f.key==='order'&&/^\d+$/.test(original)))return null;
 if(f.aa!=='smooth'||f.edge!==f.baseEdge)return null;
 const samples=sourceDigits(im,{...p,original,bg:f.bg,refColor:f.refColor},sampleBody?3:0);
 if(samples&&!sourceGlyphIds.has(samples))sourceGlyphIds.set(samples,++sourceGlyphSequence);
 return samples;
}
const timestampFallbackEdges=new WeakMap();
function timestampFallbackEdge(f,slots){
 if(timestampFallbackEdges.has(slots))return timestampFallbackEdges.get(slots);
 const density=(canvas,x,y,w,h)=>{
  const pixels=canvas.getContext('2d').getImageData(x,y,w,h).data;
  let ink=0;
  for(let i=3;i<pixels.length;i+=4)ink+=pixels[i]/255;
  return ink/(w*h);
 };
 const references=[...new Map(slots.filter(sample=>/^[0245689]$/.test(sample.digit)).map(sample=>[sample.digit,sample])).values()];
 const samples=references.map(sample=>({
  digit:sample.digit,
  ink:density(sample.c,sample.inkLeft-sample.x,sample.top+sample.topPadding,
   sample.inkRight-sample.inkLeft,sample.bottom-sample.top+1)
 }));
 let best=f.baseEdge,error=Infinity;
 if(samples.length>=3)for(const offset of [0,-.15,.15,-.3,.3,-.45,.45,-.6,.6]){
  const edge=f.baseEdge+offset;
  const differences=samples.flatMap(({digit,ink})=>{
   const glyph=renderedInk({...f,edge,color:'#000000'},digit);
   return glyph?[Math.abs(ink-density(glyph.c,glyph.l,glyph.u,glyph.w,glyph.h))]:[];
  }).sort((a,b)=>a-b);
  if(differences.length!==samples.length)continue;
  const score=differences[Math.floor(differences.length/2)]+Math.abs(offset)*.005;
  if(score<error){error=score;best=edge}
 }
 timestampFallbackEdges.set(slots,best);
 return best;
}
function timestampSampleRaster(im,d,p,f,value){
 if(!im||d.app!=='支付宝'||d.device!=='小米'||f.font!=='packmiRegular400'||
    ![fullPaymentKey,'bodyRideTime'].includes(f.key)||!fullPaymentParts(p.s)||!fullPaymentParts(value)||
    value===p.s||f.font!==f.refFont||f.px!==f.basePx||f.edge!==f.baseEdge||f.charFonts?.some(Boolean)||
    f.aa!=='smooth'||f.centeredColon||f.tracking!==(f.baseTracking??0)||f.textAlign?.startsWith('justify-'))return null;
 const slots=sourceDigits(im,{...p,original:p.s.replace(/\s/g,''),bg:f.bg,refColor:f.refColor},3);
 if(!slots)return null;
 const atlas=new Map(slots.map(sample=>[sample.digit,sample]));
 for(const peer of editableFields(d)){
  if(peer===f||![fullPaymentKey,'bodyRideTime'].includes(peer.key)||peer.refFont!==f.refFont||
     peer.h!==p.h||!fullPaymentParts(peer.original))continue;
  const samples=sourceDigits(im,{...peer,original:peer.original.replace(/\s/g,'')},3);
  for(const sample of samples||[])if(!atlas.has(sample.digit))atlas.set(sample.digit,sample);
 }
 let right=0;
 const glyphs=Array.from(value.replace(/\s/g,''),(char,i)=>{
  const slot=slots[i],source=char===slot.digit?slot:atlas.get(char);
  const x=i?right+slot.inkLeft-slots[i-1].inkRight:slot.inkLeft;
  const rendered=source?null:renderedInk({...f,edge:timestampFallbackEdge(f,slots),color:'#000000'},char);
  if(!source&&!rendered)return null;
  const scale=rendered?Math.min(f.px/200,p.h/rendered.h):1;
  const w=source?source.inkRight-source.inkLeft:rendered.w*scale;
  const h=source?p.h:rendered.h*scale;
  right=x+Math.ceil(w);
  return {source,rendered,x,w,h,scale,y:source?0:Math.max(0,Math.min(p.h-h,slot.bottom+1-h))};
 });
 if(glyphs.some(glyph=>!glyph))return null;
 const c=makeCanvas(right+6,p.h+6),ctx=c.getContext('2d');
 const sourceCopies=[];
 for(const {source,rendered,x,y,w,h,scale} of glyphs){
  if(source){
   const dx=x+source.x-source.inkLeft,dy=-source.topPadding;
   if(f.color===f.refColor&&source.bg===f.bg){
    sourceCopies.push({x:source.sourceX-p.x,y:source.sourceY-p.y,dx,dy,w:source.c.width,h:source.c.height});
   }
   ctx.drawImage(source.c,3+dx,3+dy);
  }
  else{
   // Keep the antialiased fringe around the measured ink at the same scale.
   const edge=2,padding=edge*scale;
   ctx.drawImage(rendered.c,rendered.l-edge,rendered.u-edge,rendered.w+2*edge,rendered.h+2*edge,
    3+x-padding,3+y-padding,w+2*padding,h+2*padding);
  }
 }
 ctx.globalCompositeOperation='source-in';ctx.fillStyle=f.color;ctx.fillRect(0,0,c.width,c.height);
 return {c,w:right,h:p.h,sampledTimestamp:true,sourceCopies};
}
// Reflow the local span around changed identifier characters. It is safe to
// redistribute whitespace here, but the original glyph proportions are fixed.
function linkedIdentifierRaster(im,p,f,value){
 if(!im||p.s.length!==value.length||!/[0-9]/.test(p.s)||!/^[-A-Za-z0-9]+$/.test(p.s)||
    !/^[-A-Za-z0-9]+$/.test(value)||f.font!==f.refFont||f.px!==f.basePx||
    f.edge!==f.baseEdge||f.charFonts?.some(Boolean)||f.glyphSpacing?.text===value||f.aa!=='smooth'||
    f.tracking!==(f.baseTracking??0)||f.textAlign?.startsWith('justify-'))return null;
 const samples=sourceDigits(im,{...p,original:p.s,bg:p.bg||f.bg,refColor:p.refColor||f.refColor});
 if(!samples)return null;
 const atlas=new Map(samples.map(sample=>[sample.digit,sample]));
 const changed=Array.from(value,(_,i)=>i).filter(i=>value[i]!==p.s[i]);
 if(!changed.length)return null;
 const widths=samples.map(slot=>slot.inkRight-slot.inkLeft);
 const glyphs=samples.map((slot,i)=>{
  const source=value[i]===slot.digit?slot:atlas.get(value[i]);
  if(source)return {source,w:source.inkRight-source.inkLeft,h:p.h,y:0};
  const rendered=renderedInk({...f,color:'#000000'},value[i]);
  if(!rendered)return null;
  const scale=Math.min(f.px/200,p.h/rendered.h);
  const h=rendered.h*scale;
  return {rendered,w:rendered.w*scale,h,y:Math.max(0,Math.min(p.h-h,slot.bottom+1-h))};
 });
 if(glyphs.some(glyph=>!glyph))return null;
 const oldGaps=samples.slice(1).map((g,i)=>g.inkLeft-samples[i].inkRight);
 const sortedGaps=oldGaps.slice().sort((a,b)=>a-b);
 const typical=Math.max(1,sortedGaps[Math.floor(sortedGaps.length/2)]??2);
 const pairs=new Map();
 for(const [i,gap] of oldGaps.entries()){
  const pair=p.s.slice(i,i+2);
  if(!pairs.has(pair))pairs.set(pair,[]);
  pairs.get(pair).push(gap);
 }
 const preferred=oldGaps.map((gap,i)=>{
  const pair=value.slice(i,i+2);
  if(pair===p.s.slice(i,i+2))return gap;
  const seen=pairs.get(pair);
  return seen?Math.round(seen.reduce((sum,n)=>sum+n,0)/seen.length):typical;
 });
 const minGap=Math.max(1,Math.floor(typical*.75));
 let start=Math.max(0,changed[0]-2),end=Math.min(samples.length-1,changed.at(-1)+2);
 let gaps,flex,delta,capacity;
 while(true){
  gaps=preferred.slice(start,end);
  flex=gaps.map(gap=>Math.max(0,gap-minGap));
  capacity=flex.reduce((sum,n)=>sum+n,0);
  const available=samples[end].inkRight-samples[start].inkLeft;
  const needed=glyphs.slice(start,end+1).reduce((sum,g)=>sum+Math.ceil(g.w),0)+gaps.reduce((sum,n)=>sum+n,0);
  delta=available-needed;
  if((delta>=-capacity&&delta<=gaps.length*Math.max(2,typical*.5))||(start===0&&end===samples.length-1))break;
  start=Math.max(0,start-1);end=Math.min(samples.length-1,end+1);
 }
 const adjustment=Math.max(delta,-capacity);
 const units=adjustment<0?capacity:gaps.length;
 let x=samples[start].inkLeft,weighted=0,applied=0;
 const glyphRects=glyphs.map((glyph,i)=>{
  if(i<start||i>end)return {x:samples[i].inkLeft,y:0,w:widths[i],h:p.h};
  const rect={x,y:glyph.y,w:glyph.w,h:glyph.h};
  x+=Math.ceil(glyph.w);
  if(i<end){
   const index=i-start;
   weighted+=adjustment<0?flex[index]:1;
   const next=Math.round(adjustment*weighted/units);
   x+=gaps[index]+next-applied;applied=next;
  }
  return rect;
 });
 const w=Math.max(p.w,x),c=makeCanvas(w+6,p.h+6),ctx=c.getContext('2d');
 for(const [i,glyph] of glyphs.entries()){
  const rect=glyphRects[i];
  if(glyph.source){
   const source=glyph.source;
   ctx.drawImage(source.c,source.inkLeft-source.x,0,glyph.w,p.h,rect.x+3,3,glyph.w,p.h);
  }else {
   const g=glyph.rendered;
   ctx.drawImage(g.c,g.l,g.u,g.w,g.h,rect.x+3,rect.y+3,rect.w,rect.h);
  }
 }
 ctx.globalCompositeOperation='source-in';ctx.fillStyle=f.color;ctx.fillRect(0,0,c.width,c.height);
 return {c,w,h:p.h,glyphRects,sourceIdentifier:true};
}
function sampledDigitRun(im,d,p,f,value){
 if(!im||f.addedText||f.font!==f.refFont||f.charFonts?.some(Boolean)||f.edge!==f.baseEdge||
    f.aa!=='smooth'||f.textAlign?.startsWith('justify-')||!p.s||!value||
    !/^[0-9A-Za-z\u3400-\u9fff.,:()/*+–-]+$/.test(p.s)||!/^[0-9A-Za-z\u3400-\u9fff.,:()/*+–-]+$/.test(value))return null;
 const amount=d.system==='iOS'&&(/金额/.test(f.role||'')||f.key==='amount')&&/^\d+$/.test(p.s);
 const trainedDate=d.layout==='信用卡消费明细'&&['postedDate','transactionDate'].includes(f.key);
 if(!amount&&((value===p.s&&!trainedDate&&!/^[0-9.,:/–-]+$/.test(p.s))||f.clock||f.phoneRuns||f.dashRuns))return null;
 const samples=sourceDigits(im,{...p,original:p.s,bg:p.bg||f.bg,refColor:p.refColor||p.color||f.refColor});
 if(!samples)return null;
 const atlas=new Map(samples.map(g=>[g.digit,g]));
 const group=d.ticketGroups?.find(g=>g.parts.some(r=>r.key===f.key));
 if(amount)for(const r of group?.parts||[]){
  if(r.key===f.key||r.font!==f.refFont||!/^\d+$/.test(r.original)||Math.abs(r.h-p.h)>2)continue;
  for(const g of sourceDigits(im,r)||[])if(!atlas.has(g.digit))atlas.set(g.digit,g);
 }
 if(!Array.from(value).every(ch=>atlas.has(ch)))return null;
 const ratio=f.px/f.basePx,scale=f.basePx/100,tracking=f.tracking-(f.baseTracking||0);
 metricCtx.font=canvasFont(f.font);
 const advance=s=>metricCtx.measureText(s).width*scale;
 const bearing=ch=>-metricCtx.measureText(ch).actualBoundingBoxLeft*scale;
 // Measure pen-to-pen distances on this line; preserve the local pair when it still matches.
 const pens=samples.map(g=>g.x-bearing(g.digit));
 const observed=new Map(),pairs=new Map();
 for(let i=0;i+1<samples.length;i++){
  const step=pens[i+1]-pens[i],ch=p.s[i];
  if(!observed.has(ch))observed.set(ch,[]);
  observed.get(ch).push(step);pairs.set(p.s.slice(i,i+2),step);
 }
 const gaps=samples.slice(1).map((next,i)=>next.inkLeft-samples[i].inkRight).sort((a,b)=>a-b);
 const typicalGap=gaps[Math.floor(gaps.length/2)];
 const offsets=f.glyphSpacing?.text===value?f.glyphSpacing.steps:[];
 const glyphs=[],sampled=[];let pen=pens[0],shift=0;

 for(let i=0;i<value.length;i++){
  const ch=value[i],sample=p.s[i]===ch?samples[i]:atlas.get(ch);
  shift+=offsets[i]||0;
  glyphs.push({ch,sample,pen,shift});
  if(i+1===value.length)break;
  const pair=value.slice(i,i+2),steps=observed.get(ch);
  if(amount&&value!==p.s&&typicalGap!==undefined&&!pairs.has(pair)){
   const next=atlas.get(value[i+1]);
   pen+=bearing(ch)+sample.inkRight-sample.x+typicalGap-bearing(value[i+1])-(next.inkLeft-next.x);
   continue;
  }
  pen+=pair===p.s.slice(i,i+2)?pens[i+1]-pens[i]:
       pairs.get(pair)??(steps?steps.reduce((a,b)=>a+b,0)/steps.length:advance(pair)-advance(pair[1]));
 }
 const last=glyphs.at(-1),lastSrc=samples.at(-1);
 const width=p.w+(last.pen-pens.at(-1))+advance(last.ch)-advance(lastSrc.digit);
 const w=Math.max(1,width*ratio+(value.length-1)*tracking+shift),h=p.h*ratio;
 const c=makeCanvas(Math.ceil(w)+6,Math.ceil(h)+6),t=c.getContext('2d');
 t.font=canvasFont(f.font);t.fillStyle=f.color;
 for(const [i,{ch,sample,pen,shift}] of glyphs.entries()){
   const x=Math.round((pen+bearing(ch))*ratio+i*tracking+shift),y=Math.round((p.h-sample.c.height)*ratio);
   const rect={x,y,w:sample.w*ratio,h:sample.c.height*ratio};sampled.push(rect);
   t.drawImage(sample.c,x+3,y+3,rect.w,rect.h);
 }
 t.globalCompositeOperation='source-in';t.fillRect(0,0,c.width,c.height);
 return {c,w,h,sampled,glyphRects:sampled};
}
function samplePunctuation(im,p,f){
 const ratio=f.px/f.basePx,w=p.w*ratio,h=p.h*ratio,c=makeCanvas(w+6,h+6),ctx=c.getContext('2d');
 if(f.color===f.refColor)ctx.drawImage(im,p.x,p.y,p.w,p.h,3,3,w,h);
 else{
  const glyph=sourceDigits(im,{...p,original:p.s,bg:p.bg||f.bg,refColor:p.refColor||p.color||f.refColor})?.[0];
  if(!glyph)return null;
  ctx.drawImage(glyph.c,3+glyph.x*ratio,3,glyph.w*ratio,h);
  ctx.globalCompositeOperation='source-in';ctx.fillStyle=f.color;ctx.fillRect(0,0,c.width,c.height);
 }
 return {c,w,h,sampled:[{x:0,y:0,w,h}]};
}
// Text fitting must use one scale on both axes. Fit the line with advances and tracking.
function redrawNumericLine(im,p,f,value){
 if(!im||f.addedText||f.font!==f.refFont||f.charFonts?.some(Boolean)||f.edge||f.aa!=='smooth'||
    f.textAlign?.startsWith('justify-')||!/[/:.,*＊]/.test(p.s)||!/^\d[\d/:., *＊]*$/.test(value)||
    !/^\d[\d/:., *＊]*$/.test(p.s))return null;
 if(p.s.includes(' ')||value.includes(' ')){
  if(value.replace(/\d/g,'#')!==p.s.replace(/\d/g,'#'))return null;
  // Empty columns already encode the spaces between the three visible groups.
  p={...p,s:p.s.replaceAll(' ','')};value=value.replaceAll(' ','');
 }
 const samples=sourceDigits(im,{...p,original:p.s,bg:p.bg||f.bg,refColor:p.refColor||p.color||f.refColor});
 if(!samples)return null;
 const ratio=f.px/f.basePx,track=f.tracking-(f.baseTracking||0);
 metricCtx.font=canvasFont(f.font);
 const ref=samples.find(g=>g.digit==='2')||samples.find(g=>/\d/.test(g.digit));
 const metrics=ch=>metricCtx.measureText(ch);
 const m=metrics(ref.digit),scale=(f.dateInkFit?.scale||1)*(ref.bottom-ref.top+1)/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent);
 const baseline=ref.top+m.actualBoundingBoxAscent*scale;
 const originalPen=samples.map(g=>g.inkLeft+metrics(g.digit).actualBoundingBoxLeft*scale);
 const matchingSlots=value.replace(/\d/g,'#')===p.s.replace(/\d/g,'#');
 const observedGap=(originalPen.at(-1)-originalPen[0]-samples.slice(0,-1).reduce((s,g)=>s+metrics(g.digit).width*scale,0))/Math.max(1,samples.length-1);
 const plan=[];let pen=originalPen[0],right=0;
 for(const [i,ch] of Array.from(value).entries()){
  if(matchingSlots)pen=originalPen[i];
  const sample=/\d/.test(ch)?null:(samples[i]?.digit===ch?samples[i]:samples.find(g=>g.digit===ch));
  const x=pen*ratio+i*track,metric=metrics(ch);
  const left=sample?Math.round(x+(sample.x-sample.inkLeft-metric.actualBoundingBoxLeft*scale)*ratio):x;
  const idx=samples[i]?.digit===ch?i:samples.findIndex(g=>g.digit===ch);
  const fit=f.dateInkFit,hasFit=fit&&idx>=0&&!sample;
  const y=hasFit?samples[idx].top+metric.actualBoundingBoxAscent*scale+fit.dy[idx]:baseline;
  plan.push({ch,sample,x:left+(hasFit?fit.dx[idx]*ratio:0),y});
  right=Math.max(right,left+(sample?sample.w:metric.actualBoundingBoxRight*scale)*ratio);
  pen+=metric.width*scale+observedGap;
 }
 const w=Math.max(1,right),h=p.h*ratio,c=makeCanvas(w+6,h+6),ctx=c.getContext('2d'),sampled=[];
 for(const {ch,sample,x,y} of plan){
  if(sample){
   const w=sample.w*ratio,h=sample.c.height*ratio;
   ctx.drawImage(sample.c,3+x,3,w,h);sampled.push({x,y:0,w,h});
  }else{
   ctx.save();ctx.translate(3+x,3+y*ratio);ctx.scale(scale*ratio,scale*ratio);
   ctx.font=canvasFont(f.font);ctx.fillText(ch,0,0);ctx.restore();
  }
 }
 ctx.globalCompositeOperation='source-in';ctx.fillStyle=f.color;ctx.fillRect(0,0,c.width,c.height);

 return {c,w,h,sampled};
}
const titleMasks=new WeakMap();
function trainedTitleRaster(im,f,text,maskKey=f){
 if(!f.sampledTitle||!im||text!==f.original||f.font!==f.refFont||f.charFonts?.some(Boolean)||f.tracking||f.edge||f.aa!=='smooth'||f.textAlign?.startsWith('justify-'))return null;
 let mask=titleMasks.get(maskKey);
 if(!mask){
  mask=makeCanvas(f.w,f.h);const t=mask.getContext('2d');t.drawImage(im,-f.x,-f.y);
  const data=t.getImageData(0,0,f.w,f.h);
  const rgb=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
  const bg=rgb(f.bg),fg=rgb(f.refColor);
  const channel=[0,1,2].sort((a,b)=>Math.abs(fg[b]-bg[b])-Math.abs(fg[a]-bg[a]))[0];
  if(fg[channel]===bg[channel])return null;
  for(let i=0;i<data.data.length;i+=4)data.data[i+3]=255*(data.data[i+channel]-bg[channel])/(fg[channel]-bg[channel]);
  t.putImageData(data,0,0);titleMasks.set(maskKey,mask);
 }
 const ratio=f.px/f.basePx,w=f.w*ratio,h=f.h*ratio,c=makeCanvas(w+6,h+6),t=c.getContext('2d');
 t.drawImage(mask,3,3,w,h);t.globalCompositeOperation='source-in';t.fillStyle=f.color;t.fillRect(0,0,c.width,c.height);
 return {c,w,h,sampled:[{x:0,y:0,w,h}]};
}
const ocrGlyphs=new Map();
function renderedInk(f,ch){
 const key=[f.font,ch,f.color,f.edge,f.px].join('|');
 if(ocrGlyphs.has(key))return ocrGlyphs.get(key);
 const c=makeCanvas(320,320),t=c.getContext('2d',{willReadFrequently:true});
 t.scale(2,2);t.font=canvasFont(f.font);t.fillStyle=f.color;t.fillText(ch,22,115);
 if(f.edge){t.lineJoin='round';t.strokeStyle=f.color;t.lineWidth=Math.abs(f.edge)*200/f.px;if(f.edge<0)t.globalCompositeOperation='destination-out';t.strokeText(ch,22,115)}
 const data=t.getImageData(0,0,320,320).data;
 let l=320,r=0,u=320,b=0;
 for(let y=0;y<320;y++)for(let x=0;x<320;x++)if(data[4*(320*y+x)+3]>127){l=Math.min(l,x);r=Math.max(r,x);u=Math.min(u,y);b=Math.max(b,y)}
 if(l>r||u>b)return;
 const g={c,l,u,w:r-l+1,h:b-u+1};
 if(ocrGlyphs.size>=96)ocrGlyphs.delete(ocrGlyphs.keys().next().value);
 ocrGlyphs.set(key,g);return g;
}
function paragraphValue(f,value=f.value){
 return value===f.original?f.wrappedRows.map(row=>row.original).join('\n'):value;
}
function paragraphLines(f,value){
 if(value===f.original)return f.wrappedRows.map(row=>row.original);
 if(f.paragraphText.keepSourceLines||f.wrappedRows.some(row=>/[*＊]{2,}/.test(row.original))){
  const lines=value.split(/\r?\n/);
  return lines.length===f.wrappedRows.length?lines:f.wrappedRows.map(row=>row.original);
 }
 const width=f.paragraphText.width;
 const count=f.wrappedRows.length;
 metricCtx.font=canvasFont(f.font);
 const fits=text=>metricCtx.measureText(text).width*f.px/100+Math.max(0,Array.from(text).length-1)*f.tracking<=width;
 const lines=[];
 for(const paragraph of value.split(/\r?\n/)){
  let line='';
  for(const ch of Array.from(paragraph)){
   if(line&&!fits(line+ch)){lines.push(line);line=''}
   line+=ch;
  }
  lines.push(line);
 }
 if(lines.length>count){
  const last=Array.from(lines[count-1]);
  while(last.length&&!fits(last.join('')+'…'))last.pop();
  lines[count-1]=last.join('')+'…';
 }
 return lines.slice(0,count);
}
// Reflow visible text around glyphs sampled at native resolution from this image.
function sourceSymbolRaster(im,p,f,value,groups,pattern,restyle){
 const before=p.s.split(pattern),after=value.split(pattern);
 if(before.length!==after.length||before.length!==groups.length+1)return null;
 const {runs,alpha}=symbolInk(im,{...p,bg:f.bg,refColor:f.refColor});
 const segments=[],copies=[];
 let start=0,delta=0;
 for(const [index,group] of [...groups,{x:p.w}].entries()){
  const span=runs.filter(r=>r.x>=start&&r.right<=group.x);
  const from=before[index].trim(),to=after[index].trim();
  const x=span[0]?.x??start,y=span.length?Math.min(...span.map(r=>r.y)):0;
  if(from!==to||restyle){
   const w=span.length?span.at(-1).right-x:0;
   const box={s:from||to,w:Math.max(1,w),h:p.h};
   const drawn=to?raster({...f,textAlign:'left',charFonts:null,dashRuns:null,phoneRuns:null},box,to,f.color):null;
   if(drawn)segments.push({canvas:drawn.c,x:Math.round(x+delta),y});
   // Calibrate the new advance against the same face's advance for the old text.
   const width=(text,font,px,tracking)=>text?measure(font,text).w*px/100+Math.max(0,text.length-1)*tracking:0;
   delta+=Math.round(width(to,f.font,f.px,f.tracking)-width(from,f.refFont,f.basePx,f.baseTracking??0));
  }else if(span.length){
   copies.push({x,dx:Math.round(x+delta),y:0,w:span.at(-1).right-x,h:p.h});
  }
  if(index<groups.length){
   copies.push({x:group.x,dx:Math.round(group.x+delta),y:0,w:group.right-group.x,h:p.h});
   start=group.right;
  }
 }
 const w=Math.max(1,p.w+delta,...copies.map(c=>c.dx+c.w));
 const c=makeCanvas(w+6,p.h+6),ctx=c.getContext('2d');
 for(const segment of segments)ctx.drawImage(segment.canvas,segment.x,segment.y);
 for(const copy of copies){
  const mask=makeCanvas(copy.w,copy.h),t=mask.getContext('2d'),pixels=t.createImageData(copy.w,copy.h);
  for(let y=0;y<copy.h;y++)for(let x=0;x<copy.w;x++)pixels.data[(y*copy.w+x)*4+3]=255*alpha(copy.x+x,y);
  t.putImageData(pixels,0,0);t.globalCompositeOperation='source-in';t.fillStyle=f.color;t.fillRect(0,0,copy.w,copy.h);
  ctx.drawImage(mask,copy.dx+3,copy.y+3);
 }
 return {c,w,h:p.h,sourceCopies:copies};
}
function scene(d,alignmentKey=null,overlayColor='#e0474d',now=Date.now()){const parts=[],byKey={},im=loadedImages.get(d.src);
 const dateFit=dateDigitFit(d);
 const tokens=dateTokens(d);const grouped=new Set(tokens.map(t=>t.k));let shift=0;
 function item(p,f,value,offset,locked=false){
  if(d.redrawAll&&f.bulkRedraw===false){
   const target={x:p.x,y:p.y,w:p.w,h:p.h};
   parts.push({key:f.key,src:p,target,excluded:true,locked:true,reuse:true,dirty:false,bg:f.bg,im});
   (byKey[f.key]||=[]).push(target);return 0;
  }
  const al=!f.addedText&&f.key===alignmentKey;
  const sampledBody=xiaomiBillBody(d,f)&&f.font===f.refFont&&f.edge===f.baseEdge&&
   /^\p{Script=Han}+$/u.test(value)&&Array.from(value).length===Array.from(p.s).length&&value!==p.s;
  if(sampledBody){
   const reference=editableFields(d).find(field=>xiaomiBillBody(d,field)&&/^(付款方式|支付方式)$/.test(field.role));
   if(reference)f={...f,edge:reference.baseEdge,baseEdge:reference.baseEdge};
  }
  const keepEditedValue=f.paymentDateOffset!=null||/^(?:year|md|time|chatMessageTime|callLog(?:Date|Time)\d*|receiptPaymentDate|receiptPaymentTime|(?:sent|received)(?:Year|Month|Day))$/.test(f.key);
  // 叠印态下未改文案时仍用原图字样做原值叠合；一旦输入了新文案，就以新文案叠印，方便对照微调字距。
  const renderValue=al&&!keepEditedValue&&value===p.s?p.s:value;
  const masks=im&&d.system==='iOS'&&!locked&&!f.addedText?p.s.match(/[*＊]{2,}/g):null;
  const symbolBox=im&&{...p,bg:f.bg,refColor:f.refColor};
  const currency=im&&!locked&&!f.addedText&&/^¥[\d,.]+$/.test(p.s)&&yenInk(im,symbolBox);
  if(masks||currency||p.sourceMaskUnverified){
   const keep=masks?.map(g=>g.length).join();
   const editedMasks=renderValue.match(/[*＊]{2,}/g)?.map(g=>g.length).join();
   const groups=masks?maskInk(im,symbolBox,masks.map(g=>g.length)):currency?[currency]:[];
   const restyle=f.font!==f.refFont||f.px!==f.basePx||f.tracking!==(f.baseTracking??0)||f.color!==f.refColor||f.edge!==f.baseEdge||f.aa!=='smooth';
   const g=!p.sourceMaskUnverified&&groups.length&&(renderValue!==p.s||restyle||f.dx||f.dy)&&
    (masks?keep===editedMasks:/^¥[\d,.]+$/.test(renderValue))
     ?sourceSymbolRaster(im,p,f,renderValue,groups,masks?/[*＊]{2,}/:/^¥/,restyle):null;
   const anchor=textAnchor(d,f),width=g?.w??p.w;
   const x=Math.round(p.x+(g?f.dx+offset:0)+(p.w-width)*(anchor==='right'?1:anchor==='center'?.5:0));
   const target={x,y:Math.round(p.y+(g?f.dy:0)),w:width,h:p.h};
   parts.push({key:f.key,src:p,target,dirty:Boolean(g&&!al),reuse:!g,locked:!g,g,im,bg:f.bg,
    phaseX:0,phaseY:0,align:al&&g?tint(g,overlayColor):null});
   (byKey[f.key]||=[]).push(target);
   return width-p.w;
  }
  const redrawUnit=locked&&d.redrawAll&&/^[年月日]$/.test(p.s);
  if(redrawUnit){locked=false;const unitFont=harmonyPage(d)||androidBrand(d)?f.font:'pf';f={...f,font:unitFont,refFont:unitFont}}
  const isDateDigit=!redrawUnit&&!locked&&Boolean(dateFit)&&(p.k==='year'||p.k==='md');
  let x=p.x+offset+f.dx+(locked?0:f.edgeX);
  let y=(f.clock&&p.s===':'?colonTop(f,p):p.y)+f.dy+(locked?0:f.edgeY);
  if(f.designPx&&!(f.sampledTitle&&renderValue===f.original)){
   const original=measure(f.refFont,p.s);
   const baseline=p.y+(p.h-original.h*f.basePx/100)/2+original.asc*f.basePx/100;
   y=baseline-measure(f.font,renderValue).asc*f.px/100+f.dy+f.edgeY;
  }
  let phaseX=0,phaseY=0;
  if(isDateDigit){
   y=dateFit.baseline-measure(f.font,renderValue).asc*dateFit.sy*(f.px/f.basePx)+f.dy+f.edgeY;
   // Incorporate subpixel position in the supersampled mask. Blitting it at an
   // integer coordinate avoids a second interpolation at source resolution.
  }
  if((isDateDigit||redrawUnit)&&f.aa!=='none'){phaseX=x-Math.floor(x);phaseY=y-Math.floor(y)}
  const useRowFont=f.redrawLine||renderValue!==p.s;
  const wantsCutout=f.renderMethod==='cutout'&&!f.addedText;
  const copy=wantsCutout&&!locked&&!f.redrawLine?sampledDigitRun(im,d,p,f,renderValue):null;
  if(copy&&isDateDigit){y=p.y+f.dy+f.edgeY;phaseX=phaseY=0}
  const punctuation=/^[-–—*＊/:.,，。：、]$/.test(p.s)&&p.s===renderValue&&f.font===f.refFont&&!f.charFonts?.some(Boolean)&&!f.edge&&f.aa==='smooth';
  // Draw the entire edited run once. A changed glyph can have a different advance.
  const compare=al&&!locked&&!wantsCutout&&!changed(f)&&renderValue===p.s&&!d.redrawAll;
  const editing=!locked&&!wantsCutout&&!f.addedText&&f.sourceSpacing&&p.s===f.original&&renderValue!==p.s&&
   /^[A-Za-z0-9]{3,128}$/.test(p.s)&&/^[A-Za-z0-9]{1,128}$/.test(renderValue)&&
   f.font===f.refFont&&f.px===f.basePx&&f.tracking===(f.baseTracking??0)&&!f.charFonts&&!f.textAlign?.startsWith('justify-');
  // Keep the source glyph slots on compatible single-row edits. Inference
  // can fail for touching glyphs or radicals, so retain normal shaping there.
  const fixedSlots=f.sourceSlots!==false&&(al||useRowFont||f.stableNumericRow)&&!locked&&!wantsCutout&&!f.addedText&&!f.clock&&
   !f.chatBubble&&!f.wrappedRows&&!f.receiptRow&&!isDateDigit&&p.s===f.original&&
   f.font===f.refFont&&f.px===f.basePx&&f.tracking===(f.baseTracking??0)&&!f.charFonts&&!f.textAlign?.startsWith('justify-')&&
   Array.from(renderValue,ch=>ch.trim()?'x':' ').join('')===Array.from(p.s,ch=>ch.trim()?'x':' ').join('');
  const bodyGlyphs=fixedSlots&&sampledBody?stableSourceGlyphs(im,p,f,true):null;
  const sourceSlots=fixedSlots?(bodyGlyphs?.map(g=>[(g.inkLeft+g.inkRight)/2,(g.top+g.bottom+1)/2])||comparisonCenters(im,p,f)):null;
  const sourceGlyphs=bodyGlyphs||(sourceSlots&&(!f.timestampSourceGaps||renderValue===p.s)?stableSourceGlyphs(im,p,f):null);
  const centers=sourceSlots||(!f.stableNumericRow&&(compare||editing)?comparisonCenters(im,p,f):null);
  if(centers){
   x=p.x+offset+f.dx;y=p.y+f.dy;
   phaseX=sourceSlots&&f.aa!=='none'?x-Math.round(x):0;
   phaseY=sourceSlots&&f.aa!=='none'?y-Math.round(y):0;
  }
  const timestamp=!locked&&!wantsCutout?timestampSampleRaster(im,d,p,f,renderValue):null;
  if(timestamp){x=p.x+offset+f.dx;y=p.y+f.dy;phaseX=phaseY=0}
  const identifier=!locked&&renderValue!==p.s&&(orderKeys.includes(f.key)||f.linkedProductCode)?
   linkedIdentifierRaster(im,p,f,renderValue):null;
  if(identifier){x=p.x+offset+f.dx;y=p.y+f.dy;phaseX=phaseY=0}
  const paragraphInk=p.paragraphRow&&p.s===renderValue?trainedTitleRaster(im,{...f,...p,original:p.s,sampledTitle:true},renderValue,p.paragraphRow):null;
  const g=locked?null:timestamp||identifier||paragraphInk||(!wantsCutout?raster({...f,sourceGlyphs,comparisonCenters:centers,preserveGlyphSlots:!!sourceSlots,dashRuns:null,phoneRuns:null},p,renderValue,f.color,isDateDigit?dateFit:null,phaseX,phaseY):(f.parentField&&trainedTitleRaster(im,f,renderValue))||copy||(punctuation&&im&&!(f.clock&&f.centeredColon!==f.clock.centered)&&samplePunctuation(im,p,f))||(useRowFont&&redrawNumericLine(im,p,f,renderValue))||
   (!useRowFont&&trainedTitleRaster(im,f,renderValue))||
   (!useRowFont&&!f.charFonts?.some(Boolean)&&f.clock&&!(f.key==='statusClock'&&d.system==='iOS'&&f.centeredColon===f.clock.centered)&&p.s===f.original?wholeClock(f,renderValue):null)||
   (!useRowFont&&!f.charFonts?.some(Boolean)&&!f.textAlign?.startsWith('justify-')&&descriptionRaster(d,f,renderValue))||
   raster(useRowFont?{...f,dashRuns:null,phoneRuns:null}:f,p,renderValue,f.color,isDateDigit?dateFit:null,phaseX,phaseY));
  if(g){const anchor=textAnchor(d,f);x+=(p.w-g.w)*(anchor==='right'?1:anchor==='center'?.5:0)}
  const forceRedraw=!locked&&(f.redrawLine||f.charFonts?.some(Boolean)||f.textAlign?.startsWith('justify-')||f.addedText||isDateDigit||(d.redrawAll&&f.key!=='statusClock')||(f.key==='time'&&f.value!==f.original));
  const moving=Math.abs(x-p.x)>.01||Math.abs(y-p.y)>.01;
  const style=Boolean(f.stableNumericRow&&f.centeredColon)||f.font!==f.refFont||f.px!==f.basePx||f.edge!==f.baseEdge||f.color!==f.refColor||f.tracking!==(f.baseTracking??0)||f.aa!=='smooth'||Boolean(!locked&&f.clock&&(p.s===':'||p.s===f.original)&&(f.value!==f.original||f.centeredColon!==f.clock.centered)), dirty=forceRedraw||(!locked&&(renderValue!==p.s||style||f.dx||f.dy))||Math.abs(offset)>.01||(locked&&moving);
  const target={x:!locked&&f.aa==='none'?Math.round(x):x,y:!locked&&f.aa==='none'?Math.round(y):y,w:g?.w??p.w,h:g?.h??p.h};
  const reuse=locked||(!forceRedraw&&!style&&renderValue===p.s);
  if(g&&!wantsCutout){
   target.x=Math.round(target.x-phaseX)+phaseX;
   target.y=Math.round(target.y-phaseY)+phaseY;
  }
  if(g?.sampled?.length){target.x=Math.round(target.x-phaseX);target.y=Math.round(target.y-phaseY);phaseX=phaseY=0}
  if(reuse&&!al){target.x=p.x+offset+f.dx;target.w=p.w;target.h=p.h}
  parts.push({renderValue,ticket:d.trainedLayout||f.key==='statusClock',gradient:d.trainedLayout,src:p,target,phaseX,phaseY,key:f.key,dirty:dirty&&(!al||redrawUnit),locked,reuse,g,align:al&&(g||p.ink)?tint(g||p.ink,overlayColor):null,bg:f.bg,im});if(!(p.locked&&f.key==='year'))(byKey[f.key]||=[]).push(target);
  // Comparison must not cause following date or time segments to reflow.
  return compare?0:target.w-p.w}
 if(d.ticketGroups)layoutTicket(d,item,parts,byKey,grouped,alignmentKey);
 let priorKey=null;
 for(const p of tokens){const f=d.fields.find(a=>a.key===p.k);if(!f)continue;if(p.newRow)shift=0;if(priorKey===p.k)shift+=f.tracking-(f.sourceSpacing?(f.baseTracking||0):0);priorKey=p.k;const nums=f.value.match(/\d+/g)||[];const val=p.locked||p.s===':'?p.s:f.clock?(f.value.split(':')[p.slot]??''):f.key==='md'?(nums[p.slot]??p.s):f.value;shift+=item(p,f,val,shift,p.locked)}
 const title=d.mainText?.filter(f=>f.transferHeading)||[];
 if(title.length){
  const start=parts.length;let offset=0;
  for(const f of title){grouped.add(f.key);offset+=item({...f,s:f.original},f,f.value,offset)}
  for(const part of parts.slice(start)){
   part.target.x-=offset/2;
   part.dirty||=Math.abs(part.src.x-part.target.x)>.01;
   byKey[part.key]=[part.target];
  }
 }
 let receiptShift=0;
 for(const f of editableFields(d)){
  if(grouped.has(f.key))continue;
  if(f.chatBubble&&alignmentKey===f.key&&!changed(f)&&comparisonCenters(im,{...f,s:f.original},f)){
   item({...f,s:f.original},f,f.original,0);
   continue;
  }
  if(f.chatBubble){layoutChatMessage(f,im,alignmentKey,overlayColor,parts,byKey);continue}
  if(f.wrappedRows){
   if(f.paragraphText){
    const lines=paragraphLines(f,f.value);
    for(const [i,row] of f.wrappedRows.entries())item({...f,...row,sourceMaskUnverified:row.sourceMaskUnverified,s:row.original,paragraphRow:row},f,lines[i]||'',0);
    continue;
   }
   const redrawTogether=f.renderMethod!=='cutout'&&f.value!==f.original;
   const style=redrawTogether?{...f,redrawLine:true}:f;
   let offset=0;
   for(const [i,row] of f.wrappedRows.entries()){
    const end=i===f.wrappedRows.length-1?undefined:offset+row.original.length;
    const value=f.value.slice(offset,end);
    item({...f,...row,s:row.original},style,value,0);
    offset+=row.original.length;
   }
   continue;
  }
  if(f.receiptRow){
   receiptShift+=item({...f,s:f.original},f,f.value,receiptShift);
   continue;
  }
  if(f.key.startsWith('body')&&!d.redrawAll&&!changed(f)&&alignmentKey!==f.key){byKey[f.key]=[f];continue}
  if(f.key==='statusClock'&&!changed(f)&&statusValue(f,now)===f.original&&alignmentKey!==f.key){byKey[f.key]=[f];continue}
  item({...f,s:f.original},f,f.key==='statusClock'?statusValue(f,now):f.value,0);
  if(f.key==='amount'&&f.currency&&!(d.redrawAll&&f.bulkRedraw===false)){
   addCurrency(parts,f,im);
   if(d.detailAmount){
    const peer=d.detailAmount,oldAlign=alignmentKey;
    if(alignmentKey==='amount')alignmentKey='amountCopy';
    item({...peer,s:peer.original},peer,f.value,0);addCurrency(parts,peer,im);alignmentKey=oldAlign;
   }
  }
  const icon=f.key==='statusClock'&&(iosStatusNeighbor(d,f)||f.icon);
  if(icon){
   const r=icon,text=parts.at(-1),dx=Math.round(text.target.x+text.target.w-f.x-f.w),dy=Math.round(text.target.y-f.y);
   if(dx||dy)parts.push({src:r,target:{...r,x:r.x+dx,y:r.y+dy},key:'statusIcon',ticket:true,dirty:true,locked:true,reuse:true,bg:f.bg,im});
  }
 }
 let badgeShift=0;
 for(const p of parts){
  const box=p.src.badgeBox;
  if(!box)continue;
  if(p.excluded){badgeShift=0;continue}
  const f=p.src,scale=d.w/1440;
  const resized=p.renderValue!==f.original||f.px!==f.basePx||f.font!==f.refFont||f.tracking!==(f.baseTracking??0);
  metricCtx.font=fontWeight(f.font)+' '+f.px+'px '+fontFamily(f);
  const width=resized?Math.ceil(metricCtx.measureText(p.renderValue).width+Math.max(0,[...p.renderValue].length-1)*f.tracking)+28*scale:box.w;
  const delta=width-box.w;
  p.target.x+=badgeShift;
  if(p.dirty||badgeShift){
   p.badge={...box,x:box.x+badgeShift+f.dx,y:box.y+f.dy,w:width,r:d.w===1080?10:16*scale};
   p.dirty=true;
  }
  badgeShift+=delta;
 }
 for(const p of parts)if(p.excluded){p.dirty=false;p.reuse=true;Object.assign(p.target,{x:p.src.x,y:p.src.y,w:p.src.w,h:p.src.h})}
 return {parts,byKey:Object.fromEntries(Object.entries(byKey).map(([k,v])=>[k,union(v)]))}}
function tint(g,color){const c=makeCanvas(g.c.width,g.c.height),t=c.getContext('2d');t.drawImage(g.c,0,0);t.globalCompositeOperation='source-in';t.fillStyle=color;t.fillRect(0,0,c.width,c.height);return c}
function sourcePatch(ctx,im,src,dst){const pad=1;ctx.drawImage(im,src.x-pad,src.y-pad,src.w+2*pad,src.h+2*pad,Math.round(dst.x)-pad,Math.round(dst.y)-pad,src.w+2*pad,src.h+2*pad)}
const inkBackgroundCache=new WeakMap();
function flatInkBackground(im,r){
 let cache=inkBackgroundCache.get(im);if(!cache){cache=new Map();inkBackgroundCache.set(im,cache)}
 const id=[r.x,r.y,r.w,r.h].join(',');if(cache.has(id))return cache.get(id);
 const x=Math.max(0,Math.floor(r.x)-8),y=Math.max(0,Math.floor(r.y)-8),w=Math.min(im.width-x,Math.ceil(r.w)+16),h=Math.min(im.height-y,Math.ceil(r.h)+16);
 if(w<5||h<5)return null;
 const t=makeCanvas(w,h).getContext('2d');t.drawImage(im,x,y,w,h,0,0,w,h);
 const pixels=t.getImageData(0,0,w,h).data,samples=[[],[],[]];
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  if(i>=2&&i<w-2&&j>=2&&j<h-2)continue;
  const off=4*(j*w+i);if(pixels[off+3]!==255)continue;
  samples.forEach((channel,k)=>channel.push(pixels[off+k]));
 }
 samples.forEach(channel=>channel.sort((a,b)=>a-b));const n=samples[0].length;
 const color=n&&samples.every(channel=>channel[Math.floor(n*.9)]-channel[Math.floor(n*.1)]<=5)?'rgb('+samples.map(c=>c[Math.floor(n/2)]).join(',')+')':null;
 cache.set(id,color);return color;
}
function restoreGradientRow(ctx,image,bounds){
 const {x,y,w,h}=bounds,margin=3;
 const left=Math.max(0,x-margin),top=Math.max(0,y-margin);
 const right=Math.min(image.width,x+w+margin),bottom=Math.min(image.height,y+h+margin);
 const width=right-left,height=bottom-top;
 const above=Math.max(0,top-1),below=Math.min(image.height-1,bottom);
 // Blend the neighboring source rows to retain the horizontal color variation.
 ctx.drawImage(image,left,above,width,1,left,top,width,height);
 ctx.save();
 for(let row=0;row<height;row++){
  ctx.globalAlpha=(row+1)/(height+1);
  ctx.drawImage(image,left,below,width,1,left,top+row,width,1);
 }
 ctx.restore();
}
function clearSceneInk(ctx,layout){
 for(const p of layout.parts)if(p.rowErase&&p.im)restoreGradientRow(ctx,p.im,p.rowErase);
 for(const p of layout.parts){if(p.dirty&&!p.src.addedText&&!p.erasedWithRow){if(p.bubble)continue;if(p.badge){
  const b=p.src.badgeBox;ctx.fillStyle='#fff';ctx.fillRect(b.x-2,b.y-2,b.w+4,b.h+4);continue;
 }
 const verticalPadding=p.g?.sampledTimestamp?3:2;
 if(p.ticket&&p.im){
  const r=p.src,x=r.x-2,y=r.y-verticalPadding,w=r.w+4,h=r.h+2*verticalPadding;
  const flat=r.clearColor||flatInkBackground(p.im,r);if(flat){ctx.fillStyle=flat;ctx.fillRect(x,y,w,h);continue}
  ctx.drawImage(p.im,x,Math.max(0,y-1),w,1,x,y,w,h);
  if(p.gradient){
   ctx.save();
   for(let j=0;j<h;j++){ctx.globalAlpha=(j+1)/(h+1);ctx.drawImage(p.im,x,Math.min(p.im.height-1,y+h+1),w,1,x,y+j,w,1)}
   ctx.restore();
  }
 }else{ctx.fillStyle=p.bg;ctx.fillRect(p.src.x-2,p.src.y-verticalPadding,p.src.w+4,p.src.h+2*verticalPadding)}}}
 }
function paintRewardPills(ctx,parts){
 for(const part of parts){
  const pill=part.rewardPill;
  if(!pill||!part.im)continue;
  const {x,y,w,h,color,outside,targetWidth,iconWidth,centered}=pill;
  const targetX=centered?x+(w-targetWidth)/2:x;
  ctx.fillStyle=outside;ctx.fillRect(x-3,y-3,w+6,h+6);
  ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(targetX,y,targetWidth,h,h/2);ctx.fill();
  if(iconWidth)ctx.drawImage(part.im,x,y,iconWidth,h,x,y,iconWidth,h);
 }
}
function paintScene(ctx,layout,opacity=0,showAlignment=false){clearSceneInk(ctx,layout);
 paintRewardPills(ctx,layout.parts);
 for(const part of layout.parts)if(part.bubble)paintChatBubble(ctx,part);
 for(const p of layout.parts){if(p.badge){
  const b=p.badge;ctx.fillStyle=p.bg;ctx.beginPath();ctx.roundRect(b.x,b.y,b.w,b.h,b.r);ctx.fill();
 }}
 for(const p of layout.parts){if(p.dirty&&!p.src.addedText){if(p.src.vectorDivider){
   const r=p.target;ctx.save();ctx.strokeStyle=p.src.color;ctx.lineWidth=r.w;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(r.x+r.w/2,r.y+r.w/2);ctx.lineTo(r.x+r.w/2,r.y+r.h-r.w/2);ctx.stroke();ctx.restore();
  }else if(p.reuse&&p.im)sourcePatch(ctx,p.im,p.src,p.target);else if(p.g){
   ctx.drawImage(p.g.c,p.target.x-p.phaseX-3,p.target.y-p.phaseY-3);
   for(const r of p.g.sourceCopies||[])ctx.drawImage(p.im,p.src.x+r.x,p.src.y+r.y,r.w,r.h,p.target.x+r.dx,p.target.y+r.y,r.w,r.h);
  }}}
 for(const p of layout.parts){if(!p.locked||p.dirty||!p.im)continue;
  const r=p.src;if(layout.parts.some(q=>q.dirty&&q.src.x-2<r.x+r.w&&q.src.x+q.src.w+2>r.x&&q.src.y-2<r.y+r.h&&q.src.y+q.src.h+2>r.y))ctx.drawImage(p.im,r.x,r.y,r.w,r.h,r.x,r.y,r.w,r.h);
 }
 for(const p of layout.parts)if(p.src.addedText&&p.g)ctx.drawImage(p.g.c,p.target.x-p.phaseX-3,p.target.y-p.phaseY-3);
 for(const p of layout.parts)if(p.excluded&&!p.src.addedText){
  const r=p.src.badgeBox||p.src;ctx.drawImage(p.im,r.x,r.y,r.w,r.h,r.x,r.y,r.w,r.h);
 }
 if(showAlignment){ctx.save();ctx.globalAlpha=opacity;for(const p of layout.parts)if(p.align)ctx.drawImage(p.align,p.target.x-p.phaseX-3,p.target.y-p.phaseY-3);ctx.restore()}}
function renderLensParts(ctx,parts){for(const p of parts){if(p.locked){if(p.im)sourcePatch(ctx,p.im,p.src,p.target)}else if(p.g)ctx.drawImage(p.g.c,p.target.x-p.phaseX-3,p.target.y-p.phaseY-3)}}
// Fit the observed grayscale coverage to local font candidates after normalizing the ink bounds.
async function fitWeight(d,f,fonts=['wcLight','wcRegular','wcMedium','wcBold'],edges=[-.8,-.5,-.3,-.15,0,.15,.3,.5],matchDensity=false,preferHan=false){
 if(!f.w||!f.h||f.w*f.h>180000)return;
 const im=await loadImg(d.src),pad=4,w=f.w+2*pad,h=f.h+2*pad,c=makeCanvas(w,h),t=c.getContext('2d',{willReadFrequently:true});
 t.drawImage(im,f.x-pad,f.y-pad,w,h,0,0,w,h);
 const luma=hex=>[1,3,5].reduce((a,i,j)=>a+parseInt(hex.slice(i,i+2),16)*[.2126,.7152,.0722][j],0);
 const bg=luma(f.bg),fg=luma(f.refColor),contrast=fg-bg;if(Math.abs(contrast)<12)return;
 const raw=t.getImageData(0,0,w,h).data,target=new Float32Array(w*h);
 for(let i=0;i<target.length;i++)target[i]=Math.max(0,Math.min(1,(raw[i*4]*.2126+raw[i*4+1]*.7152+raw[i*4+2]*.0722-bg)/contrast));
 const glyphs=preferHan?Array.from(f.original).filter(ch=>ch.trim()):[];
 const centers=glyphs.some(ch=>!/\p{Script=Han}/u.test(ch))?comparisonCenters(im,{...f,s:f.original},f):null;
 const weights=centers&&new Float32Array(w).fill(1);
 if(weights)for(let i=0;i<glyphs.length;i++){
  if(/\p{Script=Han}/u.test(glyphs[i]))continue;
  const left=i?Math.round(pad+(centers[i-1][0]+centers[i][0])/2):0;
  const right=i+1<centers.length?Math.round(pad+(centers[i][0]+centers[i+1][0])/2):w;
  weights.fill(.2,left,right);
 }
 const targetInk=target.reduce((sum,value,i)=>sum+value*(weights?.[i%w]??1),0);
 const xOffsets=matchDensity&&f.key==='statusClock'?[0]:[-.5,0,.5];
 let best={error:Infinity};
 for(const font of fonts){
  // A posted task yields between faces even in a background WebKit window.
  await new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve()};channel.port2.postMessage(null)});
  const px=100*f.h/measure(font,f.original).h;
  for(const edge of edges){
   const g=raster({...f,font,refFont:font,edge,px,basePx:px},{...f,s:f.original},f.original,'#000');
   for(const ox of xOffsets)for(const oy of [-.5,0,.5]){
    t.clearRect(0,0,w,h);t.drawImage(g.c,pad-3+ox,pad-3+oy);const a=t.getImageData(0,0,w,h).data;let error=0,ink=0;
    for(let j=0;j<target.length;j++){const density=a[j*4+3]/255,importance=weights?.[j%w]??1;error+=Math.abs(target[j]-density)*importance;ink+=density*importance}
    if(matchDensity)error+=Math.abs(ink-targetInk);
    if(error<best.error)best={font,edge,ox,oy,error}
   }
  }
 }
 if(!best.font)return;
 const px=Math.round(1000*f.h/measure(best.font,f.original).h)/10;
 Object.assign(f,{font:best.font,refFont:best.font,edge:best.edge,baseEdge:best.edge,edgeX:best.ox,edgeY:best.oy,px,basePx:px})
 return best;
}
const histories=new WeakMap();
const styleKeys=['renderMethod','glyphSpacing','charFonts','value','textAlign','font','refFont','px','basePx','edge','baseEdge','edgeX','edgeY','dx','dy','color','tracking','aa','centeredColon','clock','statusMode','statusAlign','offsetMinutes','offsetSign'];
function snapshot(f){return Object.fromEntries(styleKeys.map(k=>[k,f[k]]))}
function history(d){if(!histories.has(d))histories.set(d,{past:[],future:[],stage:'',last:0});return histories.get(d)}
function receiptTimestampPeers(d,f){
 if(!['receiptPaymentDate','receiptPaymentTime'].includes(f.key))return [];
 const other=findField(d,f.key==='receiptPaymentDate'?'receiptPaymentTime':'receiptPaymentDate');
 if(!other)return [];
 const sameRow=Math.abs((other.y+other.h/2)-(f.y+f.h/2))<Math.min(other.h,f.h)*.5;
 return sameRow?[other]:[];
}
function laterWeightPeers(d,f){
 const kind=s=>/^\d[\d:.,-]*$/.test(s)?'number':/^[\p{Script=Han}]+$/u.test(s)?'han':/^[a-z]+$/i.test(s)?'latin':'';
 const type=kind(f.original);
 if(!type)return [];
 const group=d.ticketGroups?.find(g=>g.parts.some(p=>p.key===f.key));
 const fields=group?group.parts.map(p=>findField(d,p.key)).filter(Boolean):editableFields(d);
 return fields.filter(p=>p.x>f.x&&Math.abs((p.y+p.h/2)-(f.y+f.h/2))<Math.min(p.h,f.h)*.5&&p.font===f.font&&kind(p.original)===type);
}
function remember(f,action,merge=false){if(batchingQwen)return;queueRecent(doc());const h=history(doc()),now=Date.now(),tag=f.key+'/'+action;if(!merge||h.stage!==tag||now-h.last>900){h.past.push({key:f.key,state:snapshot(f),linked:companionValues(doc(),f)});if(h.past.length>100)h.past.shift()}h.future.length=0;h.stage=tag;h.last=now}
function stepHistory(redo){queueRecent(doc());const h=history(doc()),from=redo?h.future:h.past,to=redo?h.past:h.future,entry=from.pop();if(!entry){msg(redo?'没有可重做的修改':'没有可撤销的修改');return}if(entry.key==='qwenBatch'){
 const current=fieldStates(doc());to.push({key:'qwenBatch',states:Object.fromEntries(Object.keys(entry.states).map(k=>[k,current[k]]))});
 restoreQwen(doc(),entry.states);h.stage='';mode='edit';render();return
}if(entry.key==='aiLayers'||entry.key==='aiExpand'||entry.key==='textLayers'){restoreAiHistory(doc(),entry,to);h.stage='';render();return}if(entry.key==='chatAvatars'){
 const d=doc();to.push({key:'chatAvatars',tiles:d.chatAvatarTiles||{}});
 d.chatAvatarTiles=entry.tiles;h.stage='';render();msg(redo?'已重做头像修改':'已撤销头像修改');return;
}if(entry.key==='avatar'){const d=doc();d.avatarRequest=null;to.push({key:'avatar',state:{avatarBounds:d.avatarBounds,avatarTile:d.avatarTile,avatarCrop:d.avatarCrop}});Object.assign(d,entry.state);h.stage='';render();msg(redo?'已重做头像修改':'已撤销头像修改');return}const f=findField(doc(),entry.key);if(!f)return;to.push({key:f.key,state:snapshot(f),linked:entry.linked?companionValues(doc(),f):null});if(entry.peerEdges){
 const inverse={};for(const [k,edge] of Object.entries(entry.peerEdges)){const p=findField(doc(),k);if(p){inverse[k]=p.edge;p.edge=edge}}
 to.at(-1).peerEdges=inverse;
}if(entry.linked)for(const [k,v] of Object.entries(entry.linked))findField(doc(),k).value=v;Object.assign(f,entry.state);key=f.key;mode='edit';h.stage='';render();reveal();msg(redo?'已重做':'已撤销')}
