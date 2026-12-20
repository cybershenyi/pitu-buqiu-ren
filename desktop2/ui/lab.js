'use strict';
const $=id=>document.getElementById(id);
const invoke=window.__TAURI__.core.invoke;
const system=matchMedia('(prefers-color-scheme: dark)');
const dark=value=>document.documentElement.classList.toggle('dark',value);
dark(system.matches);
system.onchange=e=>dark(e.matches);
$('theme').onclick=()=>document.documentElement.classList.toggle('dark');
const labels={exact:'精确命中',review:'相似候选 · 请核对',ambiguous:'多个候选相近，暂不采用',unknown:'未找到匹配'};
function show(result){
 $('state').textContent=labels[result.status];
 const p=result.profile;
 const items=p?[['应用',p.app],['系统',p.system],['设备',p.device],['字段数',p.fields],['字体策略',p.explicit?'样本指定':'允许推断']]:[];
 items.push(['查询耗时',result.ms.toFixed(1)+' ms']);
 $('detail').replaceChildren();
 for(const [label,value] of items){
  const dt=document.createElement('dt'),dd=document.createElement('dd');
  dt.textContent=label;dd.textContent=value??'未标注';$('detail').append(dt,dd);
 }
}
let url,ready=false;
async function inspect(file){
 if(!ready||$('choose').disabled||!file)return;
 $('choose').disabled=true;
 $('detail').replaceChildren();
 $('state').textContent='识别中…';
 $('name').textContent=file.name;
 $('preview').hidden=true;$('empty').hidden=false;
 if(url)URL.revokeObjectURL(url);
 try{
  if(file.size>32*1024*1024)throw Error('图片超过 32 MiB');
  const result=await invoke('inspect',await file.arrayBuffer());
  url=URL.createObjectURL(file);
  $('preview').src=url;
  await $('preview').decode();
  $('preview').hidden=false;$('empty').hidden=true;
  show(result);
 }catch(e){$('state').textContent=e.message||String(e)}
 finally{$('choose').disabled=false}
}
$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{inspect(e.target.files[0]);e.target.value=''};
window.ondragover=e=>{e.preventDefault();$('drop').classList.add('drag')};
window.ondragleave=()=>$('drop').classList.remove('drag');
window.ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');inspect(e.dataTransfer.files[0])};
async function init(){
 const info=await invoke('summary');
 for(const id of ['count','refs'])$(id).textContent=info[id];
 if(info.skipped)$('missing').textContent='已跳过 '+info.skipped+' 个缺失或不匹配的原件';
 $('state').textContent='等待导入';
 ready=true;$('choose').disabled=false;
 if(info.smoke){
  let ok=true;
  for(const mode of [false,true]){
   dark(mode);
   await new Promise(resolve=>setTimeout(resolve,300));
   const canvas=document.createElement('canvas');
   const blob=await new Promise(resolve=>canvas.toBlob(resolve));
   await inspect(new File([blob],'test.png',{type:'image/png'}));
   ok &&= $('state').textContent===labels.unknown&&!$('preview').hidden&&$('choose').getBoundingClientRect().width>0;
  }
  await invoke('smoke_done',{ok});
 }
}
init().catch(e=>$('state').textContent=String(e));
