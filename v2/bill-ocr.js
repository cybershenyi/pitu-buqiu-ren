// A local worker analyzes unfamiliar images. The baked-in sample hashes only skip OCR.
let billWorker=null;
function embeddedBytes(id){const text=document.getElementById(id).textContent;if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text);const raw=atob(text),out=new Uint8Array(raw.length);for(let i=0;i<out.length;i++)out[i]=raw.charCodeAt(i);return out}
let billReadQueue=Promise.resolve();
function readBillText(image,singleLine=false,whitelist=''){
 const job=billReadQueue.then(()=>runBillOcr(image,singleLine,whitelist));
 billReadQueue=job.catch(()=>{});return job;
}
function runBillOcr(image,singleLine,whitelist){
 let model;
 if(!billWorker){
  const url=URL.createObjectURL(new Blob([embeddedBytes('ocrWorker')],{type:'text/javascript'}));
  try{billWorker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  model=embeddedBytes('ocrModel').buffer;
 }
 const worker=billWorker;
 return new Promise((resolve,reject)=>{
  const fail=error=>{clearTimeout(timer);worker.terminate();billWorker=null;reject(error)};
  const timer=setTimeout(()=>fail(Error('识别超时')),50000);
  worker.onmessage=({data})=>{if(data.error){fail(Error(data.error));return}clearTimeout(timer);resolve(data.tsv)};
  worker.onerror=e=>fail(Error(e.message));
  worker.postMessage({model,image,singleLine,whitelist},model?[model,image]:[image]);
 });
}
function billLines(tsv,sx,sy){
 const lines=new Map();
 for(const line of tsv.split('\n')){
  const c=line.split('\t');if(c[0]!=='5'||!c[11]?.trim())continue;
  const id=c.slice(1,5).join('/'),word={x:+c[6]*sx,y:+c[7]*sy,w:+c[8]*sx,h:+c[9]*sy,text:c[11],confidence:+c[10]};
  if(!lines.has(id))lines.set(id,[]);lines.get(id).push(word);
 }
 return Array.from(lines.values(),words=>({...union(words),words,text:words.map(w=>w.text).join('').normalize('NFKC').replace(/\s/g,''),confidence:words.reduce((sum,w)=>sum+w.confidence,0)/words.length}));
}
function readInkLine(im,r,original,key,pad=Math.max(2,Math.ceil(r.h*.12))){
 const x=Math.max(0,Math.floor(r.x)-pad),y=Math.max(0,Math.floor(r.y)-pad);
 const c=makeCanvas(Math.min(im.width-x,Math.ceil(r.x+r.w)+pad-x),Math.min(im.height-y,Math.ceil(r.y+r.h)+pad-y));
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,-x,-y);
 const pixels=ctx.getImageData(0,0,c.width,c.height).data,hist=new Uint32Array(256);
 for(let i=0;i<pixels.length;i+=4)hist[pixels[i+1]]++;
 const bg=hist.indexOf(Math.max(...hist)),dark=bg<128;
 const fg=hist.reduce((pick,n,i)=>((dark?i>bg+60:i<bg-60)&&n>hist[pick])?i:pick,dark?255:0);
 if(Math.abs(bg-fg)<45)return null;
 let l=c.width,right=-1,t=c.height,b=-1;const columns=[],threshold=(bg+fg)/2;
 for(let px=0;px<c.width;px++){
  let hit=false;
  for(let py=0;py<c.height;py++){const v=pixels[(py*c.width+px)*4+1];if(dark?v<=threshold:v>=threshold)continue;
   hit=true;l=Math.min(l,px);right=Math.max(right,px);t=Math.min(t,py);b=Math.max(b,py)}
  if(hit){if(columns.length&&columns.at(-1)[1]===px+x)columns.at(-1)[1]++;else columns.push([px+x,px+x+1])}
 }
 if(right<l)return null;
 let colored=0,count=0;
 for(let i=0;i<pixels.length;i+=4){
  const g=pixels[i+1];if(dark?g<=threshold:g>=threshold)continue;count++;
  if(Math.max(pixels[i],g,pixels[i+2])-Math.min(pixels[i],g,pixels[i+2])>35)colored++;
 }
 const hex=g=>'#'+g.toString(16).padStart(2,'0').repeat(3);
 return {field:{x:x+l,y:y+t,w:right-l+1,h:b-t+1,original,key,color:hex(fg),bg:hex(bg)},columns,colored:colored/Math.max(1,count)};
}
// Tight horizontal ink runs also expose punctuation that line OCR confuses with letters.
const symbolInkCache=new WeakMap();
function symbolInk(im,box){
 let cache=symbolInkCache.get(im);
 if(!cache){cache=new Map();symbolInkCache.set(im,cache)}
 const id=[box.x,box.y,box.w,box.h,box.bg,box.refColor||box.color].join('/');
 if(cache.has(id))return cache.get(id);
 const {width,height,data}=ticketRegion(im,box);
 const bg=parseInt(box.bg.slice(3,5),16),fg=parseInt((box.refColor||box.color).slice(3,5),16);
 const alpha=(x,y)=>Math.max(0,Math.min(1,(data[(y*width+x)*4+1]-bg)/(fg-bg)));
 const runs=[];
 for(let x=0;x<width;x++){
  let top=height,end=0;
  for(let y=0;y<height;y++)if(alpha(x,y)>.5){top=Math.min(top,y);end=y+1}
  if(end<=top)continue;
  const last=runs.at(-1);
  if(last?.right===x){last.right++;last.y=Math.min(last.y,top);last.bottom=Math.max(last.bottom,end)}
  else runs.push({x,right:x+1,y:top,bottom:end});
 }
 const result={runs,alpha};
 if(cache.size>=128)cache.clear();
 cache.set(id,result);return result;
}
function yenInk(im,box){
 const {runs,alpha}=symbolInk(im,box),glyph=runs[0];
 if(!glyph||runs.length<2)return null;
 const w=glyph.right-glyph.x,h=glyph.bottom-glyph.y;
 if(w<5||h<8||w/h<.45||w/h>1.2)return null;
 let bands=0,wide=false;
 for(let y=glyph.y+Math.ceil(h*.48);y<glyph.bottom;y++){
  let span=0,longest=0;
  for(let x=glyph.x;x<glyph.right;x++){span=alpha(x,y)>.5?span+1:0;longest=Math.max(span,longest)}
  const bar=longest>=Math.ceil(w*.57);
  if(bar&&!wide)bands++;
  wide=bar;
 }
 return bands===2?glyph:null;
}
function maskInk(im,box,expected){
 const {runs,alpha}=symbolInk(im,box),groups=[];
 for(const run of runs){
  const h=run.bottom-run.y,w=run.right-run.x;
  if(h<box.h*.21||h>box.h*.52||w<h*.65||w>h*1.42||run.y>box.h*.47||run.bottom>box.h*.76)continue;
  // The arms cross in the middle but leave the four corners substantially clear.
  const corners=[[run.x,run.y],[run.right-1,run.y],[run.x,run.bottom-1],[run.right-1,run.bottom-1]];
  if(corners.filter(([x,y])=>alpha(x,y)>.5).length>1||alpha(run.x+Math.floor(w/2),run.y+Math.floor(h/2))<.5)continue;
  const group=groups.at(-1),prev=group?.last,gap=prev?run.x-prev.right:Infinity;
  if(prev&&gap>=0&&gap<w*.95&&Math.abs(prev.y-run.y)<=1&&Math.abs(prev.bottom-run.bottom)<=1&&Math.abs(prev.right-prev.x-w)<=2){
   group.last=run;group.right=run.right;group.count++;
  }else groups.push({...run,count:1,last:run});
 }
 const matches=groups.filter(g=>g.count>=2);
 if(expected&&matches.map(g=>g.count).join()!==expected.join())return [];
 return matches;
}
function normalizedMoneyOcr(im,field){
 const text=field.original.normalize('NFKC').replace(/\s/g,'');
 return /^[¥Yy](?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(text)&&yenInk(im,field)?'¥'+text.slice(1):null;
}
async function readXianyuOrder(d,im,lines,text){
 if(d.system!=='iOS'||!/订单编号/.test(text)||!/成交价/.test(text)||!(/确认收货/.test(text)&&/收货地址|买家昵称/.test(text)))return false;
 Object.assign(d,{app:'闲鱼',layout:'订单详情',ocrRead:true,theme:'浅色',fieldLayout:true});
 const deal=lines.find(l=>/^成交价/.test(l.text)&&l.x<d.w*.24);
 const service=lines.find(l=>/24小时发货|不满意包退/.test(l.text)&&l.y<deal?.y&&l.x>d.w*.25);
 async function price(key,role,row,search){
  let ink=row&&readInkLine(im,row,row.text,key);
  let original=ink&&normalizedMoneyOcr(im,ink.field);
  if(!original&&search){
   ink=readInkLine(im,search,'',key,1);
   const field=ink?.field;
   const yen=field&&yenInk(im,field);
   if(yen){
    const x=field.x+yen.right+1,w=field.x+field.w-x;
    const result=await readBodyValue(im,{...field,x,w},'0123456789,.',42,60).catch(()=>null);
    if(/^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(result?.text||''))original='¥'+result.text;
   }
  }
  if(!original)return;
  const f=await prepareAnnotation(d,{...ink.field,original,font:'xianyuBeta',role,defaultAlign:'right'});
  d.fields.push(f);return f;
 }
 const priceLine=(top,bottom)=>lines.find(l=>l.y>=top&&l.y<bottom&&l.x>d.w*.6&&/^[¥Yy][\d,.]+$/.test(l.text));
 if(deal)await price('dealPrice','成交价',priceLine(deal.y-deal.h*.5,deal.y+deal.h),{x:d.w*.73,y:deal.y,w:d.w*.178,h:deal.h});
 const listing=service&&await price('listingPrice','商品单价',
  priceLine(service.y-3.6*service.h,service.y),
  {x:d.w*.825,y:service.y-3.3*service.h,w:d.w*.117,h:service.h*2.9});
 if(listing&&service){
  const x=Math.round(service.x-listing.h*.25),right=Math.floor(listing.x-listing.h*.3);
  const y=Math.round(listing.y-listing.h*.35),bottom=Math.floor(service.y-listing.h*.12);
  const tile=makeCanvas(right-x,bottom-y);
  tile.getContext('2d').drawImage(im,x,y,tile.width,tile.height,0,0,tile.width,tile.height);
  const blob=await blobOf(tile,'image/png');
  const rows=billLines(await readBillText(await blob.arrayBuffer()).catch(()=>''),1,1)
   .filter(r=>/\p{Script=Han}/u.test(r.text)&&r.confidence>=55).sort((a,b)=>a.y-b.y);
  const title=rows.map(row=>readInkLine(im,{...row,x:row.x+x,y:row.y+y},row.text,'productTitle',2)?.field).filter(Boolean);
  if(title.length){
   const raw={...title[0],original:title.map(r=>r.original).join(''),font:'pf',role:'宝贝标题'};
   if(title.length>1){raw.wrappedRows=title;raw.paragraphText={width:Math.max(...title.map(r=>r.w))+4}}
   d.fields.push(await prepareAnnotation(d,raw));
  }
 }
 for(const label of lines.filter(l=>l.x<d.w*.25&&/^(?:订单编号|支付宝交易号|下单时间|付款时间|发货时间)$/.test(l.text))){
  const row=lines.find(l=>l.x>d.w*.3&&Math.abs(l.y+l.h/2-label.y-label.h/2)<label.h*.55&&/^\d/.test(l.text));
  if(!row)continue;
  const date=/时间$/.test(label.text);
  const original=date?row.text.replace(/^(\d{4})[-–](\d{2})[-–](\d{2})(?=\d{2}:)/,'$1–$2–$3 '):row.words[0].text;
  if(date?!/^\d{4}–\d{2}–\d{2} \d{2}:\d{2}:\d{2}$/.test(original):!/^\d{12,32}$/.test(original))continue;
  const field=readInkLine(im,date?row:row.words[0],original,'xianyuDetail'+d.fields.length)?.field;
  if(!field)continue;
  const tail=label.text==='支付宝交易号'&&lines.find(l=>/^\d{1,8}$/.test(l.text)&&l.y>row.y+row.h&&l.y-row.y<Math.max(row.h,label.h)*2.5&&Math.abs(l.x+l.w-field.x-field.w)<field.h*.4);
  const wrapped=tail&&readInkLine(im,tail,tail.text,field.key)?.field;
  const raw=wrapped?{...field,original:field.original+wrapped.original,wrappedRows:[field,wrapped]}:field;
  d.fields.push(await prepareAnnotation(d,{...raw,font:'sfDisplay',role:label.text,defaultAlign:'right'}));
 }
 const address=lines.find(l=>l.text==='收货地址'&&l.x<d.w*.25);
 if(address){
  const labelY=address.y+address.h/2;
  const copy=lines.find(l=>l.text==='复制'&&l.x>d.w*.83&&Math.abs(l.y+l.h/2-labelY)<address.h*.6);
  const right=copy?copy.x-address.h*.65:d.w*.835;
  const x=address.x+address.w+address.h;
  const boxes=[{x,y:address.y-address.h*.12,w:right-x,h:address.h*1.23},
   {x,y:address.y+address.h*1.45,w:right-x,h:address.h*1.15}];
  const rows=[];
  for(const box of boxes){
   const row=readInkLine(im,box,'','xianyuAddress')?.field;
   const hint=row&&lines.find(l=>Math.abs(l.y+l.h/2-row.y-row.h/2)<row.h*.55&&l.x>=row.x-row.h*.2&&l.x<row.x+row.h)?.text;
   const fixed=row&&await recoverMaskedOcr(im,row,hint);
   if(fixed)rows.push({...row,...fixed,original:fixed.original||'*'.repeat(maskInk(im,row).reduce((n,g)=>n+g.count,0))});
  }
  if(rows.length){
   const field={...rows[0],original:rows.map(r=>r.original).join(''),font:'pf',role:'收货地址',defaultAlign:'right'};
   if(rows.length>1){field.wrappedRows=rows;field.paragraphText={width:Math.max(...rows.map(r=>r.w))+4,keepSourceLines:true}}
   field.sourceMaskUnverified=rows.some(r=>r.sourceMaskUnverified);
   d.fields.push(await prepareAnnotation(d,field));
  }
 }
 // The buyer value is sometimes omitted entirely by full-page OCR.
 const buyer=lines.find(l=>l.text==='买家昵称'&&l.x<d.w*.25);
 if(buyer){
  const r={x:Math.round(d.w*.62),y:buyer.y,w:Math.round(d.w*.31),h:buyer.h};
  const ink=readInkLine(im,r,'','xianyuBuyer');
  if(ink){
   const fixed=await recoverMaskedOcr(im,ink.field);
   if(fixed?.original)d.fields.push(await prepareAnnotation(d,{...ink.field,...fixed,role:'买家昵称',font:'pf',defaultAlign:'right'}));
  }
 }
 return true;
}
async function recoverMaskedOcr(im,field,addressText=''){
 const expected=field.original.match(/[*＊]+/g)?.map(s=>s.length)||[];
 const groups=maskInk(im,field);
 if(!groups.length)return null;
 if(expected.join()===groups.map(g=>g.count).join())return {original:field.original.replace(/＊/g,'*')};
 // Read only visible words and digits. The masked characters come directly from the image.
 const {runs,alpha}=symbolInk(im,field);
 const sentinels=[...groups,{x:field.w,right:field.w,count:0}];
 let original='',left=0;
 for(const [index,group] of sentinels.entries()){
  const visible=runs.filter(r=>r.x>=left&&r.right<=group.x);
  if(visible.length){
   const top=Math.min(...visible.map(r=>r.y)),bottom=Math.max(...visible.map(r=>r.bottom));
   const x=visible[0].x,w=visible.at(-1).right-x;
   const singlePunctuation=visible.length===1&&w<field.h*.25&&
    Array.from({length:bottom-top},(_,i)=>i+top).some(y=>Array.from({length:w},(_,j)=>alpha(x+j,y)).every(a=>a<.5));
   const phone=addressText&&groups.length===2&&groups[1].count===4;
   const read=async(r,whitelist='')=>(await readBodyValue(im,r,whitelist,42,55).catch(()=>null))?.text;
   const bounds={x:field.x+x,y:field.y+top,w,h:bottom-top,bg:field.bg};
   let visibleText;
   if(phone&&index===1&&visible.length===3){
    visibleText=(await read(bounds,'0123456789'))||/[*＊](1\d{2})[*＊]{4}/.exec(addressText)?.[1];
    if(!/^1\d{2}$/.test(visibleText||''))return {sourceMaskUnverified:true};
    visibleText=' '+visibleText;
   }else if(phone&&index===2&&visible.length>4&&visible[4].x-visible[3].right>field.h*.3){
    const number=await read({...bounds,w:visible[3].right-x},'0123456789');
    const rest=await read({...bounds,x:field.x+visible[4].x,w:visible.at(-1).right-visible[4].x});
    if(!/^\d{4}$/.test(number||'')||!rest)return {sourceMaskUnverified:true};
    visibleText=number+' '+rest;
   }else visibleText=singlePunctuation?'!':await read(bounds);
   if(!visibleText||/[*＊]/.test(visibleText))return {sourceMaskUnverified:true};
   original+=visibleText;
  }
  original+='*'.repeat(group.count);left=group.right;
 }
 return /[\p{L}\p{N}]/u.test(original)?{original}:{sourceMaskUnverified:true};
}
function editableScreenshotLines(lines,im){
 const w=im.width;
 if(im.height/w<1.65||(!statusGeometry(im)&&!lines.some(l=>l.y<w*.11&&l.x<w*.22&&/^\d{1,2}:\d{2}$/.test(l.text))))return lines;
 return lines.filter(l=>{
  const center=l.y+l.h/2;
  const statusIcons=center<w*.112&&l.x+l.w/2>w*.62;
  const backCluster=center>w*.117&&center<w*.218&&l.x<w*.085&&l.x+l.w<w*.18&&l.text.length<=5;
  return !statusIcons&&!backCluster;
 });
}
// Blue iOS payment header. Read the white glyphs separately from the promotional area.
async function readBlueHeader(d,im){
 const k=d.w/1320;
 if(d.h/d.w<1.85||d.h/d.w>2.4)return false;
 const c=makeCanvas(d.w,Math.ceil(714*k)),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,0,0);
 for(const y of [195,410,600]){
  const [r,g,b]=ctx.getImageData(Math.round(28*k),Math.round(y*k),1,1).data;
  if(b<195||b-r<140||g-r<55)return false;
 }
 async function read(rect,money=false){
  let [x,y,w,h]=rect.map(n=>Math.round(n*k));
  const data=ctx.getImageData(x,y,w,h).data,runs=[];
  for(let i=0;i<w;i++){
   let top=h,bottom=-1;
   for(let j=0;j<h;j++)if(data[(j*w+i)*4]>140){top=Math.min(j,top);bottom=j}
   if(bottom<0)continue;
   let run=runs.at(-1);
   if(!run||run.end!==i){run={start:i,end:i,top,bottom};runs.push(run)}
   run.end++;run.top=Math.min(run.top,top);run.bottom=Math.max(run.bottom,bottom);
  }
  if(!runs.length)return;
  if(money){
   if(runs.length<5||runs[0].bottom-runs[0].top<.3*h)return;
   runs.shift(); // currency sign has its own baseline
  }
  const left=runs[0].start,top=Math.min(...runs.map(r=>r.top)),width=runs.at(-1).end-left,height=Math.max(...runs.map(r=>r.bottom))-top+1;
  if(height<h*.3||height>=h||width>=w)return;
  const line=makeCanvas(width,height),pixels=ctx.getImageData(x+left,y+top,width,height);
  for(let i=0;i<pixels.data.length;i+=4){
   const gray=255-(pixels.data[i]-22)*255/233;
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=gray;
  }
  line.getContext('2d').putImageData(pixels,0,0);
  const result=await readBodyValue(line,{x:0,y:0,w:width,h:height,bg:'#fff'},money?'0123456789.,':'',36);
  const original=result?.text?.normalize('NFKC').replace(/\s/g,'');
  if(!original||money&&!/^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(original))return;
  return {original,x:x+left,y:y+top,w:width,h:height,bg:'#1677ff',color:'#ffffff',sourceSpacing:true};
 }
 const heading=await read([578,196,256,90]);
 if(heading?.original!=='支付成功')return false;
 const amount=await read([60,321,1200,171],true);
 if(!amount||Math.abs(amount.x+amount.w/2-d.w/2)>.10*d.w)return false;
 const detail=await read([820,552,460,74],true);
 if(detail&&detail.original!==amount.original)return false;
 Object.assign(d,{app:'支付宝',layout:'蓝色支付成功页',bluePayment:true,ocrRead:true,theme:'浅色',fieldLayout:true});
 d.fields.push(prepare({...amount,key:'amount',role:'支付主金额',font:'aliBill',textAlign:'center'},d));
 if(detail)d.fields.push(prepare({...detail,key:'detailAmount',role:'明细金额',font:'sfSemi',textAlign:'right'},d));
 d.mainText.push(prepare({...heading,key:'heading',role:'支付状态',font:'pf'},d));
 return true;
}

async function detectBill(d,im,psdTraining){
 const knownHeader=await detectTicket(d,im)||await detectBluePayment(d,im)||await readBlueHeader(d,im);
 if(knownHeader&&d.recognitionMode!=='ocr'){
  if(!d.status&&!d.shortRide)await detectStatusClock(d,im,[]);
  return;
 }
 const scale=Math.min(1,1380/d.w,3400/d.h),c=makeCanvas(d.w*scale,d.h*scale),ctx=c.getContext('2d');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(im,0,0,c.width,c.height);
 const data=await (await blobOf(c,'image/png')).arrayBuffer();
 const lines=editableScreenshotLines(billLines(await readBillText(data),d.w/c.width,d.h/c.height),im).flatMap(l=>splitBillDetails(l,d.w));
 recognizeHarmonyScreenshot(d,im,lines);
 try{
  if(knownHeader){
   if(!d.status&&!d.shortRide)await detectStatusClock(d,im,lines);
  }else await classifyBillLines(d,im,lines,psdTraining);
 }finally{
  if(d.recognitionMode==='ocr')await scanUnknownLines(d,im,lines,{review:true});
 }
}
async function classifyBillLines(d,im,lines,psdTraining){
 const reportTitle=lines.find(line=>/^教育部学[籍历]在线验证报告$/.test(line.text));
 if(reportTitle||psdTraining?.correctedReport)d.reportTitle=reportTitle||{y:d.w*.51};
 if(psdTraining?.regions.length)psdTraining.lines=d.reportTitle?lines.filter(line=>line.y>=d.reportTitle.y):lines;
 for(const label of lines){
  if(label.x<d.w*.24&&/^(当前状|前状态|交易状)$/.test(label.text)&&lines.some(l=>l.x>label.x+label.w&&Math.abs(l.y+l.h/2-label.y-label.h/2)<label.h*.65&&/^(支付成功|交易成功|已支付|支付失败|已退款)$/.test(l.text)))label.text='当前状态';
 }
 const text=lines.map(l=>l.text).join('\n');
 const callHistory=/通话记录/.test(text)&&(/添加姓名|最近通话|语音留言/.test(text)||
  /(?:去电|来电|未接来电)/.test(text)&&lines.some(l=>/^\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}.*\d{1,2}:\d{2}/.test(l.text)));
 if(callHistory&&(d.system==='iOS'||d.device==='苹果'||/个人收藏[\s\S]*拨号键盘/.test(text))){
  Object.assign(d,{app:'电话',system:'iOS',device:'苹果',layout:'联系人 · 通话记录',fieldLayout:true,ocrRead:true,evidence:'通话记录版式匹配'});
  await detectStatusClock(d,im,lines);
  if(d.recognitionMode!=='ocr')await scanUnknownLines(d,im,lines);
  return;
 }

 if(await readXianyuOrder(d,im,lines,text)){
  await detectStatusClock(d,im,lines);
  if(d.recognitionMode!=='ocr')await scanUnknownLines(d,im,lines);
  return;
 }
 if(await scanWechatTransfers(d,im,lines)||await scanPlainWechatChat(d,im,lines)){await detectStatusClock(d,im,lines);return}
 await readAlipayReward(d,im,lines,psdTraining?.reward);
 if(/起点[:：]/.test(text)&&/终点[:：]/.test(text))await document.fonts.load(canvasFont('barlowSCRegular'));
 if(readDidiOrders(d,im,lines))return;
 recognizeAndroidBill(d,im,text);
 if(await readLocatedTicket(d,im,lines)){await detectStatusClock(d,im,lines);return}
 if(await readWechatReceivedTransfer(d,im,lines)){await detectStatusClock(d,im,lines);return}
 const layout=receiptLayout(text);
 if(layout&&await readReceiptLayout(d,im,lines,layout)){await detectStatusClock(d,im,lines);return}
 const ali=/支付宝|账户余额|余额宝|花呗|账单管理|支付奖励/.test(text);
 const merchantProfile=/交易详情/.test(text)&&/交易服务/.test(text)&&/支付时间/.test(text)&&/交易单号/.test(text)&&/商户单号/.test(text);
 const refundBill=!ali&&/全部账单/.test(text)&&/退款记录/.test(text)
  &&lines.filter(l=>l.x<d.w*.24&&/^(当前状态|商户全称|收单机构)$/.test(l.text)).length===3;
 const wx=merchantProfile||refundBill||/财付通|零钱|微信支付|零钱明细|群收款|申请转账电子凭证|查看往来交易|商家小程序|可在支持的商户扫码退款/.test(text)||(!ali&&/账单服务|转账单号/.test(text))||(/外语凭证|外币凭证|标价/.test(text)&&/商户全称/.test(text)&&/交易单号|易单号/.test(text));
 if(wx===ali||!/(账单|交易|付款|支付成功|转账)/.test(text)){await detectStatusClock(d,im,lines);if(d.recognitionMode!=='ocr')await scanUnknownLines(d,im,lines);return}
 d.ocrRead=true;d.app=wx?'微信':'支付宝';d.evidence=d.evidence||'系统待复核';
 if(ali&&(psdTraining?.uniformBill||psdTraining?.reward?.uniformBill||d.system==='iOS'&&/中国光大银行信用购/.test(text)&&/美团App/i.test(text)&&/收款方全称/.test(text)))d.uniformBillFont=true;
 const exchange=wx&&lines.some(l=>/^(?:市场)?汇率$/.test(l.text))&&/标价/.test(text);
 if(exchange&&!statusGeometry(im)){d.croppedBill=true;d.device=d.system='待确认';d.evidence='微信外币账单 · 状态栏不可见'}
 const alipayHeader=ali&&lines.some(l=>l.text==='账单详情'&&l.y<d.h*.2);
 if(alipayHeader&&d.device==='待确认'&&d.system==='待确认'&&stackedIosSignal(im)){
  Object.assign(d,{device:'苹果',system:'iOS',evidence:'iOS 状态栏 · 型号待复核'});
 }
 const alipayDetails=alipayHeader&&d.system==='iOS';
 if(alipayDetails){
  await recoverAlipayLabels(d,im,lines);
  await detectAlipayBodyFont(d,im,lines);
  if(!d.layout){d.layout='消费账单详情';d.fieldLayout=true}
 }
 const money=lines.filter(l=>l.y<d.h*.64&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.18&&l.y>d.h*.015&&l.h>d.w*.035&&(/^[+−–—-]?[\d,.]{3,17}$/.test(l.text)||/^[+−–—-]?[\dA-Za-z/,]{1,14}\.[\dOoIl]{2}$/.test(l.text))).sort((a,b)=>b.h-a.h);
 if(money.length===1||(money.length>1&&money[0].h>money[1].h*1.3)){
  const l=money[0],s=l.text.replace(/^[−–—-]/,wx?'−':'-'),ink=readInkLine(im,l,s,'amount');
  if(ink){
   const digits=readBillDigits(im,ink,wx?['wcMedium','wcRegular']:['aliBill','sfDisplay','sfMedium']);
   const confident=billAmountText.test(s)&&s.length===ink.columns.length&&l.confidence>=65;
   let recovered=null;
   if(!digits&&!confident){
    if(ali&&s.includes('/'))recovered=await retryAlipayAmountGrouping(im,ink,s);
    recovered||=await verifyBillAmount(im,ink);
   }
   if(digits||confident||recovered){
    if(digits){ink.field.original=wx?digits.value:digits.value.replace('−','-');ink.field.font=digits.font}
    if(recovered)ink.field.original=wx?recovered.replace(/^-/,'−'):recovered;
    if(ali&&!wx){ink.field.original=restoreBillAmountGrouping(im,ink,ink.field.original)}
    d.fields.push(prepare(preserveColoredInk(im,ink.field),d));
   }
   d.theme=parseInt(ink.field.bg.slice(1,3),16)<128?'深色':'浅色'}
 }
 if(ali&&d.androidBillProfile&&!d.fields.some(f=>f.key==='amount')){
  // This card puts the main amount between the payee and the status label.
  const status=lines.find(l=>l.y<d.w*.78&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.08&&/^(还款成功|交易关闭|交易成功|退款成功|自动扣款成功)$/.test(l.text));
  if(status){
   const ink=readInkLine(im,{x:d.w*.16,y:status.y-d.w*.115,w:d.w*.68,h:d.w*.085},'','amount');
   if(ink&&ink.field.h>d.w*.042&&ink.field.h<d.w*.082){
    const result=await readBodyValue(im,ink.field,'0123456789.-+',54);
    if(result&&/^[+-]?[0-9]+[.][0-9]{2}$/.test(result.text)){
     ink.field.original=result.text;ink.field.font='aliBill';d.fields.push(prepare(ink.field,d));
    }
   }
  }
 }
 if(!d.fields.some(f=>f.key==='amount')){
  const status=alipayDetails&&alipayBillStatus(d,lines);
  const ink=await locateBillAmount(d,im,lines,status);
  if(ink){
   if(wx)ink.field.original=ink.field.original.replace(/^-/,'−');
   d.theme=parseInt(ink.field.bg.slice(1,3),16)<128?'深色':'浅色';
   d.fields.push(prepare(preserveColoredInk(im,ink.field),d));
  }
 }
 const xiaomiTimes=ali&&d.device==='小米'?await readXiaomiAlipayTimes(d,im,lines):new Set();
 for(const l of lines){
  if(xiaomiTimes.has(l))continue;
  const date=l.text.match(/^(?:创建时间|支付时间|转账时间|交易时间)?(\d{4}(?:年\d{1,2}月\d{1,2}日|-\d{1,2}-\d{1,2}))(\d{1,2}:\d{2}:\d{2})$/);
  if(alipayDetails&&readAlipayPaymentTime(d,im,lines,l))continue;
  const receiptRow=lines.some(label=>label.text==='收款时间'&&label.x<l.x&&sameTextRow(label,l));
  if(date&&!receiptRow&&l.confidence>=70&&!d.dateParts&&!d.fields.some(f=>f.key===fullPaymentKey)){
   const [,day,time]=date,ink=readInkLine(im,l,day+time,'date');if(!ink)continue;
   const run=ink.columns.slice(-(day.length+time.length));
   if(run.length===day.length+time.length){
    const boundary=(run[day.length-1][1]+run[day.length][0])/2;
    const part=(x,end,s,k)=>readInkLine(im,{x:x+2,y:l.y,w:end-x-4,h:l.h},s,k);
    const dayInk=part(run[0][0],Math.floor(boundary)-Math.ceil(l.h*.12),day,'date');
    const timeInk=part(Math.ceil(boundary)+Math.ceil(l.h*.12),run.at(-1)[1],time,'time');
    if(dayInk)deriveDate(d,dayInk.field);
    if(timeInk&&timeInk.columns.length===time.length)d.fields.push(prepare(timeInk.field,d));
   }
  }
  const rowHasLabel=lines.some(other=>(/^(?:交易|转账)单号$/.test(other.text)||exchange&&other.text==='易单号')&&Math.abs(other.y-l.y)<Math.max(other.h,l.h)*.5);
  if(!d.fields.some(f=>f.key==='order')&&rowHasLabel&&/^\d{12,48}$/.test(l.text)){
   const ink=await readOrderInk(im,l,75,d.device);
   if(ink){
    const next=lines.filter(n=>n.y>l.y+l.h*.75&&n.y<l.y+l.h*2.6&&Math.abs(n.x-l.x)<l.h*.65).sort((a,b)=>a.y-b.y)[0];
    const labeled=next&&lines.some(n=>n.x<l.x&&billDetailLabels.test(n.text)&&sameTextRow(n,next));
    if(next&&!labeled&&/^\d+$/.test(next.text)&&l.text.length+next.text.length<=48){
     const tail=await readOrderInk(im,next,65);
     if(!tail)continue;
     ink.field.wrappedRows=[{...ink.field},tail.field];ink.field.original+=tail.field.original;
    }
    d.fields.push(prepare(ink.field,d));
   }
  }
 }
 if(ali)await readAlipayOrderRows(d,im,lines);
 if(wx)d.wechatLayout=merchantProfile?'商家详情':classifyWechat(d,im,lines);
 await readBillBody(d,im,lines);
 if(wx){
  for(const field of d.mainText){
   if(field.role!=='商品'||!/^A\d{3}\d{14}\d{4,18}$/.test(field.original))continue;
   const match=orderPattern(d,field);
   const clock=paymentDigits(d,'original').clock;
   if(match?.i===4&&clock&&field.original.slice(12,16)===clock.slice(0,4))field.linkedProductCode=true;
  }
 }
 if(merchantProfile){
  const label=lines.find(l=>l.text.includes('小程序')&&l.x<d.w*.25&&l.y<d.h*.4);
  const name=label&&lines.find(l=>l.x>d.w*.55&&sameTextRow(l,label));
  if(name){const ink=readInkLine(im,name,name.text,'body'+d.mainText.length);
   if(ink)d.mainText.push(prepare({...ink.field,role:'小程序名称',font:'pf',defaultAlign:'right'},d))}
 }
 if(d.wechatLayout==='商家详情'){
  const heading=d.mainText.find(f=>f.role==='商户名称');
  if(heading&&!androidBrand(d))await fitWeight(d,heading,['pf','pfMedium','pfSemi'],[0]);
 }
 if(exchange)await readExchangeFields(d,im,lines);
 if(!d.croppedBill)await detectStatusClock(d,im,lines);
}
const billDetailLabels=/^(创建时间|订单号|订单金额|(?:[\p{Script=Han}]{0,12}立减金?|优惠金额|优惠券|优惠|折扣)|清算机构|零钱余额|收款方式|对方账户|转账备注|标价|市场汇率|汇率|当前状态|交易状态|商品(?:说明|名称)?|商[户家](?:全称|名称|单号|订单号)|收单机构|支付方式|付款方式|收款方(?:全称|备注)|交易(?:类型|说明)|备注|付款说明|转账说明|收款时间|支付时间|乘车时间|交易时间|转账时间|交易单号|转账单号)$/u;
function splitBillDetails(line,width){
 if(line.words.length<2||line.x>width*.24)return [line];
 for(let i=1;i<line.words.length;i++){
  const prefix=line.words.slice(0,i).map(w=>w.text).join('').replace(/\s/g,'');
  if(!billDetailLabels.test(prefix)||line.words[i].x<width*.23)continue;
  return [line.words.slice(0,i),line.words.slice(i)].map(words=>({...union(words),words,text:words.map(w=>w.text).join('').replace(/\s/g,''),confidence:line.confidence}));
 }
 return [line];
}
function alipayBillStatus(d,lines){
 return lines.find(l=>l.y>d.h*.23&&l.y<d.h*.49&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.1&&
  /^(交易成功|支付成功|自动扣款成功|退款成功|交易关闭|还款成功)$/.test(l.text));
}
async function recoverAlipayLabels(d,im,lines){
 const status=alipayBillStatus(d,lines);
 const bottom=lines.find(l=>l.x<d.w*.24&&/^(账单管理|推荐服务)$/.test(l.text))?.y??d.h;
 const right=lines.filter(l=>l.x>=d.w*.245&&l.x<d.w*.49&&l.y>(status?status.y+status.h:d.h*.34)&&l.y<bottom&&
  l.h>=d.w*.015&&l.h<=d.w*.06&&
  (l.confidence>=55||/^[+−–—-]?[0-9A-Za-z,()]+\.[0-9]{2}$/.test(l.text)));
 for(const line of right){
  if(lines.some(l=>l.x<d.w*.24&&billDetailLabels.test(l.text)&&sameTextRow(l,line)))continue;
  const x=Math.floor(d.w*.052),edge=Math.min(line.x-line.h*.3,d.w*.29);
  const bounds={x,y:Math.floor(line.y-line.h*.23),w:Math.floor(edge-x),h:Math.ceil(line.h*1.47)};
  const ink=readInkLine(im,bounds,'','detailLabel');
  if(!ink||ink.field.h<line.h*.48||ink.field.h>line.h*1.4)continue;
  const numeric=/^[+−–—-]?[0-9A-Za-z,()]+\.[0-9]{2}$/.test(line.text);
  for(const height of numeric?[40,52,32]:[40]){
   const read=await readBodyValue(im,ink.field,'',height,58).catch(()=>null);
   if(read&&billDetailLabels.test(read.text)){
    lines.push({...ink.field,text:read.text,confidence:read.confidence,words:[]});
    break;
   }
  }
 }
}
function alipayBodyFont(d){return d.uniformBillFont?'pf':'sfDisplay'}
function stackedIosSignal(im){
 const clock=statusGeometry(im)?.box;
 if(!clock)return false;
 const x=Math.round(im.width*.69),y=Math.max(0,Math.round(clock.y-clock.h*.32));
 const w=Math.round(im.width*.22),h=Math.round(clock.h*1.65);
 const {data,width,height}=ticketRegion(im,{x,y,w,h});
 const bg=data[1];
 const ink=(x,y)=>Math.abs(data[(y*width+x)*4+1]-bg)>84;
 const runs=inkColumnBounds({width,height,ink});
 const bars=runs.slice(0,4);
 if(bars.length!==4||bars.some((bar,i)=>bar.w<clock.h*.14||bar.w>clock.h*.31||
  (i&&(bar.x-bars[i-1].right>clock.h*.25||bar.y>=bars[i-1].y||Math.abs(bar.bottom-bars[0].bottom)>clock.h*.08))))return false;
 return bars.every(bar=>{
  const column=bar.x+Math.floor(bar.w/2);
  let segments=0,inside=false;
  for(let row=bar.y;row<bar.bottom;row++){
   const active=ink(column,row);
   if(active&&!inside)segments++;
   inside=active;
  }
  return segments===2;
 });
}
async function detectAlipayBodyFont(d,im,lines){
 if(d.uniformBillFont)return;
 const roles=['订单金额','优惠金额','支付时间'];
 const number=(line,role)=>{
  const text=line.text.replace(/[−–—]/g,'-');
  return role==='支付时间'?/^\d{4}-\d{2}-\d{2}\d{2}:\d{2}:\d{2}$/.test(text):billAmountText.test(text);
 };
 const rows=[];
 for(const label of lines){
  if(label.x>d.w*.24)continue;
  const role=/立减金?|优惠金额|^折扣$|^优惠券$/.test(label.text)?'优惠金额':label.text;
  if(!roles.includes(role)||rows.some(row=>row.role===role))continue;
  const line=lines.find(r=>r.x>label.x+label.w&&r.x<d.w*.61&&r.confidence>=66&&sameTextRow(label,r)&&number(r,role));
  if(line)rows.push({line,role});
 }
 if(rows.length<2)return;
 const fonts=['pf','sfDisplay'],digits='0123456789';
 if(typeof resolveLocalRenderFont==='function'){
  const ready=await Promise.all(fonts.map(font=>resolveLocalRenderFont(font,digits).catch(()=>'')));
  if(ready.some(state=>!['verified','system'].includes(state)))return;
 }else{
  const ready=await Promise.all(fonts.map(font=>document.fonts.load(canvasFont(font),digits).catch(()=>[])));
  if(ready.some((faces,i)=>!faces.some(face=>face.family===fonts[i])))return;
 }
 const votes=[];
 for(const {line} of rows){
  const original=line.text.replace(/\s/g,'');
  const box=readInkLine(im,line,original,'bodyTypeface',2)?.field;
  const glyphs=box&&billDigitFingerprints(im,box,original);
  if(!glyphs||glyphs.length<4)continue;
  const [pf,sf]=fonts.map(font=>glyphs.reduce((sum,g)=>sum+digitFingerprintError(g,font,g.char),0)/glyphs.length);
  if(Math.min(pf,sf)<.17&&Math.abs(sf-pf)>=.012&&Math.abs(sf-pf)>=.12*Math.max(sf,pf))votes.push(Math.sign(sf-pf));
 }
 if(votes.length>=2&&votes.every(vote=>vote===1))d.uniformBillFont=true;
}
function normalizedDigitInk(image,x,y,w,h){
 const c=makeCanvas(20,24),ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,x,y,w,h,0,0,20,24);
 return ctx.getImageData(0,0,20,24).data;
}
function billDigitFingerprints(im,box,original){
 const {runs,alpha}=symbolInk(im,box);
 if(runs.length!==original.length)return null;
 return runs.flatMap((run,i)=>{
  const char=original[i],w=run.right-run.x,h=run.bottom-run.y;
  if(!/^\d$/.test(char)||h<box.h*.69||w<3)return [];
  const patch=makeCanvas(w,h),p=patch.getContext('2d'),pixels=p.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)pixels.data[4*(y*w+x)+3]=255*alpha(run.x+x,run.y+y);
  p.putImageData(pixels,0,0);
  return [{char,pixels:normalizedDigitInk(patch,0,0,w,h),ratio:w/h}];
 });
}
const normalizedBillDigits=new WeakMap();
function digitFingerprintError(glyph,font,char){
 const ref=renderedInk({font,px:100,edge:0,color:'#000000'},char);
 if(!ref)return Infinity;
 if(!normalizedBillDigits.has(ref))normalizedBillDigits.set(ref,normalizedDigitInk(ref.c,ref.l,ref.u,ref.w,ref.h));
 const expected=normalizedBillDigits.get(ref),observed=glyph.pixels;
 let error=0;
 for(let i=3;i<observed.length;i+=4)error+=Math.abs(observed[i]-expected[i]);
 return error/(255*observed.length/4)+.15*Math.abs(glyph.ratio-ref.w/ref.h);
}
function billDigitsAgreeWithInk(im,field,text,font){
 const glyphs=billDigitFingerprints(im,field,text);
 return glyphs?.length===(text.match(/\d/g)||[]).length&&glyphs.every(glyph=>{
  const expected=digitFingerprintError(glyph,font,glyph.char);
  return expected<.2&&Array.from('0123456789').every(char=>glyph.char===char||expected<digitFingerprintError(glyph,font,char));
 });
}

async function readXiaomiAlipayTimes(d,im,lines){
 const handled=new Set(),font='packmiRegular400';
 const digits='0123456789';
 const ready=typeof resolveLocalRenderFont==='function'
  ?['verified','system'].includes(await resolveLocalRenderFont(font,digits))
  :(await document.fonts.load(canvasFont(font),digits).catch(()=>[])).some(face=>face.family===font);
 if(!ready)return handled;
 for(const [role,key] of [['支付时间',fullPaymentKey],['乘车时间','bodyRideTime']]){
  const label=lines.find(l=>l.text===role&&l.x<d.w*.24);
  if(!label)continue;
  const line=lines.find(l=>l.x>label.x+label.w&&sameTextRow(label,l)&&/^\d{4,5}[-−–—]\d{2}[-−–—]\d{2}\s*\d{2,3}:\d{2,3}:\d{2,3}$/.test(l.text));
  const ink=line&&readInkLine(im,line,line.text,key);
  if(!ink)continue;
  const value=readXiaomiTimestampInk(im,ink.field,font);
  if(!value)continue;
  const field=prepare({...ink.field,original:value,role,font,defaultAlign:'left',
   stableNumericRow:true,timestampSourceGaps:true},d);
  const px=100*field.h/measure(font,value).h;
  Object.assign(field,{font,refFont:font,px,basePx:px});
  d.fields.push(field);handled.add(line);
 }
 return handled;
}
function readXiaomiTimestampInk(im,field,font){
 const pattern='0000-00-00 00:00:00';
 const {runs}=symbolInk(im,field);
 const hyphen=i=>runs[i].bottom-runs[i].y<field.h*.25;
 const colon=i=>runs[i].right-runs[i].x<field.h*.3;
 if(runs.length!==18||![4,7].every(hyphen)||![12,15].every(colon))return null;
 const glyphs=billDigitFingerprints(im,field,pattern.replace(' ',''));
 if(glyphs?.length!==14)return null;
 const digits=[];
 for(const glyph of glyphs){
  const ranked=Array.from('0123456789',digit=>({digit,error:digitFingerprintError(glyph,font,digit)}))
   .sort((a,b)=>a.error-b.error);
  if(ranked[0].error>.20||ranked[1].error-ranked[0].error<.012)return null;
  digits.push(ranked[0].digit);
 }
 let index=0;
 const value=pattern.replace(/0/g,()=>digits[index++]);
 return validDay(digits.slice(0,8).join(''))&&fullPaymentParts(value)?value:null;
}
function readAlipayPaymentTime(d,im,lines,line){
 if(d.fields.some(f=>f.key===fullPaymentKey))return false;
 const label=lines.find(l=>l.text==='支付时间'&&l.x<line.x&&sameTextRow(l,line));
 const text=line.text.replace(/[−—]/g,'–').replace(/^(\d{4}[-–]\d{2}[-–]\d{2})(?=\d{2}:)/,'$1 ');
 const parts=fullPaymentParts(text);
 if(!label||!parts||!validDay(parts[1]+parts[3]+parts[5])||line.confidence<70)return false;
 const ink=readInkLine(im,line,text,fullPaymentKey);
 if(!ink)return false;
 d.fields.push(prepare({...ink.field,role:'支付时间',font:alipayBodyFont(d),stableNumericRow:true},d));
 return true;
}
function alipayOrderKey(label){
 if(label==='订单号')return 'order';
 if(/^商[户家](订单号|单号)$/.test(label))return 'merchantOrder';
 return null;
}
async function readAlipayOrderRows(d,im,lines){
 const end=lines.find(l=>l.x<d.w*.24&&l.text==='账单管理')?.y??d.h;
 const values=lines.filter(l=>l.x>=d.w*.23&&l.y>d.h*.23&&l.y<end&&/^[A-Za-z0-9_-]{4,64}$/.test(l.text));
 for(const line of values){
  const label=lines.find(l=>l.x<d.w*.24&&l.x+l.w<line.x&&sameTextRow(l,line)&&alipayOrderKey(l.text));
  let key=label&&alipayOrderKey(label.text);
  // Full-page OCR often clips the last character or misses faint labels.
  // Re-read the left side of the same row only beside a long ID candidate.
  if(!key&&line.h>=d.w*.017&&line.w>line.h*6&&(line.text.match(/[0-9]/g)||[]).length>=12){
   const x=Math.round(d.w*.052),y=Math.floor(line.y-line.h*.36);
   const box={x,y,w:Math.round(d.w*.20),h:Math.round(line.h*1.78)};
   const ink=readInkLine(im,box,'','orderLabel');
   if(ink){
    const text=await readBodyValue(im,ink.field,'',40,82).catch(()=>null);
    key=alipayOrderKey(text?.text);
   }
  }
  if(!key||d.fields.some(f=>f.key===key))continue;
  const numeric=key==='order';
  const format=numeric?/^[0-9]{12,64}$/:/^[A-Za-z0-9_-]{4,64}$/;
  if(!format.test(line.text))continue;
  const ink=readInkLine(im,line,line.text,key);
  if(!ink)continue;
  const {field,columns}=ink;
  if(line.confidence<80||line.text.length!==columns.length){
   const alphabet=numeric?'0123456789':'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
   const reads=await verifyOcrColumns(im,ink,alphabet);
   if(!reads||!format.test(reads))continue;
   field.original=reads;
  }
  d.fields.push(prepare({...field,defaultAlign:'left',font:d.system==='iOS'?alipayBodyFont(d):field.font},d));
 }
}
// A long OCR run can contain duplicated characters. Require independent
// scale agreement and the observed number of separate ink columns.
async function verifyOcrColumns(im,ink,alphabet){
 const {field,columns}=ink,n=columns.length;
 if(n<10||n>48||field.h<16)return null;
 const votes=new Map();
 for(const height of [44,64,40]){
  const candidate=await readBodyValue(im,field,alphabet,height);
  if(candidate?.text.length!==n||!Array.from(candidate.text).every(ch=>alphabet.includes(ch)))continue;
  if(votes.has(candidate.text))return candidate.text;
  votes.set(candidate.text,true);
 }
 if(alphabet!=='0123456789')return null;
 let value='';
 for(let i=0;i<n;i+=5){
  const start=columns[i][0],count=Math.min(5,n-i);
  const r={...field,x:start,w:columns[i+count-1][1]-start};
  const a=await readBodyValue(im,r,alphabet,44),b=await readBodyValue(im,r,alphabet,60);
  if(!a||a.text!==b?.text||a.text.length!==count||!/^\d+$/.test(a.text))return null;
  value+=a.text;
 }
 return value;
}
async function readColumnDigits(im,ink,font){
 const {field,columns}=ink;
 if(columns.length<12||columns.length>48||field.h<16||field.h>90)return null;
 await document.fonts.load(canvasFont(font),'0123456789');
 const bg=parseInt(field.bg.slice(1,3),16),fg=parseInt(field.color.slice(1,3),16);
 if(Math.abs(bg-fg)<80)return null;
 const templates=Array.from('0123456789',digit=>renderedInk({font,color:'#000000',edge:0,px:field.h},digit));
 if(templates.some(g=>!g))return null;
 let text='';
 for(const [x,end] of columns){
  const w=end-x,h=field.h;if(w<3||w>h)return null;
  const pix=ticketRegion(im,{x,y:field.y,w,h}).data;
  const c=makeCanvas(w,h),ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.imageSmoothingQuality='high';
  const scores=templates.map((g,digit)=>{
   ctx.clearRect(0,0,w,h);ctx.drawImage(g.c,g.l,g.u,g.w,g.h,0,0,w,h);
   const mask=ctx.getImageData(0,0,w,h).data;
   let error=0;
   for(let i=0;i<w*h;i++)error+=Math.abs(mask[4*i+3]/255-Math.max(0,Math.min(1,(pix[4*i+1]-bg)/(fg-bg))));
   return {digit,error:error/(w*h)+.15*Math.abs(Math.log(w*g.h/(h*g.w)))};
  }).sort((a,b)=>a.error-b.error);
  if(scores[0].error>.21||scores[1].error-scores[0].error<.035)return null;
  text+=scores[0].digit;
 }
 return text;
}
async function readOrderInk(im,line,minConfidence,device){
 const ink=readInkLine(im,line,line.text,'order');
 if(!ink||line.confidence>=minConfidence)return ink;
 const {field,columns}=ink;
 const digits='0123456789';
 const whole=await readBodyValue(im,field,digits);
 if(whole&&whole.confidence>=75&&whole.text===line.text)return ink;
 if(columns.length!==line.text.length){
  if(device!=='小米')return null;
  const verified=await readColumnDigits(im,ink,'packmiRegular400')||await verifyOcrColumns(im,ink,digits);
  if(!verified)return null;
  field.original=verified;
  return ink;
 }
 let value='';
 for(let i=0;i<columns.length;){
  const remaining=columns.length-i;
  const count=remaining===4?2:Math.min(3,remaining);
  const x=columns[i][0],w=columns[i+count-1][1]-x;
  const part=await readBodyValue(im,{...field,x,w},digits);
  if(!part||part.confidence<70||!/^\d+$/.test(part.text)||part.text.length!==count)return null;
  value+=part.text;i+=count;
 }
 field.original=value;
 return ink;
}
async function readBodyValue(im,r,whitelist='',inkHeight=32,minConfidence=60){
 const pad=16,scale=inkHeight/r.h;
 const c=makeCanvas(Math.ceil(r.w*scale)+2*pad,inkHeight+2*pad),t=c.getContext('2d');
 t.fillStyle=r.bg;t.fillRect(0,0,c.width,c.height);t.drawImage(im,r.x,r.y,r.w,r.h,pad,pad,r.w*scale,inkHeight);
 const result=billLines(await readBillText(await(await blobOf(c,'image/png')).arrayBuffer(),true,whitelist),1,1);
 return result.length===1&&result[0].confidence>=minConfidence?result[0]:null;
}
function joinMerchantOrderRows(d){
 const order=d.fields.find(f=>f.key==='merchantOrder');
 if(!order||order.wrappedRows)return;
 const rows=[order];
 for(const f of d.mainText){
  const prev=rows.at(-1);
  if(!/^商[户家](订单号|单号)$/.test(f.role)||!/^[-_A-Za-z0-9]+$/.test(f.original)||f.addedText||f.groupKey||changed(f))continue;
  if(f.y<prev.y+prev.h*.8||f.y>prev.y+prev.h*2.6||Math.abs(f.x-prev.x)>prev.h*.65)continue;
  rows.push(f);
 }
 if(rows.length<2)return;
 order.wrappedRows=rows.map(({x,y,w,h,original})=>({x,y,w,h,original}));
 const tail=rows.slice(1);
 order.original+=tail.map(f=>f.original).join('');
 order.value+=tail.map(f=>f.value).join('');
 d.mainText=d.mainText.filter(f=>!tail.includes(f));
}
async function readAlipayReward(d,im,lines,sample){
 const line=sample||lines.find(l=>/^[vV√，、]?立即领取\d{1,6}积分$/u.test(l.text)&&l.confidence>=50);
 if(!line)return;
 const original=line.text.replace(/^[vV√，、]/u,'');
 const x=Math.max(0,Math.floor(line.x-line.h*3)),y=Math.max(0,Math.floor(line.y-line.h));
 const w=Math.min(im.width-x,Math.ceil(line.x+line.w+line.h*1.5-x));
 const h=Math.min(im.height-y,Math.ceil(line.y+line.h*2-y));
 const {data}=ticketRegion(im,{x,y,w,h});
 const pixel=(col,row)=>data.subarray((row*w+col)*4,(row*w+col)*4+3);
 const warm=(col,row)=>{
  const [r,g,b]=pixel(col,row);
  return r>170&&r-b>12&&g-b>3;
 };
 const cx=Math.floor(line.x+line.w*.55-x),cy=Math.floor(line.y+line.h*.5-y);
 const tolerance=Math.ceil(line.h*.13);
 const horizontal=col=>{
  for(let row=cy-tolerance;row<=cy+tolerance;row++)if(warm(col,row))return true;
  return false;
 };
 const vertical=row=>{
  for(let col=cx-tolerance;col<=cx+tolerance;col++)if(warm(col,row))return true;
  return false;
 };
 if(!horizontal(cx))return;
 let l=cx,r=cx,t=cy,b=cy;
 while(l>0&&horizontal(l-1))l--;
 while(r<w-1&&horizontal(r+1))r++;
 while(t>0&&vertical(t-1))t--;
 while(b<h-1&&vertical(b+1))b++;
 const box={x:x+l,y:y+t,w:r-l+1,h:b-t+1};
 if(box.w<line.w*.9||box.h<line.h*.85||box.h>line.h*2.4||l===0||r===w-1)return;
 const hasIcon=line.text!==original;
 const roi={x:Math.floor(line.x+(hasIcon?line.h*.9:0)),y:Math.floor(line.y),w:Math.ceil(line.w-(hasIcon?line.h*.9:0)),h:Math.ceil(line.h)};
 const ink=readInkLine(im,roi,original,'reward'+d.fields.length);
 if(!ink||ink.field.x<=box.x+box.h*.50||ink.field.x+ink.field.w>=box.x+box.w+2)return;
 const hex=values=>'#'+Array.from(values,v=>v.toString(16).padStart(2,'0')).join('');
 const iconWidth=Math.max(0,ink.field.x-box.x-3);
 const pill={...box,color:hex(pixel(cx,t+Math.floor(box.h*.13))),outside:hex(pixel(l-1,Math.max(0,t-3))),iconWidth};
 const parts=await mixedAnnotationFields(d,im,{...preserveColoredInk(im,ink.field),role:'领取积分',defaultAlign:'left'});
 if(parts.length!==3||!/^\d+$/.test(parts[1].original)){
  d.ticketGroups=(d.ticketGroups||[]).filter(g=>!g.parts.some(p=>parts.some(f=>f.key===p.key)));
  return;
 }
 parts[1].role='积分数';
 d.fields.push(...parts);
 const group=d.ticketGroups.find(g=>g.parts[0]?.key===parts[0].key);
 group.pill=pill;
}

function alipayTrailingArrow(im,field){
 const region={...field,w:Math.min(im.width-field.x,field.w+Math.ceil(field.h*.65))};
 const {data,width,height}=ticketRegion(im,region);
 const background=parseInt(field.bg.slice(3,5),16),color=parseInt(field.color.slice(3,5),16);
 if(background-color<45)return null;
 const columns=[];
 for(let x=0;x<width;x++){
  const ys=[];
  for(let y=0;y<height;y++)if(data[(y*width+x)*4+1]<background-40)ys.push(y);
  if(!ys.length)continue;
  const last=columns.at(-1);
  if(last?.right===x){last.right++;last.top=Math.min(last.top,ys[0]);last.bottom=Math.max(last.bottom,ys.at(-1))}
  else columns.push({left:x,right:x+1,top:ys[0],bottom:ys.at(-1)});
 }
 const arrow=columns.at(-1),before=columns.at(-2);
 if(!before||arrow.left<field.w*.70||arrow.left-before.right<height*.12||
    arrow.right-arrow.left>height*.7||(arrow.bottom-arrow.top)<height*.35)return null;
 const rightmost=y0=>{
  let right=-1;
  for(let y=y0;y<y0+Math.max(1,Math.floor(height*.10));y++)for(let x=arrow.left;x<arrow.right;x++)
   if(y<height&&data[(y*width+x)*4+1]<background-40)right=Math.max(right,x);
  return right;
 };
 const flank=Math.floor((arrow.bottom-arrow.top)*.78);
 const peak=rightmost(Math.floor((arrow.top+arrow.bottom)/2)-1);
 if(peak<0||peak-rightmost(arrow.top)<2||peak-rightmost(arrow.top+flank)<2)return null;
 return {textWidth:before.right,patch:{x:field.x+arrow.left-1,y:field.y+arrow.top-1,
  w:arrow.right-arrow.left+2,h:arrow.bottom-arrow.top+3,original:'',locked:true,bg:field.bg}};
}

function joinAlipayHeaderText(d,lines,limit){
 const rows=[];
 const eligible=lines.filter(l=>l.y+l.h<limit&&limit-l.y-l.h<d.w*.19&&
  l.x>d.w*.10&&l.x+l.w<d.w*.90&&/[\p{L}]/u.test(l.text)&&l.confidence>=52)
  .sort((a,b)=>a.x-b.x);
 for(const line of eligible){
  const row=rows.find(group=>{
   const prev=group.at(-1),gap=line.x-prev.x-prev.w;
   return gap>=-prev.h*.5&&gap<prev.h*.65&&sameTextRow(line,prev);
  });
  if(row)row.push(line);
  else rows.push([line]);
 }
 return rows.map(parts=>parts.length===1?parts[0]:{
  ...union(parts),words:parts.flatMap(l=>l.words),text:parts.map(l=>l.text).join(''),
  confidence:parts.reduce((sum,l)=>sum+l.confidence,0)/parts.length,parts,
 }).filter(l=>Math.abs(l.x+l.w/2-d.w/2)<d.w*.12&&l.text.length>=2).sort((a,b)=>b.y-a.y)[0];
}
async function readBillBody(d,im,lines){
 const flat=lines.slice().sort((a,b)=>a.y-b.y);
 const labels=flat.filter(l=>l.x<d.w*.24&&billDetailLabels.test(l.text));
 const amount=d.fields.find(f=>f.key==='amount'),first=labels[0];
 if(!first&&!amount&&!(d.app==='支付宝'&&alipayBillStatus(d,flat)))return;
 const end=flat.find(l=>first&&l.y>first.y&&l.x<d.w*.28&&/^(账单服务|交易服务|账单管理|商家小程序|商家电子小票|收款方服务)$/.test(l.text))?.y??d.h;
 const status=d.app==='支付宝'&&alipayBillStatus(d,flat);
 const headingLimit=amount?.y??(status?status.y-d.w*.10:0);
 const heading=headingLimit&&(d.app==='支付宝'?joinAlipayHeaderText(d,flat,headingLimit):
  flat.filter(l=>l.y+l.h<headingLimit&&headingLimit-(l.y+l.h)<d.w*.19&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.12&&l.text.length>=2&&l.confidence>=52).at(-1));
 if(heading?.parts){
  const used=new Set(heading.parts);
  for(let i=flat.length-1;i>=0;i--)if(used.has(flat[i]))flat.splice(i,1);
  flat.push(heading);
 }
 const avatar=findBillAvatar(d,im);
 const beside=avatar&&avatar.x<d.w*.22&&flat.find(l=>l.x>=avatar.x+avatar.size*.9&&l.x<avatar.x+avatar.size+d.w*.1&&Math.abs(l.y+l.h/2-avatar.y-avatar.size/2)<avatar.size*.32&&l.text.length>=2);
 // Short values can disappear completely in full-page OCR. Read their
 // label-aligned band independently, bounding it by adjacent detail rows.
 for(const label of labels.filter(l=>/^(支付方式|付款方式)$/.test(l.text))){
  if(flat.some(l=>l.x>label.x+label.w&&sameTextRow(label,l)))continue;
  const x=Math.ceil(label.x+label.w+label.h*.45);
  const roi={x,y:Math.floor(label.y-label.h*.12),w:Math.floor(d.w*.95)-x,h:Math.ceil(label.h*1.24)};
  const ink=readInkLine(im,roi,'','text');
  if(!ink||ink.field.h>label.h*1.5||ink.field.h<label.h*.55)continue;
  let value=await readBodyValue(im,ink.field);
  if(!value){
   for(const ref of samples.filter(s=>s.app===d.app)){
    const img=loadedImages.get(ref.src);if(!img)continue;
    const known=(ref.mainText||[]).find(f=>f.original==='零钱');
    if(!known||Math.abs(known.w/known.h-ink.field.w/ink.field.h)>.24)continue;
    if(ticketSimilarity(img,known,im,ink.field,false)>.79){value={text:known.original,confidence:95};break}
   }
  }
  if(value)flat.push({...ink.field,text:value.text,confidence:value.confidence});
 }
 const product=labels.find(l=>l.text==='商品'),next=product&&labels.find(l=>l.y>product.y+product.h);
 if(product&&next&&next.y-product.y>d.w*.085){
  const column=d.fields.find(f=>f.key==='year')?.x;
  if(column){
   const x=Math.max(0,Math.floor(column-d.w*.008)),y=Math.max(0,Math.floor(product.y-product.h*.35));
   const w=Math.floor(d.w*.95)-x,h=Math.floor(next.y-product.h*.35)-y;
   if(w>0&&h>0&&h<d.w*.65){
    const rgba=ticketRegion(im,{x,y,w,h}).data,bands=[];
    for(let j=0;j<h;j++){
     let count=0;for(let i=0;i<w;i++)if(rgba[(j*w+i)*4+1]<145)count++;
     if(count<2)continue;
     if(bands.length&&j-bands.at(-1)[1]<=3)bands.at(-1)[1]=j;else bands.push([j,j]);
    }
    const rows=bands.filter(([a,b])=>b-a>product.h*.36);
    if(rows.length>1){
     const parsed=[];
     for(const [a,b] of rows){
      const ink=readInkLine(im,{x,y:y+a,w,h:b-a+1},'','product');
      if(!ink)break;
      const text=await readBodyValue(im,ink.field);
      const calibrated=text?.text;
      if(!calibrated)break;
      parsed.push({...ink.field,original:calibrated,font:/^[\x20-\x7e]+$/.test(calibrated)?'sfText':'pf',role:'商品'});
     }
     if(parsed.length===rows.length){
      for(let i=flat.length-1;i>=0;i--)if(flat[i].x>=x-product.h*.5&&flat[i].y+flat[i].h/2>=y&&flat[i].y+flat[i].h/2<y+h)flat.splice(i,1);
      for(const row of parsed)d.mainText.push(...await mixedAnnotationFields(d,im,{...row,key:'body'+d.mainText.length}));
     }
    }
   }
  }
 }
 flat.sort((a,b)=>a.y-b.y);
 let last=null;
 for(const line of flat){
  if(line.y>=end||labels.includes(line))continue;
  const label=labels.find(l=>Math.abs(l.y+l.h/2-line.y-line.h/2)<Math.max(l.h,line.h)*.62&&line.x>l.x+l.w+2);
  const wrap=!label&&last&&line.y>=last.line.y+last.line.h*.8&&line.y-last.line.y-last.line.h<last.line.h*1.25&&Math.abs(line.x-last.line.x)<line.h*.6;
  const role=label?.text||(wrap?last.role:'');
  const merchantHeading=line===heading||line===beside;
  const description=amount&&first&&line.y>amount.y+amount.h&&line.y<first.y&&Math.abs(line.x+line.w/2-d.w/2)<d.w*.12;
  if(!role&&!merchantHeading&&!description||role==='标价'||role==='市场汇率'||role==='汇率')continue;
  if(role==='收款时间'){
   const match=line.text.match(/^(\d{4}年\d{1,2}月\d{1,2}日)((?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d)$/);
   if(match&&line.confidence>=70){
    const ink=readInkLine(im,line,line.text,'text'),cols=ink?.columns;
    if(cols&&cols.length>match[2].length){
     const cut=cols.length-match[2].length;
     for(const [left,right,value,title] of [[cols[0][0],cols[cut-1][1],match[1],'收款日期'],[cols[cut][0],cols.at(-1)[1],match[2],'收款时间']]){
      const pad=Math.ceil(line.h*.12)+1;
      const part=readInkLine(im,{x:left+pad,y:line.y,w:right-left-pad*2,h:line.h},value,'body'+d.mainText.length);
      if(!part)continue;
      const dateParts=title==='收款日期'&&splitDateInk(d,part.field);
      if(dateParts){
       const labels=['收款年份','年（单位）','收款月份','月（单位）','收款日','日（单位）'];
       dateParts.forEach((token,i)=>d.mainText.push(prepare({...part.field,...token,key:'body'+d.mainText.length,original:token.s,receiptRow:true,role:labels[i],font:i%2?'pf':'sfText'},d)));
      }else d.mainText.push(prepare({...part.field,receiptRow:true,role:title,font:'sfText'},d));
     }
    }
   }
   last=null;continue;
  }
  if(/时间$|^(交易|转账)单号$/.test(role))continue;
  if(!role&&(line.confidence<52||line.text.length<2))continue;
  const merchantId=!wrap&&/^商[户家](订单号|单号)$/.test(role);
  const orderKey=d.app==='支付宝'&&alipayOrderKey(role);
  if(orderKey&&d.fields.some(f=>f.key===orderKey&&sameTextRow(f,line))){last=null;continue}
  // OCR word boxes can stop inside the last Chinese glyph. Include the
  // adjacent side bearings before measuring ink and re-reading this line.
  const margin=line.h*.42;
  const start=line===beside?Math.max(line.x-margin,avatar.x+avatar.size+d.w*.012):line.x-margin;
  const detailAmount=d.app==='支付宝'&&d.system==='iOS'&&!wrap&&(/^(订单金额|优惠金额|.*立减金?|优惠券|优惠|折扣)$/.test(role));
  const ink=readInkLine(im,{...line,x:start,w:line.x+line.w+margin-start},line.text,'body'+d.mainText.length);
  if(!ink||ink.colored>.25&&!detailAmount)continue;
  const f=ink.field;
  const contrast=Math.abs(parseInt(f.bg.slice(1,3),16)-parseInt(f.color.slice(1,3),16));
  if(contrast<90)continue;
  if(detailAmount){
   if(line.x>d.w*.62||!/[0-9]/.test(line.text)||!/^[-+−–—=0-9A-Za-z,./)]+$/.test(line.text)){last=null;continue}
   const fromLine=line.text.replace(/^[−–—]/,'-');
   const value=billAmountText.test(fromLine)&&line.confidence>=60&&ink.columns.length===fromLine.length?
    fromLine:await verifyBillAmount(im,ink,true,d.uniformBillFont?'pf':null);
   if(value){
    const key=role==='订单金额'?'orderAmount':'discountAmount';
    const keyId=d.fields.some(field=>field.key===key)?'body'+d.mainText.length:key;
    const field=prepare({...preserveColoredInk(im,f),key:keyId,original:value,role:role==='订单金额'?role:'优惠金额',font:alipayBodyFont(d),defaultAlign:'left',stableNumericRow:true},d);
    (keyId===key?d.fields:d.mainText).push(field);
   }
   last=null;continue;
  }
  let refined=null;
  if(merchantHeading&&d.app==='支付宝'){
   if(line.confidence<85){
    const crop=await readBodyValue(im,f,'',46,70).catch(()=>null);
    if(crop&&crop.confidence>=line.confidence&&crop.text.length>=Math.ceil(line.text.length*.9))refined=crop;
   }
  }else refined=await readBodyValue(im,f).catch(()=>null);
  const text=/^[A-Za-z0-9_-]{2,}$/.test(line.text)&&line.confidence>=85?line.text:refined?.text||line.text;
  if(merchantId&&/^[A-Za-z0-9_-]{4,128}$/.test(text)&&!d.fields.some(f=>f.key==='merchantOrder')){
   const checked=d.device==='小米'&&ink.columns.length!==text.length&&await verifyOcrColumns(im,ink,'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-');
   d.fields.push(prepare({...f,key:'merchantOrder',original:checked||text},d));
  }else{
   const alignment=role?'left':undefined;
   const marker=d.app==='支付宝'&&/^(付款方式|支付方式)$/.test(role)?alipayTrailingArrow(im,f):null;
   const body={...f,original:marker?text.replace(/[>＞›❯〉》]+$/u,''):text,
    w:marker?marker.textWidth:f.w,role:role||(merchantHeading?'商户名称':'交易说明'),defaultAlign:alignment};
   const prepared=await mixedAnnotationFields(d,im,body);
   d.mainText.push(...prepared);
   if(marker&&prepared.length){
    const parts=prepared.map(field=>({...field}));
    parts.push({...marker.patch,key:f.key+'Chevron'});
    d.ticketGroups=(d.ticketGroups||[]).filter(group=>!group.parts.some(part=>prepared.some(field=>field.key===part.key)));
    d.ticketGroups.push({parts});
   }
  }
  last={line,role};
 }
 joinMerchantOrderRows(d);
}
function classifyWechat(d,im,lines){
 const text=lines.map(l=>l.text).join(' ');
 if(/交易详情/.test(text)&&/主页|留言|交易服务/.test(text))return '商家详情';
 const c=makeCanvas(32,64),ctx=c.getContext('2d');ctx.drawImage(im,0,0,32,64);
 const px=ctx.getImageData(0,0,32,64).data;
 const sample=row=>[2,3,27,28].map(x=>px[(row*32+x)*4+1]).sort((a,b)=>a-b)[2];
 const top=[5,7,10].map(sample).sort((a,b)=>a-b)[1],body=[19,23,27].map(sample).sort((a,b)=>a-b)[1];
 if(top>=200&&top<=249&&body-top>=7&&/交易详情|主页|留言/.test(text))return '商家详情';
 if(/全部账单|账单服务|账单/.test(text))return '普通账单';
 return '待确认';
}
function usesPaddedDay(d){return d.app==='支付宝'||d.app==='微信'&&d.wechatLayout==='商家详情'}
function paddedMonth(d){return d.app==='支付宝'||usesPaddedDay(d)&&/^0\d月/.test(findField(d,'md')?.original||'')}

async function readExchangeFields(d,im,lines){
 readExchangeDiscount(d,im,lines);
 for(const role of ['标价','市场汇率','汇率']){
  const label=lines.find(l=>l.text===role);
  if(!label)continue;
  const line=lines.find(l=>l.x>label.x+label.w&&Math.abs(l.y+l.h/2-label.y-label.h/2)<label.h*.65);
  if(!line)continue;
  const tokens=line.text.match(/[0-9.]+|[^0-9.]+/g);
  if(!tokens||!tokens.some(s=>/\d/.test(s)))continue;
  const run=readInkLine(im,line,line.text,'rate');if(!run)continue;
  // Numeric glyphs in these prices each occupy one ink island. Locate them
  // from the nearest end, leaving multi-stroke Chinese units untouched.
  const cols=run.columns;
  let i=0;
  for(const [n,s] of tokens.entries()){
   const number=/^[0-9.]+$/.test(s);
   let end=i+s.length;
   if(!number&&n===tokens.length-1)end=cols.length;
   else if(!number){const next=tokens[n+1];if(s.endsWith('=')){
    const eq=cols.findIndex(([x,r],j)=>j>=i&&r-x>line.h*.33&&(()=>{const g=readInkLine(im,{x:x+2,y:line.y+2,w:r-x-4,h:line.h-4},'=', 'eq');return g&&g.field.h<line.h*.50})());
    if(eq>=0)end=eq+1;
   }}
   if(end<=i||end>cols.length)break;
   const x=cols[i][0],right=cols[end-1][1],tile=ticketRegion(im,{x,y:run.field.y,w:right-x,h:run.field.h});
   let top=tile.height,bottom=-1;
   for(let y=0;y<tile.height;y++)for(let k=0;k<tile.width;k++)if(tile.data[(y*tile.width+k)*4+1]<135){top=Math.min(top,y);bottom=Math.max(bottom,y)}
   i=end;if(bottom<top)continue;
   const f=prepare({...run.field,x,y:run.field.y+top,w:right-x,h:bottom-top+1,key:'body'+d.mainText.length,role:role+(number?'数字':'单位'),original:s,font:number?'wcRegular':'pf'},d);
   if(number&&s.length>2)await fitWeight(d,f,['wcRegular','sfText','sfDisplay','wcMedium'],[0]);
   d.mainText.push(f);
  }
 }
 if(!d.fields.some(f=>f.key==='amount')){
  const l=lines.filter(l=>l.y<d.h*.25&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.10&&/\d/.test(l.text)).sort((a,b)=>b.h-a.h)[0];
  if(l){const ink=readInkLine(im,l,l.text,'amount');
   if(ink){const val=await readBodyValue(im,ink.field,'-0123456789.',48);
    const amount=exchangeAmountGlyphs(im,ink)||(val&&val.text.length===ink.columns.length&&/^-?\d+\.\d{2}$/.test(val.text)?val.text:null);if(amount){
     d.fields.unshift(prepare({...ink.field,original:amount.replace(/^-/,'−')},d));d.theme='浅色';
    }
   }
  }
 }
}
function exchangeAmountGlyphs(im,ink){
 const {field,columns}=ink,read=[];
 for(const [x,right] of columns){
  const w=right-x,tile=ticketRegion(im,{x,y:field.y,w,h:field.h}),points=tile.data;
  let a=field.h,b=-1;for(let y=0;y<field.h;y++)for(let i=0;i<w;i++)if(points[(y*w+i)*4+1]<128){a=Math.min(a,y);b=Math.max(b,y)}
  const h=b-a+1;if(h<=0)return null;
  if(h<field.h*.32){read.push(w>h*2?'−':'.');continue}
  const box={s:'0',w,h};let best={error:Infinity};
  for(const digit of '0123456789'){
   box.s=digit;const g=raster({font:'wcMedium',refFont:'wcMedium',px:100,basePx:100,aa:'smooth',tracking:0,edge:0},box,digit,'#000');
   const mask=g.c.getContext('2d').getImageData(3,3,w,h).data;let error=0;
   for(let k=0;k<w*h;k++)error+=Math.abs(mask[k*4+3]/255-Math.min(1,(255-points[(a*w+k)*4+1])/230));
   error/=w*h;if(error<best.error)best={digit,error};
  }
  if(best.error>.26)return null;read.push(best.digit);
 }
 const value=read.join('');return /^−?\d+\.\d{2}$/.test(value)?value:null;
}

function readExchangeDiscount(d,im,lines){
 const label=lines.find(l=>l.x<d.w*.24&&l.text==='优惠');if(!label)return;
 const candidates=lines.filter(l=>l.x>label.x+label.w&&l.y+ l.h>=label.y&&l.y<label.y+label.h*3.6).sort((a,b)=>a.y-b.y);
 for(const line of candidates){
  const pad=Math.ceil(line.h*.18),x=Math.max(0,Math.floor(line.x)-pad),y=Math.max(0,Math.floor(line.y)-pad);
  const tile=ticketRegion(im,{x,y,w:Math.min(im.width-x,Math.ceil(line.w+pad*2)),h:Math.min(im.height-y,Math.ceil(line.h+pad*2))});
  const colors=[],hist=[new Uint32Array(256),new Uint32Array(256),new Uint32Array(256)];let left=tile.width,right=-1,top=tile.height,bottom=-1;
  for(let j=0;j<tile.height;j++)for(let i=0;i<tile.width;i++){
   const k=(j*tile.width+i)*4,r=tile.data[k],g=tile.data[k+1],b=tile.data[k+2];
   if(r-g<30||g-b<28)continue;
   left=Math.min(left,i);right=Math.max(right,i);top=Math.min(top,j);bottom=Math.max(bottom,j);
   if(r-b>130){hist[0][r]++;hist[1][g]++;hist[2][b]++}
  }
  if(right-left<line.w*.55||bottom-top<line.h*.40)continue;
  for(const channel of hist){const half=channel.reduce((a,b)=>a+b,0)/2;if(!half)break;let sum=0;colors.push(channel.findIndex(n=>(sum+=n)>=half))}
  if(colors.length!==3)continue;
  const field={x:x+left,y:y+top,w:right-left+1,h:bottom-top+1,bg:'#ffffff',color:'#'+colors.map(v=>v.toString(16).padStart(2,'0')).join(''),role:/节省/.test(line.text)?'优惠说明':'优惠汇率',original:line.text,font:'sfSemi',key:'body'+d.mainText.length};
  d.mainText.push(prepare(field,d));
 }
}

// Distinct page layouts need multiple independent text anchors. Never infer a
// field value from a filename or from another screenshot of the same layout.
function receiptLayout(text) {
 if (/Thanksforriding/i.test(text) && /Tripdetails/i.test(text) && /Payments/i.test(text)) return ['Uber','行程收据'];
 if (/下单平台/.test(text) && /美团App/i.test(text) && /消费场景|极速支付成功/.test(text)) return ['美团','账单详情'];
 if (/微信收款助手|个人收款服务/.test(text) && /收款到账通知/.test(text)) return ['微信','收款到账通知'];
 if (/微信支付|微信支付分/.test(text) && /查看交易详情|查看订单详情|账单详情|交易详情/.test(text) && /扣费服务|扣款|使用.{1,12}支付|对方已收款/.test(text) && !/转账单号|交易单号/.test(text)) return ['微信','支付消息卡'];
 if (/机场/.test(text) && /航班信息|乘机行李|乘机须知|出行前必读/.test(text) && /航班|航空/.test(text)) return ['机票订单','航班行程'];
 if (/可用余额/.test(text) && /余额变动明细/.test(text) && /小荷包|扫收钱码付款/.test(text)) return ['支付宝','余额明细'];
 if (/汇款明细|转账详情/.test(text) && /交易时间/.test(text) && /付[款叶]账[户号]|收款账号/.test(text) && /汇款方式|电子回单|银行账号转账/.test(text)) return ['手机银行','转账明细'];
 return null;
}
async function readWechatReceivedTransfer(d,im,lines){
 const sent=lines.find(l=>l.text==='转账时间');
 const received=lines.find(l=>l.text==='收款时间');
 const details=lines.find(l=>l.text==='账单详情');
 const heading=sent&&lines.find(l=>l.y<sent.y&&l.text.endsWith('已收款')&&Math.abs(l.x+l.w/2-d.w/2)<d.w*.11);
 if(!heading||!received||!details||received.y<=sent.y||details.y<=received.y)return false;
 const money=lines.find(l=>l.y>heading.y&&l.y<sent.y&&l.h>d.w*.035&&
  Math.abs(l.x+l.w/2-d.w/2)<d.w*.11&&/^[¥￥Y](?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(l.text));
 if(!money)return false;
 const number=receiptNumber(im,money);
 const ink=readInkLine(im,money,money.text,'amount');
 if(!number||!ink||ink.columns.length!==number.original.length+1)return false;
 const [x,end]=ink.columns[0];
 const tile=ticketRegion(im,{x,y:ink.field.y,w:end-x,h:ink.field.h});
 const background=parseInt(ink.field.bg.slice(1,3),16);
 const darkBg=background<128;
 const threshold=(background+parseInt(ink.field.color.slice(1,3),16))/2;
 let top=tile.height,bottom=-1;
 for(let y=0;y<tile.height;y++)for(let col=0;col<tile.width;col++){
  const green=tile.data[(y*tile.width+col)*4+1];
  if(darkBg?green<=threshold:green>=threshold)continue;
  top=Math.min(top,y);bottom=y;
 }
 if(bottom<top)return false;
 const currencyRaw={...ink.field,key:'receiptCurrency',role:'人民币符号',original:'¥',x,y:ink.field.y+top,w:end-x,h:bottom-top+1,font:'wcMedium'};
 const currency=prepare(currencyRaw,d);
 if(money.text.startsWith('Y')){
  const yen=await fitWeight(d,currency,['wcMedium'],[0,.5]);
  const letter=await fitWeight(d,{...currency,original:'Y'},['wcMedium','sfText'],[0,.5]);
  if(!yen||!letter||yen.error>=letter.error*.75)return false;
 }
 const amount=prepare({...number,key:'amount',role:'交易金额',font:'wcMedium',defaultAlign:'left'},d);
 await fitWeight(d,amount,['wcRegular','wcMedium','wcBold'],[0]);
 const person=readInkLine(im,heading,heading.text,'payee');
 Object.assign(d,{app:'微信',layout:'转账已收款',ocrRead:true,theme:darkBg?'深色':'浅色'});
 if(person){
  const font=paragraphFace(d,person.field.original,'收款人')||'pf';
  await document.fonts.load(canvasFont(font)).catch(()=>{});
  d.fields.push(prepare({...person.field,role:'收款人及状态',font,defaultAlign:'center'},d));
 }
 d.fields.push(currency,amount);
 (d.ticketGroups||=[]).push({parts:[currencyRaw,{...number,key:'amount'}],center:true});
 if(d.recognitionMode!=='ocr')await scanUnknownLines(d,im,lines.filter(l=>l.y>d.w*.11&&![heading,money,details].includes(l)));
 return true;
}
function sameTextRow(a,b) {
 return Math.abs(a.y+a.h/2-b.y-b.h/2) < Math.max(a.h,b.h)*.7;
}
// Preserve adjacent currency marks from the original. Isolate the last N ink
// runs only when every digit and punctuation mark can be accounted for.
function receiptNumber(im,line) {
 const m=line.text.match(/^(?:[^\d.,+−-]{0,2})?([+−-]?(?:\d+|\d{1,3}(?:,\d{3})+)[.]\d{2})$/);
 if(!m)return null;
 const s=m[1],ink=readInkLine(im,line,s,'number');
 if(!ink||ink.columns.length<s.length||ink.columns.length>s.length+2)return null;
 const cols=ink.columns.slice(-s.length),x=cols[0][0],end=cols.at(-1)[1],box={...ink.field,x,w:end-x};
 const tile=ticketRegion(im,box),bg=parseInt(box.bg.slice(3,5),16),fg=parseInt(box.color.slice(3,5),16);
 let top=box.h,bottom=-1;
 for(let y=0;y<tile.height;y++)for(let i=0;i<tile.width;i++)
  if((tile.data[(y*tile.width+i)*4+1]-bg)/(fg-bg)>.5){top=Math.min(top,y);bottom=Math.max(bottom,y)}
 if(bottom<top)return null;
 return {...box,y:box.y+top,h:bottom-top+1,original:s};
}
async function readReceiptLayout(d,im,lines,layout) {
 const [app,title]=layout,flat=[...lines].sort((a,b)=>a.y-b.y||a.x-b.x);
 const mid=l=>Math.abs(l.x+l.w/2-d.w/2)<d.w*.15;
 const near=(label,l)=>sameTextRow(label,l)&&l.x>label.x+label.w;
 const below=(l,regex)=>flat.some(v=>regex.test(v.text)&&v.y>l.y&&v.y-l.y<d.w*.43);
 const above=(l,regex)=>flat.some(v=>regex.test(v.text)&&v.y<l.y&&l.y-v.y<d.w*.42);
 function add(box,role,font) {
  if(!box||d.fields.some(f=>Math.abs(f.x-box.x)<2&&Math.abs(f.y-box.y)<2))return;
  d.fields.push(prepare({...preserveColoredInk(im,box),key:'lineField'+d.fields.length,role,font},d));
 }
 function textField(l,role,font='pf'){
  if(!l||l.confidence<69)return;
  const ink=readInkLine(im,l,l.text,'text');if(ink&&ink.colored<.25)add(ink.field,role,font);
 }
 if(title==='行程收据'){
  const total=flat.find(l=>/^total$/i.test(l.text));
  const fare=flat.find(l=>/^tripfare$/i.test(l.text));
  const payments=flat.find(l=>/^payments$/i.test(l.text));
  const details=flat.find(l=>/^tripdetails$/i.test(l.text));
  for(const [label,role] of [[total,'行程总额'],[fare,'车费']]){
   const l=label&&flat.find(v=>near(label,v)&&v.x>d.w*.62&&/\d\.\d{2}$/.test(v.text));
   if(l)add(receiptNumber(im,l),role,label===total?'hnBold':'hnText');
  }
  const paid=payments&&details&&flat.find(l=>l.y>payments.y&&l.y<details.y&&l.x>d.w*.65&&/\d\.\d{2}$/.test(l.text));
  if(paid)add(receiptNumber(im,paid),'实付金额','hnText');
  for(const l of flat.filter(l=>details&&l.y>details.y&&l.x<d.w*.45&&/^\d{1,2}:\d{2}(AM|PM)$/i.test(l.text))){
   const cut=l.words.filter(w=>/\d/.test(w.text));
   if(cut.length===1&&/^\d{1,2}:\d{2}$/.test(cut[0].text))textField(cut[0],'行程时间','hnText');
  }
 }else if(title==='航班行程'){
  for(const l of flat.filter(l=>l.x<d.w*.26&&l.y>d.h*.11&&/^([01]?\d|2[0-3]):[0-5]\d$/.test(l.text))){
   const port=flat.find(v=>near(l,v)&&v.x<d.w*.55&&/机场/.test(v.text));if(!port)continue;
   textField(l,'航段时间','sfSemi');
   const words=port.words.filter(w=>!/^([>〉›»]+|-+)$/.test(w.text));
   if(words.length&&/机场(?:T\d)?$/.test(words.map(w=>w.text).join(''))){
    textField({...union(words),text:words.map(w=>w.text).join(''),confidence:port.confidence},'机场与航站楼');
   }
  }
 }else if(title==='支付消息卡'||title==='收款到账通知'){
  let n=0;
  for(const l of flat){
   if(!mid(l)||l.h<d.w*.037||!(above(l,/收款金额|扣款|使用.*支付/)||below(l,/按时支付|交易状态|交易详情/)))continue;
   const b=receiptNumber(im,l);if(b)add(b,'第 '+(++n)+' 笔金额','wcMedium');
  }
 }else if(title==='余额明细'){
  const label=flat.find(l=>/可用余额/.test(l.text));
  const l=label&&flat.find(v=>mid(v)&&v.y>label.y&&v.y-label.y<d.w*.18&&/^\d+[.]\d{2}$/.test(v.text));
  if(l)add(receiptNumber(im,l),'可用余额','aliBill');
 }else{
  const header=flat.filter(l=>mid(l)&&l.y>d.h*.045&&l.y<d.h*.36&&/[.]\d{2}$/.test(l.text)).sort((a,b)=>b.h-a.h)[0];
  if(header)add(receiptNumber(im,header),'交易金额',title==='账单详情'?'sfSemi':'sfText');
  if(header&&app==='美团'){
   const merchant=flat.filter(l=>mid(l)&&l.y<header.y&&header.y-l.y<d.w*.18&&l.confidence>=78&&l.text.length>=3).at(-1);
   textField(merchant,'商户名称');
  }
  const labels=app==='美团'?['下单时间','消费场景','支付方式']:['交易时间','交易类型','交易渠道','汇款方式','币种'];
  for(const label of flat.filter(l=>l.x<d.w*.38&&labels.includes(l.text))){
   const v=flat.find(l=>near(label,l)&&l.confidence>=75);if(!v)continue;
   if(/时间$/.test(label.text)){
    const m=v.text.match(/^(\d{4}[-/]\d{2}[-/]\d{2})(\d{2}:\d{2}:\d{2})$/);
    const words=v.words.filter(w=>/^\d{4}[-/]\d{2}[-/]\d{2}$|^\d{2}:\d{2}:\d{2}$/.test(w.text));
    if(m&&words.length===2){textField(words[0],'日期','sfText');textField(words[1],label.text,'sfText')}
   }else if(!/[<>〉›]/.test(v.text))textField(v,label.text);
  }
 }
 if(!d.fields.length)return false;
 d.app=app;d.layout=title;d.fieldLayout=true;d.ocrRead=true;d.theme='浅色';
 if(app==='微信')d.wechatLayout=title;
 d.evidence=title+' · 版式与文字匹配';return true;
}

// Check a large, isolated bill amount against the shapes in the bundled
// payment fonts. Full-page OCR commonly confuses 6/0 and misses minus signs.
// Some OCR results omit the comma. Restore it only when the source has
// a separate mark below the digit baseline at every grouping position.
function restoreBillAmountGrouping(im,ink,value){
 const match=/^([+−-]?)([0-9]{4,12})(\.[0-9]{2})$/.exec(value);
 if(!match)return value;
 const grouped=match[1]+match[2].replace(/\B(?=(\d{3})+(?!\d))/g,',')+match[3];
 const {field,columns}=ink;
 const fg=parseInt(field.color.slice(3,5),16),bg=parseInt(field.bg.slice(3,5),16);
 if(!Number.isFinite(fg)||!Number.isFinite(bg)||Math.abs(fg-bg)<65)return value;
 const runs=columns.length===grouped.length?columns.map(([x,right])=>{
  const tile=ticketRegion(im,{x,y:field.y,w:right-x,h:field.h});
  let top=field.h,bottom=-1;
  for(let y=0;y<field.h;y++){
   for(let x=0;x<tile.width;x++){
    if((tile.data[(y*tile.width+x)*4+1]-bg)/(fg-bg)<=.5)continue;
    top=Math.min(top,y);bottom=y;
   }
  }
  return {top,bottom,height:bottom-top+1};
 }):amountConnectedInkRuns(im,field,fg,bg);
 if(runs.length!==grouped.length)return value;
 const digits=runs.filter((_,i)=>/[0-9]/.test(grouped[i]));
 const baseline=digits.map(run=>run.bottom).sort((a,b)=>a-b)[Math.floor(digits.length/2)];
 const height=digits.map(run=>run.height).sort((a,b)=>a-b)[Math.floor(digits.length/2)];
 if(height<field.h*.60)return value;
 const valid=runs.every((run,i)=>{
  const ch=grouped[i];
  if(/[0-9]/.test(ch))return run.height>=height*.72&&Math.abs(run.bottom-baseline)<=height*.11;
  if(run.height<=0||run.height>height*.46)return false;
  if(ch===',')return run.top>=baseline-height*.38&&run.bottom>=baseline+height*.075;
  if(ch==='.')return Math.abs(run.bottom-baseline)<=height*.11;
  return run.bottom<baseline-height*.18;
 });
 return valid?grouped:value;
}
// A narrow comma may overlap a digit horizontally without touching it.
function amountConnectedInkRuns(im,field,fg,bg){
 if(field.w*field.h>250000)return [];
 const {data,width:w,height:h}=ticketRegion(im,field),ink=new Uint8Array(w*h);
 for(let i=0;i<ink.length;i++)ink[i]=Number((data[i*4+1]-bg)/(fg-bg)>.5);
 const runs=[];
 for(let i=0;i<ink.length;i++){
  if(!ink[i])continue;
  const stack=[i];ink[i]=0;
  let left=w,right=-1,top=h,bottom=-1,count=0;
  while(stack.length){
   const p=stack.pop(),x=p%w,y=Math.floor(p/w);
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);count++;
   for(let py=Math.max(0,y-1);py<=Math.min(h-1,y+1);py++){
    for(let px=Math.max(0,x-1);px<=Math.min(w-1,x+1);px++){
     const n=py*w+px;
     if(ink[n]){ink[n]=0;stack.push(n)}
    }
   }
  }
  if(count>=Math.max(4,h*.07))runs.push({center:(left+right)/2,top,bottom,height:bottom-top+1});
 }
 return runs.sort((a,b)=>a.center-b.center);
}
const billAmountText=/^[+−-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)\.[0-9]{2}$/;
async function verifyBillAmount(im,ink,labeledDetail=false,fontHint=null){
 const {field,columns}=ink;
 if(field.h<12||field.h>250||columns.length<4||columns.length>19)return null;
 const votes=new Map();
 const heights=labeledDetail?[32,42,24,52,36,44,40,30]:[42,54,36,44,40,30,26];
 for(const height of heights){
  const result=await readBodyValue(im,field,'0123456789,.-+',height,fontHint?35:labeledDetail?45:65).catch(()=>null);
  if(!result||!billAmountText.test(result.text))continue;
  const value=restoreBillAmountGrouping(im,ink,result.text);
  if(value.length!==columns.length){
   const fg=parseInt(field.color.slice(3,5),16),bg=parseInt(field.bg.slice(3,5),16);
   if(Math.abs(fg-bg)<65||amountConnectedInkRuns(im,field,fg,bg).length!==value.length)continue;
  }
  const previous=votes.get(value);
  if(previous!==undefined&&(!labeledDetail||Math.max(previous,result.confidence)>=70||fontHint&&billDigitsAgreeWithInk(im,field,value,fontHint)))return value;
  votes.set(value,Math.max(previous??0,result.confidence));
 }
 return null;
}
async function retryAlipayAmountGrouping(im,ink,value){
 if(!/^[+-]?[0-9]{1,3}(?:[/,][0-9]{3}){1,3}\.[0-9]{2}$/.test(value))return null;
 const ungrouped=value.replace(/[/,]/g,'');
 const grouped=restoreBillAmountGrouping(im,ink,ungrouped);
 if(grouped===ungrouped)return null;
 // Two crop sizes must confirm the sign and digits. The ink verifies the comma.
 for(const height of [52,68]){
  const result=await readBodyValue(im,ink.field,'0123456789,.-+',height,0).catch(()=>null);
  if(!result||!billAmountText.test(result.text)||result.text.replace(/,/g,'')!==ungrouped)return null;
 }
 return grouped;
}
async function locateBillAmount(d,im,lines,status=null){
 // Anchor the search above the bill details even when OCR returned no
 // line for the amount. Look for a centered row of large, isolated ink.
 const labels=lines.filter(l=>l.x<d.w*.24&&l.y>d.h*.27&&l.y<d.h*.7&&billDetailLabels.test(l.text));
 if(labels.length<2&&!status)return null;
 const x=Math.floor(d.w*.14),y=Math.floor(status?status.y-d.w*.16:d.h*.17),w=d.w-2*x;
 const h=Math.floor(Math.min(status?.y??d.h*.45,...labels.map(l=>l.y))-d.w*.015)-y;
 if(h<d.w*.06)return null;
 const {data}=ticketRegion(im,{x,y,w,h}),bands=[];
 for(let row=0;row<h;row++){
  const offset=row*w*4,bg=data[offset+1];
  if(Math.abs(bg-data[offset+(w-1)*4+1])>25)continue;
  let count=0;
  for(let i=0;i<w;i++)if(Math.abs(bg-data[offset+i*4+1])>70)count++;
  if(count<Math.max(4,d.w*.008))continue;
  const band=bands.at(-1);
  if(band&&row-band[1]<=2)band[1]=row;
  else bands.push([row,row]);
 }
 const candidates=bands.map(([top,bottom])=>({x,y:y+top,w,h:bottom-top+1}))
  .filter(r=>r.h>d.w*.036&&r.h<d.w*.13).sort((a,b)=>b.h-a.h);
 for(const r of candidates.slice(0,3)){
  const ink=readInkLine(im,r,'','amount');
  if(!ink)continue;
  const box=ink.field;
  if(box.w<box.h*1.6||box.w>box.h*12||Math.abs(box.x+box.w/2-d.w/2)>d.w*.13)continue;
  const value=await verifyBillAmount(im,ink);
  if(value){box.original=value;return ink}
 }
 return null;
}
function readBillDigits(im,ink,fonts) {
 const {field,columns}=ink;
 if(columns.length<4||columns.length>19||field.h<12||field.h>250)return null;
 const bg=parseInt(field.bg.slice(3,5),16),fg=parseInt(field.color.slice(3,5),16),den=fg-bg;
 if(Math.abs(den)<65)return null;
 let candidates=fonts.map(font=>({font,value:'',sum:0,worst:0,ambiguous:false}));
 for(const [x,right] of columns){
  const w=right-x,tile=ticketRegion(im,{x,y:field.y,w,h:field.h}),pix=tile.data;
  let a=field.h,b=-1;
  for(let y=0;y<field.h;y++)for(let i=0;i<w;i++)if((pix[(y*w+i)*4+1]-bg)/den>.50){a=Math.min(a,y);b=Math.max(b,y)}
  const h=b-a+1;if(h<=0)return null;
  if(h<field.h*.42){
   const ch=w>2*h?'−':b>=field.h*.97&&h>w*1.25?',':'.';
   for(const c of candidates)c.value+=ch;
   continue;
  }
  if(h<field.h*.63)return null;
  for(const c of candidates){
   const scores=[];
   for(const digit of '0123456789'){
    const box={w,h,s:digit},metric=measure(c.font,digit);
    const g=raster({font:c.font,refFont:c.font,px:100,basePx:100,aa:'smooth',tracking:0,edge:0},box,digit,'#000');
    const mask=g.c.getContext('2d').getImageData(3,3,w,h).data;
    let error=0;for(let i=0;i<w*h;i++)error+=Math.abs(mask[i*4+3]/255-Math.min(1,Math.max(0,(pix[(a*w+i)*4+1]-bg)/den)));
    scores.push([error/(w*h)+.08*Math.abs(Math.log((w/h)/(metric.w/metric.h))),digit]);
   }
   scores.sort((a,b)=>a[0]-b[0]);
   c.sum+=scores[0][0];c.worst=Math.max(c.worst,scores[0][0]);
   if(scores[1][0]-scores[0][0]<.012)c.ambiguous=true;
   c.value+=scores[0][1];
  }
 }
 candidates.sort((a,b)=>a.sum-b.sum);const best=candidates[0];
 if(best.worst>.235||best.ambiguous||!/^−?(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(best.value))return null;
 return best;
}
function preserveColoredInk(im,f){
 const tile=ticketRegion(im,f),bg=parseInt(f.bg.slice(3,5),16),fg=parseInt(f.color.slice(3,5),16);
 const hist=new Map();
 for(let i=0;i<tile.data.length;i+=4){
  const [r,g,b]=[tile.data[i],tile.data[i+1],tile.data[i+2]];
  if((g-bg)/(fg-bg)<.85||Math.max(r,g,b)-Math.min(r,g,b)<30)continue;
  const key=(r<<16)|(g<<8)|b;hist.set(key,(hist.get(key)||0)+1);
 }
 if(hist.size){let color=0,n=0;for(const [key,v] of hist)if(v>n){n=v;color=key}if(n>=Math.max(3,f.h*.12))f.color='#'+color.toString(16).padStart(6,'0')}
 return f;
}
