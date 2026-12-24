// Bounds, masks and export coordinates all use the source image's pixel grid.
function findBillAvatar(d,im){
 const w=Math.min(320,d.w),scale=w/d.w;
 const amount=d.fields.find(f=>f.key==='amount');
 const payment=d.app==='支付宝'||d.app==='微信';
 const h=Math.min(Math.round(d.h*scale),Math.ceil((amount?.y??d.w*(payment?.90:.70))*scale));
 if(w<80||h<w*.13)return null;
 const c=makeCanvas(w,h),ctx=c.getContext('2d');
 ctx.drawImage(im,0,0,d.w,h/scale,0,0,w,h);
 const rgba=ctx.getImageData(0,0,w,h).data;
 const angles=Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16),Math.sin(i*Math.PI/16)]);
 const at=(x,y)=>(Math.round(y)*w+Math.round(x))*4;
 function distance(i,j){return Math.max(...[0,1,2].map(k=>Math.abs(rgba[i+k]-rgba[j+k])))}
 function score(x,y,r){
  if(x-r<4||x+r>=w-4||y-r<1||y+r>=h-4)return 0;
  const bg=at(x-r-3,y);
  let hits=0,contrast=0,clean=0;
  for(const [a,b] of angles){
   const inner=at(x+a*(r-1.5),y+b*(r-1.5)),outer=at(x+a*(r+2),y+b*(r+2));
   if(distance(outer,bg)>26)continue;
   clean++;
   const diff=distance(inner,outer);
   if(diff>=23){hits++;contrast+=Math.min(90,diff)}
  }
  return clean>=(payment?25:27)&&hits>=(payment?17:19)?hits+contrast/2880:0;
 }
 let best=0,candidates=[];
 for(const center of (payment?[.5,.11,.18]:[.5,.11]))for(let x=Math.round((center-.042)*w);x<=(center+.042)*w;x+=2)
  for(let r=Math.max(7,Math.round(w*.032));r<=w*(payment?.103:.085);r+=2)
   for(let y=Math.ceil(w*.13)+r;y<h-r-3;y+=2){
    const v=score(x,y,r);
    if(v>best){best=v;candidates=[x,y,r]}
   }
 if(!best)return null;
 let [cx,cy,radius]=candidates;
 // Find the strongest radial brightness transition near the coarse ring.
 const profile=(x,y,r)=>angles.reduce((sum,[a,b])=>sum+Math.min(100,distance(at(x+a*(r-.9),y+b*(r-.9)),at(x+a*(r+.9),y+b*(r+.9)))),0);
 let fine=-1;
 for(let x=cx-2;x<=cx+2;x+=.5)for(let y=cy-2;y<=cy+2;y+=.5)for(let r=radius-2;r<=radius+2;r+=.5){
  const v=profile(x,y,r);if(v>fine){fine=v;candidates=[x,y,r]}
 }
 const [x,y,r]=candidates;
 const diameter=Math.round(2*r/scale),left=Math.round((x+.5-r)/scale),top=Math.round((y+.5-r)/scale);
 const extra=best<23||fine/angles.length<28?1:0;
 return {x:left-extra,y:top-extra,size:diameter+extra*2};
}
function avatarDimensions(b){return {w:b.w??b.size,h:b.h??b.size}}
function avatarHit(d){
 if(d.chatAvatars?.length)return chatAvatarMarkup(d);
 const b=d.avatarBounds;if(!b)return '';
 const {w,h}=avatarDimensions(b),label=b.product?'替换宝贝主图':'替换头像';
 const style='left:'+pct(b.x,d.w)+';top:'+pct(b.y,d.h)+';width:'+pct(w,d.w)+';height:'+pct(h,d.h)+
  (b.radius==null?'':';border-radius:'+b.radius*zoom+'px');
 const preview=d.avatarTile?'<canvas class="avatarPreview" aria-hidden="true" width="'+w+'" height="'+h+'" style="'+style+'"></canvas>':'';
 return preview+'<button type="button" class="avatarHit" aria-label="'+label+'" title="'+label+'" style="'+style+'"><span>更换</span></button>';
}
function avatarPanel(d){
 if(d.chatAvatars?.length)return chatAvatarPanel(d);
 const kind=d.avatarBounds?.product?'宝贝主图':'头像';
 return block(kind,'<div class="avatarActions"><button class="border" id="avatarChoose">'+(d.avatarBounds?'替换'+kind:'框选圆形头像')+'</button>'+(d.avatarBounds?'<button class="textbtn" id="avatarMark">重新框选</button>':'')+(d.avatarTile?'<button class="border" id="avatarCrop">裁切'+kind+'</button><button class="textbtn" id="avatarReset">还原'+kind+'</button>':'')+'</div>');
}
function storeAvatar(d,bounds,tile,crop=null){
 queueRecent(d);const h=history(d);
 h.past.push({key:'avatar',state:{avatarBounds:d.avatarBounds,avatarTile:d.avatarTile,avatarCrop:d.avatarCrop}});
 if(h.past.length>100)h.past.shift();
 h.future.length=0;h.stage='';
 Object.assign(d,{avatarBounds:bounds,avatarTile:tile,avatarCrop:crop});
 if(doc()===d)render();
}
function chooseAvatarFile(d,bounds=d.avatarBounds){
 selectAvatarImage(d,crop=>{
  storeAvatar(d,bounds,avatarRaster(bounds,crop),crop);
  if(doc()===d)showAvatarCrop(d);
 });
}
function selectAvatarImage(d,apply){
 const input=document.createElement('input');input.type='file';input.accept='image/*';input.hidden=true;input.id='avatarFile';document.body.append(input);
 input.oncancel=()=>input.remove();
 input.onchange=async()=>{
  const file=input.files[0];input.remove();if(!file)return;
  const token=Symbol();d.avatarRequest=token;
  const url=URL.createObjectURL(file);
  try{
   const im=new Image();im.src=url;await im.decode();
   if(d.avatarRequest!==token)return;
   const crop={image:im,zoom:1,cx:im.naturalWidth/2,cy:im.naturalHeight/2};
   apply(crop,file.name);

  }catch{if(doc()===d)msg('无法读取这张头像，请选择其他图片')}finally{URL.revokeObjectURL(url)}
 };
 input.click();
}
function paintAvatar(ctx,d){
 if(d.avatarTile)ctx.drawImage(d.avatarTile,d.avatarBounds.x,d.avatarBounds.y);
 for(const b of d.chatAvatars||[]){
  const tile=d.chatAvatarTiles?.[b.id];
  if(tile)ctx.drawImage(tile,b.x,b.y+(b.visibleTop||0));
 }
}
function avatarRaster(b,crop,previewWidth){
 const {w,h}=avatarDimensions(b),width=previewWidth??w,height=Math.round(width*h/w);
 const im=crop.image,scale=Math.min(im.naturalWidth/w,im.naturalHeight/h)/crop.zoom;
 const sw=w*scale,sh=h*scale;
 const clamp=(n,half,max)=>Math.min(max-half,Math.max(half,n));
 crop.cx=clamp(crop.cx,sw/2,im.naturalWidth);crop.cy=clamp(crop.cy,sh/2,im.naturalHeight);
 const tile=makeCanvas(width,height),t=tile.getContext('2d');
 t.imageSmoothingQuality='high';
 t.drawImage(im,crop.cx-sw/2,crop.cy-sh/2,sw,sh,0,0,width,height);
 t.globalCompositeOperation='destination-in';t.beginPath();
 if(b.radius==null)t.arc(width/2,height/2,width/2,0,Math.PI*2);
 else t.roundRect(0,0,width,height,b.radius*width/w);
 t.fill();return tile;
}
function showAvatarCrop(d,batch){
 const saved=batch?.saved||d.avatarCrop;if(!saved)return;
 const crop={...saved},bounds=batch?.bounds||d.avatarBounds;
 const kind=bounds.product?'宝贝主图':'头像';
 modal('裁切'+kind,'<div class="cropStage"><canvas id="cropCircle" width="512" height="512" tabindex="0" aria-label="头像裁切区域，可拖动或使用方向键微调"></canvas></div><p class="hint">拖动图片调整位置，方向键可微调。</p>'+label('缩放','<div class="slideline"><input id="cropScale" type="range" min="1" max="6" step=".01" value="'+crop.zoom+'"><output id="cropPercent"></output></div>')+'<div class="dialogfoot"><button class="textbtn" id="cropCenter">复位</button><button class="border" id="cropCancel">取消裁切</button><button class="primary" id="cropApply">完成裁切</button></div>');
 const c=$('#cropCircle'),t=c.getContext('2d'),slider=$('#cropScale'),{w,h}=avatarDimensions(bounds);
 c.height=Math.round(c.width*h/w);
 if(bounds.radius!=null)c.style.borderRadius='0';
 function update(){t.clearRect(0,0,c.width,c.height);t.drawImage(avatarRaster(bounds,crop,c.width),0,0);$('#cropPercent').textContent=Math.round(crop.zoom*100)+'%'}
 slider.oninput=()=>{crop.zoom=+slider.value;update()};let pan=null;
 c.onpointerdown=e=>{if(e.button!==0)return;pan=[e.clientX,e.clientY,crop.cx,crop.cy];c.setPointerCapture(e.pointerId)};
 c.onpointermove=e=>{if(!pan)return;const k=Math.min(crop.image.naturalWidth/w,crop.image.naturalHeight/h)*w/crop.zoom/c.clientWidth;crop.cx=pan[2]-(e.clientX-pan[0])*k;crop.cy=pan[3]-(e.clientY-pan[1])*k;update()};
 c.onlostpointercapture=()=>pan=null;
 c.onkeydown=e=>{const dir={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];if(dir){e.preventDefault();crop.cx+=dir[0]*(e.shiftKey?10:1);crop.cy+=dir[1]*(e.shiftKey?10:1);update()}};
 $('#cropCenter').onclick=()=>{crop.cx=crop.image.naturalWidth/2;crop.cy=crop.image.naturalHeight/2;slider.value=crop.zoom=1;update()};
 $('#cropCancel').onclick=()=>$('#dlg').close();
 $('#cropApply').onclick=()=>{$('#dlg').close();if(batch){batch.commit(crop);return}if(crop.cx!==saved.cx||crop.cy!==saved.cy||crop.zoom!==saved.zoom)storeAvatar(d,bounds,avatarRaster(bounds,crop),crop);msg('已应用头像裁切')};update();
}

const chatAvatarSelections=new WeakMap();
function chatAvatarSelection(d){
 if(!chatAvatarSelections.has(d))chatAvatarSelections.set(d,{ids:new Set(),multi:false,recent:[]});
 return chatAvatarSelections.get(d);
}
function chatAvatarStyle(d,b){
 const top=b.visibleTop||0;
 return 'left:'+pct(b.x,d.w)+';top:'+pct(b.y+top,d.h)+';width:'+pct(b.w,d.w)+';height:'+pct(b.h-top,d.h)+';border-radius:'+b.radius*zoom+'px';
}
function chatAvatarMarkup(d){
 const {ids}=chatAvatarSelection(d);
 return d.chatAvatars.map(b=>{
  const style=chatAvatarStyle(d,b),tile=d.chatAvatarTiles?.[b.id];
  const label='选择'+((b.side||b.group)==='left'?'左侧':'右侧')+'头像 '+b.id.replace(/\D/g,'');
  const preview=tile?'<canvas aria-hidden="true" class="avatarPreview chatAvatarTile" width="'+tile.width+'" height="'+tile.height+'" data-avatar-tile="'+esc(b.id)+'" style="'+style+';border-radius:0"></canvas>':'';
  return preview+'<button type="button" class="avatarHit chatAvatarHit" data-chat-avatar="'+esc(b.id)+'" aria-label="'+label+'" aria-pressed="'+ids.has(b.id)+'" style="'+style+'"></button>';
 }).join('');
}
function bindAvatarBoard(d){
 if(!d.chatAvatars?.length){
  const tile=$('.avatarPreview');if(tile)tile.getContext('2d').drawImage(d.avatarTile,0,0);
  const button=$('.avatarHit');if(button)button.onclick=()=>{if(!hand&&!draw&&!spaceDown)chooseAvatarFile(d)};
  return;
 }
 for(const tile of all('[data-avatar-tile]'))tile.getContext('2d').drawImage(d.chatAvatarTiles[tile.dataset.avatarTile],0,0);
 for(const button of all('[data-chat-avatar]'))button.onclick=event=>{
  if(hand||draw||spaceDown)return;
  const selection=chatAvatarSelection(d),id=button.dataset.chatAvatar;
  if(selection.multi||event.metaKey||event.ctrlKey||event.shiftKey){
   if(selection.ids.has(id))selection.ids.delete(id);else selection.ids.add(id);
  }else{selection.ids.clear();selection.ids.add(id)}
  refreshChatAvatarSelection(d);
 };
}
function refreshChatAvatarSelection(d){
 const {ids}=chatAvatarSelection(d);
 for(const button of all('[data-chat-avatar]'))button.setAttribute('aria-pressed',String(ids.has(button.dataset.chatAvatar)));
 showInspector();
}
function chatAvatarPanel(d){
 const {ids,multi,recent}=chatAvatarSelection(d),disabled=ids.size?'':' disabled';
 return block('头像','<div class="chatAvatarTools"><strong>已选 '+ids.size+' 个头像</strong><label><input type="checkbox" id="chatAvatarMulti"'+(multi?' checked':'')+'> 多选</label></div>'+
  '<div class="chatAvatarTools"><button class="border" id="chatAvatarSame"'+disabled+'>选中同款头像</button><button class="textbtn" id="chatAvatarClear"'+disabled+'>清空选择</button></div>'+
  '<div class="chatAvatarTools"><button class="border" id="chatAvatarChoose"'+disabled+'>替换所选头像</button><button class="textbtn" id="chatAvatarReset"'+([...ids].some(id=>d.chatAvatarTiles?.[id])?'':' disabled')+'>还原所选</button></div>'+
  (recent.length?'<p class="hint">复用最近用过的头像</p><div class="chatAvatarTools">'+recent.map((r,i)=>'<button type="button" class="border" data-avatar-recent="'+i+'"'+disabled+'><img alt="" src="'+r.thumb+'"><span>'+esc(r.name)+'</span></button>').join('')+'</div>':''));
}
function bindChatAvatarPanel(d){
 const selection=chatAvatarSelection(d);
 $('#chatAvatarMulti').onchange=e=>{selection.multi=e.target.checked};
 $('#chatAvatarSame').onclick=()=>{
  const groups=new Set(d.chatAvatars.filter(b=>selection.ids.has(b.id)).map(b=>b.group));
  for(const b of d.chatAvatars)if(groups.has(b.group))selection.ids.add(b.id);
  refreshChatAvatarSelection(d);
 };
 $('#chatAvatarClear').onclick=()=>{selection.ids.clear();refreshChatAvatarSelection(d)};
 $('#chatAvatarReset').onclick=()=>{
  const tiles={...d.chatAvatarTiles};
  for(const id of selection.ids)delete tiles[id];
  storeChatAvatars(d,tiles);
 };
 for(const button of all('[data-avatar-recent]'))button.onclick=()=>{
  const entry=selection.recent[+button.dataset.avatarRecent];
  applyChatAvatars(d,[...selection.ids],entry.crop);
 };
 $('#chatAvatarChoose').onclick=()=>{
  const ids=[...selection.ids],bounds=d.chatAvatars.find(b=>ids.includes(b.id));
  if(!bounds)return;
  selectAvatarImage(d,(crop,name)=>showAvatarCrop(d,{
   saved:crop,bounds,commit:saved=>{
    const recent=selection.recent,thumb=avatarRaster(bounds,{...saved},56).toDataURL();
    recent.unshift({crop:saved,thumb,name});recent.splice(5);
    applyChatAvatars(d,ids,saved);
   }
  }));
 };
}
function storeChatAvatars(d,tiles){
 queueRecent(d);
 const h=history(d);
 h.past.push({key:'chatAvatars',tiles:d.chatAvatarTiles||{}});
 if(h.past.length>100)h.past.shift();
 h.future.length=0;h.stage='';
 d.chatAvatarTiles=tiles;
 if(doc()===d)render();
}
function applyChatAvatars(d,ids,crop){
 const tiles={...d.chatAvatarTiles},source=loadedImages.get(d.src);
 for(const b of d.chatAvatars.filter(b=>ids.includes(b.id))){
  const top=b.visibleTop||0,tile=makeCanvas(b.w,b.h-top),ctx=tile.getContext('2d');
  const bgX=b.x+b.w+3<d.w?b.x+b.w+3:b.x-4;
  ctx.drawImage(source,bgX,b.y+top,1,tile.height,0,0,tile.width,tile.height);
  ctx.drawImage(avatarRaster(b,{...crop}),0,-top);
  tiles[b.id]=tile;
 }
 storeChatAvatars(d,tiles);
 msg('已替换 '+ids.length+' 个头像');
}
