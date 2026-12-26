for(const style of ['Regular','Medium']){
 const family='BinanceNova-'+style;
 const id='binanceNova'+style;
 if(!window.__PITU_LOCAL_FONTS__)document.fonts.add(new FontFace(id,'url("android-fonts/'+family+'.ttf")'));
 faces.push({id,family:'Binance Nova',style,file:family,app:'币安'});
}
// Experimental, on-device annotation. Only geometry, labels and typography are stored.
const trainingCampEnabled = true;
// 700 是真正打包的 SF Pro Rounded Bold；其余字重无打包文件，保留为系统回退（当前无样本使用）。
if(!window.__PITU_LOCAL_FONTS__)document.fonts.add(new FontFace('sfRounded700','url("android-fonts/SF-Pro-Rounded-Bold.otf")'));
faces.push({id:'sfRounded700',family:'SF Rounded',style:'Bold',weight:700,app:'系统',file:'SF-Pro-Rounded-Bold.otf'});
for(const [weight,style] of [[500,'Medium'],[600,'Semibold'],[650,'Semibold · 650']]){
 faces.push({id:'sfRounded'+weight,family:'SF Rounded',style,weight,app:'系统',file:'系统圆角字体（回退）'});
}

if(!window.__PITU_LOCAL_FONTS__)document.fonts.add(new FontFace('barcodeMenlo','local("Menlo-Regular"),local("Menlo"),local("DejaVu Sans Mono"),url("android-fonts/DroidSansMono.ttf")'));
faces.push({id:'barcodeMenlo',family:'Menlo',style:'Regular',weight:400,file:'Menlo-Regular',app:'微信'});
if(!window.__PITU_LOCAL_FONTS__)document.fonts.add(new FontFace('droidMono','url("android-fonts/DroidSansMono.ttf")'));
faces.push({id:'droidMono',family:'Droid Sans Mono',style:'Regular',file:'DroidSansMono.ttf',app:'Android'});
const displayFaces=[
 {id:'taxInter',family:'Inter',style:'Medium',weight:500,file:'Inter.ttf',app:'个人所得税'},
 {id:'taxRoboto',family:'Roboto',style:'Regular',weight:400,file:'Roboto.ttf',app:'个人所得税'},
 {id:'taxSourceHan',family:'思源黑体 CN',style:'Regular',weight:400,file:'SourceHan.otf',app:'个人所得税'},
 {id:'sfDisplayUltralight',family:'SF Pro Display',style:'Ultralight',file:'SF-Pro-Display-Ultralight.otf',app:'系统'},
 {id:'sfDisplayThin',family:'SF Pro Display',style:'Thin',file:'SF-Pro-Display-Thin.otf',app:'系统'},
 {id:'sfDisplayLight',family:'SF Pro Display',style:'Light',file:'SF-Pro-Display-Light.otf',app:'系统'},
 {id:'sfDisplayMedium',family:'SF Pro Display',style:'Medium',file:'SF-Pro-Display-Medium.otf',app:'系统'},
 {id:'sfDisplaySemibold',family:'SF Pro Display',style:'Semibold',file:'SF-Pro-Display-Semibold.otf',app:'系统'},
 {id:'sfDisplayBold',family:'SF Pro Display',style:'Bold',file:'SF-Pro-Display-Bold.otf',app:'系统'},
 {id:'sfDisplayHeavy',family:'SF Pro Display',style:'Heavy',file:'SF-Pro-Display-Heavy.otf',app:'系统'},
 {id:'sfDisplayBlack',family:'SF Pro Display',style:'Black',file:'SF-Pro-Display-Black.otf',app:'系统'}
];
for(const face of displayFaces){
 if(!window.__PITU_LOCAL_FONTS__)document.fonts.add(new FontFace(face.id,'url("android-fonts/'+face.file+'")'));
 faces.push(face);
}

faces.push(...[{"id": "tbRg", "family": "Alibaba Sans 102 v1 TaoBao", "style": "Regular", "weight": 400, "file": "AlibabaSans102_v1_TaoBao-Rg.ttf", "app": "淘宝"}, {"id": "tbMd", "family": "Alibaba Sans 102 v1 TaoBao", "style": "Medium", "weight": 500, "file": "AlibabaSans102_v1_TaoBao-Md.ttf", "app": "淘宝"}, {"id": "tbBd", "family": "Alibaba Sans 102 v1 TaoBao", "style": "Bold", "weight": 700, "file": "AlibabaSans102_v1_TaoBao-Bd.ttf", "app": "淘宝"}]);
faces.push(...[{"id": "modPFTextLight", "family": "mod的苹方+text", "style": "Light", "weight": 300, "app": "iOS", "file": "modPFTextLight.otf"}, {"id": "modPFTextMedium", "family": "mod的苹方+text", "style": "Medium", "weight": 500, "app": "iOS", "file": "modPFTextMedium.otf"}, {"id": "modPFTextRegular", "family": "mod的苹方+text", "style": "Regular", "weight": 400, "app": "iOS", "file": "modPFTextRegular.otf"}, {"id": "modPFTextSemibold", "family": "mod的苹方+text", "style": "Semibold", "weight": 600, "app": "iOS", "file": "modPFTextSemibold.otf"}, {"id": "modPFTextThin", "family": "mod的苹方+text", "style": "Thin", "weight": 100, "app": "iOS", "file": "modPFTextThin.otf"}, {"id": "modPFDisplayLight", "family": "mod的苹方+display", "style": "Light", "weight": 300, "app": "iOS", "file": "modPFDisplayLight.otf"}, {"id": "modPFDisplayMedium", "family": "mod的苹方+display", "style": "Medium", "weight": 500, "app": "iOS", "file": "modPFDisplayMedium.otf"}, {"id": "modPFDisplayRegular", "family": "mod的苹方+display", "style": "Regular", "weight": 400, "app": "iOS", "file": "modPFDisplayRegular.otf"}, {"id": "modPFDisplaySemibold", "family": "mod的苹方+display", "style": "Semibold", "weight": 600, "app": "iOS", "file": "modPFDisplaySemibold.otf"}]);
function paragraphFace(d,text,role='',base='pf'){
 if(d.system!=='iOS'||!/[\p{Script=Han}]/u.test(text))return null;
 if(d.app==='微信'&&/收款人|付款人|对方|昵称|商户|^姓名$/.test(role)&&/[!-~]/.test(text))return 'modPFTextRegular';
 const prose=/提示正文|段落/.test(role)||Array.from(text).length>=16&&/[，。！？；：、,.!?]/.test(text)||Array.from(text).length>=26;
 if(!prose||/金额|单号|地址|时间|卡号/.test(role))return null;
 const variant=/标题|展示/.test(role)?'Display':'Text';
 const style=/semi|bold/i.test(base)?'Semibold':/medium/i.test(base)?'Medium':/light/i.test(base)?'Light':'Regular';
 return 'modPF'+variant+style;
}
faces.push({id:'campDIN',family:'DIN Next LT Pro',style:'Medium Condensed',weight:500,app:'王者营地',file:'camp-din.ttf'});
function savedRegions(hash){
 if(!trainingCampEnabled||!hash)return [];
 try{return JSON.parse(localStorage.getItem('sample-regions:'+hash)||'[]')}catch{return []}
}
// Adjacent masked identifiers inherit calibrated numeric typography from the same detail column.
function numericPeer(profile,f){
 if(profile.explicitFonts)return null;
 if(profile.system!=='iOS'||!/^\d+[ *＊]+\d+$/.test(f.original)||!/[＊*]/.test(f.original))return null;
 const peers=profile.fields.filter(p=>p.dateInkFit&&Math.abs(p.x-f.x)<=f.h&&Math.abs(p.y-f.y)<=8*p.h&&f.h>=.7*p.h&&f.h<=1.3*p.h);
 return peers.sort((a,b)=>Math.abs(a.y-f.y)-Math.abs(b.y-f.y))[0];
}
const replacedTrainingProfiles=new Map();
let externalTrainingRead=0;
async function refreshExternalTraining(){
 if(!window.desktopFiles?.trainingLibrary)return null;
 const request=++externalTrainingRead;
 let library;
 try{library=await desktopFiles.trainingLibrary('read')}
 catch{return null}
 if(request!==externalTrainingRead||!library)return null;
 for(const [hash,previous] of replacedTrainingProfiles){
  if(previous===undefined)delete trainingSamples[hash];
  else trainingSamples[hash]=previous;
 }
 replacedTrainingProfiles.clear();
 for(const [hash,profile] of Object.entries(library.profiles||{})){
  replacedTrainingProfiles.set(hash,trainingSamples[hash]);
  trainingSamples[hash]=profile;
  if(profile.pixelKey)psdTrainingSizes.add(profile.pixelKey.split(':')[0]);
 }
 return library.name;
}

const trainingLibraryButton=$('#trainingLibraryBtn');
if(window.desktopFiles?.trainingLibrary){
 trainingLibraryButton.hidden=false;
 trainingLibraryButton.onclick=showTrainingLibrary;
}
function showTrainingLibrary(){
 modal('训练库','<div id="trainingLibraryPanel"><p class="hint">保留最近导入的三个版本。重新导入原图即可应用当前版本。</p><ul id="trainingVersions"></ul><p id="trainingLibraryStatus" role="status" hidden></p><div class="dialogfoot"><button id="importTrainingLibrary" type="button" class="primary">导入训练库</button></div></div>',trainingLibraryButton);
 const panel=$('#trainingLibraryPanel'),list=$('#trainingVersions'),status=$('#trainingLibraryStatus'),importButton=$('#importTrainingLibrary');
 function renderVersions(library){
  list.innerHTML=library.versions.length?library.versions.map(v=>'<li><div><strong class="trainingFileName">'+esc(v.name)+'</strong><small>'+esc(new Date(v.importedAt).toLocaleString(uiLanguage==='en'?'en':'zh-CN'))+' · '+v.count+' '+(uiLanguage==='en'?'samples':'个样本')+'</small></div>'+
   (v.id===library.active?'<span class="trainingActive">当前版本</span>':'<button type="button" class="border" data-training-activate="'+esc(v.id)+'">切换到此版本</button>')+'</li>').join(''):'<li class="hint">当前使用内置训练库</li>';
 }
 async function run(action,id){
  const buttons=Array.from(panel.querySelectorAll('button'));
  buttons.forEach(button=>button.disabled=true);
  status.hidden=true;
  try{
   const library=await desktopFiles.trainingLibrary(action,id);
   if(!library)return;
   if(action!=='list')await refreshExternalTraining();
   if(!panel.isConnected)return;
   renderVersions(library);
   if(action!=='list'){
    status.textContent=action==='import'?'已导入训练库':'已切换训练库';
    status.hidden=false;
    importButton.focus();
   }
  }catch(error){
   if(!panel.isConnected)return;
   status.textContent=error.message.replace(/^Error invoking remote method '[^']+': Error: /,'');
   status.hidden=false;
  }finally{buttons.forEach(button=>button.disabled=false)}
 }
 importButton.onclick=()=>run('import');
 list.onclick=event=>{
  const button=event.target.closest('[data-training-activate]');
  if(button)run('activate',button.dataset.trainingActivate);
 };
 run('list');
}

function trainedStyle(d,profile,f){
  const font=profile.explicitFonts?f.font:harmonyPage(d)?harmonyFace(f):(paragraphFace(d,f.original,f.role,f.font)||f.font);
  const rounded=f.roundedStyle;
  if(d.app==='电话'&&d.system==='iOS'&&macKeys&&rounded&&faces.some(face=>face.id===rounded.font&&/^sfRounded/.test(face.id)))
   return {...f,...rounded};
  return {...f,font};
}
async function applyTraining(d){
 // Keep the source file hash separate from the selected library key.
 let id=d.importHash;
 if(!trainingSamples[id]&&d.lookup?.status==='exact'&&trainingSamples[d.lookup.id])id=d.lookup.id;
 let profile=trainingSamples[id];
 if(!profile&&!["review","ambiguous"].includes(d.lookup?.status)){
  const fingerprint=await psdTrainingKey(loadedImages.get(d.src)).catch(()=>null);
  if(fingerprint){
   const matches=Object.entries({...chatTrainingSamples,...trainingSamples}).filter(([,v])=>v.pixelKey===fingerprint);
   if(matches.length===1)[id,profile]=matches[0];
  }
 }
 if(!profile)return false;
 d.trainingId=id;
 Object.assign(d,{app:profile.app,system:profile.system,device:profile.device||(profile.system==='iOS'?'苹果':'待确认'),layout:profile.layout,fieldLayout:true,theme:profile.theme||(profile.app==='电话'?'深色':'浅色'),evidence:'原图样本标注',wechatLayout:profile.layout,trainedLayout:true});
 if(profile.dateParts)d.dateParts=structuredClone(profile.dateParts);
 const image=profile.productImage;
 if(image&&[image.x,image.y,image.w,image.h,image.radius].every(Number.isInteger)&&
    image.x>=0&&image.y>=0&&image.w>0&&image.h>0&&image.x+image.w<=d.w&&image.y+image.h<=d.h&&
    image.radius>=0&&image.radius<=Math.min(image.w,image.h)/2)
  d.avatarBounds={...image,product:true};
 if(Array.isArray(profile.chatAvatars)){
  const avatars=profile.chatAvatars.filter(b=>typeof b?.id==='string'&&/^[a-z]+[0-9]+$/.test(b.id)&&
   ['left','right'].includes(b.group)&&[b.x,b.y,b.w,b.h,b.radius,b.visibleTop].every(Number.isInteger)&&
   b.x>=0&&b.y>=0&&b.w>0&&b.h>0&&b.radius>=0&&b.radius<=Math.min(b.w,b.h)/2&&
   b.visibleTop>=0&&b.visibleTop<b.h&&b.x+b.w<=d.w&&b.y+b.h<=d.h);
  if(avatars.length)d.chatAvatars=avatars;
 }
 recognizePageFont(d,profile.fields);
 const trainedFields=profile.fields.map(f=>trainedStyle(d,profile,f));
 await ensureTrainingFonts(d,trainedFields);
 const fields=trainedFields.map(raw=>{
  const peer=numericPeer(profile,raw);
  const f=prepare(raw.chatBubble?{...raw,chatBubble:{...raw.chatBubble}}:raw,d);f.font=f.refFont=peer?.font||raw.font;
  if(peer)f.numericPeer=peer.key;
  f.px=f.basePx=raw.designPx&&(raw.sampledTitle||raw.font==='barcodeMenlo')?raw.designPx*d.w/1239:100*f.h/measure(f.font,f.original).h;
  if(raw.trainedEm)f.px=f.basePx=raw.trainedEm;
  if(raw.badgeBox){
   f.designPx=53.23469543457031*1239/1440;
   f.px=f.basePx=f.designPx*d.w/1239;
   f.tracking=f.baseTracking=f.px*.02;
  }
  if(f.paragraphText&&(!Array.isArray(f.wrappedRows)||f.wrappedRows.length<2||
      !Number.isFinite(f.paragraphText.width)||f.paragraphText.width<=0||f.paragraphText.width>d.w))
   delete f.paragraphText;
  f.color=f.refColor=raw.color;return f;
 });
 const bubbles=fields.filter(f=>f.chatBubble).map(f=>f.chatBubble);
 for(const [i,box] of bubbles.entries())box.maxHeight=Math.max(box.h,(bubbles[i+1]?.y??d.h-d.w*.20)-box.y-8);
 d.fields=fields.filter(f=>f.key!=='statusClock');d.status=fields.find(f=>f.key==='statusClock');
 if(profile.groups.length)d.ticketGroups=profile.groups.map(g=>{
  const parts=g.keys.map(k=>profile.fields.find(f=>f.key===k));
  if(g.leadingImage)parts.unshift(g.leadingImage);
  if(g.trailingImage)parts.push(g.trailingImage);
  return {right:g.right,parts,redrawTogether:g.redrawTogether,eraseBand:g.eraseBand,...(g.pill?{pill:{...g.pill}}:{})};
 });
 return true;
}
function applyTrainingOverlay(d,profile){
 if(profile?.overlayAnnotations!==true||profile.manualAnnotations!==true)return;
 const fields=profile.fields.filter(f=>f.x>=0&&f.y>=0&&f.x+f.w<=d.w&&f.y+f.h<=d.h);
 if(!fields.length)return;
 const overlaps=(a,b)=>sameTextRow(a,b)&&
  Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>=Math.min(a.w,b.w)*.5;
 const shadowed=f=>fields.some(region=>region.key===f.key||overlaps(region,f));
 const sourceGaps=new Set(d.fields.filter(f=>f.timestampSourceGaps&&
  fields.some(raw=>raw.key===f.key&&raw.original===f.original&&raw.font===f.font&&overlaps(raw,f))).map(f=>f.key));
 if(d.dateParts?.some(shadowed))delete d.dateParts;
 d.fields=d.fields.filter(f=>!shadowed(f));
 d.mainText=d.mainText.filter(f=>!shadowed(f));
 if(d.ticketGroups)d.ticketGroups=d.ticketGroups.filter(g=>!g.parts.some(shadowed));
 Object.assign(d,{app:profile.app,system:profile.system,device:profile.device,layout:profile.layout,
  theme:profile.theme,restoredAnnotations:true,usedProfile:true,trainingId:d.importHash});
 for(const raw of fields){
  const field=prepare(raw,d);
  const size=raw.trainedEm||100*raw.h/measure(raw.font,raw.original).h;
  Object.assign(field,{font:raw.font,refFont:raw.font,px:size,basePx:size,color:raw.color,refColor:raw.color});
  if(sourceGaps.has(raw.key))Object.assign(field,{timestampSourceGaps:true,sourceSlots:true});
  d.fields.push(field);
 }
}
function restoreRegions(d){
 const regions=savedRegions(d.importHash);
 if(!regions.length)return;
 const groups=new Map();
 if(d.recognitionMode==='ocr'){
  const overlap=(a,b)=>{
   const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
   const h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
   return w>=Math.min(a.w,b.w)*.72&&h>=Math.min(a.h,b.h)*.72&&sameTextRow(a,b);
  };
  const shadowed=new Set([...d.mainText,...d.fields.filter(f=>/^scan/.test(f.key))]
   .filter(f=>regions.some(region=>overlap(f,region))).map(f=>f.key));
  d.fields=d.fields.filter(f=>!shadowed.has(f.key));
  d.mainText=d.mainText.filter(f=>!shadowed.has(f.key));
  if(d.ticketGroups)d.ticketGroups=d.ticketGroups.filter(g=>!g.parts.some(f=>shadowed.has(f.key)));
 }
 const occupied=new Set(editableFields(d).map(f=>f.key));
 let nextKey=0;
 for(const region of regions){
  const prev=d.recognitionMode==='ocr'?null:d.mainText.find(f=>f.key===region.key);
  const prepared=prepare(region,d);
  Object.assign(prepared,region,{value:region.original,refFont:region.font,basePx:region.px,refColor:region.color,baseEdge:region.edge});
  upgradeBillAmount(d,prepared);
  if(prev)Object.assign(prev,prepared);
  else{
   while(occupied.has(prepared.key))prepared.key='body'+nextKey++;
   occupied.add(prepared.key);
   d.mainText.push(prepared);
  }
  if(region.groupKey){if(!groups.has(region.groupKey))groups.set(region.groupKey,[]);groups.get(region.groupKey).push(prepared)}
 }
 for(const parts of groups.values())if(parts.length>1)(d.ticketGroups||=[]).push({parts});
 d.restoredAnnotations=regions.length;
}
function campPanel(d){
 modal('训练营','<p>框住一行文字，输入图上的原文，再到属性里校准字体和位置。保存后，在这台电脑重新导入同一张原图即可复用。</p><div class="dialogfoot"><button class="border" id="campMark">框选正文</button><button class="primary" id="campSave">保存本图标注</button></div>');
 $('#campMark').onclick=e=>{regionTrigger=dialogAnchor(e.currentTarget);$('#dlg').close();draw='body';hand=false;board()};
 $('#campSave').onclick=()=>{
  if(!d.importHash){msg('无法取得图片指纹');return}
  const regions=d.mainText.filter(f=>/^body\d+(?:Run\d+)?$/.test(f.key)&&!f.addedText).map(f=>{
   const r={};for(const prop of ['key','groupKey','original','role','x','y','w','h','color','bg','px','font','edge','tracking','aa','textAlign','dx','dy'])if(f[prop]!=null)r[prop]=f[prop];return r;
  });
  if(!regions.length){msg('请先框选正文');return}
  try{localStorage.setItem('sample-regions:'+d.importHash,JSON.stringify(regions));$('#dlg').close();msg('已保存 '+regions.length+' 段本机标注')}catch{msg('本机存储空间不足或不可用')}
 };
}
function campEntry(){
 const d=doc();if(!trainingCampEnabled||!d||d.recognizing)return;
 const b=document.createElement('button');b.type='button';b.className='textbtn';b.textContent='训练营';b.onclick=()=>campPanel(d);
 $('#addBody')?.after(b);
 if(d.trainingPending&&!$('#dlg').open){d.trainingPending=false;campPanel(d)}
}

function annotationFont(d,text){
 if(harmonyPage(d))return 'packharmony400';
 if(androidBrand(d))return 'oppo4';
 return /^[\x20-\x7e–—−]+$/.test(text)?'sfText':'pf';
}
function alipayAmountAnnotation(d,f){
 return d.app==='支付宝'&&hasAmountParts(f)&&!f.groupKey;
}
function upgradeBillAmount(){}
async function prepareAnnotation(d,field){
 const amount=alipayAmountAnnotation(d,field);
 const font=d.uniformBillFont&&field.defaultAlign==='left'?'pf':field.reportFont&&/^\d+(?:[./:-]\d+)*$/.test(field.original)?'helv':
  amount?'aliBill':(d.app==='闲鱼'||/[*＊]{2,}/.test(field.original)?field.font:null)||paragraphFace(d,field.original,field.role,field.font)||annotationFont(d,field.original);
 if(typeof resolveLocalRenderFont==='function'&&font==='xianyuBeta')await resolveLocalRenderFont(font,field.original.replace(/¥/g,''));
 await document.fonts.load(canvasFont(font),field.original);
 metricStore.delete(font+'|'+field.original);
 const body=prepare({...field,font},d);
 if(d.uniformBillFont&&field.defaultAlign==='left')body.font=body.refFont=font;
 body.refColor=body.color=field.color;
 if(body.reportFont&&field.original.length>=4){
  const tracking=(field.w-measure(font,field.original).w*body.px/100)/(field.original.length-1);
  if(Math.abs(tracking)<=2)body.baseTracking=body.tracking=Math.round(tracking*10)/10;
 }
 if(amount){
  await document.fonts.load(canvasFont('aliCredit'),field.original);
  await fitWeight(d,body,['aliBill','aliCredit'],[0],true);
 }
 return body;
}

async function splitIosCallTimestamp(d,im,ink){
 if(d.app!=='电话'||d.system!=='iOS')return null;
 const match=/^(\d{4}\/\d{1,2}\/\d{1,2})\s*[·.・•]\s*([01]?\d|2[0-3])[:：]([0-5]\d)$/.exec(ink.field.original.replace(/\s+/g,''));
 if(!match)return null;
 const [,date,hour,minute]=match,time=hour+':'+minute;
 const cols=ink.columns,index=date.length;
 if(cols.length!==index+1+time.length)return null;
 const dot=cols[index],dateEnd=cols[index-1][1],timeStart=cols[index+1][0];
 if(dot[0]-dateEnd<ink.field.h*.16||timeStart-dot[1]<ink.field.h*.16)return null;

 function piece(start,end,text,key){
  const [left]=cols[start],right=cols[end-1][1];
  const {y,h}=ink.field;
  const box=readInkLine(im,{x:left,y,w:right-left,h},text,key)?.field;
  return box&&box.x>=left-1&&box.x+box.w<=right+1?box:null;
 }
 const dateBox=piece(0,index,date,'callLogDate'+d.fields.length);
 const dotBox=piece(index,index+1,'·','callLogSeparator'+d.fields.length);
 const timeBox=piece(index+1,cols.length,time,'callLogTime'+d.fields.length);
 if(!dateBox||!dotBox||!timeBox||dotBox.h>ink.field.h*.35)return null;
 await document.fonts.load(canvasFont('sfText'),date+time);
 const rowEm=100*dateBox.h/measure('sfText',date).h;
 function calibrated(box,role,start,end){
  const f=prepare({...box,role,font:'sfText'},d);
  const m=measure(f.font,f.original);
  f.trainedEm=f.px=f.basePx=rowEm;
  f.tracking=f.baseTracking=(f.w-m.w*f.px/100)/(f.original.length-1);
  f.trainedGlyphStarts=cols.slice(start,end).map(c=>c[0]-f.x);
  return f;
 }
 const dateField=calibrated(dateBox,'通话日期',0,index);
 const timeField=calibrated(timeBox,'通话时间',index+1,cols.length);
 (d.ticketGroups||=[]).push({right:true,parts:[dateField,{...dotBox,font:'sfText',locked:true},timeField]});
 return [dateField,timeField];
}

async function scanUnknownLines(d,im,lines,{review=false}={}){
 const controls=/^(?:返回|关闭|完成|确定|取消|提交|保存|下一步|上一步|更多|搜索|切换订单|联系不上司机|司机服务问题|行程费用纠纷|如何保障乘客安全|出行|快送|顺风车可以预约吗|反馈进度|热门问题|订单问题|服务问题|收费问题|优惠券无法使用|.*(?:支持开票吗|支持开发票吗))$/;
 const occupied=[...d.fields,...d.mainText,...savedRegions(d.importHash)].flatMap(f=>f.wrappedRows||[f]);
 if(d.status)occupied.push(d.status);
 const intersects=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 const ctx=makeCanvas(im.width,im.height).getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,0,0);
 const pixel=(x,y)=>ctx.getImageData(Math.min(im.width-1,Math.max(0,Math.round(x))),Math.min(im.height-1,Math.max(0,Math.round(y))),1,1).data;
 const distance=(a,b)=>Math.max(...[0,1,2].map(i=>Math.abs(a[i]-b[i])));
 // The iOS home indicator is a wide dark band below the final report row.
 let reportBottom=im.height;
 if(d.reportTitle)for(let y=Math.floor(im.height*.965);y<im.height;y++){
  let dark=0;
  for(let x=Math.floor(im.width*.25);x<im.width*.75;x+=4){
   const p=pixel(x,y);
   if(Math.max(p[0],p[1],p[2])<85)dark+=4;
  }
  if(dark>im.width*.32){reportBottom=y;break}
 }
 for(const line of lines){
  if(d.reportTitle&&line.y<d.reportTitle.y-line.h*.35)continue;
  const groups=[];
  for(const word of line.words){
   const last=groups.at(-1)?.at(-1);
   if(!last||word.x-last.x-last.w>line.h*1.35)groups.push([]);
   groups.at(-1).push(word);
  }
  const lineFields=[];
  for(const words of groups){
   const box=union(words),text=words.map((word,i)=>((i&&word.x-words[i-1].x-words[i-1].w>box.h*.15&&/[a-z0-9]$/i.test(words[i-1].text)&&/^[a-z0-9]/i.test(word.text))?' ':'')+word.text).join('').trim();
   if(controls.test(text)||!/[\p{L}\p{N}]/u.test(text)||words.every(w=>w.confidence<40)||occupied.some(f=>intersects(f,box)))continue;
   const {x,y,w,h}=box,cx=x+w/2;
   const inside=pixel(cx,y-h*.16),above=pixel(cx,y-h*1.15),below=pixel(cx,y+h*2.15);
   // A centered caption on a shallow contrasting fill is usually a button.
   if(w<d.w*.46&&distance(above,below)<8&&distance(inside,above)>9&&distance(pixel(cx,y+h*1.16),inside)<8)continue;
   const nearIndicator=box.y+box.h+Math.ceil(box.h*.12)>=reportBottom;
   if(box.y>=reportBottom)continue;
   const source=nearIndicator?{...box,h:Math.min(box.h,Math.floor((reportBottom-box.y-2)/1.12))}:box;
   const ink=readInkLine(im,source,text,'scan'+d.fields.length);
   if(!ink)continue;
   const money=normalizedMoneyOcr(im,ink.field);
   if(money)ink.field.original=money;
   const mask=d.system==='iOS'&&!money?await recoverMaskedOcr(im,ink.field):null;
   if(mask)Object.assign(ink.field,mask);
   const callTimestamp=await splitIosCallTimestamp(d,im,ink);
   if(callTimestamp){d.fields.push(...callTimestamp);occupied.push(ink.field);continue}
   const centered=groups.length===1&&box.w>=d.w*.20&&Math.abs(cx-d.w/2)<=d.w*.025;
   const reportFont=Boolean(d.reportTitle&&box.y>d.reportTitle.y+d.w*.1);
   const raw={...preserveColoredInk(im,ink.field),role:review?'识别文字 · 待复核':'识别文本',
    needsReview:review,reportFont,defaultAlign:centered?'center':undefined};
   const fields=await (mask||/[*＊]{2,}/.test(raw.original)?prepareAnnotation(d,{...raw,font:'pf'}).then(f=>[f]):mixedAnnotationFields(d,im,raw)).catch(()=>[prepare(raw,d)]);
   if(review)for(const f of fields)f.needsReview=true;
   d.fields.push(...fields);occupied.push(...fields);lineFields.push(...fields);
  }
  // Adjacent OCR fragments on one baseline share the width change of earlier edits.
  const sorted=lineFields.sort((a,b)=>a.x-b.x),joined=[];
  for(const f of sorted){
   const prev=joined.at(-1)?.at(-1);
   if(!prev||f.x-prev.x-prev.w>1.8*line.h||Math.abs(f.y+f.h-prev.y-prev.h)>.5*line.h)joined.push([]);
   joined.at(-1).push(f);
  }
  for(const parts of joined.filter(group=>group.length>1)){
   const keys=new Set(parts.map(f=>f.key));
   d.ticketGroups=(d.ticketGroups||[]).filter(g=>!g.parts.every(p=>keys.has(p.key)));
   if(!d.ticketGroups.some(g=>g.parts.some(p=>keys.has(p.key))))d.ticketGroups.push({parts:parts.map(f=>({...f}))});
  }
 }
}

async function mixedAnnotationFields(d,im,raw){
 const text=raw.original;
 if(paragraphFace(d,text,raw.role,raw.font)||!/\p{Script=Han}/u.test(text)||!/[0-9]/.test(text))return [await prepareAnnotation(d,raw)];
 const runs=text.match(/[\p{Script=Han}]+|[0-9]+(?:[.:][0-9]+)*|[A-Za-z]+|[^\p{Script=Han}0-9A-Za-z]+/gu);
 const runFont=s=>d.uniformBillFont&&raw.defaultAlign==='left'?'pf':raw.reportFont&&/^\d+(?:[.:]\d+)*$/.test(s)?'helv':annotationFont(d,s);
 await Promise.all(runs.map(s=>document.fonts.load(canvasFont(runFont(s)),s)));
 const tile=ticketRegion(im,raw),{width,height,data}=tile;
 const rgb=hex=>hex.match(/\w\w/g).map(v=>parseInt(v,16));
 const bg=rgb(raw.bg.slice(1)),fg=rgb(raw.color.slice(1));
 const threshold=Math.max(8,Math.max(...bg.map((v,i)=>Math.abs(v-fg[i])))*.48);
 const tops=Array(width).fill(height),bottoms=Array(width).fill(-1);
 for(let x=0;x<width;x++)for(let y=0;y<height;y++){
  const i=(y*width+x)*4;
  if(bg.some((v,k)=>Math.abs(data[i+k]-v)>threshold)){tops[x]=Math.min(tops[x],y);bottoms[x]=y}
 }
 const advances=runs.map(s=>{metricCtx.font=canvasFont(runFont(s));return metricCtx.measureText(s).width});
 const total=advances.reduce((a,b)=>a+b,0);
 let advance=0,left=0;
 const fields=[];
 for(const [i,s] of runs.entries()){
  advance+=advances[i];
  const ideal=width*advance/total;
  let right=width;
  if(i<runs.length-1){
   const target=Math.max(left+1,Math.min(width-1,Math.round(ideal)));
   right=target;
   let best=Infinity;
   for(let x=Math.max(left+1,Math.floor(target-height*.32));x<=Math.min(width-1,Math.ceil(target+height*.32));x++){
    const cost=Math.abs(x-ideal)+(bottoms[x]>=0&&bottoms[x-1]>=0?height:0);
    if(cost<best){best=cost;right=x}
   }
  }
  let l=right,r=left,t=height,b=-1;
  for(let x=left;x<right;x++)if(bottoms[x]>=0){l=Math.min(l,x);r=x;t=Math.min(t,tops[x]);b=Math.max(b,bottoms[x])}
  if(b>=t&&s.trim()){
   const key=raw.key+'Run'+i;
   fields.push(await prepareAnnotation(d,{...raw,key,role:(raw.role||'正文')+' · '+s,original:s,x:raw.x+l,y:raw.y+t,w:r-l+1,h:b-t+1,groupKey:raw.key}));
  }
  left=right;
 }
 if(fields.length>1)(d.ticketGroups||=[]).push({parts:fields.map(f=>({...f})),center:raw.defaultAlign==='center'});
 return fields.length?fields:[await prepareAnnotation(d,raw)];
}
