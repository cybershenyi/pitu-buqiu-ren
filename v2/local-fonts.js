const localProductFontNames=LOCAL_PRODUCT_FONT_NAMES;
const localFaceFiles=new Set();
const localMissingFaces=new Set();
const localFileRequests=new Map();
const localRenderChecks=new Map();
let localProductFontLoad;

async function registerInstalledFace(id,names,weight,preferredFile){
 const bytes=await window.desktopFiles.systemFontBytes(names,preferredFile);
 const font=new FontFace(id,bytes,weight?{weight}:{});
 await font.load();
 for(const previous of document.fonts)if(previous.family===id)document.fonts.delete(previous);
 document.fonts.add(font);
 localFaceFiles.add(id);
 localMissingFaces.delete(id);
 localRenderChecks.clear();
 metricStore.clear();inkMidpoints.clear();inkCache.clear();ocrGlyphs.clear();
}

function loadInstalledFace(id,definition){
 if(!window.desktopFiles?.systemFontBytes)return Promise.resolve(false);
 if(!localFileRequests.has(id)){
  localFileRequests.set(id,registerInstalledFace(id,definition.names,definition.weight,definition.preferredFile).then(()=>true,()=>false));
 }
 return localFileRequests.get(id);
}

function loadLocalProductFonts(){
 localProductFontLoad??=Promise.all(Object.entries(localProductFontNames).map(async ([id,definition])=>{
  const {names,weight,exactFile}=definition;
  if(exactFile&&window.desktopFiles?.systemFontBytes){
   await loadInstalledFace(id,definition);
   return;
  }
  try{
   const font=new FontFace(id,names.map(name=>'local('+JSON.stringify(name)+')').join(','),
    weight?{weight}:{});
   await font.load();
   document.fonts.add(font);
  }catch{}
 }));
 return localProductFontLoad;
}

function fieldFontSample(field,value=field.value||field.original){
 if(field.font==='xianyuBeta'&&/^¥[\d,.]+$/.test(value||''))return value.slice(1);
 return (field.key==='year'||field.key==='md')&&/\d/.test(value||'')?value.replace(/[^0-9]/g,''):value;
}
function localFontRenderState(id,text){
 if(id==='system'||!id||!text?.trim()||/^sfRounded(500|600|650)$/.test(id))return '';
 const sample=Array.from(new Set(Array.from(text).filter(ch=>ch.trim()))).slice(0,10).join('');
 const tag=id+'|'+sample;
 if(localRenderChecks.has(tag))return localRenderChecks.get(tag);
 const c=document.createElement('canvas');c.width=420;c.height=56;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.textBaseline='alphabetic';
 function paint(family){
  ctx.clearRect(0,0,c.width,c.height);
  ctx.font=fontWeight(id)+' 32px '+family;
  ctx.fillText(sample,2,42);
  return new Uint32Array(ctx.getImageData(0,0,c.width,c.height).data.buffer);
 }
 const same=(a,b)=>a.every((pixel,i)=>pixel===b[i]);
 const primary=fontFamily({font:id},true).split(',')[0];
 const [plain,serifStack]=/\p{Script=Han}/u.test(sample)?
  ['\"PingFang SC\",\"Microsoft YaHei\",sans-serif','\"Songti SC\",SimSun,serif']:['monospace','serif'];
 const withMono=paint(primary+','+plain),withSerif=paint(primary+','+serifStack);
 const mono=paint(plain),serif=paint(serifStack);
 const fallback=same(withMono,mono)&&same(withSerif,serif);
 const state=fallback?'fallback':!same(withMono,withSerif)?'partial':localFaceFiles.has(primary)?'verified':'system';
 if(localRenderChecks.size>150)localRenderChecks.clear();
 localRenderChecks.set(tag,state);
 return state;
}

function fontCoversHan(id,han){
 return Array.from(han).every(ch=>['verified','system'].includes(localFontRenderState(id,ch)));
}

async function resolveLocalRenderFont(id,text){
 await loadLocalProductFonts();
 const primary=fontFamily({font:id},true).split(',')[0];
 const definition=localProductFontNames[primary];
 const state=localFontRenderState(id,text);
 if(state==='fallback'&&definition&&!definition.exactFile)await loadInstalledFace(primary,definition);
 const resolved=localFontRenderState(id,text);
 if(resolved==='fallback'&&!localMissingFaces.has(primary)){
  if(!localFaceFiles.has(primary))localMissingFaces.add(primary);
  metricStore.clear();inkMidpoints.clear();inkCache.clear();ocrGlyphs.clear();
 }
 return resolved;
}
