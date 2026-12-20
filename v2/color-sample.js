// Only image samples are eligible for design-gray correction. Use the same
// rounded brightness the picker displays, including at byte rounding boundaries.
function sampledGray(hex,d,f){
 const rgb=hex.match(/[0-9a-f]{2}/gi).map(channel=>parseInt(channel,16));
 const max=Math.max(...rgb),min=Math.min(...rgb),b=Math.round(max*100/255);
 if(max-min>2)return {hex};
 const wxText=d?.app==="微信"&&d.theme!=="深色"&&f?.key!=="statusClock";
 const target=wxText&&b>=7&&b<=13&&b!==10?10:({9:10,11:10,19:20,21:20})[b];
 if(!target)return {hex};
 const value=Math.round(target*255/100).toString(16).padStart(2,'0');
 return {hex:'#'+value.repeat(3),note:'原图 B '+b+'% → 设计值 B '+target+'%'};
}
function sampleOriginal(d,f,onPick){
 const box=$('#sourceSampler'),canvas=$('#samplePixels'),choice=$('#sampleScope');
 box.hidden=false;choice.value='field';let crop;
 const im=loadedImages.get(d.src),ctx=canvas.getContext('2d',{willReadFrequently:true});
 function draw(){
  const pad=Math.max(7,Math.ceil(f.h*.35)),x=Math.max(0,f.x-pad),y=Math.max(0,f.y-pad);
  crop=choice.value==='field'?{x,y,w:Math.min(d.w-x,f.w+2*pad),h:Math.min(d.h-y,f.h+2*pad)}:{x:0,y:0,w:d.w,h:d.h};
  canvas.width=crop.w;canvas.height=crop.h;
  ctx.drawImage(im,crop.x,crop.y,crop.w,crop.h,0,0,crop.w,crop.h);
  canvas.style.width=Math.min(432,crop.w*4, (choice.value==='field'?120:310)*crop.w/crop.h)+'px';
 }
 function pick(e){
  const r=canvas.getBoundingClientRect(),x=Math.max(0,Math.min(canvas.width-1,Math.floor((e.clientX-r.left)*canvas.width/r.width)));
  const y=Math.max(0,Math.min(canvas.height-1,Math.floor((e.clientY-r.top)*canvas.height/r.height)));
  const bytes=ctx.getImageData(x,y,1,1).data;
  if(bytes[3]===0){$('#sampleResult').textContent='该像素透明，请选择文字笔画。';return}
  const raw='#'+[...bytes.slice(0,3)].map(v=>v.toString(16).padStart(2,'0')).join('');
  const sample=sampledGray(raw,d,f);onPick(sample.hex);
  $('#sampleResult').textContent='取样 '+raw.toUpperCase()+(sample.note?' · '+sample.note:'');
 }
 choice.onchange=draw;canvas.onclick=pick;draw();
}
