async function checkMcp(){
 if(!window.pituMcp)return;
 const invoke=window.__TAURI__.core.invoke;
 const request=(action,data=null)=>invoke('mcp_client',{action,data});
 const call=(name,args={})=>request('call',{name,arguments:args});
 const value=async(...args)=>{
 const r=await call(...args);
 if(r.isError)throw Error(r.content[0].text);
 return JSON.parse(r.content[0].text);
 };
 const box=document.getElementById('mcEnable');
 const first=idx;
 try{
 const list=await request('connect',[window.pituMcp.exe,'--mcp']);
 if(list.tools.length!==16||!(await call('pitu_workspace')).isError)throw Error('MCP access');
 await invoke('mcp_enabled',{on:true});box.checked=true;
 const w=await value('pitu_workspace');
 if(w.images.length!==docs.length)throw Error('MCP list');
 if(docs.length>1&&(await value('pitu_select',{number:2})).active!==2)throw Error('MCP select');
 if((await value('pitu_zoom',{percent:125})).zoomPercent!==125)throw Error('MCP zoom');
 await value('pitu_fit');
 await value('pitu_select',{number:first+1});
 if(!(await call('pitu_select',{number:docs.length+1})).isError)throw Error('MCP range');
 let rejected=false;
 try{await call('pitu_zoom',{percent:999})}catch{rejected=true}
 if(!rejected)throw Error('MCP validation');
 testEditor('MCP handshake, denied, list, select, zoom, fit, invalid inputs OK');
 }finally{
 box.checked=false;
 await invoke('mcp_enabled',{on:false});
 await request('disconnect');
 }
}

async function checkMcpTraining(){
 if(!window.pituMcp)return;
 const invoke=window.__TAURI__.core.invoke;
 const request=(action,data=null)=>invoke('mcp_client',{action,data});
 const call=async(name,args={})=>{
  const result=await request('call',{name,arguments:args});
  const value=JSON.parse(result.content[0].text);
  if(result.isError)throw Error(value.error);
  return value;
 };
 const box=document.getElementById('mcEnable');
 const state=await desktopFiles.trainingLibrary('list');
 try{
  await request('connect',[window.pituMcp.exe,'--mcp']);
  await invoke('mcp_enabled',{on:true});box.checked=true;
  const library=await desktopFiles.trainingLibrary('read');
  const [existing,profile]=Object.entries(library.profiles)[0];
  const key='a'.repeat(64);
  const before=await call('pitu_training_status');
  const payload={name:'QA import',replaceExisting:false,libraryJson:JSON.stringify({format:'glyphdesk-training-v1',profiles:{[key]:profile,[existing]:{...profile,app:'Do not replace'}}})};
  let rejected=false;
  try{await call('pitu_training_import',{name:'invalid',replaceExisting:false,libraryJson:'{}'})}catch{rejected=true}
  if(!rejected)throw Error('MCP accepted invalid training library');
  const result=await call('pitu_training_import',payload);
  if(result.added!==1||result.skipped!==1||result.total!==before.total+1||trainingSamples[key]?.app!==profile.app||trainingSamples[existing]?.app!==profile.app)throw Error('MCP merge and refresh');
  const duplicate=await call('pitu_training_import',payload);
  const after=await call('pitu_training_status');
  if(duplicate.added!==0||after.total!==result.total||after.active!==result.active)throw Error('MCP repeat import');
  const replacement={name:payload.name,replaceExisting:true,libraryJson:JSON.stringify({format:'glyphdesk-training-v1',profiles:{[key]:{...profile,app:'QA revised'}}})};
  const revised=await call('pitu_training_import',replacement);
  if(revised.replaced!==1||revised.total!==result.total||trainingSamples[key]?.app!=='QA revised')throw Error('MCP replace and refresh');
  const keep={name:payload.name,replaceExisting:true,libraryJson:JSON.stringify({format:'glyphdesk-training-v1',profiles:{[existing]:profile}})};
  const saved=await call('pitu_training_import',keep);
  const kept=await call('pitu_training_import',keep);
  if(saved.saved!==1||saved.added||saved.replaced||saved.total!==result.total||kept.skipped!==1||kept.active!==saved.active)throw Error('MCP save builtin sample');
  testEditor('MCP training validation, merge, refresh, repeat, replace and save OK');
 }finally{
  await desktopFiles.trainingLibrary('activate',state.active);
  await refreshExternalTraining();
  box.checked=false;
  await invoke('mcp_enabled',{on:false});
  await request('disconnect');
 }
}
