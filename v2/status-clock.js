function editableFields(d){return d.fields.concat(d.mainText||[],d.status?[d.status]:[])}
function findField(d,k){return editableFields(d).find(f=>f.key===k)}
function fieldLabel(k){
 if(doc()?.app==='支付宝'){
  if(k==='order')return '订单号';
  if(k==='merchantOrder')return '商家订单号';
 }
 return names[k]||findField(doc(),k)?.role||'正文';
}
function secondaryKey(k){return k==='statusClock'||/^body\d+$/.test(k)}
function payeeField(f){
 if(f.transferHeading)return true;
 return /^(?:商[户家](?:名称|全称)|收款[方人](?:名称|全称)?)$/.test(f.role||'')||Boolean(originalDescription(f))||/^(?:扫二维码付款|扫码付款|付款|转账)[\s－—-]*(?:给|至)/.test(f.original);
}
function statusValue(f,now=Date.now()){
 if(!f.statusMode||f.statusMode==='custom')return f.value;
 const minutes=f.statusMode==='offset'?(f.offsetSign||1)*(f.offsetMinutes??5):0;
 const time=new Date(Number(now)+minutes*60000);
 const hour=String(time.getHours());
 return (/^0\d:/.test(f.original)?hour.padStart(2,'0'):hour)+':'+String(time.getMinutes()).padStart(2,'0');
}
const iosStatusGeometry=new WeakMap();
function iosStatusNeighbor(d,f){
 if(d.system!=='iOS'||f.x>d.w*.26||f.y>d.w*.10)return null;
 const im=loadedImages.get(d.src);
 if(!im)return null;
 if(!iosStatusGeometry.has(im))iosStatusGeometry.set(im,statusGeometry(im));
 const known=iosStatusGeometry.get(im);
 const right=f.x+f.w, closeToClock=known&&Math.abs(known.box.x+known.box.w-right)<=f.h*.4;
 const icon=f.icon||(closeToClock?known.icon:null);
 if(!icon)return null;
 const gap=icon.x-right, centerY=f.y+f.h/2;
 return gap>=0&&gap<=f.h*.8&&Math.abs(icon.y+icon.h/2-centerY)<f.h*.5?icon:null;
}
function statusAnchor(d,f){
 if(['left','center','right'].includes(f.statusAlign))return f.statusAlign;
 if(iosStatusNeighbor(d,f))return 'right';
 return androidBrand(d)||/Android|安卓|ColorOS|HyperOS|MIUI|OriginOS|MagicOS|HarmonyOS/i.test(d.system||'')?'left':'center';
}
function statusControls(f){
 const setting=f.statusMode||'custom';
 return label('时间来源','<select id="statusMode">'+[['custom','自定义'],['export','跟随导出时间'],['offset','相对导出时间']].map(([v,n])=>option(v,n,setting)).join('')+'</select>')+
 label('时间与图标对齐','<select id="statusAlign">'+[['auto','跟随原图（'+({left:'左对齐',center:'区域居中',right:'右对齐'}[statusAnchor(doc(),{...f,statusAlign:'auto'})])+'）'],['left','固定左边缘'],['center','在原区域居中'],['right','固定右边缘']].map(([v,n])=>option(v,n,f.statusAlign||'auto')).join('')+'</select>')+
 (setting==='offset'?'<div class="stylepair">'+label('方向','<select id="offsetSign">'+option('1','延后',String(f.offsetSign||1))+option('-1','提前',String(f.offsetSign||1))+'</select>')+label('分钟','<input id="offsetMinutes" type="number" min="0" step="1" value="'+(f.offsetMinutes??5)+'">')+'</div>':'')+
 (setting==='custom'?'':'<p class="hint">预览随本机时钟更新，点击保存时确定最终时间。</p>');
}
function bindStatusControls(f){
 const update=(prop,value)=>{remember(f,prop);f[prop]=value;mode='edit';render()};
 $('#statusAlign').onchange=e=>{remember(f,'statusAlign');delete f.textAlign;f.statusAlign=e.target.value;mode='edit';render()};
 $('#statusMode').onchange=e=>update('statusMode',e.target.value);
 if($('#offsetMinutes')){
  $('#offsetSign').onchange=e=>update('offsetSign',Number(e.target.value));
  $('#offsetMinutes').onchange=e=>{const n=e.target.valueAsNumber;if(Number.isSafeInteger(n)&&n>=0&&Number.isFinite(new Date(Date.now()+n*60000).getTime()))update('offsetMinutes',n);else{e.target.value=f.offsetMinutes??5;msg('请输入有效的非负整数分钟')}};
 }
 if(f.statusMode&&f.statusMode!=='custom'){$('#val').readOnly=true;$('#val').value=statusValue(f)}
}
let previewMinute=-1;
setInterval(()=>{
 const d=doc();if(!d?.status||!d.status.statusMode||d.status.statusMode==='custom'||page!=='editor'||document.hidden)return;
 const m=Math.floor(Date.now()/60000);if(m===previewMinute)return;previewMinute=m;
 if(key==='statusClock'&&$('#val'))$('#val').value=statusValue(d.status);
 paint();
},1000);
// Measure notification pixels relative to the background next to the clock.
function oppoStatusIcon(im,box){
 const end=box.x+box.w,H=box.h,x=end+2,y=Math.max(0,Math.floor(box.y-H*.45));
 const w=Math.min(Math.ceil(H*4),im.width-x),h=Math.min(Math.ceil(H*1.95),im.height-y);
 if(w<4||h<4)return null;
 const ctx=makeCanvas(w,h).getContext('2d');ctx.drawImage(im,-x,-y);
 const pixels=ctx.getImageData(0,0,w,h).data,bg=pixels.slice(0,3);
 let left=w,right=-1,top=h,bottom=-1;
 for(let col=0;col<w;col++){
  if(right<0?col>H*1.5:col-right>Math.max(2,H*.24))break;
  for(let row=0;row<h;row++){
   const i=4*(row*w+col);
   if(Math.max(...[0,1,2].map(k=>Math.abs(pixels[i+k]-bg[k])))<39)continue;
   left=Math.min(left,col);right=col;top=Math.min(top,row);bottom=Math.max(bottom,row);
  }
 }
 if(right-left<H*.27||right-left>H*1.85||bottom-top<H*.3||bottom-top>1.8*H)return null;
 const pad=2;
 return {x:x+left-pad,y:y+top-pad,w:right-left+1+pad*2,h:bottom-top+1+pad*2};
}
// Isolate the clock by its colon and neighboring numeral runs; preserve adjacent icon pixels.
function statusGeometry(im){
 const W=im.naturalWidth||im.width,x0=Math.round(.025*W),y0=Math.round(.008*W);
 const w=Math.round(.285*W),h=Math.min(Math.round(.122*W),im.height-y0);
 if(w<32||h<12)return null;
 const c=makeCanvas(w,h),t=c.getContext('2d');t.drawImage(im,-x0,-y0);
 const rgba=t.getImageData(0,0,w,h).data,hist=new Uint32Array(256);
 for(let i=1;i<rgba.length;i+=4)hist[rgba[i]]++;
 const bg=hist.indexOf(Math.max(...hist)),ink=(x,y)=>Math.abs(rgba[(y*w+x)*4+1]-bg)>86;
 function runs(n,active){const a=[];for(let i=0;i<n;i++)if(active(i)){if(a.length&&a.at(-1)[1]===i)a.at(-1)[1]++;else a.push([i,i+1])}return a}
 const rows=runs(h,y=>{let count=0;for(let x=0;x<Math.min(w,Math.round(W*.205));x++)if(ink(x,y)&&++count>=3)return true;return false});
 for(const [top,end] of rows){
  const H=end-top;if(H<W*.016||H>W*.058)continue;
  const cols=runs(w,x=>{for(let y=top;y<end;y++)if(ink(x,y))return true;return false});
  const colon=[1,2].find(i=>cols.length>=i+3&&cols[i][1]-cols[i][0]<H*.36&&runs(H,y=>{for(let x=cols[i][0];x<cols[i][1];x++)if(ink(x,top+y))return true;return false}).length===2);
  if(!colon)continue;
  const digits=cols.slice(0,colon+3);
  if(digits.some(([a,b],i)=>b-a>H*.95||(i&&a-digits[i-1][1]>H*.45)))continue;
  function bounds(l,r){
   const ys=runs(H,y=>{for(let x=l;x<r;x++)if(ink(x,top+y))return true;return false});
   return {x:x0+l,y:y0+top+ys[0][0],w:r-l,h:ys.at(-1)[1]-ys[0][0]};
  }
  const right=digits.at(-1)[1],box=bounds(digits[0][0],right),tail=cols.slice(digits.length);
  let icon=null;
  if(tail.length&&tail[0][0]-right<H*.8){
   let r=tail[0][1];
   for(const [a,b] of tail.slice(1)){if(a-r>H*.24)break;r=b}
   const candidate=bounds(tail[0][0],r);
   if(candidate.w>H*.32&&candidate.w<H*1.8&&candidate.h>H*.32)icon=candidate;
  }
  const rgb=(x,y)=>{const i=(y*w+x)*4;return '#'+[0,1,2].map(k=>rgba[i+k].toString(16).padStart(2,'0')).join('')};
  const colors=new Map();
  for(let j=top;j<end;j++)for(let i=digits[0][0];i<right;i++)if(ink(i,j)){
   const c=rgb(i,j);colors.set(c,(colors.get(c)||0)+1);
  }
  return {box,icon:oppoStatusIcon(im,box)||icon,hourDigits:colon,bg:rgb(digits[0][0],Math.max(0,top-2)),color:[...colors].sort((a,b)=>b[1]-a[1])[0][0]};
 }
 return null;
}
async function detectStatusClock(d,im,lines){
 const g=statusGeometry(im);if(!g)return;
 const area=g.box;
 const words=lines.flatMap(l=>l.words).filter(v=>v.x<area.x+area.w&&v.x+v.w>area.x&&v.y<area.y+area.h&&v.y+v.h>area.y).sort((a,b)=>a.x-b.x);
 const parse=s=>{const v=s?.normalize('NFKC').replace(/\s/g,'');return /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(v)&&v.indexOf(':')===g.hourDigits?v:null};
 let value=parse(words.map(w=>w.text).join(''));
 if(!value){
  const c=makeCanvas(area.w,area.h),ctx=c.getContext('2d');ctx.drawImage(im,-area.x,-area.y);
  const image=ctx.getImageData(0,0,c.width,c.height),pixels=image.data;
  const bg=parseInt(g.bg.slice(3,5),16),fg=parseInt(g.color.slice(3,5),16);
  for(let i=0;i<pixels.length;i+=4){
   const v=255*(1-(pixels[i+1]-bg)/(fg-bg||1));pixels[i]=pixels[i+1]=pixels[i+2]=v;
  }
  ctx.putImageData(image,0,0);
  value=parse((await readBodyValue(c,{x:0,y:0,w:c.width,h:c.height,bg:'#ffffff'},'0123456789:'))?.text);
 }
 if(value)attachStatus(d,im,g,value);
}
function attachStatus(d,im,g,value){
 d.status=prepare({key:'statusClock',original:value,...g.box,bg:g.bg,color:g.color,font:d.interfaceFont==='汉仪 vivo 定制'?'packhy50400':'sfSemi',icon:g.icon},d);
}
