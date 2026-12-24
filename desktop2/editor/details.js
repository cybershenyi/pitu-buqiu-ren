(()=>{
 document.querySelector('#center .lens')?.remove();
 document.querySelector('body > footer').append(document.querySelector('.titleQuick'));
 // Re-present the complete source-resolution surface after a burst of WebKit tile resizes.
 const nav=document.querySelector('.menubar nav');
 const toolbar=document.querySelector('.viewActions');
 const footer=document.querySelector('body > footer .footerRight');
 const back=nav.querySelector('[data-page=editor]');
 back.textContent='返回编辑';
 nav.before(toolbar);
 nav.className='fontSwitch';footer.prepend(nav);
 const rename=document.querySelector('#imageRename');
 document.querySelector('#assets .sectionlabel span').replaceWith(rename);
 document.querySelector('.canvashead').hidden=true;
 let settle;
 const observer=new ResizeObserver(()=>{
  clearTimeout(settle);
  settle=setTimeout(()=>{
   const surface=document.querySelector('#boardRow canvas.overlay');
   if(!surface||surface.closest('.sweeping'))return;
   const fresh=surface.cloneNode(false);
   fresh.getContext('2d').drawImage(surface,0,0);
   surface.replaceWith(fresh);
  },110);
 });
 const row=document.querySelector('#boardRow');
 const watch=()=>{observer.disconnect();const paper=row.querySelector('.paper');if(paper)observer.observe(paper)};
 new MutationObserver(watch).observe(row,{childList:true});watch();

 const button=document.getElementById('modelSettings');
 button.textContent='识别详情';
 button.title='查看本图的匹配依据和字体来源';
 const quick=document.getElementById('quickModels');
 if(quick){quick.textContent='识别详情';quick.title=button.title}
 const labels={review:'相似候选，未自动套用',ambiguous:'多个候选，未自动套用',unknown:'未找到相似样本',exact:'精确匹配'};
 button.onclick=async()=>{
  const d=doc(),hit=d?.lookup;
  const [info,lib]=await Promise.all([window.__TAURI__.core.invoke('summary'),desktopFiles.trainingLibrary('read')]);
  if(d!==doc())return;
  const sample=lib.profiles[d?.trainingId||d?.importHash]||lib.profiles[hit?.id];
  const fields=d?editableFields(d):[];
  const items=[
   ['当前训练库',lib.name],['合并后配置数',Object.keys(lib.profiles).length],
   ['内置相似匹配索引',info.refs+' 张'],
   ['图片',d?.name||'请选择图片'],
   ['识别方式',d?.recognitionMode==='ocr'?'通用识别':d?.usedProfile?'已应用训练配置':labels[hit?.status]||'无本次识别记录']
  ];
  const pending=fields.filter(f=>f.needsReview).length;
  if(pending)items.push(['待复核',pending+' 项，可以直接编辑']);
  if(d?.restoredAnnotations)items.push(['已恢复本机标注',d.restoredAnnotations+' 项']);
  if(d?.missingFonts?.length)items.push(['缺少本机字体',missingFontNames(d.missingFonts).join('、')+'。请自行下载并安装后重新打开应用。']);
  if(hit)items.push(['Rust 查询',hit.ms.toFixed(1)+' ms']);
  if(d)items.push(['页面',[d.app,d.system,d.device].filter(Boolean).join(' · ')],['可编辑字段',fields.length]);
  if(hit?.status==='review'&&sample)items.push(['候选来源',[sample.app,sample.system,sample.device].filter(Boolean).join(' · ')]);
  if(d?.usedProfile&&sample)items.push(['字体策略',sample.explicitFonts?'保留指定字体':'按页面推断']);
  const rows=items.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('');
  const fonts=[...new Set(fields.map(f=>f.font).filter(Boolean))].map(id=>{
   const face=faces.find(f=>f.id===id);
   return '<li>'+esc(face?[face.family,face.style].filter(Boolean).join(' · '):id)+'</li>';
  }).join('');
  modal('识别详情','<section class="matchDetails"><dl>'+rows+'</dl>'+
    (fonts?'<h3>字段指定的字体</h3><ul>'+fonts+'</ul>':'')+
    '<p>新导入的图片使用通用识别。对同一张原图保存过的本机手工标注会一并恢复。</p></section>',button);
 };
})();
