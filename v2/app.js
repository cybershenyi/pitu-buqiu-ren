'use strict';
const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const macKeys=/Mac|iPhone|iPad|iPod/.test(navigator.platform);
const primaryMod=e=>macKeys?e.metaKey:e.ctrlKey;
const platformKeys=s=>macKeys?s:s.replaceAll('⌘','Ctrl').replaceAll('⌥','Alt').replaceAll('⇧','Shift');
const paths={settings:'M9.5 3h5l.5 2.4 2 .9 2.2-.8 2.4 4.1-1.8 1.7v2l1.8 1.6-2.4 4.1-2.3-.7-2 .9-.4 2.3h-5l-.5-2.3-2-.9-2.2.7-2.4-4.1 1.8-1.6v-2l-1.8-1.7 2.4-4.1 2.2.8 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',plus:'M12 5v14M5 12h14',export:'M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8',import:'M12 3v11m-4-4 4 4 4-4M3 15l2-6h3m8 0h3l2 6v5H3z',layers:'m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',frame:'M8 3v4H4m12-4v4h4M4 17h4v4m12-4h-4v4M8 7h8v10H8z',cursor:'m5 3 14 10-7 1-4 6z',hand:'M7 12V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v6c0 4-3 7-6 7-3 0-4-1-6-4l-3-4q-1-3 2-2l2 2',compare:'M3 5h18v14H3zM12 3v18',focus:'M3 9V4h5m8 0h5v5M3 16v4h5m8 0h5v-4M8 12h8m-4-4v8',keyboard:'M2 6h20v13H2zM5 10h1m2 0h1m2 0h1m2 0h1m2 0h1M7 15h10',sliders:'M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M12 3v6M7 9v6m7 0v6',check:'m4 12 5 5L20 6',image:'M3 4h18v16H3zM4 17l5-5 4 3 3-5 5 7',close:'m6 6 12 12M18 6 6 18',wx:'M13 14c-1 .5-2 .7-3.2.7l-3.6 1 .5-2.2C4.4 12.4 3 10.8 3 8.8 3 5.6 6.2 3.4 10 3.4s7 2.3 7 5.4M21 14.8c0 2-1 3.3-2.6 4.2l.5 1.7-3-1c-3 0-5.9-1.9-5.9-4.9s2.7-4.8 5.5-4.8 5.5 2 5.5 4.8z'};
function ic(n){return '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[n]+'"/></svg>'}
all('[data-icon]').forEach(i=>i.innerHTML=ic(i.dataset.icon));
const names={statusClock:'状态栏时间',amount:'交易金额',year:'年份',md:'月与日',time:'交易时间',order:'交易单号',merchantOrder:'商户单号',date:'完整日期'}, devices=['苹果','华为','小米','vivo','OPPO','荣耀','其他','待确认'];
const imgCache=new Map();
let docs=[],idx=0,key='amount',page='editor',mode='align',zoom=.32,compare=false,hand=false,draw=false,filter='全部',alpha=.80,noticeTimer;
const doc=()=>docs[idx],fld=()=>doc()&&findField(doc(),key);
let overlayColor='#e0474d',spaceDown=false;
function init(d){d.system=d.system||(d.device==='苹果'?'iOS':'待确认');d.fields=d.fields.map(f=>prepare(f,d));d.mainText=(d.mainText||[]).map(f=>prepare(f,d));d.redrawAll=false;const im=loadedImages.get(d.src),g=im&&statusGeometry(im);if(d.statusPreset)d.status=prepare({...d.statusPreset,icon:d.device==='OPPO'?oppoStatusIcon(im,d.statusPreset):d.statusPreset.icon},d);if(d.detailAmount)d.detailAmount=prepare(d.detailAmount,d);if(g&&d.statusOriginal)attachStatus(d,im,g,d.statusOriginal);return d}
function msg(m,hold=false){$('#toast').textContent=platformKeys(m);clearTimeout(noticeTimer);if(!hold)noticeTimer=setTimeout(()=>$('#toast').textContent='',2400)}
function loadImg(src){if(!imgCache.has(src))imgCache.set(src,new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>{loadedImages.set(src,im);resolve(im)};im.onerror=reject;im.src=src}));return imgCache.get(src)}
function option(v,label,selected){return '<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(label)+'</option>'}
function selectPage(p){stopRedrawMotion();page=p;$('#projectHome').hidden=true;$('#editor').hidden=p!=='editor';$('#library').hidden=p!=='library';all('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===p));if(p==='library')library();else render()}
all('[data-page]').forEach(b=>b.onclick=()=>selectPage(b.dataset.page));
function choose(i,k){idx=i;k=k||((doc().fieldLayout||doc().ticketGroups)?(doc().fields[0]?.key||'statusClock'):!doc().fields.length&&doc().status?'statusClock':'amount');key=k;mode=fld()&&changed(fld())?'edit':'align';draw=false;selectPage('editor');fitView()}
// Snapshot document edits, including canvas-backed glyph masks and avatars.
function copyMaterialState(value,seen=new WeakMap()){
 if(!value||typeof value!=='object')return value;
 if(seen.has(value))return seen.get(value);
 if(value instanceof HTMLImageElement)return value;
 if(value instanceof HTMLCanvasElement){
  const c=makeCanvas(value.width,value.height);c.getContext('2d').drawImage(value,0,0);seen.set(value,c);return c;
 }
 if(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype)return structuredClone(value);
 const copy=Array.isArray(value)?[]:{};seen.set(value,copy);
 for(const [k,v] of Object.entries(value))if(k!=='avatarRequest')copy[k]=copyMaterialState(v,seen);
 return copy;
}
function duplicateMaterial(d){
 const i=docs.indexOf(d);if(i<0||d.recognizing)return;
 const copy=copyMaterialState(d);delete copy.recentId;queueRecent(copy);const ext=d.name.match(/\.[^.]+$/)?.[0]||'';
 const stem=d.name.slice(0,d.name.length-ext.length).replace(/ 副本(?: \d+)?$/,'');
 let n=1;
 do{copy.name=stem+' 副本'+(n===1?'':' '+n)+ext;n++}while(docs.some(s=>s.name===copy.name));
 docs.splice(i+1,0,copy);selectedAssets.clear();choose(i+1,doc()===d&&fld()?key:undefined);
}
function materialMenu(e,d){
 e.preventDefault();$('#assetContext')?.remove();
 const menu=document.createElement('div');menu.id='assetContext';menu.popover='auto';
 const action=document.createElement('button');action.textContent='创建副本';action.disabled=!!d.recognizing;
 action.onclick=()=>{menu.remove();duplicateMaterial(d)};
 menu.append(action);document.body.append(menu);menu.showPopover();
 const r=menu.getBoundingClientRect(),scale=r.width/menu.offsetWidth||1;
 menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-r.width))/scale+'px';
 menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-r.height))/scale+'px';
 menu.ontoggle=()=>{if(!menu.matches(':popover-open'))menu.remove()};action.focus();
}
function renderList(){
 $('#count').textContent=String(docs.length).padStart(2,'0');$('#filelist').innerHTML=docs.map((d,i)=>'<div class="assetRow"><button class="file '+(i===idx?'active':'')+'" data-file="'+i+'"><span class="thumb'+(d.recognizing?' scanning':'')+'"><img src="'+d.src+'" alt=""></span><span><b>'+esc(d.name)+'</b><small>'+(d.recognizing?'正在识别…':esc(d.app)+' · '+esc(d.theme))+'</small></span></button><button class="removeAsset" data-remove="'+i+'" aria-label="移除 '+esc(d.name)+'" title="移除此素材">'+ic('close')+'</button></div>').join('');
 all('[data-file]').forEach(b=>{
  const i=Number(b.dataset.file);b.classList.toggle('multiAsset',selectedAssets.has(docs[i]));
  b.oncontextmenu=e=>materialMenu(e,docs[i]);
  b.onclick=e=>{if(primaryMod(e)){
   if(!selectedAssets.size&&doc()!==docs[i])selectedAssets.add(doc());
   if(selectedAssets.has(docs[i]))selectedAssets.delete(docs[i]);else selectedAssets.add(docs[i]);
   renderList();
  }else{selectedAssets.clear();choose(i)}};
 });
 updateExportActions();$('#renameAssets').disabled=!docs.length;
 all('[data-remove]').forEach(b=>b.onclick=()=>removeMaterials([docs[Number(b.dataset.remove)]]));
 $('#clearAssets').disabled=!docs.length;
}
const dismissedStartupAssetsKey='glyphdesk.startupAssetsDismissed';
function removeMaterials(removed){
 const current=doc(),position=idx;
 docs=docs.filter(d=>!removed.includes(d));
 for(const d of removed){selectedAssets.delete(d);
  if(!docs.some(other=>other.src===d.src)&&!samples.some(sample=>sample.src===d.src)){
   imgCache.delete(d.src);loadedImages.delete(d.src);
  }
 }
 if(!docs.length){localStorage.removeItem(sessionKey);localStorage.setItem(dismissedStartupAssetsKey,'1');idx=0;draw=false;compare=false;pointer=null;stopRedrawMotion();paintSeq++;render();return}
 if(docs.includes(current)){idx=docs.indexOf(current);renderList();return}
 choose(Math.min(position,docs.length-1));
}
$('#clearAssets').onclick=()=>{
 const items=docs.slice();if(!items.length)return;
 modal('清空素材栏？','<p>将移除当前的 '+items.length+' 张素材及其工作区内的编辑。</p><div class="dialogfoot"><button id="keepAssets" class="border">取消</button><button id="confirmClearAssets" class="primary">清空素材</button></div>');
 $('#keepAssets').onclick=()=>$('#dlg').close();$('#keepAssets').focus();
 $('#confirmClearAssets').onclick=()=>{$('#dlg').close();removeMaterials(items)};
};
function render(){renderList();$('#workspace').classList.toggle('reading',!!doc()?.recognizing);
 const empty=!doc();if(empty||doc().recognizing)$('#deviceDock').replaceChildren();document.body.classList.toggle('emptyWorkspace',empty);$('#emptyAssets').hidden=!empty;updateExportActions();
 if(empty){
  for(const id of ['boardRow','originalRow','inspector'])$('#'+id).replaceChildren();
  $('#workspace').classList.remove('splitView');$('#originalViewport').hidden=true;$('#drawHint').hidden=true;
  $('#docname').textContent='画布';$('#foot').textContent='0 张图片';return;
 }
 $('#docname').textContent=doc().name;$('#foot').textContent=docs.length+' 张图片　/　'+doc().w+' × '+doc().h+' px';if(doc().recognizing){$('#inspector').textContent='正在识别截图字段…'}else inspector();board()}
const pct=(v,t)=>v/t*100+'%';
function paper(original){const d=doc(),f=fld();return '<div class="board" style="width:'+d.w*zoom+'px"><div class="boardtitle"><span>'+ (compare?(original?'原始截图':'编辑效果'):'画板 '+String(idx+1).padStart(2,'0'))+'</span><span>'+d.w+' × '+d.h+' px'+(d.recognizing?' · 正在识别…':'')+'</span></div><div class="paper" style="height:'+d.h*zoom+'px"><img draggable="false" alt="'+esc(d.name)+'" src="'+d.src+'">'+(original?'':'<canvas class="overlay" width="'+d.w+'" height="'+d.h+'"></canvas><div class="dateProof" aria-hidden="true"></div>'+qwenMarks(d)+avatarHit(d)+editableFields(d).map(a=>'<button aria-label="'+esc(fieldLabel(a.key))+'" title="单击编辑，拖动定位" class="hit '+(a===f?'sel':'')+'" data-hit="'+a.key+'" style="left:'+pct(a.x-9+a.dx,d.w)+';top:'+pct(a.y-9+a.dy,d.h)+';width:'+pct(a.w+18,d.w)+';height:'+pct(a.h+18,d.h)+'">'+(a===f?'<b></b><label>'+esc(fieldLabel(a.key))+'</label>':'')+'</button>').join(''))+'</div></div>'}
function board(){const d=doc();if(!d)return;
 const pane=$('#viewport'),same=pane.renderedDoc===d,previous=same?[pane.scrollLeft,pane.scrollTop]:null;
 pane.renderedDoc=d;$('#workspace').classList.toggle('pixelZoom',zoom>1);$('#workspace').classList.toggle('splitView',compare);$('#originalViewport').hidden=!compare;
 $('#originalRow').innerHTML=compare?paper(true):'';$('#boardRow').innerHTML=paper(false);$('#fit').textContent=Math.round(zoom*100)+'%';$('#selectTool').classList.toggle('on',!hand);$('#handTool').classList.toggle('on',hand);$('#splitTool').classList.toggle('on',compare);$('#splitTool').setAttribute('aria-pressed',String(compare));$('#viewport').classList.toggle('panning',hand);$('#drawHint').hidden=!draw;$('#newTextTool').classList.toggle('on',draw==='newText');$('#drawHint').textContent=draw==='circle'?'拖动绘制圆形':draw==='rect'?'拖动绘制矩形':draw==='ai'?'拖动框选 AI 处理范围':draw==='newText'?'点击画布放置文字':draw==='avatar'?'从头像左上角拖到右下角，框住圆形头像':draw==='body'?'拖框选择正文，识别后可校对原文':'在截图上拖框选择原文字';all('.paper').at(-1)?.classList.toggle('picking',draw);bindAvatarBoard(d);all('.hit').forEach(b=>{
 b.onclick=e=>{if(hand||spaceDown||draw||primaryMod(e)||e.detail>1)return;
 const field=findField(doc(),b.dataset.hit),paper=b.closest('.paper');
 if(e.altKey&&mode==='edit'&&field===fld()&&field.value!==field.original&&paper&&e.detail===1){
  const bounds=paper.getBoundingClientRect(),pos=(e.clientX-bounds.left)*doc().w/bounds.width;
  const row=scene(doc()).parts.find(p=>p.key===field.key&&p.g?.glyphRects);
  const index=row?.g.glyphRects.findIndex(r=>pos>=row.target.x+r.x&&pos<row.target.x+r.x+r.w)??-1;
  if(index>=0){closeInline();key=field.key;mode='edit';selectedGlyph={field,text:field.value,index};render();vport.focus({preventScroll:true});return}
 }
 selectedGlyph=null;
 if(key!==b.dataset.hit){key=b.dataset.hit;mode='align';transformField=null;render()}
 if(!transformField){
  const x=e.detail>0?e.clientX:null,box=$('.inlineEdit');
  if(!box||x===null)openInline(x);
  else{box.anchorX=x-box.offsetParent.getBoundingClientRect().left;positionInline(box)}
 }
 };

 });if(previous){pane.scrollTo(...previous);matchPane(pane)}mountAiLayers(d);renderCanvasGuides(d);$('.rulerX').innerHTML=Array.from({length:28},(_,i)=>'<span style="left:'+i*80+'px">'+Math.round(i*80/zoom)+'</span>').join('');$('.rulerY').innerHTML=Array.from({length:22},(_,i)=>'<span style="top:'+i*70+'px">'+Math.round(i*70/zoom)+'</span>').join('');paint()}
function reveal(){requestAnimationFrame(()=>{let b=$('.hit.sel');if(!b)return;const v=$('#viewport'),r=b.getBoundingClientRect(),vr=v.getBoundingClientRect();if(r.bottom>vr.bottom-55||r.top<vr.top+20)v.scrollTop+=r.top-vr.top-v.clientHeight*.42})}
let paintSeq=0;
let selectedGlyph=null;
async function paint(previousScene=null){
 if(!doc())return;
 stopRedrawMotion();
 const run=++paintSeq,d=doc(),f=fld(),im=await loadImg(d.src);
 if(run!==paintSeq)return;decorateInputs();
 const display=documentForFontPreview(d,f),follow=followingDateRow(d,key),layout=scene(display,mode==='align'&&!follow?key:null,overlayColor),ov=$('.overlay');
 if(ov){ov.style.imageRendering=f?.aa==='none'?'pixelated':'';const ctx=ov.getContext('2d');ctx.clearRect(0,0,d.w,d.h);paintScene(ctx,layout,alpha,eyeOpen);paintFieldHints(ctx,d,f,layout);canvasProof();updateDateProof(d,layout,ov.nextElementSibling,follow);if(previousScene)playRedrawMotion(d,previousScene,layout,ov.parentElement)}
 for(const b of all('.hit')){const r=layout.byKey[b.dataset.hit];if(!r)continue;b.classList.toggle('moveable',!hand&&!draw);b.classList.toggle('sel',b.dataset.hit===key);Object.assign(b.style,{left:pct(r.x-6,d.w),top:pct(r.y-6,d.h),width:pct(r.w+12,d.w),height:pct(r.h+12,d.h)})}
 const popup=$('.inlineEdit');
 if(popup)positionInline(popup);
 syncTransformHandles(d,layout.byKey[key]);
 const glyphField=selectedGlyph&&selectedGlyph.field===f&&selectedGlyph.text===f?.value&&mode==='edit';
 const glyphPart=glyphField&&layout.parts.find(p=>p.key===key&&p.g?.glyphRects);
 const glyphRect=glyphPart?.g?.glyphRects[selectedGlyph?.index];
 if(glyphRect&&ov){
  const ctx=ov.getContext('2d');
  ctx.save();ctx.strokeStyle='#1687df';ctx.lineWidth=1/zoom;
  ctx.strokeRect(glyphPart.target.x+glyphRect.x,glyphPart.target.y+glyphRect.y,glyphRect.w,glyphRect.h);ctx.restore();
 }
 if($('#lensfield'))$('#lensfield').textContent=glyphRect?'已选字符 '+f.value[selectedGlyph.index]+' · ← → 调整间距，Shift 加快':fieldLabel(key)+(f?' · 原图像素取样':' · 待标注');
 const methodHint=$('#methodHint');
 if(methodHint){
  const active=layout.parts.filter(p=>p.key===key&&!p.locked);
  const fallback=f?.renderMethod==='cutout'&&active.some(p=>p.dirty&&!p.reuse&&!p.g?.sampled?.length);
  methodHint.hidden=f?.renderMethod!=='cutout';
  methodHint.textContent=fallback?'原图缺少可用字样，已对相应文字使用重绘。':'优先使用原图中已有的字样。';
 }
 if(!$('#originalLens'))return;
 const parts=layout.parts.filter(p=>p.key===key&&!(p.src.locked&&key==='year')),dest=layout.byKey[key];
 for(const [id,orig] of [['originalLens',true],['renderLens',false]]){
  const c=$('#'+id),w=c.clientWidth||200,h=c.clientHeight||48,ratio=devicePixelRatio||1;c.width=w*ratio;c.height=h*ratio;
  const ctx=c.getContext('2d');ctx.scale(ratio,ratio);if(!f||!dest)continue;
  const r=orig?f:dest,k=Math.min((w-16)/(Math.max(f.w,dest.w)+4),(h-6)/(Math.max(f.h,dest.h)+4));
  ctx.fillStyle=f.bg;ctx.fillRect(0,0,w,h);ctx.translate((w-r.w*k)/2,(h-r.h*k)/2);ctx.scale(k,k);
  ctx.imageSmoothingEnabled=k*ratio<=1&&(orig||f.aa!=='none');
  if(orig)ctx.drawImage(im,r.x-2,r.y-2,r.w+4,r.h+4,-2,-2,r.w+4,r.h+4);
  else{ctx.translate(-r.x,-r.y);renderLensParts(ctx,parts)}
 }
}
function appSymbol(app){return '<span class="appicon '+(app==='支付宝'?'ali':'')+'">'+(app==='微信'?ic('wx'):app==='支付宝'?'支':app==='猫眼'?'猫':app==='电话'?'话':'?')+'</span>'}
function inspector(){showInspector()}
function syncValue(v){setValue(v)}
function closeInline(){
 const box=$('.inlineEdit');if(!box||box.closing)return;
 box.closing=true;
 const pane=$('#viewport'),x=pane.scrollLeft,y=pane.scrollTop;
 box.onfocusout=null;
 if(box.contains(document.activeElement))document.activeElement.blur();
 box.finish?.();box.remove();
 pane.scrollTo({left:x,top:y,behavior:'instant'});
 matchPane(pane);
}
document.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.inlineEdit')&&e.target.closest('.hit')?.dataset.hit!==key)closeInline();
},true);
function positionInline(box){
 const hit=$('.hit.sel'),parent=box?.offsetParent;
 if(!parent||!hit)return;
 const paper=parent.getBoundingClientRect(),r=hit.getBoundingClientRect(),view=vport.getBoundingClientRect();
 const left=view.left+vport.clientLeft+6,top=view.top+vport.clientTop+6;
 const right=left+vport.clientWidth-12,bottom=top+vport.clientHeight-12;
 const {width,height}=box.getBoundingClientRect();
 const center=box.anchorX==null?(Math.max(r.left,left)+Math.min(r.right,right))/2:paper.left+box.anchorX;
 const below=r.bottom+8,above=r.top-height-8;
 const y=below+height<=bottom||bottom-r.bottom>=r.top-top?below:above;
 box.style.left=Math.max(left,Math.min(center-width/2,right-width))-paper.left+'px';
 box.style.top=Math.max(top,Math.min(y,bottom-height))-paper.top+'px';
}
function openInline(clientX=null){
 const f=fld(),b=$('.hit.sel');if(!f||!b||(key==='statusClock'&&f.statusMode&&f.statusMode!=='custom'))return;
 $('.inlineEdit')?.remove();
 const box=document.createElement('div');box.className='inlineEdit';
 box.anchorX=Number.isFinite(clientX)?clientX-b.parentElement.getBoundingClientRect().left:null;
 box.innerHTML=f.paragraphText?paragraphEditor(f,'inlineValue'):hasPaymentEditor(f)?paymentEditor(f,'inline'):hasAmountParts(f)?amountInlineHTML(f):(f.clock||f.key==='time')?clockInputs(f,'inline'):f.key==='md'?monthInputs(f,'inline'):('<input id="inlineValue" aria-label="画布旁替换文字" value="'+esc(f.value)+'">');
 const unit=/^[+−－-]?[\d,.]+\s*[元倍场笔件张次份个%％]+$/u.test(f.original);
 if(unit){
  box.classList.add('unitPopup');
  box.innerHTML='<input id="inlineValue" aria-label="全文" value="'+esc(f.value)+'"><div class="unitParts"><input aria-label="数值" inputmode="decimal"><input aria-label="单位"></div>';
  const [number,suffix]=box.querySelectorAll('.unitParts input');
  box.syncUnits=value=>{const [,n,u]=/^([+−－-]?[\d,.]*)([\s\S]*)$/u.exec(value);if(number.value!==n)number.value=n;if(suffix.value!==u)suffix.value=u};
  number.oninput=suffix.oninput=()=>syncValue(number.value+suffix.value);
  box.syncUnits(f.value);
 }
 if(f.amountPair){box.classList.add('unitPopup');box.innerHTML=pairEditor(f,true)}
 if(originalDescription(f)){box.innerHTML+=descriptionControls(f);box.classList.add('descPopup')}
 b.parentElement.append(box);
 bindDescription(box,f);
 let finishPayment;
 if(f.amountPair)bindPairEditor(box,f);
 else if(hasPaymentEditor(f))finishPayment=bindPaymentEditor(box,f);
 else if(f.clock||f.key==='time')bindClock(f,'inline');
 else if(f.key==='md')bindMonth(f,'inline');
 else if(f.paragraphText)bindParagraphEditor($('#inlineValue'),f);
 else $('#inlineValue').oninput=e=>syncValue(e.target.value);
 if(['order','merchantOrder'].includes(f.key))box.classList.add('orderInline');
 if(!f.amountPair&&hasAmountParts(f)){box.classList.add('amountPopup');bindAmountParts(f)}
 decorateInputs();positionInline(box);
 const target=!f.amountPair&&hasAmountParts(f)&&!$('#amountPart1').disabled?$('#amountPart1'):box.querySelector('input,textarea');const focus=box.querySelector('[data-piece="name"]:not(:disabled)')||target;focus.focus({preventScroll:true});focus.select();
 const owner=doc();box.finish=()=>{finishPayment?.();finishAmount(owner,f);finishBillDate(owner,f)};
 // Keep WebKit from moving focus to the viewport before click fires.
 box.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
 box.onfocusout=e=>{if(e.relatedTarget&&!box.contains(e.relatedTarget))closeInline()};
 box.onkeydown=e=>{if(!e.isComposing&&((e.key==='Enter'&&!e.target.closest('button,textarea'))||e.key==='Escape')){e.preventDefault();e.stopPropagation();closeInline()}}
}
let lastDialogTrigger=null,regionTrigger=null;
function dialogAnchor(el){
 if(!el)return null;
 const initial=el.getBoundingClientRect();
 return {getBoundingClientRect(){const r=el.isConnected&&el.getBoundingClientRect();return r&&r.width&&r.height?r:initial}};
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('button,summary,[role="button"]');
 if(button)lastDialogTrigger=dialogAnchor(button);
},true);
function modal(title,body,anchor=lastDialogTrigger||$('#importBtn')){const dlg=$('#dlg');$('#dialogBody').innerHTML='<div class="dialoghead"><h2>'+title+'</h2><button type="button" class="closebtn" aria-label="关闭">'+ic('close')+'</button></div>'+platformKeys(body);if(!dlg.open)dlg.showModal();enableAiDrag(dlg,anchor)}
$('#dlg').addEventListener('click',e=>{
 if(e.target.closest('.dialoghead .closebtn')){e.currentTarget.close();return}
 if(e.target!==e.currentTarget)return;const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close()});
// Keep releases newest first. The first-launch dialog only shows the running build's entry.
const releaseNotes=new Map([
 ['2.0.18',[
  '校准微信 iOS 收红包账单的收款时间和跨行单号，正文数字使用 SF Pro Text。',
  '启动时打开带演示标记的红包账单练习图。',
 ]],
 ['2.0.16',[
  '新增微信 iOS 深色支付成功弹窗样本，校准状态、收款方和金额，沿用原图人民币符号。',
 ]],
 ['2.0.15',[
  '编辑商品说明中的文字时，保留两侧未修改的短横线。右侧横线随文字移动，保持原图宽度。',
  '小米支付宝账单时间直接保留可复用数字的原图笔画像素。缺少的数字按原图笔画密度校准补画。',
 ]],
 ['2.0.14',[
  '修复小米支付宝账单时间重绘时数字上下边缘被截掉的问题，画布与 PNG、JPEG 导出均保留原图字形边缘。',
  '统一小米支付宝账单的付款方式和商品说明正文用字，单字替换时保留同一字段内未改字的原图笔画。',
 ]],
 ['2.0.13',[
  '统一小米支付宝账单两行时间的编辑效果。同一张图优先复用原图的数字和冒号，保留笔画粗细与分隔间距。',
 ]],
 ['2.0.12',[
  '改进小米支付宝账单的支付时间和乘车时间识别，编辑时保留原图的日期分隔空白和冒号间距。',
  '可从标尺拖入参考线，拖动调整位置，双击移除。',
 ]],
 ['2.0.11',[
  '修复本机装有多个同名 MiSans 字体时无法正确加载 400 字重的问题。',
  '校准小米支付宝滴滴账单的支付时间和乘车时间，修正支付时间多读的 0，并按原图左对齐。',
 ]],
 ['2.0.10',[
  '新增更新日志。新版首次打开时会显示本版变化，也可从欢迎页或项目主页随时回看。',
  '优化鸿蒙截图识别，结合状态栏和数字字形，减少误判为苹果设备。',
  '华为和 vivo 的中文字段和中文、数字混排字段优先匹配中文字体，同一段里的数字沿用选中的字体。',
  '支付宝 iOS 账单可按原图字形区分苹方正文和 SF Pro Display 正文数字。',
  '修复账单日期联动后编号数字挤在一起的问题。替换数字保持原字形比例，优先调整附近的字距。',
 ]],
 ['2.0.9',[
  '改进闲鱼 iOS 订单识别，区分宝贝标题、商品单价、成交价和明细数字。',
  '按原图笔画核对人民币符号。编辑时沿用原图的人民币符号和遮罩星号。',
  '新截图默认走通用识别，无法分类的文字可在画布中复核。',
  '快速导出的按钮移到缩略图下方。单击缩略图预览，按住后移动可拖出文件。',
 ]],
]);
const releaseVersion=document.title.match(/\b\d+\.\d+\.\d+\b/)?.[0];
function availableReleaseNotes(){
 const version=releaseVersion?.match(/^(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
 if(!version)return [];
 return [...releaseNotes].filter(([label])=>{
  const parts=label.split('.').map(Number);
  const firstDifference=parts.findIndex((part,i)=>part!==version[i]);
  return firstDifference<0||parts[firstDifference]<version[firstDifference];
 });
}
function showReleaseNotes(entries,anchor=null){
 const sections=entries.map(([version,notes])=>'<section><h3>'+esc(version)+'</h3><ul>'+
  notes.map(note=>'<li>'+esc(note)+'</li>').join('')+'</ul></section>').join('');
 modal('更新日志','<div class="releaseNotes">'+(sections||'<p>暂无更新记录。</p>')+
  '</div><div class="dialogfoot"><button type="button" class="primary" id="closeReleaseNotes">知道了</button></div>',anchor);
 const dialog=$('#dlg'),heading=$('#dialogBody h2'),close=$('#closeReleaseNotes');
 heading.id='releaseNotesHeading';
 dialog.setAttribute('aria-labelledby',heading.id);
 dialog.addEventListener('close',()=>dialog.removeAttribute('aria-labelledby'),{once:true});
 close.onclick=()=>dialog.close();
 close.focus();
}
function showFirstLaunchReleaseNotes(){
 if(window.__PITU_QA__||window.pituMcp?.trainingOnly||!releaseNotes.has(releaseVersion))return;
 const seenKey='glyphdesk.releaseNotesSeen.'+releaseVersion;
 try{if(localStorage.getItem(seenKey))return}catch{}
 const dialog=$('#dlg');
 if(dialog.open){
  dialog.addEventListener('close',showFirstLaunchReleaseNotes,{once:true});
  return;
 }
 showReleaseNotes([[releaseVersion,releaseNotes.get(releaseVersion)]]);
 try{localStorage.setItem(seenKey,'1')}catch{}
}
function releaseNotesButton(){
 const button=document.createElement('button');
 button.className='border';button.type='button';button.dataset.releaseNotes='';
 button.textContent='更新日志';
 button.onclick=()=>showReleaseNotes(availableReleaseNotes(),dialogAnchor(button));
 return button;
}
$('#homeOpen').after(releaseNotesButton());
const welcomeActions=document.createElement('div');
welcomeActions.className='welcomeActions';
const welcomeImport=$('#emptyAssets [data-import]');
welcomeImport.after(welcomeActions);
welcomeActions.append(welcomeImport,releaseNotesButton());
function review(){showReview()}
function importModal(){modal('导入截图','<button class="dzone" style="width:100%" id="pickFiles">'+ic('import')+'<b>将图片拖到这里</b><small>或点此选择多张图片</small></button><p class="hint">支持 PNG、JPEG 和浏览器可读取的图片格式。复制图片后，按 ⌘ V 可直接加入工作区。</p>');$('#pickFiles').onclick=()=>$('#picker').click()}
$('#importBtn').onclick=importModal;all('[data-import]').forEach(b=>b.onclick=importModal);
function readFile(f){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(f)})}
let ocrQueue=Promise.resolve();
function enqueue(files){importFiles(Array.from(files)).catch(()=>msg('图片导入失败'))}
async function importFiles(files,{restoreExampleAnnotations=false}={}){
 await window.loadLocalProductFonts?.();
 await refreshExternalTraining();
 let psdCount=0;const tasks=[];
 for(const file of files){
  if(/\.psd$/i.test(file.name)){try{await openPsd(file);psdCount++}catch(e){msg('PSD 打开失败：'+e.message);psdCount++}continue}
  if(file.type&&!file.type.startsWith('image/'))continue;
  let src,im;try{src=await readFile(file);im=await loadImg(src)}catch{continue}
  const d={name:file.name||'粘贴的图片',src,w:im.width,h:im.height,fields:[],mainText:[],device:'待确认',app:'待确认',theme:'待复核',system:'待确认',recognizing:true};
  docs.push(d);if(!tasks.length){if($('#dlg').open)$('#dlg').close();selectedAssets.clear();choose(docs.indexOf(d))}else renderList();
  ocrQueue=ocrQueue.catch(()=>{}).then(async()=>{
   await new Promise(resolve=>setTimeout(resolve,32));if(!docs.includes(d))return;
   try{
    d.mime=await sourceMime(file);
    await referenceReady;
    const hash=crypto.subtle?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''):null;
    try{
     const profile=hash&&trainingSamples[hash];
     if(hash&&!profile?.overlayAnnotations&&(restoreExampleAnnotations||profile?.manualAnnotations===true)){
      d.importHash=hash;
      if(await applyTraining(d)){d.usedProfile=true;return}
      delete d.importHash;
     }
     d.recognitionMode='ocr';
     const guess=candidates(d),brands=new Set(guess.items.map(a=>a.brand));if(guess.label==='宽高匹配'&&brands.size===1){d.device=[...brands][0];d.system=d.device==='苹果'?'iOS':'待确认';d.evidence='尺寸推测 · 待复核'}
     await detectBill(d,im);await matchDevice(d);
     if(d.ocrRead&&d.device==='小米'&&d.app==='微信'&&!d.trainedLayout){
      const body=editableFields(d).filter(f=>/^(body|year$|md$|time$|merchantOrder$|order$)/.test(f.key));
      const counts=new Map();
      for(const f of body)if(/^packmi/.test(f.font))counts.set(f.font,(counts.get(f.font)||0)+f.original.length);
      const face=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
      if(face)for(const f of body){
       if(!/^pack(mi|lan)/.test(f.font)||f.font!==f.refFont||f.font===face)continue;
       f.font=f.refFont=face;f.edge=f.baseEdge=0;
       f.px=f.basePx=100*f.h/measure(face,f.original).h;
      }
     }
     splitTransferHeading(d);d.avatarBounds||=(d.bluePayment||d.fieldLayout||d.ticketGroups&&d.app!=='支付宝'&&d.app!=='微信')?null:findBillAvatar(d,im);
    }finally{
     d.importHash=hash;
     applyTrainingOverlay(d,hash&&trainingSamples[hash]);
     restoreRegions(d);
    }
    await ensureTrainingFonts(d,editableFields(d));
   }catch(e){d.ocrFailed=true;window.testEditor?.('recognize '+e.message+' '+e.stack)}finally{
    d.trainingPending=trainingCampEnabled&&!d.fields.length&&!d.mainText.length;
    d.recognizing=false;queueRecent(d);
    if(docs.includes(d)){if(doc()===d&&page==='editor'){key=d.fields[0]?.key||(d.status?'statusClock':'amount');render();if(!trainingCampEnabled&&!d.fields.length&&!d.status)msg('未识别出清晰字段，可在属性中复核或框选')}else renderList()}
   }
  });
  tasks.push(ocrQueue);
 }
 if(!tasks.length&&!psdCount)msg('没有可读取的图片');await Promise.all(tasks);
}
$('#picker').onchange=e=>{enqueue(e.target.files);e.target.value=''};
document.addEventListener('paste',e=>{let files=Array.from(e.clipboardData?.files||[]);if(!files.length)files=Array.from(e.clipboardData?.items||[]).filter(i=>i.kind==='file').map(i=>i.getAsFile()).filter(Boolean);if(files.length){e.preventDefault();enqueue(files)}});
let dragDepth=0;document.addEventListener('dragenter',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();dragDepth++;document.body.classList.add('dragging')}});document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;document.body.classList.remove('dragging')}});document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;document.body.classList.remove('dragging');if(e.dataTransfer.files.length)enqueue(e.dataTransfer.files)});
const fontAliasGroups=[
 {apps:['苹果'],aliases:['Apple','果','果子','苹','平方','旧金山','库克','Tim','iPhone','iOS','iPad','Mac','苹方','SF','PF','苹果'],
  families:[/^mod(?:的苹方|pingfang)\+?text/,/^mod(?:的苹方|pingfang)\+?display/,/^(?:苹方|pingfangsc)/,/^sfprotext/,/^sfprodisplay/]},
 {apps:['京东'],aliases:['JD','Jingdong','狗东','刘强东','某东'],families:[/^(?:京东正黑|jdzheng)/,/^(?:新?京东金融数字体|finfont)/]},
 {apps:['淘宝'],aliases:['Taobao','某宝'],families:[/^alibabasans102v1taobao/,/^alibabafont/,/^alipaynumber/]},
 {apps:['今日水印相机'],aliases:['今日水印','Xhey'],families:[/^alimamashuheiti/,/^bebasdaka/,/^dinalternateelvis/,/^hyqiheix2/]},
 {apps:['美团'],aliases:['Meituan'],families:[/^mtnewdigitaldisplay/,/^meituandigitaltype/,/^mtfin/,/^meituantype/]},

 {aliases:['小米','Xiaomi','米','猴','MIUI','澎湃','雷军','小米兰亭','雷子','Are you OK','小爱同学','小爱','红米','Redmi'],
  families:[/^misans/,/^小米兰亭/]},
 {aliases:['华为','Huawei','鸿蒙','HarmonyOS Sans','加油China','加油','China','加油华为'],
  families:[/^(?:harmonyossans|鸿蒙黑体)/]},
 {aliases:['vivo','蓝厂','iQOO','田曦薇'],
  families:[/^vivosans/,/^汉仪vivo/]},
 {aliases:['OPPO','绿厂','黑厂','真我','一加','OnePlus','realme'],
  families:[/^opposans/]}
];
function normalizeFontName(value){
 return String(value??'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'');
}
function fontSearch(value){
 const query=normalizeFontName(value);
 const words=String(value??'').trim().split(/\s+/).map(normalizeFontName).filter(Boolean);
 const exactGroups=query?fontAliasGroups.filter(group=>[...(group.apps||[]),...group.aliases]
  .some(alias=>normalizeFontName(alias)===query)):[];
 const partialGroups=query?fontAliasGroups.filter(group=>!exactGroups.includes(group)&&
  group.apps?.some(app=>normalizeFontName(app).includes(query))):[];
 const rankIn=(face,groups)=>{
  const family=normalizeFontName(face.family),app=normalizeFontName(face.app);
  return groups.reduce((best,group)=>{
   const match=group.families.findIndex(pattern=>pattern.test(family));
   return Math.min(best,match>=0?match:(group.apps||[]).some(name=>normalizeFontName(name)===app)?group.families.length:Infinity);
  },Infinity);
 };
 return face=>{
  if(!query)return 30;
  const exact=rankIn(face,exactGroups);
  if(Number.isFinite(exact))return exact;
  if(normalizeFontName(face.app)===query)return 10;
  const partial=rankIn(face,partialGroups);
  if(Number.isFinite(partial))return 20+partial;
  const names=[face.family,face.style,[face.family,face.style].filter(Boolean).join(' '),face.fullName,face.postscriptName,face.file,face.localIdentity,face.app]
   .filter(Boolean).map(normalizeFontName);
  return names.some(name=>name.includes(query))||words.every(word=>names.some(name=>name.includes(word)))?30:-1;
 };
}
let fontQuery='';
function library(){
 const apps=['全部',...new Set(faces.map(f=>f.app))];
 $('#library').innerHTML='<div class="libwrap"><div class="libhead"><div><h1>字体库</h1><p class="libhint">'+faces.length+' 款本地字体　<button class="textbtn" id="oppoNotice">OPPO 字体授权</button></p></div><div class="libtools"><button class="border" id="importFontPack" title="导入字体文件或 zip/文件夹（无字包必备）">＋ 导入字体包</button><input type="search" id="fontQuery" aria-label="搜索字体或字重" placeholder="搜索字体或字重" value="'+esc(fontQuery)+'"></div></div><div class="filter fontFilters">'+apps.map(s=>'<button data-filter="'+esc(s)+'" aria-pressed="'+(s===filter)+'" class="'+(s===filter?'on':'')+'">'+esc(s)+'</button>').join('')+'</div><div id="fontRows"></div></div>';
 $('#oppoNotice').onclick=()=>modal('OPPO Sans 4.0 字体授权','<pre style="white-space:pre-wrap;max-height:45vh;overflow:auto">'+esc($('#oppoLicense').textContent)+'</pre>');
 $('#fontQuery').oninput=e=>{fontQuery=e.target.value;renderFontRows()};
 all('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;library()});
 renderFontRows();
}
function renderFontRows(){
 const groups=new Map(),rank=fontSearch(fontQuery);
 const matches=faces.filter(face=>filter==='全部'||face.app===filter)
  .map(face=>({face,rank:rank(face)})).filter(match=>match.rank>=0).sort((a,b)=>a.rank-b.rank);
 for(const {face} of matches){
  if(!groups.has(face.family))groups.set(face.family,[]);
  groups.get(face.family).push(face);
 }
 $('#fontRows').innerHTML=[...groups].map(([family,items])=>'<details open class="fontGroup"><summary>'+esc(family)+' <small>'+items.length+'</small></summary>'+items.map(f=>'<div class="fontLine"><span>'+esc(f.style)+'</span><span aria-label="字体样张" style="font-family:'+esc(isOppoFace(f.id)?'glyphOppo':f.id)+';font-weight:'+(f.weight||400)+'">0123.45</span><span class="fontStatus">已下载</span></div>').join('')+'</details>').join('')||'<p class="hint">没有匹配的字体</p>';
}
$('#exportBtn').onclick=()=>directExport([doc()]);$('#batchExport').onclick=()=>directExport(batchPages(),true);$('#previewExport').onclick=exportPreview;
function zoomTo(n,x,y){anchoredZoom(n,x,y)}
$('#zoomIn').onclick=()=>zoomTo(zoom+.05);$('#zoomOut').onclick=()=>zoomTo(zoom-.05);$('#fit').onclick=()=>{const v=$('#viewport'),fit=Math.min((v.clientHeight-68)/doc().h,(v.clientWidth-78)/doc().w);zoomTo(Math.abs(zoom-fit)<.006?.32:fit)};
function promptText(title,value,suffix,save,anchor=null){
 modal(title,'<form id="textPrompt"><input id="promptValue" aria-label="'+esc(title)+'" required value="'+esc(value)+'"><span>'+esc(suffix)+'</span> <button type="submit">确定</button></form>');
 if(anchor||['从图片取字重命名','未识别到文字，请输入名称','重命名素材'].includes(title)){const dialog=$('#dlg');dialog.classList.add('titlePrompt');enableAiDrag(dialog,anchor||$('#docname'),anchor?'right':'left');dialog.addEventListener('close',()=>dialog.classList.remove('titlePrompt'),{once:true})}
 const input=$('#promptValue');input.focus();input.select();$('#textPrompt').onsubmit=e=>{e.preventDefault();const v=input.value.trim();if(v){$('#dlg').close();save(v)}};
}
$('#docname').ondblclick=()=>{const d=doc();if(!d)return;const ext=d.name.match(/\.[^.]+$/)?.[0]||'';
 promptText('重命名素材',d.name.slice(0,d.name.length-ext.length),ext,name=>{d.name=name+ext;render()});
};
function localizedProductName(){
 return /^en(?:-|$)/i.test(document.documentElement.lang)?'SuperEasyPS':'P图不求人';
}
function syncProductName(){
 const brand=localizedProductName();
 $('#appBrand').textContent=brand;
 document.title=document.title.replace(/^(?:P图不求人|SuperEasyPS)/,brand);
}
syncProductName();
new MutationObserver(syncProductName).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
function imageStem(lines){
 const words=lines.filter(l=>/\p{L}/u.test(l.text)&&l.text.length>1);
 const title=words.slice().sort((a,b)=>b.h-a.h)[0]?.text.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,28);
 if(!title)return '';
 const counts=new Map(),skip=new Set(['详情','查看','立即','成功','用户','更多','设置','取消','确定']);
 let topic='',best=1;
 for(const {text} of words){
  const seen=new Set();for(let i=1;i<text.length;i++){
   const pair=text.slice(i-1,i+1);if(!/^\p{Script=Han}{2}$/u.test(pair)||skip.has(pair)||title.includes(pair)||seen.has(pair))continue;
   seen.add(pair);const n=(counts.get(pair)||0)+1;counts.set(pair,n);if(n>best){topic=pair;best=n}
  }
 }
 const now=new Date(),stamp=[now.getMonth()+1,now.getDate(),now.getHours(),now.getMinutes()].map(x=>String(x).padStart(2,'0')).join('');
 return [title,topic,stamp].filter(Boolean).join('_');
}
async function suggestImageName(d){
  const fields=editableFields(d).map(f=>({text:f.value||'',h:f.h}));
  let suggestion='';
  try{
   const canvas=await composedImage(d),bytes=await(await blobOf(canvas,'image/png')).arrayBuffer();
   const lines=billLines(await readBillText(bytes),1,1).filter(l=>l.confidence>=35);
   suggestion=imageStem(lines);
  }catch{}
  return suggestion||imageStem(fields);
}
$('#imageRename').onclick=async()=>{
 const d=doc(),btn=$('#imageRename');if(!d||d.recognizing||btn.disabled)return;
 btn.disabled=true;
 const ext=d.name.match(/\.[^.]+$/)?.[0]||'';
 try{
  const suggestion=await suggestImageName(d);if(doc()!==d)return;
  promptText(suggestion?'从图片取字重命名':'未识别到文字，请输入名称',suggestion||d.name.slice(0,d.name.length-ext.length),ext,value=>{
   const stem=value.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'');if(!stem)return;
   d.name=stem+ext;queueRecent(d);render();
  });
 }finally{btn.disabled=false}
};
function insertTextLayer(d,f){
 recordAi(d,'textLayers');d.aiSelection=null;f.key='addedText'+crypto.randomUUID();(d.mainText||=[]).push(f);key=f.key;mode='edit';draw=false;hand=false;render();
}
$('#newTextTool').onclick=()=>{if(!doc()||doc().recognizing)return;hand=false;draw='newText';board()};
function placeText(d,x,y,anchor=$('#newTextTool')){
 draw=false;board();promptText('添加文字','新文本','',async value=>{
  const font=harmonyPage(d)?'packharmony400':({'小米':'packmiRegular400','OPPO':'oppo4','华为':'packharmony400','荣耀':'packhonor400','vivo':'packvivo400'})[d.device]||'pf';
  await document.fonts.load(canvasFont(font));const px=Math.max(12,Math.round(d.w*.033)),m=measure(font,value);
  const f=prepare({key:'newText',role:'文本图层',original:value,addedText:true,font,x,y,w:m.w*px/100,h:m.h*px/100,defaultAlign:'left',color:'#191919',bg:'#ffffff'},{...d,device:'苹果',androidBillProfile:false});
  if(d===doc())insertTextLayer(d,{...f,font,refFont:font,px,basePx:px});
 },anchor);
}
let copiedLayer;
document.addEventListener('copy',e=>{
 if(e.target.closest('input,textarea,[contenteditable=true]')||!fld()?.addedText||page!=='editor')return;
 const token=crypto.randomUUID();copiedLayer={token,field:structuredClone(fld())};e.clipboardData.setData('application/x-glyphdesk-layer',token);e.clipboardData.setData('text/plain',fld().value);e.preventDefault();
});
document.addEventListener('paste',e=>{
 if(!doc()||doc().recognizing||page!=='editor'||e.target.closest('input,textarea,[contenteditable=true]')||!copiedLayer||e.clipboardData.getData('application/x-glyphdesk-layer')!==copiedLayer.token)return;
 e.preventDefault();insertTextLayer(doc(),structuredClone(copiedLayer.field));
});
$('#selectTool').onclick=()=>{draw=false;hand=false;board()};$('#handTool').onclick=()=>{draw=false;hand=true;board()};
let pointer=null;const vport=$('#viewport');
vport.onpointerdown=e=>{if(e.target.closest('input,.inlineEdit')||![0,1].includes(e.button))return;if(draw==='newText'&&!spaceDown&&e.button===0){const paper=e.target.closest('.paper');if(paper){const r=paper.getBoundingClientRect();e.preventDefault();placeText(doc(),(e.clientX-r.left)*doc().w/r.width,(e.clientY-r.top)*doc().h/r.height)}return}if(beginTextScale(e)||beginLayerMove(e))return;const p=e.target.closest('.paper')||(draw==='ai'&&$('#boardRow .paper'));if(draw&&p&&!spaceDown&&e.button===0){e.preventDefault();pointer={kind:'roi',avatar:draw==='avatar',body:draw==='body',p,x:e.clientX,y:e.clientY};const el=document.createElement('div');const radius=pointer.avatar?doc().avatarBounds?.radius:undefined;el.className=(pointer.avatar&&radius==null||draw==='circle')?'roi circleRoi':'roi';if(radius!=null)el.style.borderRadius=radius*zoom+'px';p.append(el);pointer.el=el;vport.setPointerCapture(e.pointerId)}else if(hand||spaceDown||e.button===1){e.preventDefault();pointer={kind:'pan',x:e.clientX,y:e.clientY,sx:vport.scrollLeft,sy:vport.scrollTop};vport.setPointerCapture(e.pointerId)}};
function roi(e){const r=pointer.p.getBoundingClientRect(), clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),x=clamp(pointer.x-r.left,0,r.width),y=clamp(pointer.y-r.top,0,r.height),ex=clamp(e.clientX-r.left,0,r.width),ey=clamp(e.clientY-r.top,0,r.height);if(pointer.avatar&&doc().avatarBounds?.radius==null||draw==='circle'){const s=Math.min(Math.abs(x-ex),Math.abs(y-ey));return [ex<x?x-s:x,ey<y?y-s:y,s,s]}return [Math.min(x,ex),Math.min(y,ey),Math.abs(x-ex),Math.abs(y-ey)]}
vport.onpointermove=e=>{if(!pointer)return;if(pointer.kind==='layer'){moveLayer(e);return}if(pointer.kind==='scale'){scaleText(e);return}if(pointer.kind==='pan'){vport.scrollLeft=pointer.sx+pointer.x-e.clientX;vport.scrollTop=pointer.sy+pointer.y-e.clientY}else{const scale=pointer.p.offsetWidth/pointer.p.getBoundingClientRect().width;const [x,y,w,h]=roi(e).map(v=>v*scale);Object.assign(pointer.el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})}};
async function readSelectedText(d,rect,input,fieldKey){
 let edited=false;
 input.addEventListener('input',()=>{edited=true},{once:true});
 input.placeholder='正在识别框内文字…';
 const valid=()=>!edited&&input.isConnected&&$('#dlg').open&&doc()===d;
 try{
  const im=await loadImg(d.src);
  if(!valid())return;
  const {x,y,w,h}=boundedBox(d,rect),scale=Math.min(2,1800/Math.max(w,h));
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
  const canvas=makeCanvas(width+16,height+16),ctx=canvas.getContext('2d');
  ctx.drawImage(im,x,y,1,1,0,0,1,1);
  const [r,g,b]=ctx.getImageData(0,0,1,1).data;
  ctx.fillStyle='rgb('+[r,g,b].join(',')+')';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(im,x,y,w,h,8,8,width,height);
  const blob=await blobOf(canvas,'image/png');
  for(const single of (w>2*h?[true,false]:[false,true])){
   if(!valid())return;
   const tsv=await readBillText(await blob.arrayBuffer(),single);
   const text=billLines(tsv,1,1).map(line=>line.words.reduce((s,v)=>{
    const t=v.text.trim();return s+(/[a-z0-9]$/i.test(s)&&/^[a-z]/i.test(t)?' ':'')+t;
   },'')).join('\n').trim();
   if(!valid())return;
   if(!text)continue;
   const billHeader=(d.app==='微信'||d.app==='支付宝')&&y<d.h*.45&&Math.abs(x+w/2-d.w/2)<d.w*.18;
   if((fieldKey==='amount'||billHeader)&&/^[+−–—-]?[0-9/,]+\.[0-9]{2}$/.test(text)){
    const ink=readInkLine(im,{x,y,w,h},text,'amount');
    if(!billAmountText.test(text)||ink&&text.length!==ink.columns.length){
     const amount=ink&&await verifyBillAmount(im,ink);
     if(!valid())return;
     // Leave an unverified numeric result for the user to transcribe.
     if(amount)input.value=d.app==='微信'?amount.replace(/^-/,'−'):amount;
     return;
    }
   }
   input.value=text;return;
  }
 }catch{}finally{if(valid())input.placeholder='可手动输入框内原文'}
}
vport.onpointerup=async e=>{if(!pointer)return;if(['layer','scale'].includes(pointer.kind)){if(pointer.id!==e.pointerId)return;const scaled=pointer.kind==='scale'&&pointer.moved;pointer=null;if(scaled)showInspector();return}if(pointer.kind==='roi'&&['rect','circle'].includes(draw)){const kind=draw,d=doc(),box=pointer.p.getBoundingClientRect(),[x,y,w,h]=roi(e);pointer.el.remove();pointer=null;draw=false;board();if(w>=2&&h>=2)await insertShape(d,kind,boundedBox(d,{x:Math.round(x*d.w/box.width),y:Math.round(y*d.h/box.height),w:Math.round(w*d.w/box.width),h:Math.round(h*d.h/box.height)}));return}if(pointer.kind==='roi'&&draw==='ai'){const box=pointer.p.getBoundingClientRect(),d=doc(),r=roi(e);pointer.el.remove();pointer=null;draw=false;board();if(r[2]>=3&&r[3]>=3)aiPanel(d,boundedBox(d,{x:r[0]*d.w/box.width,y:r[1]*d.h/box.height,w:r[2]*d.w/box.width,h:r[3]*d.h/box.height}));return}if(pointer.kind==='roi'){const paperRect=pointer.p.getBoundingClientRect(),r=roi(e),bodyRegion=pointer.body,avatarRegion=pointer.avatar;pointer.el.remove();pointer=null;if(r[2]<4||r[3]<3)return;let [x,y,w,h]=r.map((v,i)=>Math.round(v*(i%2?doc().h/paperRect.height:doc().w/paperRect.width)));const d=doc(),k=bodyRegion?'body':key;draw=false;board();if(avatarRegion){const radius=d.avatarBounds?.radius;
 chooseAvatarFile(d,radius==null?{x,y,size:Math.min(w,h,d.w-x,d.h-y)}:{x,y,w,h,radius});return}modal('标注'+(bodyRegion?'正文':names[k]),'<label class="control"><span>框内原文</span><textarea rows="2" id="roiVal" autocomplete="off" placeholder="正在识别框内文字…"></textarea></label><div class="dialogfoot"><button class="primary" id="roiSave">'+(bodyRegion?'添加正文':'开始叠合')+'</button></div>',regionTrigger||document.querySelector(bodyRegion?'#addBody':'#bind')||lastDialogTrigger);regionTrigger=null;const roiInput=$('#roiVal');roiInput.focus();void readSelectedText(d,{x,y,w,h},roiInput,k);$('#roiSave').onclick=async()=>{let value=$('#roiVal').value.trim();if(!value)return;if(k!=='date'&&!isValid({key:k,value})){msg('请按原图格式输入'+names[k]);return}const c=document.createElement('canvas');c.width=w;c.height=h;let ctx=c.getContext('2d');ctx.drawImage(await loadImg(d.src),x,y,w,h,0,0,w,h);let data=ctx.getImageData(0,0,w,h).data;let hx=v=>'#'+v.map(a=>a.toString(16).padStart(2,'0')).join(''),bg=[...data.slice(0,3)];d.theme=bg.reduce((a,b)=>a+b,0)<384?'深色':'浅色';let minx=w,maxx=0,miny=h,maxy=0,best=0,ink=bg;for(let i=0;i<data.length;i+=4){let rgb=[data[i],data[i+1],data[i+2]],delta=rgb.reduce((s,v,j)=>s+Math.abs(v-bg[j]),0);if(delta>120){let px=i/4%w,py=Math.floor(i/4/w);minx=Math.min(minx,px);maxx=Math.max(maxx,px);miny=Math.min(miny,py);maxy=Math.max(maxy,py)}if(delta>best){best=delta;ink=rgb}}if(maxx>=minx&&maxy>=miny){x+=minx;y+=miny;w=maxx-minx+1;h=maxy-miny+1}const field={key:k,original:value,x,y,w,h,color:hx(ink),bg:hx(bg)};if(bodyRegion){if(maxx<minx||maxy<miny){msg('框内没有找到清晰文字');return}
 const intersects=r=>x<r.x+r.w&&x+w>r.x&&y<r.y+r.h&&y+h>r.y;
 if([...d.fields,...d.mainText].some(intersects)){msg('这段文字已在重绘范围内');return}
 const bodies=await mixedAnnotationFields(d,await loadImg(d.src),{...field,key:'body'+d.mainText.length});for(const body of bodies){if(androidBrand(d)&&!alipayAmountAnnotation(d,body))applyWeight(body,await matchAndroidField(d,body));d.mainText.push(body)}$('#dlg').close();render();msg('已添加正文');return}
 if(k==='date'){if(!deriveDate(d,field,ctx,c)){msg('未能分开日期字形，请紧贴完整日期重新框选');return}if(androidBrand(d))for(const p of d.fields.filter(f=>['year','md'].includes(f.key)))applyWeight(p,await matchAndroidField(d,p));key='year'}else{const added=prepare(field,d);if(k==='statusClock'){const geo=statusGeometry(loadedImages.get(d.src));added.font=added.refFont=d.device==='OPPO'?'oppo4':'sfSemi';if(geo&&Math.abs(geo.box.x-x)<w*.25&&Math.abs(geo.box.y-y)<h*.4)added.icon=geo.icon;if(d.device==='OPPO')added.icon=oppoStatusIcon(loadedImages.get(d.src),added);d.status=added}else d.fields.push(added);if(androidBrand(d))applyWeight(added,await matchAndroidField(d,added));else if(k==='amount'&&d.app==='微信')await fitWeight(d,added)}mode='align';$('#dlg').close();render();reveal()}}else pointer=null};
vport.onpointercancel=()=>{pointer?.el?.remove();pointer=null};
document.addEventListener('keydown',e=>{if((primaryMod(e))&&e.key.toLowerCase()==='o'){e.preventDefault();$('#picker').click()}if(e.key==='Escape'&&draw){draw=false;board()}});
let resizeTimer;window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(paint,80)});

