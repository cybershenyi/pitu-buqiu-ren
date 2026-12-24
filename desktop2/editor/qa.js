if(window.__PITU_QA__)(async()=>{
 try{
  await workspaceBoot;
  if(docs.length||Object.keys(trainingSamples).length!==3||$('.fieldlist'))throw Error('unexpected startup data');
  testEditor('clean startup');
  const c=makeCanvas(720,960),ctx=c.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,720,960);ctx.fillStyle='#222';ctx.font='38px sans-serif';ctx.fillText('Sample 123',60,120);
  const bytes=await blobOf(c,'image/png');
  await importFiles([new File([bytes],'sample.png',{type:'image/png'})]);await ocrQueue;
  if(!doc()||doc().ocrFailed||doc().w!==720)throw Error('sample import');
  testEditor('import');
  const exported=await exportBlob(doc(),Date.now(),'image/png');
  const decoded=await createImageBitmap(exported);
  if(decoded.width!==720||decoded.height!==960)throw Error('export dimensions');
  testEditor('PASS');
 }catch(e){testEditor('FAIL '+String(e)+' '+e.stack)}
})();
