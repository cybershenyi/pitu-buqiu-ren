// The proof layer is screen-only. Its destination is the same scene used for export.
function followingDateRow(d,selected){
 const first=d.dateParts?.[0],time=d.fields.find(f=>f.key==='time');
 if(!first||!['year','md','time'].includes(selected))return false;
 if(selected==='time'&&(!time||Math.abs(time.y-first.y)>=time.h*.7))return false;
 return d.fields.some(f=>['year','md'].includes(f.key)&&changed(f))||
  (mode==='edit'&&['year','md'].includes(selected));
}
const originalProofs=new WeakMap();
function sourceInk(d,p,f){
 if(!originalProofs.has(d))originalProofs.set(d,new Map());
 const cache=originalProofs.get(d),r=p.src,id=[r.x,r.y,r.w,r.h,f.bg,f.refColor].join('/');
 if(cache.has(id))return cache.get(id);
 const c=makeCanvas(r.w+6,r.h+6),t=c.getContext('2d');
 t.drawImage(p.im,r.x-1,r.y-1,r.w+2,r.h+2,2,2,r.w+2,r.h+2);
 const pixels=t.getImageData(0,0,c.width,c.height);
 const luminance=(r,g,b)=>.2126*r+.7152*g+.0722*b;
 const gray=hex=>luminance(...hex.match(/../g).map(s=>parseInt(s,16)));
 const bg=gray(f.bg.slice(1)),fg=gray(f.refColor.slice(1)),contrast=fg-bg||1;
 for(let i=0;i<pixels.data.length;i+=4){
  const v=pixels.data;
  if(v[i+3])v[i+3]=255*Math.min(1,Math.max(0,(luminance(v[i],v[i+1],v[i+2])-bg)/contrast));
 }
 t.putImageData(pixels,0,0);const result={c};cache.set(id,result);return result;
}
function updateDateProof(d,layout,layer,follow){
 const date=d.dateParts?.[0];
 if(!date||!['year','md','time'].includes(key)){layer.replaceChildren();return}
 const linked=p=>p.key==='year'||p.key==='md'||(p.key==='time'&&Math.abs(p.src.y-date.y)<Math.max(p.src.h,date.h)*.7);
 const parts=layout.parts.filter(p=>!p.excluded&&linked(p));
 layer.style.opacity=eyeOpen&&follow?alpha:0;
 for(const [i,p] of parts.entries()){
  let tile=layer.children[i];
  if(!tile){tile=document.createElement('canvas');layer.append(tile)}
  const f=d.fields.find(f=>f.key===p.key);
  const source=p.locked||p.reuse;
  const x=(source?Math.round(p.target.x):p.target.x-p.phaseX)-3;
  const y=(source?Math.round(p.target.y):p.target.y-p.phaseY)-3;
  tile.style.left=pct(x,d.w);tile.style.top=pct(y,d.h);
  // Park invisible tiles at their real anchors before the first edit.
  if(!follow||!eyeOpen)continue;
  const proof=source?sourceInk(d,p,f):p.g;
  if(!proof)continue;
  if(tile.source!==proof.c||tile.color!==overlayColor){
   const image=tint(proof,overlayColor);tile.width=image.width;tile.height=image.height;
   tile.getContext('2d').drawImage(image,0,0);tile.source=proof.c;tile.color=overlayColor;
  }
  tile.style.width=pct(tile.width,d.w);tile.style.height=pct(tile.height,d.h);
 }
 while(layer.children.length>parts.length)layer.lastChild.remove();
}
