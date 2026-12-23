const localProductFontNames=LOCAL_PRODUCT_FONT_NAMES;
let localProductFontLoad;
function loadLocalProductFonts(){
 localProductFontLoad??=Promise.all(Object.entries(localProductFontNames).map(async ([id,{names,weight}])=>{
  try{
   const font=new FontFace(id,names.map(name=>'local('+JSON.stringify(name)+')').join(','),
    weight?{weight}:{});
   // Never register a failed face. Canvas and the OCR paths can then use
   // their normal fallback without document.fonts.load() rejecting.
   await font.load();
   document.fonts.add(font);
  }catch{}
 }));
 return localProductFontLoad;
}
