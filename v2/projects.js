const psdFontNames={"sfDisplayUltralight":"SFProDisplay-Ultralight","sfDisplayThin":"SFProDisplay-Thin","sfDisplayLight":"SFProDisplay-Light","sfDisplayMedium":"SFProDisplay-Medium","sfDisplaySemibold":"SFProDisplay-Semibold","sfDisplayBold":"SFProDisplay-Bold","sfDisplayHeavy":"SFProDisplay-Heavy","sfDisplayBlack":"SFProDisplay-Black","barlowSCRegular": "BarlowSemiCondensed-Regular", "wcMedium": "WeChat-Sans-Std-Medium", "wcRegular": "WeChat-Sans-Std-Regular", "wcLight": "WeChat-Sans-Std-Light", "wcBold": "WeChat-Sans-Std-Bold", "aliBill": "AlipayNumber", "aliCredit": "AlipayNumber-Regular", "sfTextBold": "SFProText-Bold", "sfMedium": "SFProText-Medium", "sfSemi": "SFProText-Semibold", "sfText": "SFProText-Regular", "sfDisplay": "SFProDisplay", "pf": "PingFangSC-Regular", "pfMedium": "PingFangSC-Medium", "pfSemi": "PingFangSC-Semibold", "myRegular": "MaoYanHeiTi-Regular", "dinBold": "DINAlternate-Bold"};
// Local project snapshots keep canvas-backed edits alongside the source image.
function projectState(d){
 const images=[],ids=new Map();
 const state=JSON.stringify(d,(k,v)=>{
  if(['avatarRequest','recognizing','trainingPending','recentId'].includes(k))return undefined;
  if(v instanceof HTMLCanvasElement||v instanceof HTMLImageElement){
   if(!ids.has(v)){
    const c=v instanceof HTMLCanvasElement?v:makeCanvas(v.naturalWidth,v.naturalHeight);
    if(c!==v)c.getContext('2d').drawImage(v,0,0);
    ids.set(v,images.push(c.toDataURL())-1);
   }
   return {glyphBitmap:ids.get(v)};
  }
  return v;
 });
 return {version:1,state,images};
}
async function restoreProject(snapshot,fromFile=false){
 if(snapshot.version!==1||!Array.isArray(snapshot.images))throw Error('无法读取此工程版本');
 const safeImage=s=>typeof s==='string'&&/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(s);
 const images=await Promise.all(snapshot.images.map(async url=>{
  if(!safeImage(url))throw Error('无效的图层资源');
  const im=await loadImg(url),c=makeCanvas(im.width,im.height);c.getContext('2d').drawImage(im,0,0);return c;
 }));
 const d=JSON.parse(snapshot.state,(k,v)=>{
  if(['__proto__','constructor','prototype'].includes(k))throw Error('无效的工程字段');
  if(v&&Object.hasOwn(v,'glyphBitmap')){const c=images[v.glyphBitmap];if(!c)throw Error('缺少图层资源');return c}
  if(fromFile&&typeof v==='string'&&!['name','original','value','role','aiDraft'].includes(k)&&(/[<>"'{};]/.test(v)&&!safeImage(v)||/^(?:javascript:|https?:|file:)/i.test(v)))throw Error('工程中含有不支持的属性');
  if(typeof v==='string'&&['key','font','refFont','color','refColor','bg','textAlign','aa'].includes(k)&&!/^[-#\w. ()]+$/.test(v))throw Error('无效的图层属性');
  return v;
 });
 if(!safeImage(d.src)||!Array.isArray(d.fields)||!Array.isArray(d.mainText))throw Error('工程缺少原图或字段');
 await ensureTrainingFonts(d,[...d.fields,...d.mainText,d.status].filter(Boolean));
 joinMerchantOrderRows(d);
 const splitProfile=trainingSamples[d.trainingId||d.importHash];
 if(splitProfile?.fields.some(raw=>raw.amountPair)&&d.fields.some(f=>!f.amountPair&&/^[+−-]?[\d,.]+元$/.test(f.original))){
  const fresh={...d,fields:[],ticketGroups:[]};await applyTraining(fresh);
  for(const group of fresh.ticketGroups||[]){
   const [num,unit]=group.parts.map(p=>findField(fresh,p.key));
   if(!num?.amountPair||!unit?.pairUnit)continue;
   const i=d.fields.findIndex(f=>!f.amountPair&&f.original===num.original+unit.original&&Math.abs(f.y-num.y)<num.h/2&&Math.abs(f.x-num.x)<num.h/2);
   if(i<0)continue;
   const old=d.fields[i],m=/^([+−-]?[\d,.]*)([\s\S]*)$/.exec(old.value);
   num.value=m[1];unit.value=m[2];
   for(const field of [num,unit]){
    for(const prop of ['dx','dy','bulkRedraw','renderMethod','textAlign','aa'])if(old[prop]!=null)field[prop]=old[prop];
    if(old.color!==old.refColor)field.color=old.color;
    if(old.font!==old.refFont)field.font=old.font;
    field.px*=old.px/old.basePx;field.tracking+=old.tracking-(old.baseTracking||0);
   }
   d.fields.splice(i,1,num,unit);(d.ticketGroups||=[]).push(group);
  }
 }
 if(splitProfile?.fields.some(raw=>raw.parentField&&d.fields.some(old=>old.key===raw.parentField))){
  const fresh={...d};await applyTraining(fresh);
  for(const group of fresh.ticketGroups||[]){
   const parent=group.parts[0]?.parentField;
   if(!parent)continue;
   const index=d.fields.findIndex(f=>f.key===parent);
   if(index<0||changed(d.fields[index]))continue;
   d.fields.splice(index,1,...group.parts.map(p=>findField(fresh,p.key)));
   (d.ticketGroups||=[]).push(group);
  }
 }
 for(const layer of d.aiLayers||[]){layer.tiles=await Promise.all(layer.tiles.map(tile=>tile instanceof HTMLCanvasElement?loadImg(tile.toDataURL()):tile))}
 if(d.avatarCrop?.image instanceof HTMLCanvasElement)d.avatarCrop.image=await loadImg(d.avatarCrop.image.toDataURL());
 if(d.mainText.some(f=>alipayAmountAnnotation(d,f)&&f.refFont==='sfText')){
  await document.fonts.load(canvasFont('aliBill'));
  for(const f of d.mainText)upgradeBillAmount(d,f);
 }
 const profile=trainingSamples[d.trainingId||d.importHash],trained=profile?.fields||[];
 for(const raw of trained){
  const peer=numericPeer(profile,raw),field=peer&&findField(d,raw.key);
  if(!field||field.numericPeer===peer.key)continue;
  if(field.font===raw.font&&field.refFont===raw.font){
   await document.fonts.load(canvasFont(peer.font));
   const ratio=field.px/field.basePx;
   field.font=field.refFont=peer.font;
   field.basePx=100*field.h/measure(peer.font,field.original).h;field.px=field.basePx*ratio;
  }
  if(field.refFont===peer.font)field.numericPeer=peer.key;
 }
 for(const raw of trained.filter(f=>Number.isInteger(f.paymentDateOffset))){
  const field=findField(d,raw.key);
  if(field)field.paymentDateOffset=raw.paymentDateOffset;
 }
 for(const raw of trained.filter(f=>f.dateInkFit)){
  const field=findField(d,raw.key);
  if(field)field.dateInkFit=raw.dateInkFit;
 }
 if(profile?.layout==='信用卡消费明细'){
  d.system=profile.system;d.device=profile.device;
  for(const key of ['postedAmount','transactionAmount']){
   const i=d.fields.findIndex(f=>f.key===key);
   if(i<0||changed(d.fields[i]))continue;
   const group=profile.groups.find(g=>g.keys[0]===key+'Run0');
   if(!group)continue;
   const parts=group.keys.map(k=>trained.find(f=>f.key===k));
   await Promise.all(parts.map(raw=>document.fonts.load(canvasFont(raw.font),raw.original)));
   d.fields.splice(i,1,...parts.map(raw=>prepare(raw,d)));
   (d.ticketGroups||=[]).push({parts,right:false});
  }
 }
 if(profile?.system==='HarmonyOS'&&(!d.device||['待确认','华为'].includes(d.device))){
  d.device='华为';d.system='HarmonyOS';
  for(const f of editableFields(d)){
   const raw=trained.find(field=>field.key===f.key&&field.original===f.original);
   if(!raw||f.refFont!==raw.font)continue;
   const font=harmonyFace(raw);
   if(!font||font===f.refFont)continue;
   await document.fonts.load(canvasFont(font),f.original);
   const basePx=100*f.h/measure(font,f.original).h;
   if(f.font===f.refFont){f.font=font;f.px*=basePx/f.basePx}
   f.refFont=font;f.basePx=basePx;
  }
 }
 for(const raw of trained.filter(field=>Number.isFinite(field.baseTracking))){
  const f=d.fields.find(field=>field.key===raw.key&&field.original===raw.original);
  if(f&&f.baseTracking==null&&f.refFont===raw.font){
   if(f.tracking===0&&f.font===raw.font)f.tracking=raw.baseTracking;
   f.baseTracking=raw.baseTracking;
  }
 }
 const titleProfile=trained.find(f=>f.sampledTitle);
 const title=titleProfile&&d.fields.find(f=>f.key===titleProfile.key&&f.original===titleProfile.original);
 if(title&&!title.sampledTitle){
  const ratio=title.px/title.basePx;
  title.sampledTitle=true;title.designPx=titleProfile.designPx;
  title.basePx=title.designPx*d.w/1239;title.px=title.basePx*ratio;
 }
 const im=await loadImg(d.src);if(im.width!==d.w||im.height!==d.h)throw Error('原图尺寸不匹配');
 return d;
}
const psdType='image/vnd.adobe.photoshop';
async function makeProjectRecord(d,now,name,crop){
 const bounds=crop&&d.exportCrop||{x:0,y:0,w:d.w,h:d.h};
 const {x,y,w,h}=bounds,canvas=makeCanvas(w,h),ctx=canvas.getContext('2d'),children=[];
 function layer(label,box,draw,hidden=false,text=null){
  const l=Math.max(x,Math.floor(box.x)),t=Math.max(y,Math.floor(box.y));
  const r=Math.min(x+w,Math.ceil(box.x+box.w)),b=Math.min(y+h,Math.ceil(box.y+box.h));if(r<=l||b<=t)return;
  const tile=makeCanvas(r-l,b-t),tc=tile.getContext('2d');tc.translate(-l,-t);draw(tc);
  children.push({name:label,left:l-x,top:t-y,canvas:tile,hidden,...(text?{text}:{})});if(!hidden)ctx.drawImage(tile,l-x,t-y);
 }
 const im=await loadImg(d.src),layout=scene({...d,redrawAll:false},null,undefined,now),parts=layout.parts.filter(p=>!d.redrawAll||findField(d,p.key==='amountCopy'?'amount':p.key)?.bulkRedraw!==false);
 const edits=new Set(editableFields(d).filter(f=>f.addedText||changed(f)||f.key==='statusClock'&&statusValue(f,now)!==f.original).map(f=>f.key));
 for(const p of parts){
  if(!p.dirty||edits.has(p.key)||p.key==='amountCopy'&&edits.has('amount'))continue;
  const moved=Math.abs(p.target.x-p.src.x)>.5||Math.abs(p.target.y-p.src.y)>.5;
  p.dirty=edits.size>0&&moved;
  if(p.dirty)p.reuse=true;
 }
 layer('背景',bounds,t=>{t.drawImage(im,0,0);clearSceneInk(t,{parts});paintRewardPills(t,parts);for(const p of parts){if(!p.badge||!p.dirty)continue;const b=p.badge;t.fillStyle=p.bg;t.beginPath();t.roundRect(b.x,b.y,b.w,b.h,b.r);t.fill()}});
 children[0].name='背景';children[0].protected={position:true,composite:true,transparency:true};
 function typeInfo(p,field,value){
  if(!field||!value||p.locked||p.target.x<x||p.target.y<y||p.target.x+p.target.w>x+w||p.target.y+p.target.h>y+h)return null;
  const m=measure(field.font,value),sx=p.target.w/m.w,sy=p.target.h/m.h;
  if(!sx||!sy)return null;
  const face=faces.find(f=>f.id===field.font),font=psdFontNames[field.font]||face?.family||'ArialMT';
  const color=(field.color.match(/[a-f0-9]{2}/gi)||[]).map(v=>parseInt(v,16));
  const styleRuns=[];
  if(field.charFonts?.some(Boolean)){
   const start=p.src===field?0:field.value.indexOf(value);
   for(let i=0;i<value.length;i++){
    const id=field.charFonts[Math.max(0,start)+i]||field.font;
    const name=psdFontNames[id]||faces.find(f=>f.id===id)?.family||font;
    if(styleRuns.at(-1)?.style.font.name===name)styleRuns.at(-1).length++;
    else styleRuns.push({length:1,style:{font:{name}}});
   }
  }
  return {text:value,...(styleRuns.length?{styleRuns}:{}),transform:[1,0,0,1,p.target.x-x+m.left*sx,p.target.y-y+m.asc*sy],
   style:{font:{name:font},fontSize:100*sy,fillColor:{r:color[0],g:color[1],b:color[2]}}};
 }
 function drawPart(p){
  const owner=p.key==='amountCopy'?'amount':p.key,field=findField(d,owner),box=p.target;
  layer(field?.value||field?.role||'图形',{x:box.x-4,y:box.y-4,w:box.w+9,h:box.h+9},t=>{
   if(p.src.vectorDivider){t.strokeStyle=p.src.color;t.lineWidth=box.w;t.lineCap='round';t.beginPath();t.moveTo(box.x+box.w/2,box.y+box.w/2);t.lineTo(box.x+box.w/2,box.y+box.h-box.w/2);t.stroke()}
   else if(p.reuse&&p.im)sourcePatch(t,p.im,p.src,box);
   else if(p.g)t.drawImage(p.g.c,box.x-p.phaseX-3,box.y-p.phaseY-3);
  },false,edits.has(owner)?typeInfo(p,field,p.renderValue):null);
 }
 for(const p of parts)if(p.dirty&&!p.src.addedText)drawPart(p);
 for(const p of parts)if(p.locked&&!p.dirty&&p.im){
  const r=p.src;if(parts.some(q=>q.dirty&&q.src.x-2<r.x+r.w&&q.src.x+q.src.w+2>r.x&&q.src.y-2<r.y+r.h&&q.src.y+q.src.h+2>r.y))
   layer('原图装饰',r,t=>t.drawImage(p.im,r.x,r.y,r.w,r.h,r.x,r.y,r.w,r.h));
 }
 for(const p of parts)if(p.src.addedText&&p.g)drawPart(p);
 if(d.avatarTile){const b=d.avatarBounds;layer('头像',{...b,...avatarDimensions(b)},t=>paintAvatar(t,d))}
 for(const b of d.chatAvatars||[]){
  const t=d.chatAvatarTiles?.[b.id],y=b.y+(b.visibleTop||0);
  if(t)layer('头像 '+b.id,{x:b.x,y,w:t.width,h:t.height},ctx=>ctx.drawImage(t,b.x,y));
 }
 for(const l of d.aiLayers||[])layer(l.name,l,t=>paintAiLayers(t,{aiLayers:[{...l,hidden:false}]}),!!l.hidden);
 if(crop){await proofReady;if(proofState.enabled){if(!proofCurrentTile)await syncProof();layer('审稿水印',bounds,t=>{t.translate(x,y);drawProof(t,w,h,proofState.active,proofCurrentTile)})}}
 const wholeProject=!(crop&&d.exportCrop),imageResources={};
 if(wholeProject){
 const fingerprint=await projectDigest(canvas);
 const packed=fflate.zlibSync(fflate.strToU8(JSON.stringify(projectState(d))));
 const payload=await readFile(new Blob([packed]));
 const xmpMetadata='<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:gd="urn:glyphdesk:project:1"><gd:fingerprint>'+fingerprint+'</gd:fingerprint><gd:state>'+payload.slice(payload.indexOf(',')+1)+'</gd:state></rdf:Description></rdf:RDF></x:xmpmeta>';
 imageResources.xmpMetadata=xmpMetadata;
 }
 const bytes=agPsd.writePsd({width:w,height:h,canvas,children,imageResources});
 return {blob:new Blob([bytes],{type:psdType}),preview:await blobOf(canvas,'image/png'),quality:null,name:name+'.psd',psd:true,wholeProject};
}
async function projectDigest(canvas){
 const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels)),v=>v.toString(16).padStart(2,'0')).join('');
}
async function openPsd(file){
 const bytes=await file.arrayBuffer(),head=new DataView(bytes);
 if(bytes.byteLength<26||head.getUint32(0)!==0x38425053||head.getUint32(14)*head.getUint32(18)>100000000)throw Error('PSD 尺寸或文件头无效');
 const psd=agPsd.readPsd(bytes,{skipLayerImageData:true,skipThumbnail:true});
 const payload=psd.imageResources?.xmpMetadata?.match(/<gd:state>([A-Za-z0-9+/=]+)<\/gd:state>/)?.[1];
 const fingerprint=psd.imageResources?.xmpMetadata?.match(/<gd:fingerprint>([a-f0-9]{64})<\/gd:fingerprint>/)?.[1];
 if(payload&&psd.canvas&&fingerprint===await projectDigest(psd.canvas)){
  const packed=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
  const d=await restoreProject(JSON.parse(fflate.strFromU8(fflate.unzlibSync(packed))),true);
  if($('#dlg').open)$('#dlg').close();
  docs.push(d);choose(docs.length-1);queueRecent(d);return;
 }
 if(!psd.canvas)throw Error('PSD 缺少兼容性合成图');
 const blob=await blobOf(psd.canvas,'image/png');
 await importFiles([new File([blob],file.name.replace(/\.psd$/i,'.png'),{type:'image/png'})]);
}
async function saveProjectAs(){
 const d=doc();if(!d||d.recognizing)return;
 try{
  const r=await makeProjectRecord(d,Date.now(),d.name.replace(/\.[^.]+$/,''),false);
  if(window.desktopFiles?.projectSave){if(!await desktopFiles.projectSave(r.name,await r.blob.arrayBuffer(),localStorage.getItem('homePsdRoot')))return}
  else await downloadPages([r],{});
  queueRecent(d);msg('已保存 PSD 工程');
 }catch(e){msg('工程保存失败：'+e.message)}
}

const recentDb=new Promise((resolve,reject)=>{
 const r=indexedDB.open('GlyphDesk-projects',1);
 r.onupgradeneeded=()=>{r.result.createObjectStore('list',{keyPath:'id'});r.result.createObjectStore('data')};
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
});
function resultOf(request){return new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
const sessionKey='glyphdesk.exitWorkspace';
async function saveExitWorkspace(keep){
 if(!keep){
  localStorage.removeItem(sessionKey);localStorage.setItem(dismissedStartupAssetsKey,'1');
  recentDb.then(db=>db.transaction('data','readwrite').objectStore('data').delete(sessionKey)).catch(()=>{});
  return;
 }
 // A failed import must not prevent saving the documents already on the canvas.
 if(keep)await ocrQueue.catch(()=>{});
 const db=await recentDb, snapshot=keep&&docs.length?{idx,key,items:docs.map(d=>({id:d.recentId,state:projectState(d)}))}:null;
 const tx=db.transaction('data','readwrite'),store=tx.objectStore('data');
 if(snapshot)store.put(snapshot,sessionKey);else store.delete(sessionKey);
 await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=()=>fail(tx.error)});
 if(snapshot)localStorage.setItem(sessionKey,'1');
 else{localStorage.removeItem(sessionKey);localStorage.setItem(dismissedStartupAssetsKey,'1')}
}
async function restoreExitWorkspace(){
 if(!localStorage.getItem(sessionKey))return false;
 const db=await recentDb,s=await resultOf(db.transaction('data').objectStore('data').get(sessionKey));
 if(!s?.items?.length)return false;
 docs=await Promise.all(s.items.map(async item=>{const d=await restoreProject(item.state);d.recentId=item.id;return d}));
 choose(Math.max(0,Math.min(s.idx,docs.length-1)),s.key);return true;
}
const recentTimers=new WeakMap();
function queueRecent(d){
 if(!d||d.recognizing)return;
 if(!d.recentId)d.recentId=crypto.randomUUID();
 clearTimeout(recentTimers.get(d));recentTimers.set(d,setTimeout(()=>writeRecent(d).catch(e=>msg('最近工程保存失败：'+e.message)),300));
}
async function writeRecent(d){
 const db=await recentDb,im=await loadImg(d.src),s=Math.min(1,160/d.w,170/d.h);
 const c=makeCanvas(d.w*s,d.h*s),t=c.getContext('2d');t.scale(s,s);t.drawImage(im,0,0);paintScene(t,scene(d));paintAvatar(t,d);paintAiLayers(t,d);
 const state=projectState(d),tx=db.transaction(['list','data'],'readwrite'),list=tx.objectStore('list'),data=tx.objectStore('data');
 list.put({id:d.recentId,name:d.name,thumb:c.toDataURL('image/png'),time:Date.now()});data.put(state,d.recentId);
 const all=list.getAll();all.onsuccess=()=>{for(const old of all.result.sort((a,b)=>b.time-a.time).slice(24)){list.delete(old.id);data.delete(old.id)}};
 await new Promise((ok,fail)=>{tx.oncomplete=ok;tx.onabort=()=>fail(tx.error)});
 if(!$('#projectHome').hidden)await renderRecents();
}
function homeButton(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=()=>Promise.resolve().then(fn).catch(e=>msg(e.message));return b}
function homeFile(button,name,thumb){
 button.className='fileCard';button.title=name;
 const preview=document.createElement(thumb?'img':'span');
 preview.className='filePreview';
 if(thumb){preview.src=thumb;preview.alt='';preview.loading='lazy'}else preview.textContent=name.split('.').pop().toUpperCase();
 const label=document.createElement('span');label.textContent=name;button.replaceChildren(preview,label);
 button.hidden=!name.toLowerCase().includes($('#homeFilter').value.trim().toLowerCase());
 return button;
}
async function renderRecents(){
 const db=await recentDb,rows=await resultOf(db.transaction('list').objectStore('list').getAll()),list=$('#recentProjects');
 list.replaceChildren();
 for(const r of rows.sort((a,b)=>b.time-a.time)){
  const b=homeButton(r.name,async()=>{
   let i=docs.findIndex(d=>d.recentId===r.id);
   if(i<0){const state=await resultOf(db.transaction('data').objectStore('data').get(r.id));const d=await restoreProject(state);d.recentId=r.id;i=docs.push(d)-1}
   choose(i);queueRecent(docs[i]);
  });
  list.append(homeFile(b,r.name,r.thumb));
 }
 if(!rows.length)list.textContent='打开或编辑图片后，可以在这里继续。';
}
async function refreshFolders(action='list',dir=''){
 const list=$('#pinnedProjects');
 if(!window.desktopFiles?.projectFolders){list.textContent='请在桌面版管理常驻文件夹。';return}
 const folders=await desktopFiles.projectFolders(action,dir);
 list.replaceChildren();
 for(const f of folders){
  const card=document.createElement('article'),header=document.createElement('header'),title=document.createElement('strong');title.textContent=f.dir;header.append(title,homeButton('移除',()=>refreshFolders('remove',f.dir)));card.append(header);
  const files=document.createElement('div');files.className='files';card.append(files);
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;
   const button=entry.target;observer.unobserve(button);
   window.desktopFiles?.projectThumb?.(f.dir,button.title).then(src=>{if(src&&button.isConnected)homeFile(button,button.title,src)}).catch(()=>{});
  }},{root:$('#projectHome')});
  for(const name of f.names){files.append(homeFile(homeButton(name,async()=>{
   const bytes=await desktopFiles.projectRead(f.dir,name);
   const ext=name.split('.').pop().toLowerCase();
   const type=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',psd:psdType})[ext];
   await importFiles([new File([bytes],name,{type})]);
  }),name,f.thumbs?.[name]))}
  for(const button of files.children)observer.observe(button);
  if(!f.names.length)card.append(f.unavailable?'文件夹不可用':'暂无图片或 PSD 工程');
  list.append(card);
 }
 if(!folders.length)list.textContent='添加常用素材或工程所在的文件夹。';
}
async function enterProjectHome(){
 closeInline();if($('#dlg').open)$('#dlg').close();
 stopRedrawMotion();page='home';$('#editor').hidden=true;$('#library').hidden=true;$('#projectHome').hidden=false;
 all('[data-page]').forEach(b=>b.classList.remove('active'));
 $('#homeTheme').replaceChildren(...Object.entries(viewThemes).map(([k,v])=>new Option(v,k)));
 $('#homeTheme').value=viewPrefs.theme;
 $('#homeScale').replaceChildren(...Array.from(scaleControl.options,o=>new Option(o.text,o.value)));$('#homeScale').value=scaleControl.value;
 $('#homeList').value=localStorage.getItem('homeFileView')||'grid';$('#projectHome').dataset.list=String($('#homeList').value==='list');
 $('#homeSettings').open=!localStorage.getItem('homeArchiveChoice');
 await prefsReady;showHomeLocations();
 await Promise.all([renderRecents(),refreshFolders()]);
}
$('#projectHomeBtn').onclick=()=>enterProjectHome().catch(e=>msg(e.message));
$('#homeOpen').onclick=()=>$('#picker').click();$('#homeBack').onclick=()=>selectPage('editor');
function showHomeLocations(){
 $('#psdLocation').textContent=localStorage.getItem('homePsdRoot')||'每次选择';
 $('#exportLocation').textContent=exportPrefs.nativeFolder||'默认目录';
}
$('#homeFilter').oninput=e=>{for(const b of all('#projectHome .fileCard'))b.hidden=!b.title.toLowerCase().includes(e.target.value.trim().toLowerCase())};
$('#homeTheme').onchange=e=>{viewPrefs.theme=e.target.value;applyViewPrefs(true)};
$('#homeScale').onchange=e=>applyUiScale(e.target.value,true);
$('#homeList').onchange=e=>{localStorage.setItem('homeFileView',e.target.value);$('#projectHome').dataset.list=String(e.target.value==='list')};
$('#psdRoot').onclick=async()=>{const dir=await window.desktopFiles?.chooseFolder();if(dir){localStorage.setItem('homePsdRoot',dir);localStorage.setItem('homeArchiveChoice','on');showHomeLocations()}};
$('#skipArchive').onclick=()=>{localStorage.removeItem('homePsdRoot');localStorage.setItem('homeArchiveChoice','skip');showHomeLocations();$('#homeSettings').open=false};
$('#exportRoot').onclick=async()=>{const dir=await window.desktopFiles?.chooseFolder();if(dir){await prefsReady;rememberOptions({nativeFolder:dir,folder:null});await exportStore(true);showHomeLocations()}};
$('#homePin').onclick=()=>refreshFolders('add').catch(e=>msg(e.message));
document.addEventListener('keydown',e=>{if(primaryMod(e)&&e.key.toLowerCase()==='s'&&!e.isComposing&&page==='editor'){e.preventDefault();saveProjectAs()}});
