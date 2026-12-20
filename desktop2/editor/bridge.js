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
 async function trainingLibrary(action,id){
  history??=dbAccess(false).catch(()=>null);
  let h=await history||{versions:[],active:'builtin'};
  if(action==='read'){
   const v=h.versions.find(v=>v.id===h.active);
   return {name:v?.name||'内置训练库',profiles:{...await builtin,...v?.profiles}};
  }
  if(action==='import'){
   const f=await pick();if(!f)return null;
   if(f.size>20*1024*1024)throw Error('训练库超过 20 MiB');
   const lib=JSON.parse(await f.text());
   const profiles=lib.profiles;
   if(lib.format!=='glyphdesk-training-v1'||!profiles||!Object.keys(profiles).length||
     !Object.entries(profiles).every(([k,p])=>/^[a-f0-9]{64}$/.test(k)&&typeof p?.app==='string'&&typeof p.layout==='string'&&Array.isArray(p.fields)&&Array.isArray(p.groups)&&
      p.fields.every(t=>typeof t.key==='string'&&typeof t.original==='string'&&typeof t.font==='string'&&[t.x,t.y,t.w,t.h].every(Number.isFinite)&&t.w>0&&t.h>0)&&
      p.groups.every(g=>Array.isArray(g.keys)&&g.keys.every(key=>p.fields.some(t=>t.key===key)))))throw Error('训练库格式无效');
   if(!crypto.subtle)throw Error('缺少文件校验能力');
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(profiles)));
   id=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
   const version={id,name:f.name,importedAt:Date.now(),count:Object.keys(profiles).length,profiles};
   h={active:id,versions:[version,...h.versions.filter(v=>v.id!==id)].slice(0,3)};
  }else if(id&&(id==='builtin'||h.versions.some(v=>v.id===id)))h={...h,active:id};
  if(action!=='list'){await dbAccess(true,h);history=Promise.resolve(h)}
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
 window.desktopFiles={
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
