// Desktop requests use the same two provider adapters as the web editor.
const aiProviders={
 openai:{name:'OpenAI',model:'gpt-image-2.6-sunburst'},
 seedream:{name:'Seedream 5.5',model:'doubao-seedream-5-5-261028'}
};
const aiCredentials=new Map();
const aiPrefs=(()=>{try{return JSON.parse(localStorage.getItem('glyph-ai-options'))||{}}catch{return {}}})();
function saveAiPrefs(){try{localStorage.setItem('glyph-ai-options',JSON.stringify(aiPrefs))}catch{}}
let aiProvider=aiPrefs.provider==='seedream'?'seedream':'openai',aiMode='remove',aiActive=null;
async function composedImage(d){
 const c=makeCanvas(d.w,d.h),ctx=c.getContext('2d');
 ctx.drawImage(await loadImg(d.src),0,0);paintScene(ctx,scene(d));paintAvatar(ctx,d);paintAiLayers(ctx,d);return c;
}
function boundedBox(d,r){
 const clamp=(n,max)=>Math.max(0,Math.min(Math.round(n),max));
 const x=clamp(r.x,d.w-1),y=clamp(r.y,d.h-1);
 return {x,y,w:Math.max(1,clamp(r.x+r.w,d.w)-x),h:Math.max(1,clamp(r.y+r.h,d.h)-y)};
}
const dialogPlacements=new WeakMap();
function enableAiDrag(dialog,anchorButton=$('#aiTool'),align='right'){
 dialogPlacements.get(dialog)?.();
 const handle=dialog;let moved=false,aiPosition=null;
 function position(x,y){
  const rect=dialog.getBoundingClientRect();
  const px=Math.max(0,Math.min(x,innerWidth-rect.width)),py=Math.max(0,Math.min(y,innerHeight-rect.height));
  // Client coordinates include the application's CSS zoom.
  const scale=rect.width/dialog.offsetWidth||1;
  Object.assign(dialog.style,{position:'fixed',margin:'0',right:'auto',bottom:'auto',left:px/scale+'px',top:py/scale+'px'});
  aiPosition={x:px,y:py};
 }
 function anchor(){
  if(!anchorButton)return;
  const b=anchorButton.getBoundingClientRect(),r=dialog.getBoundingClientRect();
  const above=b.bottom+8+r.height>innerHeight&&b.top>innerHeight-b.bottom;
  position(align==='left'?b.left:b.right-r.width,above?b.top-8-r.height:b.bottom+8);
 }
 anchor();
 handle.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('button,a,input,textarea,select,label,[role="button"],[contenteditable=true]'))return;
  const box=dialog.getBoundingClientRect(),title=dialog.querySelector('.dialoghead,header,h2');
  if(!title||e.clientX<box.left||e.clientX>=box.right||e.clientY<box.top||e.clientY>title.getBoundingClientRect().bottom)return;
  moved=true;e.preventDefault();
  const r=dialog.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
  handle.setPointerCapture(e.pointerId);
  const end=m=>{if(m.pointerId===e.pointerId)handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null};
  handle.onpointermove=m=>{if(m.pointerId!==e.pointerId)return;if(!(m.buttons&1)){end(m);return}position(m.clientX-dx,m.clientY-dy)};
  handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=end;
 };
 const constrain=()=>{if(dialog.open){if(moved)position(aiPosition.x,aiPosition.y);else anchor()}};
 const observer=new ResizeObserver(constrain);observer.observe(dialog);window.addEventListener('resize',constrain);
 const body=dialog.querySelector('#dialogBody'),desk=dialog.querySelector('.qDesk');
 let fitObserver;
 function fitDesk(){
  if(!desk||!dialog.open)return;
  const scale=dialog.getBoundingClientRect().width/dialog.offsetWidth||1;
  const space=innerHeight/scale-parseFloat(getComputedStyle(dialog).paddingTop)-parseFloat(getComputedStyle(dialog).paddingBottom)-12;
  const z=Math.min(1,space/Math.max(1,body.scrollHeight));
  if(Number.isFinite(z)&&Math.abs((parseFloat(body.style.zoom)||1)-z)>.005)body.style.zoom=String(z);
  constrain();
 }
 if(desk){fitObserver=new ResizeObserver(fitDesk);fitObserver.observe(body);window.addEventListener('resize',fitDesk);fitDesk()}
 const cleanup=()=>{if(fitObserver){fitObserver.disconnect();window.removeEventListener('resize',fitDesk);body.style.removeProperty('zoom')}dialog.removeEventListener('close',cleanup);dialogPlacements.delete(dialog);handle.onpointerdown=handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;observer.disconnect();window.removeEventListener('resize',constrain);for(const prop of ['position','margin','right','bottom','left','top'])dialog.style.removeProperty(prop)};dialogPlacements.set(dialog,cleanup);dialog.addEventListener('close',cleanup);
}
function enableCanvasNavigation(dialog){
 // Modal backdrops receive pointer events aimed at the underlying canvas.
 const navigation=new AbortController(),listen={signal:navigation.signal};
 function canvasUnder(e){
  if(e.target!==dialog)return null;
  const inside=node=>{const r=node.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom};
  if(inside(dialog))return null;
  return [vport,$('#originalViewport')].find(v=>!v.hidden&&inside(v));
 }
 let pan=null;
 dialog.addEventListener('wheel',e=>{
  const v=canvasUnder(e);if(!v)return;e.preventDefault();
  const delta=(e.deltaY||e.deltaX)*(e.deltaMode===1?16:e.deltaMode===2?400:1);
  anchoredZoom(zoom*Math.exp(-Math.max(-240,Math.min(240,delta))*.0025),e.clientX,e.clientY,v);
 },{passive:false,...listen});
 dialog.addEventListener('pointerdown',e=>{
  const v=canvasUnder(e);if(e.button!==1||!v)return;e.preventDefault();
  pan={v,x:e.clientX,y:e.clientY,left:v.scrollLeft,top:v.scrollTop,id:e.pointerId};dialog.setPointerCapture(e.pointerId);
 },listen);
 dialog.addEventListener('pointermove',e=>{
  if(!pan||pan.id!==e.pointerId)return;
  const scale=pan.v.offsetWidth/pan.v.getBoundingClientRect().width;
  pan.v.scrollLeft=pan.left+(pan.x-e.clientX)*scale;pan.v.scrollTop=pan.top+(pan.y-e.clientY)*scale;matchPane(pan.v);
 },listen);
 dialog.addEventListener('lostpointercapture',()=>pan=null,listen);
 dialog.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()},listen);
 dialog.addEventListener('close',()=>navigation.abort(),{once:true});
}
const aiResults=new WeakMap();
let lastAiTask='';
function aiFee(provider,model,usage,im){
 if(provider==='seedream'&&model.startsWith('doubao-seedream-5-5')){
  const pixels=im.naturalWidth*im.naturalHeight;return pixels<=8300000?.05+(pixels<=2610000?.13:pixels<=4630000?.23:.52):null;
 }
 const input=usage?.input_tokens_details;
 if(provider==='openai'&&/^gpt-image-2[.]6-(sunburst|flare)$/.test(model)&&[input?.image_tokens,input?.text_tokens,usage?.output_tokens].every(Number.isFinite))return (input.image_tokens*8+input.text_tokens*5+usage.output_tokens*30)/1e6;
 return null;
}
const qwenRegions=new WeakMap();
let batchingQwen=false;
function fieldStates(d){return Object.fromEntries(editableFields(d).map(f=>[f.key,{...snapshot(f),dateTyped:f.dateTyped}]))}
function restoreQwen(d,states){for(const [k,v] of Object.entries(states)){const f=findField(d,k);if(f)Object.assign(f,v)}}
// Recognize the editable slots while retaining the field's original separators.
function qwenTemporalSlots(f){
 const value=f.value, slots=[];
 function collect(match,parts){
  if(!match)return;
  let start=match.index;
  parts.forEach((part,i)=>{const digits=match[i+1];if(!digits)return;const at=value.indexOf(digits,start);slots.push({part,at,digits});start=at+digits.length});
 }
 collect(value.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?=日|\s|$)/),['year','month','day']);
 if(!slots.length&&f.key==='md')collect(value.match(/^(\d{1,2})[-/.月](\d{1,2})/),['month','day']);
 if(!slots.length&&f.key==='year')collect(value.match(/^(\d{4})/),['year']);
 collect(value.match(/(?:^|\s)(\d{1,2})[:：](\d{2})(?:[:：](\d{2}))?$/),['hour','minute','second']);
 return slots;
}
function qwenMentionedParts(words){
 const parts=new Set(),n='[0-9零〇一二两三四五六七八九十]+';
 const add=(re,...names)=>{if(re.test(words))names.forEach(k=>parts.add(k))};
 add(/前天|昨天|今天|明天|后天|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/,'year','month','day');
 add(/\d{1,2}[-/]\d{1,2}/,'month','day');
 for(const [part,unit] of Object.entries({year:'年',month:'月',day:'[日号]',hour:'[点时]',minute:'分',second:'秒'})){
  add(new RegExp(n+'\\s*'+unit+'|'+unit+'(?:份|钟|数)?\\s*(?:改成|改为|改到|设为|调到|换成)\\s*'+n),part);
 }
 add(/年份|今年|去年|明年/,'year');add(/月份|本月|上月|下月/,'month');add(/几号/,'day');
 add(/小时|钟点/,'hour');add(/分钟|半(?:点)?钟|[点时]半|一刻|三刻/,'minute');add(/秒钟/,'second');
 add(/\d{1,2}[:：]\d{2}/,'hour','minute');add(/\d{1,2}[:：]\d{2}[:：]\d{2}|[点时]整/,'second');add(/[点时]整/,'minute');
 return parts;
}
function preserveQwenParts(d,plan,instruction,fromImages){
 if(plan.question||!Array.isArray(plan.edits))return plan;
 const edits=[];
 for(const e of plan.edits){
  const f=findField(d,e.key),slots=f&&qwenTemporalSlots(f);
  if(!slots?.length||typeof e.value!=='string'){edits.push(e);continue}
  const quote=typeof e.evidence==='string'?e.evidence.trim():'';
  const mentions=qwenMentionedParts(quote&&(fromImages||instruction.includes(quote))?quote:instruction);
  const proposed=qwenTemporalSlots({...f,value:e.value});
  let value=f.value;
  for(const slot of slots.slice().reverse()){
   if(!mentions.has(slot.part)||(Array.isArray(e.parts)&&!e.parts.includes(slot.part)))continue;
   const next=proposed.find(s=>s.part===slot.part);
   if(!next)throw Error('日期或时间格式不明确，请补充要修改的部分');
   const digits=slot.digits.length===2?next.digits.padStart(2,'0'):next.digits;
   value=value.slice(0,slot.at)+digits+value.slice(slot.at+slot.digits.length);
  }
  if(value!==f.value)edits.push({...e,value});
 }
 return {...plan,edits};
}
// Resolve unambiguous bill commands using the timestamp slots actually present on this page.
function explicitBillCommand(d,instruction,today){
 if(!['支付宝','微信'].includes(d.app))return null;
 const commands=instruction.replace(/[，,。；;\s]+$/,'').split(/\s*(?:[，,；;]|然后|并且)\s*/).filter(Boolean);
 const edits=[],seen=new Set();
 for(const command of commands){
  const amount=command.match(/^(?:交易)?金额(?:帮我)?(?:增加|加上?|加)\s*(\d+(?:\.\d{1,2})?)(?:块钱|元|块)?$/);
  if(amount){
   const f=findField(d,'amount'),m=f?.value.match(/^([+−－-]?)([\d,]+)(\.\d{1,2})?$/);
   if(!m||seen.has('amount'))return null;
   const sum=Math.round(Number(m[2].replaceAll(',','')+(m[3]||''))*100)+Math.round(Number(amount[1])*100);
   if(!Number.isSafeInteger(sum))return null;
   const decimals=Math.max((m[3]?.length||1)-1,sum%100?2:0);
   edits.push({key:f.key,value:m[1]+(sum/100).toLocaleString('en-US',{useGrouping:m[2].includes(','),minimumFractionDigits:decimals,maximumFractionDigits:decimals})});
   seen.add('amount');continue;
  }
  const when=command.match(/^(?:日期|时间|创建时间|交易时间|支付时间|转账时间|账单时间)\s*(?:改成|改为|改到|改|设为|换成|调整到)\s*(?:(前天|昨天|今天|明天|后天)的?)?(?:(上午|早上|中午|下午|晚上|凌晨)?的?\s*(\d{1,2})[点时])?$/);
  if(!when||(!when[1]&&!when[3])||seen.has('timestamp'))return null;
  const fields=editableFields(d).filter(f=>['year','md','time','date'].includes(f.key)||/^(创建时间|交易时间|支付时间|转账时间|账单时间|交易日期)$/.test(f.role||''));
  const values={};
  if(when[1]){
   const [y,m,day]=today.split('-').map(Number),offset={前天:-2,昨天:-1,今天:0,明天:1,后天:2}[when[1]];
   const date=new Date(y,m-1,day+offset,12);
   Object.assign(values,{year:date.getFullYear(),month:date.getMonth()+1,day:date.getDate()});
  }
  if(when[3]){
   let hour=Number(when[3]);if(hour>23)return null;
   if(/下午|晚上|中午/.test(when[2])&&hour<12)hour+=12;
   if((when[2]==='凌晨'||when[2]==='上午')&&hour===12)hour=0;
   values.hour=hour;
  }
  const used=new Set();
  for(const f of fields){
   let value=f.value;
   for(const slot of qwenTemporalSlots(f).reverse()){
    if(!Object.hasOwn(values,slot.part))continue;
    if(used.has(slot.part))return null;
    used.add(slot.part);
    const digits=String(values[slot.part]).padStart(slot.digits.length===2?2:1,'0');
    value=value.slice(0,slot.at)+digits+value.slice(slot.at+slot.digits.length);
   }
   if(value!==f.value)edits.push({key:f.key,value});
  }
  if((when[1]&&(!used.has('day')||!used.has('month')))||(when[3]&&!used.has('hour')))return null;
  seen.add('timestamp');
 }
 return seen.has('timestamp')?{edits,question:''}:null;
}
function resolveQwenBillDate(d,rawPlan,instruction,today,fromImages=false){
 const explicit=!fromImages&&explicitBillCommand(d,instruction,today);
 if(explicit)return {...rawPlan,...explicit};
 const plan=preserveQwenParts(d,rawPlan,instruction,fromImages);
 if(plan.question||!Array.isArray(plan.edits)||!findField(d,'year')||!findField(d,'md'))return plan;
 const relative=instruction.match(/(?:创建时间|支付时间|转账时间|交易时间|账单时间|日期|日子|时间)\s*(?:给我|帮我)?\s*(?:改成|改为|改到|设为|换成|调整到|用|是)\s*(前天|昨天|今天|明天|后天)/g);
 if(relative?.length!==1)return plan;
 const offset={前天:-2,昨天:-1,今天:0,明天:1,后天:2}[relative[0].slice(-2)];
 const [year,month,day]=today.split('-').map(Number),date=new Date(year,month-1,day+offset,12);
 const md=findField(d,'md'),m=date.getMonth()+1,n=date.getDate();
 const pad=v=>String(v).padStart(2,'0');
 const monthDay=md.original.includes('月')?(paddedMonth(d)?pad(m):m)+'月'+(usesPaddedDay(d)?pad(n):n)+'日':pad(m)+'-'+pad(n);
 return {...plan,edits:[...plan.edits.filter(e=>!['year','md'].includes(e.key)),{key:'year',value:String(date.getFullYear())},{key:'md',value:monthDay}]};
}
function applyQwen(d,plan){
 if(plan.question)throw Error(String(plan.question));
 if(!Array.isArray(plan.edits)||!plan.edits.length)throw Error('没有找到需要修改的字段');
 const seen=new Set();
 const year=plan.edits.find(e=>e?.key==='year');
 const validationDoc=year?{...d,fields:d.fields.map(f=>f.key==='year'?{...f,value:year.value}:f)}:d;
 const edits=plan.edits.map(e=>{const f=editableFields(d).find(f=>f.key===e.key);
  if(!f||seen.has(e.key)||typeof e.value!=='string'||e.value.length>2000||!isValid({...f,value:e.value},validationDoc))throw Error('字段或新值不明确，请补充指令');
  seen.add(e.key);let value=e.value;
  if(f.key==='amount'&&/^[−－-]/.test(f.value)&&/^[−－-]/.test(value))value=f.value[0]+value.slice(1);
  return [f,value]});
 const before=fieldStates(d),oldKey=key,oldMode=mode;
 batchingQwen=true;
 try{for(const [f,v] of edits){key=f.key;mode='edit';render();setValue(v);finishAmount(d,f)}}
 catch(e){restoreQwen(d,before);throw e}
 finally{batchingQwen=false;key=oldKey;mode=oldMode;render()}
 const rows=editableFields(d).filter(f=>f.value!==before[f.key].value);
 if(!rows.length)throw Error('字段值与指令一致');
 const states=Object.fromEntries(rows.map(f=>[f.key,before[f.key]])),entry={key:'qwenBatch',states};
 const h=history(d);h.past.push(entry);if(h.past.length>100)h.past.shift();h.future.length=0;h.stage='';
 mode='edit';render();queueRecent(d);
 return {entry,rows:rows.map(f=>(f.role||fieldLabel(f.key))+'：'+before[f.key].value+' → '+f.value)};
}
function qwenMarks(d){
 return (qwenRegions.get(d)||[]).map((r,i)=>'<span class="qMark" style="left:'+r.box[0]/10+'%;top:'+r.box[1]/10+'%;width:'+(r.box[2]-r.box[0])/10+'%;height:'+(r.box[3]-r.box[1])/10+'%"><b>'+(i+1)+'</b></span>').join('');
}
async function qwenWav(blob){
 const ctx=new AudioContext();let decoded;try{decoded=await ctx.decodeAudioData(await blob.arrayBuffer())}finally{await ctx.close()}
 const rate=16000,off=new OfflineAudioContext(1,Math.ceil(decoded.duration*rate),rate),src=off.createBufferSource();src.buffer=decoded;src.connect(off.destination);src.start();
 const pcm=(await off.startRendering()).getChannelData(0),buf=new ArrayBuffer(44+pcm.length*2),v=new DataView(buf);
 const str=(at,s)=>[...s].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
 str(0,'RIFF');v.setUint32(4,buf.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,pcm.length*2,true);
 pcm.forEach((n,i)=>v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,n))*32767),true));return readFile(new Blob([buf],{type:'audio/wav'}));
}
async function openModelHub(initialTask='edit',panelContext){
 const $=s=>(panelContext?.document||document).querySelector(s);
 const api=window.desktopFiles;if(!api?.modelHub){msg('请在桌面版配置接口');return}
 (panelContext?.show||modal)('模型接口','<div class="qDesk modelHub"><label class="control">用途<select id="hubTask"><option value="edit">指令编辑</option><option value="inspect">字体与区域（Beta）</option><option value="image">生图与图像编辑</option><option value="voice">语音转文字</option></select></label><label class="control">服务商<select id="hubProvider"></select></label><label class="control">模型 ID<input id="hubModel"></label><label class="control">API Base URL<input id="hubUrl"></label><label class="control">API Key<input type="password" autocomplete="off" id="hubKey"></label><p id="hubRate" class="hint"></p><button class="border" id="hubPricing">官方定价</button><p id="hubNote" class="hint"></p><a id="hubSite" href="#" rel="noreferrer"></a><div class="dialogfoot"><button class="primary" id="hubSave">保存并启用</button></div><span role="status" id="hubStatus"></span></div>',$('#modelSettings'));
 const panel=$('.modelHub'),task=$('#hubTask'),provider=$('#hubProvider'),model=$('#hubModel'),url=$('#hubUrl'),secret=$('#hubKey'),note=$('#hubNote'),site=$('#hubSite'),status=$('#hubStatus'),save=$('#hubSave');
 let data,images;save.disabled=true;
 try{data=await api.modelHub('list');images=await api.loadAiSettings()}catch(e){status.textContent=e.message;return}if(!panel.isConnected)return;
 const imageId=id=>id==='doubao'?'seedream':id;
 function show(){const id=provider.value,p=data.presets[id],a=data.accounts[id],img=task.value==='image',i=images[imageId(id)];
  model.value=(img?i?.model:a.models[task.value])||p[task.value]||'';url.value=a.url||p.url;url.readOnly=img;secret.value='';
  secret.placeholder=(img?i?.key:a.configured)?'已保存；留空沿用现有密钥':'粘贴平台 API Key';site.hidden=!p.site;site.textContent=p.site?'官网获取 API Key · '+p.site:'';site.href=p.site||'#';site.onclick=e=>{e.preventDefault();api.modelHub('site',{id}).catch(e=>status.textContent=e.message)};
  note.textContent=id==='tencent'?'使用腾讯云 TokenHub 的 API Key。':id==='mimo'?'MiMo-V2.6-Flash 按量计费，每百万 token 未缓存输入 1 元、输出 2 元。':id==='custom'?'填写服务商的 HTTPS 兼容地址和对应模型 ID。':id==='qwen'?'填写百炼控制台的 API Key 和北京业务空间兼容地址。':'请使用该平台已开通的模型或推理接入点 ID。';
  const refreshRate=()=>{$('#hubRate').textContent=!img&&model.value===a.rateModel?a.rate:'请参考服务商当前定价'};model.oninput=refreshRate;refreshRate();$('#hubPricing').hidden=id==='custom';$('#hubPricing').onclick=()=>api.modelHub('priceSite',{id});
  save.disabled=false;status.textContent='';
 }
 function options(){provider.replaceChildren();for(const [id,p] of Object.entries(data.presets)){if(Object.hasOwn(p,task.value))provider.add(new Option(p.name+' · '+(data.accounts[id].models?.[task.value]||p[task.value]||'自定义模型 ID'),id))}
  provider.value=task.value==='image'?(aiProvider==='seedream'?'doubao':'openai'):data.routes[task.value]||'qwen';show()}
 task.value=typeof initialTask==='string'?initialTask:'edit';task.onchange=options;provider.onchange=show;options();
 save.onclick=async()=>{const id=provider.value,t=task.value,m=model.value.trim();save.disabled=true;
  try{if(t==='image'){const k=imageId(id),key=secret.value.trim()||images[k]?.key;if(!key||!m)throw Error('请填写模型和 API Key');await api.saveAiSettings(k,m,key);images[k]={model:m,key};aiCredentials.set(k,images[k]);aiProvider=aiPrefs.provider=k;saveAiPrefs()}
  else await api.modelHub('save',{id,task:t,url:url.value.trim(),model:m,key:secret.value});
  data=await api.modelHub('list');show();status.textContent='已保存，下次调用使用此模型。'}catch(e){status.textContent=e.message}finally{save.disabled=false}};
}
$('#modelSettings').onclick=openModelHub;

let assistantDocument,assistantPopup;
document.addEventListener('viewthemechange',()=>{
 if(!assistantPopup||assistantPopup.closed)return;
 const page=assistantPopup.document;
 page.documentElement.dataset.theme=page.body.dataset.theme=document.body.dataset.theme;
});
function assistantPanel(pop){
 const page=pop.document;
 page.title='AI 助手';
 if(!page.querySelector('link')){
  const css=page.createElement('link');css.rel='stylesheet';css.href=new URL('assistant.css',location.href);page.head.append(css);
  const style=page.createElement('style');style.textContent='html,body{width:100%;min-width:0;height:100%;min-height:0;overflow:hidden}body #dlg[open]{position:static;margin:0;border:0;border-radius:0;width:100%;min-width:0;max-width:none;height:100%;max-height:none;padding:16px;overflow:hidden}#dialogBody{width:100%}.dialoghead{display:flex;align-items:center;gap:10px}.dialoghead h2{margin-right:auto}';page.head.append(style);
 }
 page.documentElement.dataset.theme=document.documentElement.dataset.theme;page.body.dataset.theme=document.body.dataset.theme;
 function show(title,body){
  page.body.replaceChildren();const dlg=page.createElement('dialog');dlg.id='dlg';page.body.append(dlg);
  dlg.innerHTML='<div id="dialogBody"><div class="dialoghead"><h2>'+title+'</h2><button class="border" id="qNav"></button></div>'+body+'</div>';dlg.show();
  const nav=dlg.querySelector('#qNav');if(title==='AI 助手'){nav.id='qCfg';nav.textContent='配置 API'}else{nav.textContent='返回助手';nav.onclick=()=>{page.body.replaceChildren();openQwen(doc())}}
  dlg.addEventListener('close',()=>pop.close(),{once:true});
  const content=dlg.firstElementChild;
  const fit=()=>{if(!dlg.isConnected){observer.disconnect();return}content.style.zoom='1';const room=dlg.clientHeight-32;if(content.offsetHeight>room&&room>0)content.style.zoom=String(room/content.offsetHeight)};
  const observer=new pop.ResizeObserver(fit);observer.observe(dlg);observer.observe(content);
  pop.onkeydown=e=>{if(e.key==='Escape')pop.close()};
  addLocaleDocument(page);page.title=uiLanguage==='en'?'AI Assistant':'AI 助手';
 }
 return {document:page,show};
}
function revealAssistantWindow(){
 const pop=assistantPopup&&!assistantPopup.closed?assistantPopup:(assistantPopup=window.open('about:blank','glyphdesk-assistant'));
 if(pop){
  if(window.desktopFiles?.revealAssistant)window.desktopFiles.revealAssistant();
  else pop.focus();
 }
 return pop;
}
async function openQwen(d){
 const api=window.desktopFiles;if(!api?.qwenTask||!d){msg('请先在桌面工作台打开图片');return}
 const pop=revealAssistantWindow();
 if(!pop){msg('无法打开 AI 助手窗口');return}
 if(assistantDocument===d&&pop.document.querySelector('#qSwitch'))return;assistantDocument=d;
 const panel=assistantPanel(pop);const $=selector=>pop.document.querySelector(selector);
 panel.show('AI 助手','<div class="qDesk"><div class="qTabs"><button id="qEdit" aria-pressed="true">指令编辑</button><button id="qVision" aria-pressed="false">字体与区域（Beta）</button></div><fieldset id="qSwitch"><legend>当前模型</legend><div class="modelChoices"></div></fieldset><p class="hint" id="qHint"></p><div role="status"><strong id="qFeedback"></strong> <small id="qDuration"></small></div><div id="qRows"></div><button class="border" id="qClearMarks" hidden>清除画布标记</button><div class="dialogfoot"><button class="border" id="qUndo" hidden>撤销本次修改</button><button class="primary" id="qGo">执行指令</button></div></div>');
 const dlg=$('#dlg'),root=$('.qDesk'),go=$('#qGo'),undo=$('#qUndo'),rows=$('#qRows'),status=$('#qFeedback');
 let tab='edit',ready=false,busy=false,entry,confirmed=false,closed=false;
 const alive=()=>!closed&&dlg.open&&root.isConnected&&d===doc();
 function controls(){$('#qSwitch').disabled=busy;go.hidden=tab==='edit';go.disabled=busy||!ready;$('#qCfg').disabled=busy;$('#qEdit').disabled=$('#qVision').disabled=busy}
 function select(t){go.hidden=t==='edit';$('#qClearMarks').hidden=t!=='inspect'||!qwenRegions.has(d);tab=t;confirmed=false;entry=null;undo.hidden=true;rows.replaceChildren();status.textContent='';$('#qDuration').textContent='';$('#qEdit').setAttribute('aria-pressed',t==='edit');$('#qVision').setAttribute('aria-pressed',t==='inspect');go.textContent=t==='edit'?'执行指令':'分析整张图';$('#qHint').textContent=t==='edit'?'提交后按当前图片的字段修改。语音先转为可编辑文字。':'提交后将当前原图发送至百炼，返回文字区域和字体候选。'}
 $('#qClearMarks').onclick=()=>{qwenRegions.delete(d);board();rows.replaceChildren();select('inspect')};
 select(tab);$('#qEdit').onclick=()=>select('edit');$('#qVision').onclick=()=>select('inspect');
 let settings;
 const quick=$('#qSwitch');
 quick.onchange=async e=>{const id=e.target.value;quick.disabled=true;const task=tab;
  try{await api.modelHub('activate',{id,task});settings=await api.modelHub('list');status.textContent=''}catch(err){status.textContent=err.message}finally{if(alive())updateRoute();quick.disabled=busy}};
 function updateRoute(){if(!settings)return;
 const items=quick.querySelector('.modelChoices');items.replaceChildren();
 for(const [id,p] of Object.entries(settings.presets)){
  if(!Object.hasOwn(p,tab))continue;
  const a=settings.accounts[id],available=a.configured&&(id!=='custom'||a.models[tab]);if(!available)continue;const label=document.createElement('label'),radio=document.createElement('input'),txt=document.createElement('span'),title=document.createElement('strong'),model=document.createElement('small');
  radio.type='radio';radio.name='active-model';radio.value=id;radio.checked=id===(settings.routes[tab]||'qwen');radio.disabled=!available;
  title.textContent=p.name;model.textContent=a.models[tab]||p[tab]||'自定义模型 ID';txt.append(title,model);label.append(radio,txt);label.title=available?model.textContent:'待配置 · '+model.textContent;

  items.append(label);
 }
 const id=settings.routes[tab]||'qwen';ready=settings.accounts[id]?.configured;const service=settings.presets[id].name;
 $('#qHint').textContent=tab==='edit'?'画布上的指令将使用 '+service+'。':'将当前原图发给 '+service+'，识别文字区域与字体候选。';if(!items.children.length){items.textContent='暂无已配置模型';status.textContent='请点击右上角「配置 API」。'}controls()}
 $('#qEdit').onclick=()=>{select('edit');updateRoute()};$('#qVision').onclick=()=>{select('inspect');updateRoute()};
 try{settings=await api.modelHub('list');if(!alive())return;updateRoute()}catch(e){status.textContent=e.message;controls()}
 $('#qCfg').onclick=()=>openModelHub(tab,panel);
 go.onclick=async()=>{
  const submittedAt=performance.now();
  if(!alive()){status.textContent='当前图片已切换，请从画布重新打开 AI 助手';return}if(confirmed){dlg.close();return}busy=true;controls();rows.replaceChildren();status.textContent='正在分析…';const duration=$('#qDuration');duration.textContent='';let requested=false,costLabel='费用未知';
 const analyze=args=>{requested=true;return api.qwenTask(args)};

 try{const im=await loadImg(d.src),scale=Math.min(1,1700/Math.max(d.w,d.h)),c=makeCanvas(d.w*scale,d.h*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
  const result=await analyze({task:'inspect',image:c.toDataURL('image/jpeg',.88)});if(!alive())return;
  costLabel=result.costLabel||costLabel;const regions=(Array.isArray(result.regions)?result.regions:[]).filter(r=>typeof r.text==='string'&&typeof r.fonts==='string'&&r.box?.length===4&&r.box.every(n=>Number.isFinite(n)&&n>=0&&n<=1000)&&r.box[0]<r.box[2]&&r.box[1]<r.box[3]).slice(0,12);
  if(!regions.length)throw Error('没有识别到可定位的区域');qwenRegions.set(d,regions);board();$('#qClearMarks').hidden=false;rows.textContent=regions.map((r,i)=>(i+1)+'. '+r.role+' · '+r.text+'\n'+r.fonts+'（置信度：'+r.confidence+'）').join('\n\n');status.textContent='已标出 '+regions.length+' 个候选区域';go.textContent='查看画布';confirmed=true
 }catch(e){status.textContent=e.message}finally{busy=false;if(alive()){
  controls();
  if(requested)duration.textContent='提交至结果 · '+((performance.now()-submittedAt)/1000).toFixed(1)+' 秒 · '+costLabel;
 }}};
}
function bindCanvasAssistant(){
 const api=window.desktopFiles,prompt=$('#qWords'),mic=$('#qMic'),go=$('#qSubmit');
 const status=$('#qCanvasStatus'),cancelMic=$('#qCancelMic');
 let busy=false,rec,timer,clockTick,target,attempt=0,discardAudio=false;
 const alive=()=>!!doc()&&(!busy||target===doc());
 function controls(){cancelMic.hidden=rec?.state!=='recording';go.disabled=busy||loadingImages;mic.disabled=loadingImages||(busy&&rec?.state!=='recording');prompt.disabled=busy;$('#qAttach').disabled=busy}
 const stop=()=>{clearTimeout(timer);clearInterval(clockTick);if(rec?.state==='recording')rec.stop();controls()};
 cancelMic.onclick=()=>{if(rec?.state==='recording'){discardAudio=true;stop()}};
 const attachments=[];let loadingImages=false;
 function previews(){
  const strip=$('#qThumbs');strip.replaceChildren();
  attachments.forEach((url,i)=>{const b=document.createElement('button'),im=document.createElement('img');im.src=url;im.alt='聊天截图 '+(i+1);b.type='button';b.title='移除聊天截图 '+(i+1);b.append(im);b.onclick=()=>{if(!busy){attachments.splice(i,1);previews()}};strip.append(b)})
 }
 async function attach(files){
  if(busy||loadingImages||!alive())return;loadingImages=true;go.disabled=true;
  try{for(const f of files){if(attachments.length>=4)throw Error('每次最多添加 4 张聊天截图');const bitmap=await createImageBitmap(f);try{const scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height)),c=makeCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);const url=c.toDataURL('image/jpeg',.88);if(url.length>5000000)throw Error('截图过大，请分段截图');attachments.push(url)}finally{bitmap.close()}}status.textContent=''}catch(e){status.textContent=e.message}finally{loadingImages=false;if(alive()){previews();controls()}}
 }
 $('#qAttach').onchange=e=>{attach(Array.from(e.target.files));e.target.value=''};
 const form=$('#qCanvas');
 form.onpaste=e=>{const files=Array.from(e.clipboardData.files).filter(f=>f.type.startsWith("image/"));if(files.length){e.preventDefault();e.stopPropagation();attach(files)}};
 for(const event of ['dragenter','dragover','dragleave','drop'])form.addEventListener(event,e=>{e.preventDefault();e.stopPropagation();if(event==='drop')attach(Array.from(e.dataTransfer.files).filter(f=>f.type.startsWith('image/')))});
 mic.onclick=async()=>{if(rec?.state==='recording'){stop();return}if(!doc()||!api)return;target=doc();busy=true;discardAudio=false;controls();let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:true});if(!alive()){stream.getTracks().forEach(t=>t.stop());busy=false;controls();return}
   rec=new MediaRecorder(stream);const chunks=[];
   rec.start();const meter=$('#qLevel');let audio,analyser,samples,lastSound=performance.now();
   try{
    audio=new AudioContext();analyser=audio.createAnalyser();analyser.fftSize=2048;
    audio.createMediaStreamSource(stream).connect(analyser);samples=new Float32Array(analyser.fftSize);
    audio.resume().catch(()=>{});meter.hidden=false;
   }catch{analyser=null}
   function updateLevel(){
    if(!analyser)return;
    analyser.getFloatTimeDomainData(samples);let power=0;
    for(const value of samples)power+=value*value;
    const db=10*Math.log10(Math.max(1e-10,power/samples.length));
    const bars=Math.max(0,Math.min(5,Math.ceil((db+52)/9)));
    [...meter.children].forEach((bar,i)=>bar.classList.toggle('on',i<bars));
    meter.setAttribute('aria-valuenow',String(bars));if(bars)lastSound=performance.now();
    status.textContent=performance.now()-lastSound>3000?'暂未检测到声音':'正在录音，最长 60 秒';
   }
rec.ondataavailable=e=>chunks.push(e.data);
   rec.onstop=async()=>{meter.hidden=true;audio?.close().catch(()=>{});clearInterval(clockTick);clearTimeout(timer);stream.getTracks().forEach(t=>t.stop());mic.textContent='语音输入';if(discardAudio||!alive()){chunks.length=0;busy=false;controls();if(discardAudio){status.textContent='已取消录音';prompt.focus()}return}status.textContent='正在转写…';try{const text=await api.qwenTask({task:'voice',audio:await qwenWav(new Blob(chunks,{type:rec.mimeType}))});if(alive()){prompt.value=(prompt.value+' '+text).trim().slice(0,2000);status.textContent='可校对文字后执行'}}catch(e){status.textContent=e.message}finally{busy=false;controls()}};
   const recordingAt=performance.now();
   const showTime=()=>{updateLevel();const seconds=Math.min(60,Math.floor((performance.now()-recordingAt)/1000));mic.textContent='结束录音 '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')};
   showTime();clockTick=setInterval(showTime,200);status.textContent='正在录音，最长 60 秒';timer=setTimeout(stop,60000);controls()
  }catch(e){clearInterval(clockTick);clearTimeout(timer);mic.textContent='语音输入';stream?.getTracks().forEach(t=>t.stop());busy=false;status.textContent='无法录音：'+e.message;controls()}};

 form.onsubmit=async e=>{
  e.preventDefault();if(busy||loadingImages)return;
  const started=performance.now(),d=doc(),instruction=prompt.value.trim();
  if(!api||!d||d.recognizing){status.textContent='请先打开图片并等识别完成';return}
  if(!instruction&&!attachments.length){prompt.focus();status.textContent='请输入指令或添加聊天截图';return}
  const submission=++attempt,images=attachments.slice();target=d;busy=true;controls();status.textContent='正在分析…';
  try{
   const settings=await api.modelHub('list'),route=settings.routes.edit||'qwen';
   if(!settings.accounts[route]?.configured)throw Error('请在 AI 助手中配置指令模型');
   if(attachments.length&&route!=='custom'&&!settings.presets[route].inspect)throw Error('请在 AI 助手中选择支持图片的模型');
   const fields=editableFields(d).map(f=>({key:f.key,role:f.role||fieldLabel(f.key),value:f.value}));
   const date=new Date(),today=[date.getFullYear(),date.getMonth()+1,date.getDate()].map((n,i)=>i?String(n).padStart(2,'0'):n).join('-');
   const result=await api.qwenTask({task:'edit',today,fields,prompt:instruction,images});
   const valid=()=>submission===attempt&&instruction===prompt.value.trim()&&images.length===attachments.length&&images.every((im,i)=>im===attachments[i])&&d===doc()&&fields.every(f=>findField(d,f.key)?.value===f.value);
   if(!valid())throw Error('图片或字段已变化，请重新提交');
   const plan=resolveQwenBillDate(d,result,instruction,today,!!attachments.length);
   const changes=(plan.edits||[]).flatMap(edit=>{const f=fields.find(f=>f.key===edit.key);if(!f)throw Error('模型返回了当前图片没有的字段「'+String(edit.key||'未命名').slice(0,40)+'」，请重新提交');if(typeof edit.value!=='string')throw Error('模型返回的「'+f.role+'」格式有误，请重新提交');return f.value===edit.value?[]:[f.role+'：'+f.value+' → '+edit.value]});
   const pop=revealAssistantWindow();
   if(!pop)throw Error('无法打开结果窗口，请重新提交');
   const panel=assistantPanel(pop);
   panel.show('指令结果','<div class="qDesk"><strong id="reviewTitle"></strong><small id="reviewTime"></small><div id="qRows"></div><div class="dialogfoot"><button class="border" id="revise">补充需求</button><button class="border" id="discard">取消</button><button class="primary" id="apply">执行修改</button></div></div>');
   const q=id=>pop.document.getElementById(id);
   const actionable=!plan.question&&changes.length>0;
   q('reviewTitle').textContent=plan.question||(actionable?'是否执行以下修改？':'没有需要修改的字段');
   q('qRows').textContent=[plan.summary,...changes].filter(Boolean).join('\n');
   q('reviewTime').textContent='提交至结果 · '+((performance.now()-started)/1000).toFixed(1)+' 秒 · '+(result.costLabel||'费用未知');
   q('revise').onclick=()=>{pop.close();window.focus();prompt.focus();status.textContent='可修改指令或添加截图，然后重新提交'};
   q('apply').hidden=!actionable;q('discard').textContent=actionable?'取消':'关闭';q('discard').onclick=()=>pop.close();
   q('apply').onclick=()=>{
    const apply=q('apply');apply.disabled=true;
    try{if(!valid())throw Error('图片或字段已变化，请关闭后重新提交');
     const applied=applyQwen(d,plan);q('reviewTitle').textContent='已修改 '+applied.rows.length+' 项';q('qRows').textContent=applied.rows.join('\n');q('discard').textContent='完成';q('revise').hidden=true;go.textContent='提交';
     apply.textContent='撤销修改';apply.disabled=false;apply.onclick=()=>{if(d===doc()&&history(d).past.at(-1)===applied.entry){stepHistory(false);pop.close()}else q('reviewTitle').textContent='请在对应画布中撤销'};
    }catch(err){q('reviewTitle').textContent=err.message}
   };
   status.textContent='';
  }catch(err){status.textContent=err.message}finally{busy=false;go.textContent='重新提交';controls()}
 };
}
bindCanvasAssistant();
$('#qLaunch').onclick=()=>{if(!doc()?.recognizing)openQwen(doc());else msg('正在读取图片，请稍候')};

async function aiPanel(d,selection=null){
 if(selection)d.aiRegion={...selection};else if(d.aiRegion)selection=boundedBox(d,d.aiRegion);
 modal('AI 图像工具','<div class="aiPanel"><div class="aiModes">'+Object.entries({remove:'移除',edit:'生成式填充',expand:'扩图',config:'配置'}).map(([k,v])=>'<button data-ai="'+k+'">'+v+'</button>').join('')+'</div><div id="aiTarget"></div><button class="border" id="aiSelect">在画布上框选</button><label class="control" id="aiPromptRow">编辑要求<textarea id="aiPrompt" rows="3" placeholder="描述选区内要改动的内容"></textarea></label><div id="aiMargins">扩展边距 · px<div class="aiMargins">'+['上','右','下','左'].map((v,i)=>'<label>'+v+'<input type="number" min="0" max="4096" step="1" value="128" data-margin="'+i+'"></label>').join('')+'</div></div><label class="control">图像服务<select id="aiProvider"><option value="openai">OpenAI</option><option value="seedream">Seedream 5.5</option></select></label><label class="control" id="aiCountRow">生成数量<select id="aiCount"><option value="1">1 个变体</option><option value="2">2 个变体</option><option value="3">3 个变体</option></select></label><p class="hint" id="aiCost"></p><div id="aiOptions"><label><input type="checkbox" id="aiContext"> 参考选区周围像素</label><label class="control">边缘融合 <output id="aiBlendValue">0%</output><input id="aiBlend" type="range" min="0" max="100" value="0"></label></div><section id="aiConfig" hidden><label class="control">API 密钥<input type="password" autocomplete="off" id="aiKey"></label><label class="control">模型 ID<input id="aiModel"></label><a id="aiArk" href="https://www.volcengine.com/product/ark" target="_blank" rel="noopener noreferrer">火山方舟官网 · 注册、登录与申请 API</a><button class="primary" id="aiSave">保存配置</button></section><p class="hint" id="aiPrivacy"></p><div id="aiGallery"></div><small id="aiElapsed"></small><small id="aiLast"></small><div role="status" id="aiState"></div><div class="dialogfoot"><button class="border" id="aiCancel" hidden>取消生成</button><button class="primary" id="aiRun">生成变体</button></div></div>');
 const panel=$('.aiPanel'),dialog=$('#dlg'),desktop=window.desktopFiles;
 enableAiDrag(dialog);
 enableCanvasNavigation(dialog);
 const gallery=panel.querySelector('#aiGallery');
 function clearPreview(){document.querySelector('.aiLivePreview')?.remove()}
 function preview(v){
  clearPreview();const paper=$('#boardRow .paper');if(!paper)return;
  let im=v.tile.cloneNode(),r=v.rect;
  const batch=aiResults.get(d);
  if(batch?.mode==='expand'&&d.aiExpansion!==batch.request){
   const canvas=makeCanvas(r.w,r.h),ctx=canvas.getContext('2d');ctx.drawImage(v.tile,0,0);ctx.drawImage(batch.original,batch.request.local.x,batch.request.local.y);
   im=new Image();im.src=canvas.toDataURL();im.style.objectFit='contain';im.style.background='#ddd';r={x:0,y:0,w:d.w,h:d.h};
  }
  im.className='aiLivePreview';
  Object.assign(im.style,{position:'absolute',zIndex:4,pointerEvents:'none',left:pct(r.x,d.w),top:pct(r.y,d.h),width:pct(r.w,d.w),height:pct(r.h,d.h)});paper.append(im);
 }
 function showGallery(live=false){
  const batch=aiResults.get(d);gallery.replaceChildren();if(!batch||aiMode==='config')return;
  batch.variants.forEach((v,i)=>{const b=document.createElement('button');b.className='aiThumb';b.title='预览变体 '+(i+1);b.setAttribute('aria-pressed',String(i===batch.index));b.append(v.tile.cloneNode());b.onclick=()=>{batch.index=i;showGallery(true)};gallery.append(b)});
  const insert=document.createElement('button');insert.className='primary';insert.textContent='插入到画板';gallery.append(insert);
  insert.onclick=async()=>{insert.disabled=true;try{await addAiLayer(d,batch.original,batch.request,[batch.variants[batch.index]],batch.mode);dialog.close();msg('已插入新图层')}finally{insert.disabled=false}};
  if(live)preview(batch.variants[batch.index]);
 }
 dialog.addEventListener('close',clearPreview,{once:true});
 panel.querySelector('#aiLast').textContent=lastAiTask;
 function selectProvider(){
  aiProvider=$('#aiProvider').value;const prefs=aiCredentials.get(aiProvider);
  $('#aiModel').value=prefs?.model||aiProviders[aiProvider].model;$('#aiKey').value=prefs?.key||'';
 }
 function modes(){
  const expand=aiMode==='expand',config=aiMode==='config';if(config)clearPreview();showGallery();
  for(const b of panel.querySelectorAll('[data-ai]'))b.setAttribute('aria-pressed',String(b.dataset.ai===aiMode));
  $('#aiCountRow').hidden=aiMode!=='edit';$('#aiOptions').hidden=config||expand;$('#aiCost').hidden=config;
  const n=aiMode==='edit'?Number($('#aiCount').value):1;
  $('#aiCost').textContent=aiProvider==='seedream'?'Seedream 5.5 参考价（'+n+' 张）：若每张输出为 2.61M 至 4.63M 像素，含输入图约 ¥'+(n*.28).toFixed(2)+'。实际按输出像素档计费。':'OpenAI 费用示例（'+n+' 张）：按每张 4,000 个输出 token、每百万 $30 估算，输出约 $'+(n*.12).toFixed(2)+'，另计输入。以所选模型实际用量为准。';
  $('#aiConfig').hidden=!config;$('#aiRun').hidden=config;$('#aiPromptRow').hidden=aiMode!=='edit';
  $('#aiMargins').hidden=!expand;$('#aiSelect').hidden=expand||config;$('#aiTarget').hidden=config;
  $('#aiTarget').textContent=expand?'原图 '+d.w+' × '+d.h+' px':selection?'当前选区 '+selection.w+' × '+selection.h+' px':'请框选要处理的区域';
  $('#aiPrivacy').textContent=config?(desktop?.saveAiSettings?'保存后可在本机持续使用。清空密钥再保存即可移除。':'网页模式仅在本次会话中保存。'):(expand?'生成时会把当前画面':($('#aiContext').checked?'生成时会把选区和周围像素':'生成时只把选区'))+'发送给所选服务，按你的 API 账户计费。结果将添加为 AI 图层。';
 }
 $('#aiCount').value=String(aiPrefs.count||1);$('#aiContext').checked=!!aiPrefs.context;
 $('#aiBlend').value=String(aiPrefs.blend||0);$('#aiBlendValue').value=$('#aiBlend').value+'%';
 $('#aiProvider').value=aiProvider;selectProvider();modes();
 $('#aiCount').onchange=$('#aiContext').onchange=()=>{aiPrefs.count=Number($('#aiCount').value);aiPrefs.context=$('#aiContext').checked;saveAiPrefs();modes()};
 $('#aiBlend').oninput=e=>{aiPrefs.blend=Number(e.target.value);saveAiPrefs();$('#aiBlendValue').value=e.target.value+'%'};
 const state=panel.querySelector('#aiState'),save=panel.querySelector('#aiSave');
 if(desktop?.loadAiSettings){
  save.disabled=true;panel.querySelector('#aiProvider').disabled=true;
  try{const prefs=await desktop.loadAiSettings();if(!panel.isConnected||!dialog.open)return;for(const [id,v] of Object.entries(prefs))aiCredentials.set(id,v);selectProvider()}
  catch{state.textContent='本机配置读取失败，请检查系统安全存储。'}
  finally{save.disabled=false;panel.querySelector('#aiProvider').disabled=false}
 }
 if(desktop?.openArk)$('#aiArk').onclick=e=>{e.preventDefault();desktop.openArk().catch(()=>state.textContent='无法打开默认浏览器。')};
 $('#aiProvider').onchange=()=>{selectProvider();aiPrefs.provider=aiProvider;saveAiPrefs();modes();state.textContent=''};
 save.onclick=async()=>{
  const provider=aiProvider,entry={key:$('#aiKey').value.trim(),model:$('#aiModel').value.trim()||aiProviders[provider].model};
  save.disabled=true;
  try{if(desktop?.saveAiSettings)await desktop.saveAiSettings(provider,entry.model,entry.key);aiCredentials.set(provider,entry);state.textContent=entry.key?'配置已保存':'密钥已清除'}
  catch{state.textContent='保存失败，请检查系统安全存储后重试。'}finally{save.disabled=false}
 };
 for(const b of panel.querySelectorAll('[data-ai]'))b.onclick=()=>{if(b.dataset.ai==='config'&&window.desktopFiles?.modelHub){openModelHub('image');return}aiMode=b.dataset.ai;state.textContent='';modes()};
 $('#aiSelect').onclick=()=>{d.aiDraft=$('#aiPrompt').value;dialog.close();hand=false;draw='ai';board()};
 $('#aiPrompt').value=d.aiDraft??aiPrefs.prompt??'';$('#aiPrompt').oninput=e=>{aiPrefs.prompt=d.aiDraft=e.target.value;saveAiPrefs()};
 const cancel=()=>{if(aiActive?.doc===d){aiActive.controller.abort();window.desktopFiles?.cancelAI?.()}};
 $('#aiCancel').onclick=cancel;
 function watchTask(){
  const task=aiActive;if(!task||task.doc!==d)return;
  const controls=Array.from(panel.querySelectorAll('button,input,select,textarea')).filter(n=>n.id!=='aiCancel');
  controls.forEach(n=>n.disabled=true);panel.querySelector('#aiCancel').hidden=false;
  const update=()=>{
   if(!panel.isConnected||!dialog.open){clearInterval(timer);return}
   if(aiActive===task){state.textContent=task.progress;panel.querySelector('#aiElapsed').textContent='已用时 '+((performance.now()-task.started)/1000).toFixed(1)+' 秒';return}
   clearInterval(timer);controls.forEach(n=>n.disabled=false);panel.querySelector('#aiCancel').hidden=true;
   panel.querySelector('#aiElapsed').textContent='';panel.querySelector('#aiLast').textContent=lastAiTask;state.textContent=task.progress;showGallery(true);
  };const timer=setInterval(update,200);update();
 }
 watchTask();
 $('#aiRun').onclick=async()=>{
  const state=$('#aiState'),mode=aiMode,expand=mode==='expand',provider=aiProvider;
  const {key:apiKey,model}=aiCredentials.get(provider)||{},prompt=$('#aiPrompt').value.trim();d.aiDraft=prompt;
  const margins=Array.from(panel.querySelectorAll('[data-margin]'),e=>e.valueAsNumber);
  if(!expand&&!selection){state.textContent='请先在画布上框选。';return}
  if(!apiKey||!model||mode==='edit'&&!prompt){state.textContent='请在「配置」中保存密钥和模型，并填写当前操作所需的编辑要求。';return}
  if(expand&&(!margins.every(n=>Number.isInteger(n)&&n>=0&&n<=4096)||!margins.some(Boolean))){state.textContent='扩展边距须为 0 至 4096 的整数，至少一边大于 0。';return}
  if(aiActive){state.textContent='已有图像任务正在生成。';return}
  const started=performance.now(),fees=[];let complete=false;
  const elapsed=panel.querySelector('#aiElapsed'),tick=()=>elapsed.textContent='已用时 '+((performance.now()-started)/1000).toFixed(1)+' 秒';
  tick();const timer=setInterval(tick,200);
  const controller=new AbortController(),task={panel,controller,started,doc:d,progress:'正在生成…'};aiActive=task;
  const context=$('#aiContext').checked,blend=Number($('#aiBlend').value),count=mode==='edit'?Number($('#aiCount').value):1;
  const controls=Array.from(panel.querySelectorAll('button,input,select,textarea')).filter(n=>n.id!=='aiCancel');controls.forEach(n=>n.disabled=true);$('#aiCancel').hidden=false;state.textContent='正在生成…';
  try{
   const original=await composedImage(d),request=prepareAiImage(original,selection,mode,margins,prompt,context);
   const args={provider,model,key:apiKey,prompt:request.prompt,image:request.input.toDataURL(),mask:provider==='openai'?request.mask.toDataURL():null};
   controller.signal.throwIfAborted();
   const variants=[];
   let failure=null;
   for(let i=0;i<count;i++){
    try{
     task.progress=state.textContent='正在生成 '+(i+1)+' / '+count;
     const data=desktop?.generateAI?await desktop.generateAI(args):await requestAiImage(args,controller.signal);
     controller.signal.throwIfAborted();
     const generated=new Image();generated.src='data:image/png;base64,'+(data.bytes||data);await generated.decode();fees.push(aiFee(provider,model,data.usage,generated));
     variants.push(await makeAiVariant(generated,request,blend));
    }catch(e){failure=e;break}
   }
   if(!variants.length)throw failure||Error('没有返回图像');
   if(!docs.includes(d))return;
   aiResults.set(d,{variants,index:0,original:expand?original:null,request:variants[0].request,mode});
   complete=!failure;task.progress=failure?'已保留完成的变体，其余生成中止':'请选择变体，再插入到画板。';if(panel.isConnected&&dialog.open){showGallery(true);state.textContent=task.progress}
  }catch(e){task.progress=controller.signal.aborted?'已取消生成':e.message;if(panel.isConnected)state.textContent=task.progress}
  finally{clearInterval(timer);elapsed.textContent='';
   const total=fees.reduce((a,b)=>a+(b||0),0);
   const cost=fees.length&&fees.every(Number.isFinite)?'已返回图像估算 '+(provider==='openai'?'$':'¥')+total.toFixed(provider==='openai'?4:2):'费用待服务账单确认';
   lastAiTask='上次任务 · '+(complete?'完成':'中止')+' · '+((performance.now()-started)/1000).toFixed(1)+' 秒 · '+cost;
   panel.querySelector('#aiLast').textContent=lastAiTask;
   if(aiActive?.panel===panel)aiActive=null;controls.forEach(n=>n.disabled=false);panel.querySelector('#aiCancel').hidden=true}
 };
}
function prepareAiImage(src,selection,mode,margins,prompt,includeContext=true){
 const expand=mode==='expand',[top,right,bottom,left]=margins;
 let region,local,w,h;
 if(expand){w=src.width+left+right;h=src.height+top+bottom;local={x:left,y:top,w:src.width,h:src.height}}
 else{
  const r=selection,pad=includeContext?Math.max(32,Math.min(192,Math.round(Math.max(r.w,r.h)*.2))):0;
  region=boundedBox({w:src.width,h:src.height},{x:r.x-pad,y:r.y-pad,w:r.w+2*pad,h:r.h+2*pad});w=region.w;h=region.h;
  local={x:r.x-region.x,y:r.y-region.y,w:r.w,h:r.h};
 }
 if(w*h>32000000||Math.max(w,h)>16384)throw Error('画面过大，请减小边距或选区。');
 const input=makeCanvas(w,h),ctx=input.getContext('2d'),mask=makeCanvas(w,h),m=mask.getContext('2d');
 if(expand){ctx.fillStyle='#ddd';ctx.fillRect(0,0,w,h);ctx.drawImage(src,left,top);m.fillRect(left,top,src.width,src.height)}
 else{ctx.drawImage(src,-region.x,-region.y);m.fillRect(0,0,w,h);m.clearRect(local.x,local.y,local.w,local.h)}
 const instruction=expand?'Extend the photograph or design naturally into the outer margins. Preserve the existing central image.':(mode==='remove'?'Remove the contents of the specified rectangle and reconstruct its background.':'Edit only the specified rectangle. '+prompt);
 return {input,mask,expand,region,local,prompt:instruction+' Input dimensions '+w+'x'+h+'. '+(expand?'Original image':'Target rectangle')+' (x,y,width,height): '+[local.x,local.y,local.w,local.h].join(',')+'. Return the complete image with the same framing.'};
}
function applyAiImage(src,generated,request){
 const {input,expand,region,local}=request,c=makeCanvas(expand?input.width:src.width,expand?input.height:src.height),ctx=c.getContext('2d');
 if(expand){ctx.drawImage(generated,0,0,c.width,c.height);ctx.drawImage(src,local.x,local.y)}
 else{ctx.drawImage(src,0,0);ctx.save();ctx.beginPath();ctx.rect(region.x+local.x,region.y+local.y,local.w,local.h);ctx.clip();ctx.drawImage(generated,region.x,region.y,input.width,input.height);ctx.restore()}
 return c;
}
function aiSnapshot(d,kind){
 if(kind==='textLayers')return {mainText:d.mainText.slice(),aiSelection:d.aiSelection};
 if(kind==='aiExpand')return {...d};
 return {aiLayers:(d.aiLayers||[]).map(l=>({...l})),aiSelection:d.aiSelection};
}
function recordAi(d,kind='aiLayers'){queueRecent(d);
 const h=history(d);h.past.push({key:kind,state:aiSnapshot(d,kind)});if(h.past.length>100)h.past.shift();h.future.length=0;h.stage='';
}
function restoreAiHistory(d,entry,to){
 to.push({key:entry.key,state:aiSnapshot(d,entry.key)});
 if(entry.key==='aiExpand')for(const k of Object.keys(d))delete d[k];
 Object.assign(d,entry.state);
}
async function makeAiVariant(im,request,blend){
 const {input,local,region,expand}=request;
 const band=blend/100*Math.min(32,Math.min(local.w,local.h)*.15);
 const pad=Math.ceil(band),x=expand?0:Math.max(0,local.x-pad),y=expand?0:Math.max(0,local.y-pad);
 const w=expand?input.width:Math.min(input.width,local.x+local.w+pad)-x,h=expand?input.height:Math.min(input.height,local.y+local.h+pad)-y;
 const c=makeCanvas(w,h),ctx=c.getContext('2d');ctx.drawImage(im,-x,-y,input.width,input.height);
 if(expand)ctx.clearRect(local.x,local.y,local.w,local.h);
 else if(band){
  const data=ctx.getImageData(0,0,w,h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   const u=x+i+.5,v=y+j+.5;
   const dist=Math.min(u-local.x,local.x+local.w-u,v-local.y,local.y+local.h-v);
   const fade=local.x===0&&local.y===0&&local.w===input.width&&local.h===input.height?dist/band:(dist+band)/(2*band);
   data.data[(j*w+i)*4+3]*=Math.min(1,Math.max(0,fade));
  }ctx.putImageData(data,0,0);
 }
 const tile=new Image();tile.src=c.toDataURL();await tile.decode();
 return {tile,raw:im,blend,request:{input:{width:input.width,height:input.height},local,region,expand},rect:{x:(region?.x||0)+x,y:(region?.y||0)+y,w,h}};
}
async function addAiLayer(d,original,request,variants,mode){
 if(request.expand&&d.aiExpansion!==request){
  const base=makeCanvas(request.input.width,request.input.height);
  base.getContext('2d').drawImage(original,request.local.x,request.local.y);
  const src=base.toDataURL();await loadImg(src);
  const next={aiExpansion:request,name:d.name,device:d.device,system:d.system,theme:d.theme,app:d.app,src,w:base.width,h:base.height,mime:'image/png',fields:[],mainText:[]};
  recordAi(d,'aiExpand');for(const k of Object.keys(d))delete d[k];Object.assign(d,next);
 }else recordAi(d);
 const home=variants[0].rect,layer={id:crypto.randomUUID(),name:'AI '+({edit:'编辑',remove:'移除',expand:'扩图'})[mode],home,...home,tiles:variants.map(v=>v.tile),sources:variants,blend:variants[0].blend,index:0};
 d.aiLayers=[...(d.aiLayers||[]),layer];d.aiSelection=layer.id;if(doc()===d)render();
}
function paintAiLayers(ctx,d){
 for(const l of d.aiLayers||[]){if(l.hidden)continue;const im=l.tiles[l.index],c=l.crop||{x:0,y:0,w:1,h:1};
  if(l.shape==='rect'){
   ctx.save();ctx.beginPath();ctx.rect(l.x+c.x*l.w,l.y+c.y*l.h,c.w*l.w,c.h*l.h);ctx.clip();
   ctx.fillStyle=l.color;ctx.beginPath();ctx.roundRect(l.x,l.y,l.w,l.h,shapeRadius(l,l));ctx.fill();ctx.restore();continue;
  }
  ctx.drawImage(im,c.x*im.width,c.y*im.height,c.w*im.width,c.h*im.height,l.x+c.x*l.w,l.y+c.y*l.h,c.w*l.w,c.h*l.h);
 }
}
async function shapeTile(kind,color){
 const c=makeCanvas(kind==='circle'?512:1,kind==='circle'?512:1),t=c.getContext('2d');
 t.fillStyle=color;if(kind==='circle'){t.beginPath();t.arc(256,256,256,0,Math.PI*2);t.fill()}else t.fillRect(0,0,1,1);
 return loadImg(c.toDataURL());
}
async function insertShape(d,kind,home){
 const im=await loadImg(d.src),sample=makeCanvas(1,1).getContext('2d');
 sample.drawImage(im,Math.max(0,home.x-1),Math.max(0,home.y-1),1,1,0,0,1,1);
 const color='#'+Array.from(sample.getImageData(0,0,1,1).data.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('');
 const tile=await shapeTile(kind,color),l={id:crypto.randomUUID(),shape:kind,color,name:kind==='circle'?'圆形':'矩形',home,...home,tiles:[tile],index:0};
 recordAi(d);d.aiLayers=[...(d.aiLayers||[]),l];d.aiSelection=l.id;if(doc()===d)render();
}
async function newPixelLayer(d){
 const size=Math.min(d.w,d.h,256);
 const tile=new Image();tile.src=makeCanvas(1,1).toDataURL();await tile.decode();
 const home={x:Math.round((d.w-size)/2),y:Math.round((d.h-size)/2),w:size,h:size};
 const l={id:crypto.randomUUID(),manual:true,name:'图层 '+((d.aiLayers||[]).filter(l=>l.manual).length+1),home,...home,tiles:[tile],index:0};
 recordAi(d);d.aiLayers=[...(d.aiLayers||[]),l];d.aiSelection=l.id;render();
}
function importLayerPixels(d,l){
 const picker=document.createElement('input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp,image/gif';
 picker.onchange=async()=>{try{
  if(!picker.files.length)return;
  const im=await loadImg(await readFile(picker.files[0]));if(!d.aiLayers?.includes(l))return;
  const scale=Math.min(1,d.w/im.width,d.h/im.height),w=im.width*scale,h=im.height*scale;
  const home={x:(d.w-w)/2,y:(d.h-h)/2,w,h};
  recordAi(d);Object.assign(l,home,{home,tiles:[im],crop:null});d.aiSelection=l.id;render();
 }catch(e){msg('图层图片读取失败：'+e.message)}};picker.click();
}
function showAiLayerPanel(d){
 const panel=document.createElement('section');panel.className='block aiLayersPanel';panel.innerHTML='<h3>图层</h3>';
 const bar=document.createElement('div');bar.className='layerToolbar';
 const button=(label,title,fn)=>{const b=document.createElement('button');b.className='border';b.textContent=label;b.title=title;b.onclick=fn;return b};
 bar.append(button('＋ 图层','新建透明图层',()=>newPixelLayer(d)),button('T 文本','新建文本图层',e=>placeText(d,Math.round(d.w/3),Math.round(d.h/2),e.currentTarget)));for(const [kind,title] of [['rect','矩形'],['circle','圆形']])bar.append(button('＋ '+title,'创建'+title,()=>{draw=kind;hand=false;board()}));const layerIcons=['M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5','M4 6V4h16v2M12 4v16m-4 0h8','M4 5h16v14H4z','M12 3a9 9 0 1 0 .01 0'];Array.from(bar.children).forEach((b,i)=>{b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7"><path d="'+layerIcons[i]+'"/></svg>'+['新建图层','文本图层','矩形','圆形'][i]});panel.append(bar);
 for(const l of (d.aiLayers||[]).slice().reverse()){
  const row=document.createElement('div');row.className='aiLayerRow';const name=document.createElement('button');
  name.textContent=l.name;name.setAttribute('aria-pressed',String(d.aiSelection===l.id));name.onclick=()=>{d.aiSelection=d.aiSelection===l.id?null:l.id;render()};row.append(name);
  const actions=document.createElement('div');actions.className='layerActions';
  function action(title,path,run,pressed){const b=document.createElement('button');b.title=title;b.setAttribute('aria-label',title);if(pressed!=null)b.setAttribute('aria-pressed',String(pressed));b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';b.onclick=run;actions.append(b)}
  action(l.hidden?'显示图层':'隐藏图层','M2 12Q12 -2 22 12Q12 26 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',()=>{recordAi(d);l.hidden=!l.hidden;render()},!!l.hidden);
  action('删除图层','M4 6h16M9 6V3h6v3M7 6l1 15h8l1-15M10 10v7m4-7v7',()=>{recordAi(d);d.aiLayers=d.aiLayers.filter(i=>i!==l);if(d.aiSelection===l.id)d.aiSelection=null;render()});
  action('裁切图层','M6 2v16h16M2 6h16v16',()=>{d.aiCrop=d.aiCrop===l.id?null:l.id;d.aiSelection=l.id;render()},d.aiCrop===l.id);
  action('重置位置','M4 10a8 8 0 1 1 0 5M4 4v6h6',()=>{recordAi(d);Object.assign(l,l.home);render()});row.append(actions);panel.append(row);
  if(l.shape==='rect'){
   const label=document.createElement('label'),radius=document.createElement('input');
   radius.type='number';radius.min='0';radius.step='any';radius.value=l.radius||0;
   label.append('圆角半径（px） ',radius);panel.append(label);
   radius.onchange=()=>{const value=radius.valueAsNumber;if(!Number.isFinite(value)||value<0){radius.value=l.radius||0;return}
    if(value!==(l.radius||0)){recordAi(d);l.radius=value;render()}};
  }
  if(l.shape){const label=document.createElement('label'),input=document.createElement('input');input.type='color';input.value=l.color;label.append('填充颜色 ',input);panel.append(label);input.onchange=async()=>{const color=input.value,tile=await shapeTile(l.shape,color);if(!d.aiLayers.includes(l))return;recordAi(d);Object.assign(l,{color,tiles:[tile]});render()};continue}
  if(l.manual){panel.append(button('置入图片…','选择图层内容',()=>importLayerPixels(d,l)));continue}
  for(const [i,image] of l.tiles.entries()){
   const b=document.createElement('button');b.className='aiThumb';b.title='变体 '+(i+1);b.setAttribute('aria-pressed',String(l.index===i));
   b.append(image.cloneNode());b.onclick=()=>{if(l.index!==i){recordAi(d);l.index=i}d.aiSelection=l.id;render()};panel.append(b);
  }
  if(l.sources&&!l.sources[0].request.expand){
   const label=document.createElement('label');label.className='control';const title=document.createElement('span'),range=document.createElement('input');range.type='range';range.min=0;range.max=100;range.value=l.blend;
   const caption=()=>title.textContent='边缘融合 '+range.value+'%';caption();range.oninput=caption;
   range.onchange=async()=>{const amount=Number(range.value),s=l.sources[l.index];range.disabled=true;
    try{const v=await makeAiVariant(s.raw,s.request,amount);
     if(!d.aiLayers?.includes(l)||!range.isConnected)return;
     recordAi(d);const scaleX=l.w/l.home.w,scaleY=l.h/l.home.h;l.x+=(v.rect.x-l.home.x)*scaleX;l.y+=(v.rect.y-l.home.y)*scaleY;l.w=v.rect.w*scaleX;l.h=v.rect.h*scaleY;l.home=v.rect;l.blend=amount;l.tiles=[v.tile];render();
    }finally{range.disabled=false}};
   label.append(title,range);panel.append(label);
  }
 }
 for(const f of d.mainText.filter(f=>f.addedText).slice().reverse()){
  const row=document.createElement('div');row.className='aiLayerRow';
  const select=button('T　'+f.value,'编辑文本图层',()=>{key=f.key;d.aiSelection=null;mode='edit';render()});
  select.setAttribute('aria-pressed',String(!d.aiSelection&&f.key===key));
  row.append(select,button('删除','删除文本图层',()=>{recordAi(d,'textLayers');d.mainText=d.mainText.filter(t=>t!==f);if(key===f.key)key=d.fields[0]?.key||'amount';render()}));panel.append(row);
 }
 const base=document.createElement('div');base.className='lockedBase';
 const thumb=new Image();thumb.src=d.src;thumb.alt='';
 const label=document.createElement('span');label.textContent='背景';const file=document.createElement('small');file.textContent=d.name;label.append(file);
 const lock=document.createElement('span');lock.title='背景图层已锁定';lock.setAttribute('aria-label',lock.title);lock.innerHTML='<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';base.append(thumb,label,lock);panel.append(base);
 $('#inspector').append(panel);
}
function shapeRadius(layer,box){
 return Math.min(Math.max(0,layer.radius||0),box.w/2,box.h/2);
}
document.addEventListener('keydown',e=>{
 if(!primaryMod(e)||e.key.toLowerCase()!=='t'||page!=='editor'||$('#dlg').open||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
 const d=doc(),layer=d?.aiLayers?.find(l=>l.id===d.aiSelection&&l.shape&&!l.hidden);
 if(!layer)return;
 e.preventDefault();d.aiCrop=null;hand=false;draw=false;board();
});
function mountAiLayers(d){
 const paper=$('#boardRow .paper');
 for(const l of d.aiLayers||[]){
  if(l.hidden)continue;const el=document.createElement('div');el.className='aiTile';el.style.backgroundImage='url("'+l.tiles[l.index].src+'")';paper.append(el);
  const crop=l.crop||{x:0,y:0,w:1,h:1},cropping=d.aiCrop===l.id;
  let svg,rect;
  if(l.shape==='rect'){
   svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
   rect=document.createElementNS(svg.namespaceURI,'rect');rect.setAttribute('fill',l.color);
   svg.setAttribute('preserveAspectRatio','none');svg.style.cssText='display:block;width:100%;height:100%;pointer-events:none';
   svg.append(rect);el.style.backgroundImage='none';el.append(svg);
  }
  const place=(r,c=crop)=>{
   if(rect){
    svg.setAttribute('viewBox',[c.x*r.w,c.y*r.h,c.w*r.w,c.h*r.h].join(' '));
    rect.setAttribute('width',r.w);rect.setAttribute('height',r.h);rect.setAttribute('rx',shapeRadius(l,r));
   }
   Object.assign(el.style,{left:pct(r.x+c.x*r.w,d.w),top:pct(r.y+c.y*r.h,d.h),width:pct(r.w*c.w,d.w),height:pct(r.h*c.h,d.h),backgroundSize:(100/c.w)+'% '+(100/c.h)+'%',backgroundPosition:(c.w===1?0:100*c.x/(1-c.w))+'% '+(c.h===1?0:100*c.y/(1-c.h))+'%'});
  };
  place(l);el.classList.toggle('cropMode',cropping);
  if(hand||draw){el.style.pointerEvents='none';continue}
  if(d.aiSelection===l.id){
   el.classList.add('selected');
   for(const side of ['nw','n','ne','e','se','s','sw','w']){
    const h=document.createElement('i');h.dataset.side=side;h.style.cssText='left:'+(side.includes('w')?0:side.includes('e')?100:50)+'%;top:'+(side.includes('n')?0:side.includes('s')?100:50)+'%;cursor:'+side+'-resize';el.append(h);
   }
  }
  el.onpointerdown=e=>{
   if(e.button!==0||spaceDown)return;e.stopPropagation();e.preventDefault();el.setPointerCapture(e.pointerId);
   const r=paper.getBoundingClientRect(),side=e.target.dataset.side||'',start={x:l.x,y:l.y,w:l.w,h:l.h};let next={...start},nextCrop=crop;
   el.onpointermove=m=>{
    const dx=(m.clientX-e.clientX)*d.w/r.width,dy=(m.clientY-e.clientY)*d.h/r.height;
    if(cropping&&side){
     const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));let {x,y,w,h}=crop,right=x+w,bottom=y+h;
     if(side.includes('w'))x=clamp(x+dx/start.w,0,right-Math.min(1/start.w,w));
     if(side.includes('e'))right=clamp(right+dx/start.w,x+Math.min(1/start.w,w),1);
     if(side.includes('n'))y=clamp(y+dy/start.h,0,bottom-Math.min(1/start.h,h));
     if(side.includes('s'))bottom=clamp(bottom+dy/start.h,y+Math.min(1/start.h,h),1);
     nextCrop={x,y,w:right-x,h:bottom-y};place(start,nextCrop);return;
    }
    let {x,y,w,h}=start;
    if(!side){x+=dx;y+=dy}else{
     const sx=side.includes('w')?-1:side.includes('e')?1:0,sy=side.includes('n')?-1:side.includes('s')?1:0;
     if(sx&&sy){const scale=Math.max(1/Math.min(w,h),1+(dx*sx*w+dy*sy*h)/(w*w+h*h));w*=scale;h*=scale}
     else{w=Math.max(1,w+sx*dx);h=Math.max(1,h+sy*dy)}
     if(sx<0)x+=start.w-w;if(sy<0)y+=start.h-h;
    }next={x,y,w,h};place(next);
   };
   el.onpointercancel=()=>{place(start);el.onpointermove=el.onpointerup=null};
   el.onpointerup=m=>{m.stopPropagation();el.onpointermove=el.onpointerup=null;if(nextCrop!==crop||Object.keys(next).some(k=>next[k]!==start[k])){recordAi(d);Object.assign(l,next,{crop:nextCrop})}d.aiSelection=l.id;render()};
  };
 }
}
$('#aiMarquee').onclick=()=>{if(!doc()||doc().recognizing)return;if(!['edit','remove'].includes(aiMode))aiMode='edit';hand=false;draw='ai';board()};
$('#undoAction').onclick=()=>{if(doc())stepHistory(false)};
$('#redoAction').onclick=()=>{if(doc())stepHistory(true)};

$('#aiTool').onclick=()=>{if(doc()&&!doc().recognizing)aiPanel(doc())};
