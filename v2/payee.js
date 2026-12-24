// Source roles and original recipient names determine which fields belong together.
const descriptionStart=/^(?:扫二维码付款|扫码付款|二维码付款|付款|转账)/;
function splitDescription(text){
 const m=/^(.*?)([-－‐‑‒–—―−])([ \t　]*(?:转给|给|至)[ \t　]*)([\s\S]*)$/u.exec(text);
 return m?{prefix:m[1],dash:m[2],lead:m[3],name:m[4]}:null;
}
function originalDescription(f){
 return f&&f.key.startsWith('body')&&descriptionStart.test(f.original)?splitDescription(f.original):null;
}
function originalPayee(f){
 const desc=originalDescription(f);if(desc)return desc.name;
 return f&&/^(?:商[户家](?:名称|全称)|收款[方人](?:名称|全称)?)$/.test(f.role||'')?f.original:null;
}
function payeeGroup(d,f){
 const original=originalPayee(f)?.trim();return original?(d.mainText||[]).filter(g=>originalPayee(g)?.trim()===original):[];
}
function amountPairFields(d,f){
 return [findField(d,f.amountPair),findField(d,f.amountPair+'Unit')];
}
function pairEditor(f,inline=false){
 const pair=amountPairFields(doc(),f),id=inline?'inlineValue':'val';
 return '<div class="pairedAmount"><label>全文<input data-full-amount aria-label="全文" value="'+esc(pair.map(p=>p.value).join(''))+'"></label><div class="unitParts">'+pair.map((p,i)=>'<label>'+(i?'单位':'数值')+'<input data-amount-piece="'+i+'" '+(p===f?'id="'+id+'" ':'')+'aria-label="'+(i?'单位':'数值')+'" value="'+esc(p.value)+'"></label>').join('')+'</div></div>';
}
function bindPairEditor(root,f){
 const pair=amountPairFields(doc(),f);
 root.querySelector('.pairedAmount').oninput=e=>{
  const values=pair.map(p=>p.value);
  if(e.target.hasAttribute('data-full-amount')){
   const m=/^([+−-]?[\d,.]*)([\s\S]*)$/.exec(e.target.value);
   values.splice(0,2,m[1],m[2]);
  }else values[Number(e.target.dataset.amountPiece)]=e.target.value;
  const i=f.pairUnit?1:0;
  if(pair[1-i].value!==values[1-i]){
   remember(f,'text',true);pair[1-i].value=values[1-i];
  }
  setValue(values[i]);
 };
}
function syncPairEditors(f){
 const pair=amountPairFields(doc(),f),values=pair.map(p=>p.value);
 for(const input of all('.pairedAmount input')){
  const val=input.hasAttribute('data-full-amount')?values.join(''):values[Number(input.dataset.amountPiece)];
  if(input.value!==val)input.value=val;
 }
}
function companionValues(d,f){
 const dateLink=alipayDescriptionDateLink(d,f);
 if(dateLink){
  const peer=f===dateLink.date?dateLink.description:dateLink.date;
  return {[peer.key]:peer.value};
 }
 if(receiptDatePeer(d,f))return Object.fromEntries(d.fields.filter(field=>field!==f&&receiptDatePeer(d,field)).map(field=>[field.key,field.value]));
 if(f.amountPair)return Object.fromEntries(amountPairFields(d,f).map(p=>[p.key,p.value]));
 if(linkedKeys.includes(f.key))return linkedValues(d);
 const group=payeeGroup(d,f);return group.length>1?Object.fromEntries(group.map(g=>[g.key,g.value])):null;
}
function syncPayee(d,f){
 const parts=originalDescription(f)?splitDescription(f.value):null;
 if(originalDescription(f)&&!parts)return;
 for(const g of payeeGroup(d,f)){
  if(g===f)continue;
  const name=parts?parts.name:f.value;
  if(!originalDescription(g)){g.value=name;continue}
  const current=splitDescription(g.value);
  if(current)g.value=current.prefix+current.dash+current.lead+name;
 }
}
function textEdited(f){return f&&(f.original!==f.value||f.key==='statusClock'&&f.statusMode&&f.statusMode!=='custom')}
function resetTextButton(f,inInput=false){
 const title='重置'+fieldLabel(f.key)+'文案';
 return '<button type="button" class="resetText" data-reset="'+f.key+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" '+(inInput?(textEdited(f)?'':'disabled'):(textEdited(f)?'':'hidden'))+'><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></svg></button>';
}
function paragraphEditor(f,id,readonly=false){
 return '<textarea class="paragraphEditor" id="'+id+'" rows="'+f.wrappedRows.length+'" aria-label="'+(readonly?'原图段落':'编辑'+esc(f.role))+'" '+(readonly?'readonly':'maxlength="240"')+'>'+esc(paragraphValue(f,readonly?f.original:f.value))+'</textarea>';
}
function bindParagraphEditor(input,f){
 input.oninput=()=>{const text=input.value;setValue(text===paragraphValue(f,f.original)?f.original:text)};
}
function replacementControl(f){
 if(f.amountPair)return pairEditor(f)+resetTextButton(f,true);
 const limit={merchantOrder:128,order:64}[f.key]||(f.key.startsWith('body')||f.textAlign?.startsWith('justify-')||/正文/.test(f.role||'')?2048:Math.max(42,f.original.length));
 const payment=hasPaymentEditor(f);
 const input=f.paragraphText?paragraphEditor(f,'val'):payment?paymentEditor(f,'side'):(f.clock||f.key==='time')?clockInputs(f,'side'):f.key==='md'?monthInputs(f,'side'):
  '<input id="val" class="value" maxlength="'+limit+'" value="'+esc(f.value)+'">';
 const segmented=payment||f.key==='md'||(f.clock&&(!f.statusMode||f.statusMode==='custom'));
 return '<div class="control"><label for="'+(payment?'sidePaymentYear':segmented?(f.key==='md'?'sideMonth':'sideHour'):'val')+'">替换为</label>'+
  '<div class="replacementBox'+(segmented?' segmented':'')+'">'+input+resetTextButton(f,true)+'</div>'+(f.paragraphText?(f.paragraphText.keepSourceLines||f.wrappedRows.some(r=>/[*＊]{2,}/.test(r.original))?'<p class="hint">请保留原有换行和每行的遮罩星号。</p>':'<p class="hint">可手动换行，超出原有行数时末行显示省略号。</p>'):'')+'</div>';
}
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-reset]');if(!button)return;
 const d=doc(),f=findField(d,button.dataset.reset);if(!textEdited(f))return;
 const previous=paymentDigits(d,'value');
 remember(f,'resetText');f.value=f.original;
 if(f.key==='statusClock')f.statusMode='custom';
 syncPayee(d,f);syncLinkedOrders(d,f,previous);syncReceiptDates(d,f);
 if(f===fld())mode='edit';
 render();msg('已恢复原图文案');
});
function descriptionControls(f){
 const src=originalDescription(f);if(!src)return '';
 const v=splitDescription(f.value)||src;
 const measured=descriptionInk(doc(),f,src)?.[1];
 const sourceLabel=measured?(measured.w/f.basePx<.6?'原图短横':'原图长横'):'原图';
 const choices=[...new Set([src.dash,v.dash,'-','－','—','–'])];
 return '<div class="descParts" role="group" aria-label="分段编辑付款说明">'+
 label('付款文案','<input data-piece="prefix" value="'+esc(v.prefix)+'">')+
 label('分隔符','<select data-piece="dash">'+choices.map(s=>option(s,s+(s===src.dash?' '+sourceLabel:''),v.dash)).join('')+'</select>')+
 label('收款方','<div class="descName"><span>'+esc(v.lead)+'</span><input data-piece="name" value="'+esc(v.name)+'"></div>')+'</div>';
}
function bindDescription(root,f){
 const group=root.querySelector('.descParts');if(!group)return;
 for(const input of group.querySelectorAll('[data-piece]')){
  const edit=()=>{const p=splitDescription(f.value);if(!p)return;p[input.dataset.piece]=input.value;setValue(p.prefix+p.dash+p.lead+p.name)};
  if(input.tagName==='SELECT')input.onchange=edit;else input.oninput=edit;
 }
 syncDescriptionInputs(f);
}
function syncDescriptionInputs(f){
 if(!originalDescription(f))return;
 const p=splitDescription(f.value);
 for(const input of all('.descParts [data-piece]')){
  input.disabled=!p;if(!p)continue;
  const v=p[input.dataset.piece];
  if(input.tagName==='SELECT'&&![...input.options].some(o=>o.value===v))input.add(new Option(v,v));
  if(input.value!==v)input.value=v;
  if(input.dataset.piece==='name')input.previousElementSibling.textContent=p.lead;
 }
}
// Locate the horizontal stroke near the measured boundary of the Chinese prefix.
const descriptionGeometry=new WeakMap();
function descriptionInk(d,f,orig){
 if(descriptionGeometry.has(f))return descriptionGeometry.get(f);
 const im=loadedImages.get(d.src);if(!im)return null;
 const canvas=makeCanvas(f.w,f.h),t=canvas.getContext('2d');t.drawImage(im,-f.x,-f.y);
 const rgb=t.getImageData(0,0,f.w,f.h).data,bg=parseInt(f.bg.slice(3,5),16),fg=parseInt(f.refColor.slice(3,5),16);
 const runs=[];
 for(let x=0;x<f.w;x++){
  let top=f.h,end=0;
  for(let y=0;y<f.h;y++)if((rgb[(y*f.w+x)*4+1]-bg)/(fg-bg)>.47){top=Math.min(top,y);end=y+1}
  if(!end)continue;
  const a=runs.at(-1);if(a&&a.right===x){a.right++;a.y=Math.min(a.y,top);a.bottom=Math.max(a.bottom,end)}
  else runs.push({x,y:top,right:x+1,bottom:end});
 }
 const estimate=f.w*measure(f.refFont,orig.prefix).w/measure(f.refFont,f.original).w;
 const dash=runs.filter(r=>r.x>0&&r.right<f.w&&r.bottom-r.y<=f.h*.26&&r.right-r.x>=f.h*.13&&r.right-r.x<=f.h*1.4&&Math.abs(r.x-estimate)<f.h*.85&&r.y>f.h*.20&&r.y<f.h*.85).sort((a,b)=>Math.abs(a.x-estimate)-Math.abs(b.x-estimate))[0];
 let result=null;
 if(dash){
  const groups=[runs.filter(r=>r.right<=dash.x),[dash],runs.filter(r=>r.x>=dash.right)];
  if(groups.every(g=>g.length))result=groups.map(g=>{
   const x=g[0].x,y=Math.min(...g.map(r=>r.y)),w=g.at(-1).right-x,h=Math.max(...g.map(r=>r.bottom))-y;
   const ink=makeCanvas(w,h),ctx=ink.getContext('2d'),mask=ctx.createImageData(w,h);
   for(let j=0;j<h;j++)for(let i=0;i<w;i++)mask.data[(j*w+i)*4+3]=Math.round(255*Math.min(1,Math.max(0,(rgb[((y+j)*f.w+x+i)*4+1]-bg)/(fg-bg))));
   ctx.putImageData(mask,0,0);return {x,y,w,h,ink};
  });
 }
 descriptionGeometry.set(f,result);return result;
}
function descriptionRaster(d,f,value){
 const orig=originalDescription(f),v=orig&&splitDescription(value);if(!v)return null;
 const boxes=descriptionInk(d,f,orig);if(!boxes)return null;
 const ratio=f.px/f.basePx,old=[orig.prefix,orig.dash,orig.lead+orig.name],next=[v.prefix,v.dash,v.lead+v.name];
 const pieces=boxes.map((r,i)=>{
  if(i===1&&orig.dash===v.dash){
   const c=makeCanvas(r.w,r.h),t=c.getContext('2d');t.drawImage(r.ink,0,0);t.globalCompositeOperation='source-in';t.fillStyle=f.color;t.fillRect(0,0,r.w,r.h);
   return {c,w:r.w*ratio,h:r.h*ratio,pad:0};
  }
  if(!next[i])return {w:0};
  let face=f,ref={...r,s:old[i]};
  if(i===1){
   const font=androidBrand(d)?f.font:/^[-‐‑]$/.test(v.dash)?'sfText':'pf',m=measure(font,v.dash);
   face={...f,font,refFont:font};ref={s:v.dash,w:m.w*f.basePx/100,h:m.h*f.basePx/100};
  }
  return {...raster(face,ref,next[i],f.color),pad:3};
 });
 let x=boxes[0].x*ratio;
 const offsets=pieces.map((g,i)=>{if(i)x+=(boxes[i].x-boxes[i-1].x-boxes[i-1].w)*ratio+f.tracking;const origin=x;x+=g.w;return origin});
 const w=Math.max(1,x),h=Math.max(f.h*ratio,...pieces.map((g,i)=>boxes[i].y*ratio+(g.h||0)));
 const c=makeCanvas(w+6,h+6),ctx=c.getContext('2d');
 for(const [i,g] of pieces.entries()){
  if(!g.c)continue;const left=3+offsets[i]-g.pad,top=3+boxes[i].y*ratio-g.pad;
  if(i===1&&!g.pad)ctx.drawImage(g.c,left,top,g.w,g.h);else ctx.drawImage(g.c,left,top);
 }
 const sampled=pieces.flatMap((g,i)=>g.c&&!g.pad?[{x:offsets[i],y:boxes[i].y*ratio,w:g.w,h:g.h}]:[]);
 return {c,w,h,sampled};
}

function splitTransferHeading(d){
 if(androidBrand(d))return;
 const heading=d.mainText.find(f=>/^转账[-‐‑]转给.+/.test(f.original));
 if(!heading)return;
 const desc=splitDescription(heading.original),boxes=descriptionInk(d,heading,desc);
 if(!boxes)return;
 const values=[desc.prefix,desc.dash,desc.lead+desc.name],roles=['转账文案','分隔符','收款方'];
 const fields=boxes.map((r,i)=>prepare({key:heading.key+'Part'+i,role:roles[i],transferHeading:true,original:values[i],font:i===1?'sfText':'pf',x:heading.x+r.x,y:heading.y+r.y,w:r.w,h:r.h,bg:heading.bg,color:heading.color},d));
 d.mainText.splice(d.mainText.indexOf(heading),1,...fields);
}
