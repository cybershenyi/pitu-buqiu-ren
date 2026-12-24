(()=>{
 const invoke=window.__TAURI__.core.invoke;
 const run=(cmd,data)=>invoke(cmd,data).catch(e=>{throw Error(String(e))});
 const qa=s=>{if(window.__PITU_QA__)invoke('qa',{msg:String(s)})};
 window.testEditor=qa;
 if(window.__PITU_QA__){
  window.addEventListener('error',e=>qa('FAIL error '+e.message+' '+e.lineno));
  window.addEventListener('unhandledrejection',e=>qa('FAIL promise '+String(e.reason)));
  qa('bridge ready');
 }
 if(!crypto.randomUUID)crypto.randomUUID=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const builtin=run('built_in');
 let history;
 const dbAccess=(write,value)=>new Promise((resolve,reject)=>{
  const r=indexedDB.open('pitu.library',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('library');
  r.onerror=()=>reject(r.error);
  r.onsuccess=()=>{
   const db=r.result,tx=db.transaction('library',write?'readwrite':'readonly'),s=tx.objectStore('library');
   const q=write?s.put(value,'history'):s.get('history');
   tx.oncomplete=()=>{db.close();resolve(q.result)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
 const pick=()=>new Promise(resolve=>{
  const input=document.createElement('input');input.type='file';input.accept='.json';
  input.onchange=()=>resolve(input.files[0]);input.oncancel=()=>resolve(null);input.click();
 });
 function canonicalJson(value){
  return JSON.stringify(value,(_,part)=>part&&typeof part==='object'&&!Array.isArray(part)
   ?Object.fromEntries(Object.keys(part).sort().map(key=>[key,part[key]])):part);
 }
 let trainingWrite=Promise.resolve();
 function trainingLibrary(action,id){
  if(action==='import')return pick().then(file=>{
   if(!file)return null;
   if(file.size>20*1024*1024)throw Error('训练库超过 20 MiB');
   return queueTrainingWrite('replace',file);
  });
  if(action==='merge'||action==='activate')return queueTrainingWrite(action,id);
  return trainingWrite.then(()=>accessTrainingLibrary(action,id));
 }
 function queueTrainingWrite(action,value){
  const operation=trainingWrite.then(()=>accessTrainingLibrary(action,value));
  trainingWrite=operation.catch(()=>{});
  return operation;
 }
 async function accessTrainingLibrary(action,id){
  history??=dbAccess(false).catch(error=>{history=null;throw error});
  let h=await history||{versions:[],active:'builtin'};
  if(action==='read'){
   const v=h.versions.find(v=>v.id===h.active);
   return {name:v?.name||'内置训练库',profiles:{...await builtin,...v?.profiles}};
  }
  let imported;
  if(action==='replace'||action==='merge'){
   const name=id.name;
   const text=action==='merge'?id.libraryJson:await id.text();
   if(action==='merge'&&new TextEncoder().encode(text).length>1024*1024)throw Error('单次导入超过 1 MiB，请分批发送新增样本');
   const lib=JSON.parse(text);
   let profiles=lib?.profiles;
   if(lib?.format!=='glyphdesk-training-v1'||!profiles||Array.isArray(profiles)||!Object.keys(profiles).length||
     !Object.entries(profiles).every(([k,p])=>/^[a-f0-9]{64}$/.test(k)&&typeof p?.app==='string'&&typeof p.layout==='string'&&Array.isArray(p.fields)&&Array.isArray(p.groups)&&
      p.fields.every(t=>typeof t?.key==='string'&&typeof t.original==='string'&&typeof t.font==='string'&&[t.x,t.y,t.w,t.h].every(Number.isFinite)&&t.w>0&&t.h>0)&&
      p.groups.every(g=>Array.isArray(g?.keys)&&g.keys.every(key=>p.fields.some(t=>t.key===key)))))throw Error('训练库格式无效');
   if(action==='merge'){
    const active=h.versions.find(v=>v.id===h.active)?.profiles||{};
    const existing={...await builtin,...active};
    const updates=[];
    let added=0,replaced=0,saved=0;
    for(const [key,profile] of Object.entries(profiles)){
     if(!Object.hasOwn(existing,key))added++;
     else if(id.replaceExisting&&canonicalJson(existing[key])!==canonicalJson(profile))replaced++;
     else if(id.replaceExisting&&!Object.hasOwn(active,key))saved++;
     else continue;
     updates.push([key,profile]);
    }
    imported={added,replaced,saved,skipped:Object.keys(profiles).length-updates.length,total:Object.keys(existing).length+added};
    if(!updates.length)return {...imported,active:h.active};
    profiles={...active,...Object.fromEntries(updates)};
   }
   if(!crypto.subtle)throw Error('缺少文件校验能力');
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(profiles)));
   id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
   const version={id,name,importedAt:Date.now(),count:Object.keys(profiles).length,profiles};
   h={active:id,versions:[version,...h.versions.filter(v=>v.id!==id)].slice(0,3)};
  }else if(id&&(id==='builtin'||h.versions.some(v=>v.id===id)))h={...h,active:id};
  if(action!=='list'){await dbAccess(true,h);history=Promise.resolve(h)}
  if(imported)return {...imported,active:h.active};
  const versions=h.versions.map(({profiles,...meta})=>meta);
  if(versions.length)versions.push({id:'builtin',name:'内置训练库',importedAt:Date.UTC(2026,11,13),count:Object.keys(await builtin).length});
  return {versions,active:h.active};
 }
 let latest=null;
 async function save(name,data,folder,show,quick){
  const header=new TextEncoder().encode(JSON.stringify({name,folder,show}));
  const packet=new Uint8Array(4+header.length+data.byteLength);
  new DataView(packet.buffer).setUint32(0,header.length,true);
  packet.set(header,4);packet.set(new Uint8Array(data),4+header.length);
  const result=await run('write_image',packet.buffer);
  latest=result.id;
  if(quick)result.previewBytes=data;
  return result;
 }
 const chooseFolder=()=>run('choose');
 async function projectFolders(action,dir){
  let dirs=JSON.parse(localStorage.getItem('pitu.folders')||'[]');
  if(action==='add'){const folder=await chooseFolder();if(folder)dirs=[...new Set([folder,...dirs])]}
  if(action==='remove')dirs=dirs.filter(d=>d!==dir);
  localStorage.setItem('pitu.folders',JSON.stringify(dirs));
  return Promise.all(dirs.map(async dir=>{try{return {dir,names:await run('project_list',{dir})}}catch{return {dir,names:[],unavailable:true}}}));
 }
 // WKWebView can still deliver a file drop despite the local AppKit operation mask.
 // Suppress only our outbound session, never filter imports by name or file path.
 let outbound=null;
 for(const type of ['dragenter','dragover','dragleave','drop']){
  window.addEventListener(type,event=>{
   if(!outbound)return;
   event.preventDefault();
   event.stopImmediatePropagation();
   if(event.dataTransfer)event.dataTransfer.dropEffect='none';
  },true);
 }
 async function dragQuickExport(ids){
  const ended=new window.__TAURI__.core.Channel();
  outbound=ended;
  const clear=()=>{if(outbound===ended)outbound=null};
  ended.onmessage=clear;
  try{await run('drag_exports',{ids:Array.isArray(ids)?ids:[ids],ended})}
  catch(error){clear();throw error}
 }
 // Start native dragging before WebKit takes ownership of the drag session.
 function bindExportDrag(card,ids,onStart,onEnd){
  card.draggable=false;
  card.style.userSelect='none';
  card.style.webkitUserSelect='none';
  // AppKit consumes mouse-up on drop. WKWebView may then skip the next
  // pointerdown, while still delivering ordinary mouse events.
  card.addEventListener('mousedown',down=>{
   const button=down.target.closest('button');
   if(down.button!==0||(button&&button!==card))return;
   const gesture=new AbortController();
   const options={capture:true,signal:gesture.signal};
   const stop=()=>gesture.abort();
   for(const type of ['mouseup','blur','mousedown'])window.addEventListener(type,stop,options);
   window.addEventListener('mousemove',e=>{
    if(!(e.buttons&1)||!card.isConnected)return stop();
    if(Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)<4)return;
    stop();
    onStart?.();
    window.desktopFiles.dragQuickExport(ids).catch(error=>msg(error.message||String(error))).finally(()=>onEnd?.());
   },options);
  });
 }
 window.desktopFiles={
  systemFonts:/Mac/.test(navigator.platform)?()=>run('system_fonts'):undefined,
  ...(/Mac/.test(navigator.platform)?{
   systemFontBytes:(names,preferredFile)=>run('system_font_bytes',{names,preferredFile}),
   bindExportDrag,
   dragQuickExport
  }:{}),
  trainingLibrary,save,chooseFolder,projectFolders,
  inspect:bytes=>run('inspect',bytes),
  projectRead:(dir,name)=>run('project_read',{dir,name}),
  projectSave:async(name,data,folder)=>{const dir=folder||await chooseFolder();return dir&&save(name,data,dir,true,false)},
  revealQuickExport:id=>run('open_export',{id}),
  openExportFolder:()=>run('open_export',{id:latest}),
  copyExportImage:async data=>{
   const bitmap=await createImageBitmap(new Blob([data]));
   const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;
   c.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
   return navigator.clipboard.write([new ClipboardItem({'image/png':new Promise(resolve=>c.toBlob(resolve))})]);
  }
 };
})();
