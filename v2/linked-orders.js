const orderKeys=['order','merchantOrder'];
const fullPaymentKey='receiptPaymentDateTime';
const linkedKeys=['year','md','time',fullPaymentKey,...orderKeys];
function fullPaymentParts(value){
 return /^(\d{4})([-–—])(\d{2})([-–—])(\d{2})(\s+)((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)$/.exec(value||'');
}
const paymentEditorParts=[
 ['年','Year',4],['月','Month',2],['日','Day',2],
 ['时','Hour',2],['分','Minute',2],['秒','Second',2],
];
function hasPaymentEditor(f){return (f.key===fullPaymentKey||f.stableNumericRow)&&Boolean(fullPaymentParts(f.original))}
function paymentEditorValues(value){
 const m=fullPaymentParts(value);
 return m?[m[1],m[3],m[5],...m[7].split(':')]:null;
}
function paymentEditor(f,scope){
 const values=paymentEditorValues(f.value)||paymentEditorValues(f.original);
 const group=(start,label)=>'<div class="paymentParts" role="group" aria-label="'+label+'">'+
  paymentEditorParts.slice(start,start+3).map(([unit,name,limit],i)=>{
   const id=scope+'Payment'+name;
   return '<label for="'+id+'">'+unit+'<input id="'+id+'" data-payment-part="'+(start+i)+'" inputmode="numeric" maxlength="'+limit+'" value="'+esc(values[start+i])+'"></label>';
  }).join('')+'</div>';
 return '<div class="paymentEditor" data-payment-editor="'+scope+'">'+group(0,'支付日期')+group(3,'支付时分秒')+'</div>';
}
function syncPaymentEdit(f,skip=''){
 const values=paymentEditorValues(f.value)||paymentEditorValues(f.original);
 for(const editor of all('[data-payment-editor]')){
  if(editor.dataset.paymentEditor===skip)continue;
  for(const input of editor.querySelectorAll('[data-payment-part]')){
   input.value=values[Number(input.dataset.paymentPart)];
   input.removeAttribute('aria-invalid');
  }
 }
}
function bindPaymentEditor(root,f){
 const editor=root.querySelector('[data-payment-editor]');
 const inputs=[...editor.querySelectorAll('[data-payment-part]')];
 const scope=editor.dataset.paymentEditor;
 const source=fullPaymentParts(f.original);
 const apply=(pad,input)=>{
  const values=inputs.map((control,i)=>pad&&i>0&&control.value?control.value.padStart(2,'0'):control.value);
  const [year,month,day,hour,minute,second]=values;
  const full=year+source[2]+month+source[4]+day+source[6]+hour+':'+minute+':'+second;
  if(!isValid({...f,value:full})){
   if(input&&input.value.length===input.maxLength)input.setAttribute('aria-invalid','true');
   return;
  }
  for(const el of inputs)el.removeAttribute('aria-invalid');
  if(full!==f.value)setValue(full,scope);
  if(pad)syncPaymentEdit(f);
 };
 for(const input of inputs){
  input.onfocus=()=>input.select();
  input.oninput=e=>{
   if(e.isComposing)return;
   input.value=input.value.normalize('NFKC').replace(/\D/g,'').slice(0,input.maxLength);
   input.removeAttribute('aria-invalid');
   apply(false,input);
  };
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)apply(true,input)};
 }
 const finish=()=>{apply(true);syncPaymentEdit(f)};
 editor.onfocusout=e=>{if(!editor.contains(e.relatedTarget))finish()};
 return finish;
}
function validDay(s){
 if(!/^\d{8}$/.test(s))return false;
 const y=+s.slice(0,4),m=+s.slice(4,6),d=+s.slice(6);
 return y>=1000&&m>=1&&m<=12&&d>=1&&d<=new Date(y,m,0).getDate();
}
function paymentDigits(d,prop){
 const full=findField(d,fullPaymentKey);
 if(full){
  const parts=fullPaymentParts(full[prop]);
  const date=parts?parts[1]+parts[3]+parts[5]:'';
  return {date:validDay(date)?date:'',clock:parts?parts[7].replaceAll(':',''):''};
 }
 const y=findField(d,'year')?.[prop],md=findField(d,'md')?.[prop].match(/^(\d{1,2})(?:月|-)(\d{1,2})日?$/);
 const date=md?y+md[1].padStart(2,'0')+md[2].padStart(2,'0'):'';
 const time=findField(d,'time')?.[prop]||'';
 return {date:validDay(date)?date:'',clock:/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time)?time.replaceAll(':',''):''};
}
// Require an unambiguous match to the payment date in the original identifier.
function orderPattern(d,f){
 const {date,clock}=paymentDigits(d,'original'),i=f.original.indexOf(date);
 if(!date||i<0||f.original.lastIndexOf(date)!==i)return null;
 return {i,len:clock&&f.original.slice(i+8,i+14)===clock?14:8};
}
function locateOrder(d,f,p,previousDate){
 if(!p)return -1;
 if(previousDate){const i=f.value.indexOf(previousDate);if(i>=0&&f.value.lastIndexOf(previousDate)===i)return i}
 if(f.value.length===f.original.length||!p.i||f.value.startsWith(f.original.slice(0,p.i)))return p.i;
 return -1;
}
function syncLinkedOrders(d,source,previous){
 if(!linkedKeys.includes(source.key)||d.linkOrders===false)return;
 const orders=editableFields(d).filter(f=>orderKeys.includes(f.key)||f.linkedProductCode);
 if(orderKeys.includes(source.key)){
  const p=orderPattern(d,source),at=locateOrder(d,source,p,previous.date);
  if(at<0||!isValid(source,d))return;
  const encoded=source.value.slice(at,at+p.len),day=encoded.slice(0,8),clock=encoded.slice(8);
  if(!validDay(day)||p.len===14&&!/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(clock))return;
  const full=findField(d,fullPaymentKey);
  if(full){
   const parts=fullPaymentParts(full.value);
   if(!parts)return;
   if(day!==previous.date||clock&&clock!==previous.clock){
    full.value=day.slice(0,4)+parts[2]+day.slice(4,6)+parts[4]+day.slice(6)+parts[6]+(clock?clock.match(/../g).join(':'):parts[7]);
   }
  }else if(day!==previous.date){
   findField(d,'year').value=day.slice(0,4);
   const md=findField(d,'md'),m=day.slice(4,6),dd=day.slice(6),wx=d.app==='微信';
   md.value=md.original.includes('月')?(wx&&!paddedMonth(d)?+m:m)+'月'+(wx&&!usesPaddedDay(d)?+dd:dd)+'日':m+'-'+dd;
  }
  if(!full&&clock&&clock!==previous.clock)findField(d,'time').value=clock.match(/../g).join(':');
 }
 const current=paymentDigits(d,'value');
 for(const f of orders){
  if(f===source)continue;
  const p=orderPattern(d,f),at=locateOrder(d,f,p,previous.date);if(at<0)continue;
  const day=f.value.slice(at,at+8);
  if(!validDay(day)||!/^\d+$/.test(f.value.slice(at,at+p.len))||f.value.length<at+p.len)continue;
  const nextDay=current.date||day,clock=p.len===14?(current.clock||f.value.slice(at+8,at+14)):'';
  f.value=f.value.slice(0,at)+nextDay+clock+f.value.slice(at+p.len);
 }
}
function linkedValues(d){return Object.fromEntries(editableFields(d).filter(f=>linkedKeys.includes(f.key)||f.linkedProductCode).map(f=>[f.key,f.value]))}
function randomClockPart(f,slot){
 const parts=normalTime(f.value).split(':');
 if(parts.length!==f.original.split(':').length||slot>=parts.length){msg('请先按 时:分:秒 输入时间');return}
 const old=parts[slot],prior=/^[0-5]?\d$/.test(old)?Number(old):-1;
 let next=Math.floor(Math.random()*(prior<0?60:59));
 if(prior>=0&&next>=prior)next++;
 parts[slot]=String(next).padStart(2,'0');
 setValue(parts.join(':'),'',slot===1?'randomMinute':'randomSecond');
}
function coverageRow(f){
 const title=esc(fieldLabel(f.key));
 return '<div class="coverageRow"><span>'+title+'</span><span class="coverageValue" data-read="'+f.key+'">'+esc(f.value)+'</span><button class="rowEdit" data-edit="'+f.key+'" aria-label="编辑'+title+'" title="编辑'+title+'">✎</button>'+resetTextButton(f)+'<button type="button" class="redrawSwitch" role="switch" data-bulk-field="'+esc(f.key)+'" aria-label="'+title+'参与全部重绘" title="参与全部重绘" aria-checked="'+(f.bulkRedraw!==false)+'"><i></i></button></div>';
}
function refreshCoverage(){
 for(const button of all('[data-reset]')){
  const edited=textEdited(findField(doc(),button.dataset.reset));
  if(button.closest('.replacementBox'))button.disabled=!edited;
  else button.hidden=!edited;
 }
 for(const read of all('.coverageValue')){const f=findField(doc(),read.dataset.read);if(f&&!read.querySelector('input'))read.textContent=f.value}
 const active=$('#rowValue');if(active&&document.activeElement!==active&&fld())active.value=fld().value;
}
function bindCoverage(d){
 const details=$('.coverage');details.open=Boolean(d.coverageOpen);
 details.ontoggle=()=>{if(details.isConnected)d.coverageOpen=details.open};
 for(const toggle of details.querySelectorAll('[data-bulk-field]'))toggle.onclick=()=>{
  const field=findField(d,toggle.dataset.bulkField);
  field.bulkRedraw=field.bulkRedraw===false;
  toggle.setAttribute('aria-checked',String(field.bulkRedraw));
  queueRecent(d);paint();
 };
 for(const btn of details.querySelectorAll('[data-edit]'))btn.onclick=()=>{
  key=btn.dataset.edit;mode='edit';d.coverageOpen=true;const scroll=$('#inspector').scrollTop;
  render();const read=$('.coverageValue[data-read="'+key+'"]'),f=fld();
  if(hasPaymentEditor(f)||f.paragraphText){
   const input=$(f.paragraphText?'#val':'#sidePaymentYear');
   input.scrollIntoView({block:'nearest'});
   input.focus({preventScroll:true});reveal();
   return;
  }
  const input=document.createElement('input');
  input.id='rowValue';input.value=f.value;input.setAttribute('aria-label','编辑'+fieldLabel(key));input.style.fontFamily=fontFamily(f);input.style.fontWeight=fontWeight(f.font);read.replaceChildren(input);
  const finish=()=>{if(!input.isConnected)return;finishAmount(d,f);finishBillDate(d,f);read.textContent=f.value;refreshCoverage()};
  input.oninput=()=>{if(f.key==='md')f.dateTyped=true;setValue(input.value)};
  input.onblur=finish;
  input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();input.blur()}};
  $('#inspector').scrollTop=scroll;input.focus({preventScroll:true});input.select();reveal();
 };
}

function receiptDatePeer(d,field){
 if(d.layout!=='转账已收款'||!/^(sent|received)(Year|Month|Day)$/.test(field.key))return;
 return findField(d,field.key.startsWith('sent')?'received'+field.key.slice(4):'sent'+field.key.slice(8));
}
function alipayDescriptionDateLink(d,source){
 const date=findField(d,'receiptPaymentDate'),description=findField(d,'itemContinuation');
 if(d.app!=='支付宝'||!date||!description||source!==date&&source!==description)return;
 const offset=description.paymentDateOffset;
 const format=/^(\d{4})([-–])(\d{2})([-–])(\d{2})$/;
 const original=format.exec(date.original);
 if(!Number.isInteger(offset)||offset<0||!original||
   description.original.slice(offset,offset+6)!==original[1].slice(2)+original[3]+original[5])return;
 return {date,description,offset,format,original};
}
function syncAlipayDescriptionDate(d,source){
 const link=alipayDescriptionDateLink(d,source);
 if(!link)return;
 const {date,description,offset,format,original}=link;
 const end=offset+6;
 const prefix=description.original.slice(0,offset);
 const value=description.value;
 if(!value.startsWith(prefix)||!/^\d{7,}$/.test(value.slice(offset)))return;
 if(source===date){
  const current=format.exec(date.value);
  if(!current||current[1].slice(0,2)!==original[1].slice(0,2)||!validDay(current[1]+current[3]+current[5]))return;
  description.value=value.slice(0,offset)+current[1].slice(2)+current[3]+current[5]+value.slice(end);
  return;
 }
 const digits=original[1].slice(0,2)+value.slice(offset,end);
 if(validDay(digits))date.value=digits.slice(0,4)+original[2]+digits.slice(4,6)+original[4]+digits.slice(6);
}
function syncReceiptDates(d,source){
 syncAlipayDescriptionDate(d,source);
 const peer=receiptDatePeer(d,source);
 if(!peer)return;
 const prefix=source.key.startsWith('sent')?'sent':'received';
 const fields=['Year','Month','Day'].map(part=>findField(d,prefix+part));
 if(fields.some(f=>!f))return;
 const [year,month,day]=fields.map(f=>f.value);
 if(!/^\d{4}$/.test(year)||!/^\d{1,2}$/.test(month)||!/^\d{1,2}$/.test(day)||
   !validDay(year+month.padStart(2,'0')+day.padStart(2,'0')))return;
 for(const field of fields){
  const target=receiptDatePeer(d,field);
  if(target)target.value=field.value.padStart(target.original.length,'0');
 }
}
