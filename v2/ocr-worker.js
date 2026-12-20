let engine,api;
async function recognize(event){
 const {model,image,singleLine}=event.data;
 try{
  if(!api){
   engine=await TesseractCore({TesseractProgress:()=>{}});
   engine.FS.writeFile('chi_sim.traineddata',new Uint8Array(model));
   api=new engine.TessBaseAPI();
   if(api.Init(null,'chi_sim',1)!==0)throw Error('字库加载失败');

  }
  api.SetVariable('tessedit_char_whitelist',event.data.whitelist||'');
  api.SetPageSegMode(singleLine?7:11);
  engine.FS.writeFile('/input',new Uint8Array(image));
  if(api.SetImageFile(1,0)!==0)throw Error('无法读取图片');
  api.Recognize(null);
  self.postMessage({tsv:api.GetTSVText()});
 }catch(error){self.postMessage({error:String(error)})}
}
self.onmessage=recognize;
