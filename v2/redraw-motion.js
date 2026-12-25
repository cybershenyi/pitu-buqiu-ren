// Animation surfaces live only inside the editable paper. Export always paints the final scene.
let activeSweep=null;
function stopRedrawMotion(){
 if(!activeSweep)return;
 const {frame,canvas,paper}=activeSweep;
 cancelAnimationFrame(frame);canvas.remove();paper.classList.remove('sweeping');activeSweep=null;
}
function playRedrawMotion(d,before,after,paper){
 if(!after.parts.length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const bounds=union([...before.parts,...after.parts].flatMap(p=>[p.src,p.target]));
 const x=Math.max(0,Math.floor(bounds.x)-9),y=Math.max(0,Math.floor(bounds.y)-9);
 const w=Math.min(d.w-x,Math.ceil(bounds.x+bounds.w)-x+9),h=Math.min(d.h-y,Math.ceil(bounds.y+bounds.h)-y+9);
 if(w<1||h<1)return;
 const scale=Math.min(1,1600/w,2000/h),width=Math.ceil(w*scale),height=Math.ceil(h*scale);
 const im=loadedImages.get(d.src);
 function plate(layout){
  const c=makeCanvas(width,height),t=c.getContext('2d');t.scale(scale,scale);t.translate(-x,-y);
  t.drawImage(im,0,0);
  if(layout)paintScene(t,layout);
  else for(const {src,bg,excluded} of after.parts){if(excluded)continue;t.fillStyle=bg;t.fillRect(src.x-3,src.y-3,src.w+6,src.h+6)}
  paintAvatar(t,d);return c;
 }
 const previous=plate(before),blank=plate(null),final=plate(after);
 const bands=[];
 for(const p of after.parts.slice().sort((a,b)=>a.target.y-b.target.y)){
  const r=p.target,top=Math.max(0,Math.floor((r.y-y-4)*scale)),bottom=Math.min(height,Math.ceil((r.y+r.h-y+4)*scale));
  const last=bands.at(-1);
  if(last&&top<=last.bottom)last.bottom=Math.max(last.bottom,bottom);
  else if(top<bottom)bands.push({top,bottom});
 }
 const canvas=makeCanvas(width,height),ctx=canvas.getContext('2d');
 canvas.className='redrawMotion';canvas.setAttribute('aria-hidden','true');
 Object.assign(canvas.style,{left:pct(x,d.w),top:pct(y,d.h),width:pct(width/scale,d.w),height:pct(height/scale,d.h)});
 paper.append(canvas);paper.classList.add('sweeping');
 const motion={canvas,paper,frame:0};activeSweep=motion;
 const start=performance.now(),wipe=620,pause=110,stagger=610,arrival=360;
 function frame(now){
  if(!paper.isConnected||!d.redrawAll||document.hidden){stopRedrawMotion();return}
  const elapsed=Math.max(0,now-start);ctx.drawImage(blank,0,0);
  if(elapsed<wipe){
   const progress=elapsed/wipe,front=height*(.5-.5*Math.cos(Math.PI*progress));
   // Old ink remains below the moving edge; the plate above it contains the original labels.
   ctx.save();ctx.beginPath();ctx.rect(0,front,width,height-front);ctx.clip();ctx.drawImage(previous,0,0);ctx.restore();
   const glow=ctx.createLinearGradient(0,front-22*scale,0,front+3*scale);
   glow.addColorStop(0,'rgba(80,130,245,0)');glow.addColorStop(.86,'rgba(104,147,255,.23)');glow.addColorStop(1,'rgba(163,201,255,0)');
   ctx.fillStyle=glow;ctx.fillRect(0,front-22*scale,width,25*scale);
   const beam=ctx.createLinearGradient(0,0,width,0);
   beam.addColorStop(0,'rgba(129,164,249,0)');beam.addColorStop(.27,'#81b6f2');beam.addColorStop(.54,'#e6f6ff');beam.addColorStop(.78,'#aaa2f2');beam.addColorStop(1,'rgba(142,141,223,0)');
   ctx.fillStyle=beam;ctx.fillRect(0,front,width,Math.max(1,2*scale));
  }else if(elapsed>=wipe+pause){
   bands.forEach(({top,bottom},i)=>{
    const delay=bands.length===1?0:i/(bands.length-1)*stagger;
    const p=Math.min(1,Math.max(0,(elapsed-wipe-pause-delay)/arrival));if(!p)return;
    const eased=1-(1-p)**3,reveal=width*eased;
    ctx.save();ctx.globalAlpha=Math.min(1,p*2.5);ctx.beginPath();ctx.rect(0,top,reveal,bottom-top);ctx.clip();
    ctx.drawImage(final,0,top,width,bottom-top,0,top,width,bottom-top);ctx.restore();
   });
  }
  if(elapsed>=wipe+pause+(bands.length>1?stagger:0)+arrival){stopRedrawMotion();return}
  motion.frame=requestAnimationFrame(frame);
 }
 frame(start);
}
