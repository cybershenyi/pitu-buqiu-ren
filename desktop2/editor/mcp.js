(()=>{
 const cfg=window.pituMcp;
 if(!cfg)return;
 const invoke=window.__TAURI__.core.invoke;
 const button=document.createElement('button');
 button.textContent='MCP';button.id='mcpOpen';
 document.querySelector('body > footer .footerRight').prepend(button);
 const panel=document.createElement('dialog');
 panel.id='mcpPanel';
 panel.innerHTML=`<style>
 #mcpPanel{width:min(580px,90vw);max-height:85vh;overflow:auto;padding:22px;border-radius:16px;background:var(--v-panel,#fff);color:var(--v-text,#24252a);border:1px solid var(--line);box-shadow:0 20px 60px #0003;font-size:13px}
 #mcpPanel::backdrop{background:#1114}
 #mcpPanel .mcRow{display:flex;align-items:center;justify-content:space-between;gap:10px}
 #mcpPanel strong{font-size:17px}
 #mcpPanel p{color:var(--v-muted,#656771);line-height:1.5;margin:7px 0}
 #mcpPanel button,#mcpPanel textarea,#mcpPanel select{font-size:13px;background:var(--v-paper,#f6f7fa);color:inherit;border:1px solid var(--line);border-radius:7px;padding:7px 11px}
 #mcpPanel button:hover:enabled{background:var(--v-choice,#e5e8ee)}
 #mcpPanel button:disabled{opacity:.45}
 #mcpPanel textarea,#mcpPanel pre{width:100%;font:12px/1.5 var(--mono);resize:vertical;margin:8px 0;user-select:text}
 #mcpPanel pre{max-height:170px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}
 #mcpPanel select{max-width:75%}
 #mcpPanel hr{border:0;border-top:1px solid var(--line);margin:16px 0}
 #mcpPanel label{display:flex;gap:8px;align-items:center;font-weight:600}
 #mcpPanel [hidden]{display:none}
 #mcpPanel details{margin-top:12px}
 #mcpPanel summary{cursor:pointer;font-weight:600;line-height:1.6}
 #mcpPanel .mcStep{font-weight:650;font-size:14px;margin:12px 0 6px}
 #mcpPanel #mcCopy{background:#1761c2;color:white;border-color:#1761c2;font-weight:600;padding:9px 15px}
 #mcpPanel #mcCopy:hover{background:#114e9f}
 #mcpPanel #mcPrompt{line-height:1.6;min-height:100px;white-space:pre-wrap;overflow-wrap:anywhere}
 #mcpPanel #mcFeedback{font-size:12px;flex:1}
 #mcpPanel #mcOutput:empty{display:none}
 </style>
 <div class="mcRow"><strong>让 AI 连接 P图不求人</strong><button id="mcClose">完成</button></div>
 <p>适用于这台电脑上支持本地 MCP 的 AI 工具，如 Codex 或 Claude Code。</p><hr>
 <label><input type="checkbox" id="mcEnable">1　允许本机应用访问工作区和训练库</label>
 <p id="mcHint">仅本次启动有效。开启后，同一用户下的本机程序可读取图片和文字、批量改字、撤销及导出。请只在信任本机客户端时开启。</p>
 <div class="mcStep">2　复制下面这段话，粘贴到 AI 对话框并发送</div>
 <textarea id="mcPrompt" aria-label="发给 AI 的连接说明" readonly rows="5"></textarea>
 <div class="mcRow"><button id="mcCopy">复制给 AI</button><span role="status" id="mcFeedback">包含本机程序路径，不含工作区内容。</span></div>
 <div class="mcStep">3　保持本软件打开，等 AI 报告测试结果</div>
 <p>核对 AI 返回的图片数量。如果 AI 提示需要重载配置，请按提示重载后再测试。移动或升级应用后，请重新复制。</p>
 <details><summary>手动配置 MCP · stdio</summary><textarea readonly rows="6" aria-label="客户端 JSON 配置" id="mcConfig"></textarea><button id="mcCopyJson">仅复制 JSON</button></details>
 <details><summary>批量导入图片 · 可选</summary><p>只在需要 AI 从指定目录导入图片时选择。已打开的图片无需此步骤。</p>
 <div class="mcRow"><button id="mcFolder">选择收件目录</button><span id="mcPath" style="max-width:65%;overflow-wrap:anywhere">未选择</span></div></details>
 <hr><details><summary>让 P图不求人连接其他 MCP 服务</summary><p>仅在本软件需要调用其他工具时使用。输入 JSON 数组，首项为可执行文件的绝对路径，其余为参数。只运行可信程序。</p>
 <textarea rows="3" id="mcArgv" spellcheck="false" aria-label="启动命令"></textarea>
 <div class="mcRow"><button id="mcConnect">连接并列出工具</button><button id="mcDisconnect" disabled>断开</button></div>
 <section id="mcTools" hidden><hr><div class="mcRow"><select aria-label="工具" id="mcSelect"></select><button id="mcCall">调用工具</button></div>
 <pre id="mcSchema"></pre><textarea id="mcArgs" rows="3" aria-label="工具参数">{}</textarea></section>
 <pre role="status" id="mcOutput"></pre></details>`;
 document.body.append(panel);
 const el=id=>panel.querySelector('#mc'+id);
 const enable=el('Enable'),tools=el('Tools'),select=el('Select'),output=el('Output');
 button.onclick=()=>panel.showModal();
 el('Close').onclick=()=>panel.close();
 enable.disabled=!cfg.available;
 if(!cfg.available)el('Hint').textContent='本机接口不可用，请检查是否有另一个实例正在运行。';
 el('Config').value=JSON.stringify({mcpServers:{pitu:{command:cfg.exe,args:['--mcp']}}},null,2);
 el('Prompt').value=`请帮我把这台电脑上的「P图不求人」配置为本地 MCP 服务，名称为 pitu，使用 stdio 连接。
请按你支持的格式添加配置。已有 pitu 时只更新这一项，保留其他服务。若你不能直接配置，请告诉我具体的设置位置和操作步骤。

${el('Config').value}

配置后请列出 pitu 的工具，调用 pitu_workspace，并告诉我当前打开了几张图片。即使数量为 0，也请确认调用是否成功。只做连接测试，不要修改图片、导出文件或读取微信。若无法连接，请说明失败原因和下一步操作。`;
 function copyForAi(field,buttonId,label){
  const box=el(field),button=el(buttonId),original=button.textContent;
  let timer;
  button.onclick=async()=>{
   clearTimeout(timer);
   let copied=false;
   try{await navigator.clipboard.writeText(box.value);copied=true}
   catch{
    box.focus();box.select();
    try{copied=document.execCommand('copy')}catch{}
   }
   button.textContent=copied?'已复制':'请按 ⌘C 复制';
   el('Feedback').textContent=copied?label:'已选中内容，请按 ⌘C 手动复制。';
   timer=setTimeout(()=>button.textContent=original,2500);
  };
 }
 copyForAi('Prompt','Copy','已复制，请粘贴到 AI 对话框并发送。');
 copyForAi('Config','CopyJson','已复制 JSON，可用于手动配置。');
 el('Argv').value=JSON.stringify([cfg.exe,'--mcp']);
 enable.checked=Boolean(cfg.enabled);
 button.textContent=enable.checked?'MCP · 开':'MCP';
 enable.onchange=async()=>{
 try{await invoke('mcp_enabled',{on:enable.checked});button.textContent=enable.checked?'MCP · 开':'MCP'}
 catch(e){enable.checked=false;button.textContent="MCP";output.textContent=String(e)}
 };
 const ids=new WeakMap(),operations=new WeakMap();
 const id=d=>{if(!ids.has(d))ids.set(d,crypto.randomUUID());return ids.get(d)};
 const check=()=>{if(!enable.checked&&!cfg.trainingOnly)throw Error('访问已关闭')};
 let folder=null,busyRequest=false;
 el('Folder').onclick=async()=>{
  if(folder){folder=null;el('Path').textContent='未选择';el('Folder').textContent='选择收件目录';return}
  folder=await desktopFiles.chooseFolder();
  if(folder){el('Path').textContent=folder;el('Folder').textContent='取消授权'}
 };
 const imageInfo=(d,i=docs.indexOf(d))=>({image:id(d),number:i+1,name:d.name,width:d.w,height:d.h,status:d.recognizing?'recognizing':d.ocrFailed?'failed':'ready'});
 function get(image){
  const d=docs.find(d=>id(d)===image);
  if(!d)throw Error('图片已关闭或 ID 过期，请重新读取工作区');
  if(d.recognizing)throw Error(d.name+' 正在识别');
  return d;
 }
 function many(images){
  if(new Set(images).size!==images.length)throw Error('重复图片');
  return images.map(get);
 }
 function field(d,k){
  const matches=editableFields(d).filter(f=>f.key===k);
  if(matches.length!==1)throw Error(d.name+' 字段不存在或不唯一 '+k);
  return matches[0];
 }
 function describe(d){
  const h=history(d);
  return {...imageInfo(d),undo:operations.get(h.past.at(-1))||null,redo:operations.get(h.future.at(-1))||null,
   fields:editableFields(d).map(f=>({key:f.key,label:f.role||names[f.key]||'正文',type:f.clock?'clock':f.amountPair?'amount':f.key,original:f.original,value:f.value,box:[f.x,f.y,f.w,f.h]}))};
 }
 function activate(d,k){
  if(d!==doc()||k)choose(docs.indexOf(d),k);
 }
 function batch(edits,dryRun){
  const groups=new Map(),changes=[];
  for(const e of edits){
   const d=get(e.image),f=field(d,e.key);
   if(f.value!==e.expected)throw Error(d.name+' 的 '+e.key+' 旧文字不匹配，已停止整批修改');
   if(!groups.has(d))groups.set(d,new Map());
   const group=groups.get(d);
   if(group.has(e.key))throw Error('同一字段不能重复修改');
   group.set(e.key,e);
   if(e.value!==e.expected)changes.push(e);
  }
  const plans=[];
  for(const [d,g] of groups){
   const next={...d,fields:d.fields.map(f=>g.has(f.key)?{...f,value:g.get(f.key).value}:f)};
   for(const e of g.values())if(e.value.length>2000||!isValid({...field(d,e.key),value:e.value},next))throw Error(d.name+' 的 '+e.key+' 格式无效');
   const rows=[...g.values()].filter(e=>e.expected!==e.value);
   if(rows.length)plans.push({d,rows});
  }
  if(dryRun||!plans.length)return {dryRun,changes,operation:null};
  const old=doc(),oldKey=key,oldMode=mode,op=crypto.randomUUID(),backups=[],results=[];
  try{
   for(const {d,rows} of plans){
    const h=history(d);
    backups.push({d,states:fieldStates(d),history:{...h,past:h.past.slice(),future:h.future.slice()}});
    activate(d);
    const applied=applyQwen(d,{edits:rows});
    operations.set(applied.entry,op);
    results.push({image:id(d),changes:applied.rows});
   }
  }catch(e){
   for(const b of backups){restoreQwen(b.d,b.states);Object.assign(history(b.d),b.history);queueRecent(b.d)}
   throw e
  }finally{
   idx=docs.indexOf(old);key=oldKey;mode=oldMode;render();
  }
  return {operation:op,results};
 }
 function moveHistory(a,redo){
  const targets=many(a.images),src=redo?'future':'past',dst=redo?'past':'future';
  for(const d of targets)if(operations.get(history(d)[src].at(-1))!==a.operation)throw Error('历史记录已变化，请重新读取字段');
  const old=doc();
  for(const d of targets){
   activate(d);stepHistory(redo);operations.set(history(d)[dst].at(-1),a.operation);
  }
  activate(old);
  return {operation:a.operation,images:a.images};
 }
 async function incoming(a){
  if(!folder)throw Error('请在 MCP 面板选择收件目录');
  const dir=folder;
  const names=(await invoke('project_list',{dir})).filter(n=>/\.(png|jpe?g|webp)$/i.test(n));
  check();
  if(folder!==dir)throw Error('收件目录授权已变更');
  if(!a.files)return {files:names};
  if(new Set(a.files).size!==a.files.length||!a.files.every(n=>names.includes(n)))throw Error('文件不存在、重复或超出收件目录');
  const results=[];
  for(const name of a.files){
   check();if(folder!==dir)throw Error('收件目录授权已变更');
   try{
    const data=await desktopFiles.projectRead(dir,name);
    check();if(folder!==dir)throw Error('收件目录授权已变更');
    const previous=new Set(docs);
    await importFiles([new File([data],name,{type:'image/'+name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg')})]);
    const d=docs.find(o=>!previous.has(o)&&o.name===name);
    results.push(d?imageInfo(d):{name,error:'图片读取失败'});
   }catch(e){results.push({name,error:String(e)})}
  }
  return {results};
 }
 async function processTool(name,a){
  check();
  if(!cfg.trainingOnly)await workspaceBoot;
  check();
  if(name==='pitu_training_status'){
   const [state,library]=await Promise.all([desktopFiles.trainingLibrary('list'),desktopFiles.trainingLibrary('read')]);
   return {...state,total:Object.keys(library.profiles).length};
  }
  if(name==='pitu_training_import'){
   const result=await desktopFiles.trainingLibrary('merge',a);
   if(await refreshExternalTraining()===null)throw Error('训练库已保存，刷新失败，请重试');
   return result;
  }
  if(name==='pitu_fields')return {images:many(a.images).map(describe)};
  if(name==='pitu_inbox')return incoming(a);
  if(name!=='pitu_workspace'){
   if(document.querySelector('.inlineEdit,dialog[open]:not(#mcpPanel)')||(!panel.contains(document.activeElement)&&document.activeElement?.matches('input:not([type=checkbox]),textarea,[contenteditable=true]')))throw Error('请先完成编辑或关闭对话框');
   if(name==='pitu_import')return incoming(a);
   if(!doc()||page!=='editor'||!vport.clientWidth)throw Error('请先打开画布');
   if(name==='pitu_select'){
    if(!docs[a.number-1])throw Error('素材编号不存在');
    choose(a.number-1);
   }else if(name==='pitu_zoom')zoomTo(a.percent/100);
   else if(name==='pitu_fit')fitView();
   else if(name==='pitu_focus'){
    const d=get(a.image),f=field(d,a.key);
    activate(d,f.key);
    zoomTo(Math.max(1,Math.min(4,vport.clientWidth*.8/Math.max(1,f.w))));
    const hit=vport.querySelector('.hit.sel');
    if(hit){
     const r=hit.getBoundingClientRect(),v=vport.getBoundingClientRect();
     vport.scrollBy({left:r.left+r.width/2-v.left-v.width/2,top:r.top+r.height/2-v.top-v.height/2,behavior:'instant'});
    }else reveal();
    return {image:id(d),key,zoomPercent:zoom*100};
   }else if(name==='pitu_edit')return batch([a],false);
   else if(name==='pitu_batch_edit')return batch(a.edits,a.dryRun);
   else if(name==='pitu_undo'||name==='pitu_redo')return moveHistory(a,name==='pitu_redo');
   else if(name==='pitu_preview'){
    const d=get(a.image),bitmap=await createImageBitmap(await exportBlob(d,Date.now(),'image/png'));
    const k=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    const c=makeCanvas(Math.max(1,Math.round(bitmap.width*k)),Math.max(1,Math.round(bitmap.height*k)));
    const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();check();
    return {preview:c.toDataURL('image/jpeg',.9).split(',')[1]};
   }else if(name==='pitu_export'){
    const results=[],now=Date.now();
    for(const d of many(a.images)){
     if(!enable.checked)break;
     try{
      const base=d.name.replace(/\.[^.]+$/,'').replace(/[\\/:\x00-\x1f]/g,'_').replace(/^\.+/,'').slice(0,55)||'图片';
      const bytes=await (await exportBlob(d,now,'image/'+a.format)).arrayBuffer();
      check();get(id(d));
      const saved=await desktopFiles.save(base+'-MCP.'+(a.format==='jpeg'?'jpg':'png'),bytes,null,false,false);
      results.push({image:id(d),filename:saved.name,bytes:bytes.byteLength});
     }catch(e){results.push({image:id(d),error:String(e)})}
    }
    return {results,stopped:results.length!==a.images.length};
   }else throw Error('未知工具');
  }
  return {active:doc()?idx+1:null,zoomPercent:doc()?Math.round(zoom*10000)/100:null,images:docs.map(imageInfo)};
 }
 window.pituRequest=async(requestId,{name,arguments:a})=>{
  if(busyRequest)return invoke('mcp_reply',{id:requestId,value:{error:'上一项操作仍在执行'}});
  busyRequest=true;
  let value;
  try{
   value=await processTool(name,a);
   if(JSON.stringify(value).length>2600000)throw Error('结果过大，请分批读取');
  }catch(e){value={error:e.message||String(e)}}
  finally{busyRequest=false}
  await invoke('mcp_reply',{id:requestId,value});
 };
 let list=[],busy=false;
 select.onchange=()=>{
  const t=list[select.selectedIndex];
  el('Schema').textContent=t?[t.description,JSON.stringify(t.inputSchema,null,2)].join('\n'):'';
  el('Args').value='{}';
 };
 async function run(action){
  if(busy)return;
  busy=true;output.textContent='正在处理…';
  const controls=['Connect','Disconnect','Call','Select','Argv','Args'];
  controls.forEach(k=>el(k).disabled=true);
  try{
   const data=action==='connect'?JSON.parse(el('Argv').value):action==='call'?{name:select.value,arguments:JSON.parse(el('Args').value)}:null;
   const result=await invoke('mcp_client',{action,data});
   if(action==='call')output.textContent=(result.content||[]).map(c=>c.type==='text'?c.text:'['+c.type+']').join('\n')||JSON.stringify(result);
   else{
    list=result.tools||[];select.replaceChildren(...list.map(t=>new Option(t.name,t.name)));
    select.onchange();tools.hidden=!list.length;el('Argv').readOnly=action==='connect';
    output.textContent=action==='connect'?'已连接 · '+list.length+' 个工具':'已断开';
   }
  }catch(e){output.textContent=String(e)}
  finally{
   busy=false;controls.forEach(k=>el(k).disabled=false);
   el('Connect').disabled=el('Argv').readOnly;el('Disconnect').disabled=!el('Argv').readOnly;
  }
 }
 el('Connect').onclick=()=>run('connect');
 el('Disconnect').onclick=()=>run('disconnect');
 el('Call').onclick=()=>run('call');
})();
