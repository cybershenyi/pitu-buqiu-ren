async function openExportCrop(d,onChange){
 const anchor=dialogAnchor($('#cropExport')),dlg=document.createElement('dialog');dlg.className='cropSheet';
 dlg.innerHTML='<h2>裁切图片</h2><p>拖动框选保留区域，也可输入像素值。</p><div class="cropSurface"><canvas></canvas></div><div class="aiMargins">'+['X','Y','宽','高'].map((s,i)=>'<label>'+s+'<input type="number" data-crop="'+i+'" step="1"></label>').join('')+'</div><div class="dialogfoot"><button class="textbtn" data-reset-crop>恢复整图</button><button class="border" data-cancel>取消</button><button class="primary" data-apply>应用裁切</button></div>';
 document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove(),{once:true});dlg.showModal();enableAiDrag(dlg,anchor);
 const canvas=dlg.querySelector('canvas'),values=Array.from(dlg.querySelectorAll('input')),full={x:0,y:0,w:d.w,h:d.h};
 let r={...(d.exportCrop||full)},start;
 dlg.querySelector('[data-cancel]').onclick=()=>dlg.close();
 const source=await composedImage(d);if(!dlg.isConnected)return;
 const k=Math.min(1,900/d.w,680/d.h);canvas.width=Math.max(1,Math.ceil(d.w*k));canvas.height=Math.max(1,Math.ceil(d.h*k));
 function paintBox(){
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();ctx.scale(k,k);ctx.drawImage(source,0,0);ctx.beginPath();ctx.rect(0,0,d.w,d.h);ctx.rect(r.x,r.y,r.w,r.h);ctx.fillStyle='#0008';ctx.fill('evenodd');ctx.strokeStyle='#43ba94';ctx.lineWidth=2/k;ctx.strokeRect(r.x,r.y,r.w,r.h);ctx.restore();
  [r.x,r.y,r.w,r.h].forEach((v,i)=>values[i].value=v);
 }
 function point(e){const b=canvas.getBoundingClientRect();return {x:(e.clientX-b.left)*canvas.width/(b.width*k),y:(e.clientY-b.top)*canvas.height/(b.height*k)}}
 canvas.onpointerdown=e=>{if(e.button!==0)return;start=point(e);canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(!start)return;const p=point(e);r=boundedBox(d,{x:Math.min(p.x,start.x),y:Math.min(p.y,start.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)});paintBox()};
 canvas.onpointerup=e=>{canvas.onpointermove(e);start=null};canvas.onpointercancel=()=>start=null;
 values.forEach((el,i)=>el.onchange=()=>{if(Number.isFinite(el.valueAsNumber)){const key=['x','y','w','h'][i];r=boundedBox(d,{...r,[key]:el.valueAsNumber})}paintBox()});
 dlg.querySelector('[data-reset-crop]').onclick=()=>{r={...full};paintBox()};
 dlg.querySelector('[data-apply]').onclick=()=>{d.exportCrop=r.x||r.y||r.w!==d.w||r.h!==d.h?{...r}:null;dlg.close();onChange()};paintBox();
}
async function encodeCropped(canvas,d,type,quality){
 const r=d.exportCrop;if(!r){await exportProofTo(canvas.getContext('2d'),canvas.width,canvas.height);return blobOf(canvas,type,quality)}
 const c=makeCanvas(r.w,r.h);c.getContext('2d').drawImage(canvas,r.x,r.y,r.w,r.h,0,0,r.w,r.h);
 await exportProofTo(c.getContext('2d'),c.width,c.height);return blobOf(c,type,quality);
}
