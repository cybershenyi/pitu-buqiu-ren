const psdFontTraining={screens:{},priors:{"支付宝|number":["aliBill","pf","sfText","packharmony400","packhonor400"],"|number":["wcMedium","aliBill","sfText","sfSemi","packharmony400"],"|han":["pf","pfSemi","oppo4","pfMedium","taxSourceHan"],"微信|number":["wcMedium","sfText","packharmony400","sfSemi","packmiRegular400"],"猫眼|han":["pf"],"猫眼|number":["helv"],"|mixed":["packharmony400","modPFTextRegular","packmiRegular400","pf","packvivo400"],"|latin":["sfText"],"微信|mixed":["modPFTextRegular","packharmony400"],"支付宝|han":["pf"],"滴滴|number":["wcMedium"],"微信|han":["pf"],"个人所得税|number":["sfSemi"]}};
const correctedReportKey='',vivoLegacyKey='',uniformBillKey='',rewardProfiles={};
const chatSampleSizes=new Set(Object.values(chatTrainingSamples).map(sample=>sample.pixelKey.split(':',1)[0]));
const psdTrainingSizes=new Set([...Object.keys(psdFontTraining.screens),...Object.keys(rewardProfiles),...Object.values(chatTrainingSamples).map(sample=>sample.pixelKey),correctedReportKey,uniformBillKey,vivoLegacyKey].map(key=>key.split(':',1)[0]));

function psdFontTextKind(value){
 const text=value.normalize('NFKC').replace(/[−–—]/g,'-').trim();
 if(/\p{Script=Han}/u.test(text))return /[a-z\d]/i.test(text)?'mixed':'han';
 if(/^[\d()\s/,.:%*+¥$-]+$/.test(text)&&/\d/.test(text))return 'number';
 return /[a-z]/i.test(text)?'latin':'';
}

const psdTrainingKeys=new WeakMap();
function psdTrainingKey(im){
 if(!im)return Promise.resolve(null);
 if(!psdTrainingKeys.has(im))psdTrainingKeys.set(im,readPsdTrainingKey(im));
 return psdTrainingKeys.get(im);
}
async function readPsdTrainingKey(im){
 const size=im.width+'x'+im.height;
 if(!psdTrainingSizes.has(size)||!crypto.subtle)return null;
 const c=makeCanvas(im.width,im.height);
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(im,0,0);
 const rgba=ctx.getImageData(0,0,im.width,im.height).data;
 const side=96, signature=new Uint8Array(side*side*4);
 for(let y=0;y<side;y++){
  const row=Math.floor((y+.5)*im.height/side)*im.width;
  for(let x=0;x<side;x++){
   const offset=(row+Math.floor((x+.5)*im.width/side))*4;
   signature.set(rgba.subarray(offset,offset+4),(y*side+x)*4);
  }
 }
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',signature)),n=>n.toString(16).padStart(2,'0')).join('');
 return size+':'+hash;
}

async function psdTrainingProfile(im){
 const key=await psdTrainingKey(im).catch(()=>null);
 return {vivoLegacy:key===vivoLegacyKey,regions:psdFontTraining.screens[key]||[],lines:[],correctedReport:key===correctedReportKey,uniformBill:key===uniformBillKey,reward:rewardProfiles[key]};
}

async function psdTrainingRegions(im){
 return (await psdTrainingProfile(im)).regions;
}

function psdFieldFontHints(regions, field, kind){
 return regions.flatMap(([font,type,x,y,r,b])=>{
  if(type!==kind)return [];
  const area=Math.max(0,Math.min(r,field.x+field.w)-Math.max(x,field.x))*
   Math.max(0,Math.min(b,field.y+field.h)-Math.max(y,field.y));
  const union=(r-x)*(b-y)+field.w*field.h-area;
  return union>0&&area/union>=.5?[font]:[];
 });
}

async function addPsdTrainingFields(d,im,regions,lines){
 if(!regions.length||!lines.length)return;
 const fields=editableFields(d).concat(d.ticketGroups?.flatMap(group=>group.parts)||[]);
 let remaining=8;
 for(const line of lines){
  if(!remaining)break;
  const original=/\p{Script=Han}/u.test(line.text)?line.text:line.words.map(word=>word.text).join(' ').trim();
  const kind=psdFontTextKind(original);
  if(line.confidence<72||!kind||original.length<2||original.length>28||
     !psdFieldFontHints(regions,line,kind).length)continue;
  const overlaps=fields.some(f=>line.x<f.x+f.w&&line.x+line.w>f.x&&line.y<f.y+f.h&&line.y+line.h>f.y);
  if(overlaps)continue;
  const ink=readInkLine(im,line,original,'body'+d.mainText.length);
  if(!ink||!psdFieldFontHints(regions,ink.field,kind).length)continue;
  const newFields=await mixedAnnotationFields(d,im,{...preserveColoredInk(im,ink.field),role:'PSD 样本文字'});
  d.mainText.push(...newFields);
  fields.push(...newFields);
  remaining--;
 }
}

// Compare the top of the source digit separately because the stem alone is similar across these faces.
async function matchIosDateOne(d,im){
 if(d.system!=='iOS'||!d.dateParts?.length)return null;
 const fields=d.fields.filter(f=>['year','md','time'].includes(f.key));
 const year=fields.find(f=>f.key==='year');
 if(!year)return null;
 const glyphs=d.dateParts.flatMap(part=>/^\d+$/.test(part.s)&&part.s.includes('1')?
  (sourceDigits(im,{...part,original:part.s,bg:part.bg||year.bg,refColor:part.color||year.refColor})||[]).filter(g=>g.digit==='1'):[]);
 if(glyphs.length<2)return null;
 const candidates=['pf','sfText','sfDisplay','helv'];
 const scores=await Promise.all(candidates.map(async font=>{
  const loaded=await document.fonts.load(canvasFont(font),'1').catch(()=>[]);
  if(!loaded.some(face=>face.family.replace(/["']/g,'')===font))return [font,Infinity];
  const metric=measure(font,'1');
  let loss=0;
  for(const g of glyphs){
   const w=g.inkRight-g.inkLeft,h=g.bottom-g.top+1;
   const source=g.c.getContext('2d').getImageData(g.inkLeft-g.x,g.top,w,h).data;
   const px=100*h/metric.h;
   const drawn=raster({font,refFont:font,px,basePx:px,aa:'smooth',tracking:0,edge:0},{w,h,s:'1'},'1','#000');
   const comparison=makeCanvas(w,h),ctx=comparison.getContext('2d');
   ctx.drawImage(drawn.c,3,3,Math.ceil(drawn.w),h,0,0,w,h);
   const alpha=ctx.getImageData(0,0,w,h).data;
   let error=0;
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4+3;
    error+=Math.abs(alpha[i]-source[i])*(y<h*.42?2:1);
   }
   loss+=error/(255*w*h)+.16*Math.abs(Math.log((w/h)/(metric.w/metric.h)));
  }
  return [font,loss/glyphs.length];
 }));
 scores.sort((a,b)=>a[1]-b[1]);
 return scores[0][1]<.18&&scores[0][1]<scores[1][1]*.78?scores[0][0]:null;
}

function setCalibratedFace(d,field,font){
 field.font=field.refFont=font;
 const sample=field.key==='md'?d.dateParts?.[2]:field;
 const value=field.key==='md'?sample?.s:field.original;
 if(sample&&value)field.px=field.basePx=Math.round(1000*sample.h/measure(font,value).h)/10;
}

async function applyPsdFontTraining(d,im,training){
 if(d.trainedLayout||d.known)return;
 const grouped=new Set(d.ticketGroups?.flatMap(group=>group.parts.map(part=>part.key))||[]);
 const regions=training?.regions||await psdTrainingRegions(im).catch(()=>[]);

 await addPsdTrainingFields(d,im,regions,training?.lines||[]);
 if(d.uniformBillFont){
  const fields=[...d.fields.filter(f=>['year','md','time','order','merchantOrder'].includes(f.key)),
   ...d.mainText.filter(f=>f.defaultAlign==='left')];
  await document.fonts.load(canvasFont('pf'));
  for(const f of fields){
   setCalibratedFace(d,f,'pf');
   if(f.defaultAlign!=='left'||f.original.length<4||!/^\p{Script=Han}+$/u.test(f.original))continue;
   const metric=measure('pf',f.original),width=metric.w*Math.min(f.w/metric.w,f.h/metric.h);
   const spacing=(f.w-width)/(f.original.length-1);
   if(spacing<=2)f.tracking=f.baseTracking=Math.round(spacing*10)/10;
  }
  return;
 }
 const dateFont=!d.reportTitle&&await matchIosDateOne(d,im);
 if(dateFont)for(const field of d.fields.filter(f=>['year','md','time'].includes(f.key))){
  if(!field.dateInkFit&&!field.designPx)setCalibratedFace(d,field,dateFont);
 }
 let exactBudget=12, generalBudget=8;
 for(const field of [...d.fields,...d.mainText]){
  if(field.reportFont||!field.original||field.original.length<2||field.original.length>28||field.w*field.h>55000||
     field.dateInkFit||field.keepRunMetrics||field.designPx||field.amountPair||field.glyphSpacing||
     field.key==='md'||field.key==='year'||field.key==='date'||field.clock||field.badgeBox)continue;
  const kind=psdFontTextKind(field.original);
  if(!kind)continue;
  const exact=psdFieldFontHints(regions,field,kind);
  if(grouped.has(field.key)&&!exact.length)continue;
  if(kind==='mixed'&&!exact.length)continue;
  const general=psdFontTraining.priors[d.app+'|'+kind]||
   (d.app==='待确认'?psdFontTraining.priors['|'+kind]:null)||[];
  if(exact.length&&exactBudget<=0||!exact.length&&(generalBudget<=0||!/^scan/.test(field.key)))continue;
  const timestamp=/^(?:\d{4}[年/.\-]\d{1,2}[月/.\-]\d{1,2}|\d{1,2}[:：]\d{2}(?:[:：]\d{2})?$)/.test(field.original.trim());
  const dateOrPhone=timestamp||d.app==='电话'&&d.system==='iOS';
  const candidates=[...new Set(exact.length?exact:general.slice(0,3))]
   .filter(font=>font!==field.refFont&&(!dateOrPhone||!/^ali(?:Bill|Credit)$/.test(font))&&faces.some(face=>face.id===font));
  if(!candidates.length)continue;
  if(exact.length)exactBudget--;else generalBudget--;
  const available=(await Promise.all(candidates.map(async font=>{
   try{
    const loaded=await document.fonts.load(canvasFont(font),field.original);
    return loaded.some(face=>face.family.replace(/["']/g,'')===(isOppoFace(font)?'glyphOppo':font))?font:null;
   }catch{return null}
  }))).filter(Boolean);
  if(!available.length)continue;
  const baseline={...field};
  const originalFit=await fitWeight(d,baseline,[field.refFont],[field.edge||0],true);
  const revised={...field};
  const revisedFit=await fitWeight(d,revised,available,[0],true);
  if(!originalFit||!revisedFit||revisedFit.error>=originalFit.error*(exact.length?.94:.88))continue;
  for(const key of ['font','refFont','px','basePx','edge','baseEdge','edgeX','edgeY'])field[key]=revised[key];
 }
}
