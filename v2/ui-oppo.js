// All OPPO faces use the same unmodified variable font from the official archive.
function registerOppoFonts(){
 if(window.__PITU_LOCAL_FONTS__)return;
 if(window.__LITE__&&!document.getElementById('oppoTTF')?.textContent)return; // 无字包：无内嵌字节，靠本机/导入字体包
 const url=URL.createObjectURL(new Blob([embeddedBytes('oppoTTF')],{type:'font/ttf'}));
 document.fonts.add(new FontFace('glyphOppo','url('+url+')',{weight:'100 700'}));
}
function bindSizeControl(f){
 const input=$('#px');input.step='any';input.title='滚轮调整 0.5 px，Shift＋滚轮调整 5 px';
 function update(value,fromWheel){
  if(!Number.isFinite(value)||value<+input.min||value>+input.max||value===f.px)return;
  remember(f,'fontSize',true);f.px=value;if(fromWheel)input.value=value;
  paint();
 }
 input.oninput=()=>update(input.valueAsNumber,false);
 input.onchange=()=>{const n=input.valueAsNumber;if(Number.isFinite(n))update(Math.max(+input.min,Math.min(+input.max,n)),true);input.value=f.px};
 input.addEventListener('wheel',e=>{
  const delta=e.deltaY||e.deltaX;if(!delta||e.ctrlKey||e.metaKey)return;
  e.preventDefault();e.stopPropagation();
  const n=f.px-Math.sign(delta)*(e.shiftKey?5:.5);
  update(Math.max(+input.min,Math.min(+input.max,Math.round(n*100)/100)),true);
  const badge=$('.hit.sel label');if(badge)badge.textContent=fieldLabel(f.key)+' · '+f.px+' px';
 },{passive:false});
}
function androidBrand(d){return d.androidBillProfile||['OPPO','小米','华为','荣耀','vivo'].includes(d.device)}
function isOppoFace(id){return faces.some(face=>face.app==='OPPO'&&face.id===id)}
function harmonyPage(d){
 return d.device==='华为'||d.system==='HarmonyOS'||d.interfaceFont==='HarmonyOS Sans SC';
}
function recognizePageFont(d,fields){
 if((!d.device||d.device==='待确认')&&d.system!=='iOS'&&fields.some(f=>f.key!=='amount'&&/^packharmony/.test(f.refFont||f.font)))d.interfaceFont='HarmonyOS Sans SC';
}
function harmonyFace(f){
 const font=f.font;
 if(f.key==='amount'||(font&&!/^(?:pf|sf|modPF|localPf|oppo|system$)/.test(font)))return font;
 const weight=/bold/i.test(font||'')?700:/semi/i.test(font||'')?600:/medium/i.test(font||'')?500:/light|thin/i.test(font||'')?300:400;
 return 'packharmony'+weight;
}
function deviceFace(d,f){
 if(harmonyPage(d))return harmonyFace(f);
 if(d.interfaceFont==='汉仪 vivo 定制'&&f.key!=='amount')return 'packhy50400';
 if(!androidBrand(d))return f.font;
 if(f.key==='amount')return f.font&&/^(ali|wc)/.test(f.font)?f.font:d.app==='支付宝'?'aliBill':'wcMedium';
 return isOppoFace(f.font)?f.font:'oppo4';
}
// Two separate rising signal groups are drawn on the same baseline. An
// iOS dual-SIM indicator uses stacked rows in one group instead.
function dualSignalStatus(im){
 const clock=statusGeometry(im)?.box;
 if(!clock)return null;
 const x=Math.round(im.width*.55),y=Math.max(0,Math.round(clock.y-clock.h*.36));
 const w=Math.round(im.width*.41),h=Math.round(clock.h*1.74);
 const {data,width,height}=ticketRegion(im,{x,y,w,h});
 const histogram=new Uint32Array(256);
 for(let i=1;i<data.length;i+=4)histogram[data[i]]++;
 const bg=histogram.indexOf(Math.max(...histogram));
 const image={width,height,ink:(px,py)=>Math.abs(data[(py*width+px)*4+1]-bg)>=32};
 const runs=inkColumnBounds(image);
 const signals=[];
 for(let i=0;i+3<runs.length;i++){
  const bars=runs.slice(i,i+4);
  if(bars.some((r,j)=>r.w<clock.h*.10||r.w>clock.h*.30||
     (j>0&&(r.x-bars[j-1].right>clock.h*.24||r.h-bars[j-1].h<clock.h*.065||
     Math.abs(r.bottom-bars[0].bottom)>clock.h*.11))))continue;
  if(bars[0].h<clock.h*.24||bars[3].h<clock.h*.72||bars[3].h>clock.h*1.25)continue;
  signals.push({first:bars[0],last:bars[3],end:i+4});
 }
 for(const a of signals)for(const b of signals){
  if(a.end>=b.end||b.first.x-a.last.right<clock.h*.36||b.first.x-a.last.right>clock.h*2||
     Math.abs(a.last.bottom-b.last.bottom)>clock.h*.12)continue;
  const battery=runs[b.end];
  if(!battery||battery.x-b.last.right>clock.h*.60||battery.w<clock.h*1.25||battery.w>clock.h*2.6||
     Math.abs(battery.bottom-b.last.bottom)>clock.h*.19||battery.h<clock.h*.70)continue;
  // The network badge between the two groups has an upper text band.
  const badge=runs.slice(a.end,b.end-4).find(r=>r.w>clock.h*.55&&r.w<clock.h*1.2&&r.h>clock.h*.45);
  if(badge)return {network5A:networkBadge5A(image,badge,clock.h)};
 }
 return null;
}
function inkColumnBounds({width,height,ink}){
 const runs=[];
 for(let x=0;x<width;x++){
  let y=height,bottom=0;
  for(let py=0;py<height;py++)if(ink(x,py)){y=Math.min(y,py);bottom=py+1}
  if(bottom<=y)continue;
  const last=runs.at(-1);
  if(last?.right===x){last.right++;last.w++;last.y=Math.min(last.y,y);last.bottom=Math.max(last.bottom,bottom);last.h=last.bottom-last.y}
  else runs.push({x,y,w:1,h:bottom-y,right:x+1,bottom});
 }
 return runs;
}
function networkBadge5A(image,badge,clockHeight){
 // Exclude the small traffic arrows below the network label.
 const height=Math.round(clockHeight*.53);
 const sourceInk=(x,y)=>image.ink(badge.x+x,badge.y+y);
 const gap=new Set();
 for(let x=Math.ceil(badge.w*.35);x<=badge.w*.51;x++){
  let pixels=0;
  for(let y=0;y<height;y++)if(sourceInk(x,y))pixels++;
  if(pixels<=Math.max(1,Math.floor(height*.11)))gap.add(x);
 }
 const ink=(x,y)=>!gap.has(x)&&sourceInk(x,y);
 const letters=inkColumnBounds({width:badge.w,height,ink});
 if(letters.length!==2)return false;
 const [five,a]=letters;
 if(five.h<height*.7||a.h<height*.7||a.w<height*.44||a.w>height*1.1)return false;
 const row=(g,y)=>Array.from({length:g.w},(_,x)=>ink(g.x+x,g.y+Math.round((g.h-1)*y)));
 const top=row(a,.12),bottom=row(a,.94),first=bottom.indexOf(true),last=bottom.lastIndexOf(true);
 return row(five,.09).filter(Boolean).length>=five.w*.62&&
  top.indexOf(true)>=a.w*.24&&top.lastIndexOf(true)<a.w*.76&&
  first>=0&&first<a.w*.28&&last>a.w*.67&&bottom.slice(first,last).filter(v=>!v).length>=a.w*.20&&
  [.61,.67,.73,.78].some(y=>row(a,y).filter(Boolean).length>=a.w*.67);
}
function angledFourInAmount(im,lines){
 return lines.some(line=>{
  if(!/^[−–—+-]?\d[\d,]*\.\d{2}$/.test(line.text)||!line.text.includes('4')||
     line.h<im.width*.033||line.y<im.height*.08||line.y>im.height*.60||
     Math.abs(line.x+line.w/2-im.width/2)>im.width*.13)return false;
  const box=readInkLine(im,line,line.text,'four')?.field;
  if(!box)return false;
  const {data,width,height}=ticketRegion(im,box);
  const bg=parseInt(box.bg.slice(3,5),16),fg=parseInt(box.color.slice(3,5),16);
  const ink=(x,y)=>(data[(y*width+x)*4+1]-bg)/(fg-bg)>.5;
  const glyphs=inkColumnBounds({width,height,ink});
  if(glyphs.length!==line.text.length)return false;
  return glyphs.some((g,i)=>{
   if(line.text[i]!=='4'||g.h<height*.82||g.w/g.h<.48||g.w/g.h>.92)return false;
   const row=fraction=>Array.from({length:g.w},(_,x)=>ink(g.x+x,g.y+Math.round((g.h-1)*fraction)));
   const middle=row(.47),stem=row(.89);
   const first=middle.indexOf(true),last=middle.lastIndexOf(true),right=stem.indexOf(true);
   const crossbar=[.66,.70,.74,.78].some(y=>row(y).filter(Boolean).length>=g.w*.82);
   return crossbar&&first>=0&&middle.slice(first,last).filter(v=>!v).length>=g.w*.14&&
    right>=g.w*.42&&right<g.w*.86&&stem.lastIndexOf(true)-right<g.w*.37;
  });
 });
}
function recognizeHarmonyScreenshot(d,im,lines){
 const status=dualSignalStatus(im);
 if(!status)return;
 if(status.network5A&&angledFourInAmount(im,lines)){
  Object.assign(d,{device:'华为',system:'HarmonyOS',evidence:'5A 双信号状态栏与数字 4 字形匹配 · 型号待复核'});
 }else if(d.device==='苹果'&&d.evidence==='尺寸推测 · 待复核'){
  Object.assign(d,{device:'待确认',system:'Android',evidence:'双信号状态栏 · 品牌待复核'});
 }
}
const installedFamilies=new Map();
// Narrow, centered gesture bar and Android bill title from the calibration set.
function recognizeAndroidBill(d,im,text){
 if(d.device==='苹果'||d.system==='iOS'||!/零钱明细|账单详情|账单管理/.test(text))return;
 const scale=d.w/1080;
 const ctx=makeCanvas(108,1).getContext('2d');
 ctx.drawImage(im,0,d.h-8*scale,d.w,2*scale,0,0,108,1);
 const data=ctx.getImageData(0,0,108,1).data;
 const background=data[25*4];
 if(background<220)return;
 const dark=Array.from({length:108},(_,x)=>x>=25&&x<=82&&background-data[x*4]>24);
 const start=dark.indexOf(true),end=dark.lastIndexOf(true);
 if(start<28||start>36||end<71||end>79||dark.slice(start,end+1).includes(false))return;
 d.androidBillProfile=true;
 if(d.system==='待确认')d.system='Android';
 if(d.device==='待确认')d.evidence='安卓账单与手势条 · 品牌待复核';
}
async function packagedBillFonts(d){
 const known=['华为','荣耀','小米','vivo'].includes(d.device);
 const candidates=faces.filter(f=>f.bundledAndroid&&(known?f.app===d.device:
  ['汉仪 vivo 定制','MiSans','vivo Sans SC'].includes(f.family)&&f.weight<=700));
 const results=await Promise.all(candidates.map(async f=>{
  try{const loaded=await document.fonts.load(canvasFont(f.id));return loaded.length?f.id:null}catch{return null}
 }));
 return results.filter(Boolean);
}
async function androidCandidates(d,f){
 if(f.key==='amount')return d.app==='支付宝'?['aliBill','aliCredit']:['wcLight','wcRegular','wcMedium','wcBold'];
 const fallback=faces.filter(a=>a.app==='OPPO').map(a=>a.id);
 if(d.androidBillProfile||['华为','荣耀','小米','vivo'].includes(d.device)){
  const local=await packagedBillFonts(d);
  if(local.length)return local;
 }
 if(d.device==='OPPO')return fallback;
 if(!installedFamilies.has(d.device)){
  const family=({'华为':'HarmonyOS Sans SC','荣耀':'HONOR Sans CN','小米':'MiSans','vivo':'vivo Sans'})[d.device],brand=d.device;
  installedFamilies.set(brand,(async()=>{
   const available=[];
   for(const [i,style] of ['Light','Regular','Medium','Semibold','Bold'].entries()){
    const compact=family.replaceAll(' ',''),id='localAndroid'+devices.indexOf(brand)+'w'+i;
    const font=new FontFace(id,'local("'+family+' '+style+'"),local("'+compact+'-'+style+'")');
    try{await font.load()}catch{continue}
    document.fonts.add(font);faces.push({id,family,app:brand,style,file:'本机字体'});available.push(id);
   }
   return available;
  })());
 }
 const available=await installedFamilies.get(d.device);
 return available.length?available:fallback;
}
function chineseAndroidFamilies(d){
 if(harmonyPage(d))return /^packharmony(?:300|400|500|600|700)$/;
 if(d.device==='vivo'||d.interfaceFont==='汉仪 vivo 定制'){
  return d.interfaceFont==='汉仪 vivo 定制'?/^packhy(?:50400|75700)$/:/^pack(?:vivo\d{3}|hy50400|hy75700)$/;
 }
 return null;
}
async function chineseAndroidFonts(d,text,families){
 const han=Array.from(new Set(text.match(/\p{Script=Han}/gu))).join('');
 const ids=faces.filter(face=>families.test(face.id)).map(face=>face.id);
 const results=await Promise.all(ids.map(async id=>{
  const loaded=await document.fonts.load(canvasFont(id),han).catch(()=>[]);
  if(typeof fontCoversHan==='function'){
   await resolveLocalRenderFont(id,han);
   return fontCoversHan(id,han)&&id;
  }
  return loaded.some(face=>face.family===id)&&id;
 }));
 return results.filter(Boolean);
}
async function matchAndroidField(d,f,inheritedFont){
 const families=chineseAndroidFamilies(d);
 const han=families&&/\p{Script=Han}/u.test(f.original);
 if(!han&&!inheritedFont&&harmonyPage(d)&&f.key!=='amount'&&harmonyFace(f)===f.font&&!/^packharmony/.test(f.font))return f;
 const candidate={...f};
 const fonts=inheritedFont?[inheritedFont]:han?await chineseAndroidFonts(d,f.original,families):
  await androidCandidates(harmonyPage(d)?{...d,device:'华为'}:d,f);
 if(han&&!fonts.length){
  const font=harmonyPage(d)?'packharmony400':d.interfaceFont==='汉仪 vivo 定制'?'packhy50400':'packvivo400';
  const px=100*f.h/measure(font,f.original).h;
  return {...f,font,refFont:font,px,basePx:px};
 }
 const match=await fitWeight(d,candidate,fonts,[0],true,Boolean(han));
 if(han&&!match){const font=fonts[0],px=100*f.h/measure(font,f.original).h;return {...f,font,refFont:font,px,basePx:px}}
 await fitWeight(d,candidate,[candidate.font],[-.55,-.3,-.15,0,.15,.3,.55],true,Boolean(han));
 if(f.key==='md'&&d.dateParts)candidate.px=candidate.basePx=Math.round(1000*d.dateParts[2].h/measure(candidate.font,'01').h)/10;
 if(f.clock&&!f.clock.extracted)candidate.clock={...f.clock,parts:estimatedClock(candidate)};
 return candidate;
}
function applyWeight(f,match){
 for(const k of ['font','refFont','px','basePx','edge','baseEdge','edgeX','edgeY','clock'])if(k in match)f[k]=match[k];
}
async function matchDevice(d){
 const lines=editableFields(d).concat(d.detailAmount?[d.detailAmount]:[]);
 recognizePageFont(d,lines);
 const families=chineseAndroidFamilies(d);
 if(!androidBrand(d)&&!families)return;
 const canFit=f=>!f.timestampSourceGaps&&f.font===f.refFont&&f.px===f.basePx&&f.edge===f.baseEdge&&!f.charFonts?.some(Boolean);
 const leaders=new Map();
 const xiaomiChinese=d.app==='支付宝'&&d.device==='小米'&&typeof resolveLocalRenderFont==='function'&&
  ['verified','system'].includes(await resolveLocalRenderFont('packmiRegular400','支付方式商品说明收款方全称'));
 if(families){
  for(const f of lines){
   if(!f.groupKey||!canFit(f)||!/\p{Script=Han}/u.test(f.original))continue;
   const previous=leaders.get(f.groupKey);
   if(!previous||f.original.length>previous.original.length)leaders.set(f.groupKey,f);
  }
  for(const f of leaders.values())applyWeight(f,await matchAndroidField(d,f));
 }
 for(const f of lines){
  if(!canFit(f))continue;
  const leader=leaders.get(f.groupKey);
  if(leader===f)continue;
  const billBody=xiaomiChinese&&/^(?:付款方式|支付方式|商品说明|收款方全称)(?: · |$)/.test(f.role)&&
   /^\p{Script=Han}+$/u.test(f.original);
  applyWeight(f,await matchAndroidField(d,f,billBody?'packmiRegular400':leader?.font));
 }
 const bodyReference=lines.find(f=>xiaomiBillBody(d,f)&&/^(付款方式|支付方式)$/.test(f.role));
 if(bodyReference)for(const f of lines){
  if(canFit(f)&&xiaomiBillBody(d,f))f.edge=f.baseEdge=bodyReference.baseEdge;
 }
 if(d.status&&d.device==='OPPO')d.status.icon=oppoStatusIcon(loadedImages.get(d.src),d.status);
}
function addCurrency(layout,f,im){
 const r=f.currency;if(!r)return;
 const part=layout.at(-1),dy=Math.round(part.target.y-f.y),dx=Math.round(part.target.x-f.x);
 if(!dx&&!dy)return;
 layout.push({src:r,target:{...r,x:r.x+dx,y:r.y+dy},key:'currency',dirty:part.dirty,locked:true,reuse:true,bg:f.bg,im});
}
// Template coordinates are used only to find lines. Values come from reading
// their ink or matching the same line of the confirmed reference screenshot.
async function detectBluePayment(d,im){
 const ref=samples.find(s=>s.bluePayment),source=ref&&loadedImages.get(ref.src);
 if(!source||Math.abs(d.w/d.h-ref.w/ref.h)>.04)return false;
 const probe=makeCanvas(1,1).getContext('2d');probe.drawImage(im,Math.floor(20*d.w/ref.w),Math.floor(190*d.h/ref.h),1,1,0,0,1,1);
 const pixel=probe.getImageData(0,0,1,1).data;
 if(pixel[2]-pixel[0]<110||pixel[1]-pixel[0]<45)return false;
 const c=makeCanvas(ref.w,ref.h),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,c.width,c.height);
 const refCanvas=makeCanvas(ref.w,ref.h),orig=refCanvas.getContext('2d',{willReadFrequently:true});const scaled=makeCanvas(d.w,d.h);scaled.getContext('2d').drawImage(source,0,0,d.w,d.h);orig.drawImage(scaled,0,0,ref.w,ref.h);
 function similar(r,dark=false,strict=false){
  const a=ctx.getImageData(r.x,r.y,r.w,r.h).data,b=orig.getImageData(r.x,r.y,r.w,r.h).data;
  let both=0,either=0;const tile=Math.max(6,Math.round(r.h*.35)),cols=Math.ceil(r.w/tile),bins=new Uint32Array(cols*Math.ceil(r.h/tile)*2);
  for(let i=0;i<a.length;i+=4){const u=dark?a[i+2]<120:a[i]>165,v=dark?b[i+2]<120:b[i]>165;if(u||v){either++;if(strict){const px=i/4,k=2*(Math.floor(Math.floor(px/r.w)/tile)*cols+Math.floor((px%r.w)/tile));bins[k]++;if(u!==v)bins[k+1]++}}if(u&&v)both++}
  if(strict)for(let k=0;k<bins.length;k+=2)if(bins[k+1]>Math.max(3,bins[k]*.18))return false;
  return either>15&&both/either>(strict?.94:.76);
 }
 if(!similar(ref.mainText[0])||!similar({x:80,y:740,w:210,h:62}))return false;
 const kx=d.w/ref.w,ky=d.h/ref.h;
 function inkRect(rect,x1,y1,x2,y2){
  const x=Math.round(x1*kx),y=Math.round(y1*ky),w=Math.round((x2-x1)*kx),h=Math.round((y2-y1)*ky);
  const p=makeCanvas(w,h),t=p.getContext('2d');t.drawImage(im,-x,-y);const data=t.getImageData(0,0,w,h).data;
  let left=w,right=-1,top=h,bottom=-1;const runs=[];
  for(let i=0;i<w;i++){let hit=false;for(let j=0;j<h;j++)if(data[(j*w+i)*4]>165){hit=true;left=Math.min(left,i);right=Math.max(right,i);top=Math.min(top,j);bottom=Math.max(bottom,j)}
   if(hit){if(runs.length&&runs.at(-1)[1]===i)runs.at(-1)[1]++;else runs.push([i,i+1])}}
  if(right<left)return null;
  if(rect.currency){if(runs.length<4)return null;const cut=x+(runs[0][1]+runs[1][0])/2;
   const symbol=inkRect({},x1,y1,cut/kx,y2),digits=inkRect({},cut/kx,y1,x2,y2);if(!symbol||!digits)return null;return {...digits,currency:symbol}}
  const hex=rgb=>'#'+Array.from(rgb).slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join('');
  return {x:x+left,y:y+top,w:right-left+1,h:bottom-top+1,bg:hex(data.slice(0,3)),color:rect.color||'#ffffff'};
 }
 async function read(f,area,money=false){
  const box=inkRect(f,...area);if(!box)return null;
  const same=similar(f,false,true)&&Math.abs(box.w/kx-f.w)<4&&Math.abs(box.x/kx-f.x)<4;
  let text=f.original;
  if(!same){
   // Isolate white lettering from the saturated blue before line OCR.
   const mask=makeCanvas(box.w,box.h),mt=mask.getContext('2d');mt.drawImage(im,-box.x,-box.y);
   const pixels=mt.getImageData(0,0,box.w,box.h);
   for(let i=0;i<pixels.data.length;i+=4){
    const density=Math.min(1,Math.max(0,(pixels.data[i]-35)/200)),gray=Math.round(255*(1-density));
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=gray;
   }
   mt.putImageData(pixels,0,0);text=(await readBodyValue(mask,{x:0,y:0,w:box.w,h:box.h,bg:'#fff'}))?.text;
  }
  if(money){text=text?.normalize('NFKC').replace(/^[¥￥]/,'');if(!/^\d+(?:,\d{3})*\.\d{2}$/.test(text||''))return null}
  return text?prepare({...f,...box,original:text},d):null;
 }
 d.app='支付宝';d.bluePayment=true;d.ocrRead=true;d.theme='浅色';
 if(similar({x:845,y:38,w:330,h:70},true)){d.device='OPPO';d.system='ColorOS';d.evidence='状态栏与 OPPO 样图匹配 · 待复核'}
 const amount=await read(ref.fields[0],[36,367,1220,553],true);
 if(amount){d.fields.push(amount);const repeat=await read(ref.detailAmount,[808,632,1190,712],true);if(repeat?.original===amount.original)d.detailAmount=repeat}
 for(const [i,area] of [[0,[545,224,800,320]],[1,[66,636,720,717]],[2,[360,728,1192,816]]]){
  const model=ref.mainText[i],f=await read({...model,font:d.device==='OPPO'?model.font:'system'},area);if(f)d.mainText.push(f);
 }
 const t=ref.statusPreset;
 if(similar(t,true,true))d.status=prepare({...t,x:Math.round(t.x*kx),y:Math.round(t.y*ky),w:Math.round(t.w*kx),h:Math.round(t.h*ky),font:d.device==='OPPO'?t.font:'system'},d);
 else if(d.device==='OPPO'){
  const box=statusGeometry(im)?.box;
  if(box){
   const mask=makeCanvas(box.w,box.h),ct=mask.getContext('2d');ct.drawImage(im,-box.x,-box.y);
   const pixels=ct.getImageData(0,0,box.w,box.h);
   for(let i=0;i<pixels.data.length;i+=4)pixels.data[i]=pixels.data[i+1]=pixels.data[i+2];
   ct.putImageData(pixels,0,0);
   const read=await readBodyValue(mask,{x:0,y:0,w:box.w,h:box.h,bg:'#fff'},'0123456789:',box.h);
   if(/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(read?.text||''))d.status=prepare({...t,...box,original:read.text},d);
  }
 }
 if(d.status&&d.device==='OPPO')d.status.icon=oppoStatusIcon(im,d.status);
 return true;
}
