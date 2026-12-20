// 导入字体包：把字体文件/文件夹/zip 里的字体注册进 faces + document.fonts。
// 全量包与无字包都可用；无字包靠它补齐缺失字体。纯前端，依赖已内嵌的 fflate。
(function(){
  const FONT_EXT=/\.(ttf|otf|ttc|otc|woff2?)$/i;
  const ZIP_EXT=/\.(zip)$/i;
  // 从文件名猜 postscript/family 名，用于匹配 faces 表里的 file 字段
  function guessFamily(name){
    return name.replace(FONT_EXT,'').replace(/[-_]+/g,' ').trim().toLowerCase();
  }
  function norm(s){return String(s||'').replace(/[^a-z0-9]/gi,'').toLowerCase()}

  // 已有的字体 id：按 meta.file / family / localIdentity 匹配，尽量复用训练样本用的 id
  function matchFaceId(name){
    const n=norm(name);
    // 1) 文件名精确匹配 meta.file（去扩展名）
    let hit=faces.find(f=>f.file&&norm(f.file)===n);
    if(hit)return hit.id;
    // 2) family 名匹配
    hit=faces.find(f=>f.family&&norm(f.family)===n);
    if(hit)return hit.id;
    // 3) file 去掉字重后缀的模糊匹配
    hit=faces.find(f=>f.file&&n.includes(norm(f.file))||f.file&&norm(f.file).includes(n));
    if(hit)return hit.id;
    return null;
  }

  async function registerBytes(name,bytes){
    // 一个字体文件可能对应多个 faces（同文件不同字重），为每个匹配到的 id 注册
    const ids=[];
    const n=norm(name);
    const matched=faces.filter(f=>f.file&&norm(f.file)===n);
    const id=matchFaceId(name)||('userFont_'+Array.from(name,ch=>ch.codePointAt(0).toString(16)).join('_'));
    const candidates=matched.length?matched.map(f=>f.id):[id];
    for(const fid of candidates){
      try{
        const buf=bytes.slice();
        const face=new FontFace(fid,buf);
        await face.load();
        document.fonts.add(face);
        if(!faces.some(f=>f.id===fid))faces.push({id:fid,family:name.replace(FONT_EXT,''),style:'导入',app:'导入',file:name});
        ids.push(fid);
      }catch(e){/* 单个字体失败不影响其它 */}
    }
    return ids;
  }

  async function handleFiles(fileList){
    const results=[],errors=[];
    const files=Array.from(fileList||[]);
    for(const file of files){
      try{
        if(ZIP_EXT.test(file.name)){
          const u8=new Uint8Array(await file.arrayBuffer());
          const unzipped=window.fflate&&window.fflate.unzipSync?window.fflate.unzipSync(u8):null;
          if(!unzipped){errors.push(file.name+'：解压组件不可用');continue}
          for(const [path,data] of Object.entries(unzipped)){
            const base=path.split('/').pop();
            if(!FONT_EXT.test(base))continue;
            const ids=await registerBytes(base,data);
            results.push(base+'（'+(ids.length||'未注册')+'）');
          }
        }else if(FONT_EXT.test(file.name)){
          const ids=await registerBytes(file.name,new Uint8Array(await file.arrayBuffer()));
          results.push(file.name+'（'+(ids.length||'未注册')+'）');
        }
      }catch(e){errors.push(file.name+'：'+(e&&e.message||'读取失败'))}
    }
    return {results,errors};
  }

  function showDialog(){
    modal('导入字体包',
      '<p class="hint">选择字体文件、整个文件夹，或字体包 zip（自动识别 ttf / otf / woff / ttc）。导入后字体会出现在字体库，并尽量对应到原字体名。</p>'+
      '<div class="dialogfoot" style="flex-wrap:wrap;justify-content:flex-start">'+
      '<label class="border" style="height:auto;padding:8px 14px;cursor:pointer">选择字体文件<input hidden id="fpFiles" type="file" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple></label>'+
      '<label class="border" style="height:auto;padding:8px 14px;cursor:pointer">选择文件夹<input hidden id="fpDir" type="file" webkitdirectory directory multiple></label>'+
      '<label class="border" style="height:auto;padding:8px 14px;cursor:pointer">选择 zip 字体包<input hidden id="fpZip" type="file" accept=".zip"></label>'+
      '</div>'+
      '<p class="hint" id="fpStatus" style="min-height:1.6em"></p>'
    );
    const status=document.getElementById('fpStatus');
    const run=async list=>{
      if(!list||!list.length)return;
      status.textContent='正在导入 '+list.length+' 项…';
      const {results,errors}=await handleFiles(list);
      status.textContent='已导入 '+results.length+' 个字体'+(errors.length?('，失败 '+errors.length+' 个：'+errors.slice(0,3).join('；')):'')+'。';
      if(typeof renderFontRows==='function'&&document.getElementById('fontRows'))renderFontRows();
      // 刷新字体库的计数与列表
      try{if(document.querySelector('[data-page=library]')?.dataset.page==='library'&&typeof library==='function')library()}catch(e){}
    };
    document.getElementById('fpFiles').onchange=e=>run(e.target.files);
    document.getElementById('fpDir').onchange=e=>run(e.target.files);
    document.getElementById('fpZip').onchange=e=>run(e.target.files);
  }

  // 事件委托：library() 每次重建 DOM，故绑在 document 上
  document.addEventListener('click',e=>{
    if(e.target.closest('#importFontPack')){e.preventDefault();showDialog()}
  });
})();
