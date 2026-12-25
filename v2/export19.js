const selectedAssets=new Set();
const exportPrefs={openFolder:false,meta:false,folder:null,naming:'date',quality:100,localQuality:0,compressionVersion:2,sound:true};
function exportStore(write){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('GlyphDesk-export',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('settings');
  req.onerror=()=>reject(req.error);
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('settings',write?'readwrite':'readonly'),store=tx.objectStore('settings');
   const op=write?store.put({...exportPrefs},'default'):store.get('default');
   tx.oncomplete=()=>{db.close();resolve(op.result)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
const prefsReady=exportStore(false).then(saved=>rememberOptions(saved||{})).catch(()=>{});
function rememberOptions({format,...settings}){if(!settings.compressionVersion&&settings.localQuality===60)settings.localQuality=0;
 Object.assign(exportPrefs,settings,{compressionVersion:2})}
function batchPages(){return selectedAssets.size?docs.filter(d=>selectedAssets.has(d)):docs.slice()}
function updateExportActions(){
 const pages=batchPages(),b=$('#batchExport');b.innerHTML=ic('layers')+'导出全部 '+pages.length+' 页';
 b.disabled=!pages.length||pages.some(d=>d.recognizing);$('#previewExport').disabled=!doc()||doc().recognizing;$('#exportBtn').disabled=!doc()||doc().recognizing;
}
function serialName(date,index,pattern){
 const seq=String(index+1);
 if(pattern==='number')return seq;
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('')+'-'+seq.padStart(2,'0');
}
function renameAssets(items,pattern){
 const today=new Date();items.forEach((d,i)=>d.name=serialName(today,i,pattern)+(d.name.match(/[.](?:jpe?g|png)$/i)?.[0]||''));
 render();
}
window.addEventListener('keydown',event=>{if(event.key!=='F12'||event.metaKey||event.altKey||event.ctrlKey||event.shiftKey||event.isComposing)return;event.preventDefault();if(!event.repeat&&!$('#dlg').open&&!$('#exportBtn').disabled)$('#exportBtn').click()});
$('#exportBtn').setAttribute('aria-keyshortcuts','F12');
function namePatternControls(){return '<select id="namePattern" aria-label="命名方式"><option value="number">序号（1、2、3）</option><option value="date">日期＋序号</option></select><small class="nameExample">示例 <span>'+serialName(new Date(),0,'date')+'</span></small>'}
function renameControls(){return namePatternControls()+' <button id="applyNames" class="border">批量重命名</button>'}
document.addEventListener('change',e=>{if(e.target.id==='namePattern'){const s=$('.nameExample span');if(s)s.textContent=serialName(new Date(),0,e.target.value)}});
$('#renameAssets').onclick=()=>{
 modal('批量重命名 <small class="renameCount">'+docs.length+' 张素材</small>',
  '<div class="renameBatch"><div class="renameRule">'+namePatternControls()+'</div><div class="renameActions"><button id="applyNames" class="border">批量重命名</button><button id="ocrNames" class="primary" aria-live="polite">批量从图里取字命名</button></div></div>');
 const dlg=$('#dlg');enableAiDrag(dlg,$('#renameAssets'),'left');
 const button=$('#ocrNames');
 button.onclick=async()=>{
  const items=docs.slice(),used=new Set(items.map(d=>d.name)),controller=new AbortController();
  dlg.addEventListener('close',()=>controller.abort(),{once:true});
  button.disabled=true;button.classList.add('reading');$('#namePattern').disabled=true;$('#applyNames').disabled=true;
  let count=0;
  try{
   for(const [i,d] of items.entries()){
    if(controller.signal.aborted)break;
    button.textContent='正在取字 '+(i+1)+' / '+items.length;button.style.setProperty('--progress',(100*i/items.length)+'%');
    if(d.recognizing)continue;
    const stem=await suggestImageName(d);
    if(controller.signal.aborted||!stem||!docs.includes(d))continue;
    const ext=d.name.match(/\.[^.]+$/)?.[0]||'';
    let name=stem+ext,serial=2;
    if(name!==d.name)while(used.has(name))name=stem+' ('+(serial++)+')'+ext;
    used.add(name);d.name=name;queueRecent(d);count++;
   }
   if(!controller.signal.aborted){dlg.close();msg('已从图片取字命名 '+count+' 张')}
  }catch(e){if(!controller.signal.aborted){button.disabled=false;button.classList.remove('reading');$('#namePattern').disabled=false;$('#applyNames').disabled=false;button.textContent='批量从图里取字命名';msg('取字失败：'+e.message)}}
  finally{render()}
 };
 $('#namePattern').value='date';$('#applyNames').onclick=()=>{renameAssets(docs,'number'===$('#namePattern').value?'number':'date');$('#dlg').close()};
};
function pngTag(text){
 const bytes=new TextEncoder().encode('tEXtSoftware\0'+text),arr=new Uint8Array(bytes.length+8),view=new DataView(arr.buffer);
 view.setUint32(0,bytes.length-4);arr.set(bytes,4);
 let crc=-1;for(const n of bytes){crc^=n;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 view.setUint32(arr.length-4,(crc^-1)>>>0);return arr;
}
function exportRasterType(d,format){
 return format==='source'||format==='application/pdf'?(d.mime==='image/jpeg'?'image/jpeg':'image/png'):format;
}
function exportEditCount(d,layout){
 const crop=d.exportCrop;
 const visible=box=>!crop||box&&box.x<crop.x+crop.w&&box.x+box.w>crop.x&&box.y<crop.y+crop.h&&box.y+box.h>crop.y;
 const editedKeys=new Set(editableFields(d).filter(f=>f.addedText||changed(f)||f.glyphSpacing).map(f=>f.key));
 const text=layout.parts.filter(p=>p.dirty&&!p.locked&&!p.excluded&&
  (d.redrawAll||editedKeys.has(p.key)||p.renderValue!==p.src.s)&&(visible(p.src)||visible(p.target)));
 const rows=[];
 for(const part of text.slice().sort((a,b)=>a.src.y-b.src.y)){
  // Match the line by vertical overlap so separate date/amount runs count as one line.
  const {y,h}=part.src;
  const row=rows.find(row=>Math.min(y+h,row.y+row.h)-Math.max(y,row.y)>=Math.min(h,row.h)*.5);
  if(!row)rows.push({y,h});
 }
 const avatar=d.avatarBounds&&d.avatarTile&&visible({...d.avatarBounds,...avatarDimensions(d.avatarBounds)})?1:0;
 const chatAvatars=(d.chatAvatars||[]).filter(b=>d.chatAvatarTiles?.[b.id]&&visible({...b,y:b.y+(b.visibleTop||0),h:b.h-(b.visibleTop||0)})).length;
 const layers=(d.aiLayers||[]).filter(layer=>!layer.hidden&&visible(layer)).length;
 return {lines:rows.length,areas:new Set(text.map(p=>p.key)).size+avatar+chatAvatars+layers};
}
function exportEditsLabel(edits){
 if(!edits)return '';
 const {lines,areas}=edits;
 if(uiLanguage==='en')return lines+' text '+(lines===1?'line':'lines')+' · '+areas+' edited '+(areas===1?'area':'areas');
 return '修改 '+lines+' 行文字 · '+areas+' 处';
}

async function encodedPage(d,now,opts,index=null){
 for(const f of d.fields){finishAmount(d,f);finishBillDate(d,f)}
 const bad=editableFields(d).find(f=>!isValid(f,d));if(bad)throw Error(d.name+'：请检查'+(bad.role||names[bad.key]||'字段'));
 if(opts.format===psdType)return makeProjectRecord(d,now,index===null?d.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|]/g,'_'):serialName(new Date(now),index,opts.naming),true);
 const type=opts.format==='source'?(d.mime==='image/jpeg'?'image/jpeg':'image/png'):opts.format;
 const report={};const pdf=type==='application/pdf';let blob=await exportBlob(d,now,exportRasterType(d,opts.format),report,opts.quality??100,opts.localQuality);
 const preview=blob,image=pdf?await pdfImage(blob):null;if(pdf)blob=makePdf([image],opts.meta);
 if(opts.meta&&!pdf){
  const stamp='GlyphDesk '+new Date(now).toISOString();
  if(type==='image/png')blob=new Blob([blob.slice(0,-12),pngTag(stamp),blob.slice(-12)],{type});
  else{const data=new TextEncoder().encode(stamp);blob=new Blob([blob.slice(0,2),new Uint8Array([255,254,0,data.length+2]),data,blob.slice(2)],{type})}
 }
 const base=d.name.replace(/\.(jpe?g|png)$/i,'').replace(/[\\/:*?"<>|]/g,'_')||'图片';
 const stem=index===null?base:serialName(new Date(now),index,opts.naming);
 return {blob,preview,quality:preview.type==='image/jpeg'?(opts.quality??100):null,pdfImage:image,localJpeg:report.localJpeg,edits:report.edits,name:stem+(pdf?'.pdf':type==='image/png'?'.png':'.jpg')};
}
// Port of Patchy's export-card flight and dust, timed by the current display.
function animateExportCanvas(rect,duration,draw,done){
 const c=makeCanvas(rect.width,rect.height),ctx=c.getContext('2d');
 c.className='quickExportMotion';Object.assign(c.style,{left:rect.x+'px',top:rect.y+'px'});
 document.body.append(c);
 let frame,start;
 function tick(now){
  start??=now;const t=Math.min(1,(now-start)/duration);
  ctx.clearRect(0,0,c.width,c.height);draw(ctx,t);
  if(t<1)frame=requestAnimationFrame(tick);else{c.remove();done()}
 }
 frame=requestAnimationFrame(tick);
 return ()=>{cancelAnimationFrame(frame);c.remove()};
}
function quickExportFlight(image,done){
 const paper=$('#boardRow .paper')?.getBoundingClientRect(),view=$('#viewport')?.getBoundingClientRect();
 if(!paper||!view||matchMedia('(prefers-reduced-motion: reduce)').matches){done();return}
 const b=image.getBoundingClientRect(),iw=image.naturalWidth,ih=image.naturalHeight;
 const startScale=Math.min(paper.width/iw,paper.height/ih);
 const imageX=paper.x+(paper.width-iw*startScale)/2,imageY=paper.y+(paper.height-ih*startScale)/2;
 const x=Math.max(imageX,view.x,0),y=Math.max(imageY,view.y,0);
 const w=Math.min(imageX+iw*startScale,view.right,innerWidth)-x,h=Math.min(imageY+ih*startScale,view.bottom,innerHeight)-y;
 if(w<1||h<1){done();return}
 const scale=Math.min(b.width/iw,b.height/ih),dw=iw*scale,dh=ih*scale;
 const dx=b.x+(b.width-dw)/2,dy=b.y+(b.height-dh)/2;
 const lerp=(a,b,t)=>a+(b-a)*t;
 return animateExportCanvas({x:0,y:0,width:innerWidth,height:innerHeight},900,(ctx,t)=>{
  const u=Math.max(0,(t-.32)/.68),v=u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2;
  const elevation=1-Math.pow(1-Math.min(t/.24,1),3),lift=.05*elevation;
  const srcX=lerp((x-imageX)/startScale,0,v),srcY=lerp((y-imageY)/startScale,0,v);
  const srcWidth=lerp(w/startScale,iw,v),srcHeight=lerp(h/startScale,ih,v);
  const zoom=lerp(startScale*(1+lift),scale,v);
  const box=[lerp(x-w*lift/2,dx,v),lerp(y-h*lift/2-Math.min(8,h*.02)*elevation,dy,v),srcWidth*zoom,srcHeight*zoom];
  ctx.shadowColor='rgba(0,0,0,'+(.5*elevation)+')';ctx.shadowBlur=14;ctx.shadowOffsetY=6;
  ctx.drawImage(image,srcX,srcY,srcWidth,srcHeight,...box);
  if(t<.16){ctx.save();ctx.shadowColor='transparent';ctx.fillStyle='rgba(255,255,255,'+(.133*(1-t/.16))+')';ctx.fillRect(...box);ctx.restore()}
 },done);
}
function quickExportDust(image,rect,done){
 let seed=19;const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)>>>8)/16777216;
 const scale=Math.min(rect.width/image.naturalWidth,rect.height/image.naturalHeight);
 const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
 const ox=(rect.width-w)/2,oy=(rect.height-h)/2;
 const grains=[];
 for(let y=0;y<h;y+=6)for(let x=0;x<w;x+=6)
  grains.push([x,y,(rand()-.38)*70,-12-rand()*66,.14*x/w+.24*rand()]);
 return animateExportCanvas({x:rect.x-70,y:rect.y-80,width:rect.width+140,height:rect.height+92},560,(ctx,t)=>{
  for(const [x,y,dx,dy,delay] of grains){
   const age=Math.max(0,(t-delay)/(1-delay)),s=1-.9*age;
   ctx.globalAlpha=1-age;
   const patchW=Math.min(6,w-x),patchH=Math.min(6,h-y);
   ctx.drawImage(image,x/scale,y/scale,patchW/scale,patchH/scale,70+ox+x+3*(1-s)+dx*age*age,80+oy+y+3*(1-s)+dy*age*age,patchW*s,patchH*s);
  }
 },done);
}

let removeQuickExportCard;
function showQuickExportCard(blob, saved, info) {
 removeQuickExportCard?.();
 const card=document.createElement('div');card.setAttribute('role','group');
 card.className='quickExportCard quickExportSingle';
 card.innerHTML='<button type="button" class="quickExportSurface" aria-label="放大预览" title="单击放大预览，按住拖出图片"><img draggable="false" alt=""><span aria-hidden="true"></span></button><div class="quickExportSide"><div class="quickExportActions"><button type="button" class="quickClose" aria-label="关闭预览卡片">×</button><button type="button">查看预览</button><button type="button">进入文件夹</button></div><dl class="quickExportFacts"></dl></div>';
 const image=card.querySelector('img'), filename=card.querySelector('span');
 const surface=card.querySelector('.quickExportSurface');
 const [close,preview,folder]=card.querySelectorAll('.quickExportActions button');
 const url=URL.createObjectURL(blob);
 filename.textContent=filename.title=saved.name;
 image.src=url;
 surface.draggable=!!window.desktopFiles?.dragQuickExport;
 card.setAttribute('aria-label',saved.name);
 card.querySelector('.quickExportFacts').replaceChildren(...[['JPEG 品质',info.quality==null?'PNG 无损':info.quality+'%'],['元数据',info.meta?'已写入':'未写入'],['色域','sRGB']].map(([term,value])=>{
  const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=term;dd.textContent=value;row.append(dt,dd);return row;
 }));
 let expiry,dragIcon,stopMotion,dragging=false,dragStarted=false,dialogOpen=false;
 close.onclick=dissolve;
 card.style.visibility='hidden';
 image.onload=()=>{
  const factor=Math.min(1,96/Math.max(image.naturalWidth,image.naturalHeight));
  const icon=document.createElement('canvas');
  icon.width=Math.max(1,Math.ceil(image.naturalWidth*factor));
  icon.height=Math.max(1,Math.ceil(image.naturalHeight*factor));
  const ctx=icon.getContext('2d');ctx.scale(factor,factor);ctx.drawImage(image,0,0);
  dragIcon=icon.toDataURL();
  preview.title=preview.getAttribute('aria-label')||'查看预览';folder.title='进入文件夹';
  preview.setAttribute('aria-label','查看预览');folder.setAttribute('aria-label','进入文件夹');
  stopMotion=quickExportFlight(image,()=>{card.style.visibility='';card.classList.add('landed');schedule()});
 };
 function keep(){clearTimeout(expiry)}
 function retire(){keep();stopMotion?.();card.remove();URL.revokeObjectURL(url);desktopFiles.releaseQuickExports?.([saved.id]);if(removeQuickExportCard===retire)removeQuickExportCard=null}
 function dissolve(){
  if(!card.isConnected||card.style.visibility==='hidden')return;
  keep();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){retire();return}
  const rect=image.getBoundingClientRect();
  card.style.visibility='hidden';stopMotion=quickExportDust(image,rect,retire);
 }
 function schedule(){
  keep();
  if(dialogOpen||dragging||card.matches(':hover,:focus-within'))return;
  expiry=setTimeout(dissolve,5000);
 }
 card.onpointerenter=card.onfocusin=keep;
 card.onpointerleave=schedule;
 card.onfocusout=()=>queueMicrotask(schedule);
 function startDrag(){keep();dragStarted=dragging=true}
 function endDrag(){dragging=false;schedule()}
 surface.onmousedown=e=>{if(e.button===0&&!dragging)dragStarted=false};
 window.desktopFiles?.bindExportDrag?.(surface,[saved.id],startDrag,endDrag);
 surface.ondragstart=e=>{
  e.preventDefault();
  if(dragging)return;
  startDrag();
  window.desktopFiles.dragQuickExport(saved.id,dragIcon).catch(e=>msg(e.message)).finally(endDrag);
 };
 surface.onclick=e=>{if(!dragStarted||e.detail===0)openPreview(surface)};
 preview.onclick=()=>openPreview(preview);
 function openPreview(trigger){
  if(dialogOpen||dragging)return;
  const dialog=document.createElement('dialog');
  dialog.className='quickExportLarge';
  dialog.innerHTML='<header><strong></strong><button type="button" aria-label="关闭">×</button></header><div class="quickExportScroll"><img alt=""></div><footer><button type="button">−</button><output></output><button type="button">+</button><button type="button">适合窗口</button><button type="button" data-open-folder>进入文件夹</button><button type="button" data-copy-image>复制图片</button><span role="status"></span></footer>';
  dialog.querySelector('strong').textContent=saved.name;
  const large=dialog.querySelector('img'),view=dialog.querySelector('.quickExportScroll'),out=dialog.querySelector('output');
  const full=URL.createObjectURL(blob);
  const [close,less,more,fit,openFolder]=dialog.querySelectorAll('button');
  openFolder.onclick=folder.onclick||(()=>window.desktopFiles.revealQuickExport(saved.id).catch(e=>msg(e.message)));
  const copy=dialog.querySelector('[data-copy-image]');
  const status=dialog.querySelector('[role=status]');
  const copyImage=async()=>{
   try{await desktopFiles.copyExportImage(await blob.arrayBuffer());status.textContent='图片已复制'}
   catch(e){status.textContent='复制图片失败：'+e.message}
  };
  large.title='右键复制图片';copy.onclick=copyImage;
  view.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();copyImage()};
  let scale=1,fitMode=true,dx=0,dy=0,drag=null;
  large.draggable=false;
  Object.assign(view.style,{overflow:'hidden',position:'relative',display:'block',touchAction:'none',cursor:'grab'});
  Object.assign(large.style,{position:'absolute',left:'0',top:'0',userSelect:'none',pointerEvents:'none'});
  function place(){
   const w=large.naturalWidth*scale,h=large.naturalHeight*scale;
   const clamp=(n,box,size)=>Math.max(Math.min(32,size)-size,Math.min(box-Math.min(size,32),n));
   dx=clamp(dx,view.clientWidth,w);dy=clamp(dy,view.clientHeight,h);
   large.style.width=w+'px';large.style.transform='translate('+dx+'px,'+dy+'px)';
   out.value=Math.round(scale*100)+'%';
  }
  function fitImage(){
   if(!large.naturalWidth||!view.clientWidth||!view.clientHeight)return;
   scale=Math.min(view.clientWidth/large.naturalWidth,view.clientHeight/large.naturalHeight,1);
   dx=(view.clientWidth-large.naturalWidth*scale)/2;dy=(view.clientHeight-large.naturalHeight*scale)/2;place();
  }
  function local(e){
   const r=view.getBoundingClientRect();
   return [(e.clientX-r.left)*view.offsetWidth/r.width-view.clientLeft,(e.clientY-r.top)*view.offsetHeight/r.height-view.clientTop];
  }
  function zoomManually(value,e){
   if(!large.naturalWidth)return;
   const [x,y]=e?local(e):[view.clientWidth/2,view.clientHeight/2];
   const next=Math.max(.005,Math.min(16,value));
   dx=x-(x-dx)*next/scale;dy=y-(y-dy)*next/scale;
   scale=next;fitMode=false;place();
  }
  const fitObserver=new ResizeObserver(()=>{if(fitMode)fitImage();else place()});
  fit.onclick=()=>{fitMode=true;fitImage()};
  close.onclick=()=>dialog.close();less.onclick=()=>zoomManually(scale/1.25);more.onclick=()=>zoomManually(scale*1.25);
  view.onwheel=e=>{
   e.preventDefault();e.stopPropagation();
   const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1);
   if(delta&&!drag)zoomManually(scale*Math.exp(-Math.max(-240,Math.min(240,delta))*.0025),e);
  };
  view.onpointerdown=e=>{
   if(e.button!==1||drag)return;
   e.preventDefault();e.stopPropagation();
   const [x,y]=local(e);drag={id:e.pointerId,x:x-dx,y:y-dy};
   view.setPointerCapture(e.pointerId);view.style.cursor='grabbing';
  };
  function endPan(e){
   if(!drag||e.pointerId!==drag.id)return;
   drag=null;view.style.cursor='grab';
   if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);
  }
  view.onpointermove=e=>{
   if(!drag||drag.id!==e.pointerId)return;
   if(!(e.buttons&4))return endPan(e);
   const [x,y]=local(e);dx=x-drag.x;dy=y-drag.y;fitMode=false;place();
  };
  view.onpointerup=view.onpointercancel=view.onlostpointercapture=endPan;
  view.onauxclick=e=>{if(e.button===1)e.preventDefault()};
  keep();
  const resumeExpiry=()=>{dialogOpen=false;schedule()};
  dialogOpen=true;
  dialog.onclose=()=>{fitObserver.disconnect();URL.revokeObjectURL(full);dialog.remove();resumeExpiry()};
  large.onload=fitImage;document.body.append(dialog);dialog.showModal();enableAiDrag(dialog,dialogAnchor(trigger));fitObserver.observe(view);large.src=full;
 };
 folder.onclick=()=>window.desktopFiles.revealQuickExport(saved.id).catch(e=>msg(e.message));
 surface.oncontextmenu=async e=>{
  e.preventDefault();e.stopPropagation();
  try{await desktopFiles.copyExportImage(await blob.arrayBuffer());msg('图片已复制')}catch(err){msg('复制图片失败：'+err.message)}
 };
 image.onerror=retire;document.body.append(card);removeQuickExportCard=retire;
}

function showBatchExportStack(records,saved){
 removeQuickExportCard?.();
 const nativeIds=saved.map(file=>file?.id).filter(id=>id!=null);
 const card=document.createElement('aside');
 card.className='quickExportCard batchExportStack';
 const english=uiLanguage==='en';
 const count=english?records.length+' images':records.length+' 张图片';
 card.setAttribute('aria-label',count);
 card.innerHTML='<div class="batchExportSurface"><div class="batchExportPhotos"><span class="batchExportCount"></span></div><div class="batchExportActions"><button type="button" data-batch-folder></button><button type="button" data-batch-close>×</button></div></div>';
 const surface=card.firstElementChild,photos=card.querySelector('.batchExportPhotos');
 const folder=card.querySelector('[data-batch-folder]'),close=card.querySelector('[data-batch-close]');
 const urls=[];
 const thumbnails=records.slice(0,3).map((record,index)=>{
  const image=new Image();
  const url=URL.createObjectURL(record.preview||record.blob);
  urls.push(url);
  image.src=url;
  image.alt='';
  image.draggable=false;
  image.style.setProperty('--stack-index',index);
  photos.prepend(image);
  return image;
 });
 const native=!!window.desktopFiles?.dragQuickExport&&nativeIds.length===records.length;
 card.draggable=native||!window.desktopFiles;
 photos.title=english?'Drag all '+count+' together':'按住拖出全部 '+count;
 card.querySelector('.batchExportCount').textContent=count;
 folder.textContent=english?'Open folder':'打开文件夹';
 folder.hidden=!native;
 close.setAttribute('aria-label',english?'Close export stack':'关闭导出预览');
 folder.onclick=()=>desktopFiles.revealQuickExport(nativeIds[0]).catch(e=>msg(e.message));
 close.onclick=retire;

 let flight,dragIcon;
 function retire(){
  flight?.cancel();
  card.remove();
  for(const url of urls)URL.revokeObjectURL(url);
  window.desktopFiles?.releaseQuickExports?.(nativeIds);
  if(removeQuickExportCard===retire)removeQuickExportCard=null;
 }
 if(native)desktopFiles.bindExportDrag?.(card,nativeIds);
 card.ondragstart=event=>{
  if(event.target.closest('button')){event.preventDefault();return}
  if(native){
   event.preventDefault();
   desktopFiles.dragQuickExport(nativeIds,dragIcon).catch(error=>msg(error.message));
  }else if(event.dataTransfer){
   event.dataTransfer.effectAllowed='copy';
   records.forEach((record,index)=>event.dataTransfer.items.add(new File([record.blob],saved[index]?.name||record.name,{type:record.blob.type})));
  }
 };
 document.body.append(card);
 removeQuickExportCard=retire;
 Promise.allSettled(thumbnails.map(image=>image.decode())).then(()=>{
  if(!card.isConnected)return;
  const icon=makeCanvas(96,96),ctx=icon.getContext('2d');
  for(const [index,image] of Array.from(thumbnails.entries()).reverse()){
   if(!image.naturalWidth)continue;
   const scale=76/Math.max(image.naturalWidth,image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
   ctx.drawImage(image,(96-w)/2+index*4,(96-h)/2-index*4,w,h);
  }
  dragIcon=icon.toDataURL();
  const end=surface.getBoundingClientRect(),board=$('#boardRow .paper')?.getBoundingClientRect(),view=$('#viewport')?.getBoundingClientRect();
  if(!board||!view||matchMedia('(prefers-reduced-motion: reduce)').matches){card.classList.add('landed');return}
  const left=Math.max(board.left,view.left),right=Math.min(board.right,view.right);
  const top=Math.max(board.top,view.top),bottom=Math.min(board.bottom,view.bottom);
  if(right<=left||bottom<=top){card.classList.add('landed');return}
  const x=(left+right-end.left-end.right)/2,y=(top+bottom-end.top-end.bottom)/2;
  const scale=Math.max(.75,Math.min(1.5,(right-left)/end.width,(bottom-top)/end.height));
  flight=surface.animate([
   {transform:`translate(${x}px,${y}px) scale(${scale*.9})`,opacity:0},
   {transform:`translate(${x}px,${y-12}px) scale(${scale})`,opacity:1,offset:.23,easing:'cubic-bezier(.36,0,.22,1)'},
   {transform:'none',opacity:1}
  ],{duration:720,easing:'linear'});
  flight.onfinish=()=>card.classList.add('landed');
 });
}

async function downloadPages(records,opts,quick=false){
 const folder=opts.folder,saved=[];
 try{
  for(const [index,{blob,name:requestedName}] of records.entries()){
   let name=requestedName;
   const reveal=index===records.length-1&&!!opts.openFolder;
   if(folder){
    const dot=name.lastIndexOf('.'),base=name.slice(0,dot),ext=name.slice(dot);
    for(let n=1;;n++){
     try{await folder.getFileHandle(name);name=base+' ('+n+')'+ext}
     catch(error){if(error.name==='NotFoundError')break;throw error}
    }
    const handle=await folder.getFileHandle(name,{create:true}),writer=await handle.createWritable();
    await writer.write(blob);
    await writer.close();
    const file=await handle.getFile();
    if(reveal&&window.desktopFiles?.revealFile)await window.desktopFiles.revealFile(file);
    saved.push(quick&&window.desktopFiles?.registerQuickFile?await window.desktopFiles.registerQuickFile(file):{name});
   }else if(window.desktopFiles){
    const file=await window.desktopFiles.save(name,await blob.arrayBuffer(),opts.nativeFolder||null,reveal,quick);
    saved.push(file||{name});
   }else{
    const link=document.createElement('a'),url=URL.createObjectURL(blob);
    link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    saved.push({name});
   }
  }
 }catch(error){
  window.desktopFiles?.releaseQuickExports?.(saved.map(file=>file.id).filter(Boolean));
  if(saved.length)throw Error('已保存 '+saved.length+' 个文件。'+error.message);
  throw error;
 }
 return saved;
}
let quickExportWrites=Promise.resolve(), quickExportRevision=0;
async function directExport(items,batch=false){
 if(!items.length)return;
 primeChime();
 const quick=!batch&&items.length===1,stack=batch&&items.length>1;
 const revision=++quickExportRevision;
 if(quick){
  removeQuickExportCard?.();
  const active=document.activeElement;
  if(active?.matches('input,textarea,[contenteditable=true]'))active.blur();
 }
 async function encode(){
  await prefsReady;
  const opts={...exportPrefs,format:'source'},now=Date.now(),records=[];
  for(const [i,d] of items.entries())records.push(await encodedPage(d,now,opts,batch?i:null));
  return {records,opts};
 }
 const ready=encode();
 ready.catch(()=>{});
 async function save(){
  const {records,opts}=await ready;
  const saved=await downloadPages(records,opts,quick|| (stack?'batch':false));
  exportComplete(records,opts);
  if(revision!==quickExportRevision){
   window.desktopFiles?.releaseQuickExports?.(saved.map(file=>file.id).filter(Boolean));
  }else if(stack){
   showBatchExportStack(records,saved);
  }else if(quick&&saved[0]?.previewBytes){
   const image=new Blob([saved[0].previewBytes],{type:records[0].blob.type});
   showQuickExportCard(image,saved[0],{quality:records[0].quality,meta:opts.meta});
  }
 }
 quickExportWrites=quickExportWrites.then(save).catch(e=>msg('导出失败：'+e.message));
 return quickExportWrites;
}
async function exportPreview(){
 await prefsReady;
 const current=doc(),batch=batchPages(),opts={...exportPrefs,format:'source'};let pages=[current],focus=0,grid=false,revision=0,records=[],urls=[];
 modal('导出前设置','<div id="exportSheet"><div class="previewBar previewNavigation"><select aria-label="导出范围" id="exportRange"><option>当前页</option><option>批量（'+batch.length+' 页）</option></select><div class="previewModes" role="group" aria-label="预览方式"><button id="singleView">单页</button><button id="gridView">全览</button></div><select aria-label="预览页" id="pageChoice"></select></div><div id="exportGallery"></div><div class="previewBar"><button class="border" id="cropExport">裁切图片</button><small id="cropSummary"></small></div><div class="previewBar"><label>格式 <select id="outFmt"><option value="source">跟随原格式</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="application/pdf">PDF</option><option value="image/vnd.adobe.photoshop">Photoshop PSD</option></select></label><label id="pdfModeLabel" hidden>PDF 保存方式 <select id="pdfMode"><option value="">请选择</option><option value="separate">每页一个 PDF</option><option value="merge">合并为一个 PDF</option></select></label>'+renameControls()+'</div><div class="previewBar" id="localQualityBar"><label for="localQuality">修改区域 压缩画质</label><select id="localQuality" aria-describedby="compressionHint"><option value="0">无（默认）</option><option value="80">80%</option><option value="60">60%</option><option value="40">40%</option><option value="30">30%</option><option value="10">10%</option></select><small id="compressionHint">额外压缩会降低修改区域的清晰度。</small></div><div class="previewBar" id="qualityBar"><label for="jpegQuality">全图画质</label><input type="range" id="jpegQuality" min="1" max="100" step="1"><output for="jpegQuality" id="qualityValue"></output></div><div class="previewBar"><span id="folderName"></span><button class="border" id="pickFolder">更改文件夹</button><button class="textbtn" id="defaultFolder">使用下载目录</button></div><label><input type="checkbox" id="outMeta"> 写入导出元数据</label><p class="hint">在文件里记录编辑软件名称和本次导出时间。导出时会重新生成图片，不复制原图的定位信息或编辑历史。</p><label class="chimeOption" id="openFolderLabel"><input type="checkbox" id="openFolder"> 导出后打开所在文件夹</label><label class="chimeOption"><input type="checkbox" id="exportSound"> 导出成功时播放提示音</label><label><input type="checkbox" id="rememberExport" checked> 记住当前设置</label><div class="dialogfoot"><button class="border" id="projectSaveAs">工程另存为 PSD…</button><span id="exportSize"></span><button class="primary" id="saveProof">导出当前页</button></div></div>');
 enableCanvasNavigation($('#dlg'));
 $('#projectSaveAs').onclick=saveProjectAs;
 const sheet=$('#exportSheet'),save=$('#saveProof'),gallery=$('#exportGallery');
 $('#openFolderLabel').hidden=!window.desktopFiles?.chooseFolder;
 $('#openFolder').checked=!!opts.openFolder;$('#openFolder').onchange=e=>{opts.openFolder=e.target.checked};
 $('#exportSound').checked=opts.sound!==false;$('#exportSound').onchange=e=>{opts.sound=e.target.checked};
 function folderLabel(){$('#folderName').textContent='保存到 '+(opts.folder?.name||opts.nativeFolder||(window.desktopFiles?'下载文件夹':'浏览器下载目录'))}
 let qualityTimer;const slider=$('#jpegQuality');slider.value=opts.quality;$('#qualityValue').value=opts.quality+'%';
 $('#localQuality').value=String(regionQuality(opts.localQuality));
 $('#localQuality').onchange=e=>{opts.localQuality=Number(e.target.value);refresh()};
 folderLabel();$('#namePattern').value=opts.naming;$('.nameExample span').textContent=serialName(new Date(),0,opts.naming);$('#outFmt').value=opts.format;$('#outMeta').checked=opts.meta;
 $('#pickFolder').disabled=!window.desktopFiles?.chooseFolder&&!window.showDirectoryPicker;$('#pickFolder').title=window.showDirectoryPicker?'选择导出目录':'此浏览器使用系统下载目录';
 async function setExportFolder(folder,nativeFolder){
  Object.assign(opts,{folder,nativeFolder});
  rememberOptions({folder,nativeFolder});
  folderLabel();
  try{await exportStore(true)}catch(e){msg('无法保存导出目录：'+e.message)}
 }
 $('#pickFolder').onclick=async()=>{
  try{
   if(window.desktopFiles?.chooseFolder){
    const dir=await window.desktopFiles.chooseFolder();
    if(dir)await setExportFolder(null,dir);
   }else{
    const folder=await showDirectoryPicker({mode:'readwrite'});
    await setExportFolder(folder,null);
   }
  }catch(e){if(e.name!=='AbortError')msg(e.message)}
 };
 $('#defaultFolder').onclick=()=>setExportFolder(null,null);
 gallery.addEventListener('wheel',e=>{
  const box=e.target.closest('.proofViewport');if(!box)return;
  e.preventDefault();e.stopPropagation();
  const img=box.firstElementChild,r=box.getBoundingClientRect(),b=img.getBoundingClientRect();
  const z=Number(box.dataset.zoom||1),next=Math.max(1,Math.min(16,z*Math.exp(-e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?box.clientHeight:1)*.003)));
  const factor=next/z,unit=r.width/box.clientWidth||1;
  const left=(e.clientX-r.left-(e.clientX-b.left)*factor)/unit,top=(e.clientY-r.top-(e.clientY-b.top)*factor)/unit;
  const w=img.offsetWidth*next,h=img.offsetHeight*next;
  const clamp=(v,span,view)=>span<=view?(view-span)/2:Math.max(view-span,Math.min(0,v));
  img.style.transform='translate('+clamp(left,w,box.clientWidth)+'px,'+clamp(top,h,box.clientHeight)+'px) scale('+next+')';img.style.left=img.style.top='0';box.dataset.zoom=next;
 },{passive:false});
 function release(){urls.forEach(URL.revokeObjectURL);urls=[]}
 function show(){
  $('#cropExport').disabled=grid&&pages.length>1;$('#cropSummary').textContent=grid&&pages.length>1?'切换到单页，逐张裁切':pages[focus]?.exportCrop?pages[focus].exportCrop.w+' × '+pages[focus].exportCrop.h+' px':'整张图片';
  gallery.classList.toggle('gridProof',grid);
  gallery.innerHTML=records.map((r,i)=>grid||i===focus?'<figure><div class="proofViewport"><img draggable="false" alt="'+esc(r.name)+'" src="'+urls[i]+'"></div><figcaption>'+esc(r.name)+' · '+(r.blob.size/1000).toFixed(1)+' KB'+(r.edits?'<br>'+esc(exportEditsLabel(r.edits)):'')+(r.localJpeg===0?'<br>修改区域未额外压缩。':r.localJpeg!=null?'<br>已按 '+r.localJpeg+'% JPEG 画质处理修改区域，保留文字边缘的压缩质感和噪点。':'')+'<br>'+(r.psd?(r.wholeProject?'分层 PSD · 含工程数据':'分层 PSD · 已裁切'):r.quality===null?'全图采用无损 PNG 编码。':'全图按 '+r.quality+'%'+(r.quality===100?'（最高画质）':'')+' JPEG 画质导出。')+'</figcaption></figure>':'').join('');
  $('#pageChoice').disabled=grid;$('#singleView').setAttribute('aria-pressed',String(!grid));$('#gridView').setAttribute('aria-pressed',String(grid));
 }
 async function refresh(){
  $('#localQualityBar').style.display=opts.format!==psdType&&pages.some(d=>d.ride||exportRasterType(d,opts.format)==='image/jpeg')?'':'none';
  clearTimeout(qualityTimer);$('#qualityBar').style.display=pages.some(d=>exportRasterType(d,opts.format)==='image/jpeg')?'':'none';
  const needsChoice=opts.format==='application/pdf'&&pages.length>1;$('#pdfModeLabel').hidden=!needsChoice;const run=++revision;release();records=[];save.disabled=true;gallery.textContent='正在生成预览…';$('#exportSize').textContent='';
  $('#pageChoice').innerHTML=pages.map((d,i)=>option(String(i),d.name,String(focus))).join('');
  save.textContent=pages.length===1?'导出当前页':'导出 '+pages.length+' 页';
  try{const result=[],now=Date.now();for(const [i,d] of pages.entries()){result.push(await encodedPage(d,now,opts,$('#exportRange').selectedIndex?i:null));if(!sheet.isConnected||run!==revision)return}
   records=result;urls=records.map(r=>URL.createObjectURL(r.preview));show();$('#exportSize').textContent=(pdfRecords(records,needsChoice?$('#pdfMode').value:null,opts.meta).reduce((a,r)=>a+r.blob.size,0)/1000000).toFixed(2)+' MB';save.disabled=needsChoice&&!$('#pdfMode').value;
  }catch(e){if(run===revision)gallery.textContent=e.message}
 }
 slider.oninput=()=>{
  opts.quality=Number(slider.value);$('#qualityValue').value=slider.value+'%';
  revision++;save.disabled=true;clearTimeout(qualityTimer);qualityTimer=setTimeout(refresh,150);
 };
 $('#pdfMode').onchange=refresh;
 $('#exportRange').onchange=e=>{pages=e.target.selectedIndex?batch:[current];focus=0;grid=pages.length>1;refresh()};
 $('#cropExport').onclick=()=>{if(pages[focus])openExportCrop(pages[focus],refresh).catch(e=>msg(e.message))};
 $('#singleView').onclick=()=>{grid=false;show()};$('#gridView').onclick=()=>{grid=true;show()};$('#pageChoice').onchange=e=>{focus=+e.target.value;show()};
 $('#outFmt').onchange=e=>{opts.format=e.target.value;refresh()};$('#outMeta').onchange=e=>{opts.meta=e.target.checked;refresh()};
 $('#namePattern').onchange=()=>{opts.naming=$('#namePattern').value;refresh()};
 $('#applyNames').onclick=()=>{opts.naming=$('#namePattern').value;renameAssets(pages,opts.naming);refresh()};
 $('#dlg').addEventListener('close',()=>{revision++;clearTimeout(qualityTimer);release();if(sheet.querySelector('#rememberExport')?.checked){rememberOptions(opts);exportStore(true).catch(()=>{})}},{once:true});
 save.onclick=async()=>{
  primeChime();save.disabled=true;
  try{
   const output=pdfRecords(records,opts.format==='application/pdf'?$('#pdfMode').value:null,opts.meta);
   const stack=output.length>1&&output.every(record=>/^image\/(png|jpeg)$/.test(record.blob.type));
   const exportRevision=stack?++quickExportRevision:0;
   const saved=await downloadPages(output,opts,stack?'batch':false);
   if($('#rememberExport').checked){rememberOptions(opts);await exportStore(true)}
   $('#dlg').close();exportComplete(records,opts);
   if(stack&&exportRevision===quickExportRevision)showBatchExportStack(output,saved);
   else if(stack)window.desktopFiles?.releaseQuickExports?.(saved.map(file=>file.id).filter(Boolean));
  }catch(e){msg(e.message);save.disabled=false}
 };
 refresh();
}

async function pdfImage(blob){
 const bmp=await createImageBitmap(blob),w=bmp.width,h=bmp.height;
 try{
  if(blob.type==='image/jpeg')return {w,h,filter:'DCTDecode',bytes:new Uint8Array(await blob.arrayBuffer())};
  const c=makeCanvas(w,h),ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(bmp,0,0);
  const rgba=ctx.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3);
  for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}
  return {w,h,filter:'FlateDecode',bytes:fflate.zlibSync(rgb,{level:3})};
 }finally{bmp.close()}
}
function makePdf(images,metadata){
 const chunks=[],offsets=[0],encoder=new TextEncoder();let length=0;
 function append(value){const bytes=typeof value==='string'?encoder.encode(value):value;chunks.push(bytes);length+=bytes.length}
 function obj(id,...contents){offsets[id]=length;append(id+' 0 obj\n');for(const chunk of contents)append(chunk);append('\nendobj\n')}
 append('%PDF-1.4\n');obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>');
 images.forEach(({w,h,bytes,filter},i)=>{
  const id=3+i*3,pw=w*.75,ph=h*.75,draw='q '+pw+' 0 0 '+ph+' 0 0 cm /Im0 Do Q\n';
  obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
  obj(id+1,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /'+filter+' /Length '+bytes.length+' >>\nstream\n',bytes,'\nendstream');
  obj(id+2,'<< /Length '+draw.length+' >>\nstream\n'+draw+'endstream');
 });
 let info='';if(metadata){const id=offsets.length;obj(id,'<< /Producer (GlyphDesk) /CreationDate (D:'+new Date().toISOString().replace(/[-:T]/g,'').slice(0,14)+'Z) >>');info=' /Info '+id+' 0 R'}
 const start=length;append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const pos of offsets.slice(1))append(String(pos).padStart(10,'0')+' 00000 n \n');
 append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R'+info+' >>\nstartxref\n'+start+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
function pdfBatchChoice(){
 return new Promise(resolve=>{
  modal('批量导出 PDF','<p>想怎样保存这些页面？</p><div class="dialogfoot"><button class="border" id="separatePdf">每页一个 PDF</button><button class="primary" id="mergePdf">合并为一个 PDF</button></div>');
  const dlg=$('#dlg');let choice=null;
  dlg.addEventListener('close',()=>resolve(choice),{once:true});
  for(const [id,mode] of [['separatePdf','separate'],['mergePdf','merge']])$('#'+id).onclick=()=>{choice=mode;dlg.close()};
 });
}
function pdfRecords(records,mode,meta){
 if(mode!=='merge'||records.length<2)return records;
 return [{blob:makePdf(records.map(r=>r.pdfImage),meta),name:records[0].name.replace(/\.pdf$/i,'')+'等'+records.length+'页.pdf'}];
}

let chimeContext,chimeBuffer,successTimer;
function primeChime(){
 try{
  chimeContext ||= new AudioContext();
  chimeBuffer ||= fetch('EXPORT_COMPLETE_WAV').then(r=>r.arrayBuffer()).then(b=>chimeContext.decodeAudioData(b)).catch(()=>{chimeBuffer=null;return null});
  if(chimeContext.state==='suspended')chimeContext.resume().catch(()=>{});
 }catch{}
}
function exportComplete(records,opts){
 const notice=$('#exportSuccess');
 const detail=notice.querySelector('small'),label=opts.nativeFolder?.split(/[\\/]/).filter(Boolean).at(-1)||opts.folder?.name||'下载文件夹';
 const count=records.length;
 const edits=records.some(r=>r.edits)?records.reduce((sum,r)=>({
  lines:sum.lines+(r.edits?.lines||0),areas:sum.areas+(r.edits?.areas||0)
 }),{lines:0,areas:0}):null;
 detail.textContent=(uiLanguage==='en'?count+(count===1?' page':' pages'):count+' 页')+' · ';
 if(window.desktopFiles?.openExportFolder){
  const link=document.createElement('button');link.textContent=label;link.style.cssText='background:none;border:0;color:inherit;padding:0;font:inherit;text-decoration:underline;pointer-events:auto;cursor:pointer';
  link.onclick=async()=>{try{const error=await desktopFiles.openExportFolder();if(error)msg(error)}catch(e){msg(e.message)}};detail.append(link);
 }else detail.append(label);
 if(edits)detail.append(document.createElement('br'),exportEditsLabel(edits));
 notice.hidden=false;clearTimeout(successTimer);
 successTimer=setTimeout(()=>notice.hidden=true,3700);
 if(opts.sound&&chimeContext&&chimeBuffer)chimeBuffer.then(buffer=>{
  if(!buffer||chimeContext.state!=='running')return;
  const player=chimeContext.createBufferSource();player.buffer=buffer;
  player.connect(chimeContext.destination);player.onended=()=>player.disconnect();player.start();
 });
}
const scaleControl=$('#uiScale');
const uiScaleMin=75,uiScaleMax=200,uiScaleStep=5;
for(let pct=uiScaleMin;pct<=uiScaleMax;pct+=uiScaleStep)scaleControl.add(new Option(pct+'%',String(pct)));
function applyUiScale(value,save=false){
 const requested=Number(value);
 const pct=Number.isFinite(requested)&&requested>0?Math.max(uiScaleMin,Math.min(uiScaleMax,uiScaleStep*Math.round(requested/uiScaleStep))):100;
 scaleControl.value=String(pct);if($('#homeScale'))$('#homeScale').value=String(pct);
 document.documentElement.style.setProperty('--ui-scale',pct/100);
 if(save){try{localStorage.setItem('glyph-ui-scale',String(pct))}catch{}}
}
function stepUiScale(direction){
 const previous=Number(scaleControl.value);
 applyUiScale(previous+direction*uiScaleStep,true);
 msg('界面缩放 '+scaleControl.value+'%');
}
try{applyUiScale(localStorage.getItem('glyph-ui-scale'))}catch{applyUiScale(100)}
scaleControl.onchange=()=>applyUiScale(scaleControl.value,true);
window.desktopFiles?.onScaleStep?.(direction=>stepUiScale(direction));
document.addEventListener('keydown',e=>{
 if(!primaryMod(e)||e.altKey||e.isComposing)return;
 const direction=['+','='].includes(e.key)||e.code==='NumpadAdd'?1:e.key==='-'||e.code==='NumpadSubtract'?-1:0;
 if(!direction)return;
 e.preventDefault();e.stopPropagation();stepUiScale(direction);
},true);
for(const node of [$('#importBtn kbd'),$('.dropmini small')])node.textContent=platformKeys(node.textContent);
$('#fit').title=platformKeys($('#fit').title);
$('#previewExport').title='导出前设置 · '+(macKeys?'⌘ + ⌥ + ⇧ + S':'Ctrl + Alt + Shift + S');
document.addEventListener('keydown',e=>{
 if(primaryMod(e)&&e.altKey&&e.shiftKey&&e.code==='KeyS'){
  e.preventDefault();
  if(!e.repeat&&!$('#dlg').open&&!$('#previewExport').disabled)$('#previewExport').click();
 }
},true);


// Compare the room on each side of the switcher with the actions' intrinsic width.
const topBar=$('.menubar'),topPages=topBar.querySelector('.seg'),topActions=topBar.querySelector('.actions');
function layoutTopBar(){
 const style=getComputedStyle(topBar);
 const inner=topBar.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
 const side=(inner-topPages.offsetWidth)/2-parseFloat(style.columnGap);
 topBar.classList.toggle('wrapActions',topActions.scrollWidth>side);
 topBar.classList.toggle('compactBrand',side<210);
}
layoutTopBar();
let topLayoutFrame=0;
const topLayoutObserver=new ResizeObserver(()=>{
 cancelAnimationFrame(topLayoutFrame);
 topLayoutFrame=requestAnimationFrame(layoutTopBar);
});
for(const el of [topBar,topPages,topActions,...topActions.children])topLayoutObserver.observe(el);

if(window.desktopFiles?.usage){
 const update=async()=>{if(document.hidden)return;try{const {cpu,mb}=await window.desktopFiles.usage();const el=$('#usage');el.hidden=false;el.textContent='CPU '+cpu.toFixed(1)+'% · 内存 '+Math.round(mb)+' MB'}catch{}};
 update();setInterval(update,4000);
}
