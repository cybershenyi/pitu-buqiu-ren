const systems={'苹果':['iOS'],'小米':['MIUI','澎湃 OS 1','澎湃 OS 2','澎湃 OS 3','澎湃 OS 4'],'华为':['HarmonyOS','EMUI'],'vivo':['OriginOS','Funtouch OS'],'OPPO':['ColorOS'],'荣耀':['MagicOS','Magic UI'],'其他':['Android'],'待确认':[]};
function candidates(d){
 if(d.croppedBill)return {label:'裁切图 · 尺寸不可用于匹配',items:[]};
 const w=Math.min(d.w,d.h),h=Math.max(d.w,d.h),pool=catalog.filter(a=>!devices.includes(d.device)||d.device==='待确认'||a.brand===d.device);
 const exact=pool.filter(a=>a.w===w&&a.h===h);if(exact.length)return {label:'宽高匹配',items:exact};
 const partial=pool.filter(a=>a.w===d.w);return {label:partial.length?'仅宽度相同':'暂无匹配',items:partial}
}
function hsb(hex){const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);const v=Math.max(r,g,b),delta=v-Math.min(r,g,b);let h=0;if(delta)h=v===r?((g-b)/delta)%6:v===g?(b-r)/delta+2:(r-g)/delta+4;
 return 'H '+Math.round((h*60+360)%360)+'°　S '+Math.round((v?delta/v:0)*100)+'%　B '+Math.round(v*100)+'%'}
function sourceFormat(d){return d.mime==='image/jpeg'?'JPG':d.mime==='image/png'?'PNG':(d.mime||'image/unknown').split('/')[1].toUpperCase()}
async function sourceMime(file){const a=new Uint8Array(await file.slice(0,12).arrayBuffer());if(a[0]===255&&a[1]===216&&a[2]===255)return 'image/jpeg';if(a[0]===137&&a[1]===80&&a[2]===78&&a[3]===71)return 'image/png';return file.type||'image/unknown'}
function matchesText(m){if(!m.items.length)return '未命中标称尺寸';const s=m.items.slice(0,3).map(a=>a.model).join('、');return s+(m.items.length>3?' 等 '+m.items.length+' 项':'')}
function label(title,html){return '<label class="control"><span>'+title+'</span>'+html+'</label>'}
function block(name,body,act=''){return '<section class="block"><div class="blockhead"><h3>'+name+'</h3>'+act+'</div>'+body+'</section>'}
let fontHover=null,activeNativeFontPicker=null;
window.desktopFiles?.onFontPickerEvent?.(event=>activeNativeFontPicker?.(event));
function documentForFontPreview(d,f){
 if(!f||fontHover?.field!==f||!fontHover.trigger.isConnected)return d;
 const clone={...f,...fontHover.style};
 return {...d,fields:d.fields.map(v=>v===f?clone:v),mainText:d.mainText.map(v=>v===f?clone:v),status:d.status===f?clone:d.status};
}
function fontSelectionStyle(f,id,start,end){
 if(!Number.isInteger(start)||end<=start)return {font:id,charFonts:null};
 const chars=(f.charFonts||[]).slice();
 for(let i=start;i<end;i++)chars[i]=id;
 return {charFonts:chars};
}
function bindHoverFonts(select,field,rangeInput,commit){
 const trigger=document.createElement('input'),list=document.createElement('div');
 trigger.type='text';trigger.autocomplete='off';trigger.setAttribute('role','combobox');trigger.setAttribute('aria-label','搜索字体');trigger.setAttribute('aria-autocomplete','list');trigger.className='fontTrigger';trigger.value=select.selectedOptions[0]?.textContent||field.font;
 trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
 list.popover='auto';list.className='fontHoverMenu';list.setAttribute('role','listbox');list.setAttribute('aria-label','选择字体');
 list.id='font-options-'+crypto.randomUUID();trigger.setAttribute('aria-controls',list.id);
 const empty=document.createElement('div');empty.textContent='没有匹配的字体';empty.hidden=true;list.append(empty);
 select.hidden=true;select.after(trigger,list);
 let revision=0,active=-1,start,end,searchTurn=0;
 const rowLimit=40;
 const families=new Map(),rows=[],faceById=new Map(faces.map(face=>[face.id,face]));
 const nativePicker=window.desktopFiles?.fontPickerUpdate;
 const headers=new Map();
 if(nativePicker)list.classList.add('nativeFontMenu');
 function syncNative(scroll=false){
  if(!list.matches(':popover-open')||!trigger.isConnected)return;
  const r=trigger.getBoundingClientRect();
  const viewport=trigger.closest('#inspector')?.getBoundingClientRect();
  if(r.bottom<=Math.max(0,viewport?.top??0)||r.top>=Math.min(innerHeight,viewport?.bottom??innerHeight)){
   list.hidePopover();return;
  }
  if(!nativePicker){
   const below=innerHeight-r.bottom-8,above=r.top-8;
   const needed=Math.min(list.scrollHeight,28*rowLimit+10);
   const up=below<needed&&above>below;
   list.style.maxHeight=Math.max(30,Math.min(28*rowLimit+10,up?above:below))+'px';
   list.style.top=(up?r.top-list.offsetHeight-4:r.bottom+4)+'px';
   return;
  }
  const items=[...list.querySelectorAll('button')].filter(button=>button.getClientRects().length).map(button=>{
   const group=button.classList.contains('fontFamily');
   return {id:button.id,text:button.textContent,group,open:button.getAttribute('aria-expanded')==='true',
    selected:button.getAttribute('aria-selected')==='true'};
  });
  metricCtx.font=getComputedStyle(trigger).font;
  const textWidth=Math.max(0,...items.map(item=>metricCtx.measureText(item.text).width));
  nativePicker({token:list.id,query:trigger.value,x:r.x,y:r.y,w:r.width,h:r.height,textWidth,items,
   active:rows[active]?.id,empty:empty.textContent,theme:document.body.dataset.theme,scroll});
 }
 function nativeEvent(event){
  if(event.token!==list.id)return;
  if(!trigger.isConnected||!list.matches(':popover-open')){window.desktopFiles.fontPickerClose();return}
  if(event.action==='dismiss'){list.hidePopover();return}
  const row=rows.find(button=>button.id===event.id);
  if(event.action==='hover'&&row)point(rows.indexOf(row));
  if(event.action==='select')(row||headers.get(event.id))?.click();
 }

 function expand(group,open){
  group.header.setAttribute('aria-expanded',String(open));
  group.items.forEach(row=>row.hidden=!open);
 }
 function restoreFamilies(){
  const d=doc(),used=new Set();
  for(const f of [...d.fields,...d.mainText,d.status,field].filter(Boolean)){
   for(const id of [f.font,f.refFont,...(f.charFonts||[])])if(id)used.add(id);
  }
  const ordered=[...families.values()];
  empty.after(...ordered.map(group=>group.box));
  for(const group of ordered){group.box.hidden=false;expand(group,group.items.some(row=>used.has(row.dataset.font)))}

 }
 const sortedOptions=[...select.options];
 const displayOrder=['Ultralight','Thin','Light','Regular','Medium','Semibold','Bold','Heavy','Black'];
 const displayOptions=sortedOptions.filter(o=>o.text.startsWith('SF Pro Display · ')).sort((a,b)=>displayOrder.indexOf(a.text.split(' · ').pop())-displayOrder.indexOf(b.text.split(' · ').pop()));
 let displayIndex=0;
 for(const entry of sortedOptions){
  const option=entry.text.startsWith('SF Pro Display · ')?displayOptions[displayIndex++]:entry;
  const row=document.createElement('button');row.type='button';row.setAttribute('role','option');row.tabIndex=-1;
  const face=faceById.get(option.value);
  row.textContent=face?.style||option.text;row.dataset.font=option.value;
  row.id=list.id+'-'+rows.length;row.dataset.style=row.textContent;row.setAttribute('aria-label',option.text);row.setAttribute('aria-selected',String(option.selected));rows.push(row);
  if(!face){list.append(row);continue}
  let group=families.get(face.family);
  if(!group){
   const box=document.createElement('div'),header=document.createElement('button');
   header.type='button';header.className='fontFamily';header.textContent=face.family;
   group={header,box,items:[]};header.id=list.id+'-group-'+families.size;headers.set(header.id,header);families.set(face.family,group);
   header.onclick=e=>{e.preventDefault();reset();expand(group,header.getAttribute('aria-expanded')!=='true');syncNative()};
   box.append(header);list.append(box);
  }
  group.items.push(row);group.box.append(row);
 }
 function reset(){revision++;if(fontHover?.trigger===trigger){fontHover=null;paint()}}
 async function point(i){
  const row=rows[i];if(!row)return;
  rows[active]?.classList.remove('highlight');active=i;row.classList.add('highlight');
  trigger.setAttribute('aria-activedescendant',row.id);syncNative();
  const id=row.dataset.font,request=++revision;
  if(id==='pickLocal'){reset();return}
  try{if(row.localFont)await registerLocalFont(row.localFont);else await loadFieldFont(id,field)}catch{return}
  if(request!==revision||!list.matches(':popover-open')||fld()!==field||!trigger.isConnected)return;
  fontHover={field,trigger,style:fontSelectionStyle(field,id,start,end)};paint();
 }
 function openMenu(){
  if(list.matches(':popover-open'))return;
  clearLocalRows();
  start=rangeInput?.selectionStart;end=rangeInput?.selectionEnd;
  for(const row of rows){row.hidden=false;row.textContent=row.dataset.style}
  for(const g of families.values()){g.box.hidden=false;g.header.hidden=false}
  empty.hidden=true;restoreFamilies();list.showPopover();trigger.setAttribute('aria-expanded','true');
  const r=trigger.getBoundingClientRect();
  const width=Math.min(innerWidth-12,Math.max(340,r.width));list.style.width=width+'px';
  list.style.left=Math.min(r.left,innerWidth-width-6)+'px';
  active=rows.findIndex(row=>row.dataset.font===select.value);rows[active]?.scrollIntoView({block:'nearest'});
  if(nativePicker)activeNativeFontPicker=nativeEvent;
  syncNative(true)
 }
 function clearLocalRows(){while(rows.at(-1)?.localFont)rows.pop().remove()}
 trigger.placeholder='搜索字体名称或字重';
 trigger.onclick=()=>{openMenu();trigger.select()};
 trigger.oninput=async()=>{
  openMenu();reset();rows[active]?.classList.remove('highlight');active=-1;
  clearLocalRows();const turn=++searchTurn,query=normalizeFontName(trigger.value),rank=fontSearch(trigger.value);
  trigger.removeAttribute('aria-activedescendant');
  if(!query){
   rows.forEach(r=>{r.hidden=false;r.textContent=r.dataset.style});
   for(const g of families.values())g.header.hidden=false;
   restoreFamilies();empty.hidden=true;syncNative();return;
  }
  const ranked=rows.map(row=>({row,rank:faceById.has(row.dataset.font)?rank(faceById.get(row.dataset.font)):-1}));
  const matches=ranked.filter(match=>match.rank>=0).sort((a,b)=>a.rank-b.rank);
  const visible=new Set(matches.map(match=>match.row));
  for(const row of rows){
   row.hidden=!visible.has(row);
   if(!row.hidden)row.textContent=row.getAttribute('aria-label');
  }
  const matchedGroups=new Set(matches.map(({row})=>row.parentElement));
  empty.after(...matchedGroups);
  for(const group of families.values()){group.header.hidden=true;group.box.hidden=!matchedGroups.has(group.box)}
  let count=matches.length;
  if(count)point(rows.indexOf(list.querySelector('[role=option]:not([hidden])')));
  empty.textContent='正在搜索本机字体…';empty.hidden=count>0;syncNative();
  try{
   const fonts=await localFontCatalog();
   if(turn!==searchTurn||!trigger.isConnected||!list.matches(':popover-open'))return;
   const seen=new Set(rows.filter(r=>!r.hidden).map(r=>normalizeFontName(r.getAttribute('aria-label'))));
   const localMatches=fonts.map(font=>({font,rank:rank(font)})).filter(match=>match.rank>=0).sort((a,b)=>a.rank-b.rank);
   for(const {font:f} of localMatches){
    const name=f.family+' · '+f.style;
    if(seen.has(normalizeFontName(name)))continue;
    seen.add(normalizeFontName(name));const r=document.createElement('button');
    r.type='button';r.tabIndex=-1;r.localFont=f;r.dataset.font=localFontId(f);
    r.id=list.id+'-'+rows.length;r.textContent=name+'（本机）';r.setAttribute('role','option');r.setAttribute('aria-label',name);
    rows.push(r);list.append(r);count++;
   }
   empty.textContent='没有匹配的字体';
  }catch{if(turn!==searchTurn)return;empty.textContent='无法读取本机字体，可通过「选择本地字体」打开字体文件'}
  if(turn===searchTurn){empty.hidden=count>0;if(active<0&&count)point(rows.indexOf(list.querySelector('[role=option]:not([hidden])')));syncNative()}
 };
 trigger.onkeydown=e=>{
  if(e.isComposing||e.keyCode===229)return;
  if(e.key==='Escape'||e.key==='Tab'){
   if(list.matches(':popover-open'))list.hidePopover();
   if(e.key==='Escape')e.preventDefault();return;
  }
  if(e.key==='Enter'&&list.matches(':popover-open')){
   e.preventDefault();if(active>=0&&!rows[active].hidden)rows[active].click();return;
  }
  if(!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();openMenu();
  const visible=[...list.querySelectorAll('[role=option]:not([hidden])')].filter(r=>r.getClientRects().length),i=visible.indexOf(rows[active]);
  const next=visible[Math.max(0,Math.min(visible.length-1,i+(e.key==='ArrowDown'?1:-1)))];
  if(next){point(rows.indexOf(next));next.scrollIntoView({block:'nearest'});syncNative(true)}
 };
 list.addEventListener('toggle',e=>{if(e.newState==='closed'&&!list.matches(':popover-open')){searchTurn++;reset();trigger.value=select.selectedOptions[0]?.text||field.font;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant');if(activeNativeFontPicker===nativeEvent){activeNativeFontPicker=null;window.desktopFiles.fontPickerClose()}}});
 if(nativePicker){
  let observer;
  const position=()=>{if(!trigger.isConnected){if(activeNativeFontPicker===nativeEvent){activeNativeFontPicker=null;window.desktopFiles.fontPickerClose()}cleanup();return}syncNative()};
  function cleanup(){document.removeEventListener('viewthemechange',position);window.removeEventListener('scroll',position,true);observer?.disconnect()}
  list.addEventListener('toggle',()=>{
   if(list.matches(':popover-open')){
    document.addEventListener('viewthemechange',position);
    window.addEventListener('scroll',position,true);
    observer??=new MutationObserver(position);observer.observe($('#inspector'),{childList:true});
   }else cleanup();
  });
 }
 list.onpointerover=e=>{const i=rows.indexOf(e.target);if(i>=0&&(i!==active||!fontHover))point(i);else if(i<0)reset()};
 list.onpointerleave=()=>{reset();rows[active]?.classList.remove('highlight');active=-1};
 list.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();list.hidePopover();trigger.focus();return}
  if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
  e.preventDefault();const visible=[...list.querySelectorAll('button')].filter(b=>!b.hidden);
  const index=visible.indexOf(document.activeElement),step=e.key==='ArrowDown'?1:-1;
  const next=visible[Math.max(0,Math.min(visible.length-1,index+step))];next?.focus();
  const i=rows.indexOf(next);if(i>=0)point(i);else reset();
 };
 list.onclick=async e=>{
  const row=e.target.closest('[data-font]');if(!row)return;
  const id=row.dataset.font;reset();list.hidePopover();trigger.focus();
  if(id==='pickLocal'){pickLocalFont(field,font=>commit(font,start,end));return}
  try{if(row.localFont)await registerLocalFont(row.localFont);else await loadFieldFont(id,field)}catch{msg('无法加载所选字体');return}
  if(fld()!==field||!trigger.isConnected)return;
  if(row.localFont&&![...select.options].some(o=>o.value===id))select.add(new Option(row.getAttribute('aria-label'),id));
  select.value=id;trigger.value=row.getAttribute('aria-label');rows.forEach(r=>r.setAttribute('aria-selected',String(r===row)));commit(id,start,end);
 };
}

function numberInput(id,value,min,max,step=1){return '<input type="number" id="'+id+'" value="'+value+'" min="'+min+'" max="'+max+'" step="'+step+'">'}
function monthInputs(f,where){const vals=f.value.match(/\d+/g)||['',''];return '<div class="monthin"><input aria-label="月份" id="'+where+'Month" inputmode="numeric" maxlength="2" value="'+esc(vals[0])+'"><span>月</span><input aria-label="日" id="'+where+'Day" inputmode="numeric" maxlength="2" value="'+esc(vals[1])+'"><span>日</span></div>'}
function syncMonthFields(f,skip=''){
 const match=/^(\d*)(?:月|-)(\d*)日?$/.exec(f.value);
 if(!match)return;
 for(const scope of ['side','inline']){
  const m=$('#'+scope+'Month'),d=$('#'+scope+'Day');
  if(scope!==skip&&m&&d){m.value=match[1];d.value=match[2]}
 }
}
function finishBillDate(d,f){
 if(f?.key!=='md'||!usesPaddedDay(d)||(!f.dateTyped&&f.value===f.original))return;
 const m=/^(\d{1,2})(月|-)(\d{1,2})(日?)$/.exec(f.value);
 if(!m||+m[1]<1||+m[1]>12||+m[3]<1||+m[3]>31)return;
 const value=(paddedMonth(d)?m[1].padStart(2,'0'):m[1])+m[2]+m[3].padStart(2,'0')+m[4];
 if(value===f.value)return;
 f.value=value;
 if(d===doc()&&f===fld()){syncMonthFields(f);updateValidity();refreshCoverage();renderList();paint()}
}
function wheelStep(input,step){
 input.addEventListener('wheel',e=>{
  if(!e.deltaY||e.ctrlKey||e.metaKey)return;
  e.preventDefault();e.stopPropagation();step(e.deltaY<0?1:-1);
 },{passive:false});
}
function bindMonth(f,scope){
 const m=$('#'+scope+'Month'),day=$('#'+scope+'Day'),owner=doc();
 m.oninput=day.oninput=()=>{
  f.dateTyped=true;
  setValue(f.original.includes('月')?m.value+'月'+day.value+'日':m.value+'-'+day.value,scope);
 };
 for(const input of [m,day]){
  wheelStep(input,delta=>{
   const year=Number(findField(owner,'year')?.value)||2000;
   const month=Math.max(1,Math.min(12,(Number(m.value)||1)+(input===m?delta:0)));
   const last=new Date(year,month,0).getDate();
   const n=Math.max(1,Math.min(last,(Number(day.value)||1)+(input===day?delta:0)));
   m.value=String(month).padStart(paddedMonth(owner)?2:1,'0');
   day.value=String(n).padStart(usesPaddedDay(owner)?2:1,'0');
   input.oninput();
  });
  input.onblur=()=>finishBillDate(owner,f);
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)finishBillDate(owner,f)};
 }
}
function isValid(f,d=doc()){const s=f.value;if(/^¥[\d,.]+$/.test(f.original))return /^¥(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(s);const masks=value=>value.match(/[*＊]{2,}/g)?.map(g=>g.length).join();if(d.system==='iOS'&&masks(f.original)){
 if(masks(s)!==masks(f.original))return false;
 if(s!==f.original&&f.paragraphText){const lines=s.split(/\r?\n/);if(lines.length!==f.wrappedRows.length||f.wrappedRows.some((row,i)=>masks(lines[i])!==masks(row.original)||row.sourceMaskUnverified&&lines[i]!==row.original))return false}
 }if(f.walletBalance)return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s);if(f.walletYield)return /^\d+(?:\.\d+)?$/.test(s);if(f.chatAmount)return /^\d+(?:\.\d{1,2})?$/.test(s);if(f.clock&&(!f.statusMode||f.statusMode==='custom'))return /^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s)&&s.split(':').length===f.original.split(':').length;if(d.ticketGroups&&ticketValidation[f.key])return ticketValidation[f.key](s);switch(f.key){case 'statusClock':return f.statusMode&&f.statusMode!=='custom'||/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(s);case 'amount':return (d.app==='支付宝'||d.layout==='企业电子回单')?/^[+−－-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s):/^[+−－-]?\d+(?:[.,]\d{1,2})?$/.test(s);case 'year':return /^\d{4}$/.test(s);case 'md':{const m=/^(\d{1,2})(?:-|月)(\d{1,2})日?$/.exec(s);if(!m)return false;const year=Number(d.fields.find(f=>f.key==='year')?.value||2000);return +m[1]>=1&&+m[1]<=12&&+m[2]>=1&&+m[2]<=new Date(year,+m[1],0).getDate()}case 'receiptPaymentDateTime':{const p=fullPaymentParts(s);return !!p&&validDay(p[1]+p[3]+p[5])}case 'time':return /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(s);case 'merchantOrder':return /^[A-Za-z0-9_-]{1,128}$/.test(s);case 'order':return /^\d{1,64}$/.test(s);default:return Boolean(s)}}
function setValue(v,where='',action='text',f=fld()){
 const previous=paymentDigits(doc(),'value');if(f.value!==v){remember(f,action,action==='text');if(f.charFonts){const old=f.value;let a=0,b=0;while(a<old.length&&a<v.length&&old[a]===v[a])a++;while(b<old.length-a&&b<v.length-a&&old[old.length-1-b]===v[v.length-1-b])b++;f.charFonts=[...f.charFonts.slice(0,a),...Array(v.length-a-b).fill(f.charFonts[a]||f.charFonts[a-1]),...Array.from({length:b},(_,i)=>f.charFonts[old.length-b+i])]}}f.value=v;syncLinkedOrders(doc(),f,previous);syncPayee(doc(),f);syncReceiptDates(doc(),f);
 if(f!==fld()){refreshCoverage();renderList();paint();return}
 // 叠印态下改文案不自动切到实时编辑，新文案继续以红色叠印显示，方便对照微调字距。
 syncDescriptionInputs(f);
 $('.unitPopup')?.syncUnits?.(v);
 if(f.amountPair)syncPairEditors(f);
 if(hasAmountParts(f))syncAmountParts(v);
 if(f.key==='md')syncMonthFields(f,where);
 if(hasPaymentEditor(f))syncPaymentEdit(f,where);
 if(f.clock){const chunks=v.split(':');for(const el of all('[data-clock-scope]'))if(el.value!==(chunks[+el.dataset.slot]||''))el.value=chunks[+el.dataset.slot]||''}
 if(f.key!=='md')for(const s of ['#val','#inlineValue'])if($(s)){const text=f.paragraphText?paragraphValue(f,v):v;if($(s).value!==text)$(s).value=text}
 $('#alignMode')?.classList.toggle('on',mode==='align');$('#editMode')?.classList.toggle('on',mode==='edit');updateValidity();refreshFontRenderHint(f);if(f.key==='order')updateTailControls(f);refreshCoverage();renderList();paint()
}
function tailControls(f){
 const length=Math.max(1,f.value.length),n=Math.min(f.tailCount??4,length);
 return '<div class="tailControls"><label for="tailCount">随机尾号</label><input id="tailCount" aria-label="随机更换末尾位数" type="number" min="1" max="'+length+'" step="1" required value="'+n+'"><span>位</span><button class="border" id="randomTail" type="button">随机更换</button></div>';
}
function updateTailControls(f){
 const input=$('#tailCount');if(!input)return;
 const max=Math.max(1,f.value.length);
 if(+input.max!==max){input.max=max;input.value=Math.min(f.tailCount??4,max)}
 $('#randomTail').disabled=!input.validity.valid||!isValid(f);
}
function updateValidity(){const f=fld();if(!f)return;const node=$('#validNote');if(node){
  const valid=isValid(f),warn=f.key==='md'&&doc().app==='微信'&&doc().wechatLayout==='普通账单'&&(f.dateTyped||f.value!==f.original)&&/(?:^|月|-)0[1-9]/.test(f.value);
  node.textContent=!valid?'请检查'+esc(fieldLabel(key))+'的格式或取值':warn?'微信普通账单的单数月、日通常不加前导 0，已保留你的输入。':'';
  node.classList.toggle('dateAdvice',valid&&warn);node.hidden=!node.textContent;
 }}
function fontRenderMessage(f){
 if(f.sourceMaskUnverified)return '待核对的遮罩行保留原图。';
 const source=doc()?.system==='iOS'&&/[*＊]{2,}/.test(f.original)?'遮罩星号取自原图，请保留原有星号数量。':
  /^¥[\d,.]+$/.test(f.original)?'人民币符号取自原图。':'';
 return [fontFaceRenderMessage(f),source].filter(Boolean).join(' ');
}
function fontFaceRenderMessage(f){
 if(typeof localFontRenderState!=='function')return '';
 const state=localFontRenderState(f.font,fieldFontSample(f));
 const face=faces.find(a=>a.id===f.font);
 const actual=face?[face.family,face.style].filter(Boolean).join(' · '):f.font;
 const dateUnits=f.key==='md'||f.key==='year'?'。年、月、日沿用原图':'';
 if(state==='verified'||state==='system')return '画布字体 · '+actual+dateUnits+'。';
 if(state==='partial')return '画布字体 · '+actual+'。部分字符由系统字体补齐。';
 if(state==='fallback')return '画布字体 · 系统默认。未加载 '+missingFontNames([f.font])[0]+dateUnits+'。';
 return '';
}
function fontRenderHint(f){
 const message=fontRenderMessage(f);
 return '<p id="fontRenderHint" class="hint" role="status" '+(message?'':'hidden')+'>'+esc(message)+'</p>';
}
function refreshFontRenderHint(f){
 const hint=$('#fontRenderHint');if(!hint)return;
 const message=fontRenderMessage(f);
 if(hint.textContent!==message)hint.textContent=message;
 hint.hidden=!message;
}
async function loadFieldFont(id,field){
 if(typeof resolveLocalRenderFont==='function')await resolveLocalRenderFont(id,fieldFontSample(field));
 else await document.fonts.load(canvasFont(id));
}
function showInspector(){
 const d=doc(),f=fld(),m=candidates(d),align=mode==='align',det=d.known?(d.evidence||'样图预设 · 状态栏'):(d.ocrRead?'本机文字识别 · ':'')+(d.evidence||'待复核');
 const meta='<dl class="specs"><dt>分辨率</dt><dd>'+d.w+' × '+d.h+' px · '+sourceFormat(d)+'</dd><dt>推测机型</dt><dd>'+esc(d.model||matchesText(m))+'</dd></dl><button class="modelLink" id="matches">'+esc(m.label)+' · 查看设备规格</button>';
 const source=block('图像与设备','<div class="detect">'+appSymbol(d.app)+'<div><b>'+esc(d.app==='微信'?'微信支付 · '+(d.wechatLayout||'待确认'):d.ticketGroups||d.fieldLayout?d.app+' · '+d.layout:d.bluePayment?'支付宝 · 支付成功':d.app)+'</b><small>'+esc(det)+'</small></div><span class="device">'+esc(d.device)+' / '+esc(d.system||'待确认')+'</span></div>'+meta,'<button class="textbtn" id="review">复核</button>');
 const count=d.fields.length+(d.mainText?.length||0);
 const coverage=[...d.fields,...(d.mainText||[])].map(coverageRow).join('');
 const redrawPanel=block('全部重绘','<p class="hint redrawHint">展开「已标注」选择参与全部重绘的项目。关闭的项目保留原图。</p><div class="redrawFoot"><details class="coverage"><summary>已标注 '+count+' 项</summary><div>'+coverage+'</div></details><button class="textbtn" id="addBody">＋ 框选正文</button></div>','<button class="redrawSwitch" id="redrawAll" role="switch" aria-label="全部重绘" aria-checked="'+Boolean(d.redrawAll)+'"><i></i></button>');
 let body='',positionPanel='';
 if(f){
 const md=f.key==='md',isRow=['year','md','time'].includes(key)&&!!d.dateParts;
 body+=block(esc(fieldLabel(key)),(isRow?'<div class="rowtabs">'+['year','md','time'].filter(k=>d.fields.some(f=>f.key===k)).map(k=>'<button data-sub="'+k+'" class="'+(key===k?'on':'')+'">'+({year:'年份',md:'月与日',time:'时分秒'}[k])+'</button>').join('')+'</div>':'')+
 '<label class="control"><span>原图文案 · 只读</span><div class="copyline">'+(f.paragraphText?paragraphEditor(f,'original',true):'<input id="original" readonly value="'+esc(f.original)+'">')+'<button id="copy" type="button">复制</button></div></label>'+
 '<div class="modebar"><button id="alignMode" class="'+(align?'on':'')+'">原值叠合</button><button id="editMode" class="'+(!align?'on':'')+'">实时编辑</button></div>'+
 (f.key==='statusClock'?statusControls(f):'')+replacementControl(f)+fullClockControl(f)+descriptionControls(f)+(d.ticketGroups&&['idFirst','idLast'].includes(f.key)?'<p class="hint">星号取自原图，前后可见号码可分别编辑。</p>':'')+(f.clock||f.stableNumericRow&&f.original.includes(':')?colonControl(f):'')+(linkedKeys.includes(key)&&d.fields.some(o=>orderKeys.includes(o.key)&&orderPattern(d,o))?'<label class="colonControl"><input type="checkbox" id="linkOrders" '+(d.linkOrders!==false?'checked':'')+'> 支付时间与单号联动</label>':'')+(f.key==='order'?tailControls(f):'')+(f.key==='merchantOrder'?'<p class="hint" id="orderDate"></p>':'')+'<p class="err" id="validNote" aria-live="polite" hidden></p>'+
 (['year','md'].includes(key)?'<p class="hint">改动年、月或日，三段数字会一起重绘。开启全部重绘后，「年、月、日」也会重绘。同一行的时间和叠印随数字宽度移动。</p>':''));
 positionPanel=block('叠印与定位','<div class="swatches">'+['#e0474d','#16945a'].map((c,i)=>'<button data-col="'+c+'" aria-pressed="'+(c===overlayColor)+'" class="'+(c===overlayColor?'active':'')+'"><i style="background:'+c+'"></i>'+['红色','绿色'][i]+'</button>').join('')+'</div>'+
 '<div class="control"><span>叠印不透明度</span><div class="slideline"><input type="range" aria-label="叠印不透明度" id="alpha" min="0" max="100" value="'+Math.round(alpha*100)+'"><output id="alphaOut">'+Math.round(alpha*100)+'%</output>'+eyeButton()+'</div></div>'+
 '<div class="stylepair">'+label('X 偏移 · px',numberInput('dx',f.dx,-3000,3000,.25))+label('Y 偏移 · px',numberInput('dy',f.dy,-3000,3000,.25))+'</div>');
 const group=ticketLayoutGroups(d).find(g=>g.parts.some(p=>p.key===f.key)),anchor=group&&groupAnchor(d,group);
 const independent=!f.transferHeading&&!f.receiptRow&&!(d.dateParts&&['year','md','time'].includes(f.key));
 const anchorControl=independent?label(group?'整组对齐':'文字对齐','<span id="textAnchor" role="group">'+['left','center','right','justify-left','justify-center','justify-right'].map((v,i)=>{
  const label=['左对齐','居中对齐','右对齐','两端对齐，末行靠左','两端对齐，末行居中','两端对齐，末行靠右'][i],start=[3,6,9][i%3];
  return '<button type="button" class="border" data-anchor="'+v+'" title="'+label+'" aria-label="'+label+'" aria-pressed="'+((anchor?.align||textAnchor(d,f))===v)+'"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 4h18 M'+(i<3?start:3)+' 9h'+(i<3?12:18)+' M3 14h18 M'+start+' 19h12"/></svg></button>'
 }).join('')+'</span>'):'';
 body+=block('字体与颜色', (f.addedText?'':label('文字生成方式','<select id="renderMethod">'+option('redraw','重绘（默认）',f.renderMethod||'redraw')+option('cutout','抠图',f.renderMethod)+'</select>')+'<p class="hint" id="methodHint"></p>')+label(hasPaymentEditor(f)?'补字字体':key.startsWith('body')?'正文字体':'数字字体','<select id="font">'+(d.app==='电话'&&d.system==='iOS'?faces.filter(a=>a.app==='系统'||a.id===f.font):d.system==='iOS'?[...faces.filter(a=>a.id.startsWith('modPF')),...faces.filter(a=>!a.id.startsWith('modPF'))]:faces).map(a=>option(a.id,a.family+' · '+a.style,f.font)).join('')+'<option value="pickLocal">选择本地字体…</option></select>')+fontRenderHint(f)+
 (androidBrand(d)&&d.device!=='OPPO'&&isOppoFace(f.font)?'<p class="hint">当前使用 OPPO Sans 替代字体，字重按原图比对。</p>':'')+
 '<div class="stylepair">'+label('字号 · px',numberInput('px',f.px,4,420,.5))+label('微调粗细 · px',numberInput('edge',f.edge,-2,2,.1))+'</div>'+
 '<div class="stylepair">'+label('字间距 · px',numberInput('tracking',f.tracking,-12,24,.1))+label('抗锯齿','<select id="aa">'+[['smooth','平滑（默认）'],['strong','浑厚'],['sharp','锐利'],['none','无']].map(([v,n])=>option(v,n,f.aa)).join('')+'</select>')+'</div>'+
 '<div class="control"><span>文字颜色</span><button id="color" class="colorbox colortrigger" aria-haspopup="dialog" aria-label="打开文字颜色拾色器"><i style="background:'+f.color+'"></i><span id="hex">'+f.color.toUpperCase()+'</span><small id="hsb">'+hsb(f.color)+'</small></button></div>'+(f.sampleNote&&f.color===f.refColor?'<p class="hint">'+esc(f.sampleNote)+'</p>':'')+anchorControl);
 }else body=block(esc(fieldLabel(key)),'<p class="hint">框选截图上的完整字段，然后输入框内原文。</p><button class="border" id="bind">框选'+esc(fieldLabel(key))+'</button>');
 $('#inspector').innerHTML='<div><h2>属性检查</h2>'+ic('sliders')+'</div>'+positionPanel+redrawPanel+body+avatarPanel(d);
 $('#deviceDock').innerHTML=source;
 showAiLayerPanel(d);bindCoverage(d);
 if(d.chatAvatars?.length)bindChatAvatarPanel(d);
 else $('#avatarChoose').onclick=()=>{if(d.avatarBounds)chooseAvatarFile(d);else{draw='avatar';hand=false;board()}};
 if($('#avatarCrop'))$('#avatarCrop').onclick=()=>showAvatarCrop(d);
 if($('#avatarMark'))$('#avatarMark').onclick=()=>{draw='avatar';hand=false;board()};
 if($('#avatarReset'))$('#avatarReset').onclick=()=>{d.avatarRequest=null;storeAvatar(d,d.avatarBounds,null);msg('已还原头像')};
 $('#redrawAll').onclick=()=>{
  const before=!d.redrawAll&&count&&!matchMedia('(prefers-reduced-motion: reduce)').matches?scene(d):null;
  d.redrawAll=!d.redrawAll;if(d.redrawAll)mode='edit';showInspector();paint(before);
 };
 $('#addBody').onclick=e=>{regionTrigger=dialogAnchor(e.currentTarget);draw='body';hand=false;board();$('#drawHint').textContent='拖框选择正文，识别后可校对原文'};
 campEntry();
 $('#review').onclick=review;$('#matches').onclick=()=>deviceLibrary(true);
 if(!f){$('#bind').onclick=e=>{regionTrigger=dialogAnchor(e.currentTarget);draw=true;hand=false;board()};return}
 for(const b of all('[data-sub]'))b.onclick=()=>{key=b.dataset.sub;mode='edit';render();reveal()};
 $('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(f.paragraphText?paragraphValue(f,f.original):f.original);msg('已复制原图文案')}catch{$('#original').select();if(document.execCommand('copy'))msg('已复制原图文案');else msg('已选中原文，可按 ⌘ C 复制')}};
 if($('#statusMode'))bindStatusControls(f);
 if($('#linkOrders'))$('#linkOrders').onchange=e=>{d.linkOrders=e.target.checked};
 if(f.stableNumericRow&&!f.clock&&$('#centerColon'))$('#centerColon').onchange=e=>{remember(f,'colon');f.centeredColon=e.target.checked;queueRecent(d);paint()};
 bindDescription($('#inspector'),f);bindPosition(f);decorateInputs();
 if(f.key==='order'){
  $('#tailCount').oninput=()=>{if($('#tailCount').validity.valid)f.tailCount=$('#tailCount').valueAsNumber;updateTailControls(f)};
  $('#randomTail').onclick=()=>{const n=$('#tailCount').valueAsNumber;if(!Number.isInteger(n)||n<1||n>f.value.length||!isValid(f))return;
   const offset=f.value.length-n,old=f.value.slice(offset),original=f.original.slice(-n);
   const bytes=crypto.getRandomValues(new Uint32Array(n));
   const next=Array.from(old,(digit,i)=>{const choices='0123456789'.split('').filter(x=>x!==digit&&x!==original[i]);return choices[Math.floor(bytes[i]/4294967296*choices.length)]}).join('');
   setValue(f.value.slice(0,offset)+next,'','tail');msg('已更换末尾 '+n+' 位');
  };updateTailControls(f);
 }
 if(f.amountPair)bindPairEditor($('#inspector'),f);else if(hasPaymentEditor(f))bindPaymentEditor($('#inspector'),f);else if(f.clock||f.key==='time')bindClock(f,'side');else if(f.key==='md')bindMonth(f,'side');else if(f.paragraphText)bindParagraphEditor($('#val'),f);else $('#val').oninput=e=>setValue(e.target.value);
 for(const [id,m] of [['alignMode','align'],['editMode','edit']])$('#'+id).onclick=()=>{mode=m;if(m==='align')eyeOpen=true;$('.inlineEdit')?.remove();showInspector();paint()};
 if(androidBrand(d)||(key==='amount'&&d.app==='微信')){const b=document.createElement('button');b.className='textbtn';b.textContent='按原图匹配';b.id='fitInk';$('#font').closest('.block').querySelector('.blockhead').append(b);b.onclick=async()=>{remember(f,'match');b.disabled=true;b.textContent='正在比对…';if(androidBrand(d))applyWeight(f,await matchAndroidField(d,f));else await fitWeight(d,f);if(fld()===f){mode='align';showInspector();paint();msg('已按原图重新匹配笔画')}}}
 const method=$('#renderMethod');
 if(method)method.onchange=()=>{remember(f,'renderMethod');f.renderMethod=method.value;selectedGlyph=null;showInspector();paint()};
 const rangeInput=$('#val');
 function applyFont(id,a=rangeInput?.selectionStart,b=rangeInput?.selectionEnd){
  remember(f,'font');Object.assign(f,fontSelectionStyle(f,id,a,b));showInspector();paint()
 }
 bindHoverFonts($('#font'),f,rangeInput,applyFont);
 $('#font').onchange=async e=>{if(e.target.value==='pickLocal'){e.target.value=f.font;pickLocalFont(f,applyFont);return}const id=e.target.value;await loadFieldFont(id,f);if(fld()!==f||$('#font').value!==id)return;applyFont(id)};
 bindSizeControl(f);for(const i of ['edge','dx','dy','tracking']){
  const input=$('#'+i);
  wheelStep(input,delta=>{
   const before=input.value;delta>0?input.stepUp():input.stepDown();
   if(input.value!==before)input.dispatchEvent(new Event('change'));
  });
  function update(){
   const n=input.valueAsNumber;
   if(!Number.isFinite(n))return;
   const rowPeers=i==='edge'?receiptTimestampPeers(d,f):[];
   const edges=[f[i],...rowPeers.map(p=>p.edge)];
   const min=+input.min+f[i]-Math.min(...edges);
   const max=+input.max+f[i]-Math.max(...edges);
   const value=Math.min(max,Math.max(min,n));
   if(f[i]===value)return;
   const peers=rowPeers.length?rowPeers:i==='edge'?laterWeightPeers(d,f):[];
   const delta=value-f[i];
   remember(f,i,true);
   if(peers.length)history(d).past.at(-1).peerEdges??=Object.fromEntries(peers.map(p=>[p.key,p.edge]));
   f[i]=value;
   for(const p of peers)p.edge=rowPeers.length?Number((p.edge+delta).toFixed(8)):value;
   paint();
  }
  input.oninput=update;
  input.onchange=()=>{update();input.value=f[i]};
 }
 if($('#textAnchor'))$('#textAnchor').onclick=e=>{
  const b=e.target.closest('[data-anchor]');if(!b)return;
  const group=ticketLayoutGroups(d).find(g=>g.parts.some(p=>p.key===f.key));
  const target=group?groupAnchor(d,group).owner:f;remember(target,'textAlign');target.textAlign=b.dataset.anchor;showInspector();paint();
 };
 $('#aa').onchange=e=>{remember(f,'aa');f.aa=e.target.value;paint()};
 $('#color').onclick=()=>openColorPicker(f);
 for(const b of all('[data-col]'))b.onclick=()=>{overlayColor=b.dataset.col;eyeOpen=true;if(!followingDateRow(doc(),key))mode='align';showInspector();paint()};
 $('#alpha').oninput=e=>{alpha=e.target.value/100;$('#alphaOut').textContent=e.target.value+'%';paint()};updateValidity()
}
function showReview(){
 const d=doc(),m=candidates(d);
 modal('复核设备与系统', '<p class="helpbox">'+d.w+' × '+d.h+' px · '+sourceFormat(d)+'<br>'+esc(m.label)+'：'+esc(matchesText(m))+'</p>'+
 label('软件来源','<select id="appPick">'+[...new Set(['微信','支付宝','猫眼','待确认',d.app])].map(x=>option(x,x,d.app)).join('')+'</select>')+
 label('设备厂商','<select id="devPick">'+devices.map(x=>option(x,x,d.device)).join('')+'</select>')+
 label('系统 / 版本','<select id="sysPick"></select>')+label('机型（可选，人工确认后填写）','<input id="modelPick" value="'+esc(d.model||'')+'" placeholder="保留空白以显示推测机型">')+
 label('判断依据','<select id="basis">'+[...new Set(['状态栏','正文字形','尺寸推测 · 待复核','人工指定','待确认',d.evidence].filter(Boolean))].map(x=>option(x,x,d.evidence||(d.known?'状态栏':'待确认'))).join('')+'</select>')+
 '<div class="dialogfoot"><button id="saveReview" class="primary">保存复核</button></div>');
 function pick(brand,value){$('#sysPick').innerHTML=[...new Set(['待确认',...(systems[brand]||[]),value].filter(Boolean))].map(x=>option(x,x,value)).join('')}
 pick(d.device,d.system);$('#devPick').onchange=e=>{pick(e.target.value,e.target.value==='苹果'?'iOS':'待确认');$('#modelPick').value=''};
 $('#saveReview').onclick=async e=>{const button=e.currentTarget;button.disabled=true;try{d.device=$('#devPick').value;d.system=$('#sysPick').value;d.model=$('#modelPick').value.trim();d.app=$('#appPick').value;d.evidence=$('#basis').value;d.known=false;button.textContent='正在比对原图…';await matchDevice(d);if(button.isConnected&&$('#dlg').open)$('#dlg').close();render()}finally{button.disabled=false;button.textContent='保存'}}
}
function deviceLibrary(onlyMatch=false){
 const d=doc(),m=d?candidates(d):{items:[]};modal('设备分辨率库','<p class="hint">'+catalog.length+' 条官方屏幕规格。宽高相同的机型均列为候选；裁切、显示模式和缩放可能改变截图尺寸。</p><div class="lookup"><input id="findModel" placeholder="搜索机型或尺寸，如 1170"><select id="brandFilter">'+['全部厂商',...devices.slice(0,6)].map(v=>option(v,v,'全部厂商')).join('')+'</select></div><label><input type="checkbox" id="onlyMatch" '+(onlyMatch?'checked':'')+'> 仅看本图候选</label><div id="deviceRows"></div>');$('#dlg').classList.add('wide');
 function filterRows(){const q=$('#findModel').value.toLowerCase().replace(/[ ×x*]+/g,'');const brand=$('#brandFilter').value;
 const rows=($('#onlyMatch').checked?m.items:catalog).filter(a=>(brand==='全部厂商'||a.brand===brand)&&(a.model+a.brand+a.w+a.h).toLowerCase().replace(/\s/g,'').includes(q));
 $('#deviceRows').innerHTML=rows.length?'<table><thead><tr><th>机型</th><th>标称像素</th><th>来源</th></tr></thead><tbody>'+rows.map(a=>'<tr><td>'+esc(a.model)+'</td><td>'+a.w+' × '+a.h+'</td><td><a target="_blank" rel="noopener" href="'+esc(a.url)+'">官方规格</a></td></tr>').join('')+'</tbody></table>':'<p class="hint">此条件暂无已收录机型。</p>'}
 $('#findModel').oninput=$('#brandFilter').onchange=$('#onlyMatch').onchange=filterRows;filterRows()
}
$('#dlg').addEventListener('close',()=>$('#dlg').classList.remove('wide'));$('#catalogBtn').onclick=()=>deviceLibrary(false);
function splitDateInk(d,f){const tokens=f.original.match(/^(\d{4})(年|-)(\d{1,2})(月|-)(\d{1,2})(日?)$/);if(!tokens)return false;
 const im=loadedImages.get(d.src),c=makeCanvas(f.w,f.h),t=c.getContext('2d');t.drawImage(im,f.x,f.y,f.w,f.h,0,0,f.w,f.h);const a=t.getImageData(0,0,f.w,f.h).data;
 const bg=parseInt(f.bg.slice(1,3),16),ink=parseInt(f.color.slice(1,3),16),threshold=Math.abs(bg-ink)*.5,cols=[];
 for(let x=0;x<f.w;x++){let top=f.h,bottom=-1;for(let y=0;y<f.h;y++)if(Math.abs(a[(y*f.w+x)*4]-bg)>threshold){top=Math.min(top,y);bottom=y}cols.push({top,bottom})}
 const runs=[];let start=null;for(let x=0;x<=f.w;x++){const active=x<f.w&&cols[x].bottom>=0;if(active&&start===null)start=x;if(!active&&start!==null){runs.push([start,x]);start=null}}
 if(runs.length!==f.original.length)return false;let i=0;const parts=tokens.slice(1).filter(Boolean).map(s=>{const x=runs[i][0];i+=s.length;const end=runs[i-1][1],sl=cols.slice(x,end),y=Math.min(...sl.map(v=>v.top)),bottom=Math.max(...sl.map(v=>v.bottom));return {s,x:f.x+x,y:f.y+y,w:end-x,h:bottom-y+1}});
 return parts;
}
function deriveDate(d,f){const parts=splitDateInk(d,f);if(!parts)return false;
 d.dateParts=parts;for(const [k,ps] of [['year',parts.slice(0,1)],['md',parts.slice(2)]])d.fields.push(prepare({...f,key:k,...union(ps),original:ps.map(p=>p.s).join('')},d));return true
}
let fitToWindow=true;
function resetView(){const v=$('#viewport'),paper=v.querySelector('.paper');if(!paper)return;
 const frame=v.getBoundingClientRect(),r=paper.getBoundingClientRect();
 v.scrollLeft+=r.left+r.width/2-frame.left-v.clientWidth/2;v.scrollTop+=r.top+r.height/2-frame.top-v.clientHeight/2;matchPane(v)}
let zoomAnchor=null;
function anchoredZoom(n,x,y,v=vport){
 fitToWindow=false;
 const vr=v.getBoundingClientRect();const cx=x??vr.left+vr.width/2,cy=y??vr.top+vr.height/2;
 const p=v.querySelector('.paper');if(!p)return;
 const r=p.getBoundingClientRect();
 if(!r.width||!r.height)return;
 const same=zoomAnchor?.paper===p&&zoomAnchor.x===cx&&zoomAnchor.y===cy&&
  Math.abs(zoomAnchor.left-r.left)<.1&&Math.abs(zoomAnchor.top-r.top)<.1&&
  zoomAnchor.width===r.width&&zoomAnchor.height===r.height;
 const sx=same?zoomAnchor.sx:(cx-r.left)/r.width,sy=same?zoomAnchor.sy:(cy-r.top)/r.height;
 if($('.inlineEdit')){vport.focus({preventScroll:true});closeInline()}
 stopRedrawMotion();
 zoom=Math.max(.04,Math.min(8,n));$('#workspace').classList.toggle('pixelZoom',zoom>1);for(const b of all('.board')){b.style.width=doc().w*zoom+'px';b.querySelector('.paper').style.height=doc().h*zoom+'px'}
 const updated=p.getBoundingClientRect();
 v.scrollTo({left:Math.round(v.scrollLeft+updated.left+sx*updated.width-cx),top:Math.round(v.scrollTop+updated.top+sy*updated.height-cy),behavior:'instant'});
 const {left,top,width,height}=p.getBoundingClientRect();
 zoomAnchor=Math.abs(left+sx*width-cx)<=1&&Math.abs(top+sy*height-cy)<=1?{paper:p,x:cx,y:cy,sx,sy,left,top,width,height}:null;
 matchPane(v);
 $('#fit').textContent=Math.round(zoom*100)+'%';all('.rulerX span').forEach((s,i)=>s.textContent=Math.round(i*80/zoom));all('.rulerY span').forEach((s,i)=>s.textContent=Math.round(i*70/zoom))
}
$('#viewport').setAttribute('tabindex','-1');
$('#workspace').addEventListener('wheel',e=>{if(e.target.closest('input,select')&&!e.target.closest('.inlineEdit'))return;e.preventDefault();const delta=(e.deltaY||e.deltaX)*(e.deltaMode===1?16:e.deltaMode===2?400:1);anchoredZoom(zoom*Math.exp(-Math.max(-240,Math.min(240,delta))*.0025),e.clientX,e.clientY,e.target.closest('#originalViewport')||vport)},{passive:false});
vport.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()});
const fitView=()=>{const v=$('#viewport');if(!doc()||!v.clientWidth||!v.clientHeight)return;
 anchoredZoom(Math.min((v.clientWidth-24)*.76/doc().w,(v.clientHeight-24)*.76/doc().h));fitToWindow=true;resetView()};
let fitFrame=0;
new ResizeObserver(()=>{
 cancelAnimationFrame(fitFrame);
 fitFrame=requestAnimationFrame(()=>{if(fitToWindow&&page==='editor')fitView()});
}).observe($('#viewport'));
$('#fit').onclick=fitView;$('#fit').title='适应画布 · ⌘ 0';
$('#keysBtn').onclick=()=>modal('画布快捷键','<dl class="keylist">'+[['缩放至指针','画布上滚轮 / ⌥ 滚轮 / Ctrl 滚轮'],['调整字号 0.5 / 5 px','右侧字号框内滚轮 / ⇧ 滚轮'],['临时抓手','空格＋拖动 / 中键拖动'],['移动文字图层','左键拖动'],['选择已编辑文字的单个字符','⌥＋单击'],['等比变换文字',macKeys?'⌘ T':'Ctrl T'],['水平或垂直移动','拖动图层时按住 ⇧'],['选择 / 抓手','V / H'],['撤销 / 重做','⌘ Z / ⇧ ⌘ Z'],['界面缩放（每档 5%）','⌘ + / ⌘ −'],['适应画布 / 原始倍率','⌘ 0 / ⌘ 1'],['移动字段 1 / 10 px','方向键 / ⇧ 方向键'],['导入 / 粘贴','⌘ O / ⌘ V'],['导出前设置',macKeys?'⌘ + ⌥ + ⇧ + S':'Ctrl + Alt + Shift + S']].map(a=>'<dt>'+a[0]+'</dt><dd>'+a[1]+'</dd>').join('')+'</dl>');
function endSpace(){spaceDown=false;vport.classList.toggle('panning',hand)}
document.addEventListener('keyup',e=>{if(e.code==='Space')endSpace()});window.addEventListener('blur',()=>{endSpace();pointer=null});
document.addEventListener('keydown',e=>{if(!doc()||$('#dlg').open||page!=='editor'||e.isComposing)return;
 const mod=primaryMod(e),k=e.key.toLowerCase();
 if(mod&&k==='t'&&!e.altKey&&!e.shiftKey&&fld()){
  e.preventDefault();if(!e.repeat){toggleTextTransform();vport.focus({preventScroll:true})}return
 }
 if(e.target.closest?.('input,select,textarea,[contenteditable=true]'))return;
 if((k==='escape'||k==='enter')&&transformField===fld()&&transformField){e.preventDefault();transformField=null;paint();return}
 if(mod&&k==='z'){e.preventDefault();stepHistory(e.shiftKey);return}
 if(mod&&['0','1'].includes(k)){e.preventDefault();if(k==='0')fitView();else anchoredZoom(1);return}
 if(e.code==='Space'){e.preventDefault();spaceDown=true;vport.classList.add('panning');return}
 if(mod||e.altKey)return;if(k==='v')$('#selectTool').click();if(k==='h')$('#handTool').click();
 if(['ArrowLeft','ArrowRight'].includes(e.key)&&selectedGlyph&&selectedGlyph.field===fld()&&selectedGlyph.text===fld()?.value&&mode==='edit'){
  const f=fld(),i=selectedGlyph.index,run=scene(doc()).parts.find(p=>p.key===key&&p.g?.glyphRects);
  if(run?.g.glyphRects[i]){
   e.preventDefault();const steps=[...(f.glyphSpacing?.text===f.value?f.glyphSpacing.steps:[])];
   const rect=run.g.glyphRects[i],previous=run.g.glyphRects[i-1];
   const dx=Math.max((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?10:1),previous?previous.x+1-rect.x:-rect.x);
   if(dx){remember(f,'glyphSpacing'+i,true);steps[i]=(steps[i]||0)+dx;f.glyphSpacing={text:f.value,steps};paint()}
   return;
  }
 }
 if(e.key.startsWith('Arrow')&&fld()){e.preventDefault();remember(fld(),'nudge',true);const axis=['ArrowLeft','ArrowRight'].includes(e.key)?'dx':'dy';fld()[axis]+=(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)*(e.shiftKey?10:1);if($('#'+axis))$('#'+axis).value=fld()[axis];paint()}
});
const blobOf=(canvas,type,quality)=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('图片编码失败')),type,quality));
function hasBulkRedraw(d){return d.redrawAll&&(d.fields.length||d.mainText?.length)}
function regionQuality(value){return [0,80,60,40,30,10].includes(value)?value:0}
async function exportBlob(d,now=Date.now(),type=d.mime,report={},quality=100,localQuality=0){
 finishBillDate(d,d.fields.find(f=>f.key==='md'));
 const jpg=type==='image/jpeg';
 const im=await loadImg(d.src),c=makeCanvas(d.w,d.h),t=c.getContext('2d'),layout=scene(d,null,undefined,now);
 report.edits=exportEditCount(d,layout);
 if(jpg){t.fillStyle='#fff';t.fillRect(0,0,d.w,d.h)}
 t.drawImage(im,0,0);paintScene(t,layout);paintAvatar(t,d);paintAiLayers(t,d);
 if(!jpg&&!d.ride)return encodeCropped(c,d,'image/png');
 // Encode the low-quality proof on the original JPEG block grid. Transfer only edited glyph neighborhoods.
 if(!layout.parts.some(p=>p.dirty))return encodeCropped(c,d,jpg?'image/jpeg':'image/png',quality/100);
 const proofQuality=regionQuality(localQuality);
 if(proofQuality===0){report.localJpeg=0;return encodeCropped(c,d,jpg?'image/jpeg':'image/png',quality/100)}
 const proofBlob=await blobOf(c,'image/jpeg',proofQuality/100);let proof=await createImageBitmap(proofBlob);
 // Protect sampled pixels even when a neighbouring redraw's JPEG patch overlaps them.
 const protectedRects=[];
 for(const p of layout.parts){
  if(p.reuse){protectedRects.push(p.excluded&&p.src.badgeBox||p.target);continue}
  for(const r of p.g?.sampled||[])protectedRects.push({x:p.target.x+r.x,y:p.target.y+r.y,w:r.w,h:r.h});
 }
 t.save();
 if(protectedRects.length){
  const mask=makeCanvas(c.width,c.height),m=mask.getContext('2d');
  m.drawImage(proof,0,0);
  for(const r of protectedRects){
   const x=Math.floor(r.x)-1,y=Math.floor(r.y)-1,w=Math.ceil(r.w)+3,h=Math.ceil(r.h)+3;
   m.drawImage(c,x,y,w,h,x,y,w,h);
  }
  proof.close();proof=mask;
 }
 for(const p of layout.parts.filter(p=>p.dirty)){for(const r of [p.src,p.target]){const x=Math.max(0,Math.floor(r.x)-3),y=Math.max(0,Math.floor(r.y)-3),w=Math.min(c.width-x,Math.ceil(r.w)+7),h=Math.min(c.height-y,Math.ceil(r.h)+7);if(w>0&&h>0)t.drawImage(proof,x,y,w,h,x,y,w,h)}}
 t.restore();report.localJpeg=proofQuality;proof.close?.();return encodeCropped(c,d,jpg?'image/jpeg':'image/png',quality/100)
}
const startupTransfer=STARTUP_TRANSFER_RECORD;
let referenceReady;
function restoreTransfer(d){
 for(const f of editableFields(d))if(f.clock)Object.assign(f,clockSource(f,d));
 splitTransferHeading(d);return d;
}
async function boot(){
 await window.loadLocalProductFonts?.();
 registerOppoFonts();
 await refreshExternalTraining();
 if(!await restoreExitWorkspace())selectPage('editor');
 referenceReady=new Promise(resolve=>setTimeout(resolve,32)).then(()=>Promise.all([
  ...samples.map(s=>loadImg(s.src)),document.fonts.load('400 100px glyphOppo'),
  ...faces.filter(f=>!f.weight).map(f=>document.fonts.load('100px '+f.id).catch(()=>{}))
 ])).then(()=>metricStore.clear());
 if(!docs.length&&!localStorage.getItem(dismissedStartupAssetsKey)){
  const files=STARTUP_TRAINING_DATA.map(({name,src})=>{
   const comma=src.indexOf(',');
   const mime=src.slice(5,src.indexOf(';')),body=src.slice(comma+1);
   return new File([Uint8Array.from(atob(body),ch=>ch.charCodeAt(0))],name,{type:mime});
  });
  await importFiles(files,{restoreExampleAnnotations:true});if(docs.length)choose(0);
 }

}
const workspaceBoot=Promise.resolve().then(boot);
workspaceBoot.then(showFirstLaunchReleaseNotes).catch(e=>msg('工作台初始化失败：'+e.message));

function colorFromHex(hex,grayHue=0){
 const [r,g,b]=hex.match(/[\da-f]{2}/gi).map(x=>parseInt(x,16)/255);
 const v=Math.max(r,g,b),d=v-Math.min(r,g,b);
 let h=grayHue;
 if(d){const sector=v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4;h=(sector*60+360)%360}
 return {h,s:v?100*d/v:0,b:100*v};
}
function hexFromHSB({h,s,b}){
 const hue=(h%360+360)%360/60,sector=Math.floor(hue),v=b/100,c=v*s/100;
 const x=c*(1-Math.abs(hue%2-1)),m=v-c;
 const rgb=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][sector];
 return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}
function openColorPicker(f){
 const initial=f.color,initialMode=mode,d=doc();let hsv=colorFromHex(initial),hex=initial,committed=false;
 const channels=[['h','H','色相',360,'°'],['s','S','饱和度',100,'%'],['v','B','亮度',100,'%'],['r','R','红',255,''],['g','G','绿',255,''],['b','B','蓝',255,'']];
 const group=(name,rows)=>'<fieldset class="channels"><legend>'+name+'</legend>'+rows.map(([id,sym,title,max,unit])=>'<label><span>'+sym+'</span><input id="cp-'+id+'" aria-label="'+title+'" type="number" min="0" max="'+max+'" step="1"><small>'+unit+'</small></label>').join('')+'</fieldset>';
 modal('拾色器（文字颜色）','<div class="pickergrid"><div class="pickvisual"><div id="svPlane" tabindex="0" role="group" aria-label="饱和度与亮度，使用方向键调整"><i></i></div><div id="hueRail" role="slider" tabindex="0" aria-label="色相" aria-valuemin="0" aria-valuemax="360"><i></i></div></div><div class="pickvalues"><div class="pickchips"><div><span id="newChip"></span><small>新的</small></div><div><span id="oldChip"></span><small>当前</small></div></div>'+group('HSB',channels.slice(0,3))+group('RGB',channels.slice(3))+'<label class="pickhex">HEX <input id="cp-hex" aria-label="十六进制颜色" maxlength="7" spellcheck="false" autocomplete="off"></label></div></div><div class="dialogfoot"><button class="border" id="pickSource">从原图取色</button><button class="border" id="cancelColor">取消</button><button class="primary" id="useColor">确定</button></div>');
 const dlg=$('#dlg');dlg.classList.add('pickerDialog');
 $('#pickSource').closest('.dialogfoot').insertAdjacentHTML('beforebegin','<section id="sourceSampler" hidden><div class="sampleHead"><label for="sampleScope">点选原图像素</label><select id="sampleScope"><option value="field">当前字段</option><option value="all">整张截图</option></select></div><div class="samplePreview"><canvas id="samplePixels" aria-label="原图取色区域"></canvas></div><p id="sampleResult" aria-live="polite">点击笔画取色，接近设计值的中性灰会自动校正。</p></section>');
 $('#pickSource').onclick=()=>{if(!$('#sourceSampler').hidden){$('#sourceSampler').hidden=true;return}
  sampleOriginal(d,f,value=>{hex=value;hsv=colorFromHex(hex);refresh()});
 };$('#oldChip').style.background=initial;
 function refresh(source=null){
  const rgb=hex.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16));
  const vals=[hsv.h,hsv.s,hsv.b,...rgb];
  channels.forEach(([id],i)=>{const n=$('#cp-'+id);if(n!==source)n.value=Math.round(vals[i]);n.removeAttribute('aria-invalid')});
  if(source!==$('#cp-hex'))$('#cp-hex').value=hex.toUpperCase();
  $('#cp-hex').removeAttribute('aria-invalid');$('#useColor').disabled=false;
  const plane=$('#svPlane'),rail=$('#hueRail');plane.style.setProperty('--h',hsv.h);
  plane.firstElementChild.style.left=hsv.s+'%';plane.firstElementChild.style.top=(100-hsv.b)+'%';
  rail.firstElementChild.style.top=(100-100*hsv.h/360)+'%';rail.setAttribute('aria-valuenow',Math.round(hsv.h));
  $('#newChip').style.background=hex;
  f.color=hex;paint();
 }
 function invalid(el){el.setAttribute('aria-invalid','true');$('#useColor').disabled=true}
 function setHSV(source){$('#sampleResult').textContent='';hex=hexFromHSB(hsv);refresh(source)}
 for(const [id,,,max] of channels){
  const input=$('#cp-'+id);input.oninput=()=>{
   const n=input.valueAsNumber;$('#sampleResult').textContent='';
   if(!Number.isInteger(n)||n<0||n>max){invalid(input);return}
   if(['h','s','v'].includes(id)){hsv[id==='v'?'b':id]=n;setHSV(input)}
   else{const rgb=hex.match(/[\da-f]{2}/gi);rgb[['r','g','b'].indexOf(id)]=n.toString(16).padStart(2,'0');hex='#'+rgb.join('');hsv=colorFromHex(hex,hsv.h);refresh(input)}
  };
 }
 $('#cp-hex').oninput=e=>{$('#sampleResult').textContent='';const text=e.target.value.trim().replace(/^#/,'');if(!/^[\da-f]{6}$/i.test(text)){invalid(e.target);return}
  hex='#'+text.toLowerCase();hsv=colorFromHex(hex,hsv.h);refresh(e.target)};
 const limit=(n,min,max)=>Math.max(min,Math.min(max,n));
 function drag(el,move){const update=e=>{const r=el.getBoundingClientRect();move(limit((e.clientX-r.left)/r.width,0,1),limit((e.clientY-r.top)/r.height,0,1));setHSV()};
  el.onpointerdown=e=>{if(e.button!==0)return;el.focus();el.setPointerCapture(e.pointerId);update(e)};
  el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))update(e)};
  el.onpointerup=e=>{if(el.hasPointerCapture(e.pointerId)){update(e);el.releasePointerCapture(e.pointerId)}};
 }
 drag($('#svPlane'),(x,y)=>{hsv.s=100*x;hsv.b=100*(1-y)});
 drag($('#hueRail'),(_,y)=>{hsv.h=360*(1-y)});
 for(const el of [$('#svPlane'),$('#hueRail')])el.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();
  const delta=(e.shiftKey?10:1)*(['ArrowRight','ArrowUp'].includes(e.key)?1:-1);
  if(el.id==='hueRail')hsv.h=limit(hsv.h+delta,0,360);
  else if(['ArrowLeft','ArrowRight'].includes(e.key))hsv.s=limit(hsv.s+delta,0,100);
  else hsv.b=limit(hsv.b+delta,0,100);
  setHSV();
 };
 $('#cancelColor').onclick=()=>dlg.close();
 $('#useColor').onclick=()=>{f.color=initial;if(hex.toLowerCase()!==initial.toLowerCase())remember(f,'color');f.color=hex;committed=true;dlg.close()};
 dlg.addEventListener('close',()=>{dlg.classList.remove('pickerDialog');if(!committed)f.color=initial;
  if(doc()===d&&fld()===f){mode=initialMode;showInspector();paint();$('#color')?.focus({preventScroll:true})}
 },{once:true});
 refresh();$('#svPlane').focus();
}

const viewThemes={black:'装逼黑',gray:'高级灰',light:'浅色'};
const themeCycle={gray:'light',light:'black',black:'gray'};
const viewStorage='glyphdesk.view.v1';
const viewPrefs={theme:document.body.dataset.theme||'gray',dots:true,rulers:true};
try{
 const saved=JSON.parse(localStorage.getItem(viewStorage)||'{}');

 for(const key of ['dots','rulers'])if(typeof saved[key]==='boolean')viewPrefs[key]=saved[key];
}catch{}
function applyViewPrefs(save){
 if(!Object.hasOwn(viewThemes,viewPrefs.theme))viewPrefs.theme='gray';
 $('#homeTheme').value=viewPrefs.theme;
 const next=viewThemes[themeCycle[viewPrefs.theme]];
 $('#quickTheme').title=$('#quickTheme').ariaLabel='切换到'+next+'主题';
 document.documentElement.dataset.theme=document.body.dataset.theme=viewPrefs.theme;
 document.dispatchEvent(new Event('viewthemechange'));
 window.desktopFiles?.rememberTheme?.(viewPrefs.theme);
 document.body.classList.toggle('no-dots',!viewPrefs.dots);
 document.body.classList.toggle('no-rulers',!viewPrefs.rulers);
 for(const radio of all('input[name="surfaceTheme"]'))radio.checked=radio.value===viewPrefs.theme;
 $('#dotToggle').checked=viewPrefs.dots;$('#rulerToggle').checked=viewPrefs.rulers;
 if(save){try{localStorage.setItem(viewStorage,JSON.stringify(viewPrefs))}catch{}}
}
$('#themeChoices').innerHTML=Object.entries(viewThemes).map(([id,name])=>
 '<label><input type="radio" name="surfaceTheme" value="'+id+'"><i class="themeChip '+id+'"></i><span>'+name+'</span></label>').join('');
for(const radio of all('input[name="surfaceTheme"]'))radio.onchange=()=>{viewPrefs.theme=radio.value;applyViewPrefs(true)};
$('#quickTheme').onclick=()=>{
 viewPrefs.theme=themeCycle[viewPrefs.theme];
 applyViewPrefs(true);
};
for(const [quick,regular] of [['quickModels','modelSettings'],['quickKeys','keysBtn']]){
 $('#'+quick).onclick=()=>{$('#viewMenu').open=false;$('#'+regular).click()};
}
$('#dotToggle').onchange=e=>{viewPrefs.dots=e.target.checked;applyViewPrefs(true)};
$('#rulerToggle').onchange=e=>{viewPrefs.rulers=e.target.checked;applyViewPrefs(true)};
applyViewPrefs(false);
document.addEventListener('pointerdown',e=>{if(!$('#viewMenu').contains(e.target))$('#viewMenu').open=false});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#viewMenu').open){$('#viewMenu').open=false;$('#viewMenu summary').focus()}});
applyViewPrefs(false);

let installedFontList,fontCatalogRequest;
async function localFontCatalog(){
 if(!installedFontList){
  fontCatalogRequest??=(window.desktopFiles?.systemFonts?desktopFiles.systemFonts():window.queryLocalFonts()).then(fonts=>fonts.sort((a,b)=>a.fullName.localeCompare(b.fullName))).finally(()=>{fontCatalogRequest=null});
  installedFontList=await fontCatalogRequest;
 }
 return installedFontList;
}
function localFontId(f){return faces.find(a=>a.localIdentity===f.postscriptName)?.id||'userFace'+Array.from(f.postscriptName,ch=>ch.codePointAt(0).toString(16)).join('_')}
async function registerLocalFont(f){
 const id=localFontId(f);if(faces.some(a=>a.id===id))return id;
 let loadedFile=false;
 if(typeof registerInstalledFace==='function'&&window.desktopFiles?.systemFontBytes){
  try{await registerInstalledFace(id,[...new Set([f.fullName,f.postscriptName])]);loadedFile=true}catch{}
 }
 if(!loadedFile){
  const font=new FontFace(id,'local('+JSON.stringify(f.postscriptName)+')');await font.load();document.fonts.add(font);
 }
 if(!faces.some(a=>a.id===id)){faces.push({id,family:f.family,style:f.style,app:'本地',file:f.fullName,localIdentity:f.postscriptName})}
 return id;
}
async function pickLocalFont(field,commit){
 modal('选择本地字体','<label class="control">搜索已安装字体<input id="localSearch" type="search" placeholder="字体名称或字重"></label><select size="9" id="installedFonts" aria-label="已安装字体"></select><p class="hint" id="fontFeedback">正在读取本机字体…</p><div class="dialogfoot"><label class="border">打开字体文件<input hidden id="fontFile" type="file" accept=".ttf,.otf,.woff,.woff2"></label><button class="primary" id="useLocal" disabled>应用字体</button></div>');
 const list=$('#installedFonts'),note=$('#fontFeedback'),use=$('#useLocal'),search=$('#localSearch');
 async function apply(name,source,style,identity){
  try{
   let entry=faces.find(f=>f.localIdentity===identity&&identity);
   if(!entry){
    const id='userFace'+crypto.randomUUID().replaceAll('-','');
    const face=new FontFace(id,source);await face.load();document.fonts.add(face);
    if(typeof localFaceFiles!=='undefined'){localFaceFiles.add(id);localRenderChecks.clear()}
    entry={id,family:name,style,app:'本地',file:name,localIdentity:identity};faces.push(entry);
   }
   if(!list.isConnected||!$('#dlg').open||fld()!==field)return;
   $('#dlg').close();commit(entry.id);
  }catch{note.textContent='字体加载失败，可尝试打开 TTF 或 OTF 文件。'}
 }
 $('#fontFile').onchange=async e=>{const file=e.target.files[0];if(file)await apply(file.name,await file.arrayBuffer(),'本地文件',null)};
 use.onclick=async()=>{
  const f=installedFontList[Number(list.value)];if(!f)return;
  try{
   const id=await registerLocalFont(f);
   if(list.isConnected&&$('#dlg').open&&fld()===field){$('#dlg').close();commit(id)}
  }catch{note.textContent='字体加载失败，可尝试打开 TTF 或 OTF 文件。'}
 };
 try{
  await localFontCatalog();
  function filter(){
   const rank=fontSearch(search.value);
   const matches=installedFontList.map((font,index)=>({font,index,rank:rank(font)}))
    .filter(match=>match.rank>=0).sort((a,b)=>a.rank-b.rank);
   list.replaceChildren(...matches.map(({font,index})=>new Option(font.fullName,String(index))));
   list.selectedIndex=list.length?0:-1;use.disabled=!list.length;note.textContent=list.length+' 款字体';
  }
  search.oninput=filter;filter();
 }catch{note.textContent='未能读取已安装字体，可直接打开本机字体文件。'}
}

const canvasGuides=new WeakMap();
function renderCanvasGuides(d){
 const paper=$('#boardRow .paper');
 if(!paper)return;
 paper.querySelectorAll('.canvasGuide').forEach(line=>line.remove());
 for(const guide of canvasGuides.get(d)||[]){
  const line=document.createElement('div');
  line.className='canvasGuide canvasGuide-'+guide.axis;
  line.style[guide.axis==='x'?'left':'top']=pct(guide.value,guide.axis==='x'?d.w:d.h);
  line.title='拖动参考线，双击移除';
  line.onpointerdown=event=>dragCanvasGuide(event,guide);
  line.ondblclick=()=>{
   canvasGuides.set(d,canvasGuides.get(d).filter(item=>item!==guide));
   renderCanvasGuides(d);
  };
  paper.append(line);
 }
}
function dragCanvasGuide(event,guide){
 const d=doc(),paper=$('#boardRow .paper');
 if(event.button!==0||!d||!paper)return;
 event.preventDefault();
 event.stopPropagation();
 let guides=canvasGuides.get(d);
 if(!guides){guides=[];canvasGuides.set(d,guides)}
 const existing=guides.includes(guide);
 const original=guide.value;
 function place(e){
  if(e.pointerId!==event.pointerId||doc()!==d)return;
  const bounds=paper.getBoundingClientRect(),vertical=guide.axis==='x';
  const point=vertical?(e.clientX-bounds.left)*d.w/bounds.width:(e.clientY-bounds.top)*d.h/bounds.height;
  if(!existing&&!guides.includes(guide))guides.push(guide);
  guide.value=Math.max(0,Math.min(vertical?d.w:d.h,point));
  renderCanvasGuides(d);
 }
 function finish(e){
  if(e.pointerId!==event.pointerId)return;
  if(e.type==='pointercancel'){
   if(existing)guide.value=original;
   else canvasGuides.set(d,guides.filter(item=>item!==guide));
   if(doc()===d)renderCanvasGuides(d);
  }
  window.removeEventListener('pointermove',place);
  window.removeEventListener('pointerup',finish);
  window.removeEventListener('pointercancel',finish);
 }
 window.addEventListener('pointermove',place);
 window.addEventListener('pointerup',finish);
 window.addEventListener('pointercancel',finish);
}
$('.rulerX').onpointerdown=event=>dragCanvasGuide(event,{axis:'y'});
$('.rulerY').onpointerdown=event=>dragCanvasGuide(event,{axis:'x'});
