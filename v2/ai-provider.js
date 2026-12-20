async function requestAiImage(args,signal,transport=fetch){
 const {provider,key,model,prompt,image,mask}=args;
 let url,body;const headers={Authorization:'Bearer '+key};
 if(provider==='openai'){
  url='https://api.openai.com/v1/images/edits';body=new FormData();
  body.set('model',model);body.set('prompt',prompt);body.set('size','auto');
  body.set('image',await (await fetch(image)).blob(),'input.png');
  body.set('mask',await (await fetch(mask)).blob(),'mask.png');
 }else if(provider==='seedream'){
  url='https://ark.cn-beijing.volces.com/api/v3/images/generations';headers['Content-Type']='application/json';
  body=JSON.stringify({model,prompt,image,size:'2K',watermark:false,response_format:'b64_json',output_format:'png'});
 }else throw Error('未知图像服务');
 const res=await transport(url,{method:'POST',headers,body,signal,redirect:'error'});
 const json=await res.json().catch(()=>({}));
 if(!res.ok)throw Error(json.error?.message||'图像服务请求失败（'+res.status+'）');
 const bytes=json.data?.[0]?.b64_json;if(typeof bytes!=='string'||!bytes.length)throw Error('服务未返回有效图像');return {bytes,usage:json.usage||null};
}
