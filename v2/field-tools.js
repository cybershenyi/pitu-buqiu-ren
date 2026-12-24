let transformField=null;
let eyeOpen=true;
function finishAmount(d,f){
 if(!f||f.key!=='amount'||d.app!=='支付宝')return;
 // Group the integer as a string so signs, precision and long amounts survive.
 const m=/^([+−－-]?)(\d+|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/.exec(f.value);
 if(!m)return;
 const grouped=m[1]+m[2].replace(/,/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,',')+(m[3]||'');
 if(grouped===f.value)return;
 f.value=grouped;
 if(d===doc()){
  const pinned=$('#pinnedAmountValue');
  if(pinned)pinned.value=grouped;
  if(f===fld()){
   for(const input of all('#val,#inlineValue'))input.value=grouped;
   syncAmountParts(grouped);updateValidity();
  }
  refreshCoverage();renderList();paint();
 }
}
function embeddedDate(d,value){
 const year=d.fields.find(f=>f.key==='year'),md=d.fields.find(f=>f.key==='md');
 if(year&&md)for(const prop of ['value','original']){
  const numbers=md[prop].match(/\d+/g);
  if(numbers?.length===2){const date=year[prop]+numbers.map(n=>n.padStart(2,'0')).join('');const at=value.indexOf(date);if(date.length===8&&at>=0)return [at,at+8]}
 }
 const candidates=[];
 for(let i=0;i+8<=value.length;i++){const s=value.slice(i,i+8);if(!/^(?:19|20)\d{6}$/.test(s))continue;
  const y=+s.slice(0,4),m=+s.slice(4,6),day=+s.slice(6);
  if(m>0&&m<=12&&day>0&&day<=new Date(y,m,0).getDate())candidates.push([i,i+8]);
 }
 return candidates.length===1?candidates[0]:null;
}
function productDateRange(d,f,text){
 if(f.role!=='商品'||!/^\d{12,}$/.test(text))return null;
 for(const prop of ['value','original']){
  const day=paymentDigits(d,prop).date;
  if(day&&text.startsWith(day))return [0,8];
  if(day&&text.startsWith(day.slice(2)))return [0,6];
 }
 return null;
}
function hintColor(){const dark=['black','gray'].includes(document.body.dataset.theme);return overlayColor==='#e0474d'?(dark?'#74d6ab':'#14764e'):(dark?'#ff8f90':'#b52b3b')}
function paintFieldHints(ctx,d,f,layout){
 // The guide belongs to the clickable field, independently of the overlay tint.
 ctx.save();ctx.fillStyle=d.theme==='深色'?'#8acbab':'#77b597';
 for(const field of [...d.fields,...(d.status?[d.status]:[]),...(d.mainText||[]).filter(payeeField)]){
  const r=layout.byKey[field.key];if(!r)continue;
  ctx.globalAlpha=field===f?.78:.56;
  ctx.fillRect(r.x,r.y+r.h+3,r.w,Math.max(1,1/zoom));
 }
 for(const field of d.mainText||[]){
  const range=productDateRange(d,field,field.value),r=layout.byKey[field.key];
  if(!range||!r)continue;
  ctx.font=canvasFont(field.font);
  const width=ctx.measureText(field.value).width;
  if(!width)continue;
  const yearEnd=range[1]-4;
  let left=r.x;
  ctx.globalAlpha=.95;
  for(const end of [yearEnd,yearEnd+2,range[1]]){
   const right=r.x+r.w*ctx.measureText(field.value.slice(0,end)).width/width;
   ctx.fillRect(left,r.y+r.h+3,Math.max(1,right-left-1.5/zoom),Math.max(1,1/zoom));
   left=right;
  }
 }
 ctx.restore();
}
const fieldInputsBound=new WeakSet();
function decorateInputs(){
 const f=fld();if(!f||page!=='editor')return;
 const eye=$('#eye');
 if(eye){const on=eyeOpen&&(mode==='align'||followingDateRow(doc(),key));eye.setAttribute('aria-pressed',on);eye.title=on?'隐藏叠印':'显示叠印';eye.setAttribute('aria-label',eye.title)}
 for(const input of all('#original,#val,#inlineValue,.monthin input,.clockInputs input')){
  if(input instanceof HTMLTextAreaElement)continue;
  if(!fieldInputsBound.has(input)){
   fieldInputsBound.add(input);
   if(f.key==='amount'&&!input.readOnly){const owner=doc();
    input.addEventListener('blur',()=>finishAmount(owner,f));
    input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)finishAmount(owner,f)});
   }
  }
  const dateField=['year','md','date','order','merchantOrder'].includes(f.key);
  const accent=dateField&&input.closest('#inspector')?'var(--date-ink)':overlayColor==='#e0474d'?'var(--editor-green)':hintColor();
  const face=input.readOnly?f.refFont:f.font,family=fontFamily({font:face}),isOrder=['order','merchantOrder'].includes(f.key)||!!productDateRange(doc(),f,f.original);
  let mirror=input.parentElement.querySelector(':scope > .textMirror');
  if(isOrder&&!mirror){const wrap=document.createElement('span');wrap.className='mirrorWrap';
   input.before(wrap);wrap.append(input);mirror=document.createElement('span');mirror.className='textMirror';mirror.setAttribute('aria-hidden','true');wrap.append(mirror);
   input.addEventListener('scroll',()=>{mirror.scrollLeft=input.scrollLeft});
  }
  input.style.fontFamily=family;input.style.fontWeight=fontWeight(face);input.style.fontSynthesis='none';input.style.letterSpacing='0px';
  const style=getComputedStyle(input),space=Math.max(10,input.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-3);
  const limit=isOrder?17:input.readOnly?16:f.key==='amount'?27:18;
  metricCtx.font=canvasFont(face);const size=Math.min(limit,Math.floor(space/Math.max(1,metricCtx.measureText(input.value).width)*1000)/10);
  input.style.fontSize=(input.closest('.clockInputs,.monthin')?16:Math.max(5,size))+'px';
  if(input.id==='inlineValue'&&!hasAmountParts(f)){
   const box=input.closest('.inlineEdit'),pane=$('#viewport');
   if(box&&pane){
    const bounds=pane.getBoundingClientRect(),parent=box.offsetParent.getBoundingClientRect();
    const left=bounds.left-parent.left+6,right=bounds.left+pane.clientWidth-parent.left-6;
    metricCtx.font=fontWeight(face)+' 20px '+family;
    const width=Math.max(1,Math.min(right-left,Math.max(box.classList.contains('descPopup')?360:220,Math.ceil(metricCtx.measureText(input.value).width)+56)));
    box.style.width=width+'px';box.style.minWidth='0';box.style.maxWidth='none';box.style.boxSizing='border-box';
    positionInline(box);
    input.style.width='100%';input.style.minWidth='0';input.style.boxSizing='border-box';input.style.fontSize='20px';
   }
  }
  if(!isOrder){input.style.setProperty('color',accent,'important');continue}
  input.style.setProperty('color','transparent','important');input.style.webkitTextFillColor='transparent';
  input.style.caretColor='var(--v-text)';mirror.style.fontFamily=family;mirror.style.fontWeight=fontWeight(face);mirror.style.fontSize=input.style.fontSize;
  mirror.style.paddingLeft=style.paddingLeft;mirror.style.paddingRight=style.paddingRight;
  mirror.style.left=style.borderLeftWidth;mirror.style.right=style.borderRightWidth;
  const text=input.value,range=f.role==='商品'?productDateRange(doc(),f,text):embeddedDate(doc(),text);
  if(input.id==='val'&&$('#orderDate')){
   const s=range?text.slice(...range):'';
   $('#orderDate').textContent=s?'单号内日期　'+s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6):'';
  }
  mirror.innerHTML=range?esc(text.slice(0,range[0]))+'<span style="text-decoration:underline;color:'+accent+'">'+esc(text.slice(...range))+'</span>'+esc(text.slice(range[1])):esc(text);
 }
}
function bindPosition(f){
 // 水平/垂直居中、位置复位按钮已移除；保留 eye 绑定，并对已移除的按钮做安全判空。
 for(const id of ['centerX','centerY','positionReset']){
  const btn=$('#'+id);if(!btn)continue;
  if(id==='positionReset')btn.onclick=()=>{remember(f,'position');f.dx=0;f.dy=0;refreshOffsets(f);paint();reveal()};
  else btn.onclick=()=>{
   const axis=id==='centerX'?'X':'Y',d=doc(),r=scene(d,mode==='align'?key:null).byKey[key],round=n=>Math.round(n*100)/100;
   remember(f,'position');
   f.dx=axis==='X'?round(f.dx+(d.w-r.w)/2-r.x):f.dx;
   f.dy=axis==='Y'?round(f.dy+(d.h-r.h)/2-r.y):f.dy;
   refreshOffsets(f);paint();reveal();
  };
 }
 $('#eye').onclick=()=>{if(mode==='edit'&&!followingDateRow(doc(),key)){mode='align';eyeOpen=true}else eyeOpen=!eyeOpen;showInspector();paint()};
}
function refreshOffsets(f){if($('#dx'))$('#dx').value=f.dx;if($('#dy'))$('#dy').value=f.dy}
function eyeButton(){
 const on=eyeOpen&&(mode==='align'||followingDateRow(doc(),key)),label=on?'隐藏叠印':'显示叠印';
 return '<button type="button" id="eye" title="'+label+'" aria-label="'+label+'" aria-pressed="'+on+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="2.7"/><path class="eyeSlash" d="M3 3l18 18"/></svg></button>';
}
function beginLayerMove(e){
 const hit=e.target.closest('.hit');
 if(!hit||draw||hand||spaceDown||e.button!==0)return false;
 const f=findField(doc(),hit.dataset.hit);
 if(!f)return false;
 pointer={kind:'layer',f,hit,id:e.pointerId,x:e.clientX,y:e.clientY,dx:f.dx,dy:f.dy,moved:false};
 return true;
}
function moveLayer(e){
 const p=pointer;
 if(e.pointerId!==p.id)return;
 if(!p.moved){
  if(Math.hypot(e.clientX-p.x,e.clientY-p.y)<3)return;
  e.preventDefault();closeInline();selectedGlyph=null;
  if(key!==p.f.key){key=p.f.key;mode='align';renderList();showInspector();board()}
  remember(p.f,'drag');p.moved=true;
  vport.setPointerCapture(e.pointerId);
  vport.focus({preventScroll:true});
 }
 p.lastX=e.clientX;p.lastY=e.clientY;
 positionDraggedLayer(p,e.shiftKey);
}
function toggleTextTransform(){
 const f=fld();
 if(!f)return;
 closeInline();selectedGlyph=null;
 transformField=transformField===f?null:f;
 draw=false;hand=false;board();
}
function syncTransformHandles(d,box){
 const paper=$('#boardRow .paper');
 if(!paper)return;
 let frame=paper.querySelector('.textTransform');
 if(!box||transformField!==fld()||draw||hand){frame?.remove();return}
 if(!frame){
  frame=document.createElement('div');frame.className='textTransform';
  for(const corner of ['nw','ne','sw','se']){
   const handle=document.createElement('button');handle.type='button';
   handle.dataset.corner=corner;handle.title='拖动等比缩放';handle.setAttribute('aria-label','等比缩放 '+corner);
   frame.append(handle);
  }
  paper.append(frame);
 }
 Object.assign(frame.style,{left:pct(box.x,d.w),top:pct(box.y,d.h),width:pct(box.w,d.w),height:pct(box.h,d.h)});
}
function beginTextScale(e){
 const handle=e.target.closest('.textTransform button');
 const f=fld();
 if(!handle||!f||transformField!==f||e.button!==0||spaceDown)return false;
 const d=doc(),box=scene(d,mode==='align'?key:null).byKey[key];
 if(!box?.w||!box.h)return false;
 const [vert,horiz]=handle.dataset.corner;
 const left=horiz==='w',top=vert==='n';
 e.preventDefault();
 pointer={kind:'scale',id:e.pointerId,f,box,left,top,x:e.clientX,y:e.clientY,zoom:handle.closest('.paper').getBoundingClientRect().width/d.w,
  dx:f.dx,dy:f.dy,px:f.px,tracking:f.tracking,edge:f.edge,moved:false};
 vport.setPointerCapture(e.pointerId);vport.focus({preventScroll:true});
 return true;
}
function scaleText(e){
 const p=pointer;
 if(e.pointerId!==p.id)return;
 const x=e.clientX-p.x,y=e.clientY-p.y;
 if(!p.moved&&Math.hypot(x,y)<3)return;
 if(!p.moved){remember(p.f,'transform');p.moved=true}
 const {f,box,left,top}=p;
 const vx=box.w*(left?-1:1),vy=box.h*(top?-1:1);
 const delta=(x*vx+y*vy)/((vx*vx+vy*vy)*p.zoom);
 const scale=Math.max(Math.min(1,1/p.px),Math.min(Math.max(1,2000/p.px),1+delta));
 Object.assign(f,{px:p.px*scale,tracking:p.tracking*scale,edge:p.edge*scale,dx:p.dx,dy:p.dy});
 const next=scene(doc(),mode==='align'?key:null).byKey[key];
 if(next){
  f.dx+=box.x-next.x+(left?box.w-next.w:0);
  f.dy+=box.y-next.y+(top?box.h-next.h:0);
 }
 refreshOffsets(f);paint();
}
function positionDraggedLayer(p,shift){
 let dx=p.lastX-p.x,dy=p.lastY-p.y;
 if(!shift)p.axis=null;
 else if(!p.axis)p.axis=Math.abs(dx)>=Math.abs(dy)?'x':'y';
 if(p.axis==='x')dy=0;
 if(p.axis==='y')dx=0;
 p.f.dx=Math.round((p.dx+dx/(p.hit.isConnected?p.hit.closest('.paper').getBoundingClientRect().width/doc().w:$('#boardRow .paper').getBoundingClientRect().width/doc().w))*100)/100;
 p.f.dy=Math.round((p.dy+dy/($('#boardRow .paper').getBoundingClientRect().width/doc().w))*100)/100;
 refreshOffsets(p.f);paint();
}

for(const eventName of ['keydown','keyup'])document.addEventListener(eventName,e=>{
 if(e.key==='Shift'&&!e.repeat&&pointer?.kind==='layer'&&pointer.moved)positionDraggedLayer(pointer,e.shiftKey);
});

function hasAmountParts(f){
 if(f.key==='amount')return true;
 const value=f.original||'';
 const number=/^[+−－-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:[.,]\d+)?$/;
 if(!number.test(value))return false;
 return /金额|余额|额度|通行费|价格|车费|费用|单价/.test(f.role||'')||
  /^[+−－-]/.test(value)&&/[.,]/.test(value)||
  /^\d{1,3}(?:,\d{3})+\.\d{2}$/.test(value);
}
function groupedAmount(f){
 return doc().app==='支付宝'||/^[+−－-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(f.original);
}
function amountInlineHTML(f){
 const labels=['符号','整数','小数点','小数位'];
 return '<input id="inlineValue" aria-label="完整金额" maxlength="64" value="'+esc(f.value)+'"><div class="amountParts">'+labels.map((name,i)=>'<label><span>'+name+'</span><input id="amountPart'+i+'" aria-label="'+name+'" autocomplete="off" spellcheck="false" maxlength="'+[1,60,1,f.key==='amount'?2:60][i]+'" '+(i%2?'inputmode="numeric"':'')+'></label>').join('')+'</div>';
}
function syncAmountParts(value,f=fld()){
 const row=$('.amountParts');if(!row)return;
 const m=(groupedAmount(f)?/^([+−－-]?)([\d,]*)(\.?)(\d*)$/:/^([+−－-]?)(\d*)([.,]?)(\d*)$/).exec(value);
 const parts=row.querySelectorAll('input');
 parts.forEach((el,i)=>{el.disabled=!m;const v=m?m[i+1]:'';if(el.value!==v)el.value=v});
}
function bindAmountParts(f){
 const inputs=all('.amountParts input'),[sign,integer,point,fraction]=inputs;
 point.tabIndex=-1;point.readOnly=true;
 const stops=[sign,integer,fraction];
 inputs.forEach((el,i)=>{
  el.onkeydown=e=>{
   if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
   const direction={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
   if(!direction)return;
   e.preventDefault();e.stopPropagation();
   const next=el===point?(direction>0?fraction:integer):stops[stops.indexOf(el)+direction];
   if(next){next.focus();next.select()}
  };
  el.style.fontFamily=fontFamily(f);el.style.fontWeight=fontWeight(f.font);el.onfocus=()=>el.select();
  el.oninput=()=>{
   const grouped=groupedAmount(f);
   el.value=el.value.normalize('NFKC').replace([/[^+−-]/g,grouped?/[^\d,]/g:/\D/g,grouped?/[^.]/g:/[^.,]/g,/\D/g][i],'');
   if(i===3&&fraction.value&&!point.value)point.value='.';
   if(i===2&&!point.value)fraction.value='';
   setValue(sign.value+integer.value+point.value+fraction.value);
  };
 });
 syncAmountParts(f.value,f);
}
