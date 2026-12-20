// WeChat chat cards are separate from bill details. Detect the card fill before accepting an OCR amount.
function wechatChatFill(im,region){
 const {data}=ticketRegion(im,region);
 const counts=new Map();
 for(let i=0;i<data.length;i+=4){
  const rgb=data[i]*65536+data[i+1]*256+data[i+2];
  counts.set(rgb,(counts.get(rgb)||0)+1);
 }
 let peak=0,color=0;
 for(const [rgb,n] of counts)if(n>peak){peak=n;color=rgb}
 return {rgb:[color>>16,(color>>8)&255,color&255],hex:'#'+color.toString(16).padStart(6,'0'),share:peak/(data.length/4)};
}
function wechatTransferFill(fill){
 const [r,g,b]=fill.rgb;
 return fill.share>.43&&r>239&&g>145&&g<224&&b>100&&b<187&&r-g>30&&g-b>35;
}
function wechatTransferDigits(im,line,amount,fill){
 const tile=ticketRegion(im,line),columns=[];
 const threshold=(fill.rgb[2]+255)/2;
 for(let x=0;x<tile.width;x++){
  let top=tile.height,bottom=-1;
  for(let y=0;y<tile.height;y++){
   const i=(y*tile.width+x)*4;
   if(tile.data[i+2]<threshold||tile.data[i+1]<235||tile.data[i]<241)continue;
   top=Math.min(top,y);bottom=y;
  }
  if(bottom<0)continue;
  const prior=columns.at(-1);
  if(prior?.right===x){
   prior.right++;prior.top=Math.min(prior.top,top);prior.bottom=Math.max(prior.bottom,bottom);
  }else columns.push({left:x,right:x+1,top,bottom});
 }
 if(columns.length<amount.length)return null;
 const digits=columns.slice(-amount.length);
 const l=digits[0].left,r=digits.at(-1).right,t=Math.min(...digits.map(d=>d.top)),b=Math.max(...digits.map(d=>d.bottom));
 if(b-t<line.h*.55||r-l<amount.length*line.h*.20)return null;
 return {x:Math.round(line.x)+l,y:Math.round(line.y)+t,w:r-l,h:b-t+1};
}
async function scanWechatTransfers(d,im,lines){
 const cards=[];
 for(const line of lines){
  if(line.y<d.w*.23||line.y+line.h>d.h-d.w*.16)continue;
  const number=/(\d{1,8}\.\d{2})$/u.exec(line.text);
  if(!number)continue;
  const transferPrefix=/^(来自|向|转账|[¥￥Yy])/.test(line.text);
  const status=lines.find(other=>(/^(已收款|已被接收|待接收|已退还)$/.test(other.text)||
   transferPrefix&&/^(已收|已被接)$/.test(other.text))&&other.y>line.y&&
   other.y-line.y<line.h*2.3&&Math.abs(other.x-line.x)<line.h*.55&&other.confidence>=65);
  if(!status)continue;
  const fill=wechatChatFill(im,line);
  if(!wechatTransferFill(fill)||!wechatTransferFill(wechatChatFill(im,status)))continue;
  const [,amount]=number,digitBox=wechatTransferDigits(im,line,amount,fill);
  if(!digitBox)continue;
  const index=cards.length+1;
  cards.push({line,field:{...digitBox,key:'transferValue'+index,original:amount,bg:fill.hex,color:'#ffffff',
   font:'wcMedium',defaultAlign:'left',chatAmount:true,role:'第 '+index+' 笔转账金额'}});
 }
 if(!cards.length)return false;
 Object.assign(d,{app:'微信',layout:'聊天转账',wechatLayout:'聊天转账',theme:'浅色',fieldLayout:true,ocrRead:true});
 await document.fonts.load(canvasFont('wcMedium'),'0123456789.');
 d.fields.push(...cards.map(({field})=>prepare(field,d)));
 for(const line of lines){
  if(line.y<d.w*.23||line.y+line.h>d.h-d.w*.20||line.confidence<61||
     !/[\p{L}\d]/u.test(line.text)||line.text.length>80||cards.some(card=>Math.abs(line.y-card.line.y)<line.h*.65))continue;
  const fill=wechatChatFill(im,line),[r,g,b]=fill.rgb;
  const outgoing=g>210&&r<210&&b<160&&g-r>40&&fill.share>.40;
  const incoming=r>245&&g>245&&b>245&&line.x<d.w*.47&&fill.share>.62;
  if(!outgoing&&!incoming)continue;
  // Verify that the line sits inside a flat message bubble, not an illustrated sticker.
  const rim={x:line.x,y:Math.max(0,line.y-Math.floor(line.h*.21)),w:line.w,h:Math.max(2,Math.floor(line.h*.15))};
  if(wechatChatFill(im,rim).hex!==fill.hex)continue;
  const text=line.words.map((word,i)=>i&&word.x-(line.words[i-1].x+line.words[i-1].w)>line.h*.2?' '+word.text:word.text).join('');
  const ink=readInkLine(im,line,text,'chatText'+d.fields.length);
  if(!ink)continue;
  const fields=await mixedAnnotationFields(d,im,{...ink.field,role:'聊天消息',defaultAlign:'left'});
  const mentionsMoney=/(?:[¥￥]|收你|付你|给你|转你|块钱|元)/u.test(text);
  for(const field of fields){
   field.bg=fill.hex;field.color=field.refColor=outgoing?'#0f180a':'#1a1a1a';
   if(mentionsMoney&&/^\d+(?:\.\d{1,2})?$/.test(field.original)){
    field.chatAmount=true;field.role='聊天金额';
   }
  }
  d.fields.push(...fields);
 }
 return true;
}

// Plain chat messages use the solid bubble fill and the edge nearest the avatar.
function chatBubblePixel(rgb,side){
 const [r,g,b]=rgb;
 return side==='right'?g>211&&g-r>40&&g-b>55&&r<214&&b<167:r>=246&&g>=246&&b>=246;
}
function chatImagePixels(im){
 const {data,width,height}=ticketRegion(im,{x:0,y:0,w:im.width,h:im.height});
 return (x,y)=>{
  x=Math.round(x);y=Math.round(y);
  if(x<0||x>=width||y<0||y>=height)return [0,0,0];
  const i=(y*width+x)*4;
  return [data[i],data[i+1],data[i+2]];
 };
}
function chatHex(rgb){return '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('')}
function locateChatBubble(pixel,d,side,anchor,y){
 const step=side==='left'?1:-1,seedX=Math.round(anchor+step*d.w*.023);
 y=Math.round(y);
 if(!chatBubblePixel(pixel(seedX,y),side))return null;
 let top=y,bottom=y;
 while(top>0&&chatBubblePixel(pixel(seedX,top-1),side))top--;
 while(bottom<d.h&&chatBubblePixel(pixel(seedX,bottom),side))bottom++;
 if(bottom-top<d.w*.07||bottom-top>d.w*.42)return null;
 // Just inside the top edge, all columns are background, even in wrapped messages.
 const scanY=Math.round(top+d.w*.017);
 let left=seedX,right=seedX;
 while(chatBubblePixel(pixel(left-1,scanY),side))left--;
 while(chatBubblePixel(pixel(right,scanY),side))right++;
 if(right-left<d.w*.065||right-left>d.w*.74)return null;
 if(Math.abs((side==='left'?left:right)-anchor)>d.w*.012)return null;
 const edge=side==='left'?left:right;
 const outside=pixel(side==='left'?right+d.w*.025:left-d.w*.025,scanY);
 if(Math.max(...outside)-Math.min(...outside)>16||outside[1]<180||outside[1]>245)return null;
 return {x:left,y:top,w:right-left,h:bottom-top,side,r:d.w*.011,tail:d.w*.012,
  color:chatHex(pixel(seedX,scanY)),outside:chatHex(outside),edge,
  pad:d.w*.031,limit:Math.max(right-left,d.w*.70)};
}
async function readChatBubble(im,bubble){
 const margin=Math.round(bubble.pad*.55),x=bubble.x+margin,y=bubble.y+margin;
 const w=Math.round(bubble.w-2*margin),h=Math.round(bubble.h-2*margin);
 const tile=ticketRegion(im,{x,y,w,h}),c=makeCanvas(w,h),ctx=c.getContext('2d');
 // Convert the colored bubble to paper white before OCR, leaving the dark strokes intact.
 for(let i=0;i<tile.data.length;i+=4){
  const intensity=Math.round(Math.max(0,Math.min(255,(tile.data[i+1]-26)*255/161)));
  tile.data[i]=tile.data[i+1]=tile.data[i+2]=intensity;
 }
 ctx.putImageData(tile,0,0);
 const tsv=await readBillText(await (await blobOf(c,'image/png')).arrayBuffer(),bubble.h<bubble.pad*4);
 return billLines(tsv,1,1).filter(line=>line.confidence>=35).map(line=>({
  ...line,x:line.x+x,y:line.y+y
 }));
}
function locateIosChatAvatars(pixel,d,bubbles){
 const size=Math.round(d.w*.093),margin=Math.round(d.w*.027),regions=[],references=[];
 const distance=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/3;
 for(const box of bubbles){
  const side=box.side,x=side==='left'?margin:d.w-margin-size,y=Math.round(box.y);
  if(box.h<size*.85||y+size>=d.h||regions.some(b=>b.x===x&&Math.abs(b.y-y)<size))continue;
  const backdrop=pixel(side==='left'?x-5:x+size+4,y+Math.round(size*.5));
  const center=Array.from({length:36},(_,i)=>pixel(x+size*(.22+(i%6)*.11),y+size*(.22+Math.floor(i/6)*.11)));
  const rim=[pixel(x+size*.5,y-4),pixel(x+size*.5,y+size+4)];
  if(center.filter(c=>distance(c,backdrop)>16).length<14||rim.some(c=>distance(c,backdrop)>10))continue;
  let match=references.find(r=>r.side===side&&r.center.reduce((sum,c,i)=>sum+distance(c,center[i]),0)/center.length<5);
  if(!match){match={side,center,group:side+'-'+references.length};references.push(match)}
  regions.push({id:side+(regions.filter(r=>r.side===side).length+1),side,group:match.group,x,y,w:size,h:size,radius:Math.round(size*.09),visibleTop:0});
 }
 return regions;
}
async function scanPlainWechatChat(d,im,lines){
 if(d.h/d.w<1.8||d.h/d.w>2.65)return false;
 const pixel=chatImagePixels(im),bubbles=[];
 const from=Math.round(d.w*.237),end=d.h-d.w*.145,step=Math.max(5,Math.round(d.w*.025));
 for(const side of ['left','right']){
  const anchor=d.w*(side==='left'?.162:.839);
  for(let y=from;y<end;y+=step){
   const box=locateChatBubble(pixel,d,side,anchor,y);
   if(!box||box.y<from||box.y+box.h>end)continue;
   bubbles.push(box);y=box.y+box.h;
  }
 }
 if(bubbles.length<3||new Set(bubbles.map(box=>box.side)).size<2)return false;
 bubbles.sort((a,b)=>a.y-b.y);
 const ios=d.system==='iOS'||bubbles.filter(box=>box.side==='right').every(box=>box.edge<d.w*.837);
 const font=ios?'pf':'oppo4',latinFont=ios?'sfText':null;
 await Promise.all([font,latinFont].filter(Boolean).map(id=>document.fonts.load(canvasFont(id))));
 const detected=[];
 for(const [index,bubble] of bubbles.entries()){
  const pad=bubble.pad*.35;
  let rows=lines.filter(l=>l.x>=bubble.x+pad&&l.x+l.w<=bubble.x+bubble.w-pad&&
   l.y>=bubble.y+pad&&l.y+l.h<=bubble.y+bubble.h-pad&&l.confidence>=58&&/[\p{L}\p{N}]/u.test(l.text));
  if(!rows.length)rows=await readChatBubble(im,bubble);
  if(!rows.length)continue;
  rows.sort((a,b)=>a.y-b.y||a.x-b.x);
  const message=rows.map(row=>row.words.map((word,i)=>i&&word.x-(row.words[i-1].x+row.words[i-1].w)>row.h*.16?' '+word.text:word.text).join('').replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu,'')).join('\n');
  if(!/[\p{L}\p{N}]/u.test(message))continue;
  const raw={...union(rows),key:'chatMessage'+index,original:message,role:'聊天消息',font,
   color:bubble.side==='left'?'#1a1a1a':'#122006',bg:bubble.color,defaultAlign:'left',latinFont,chatBubble:bubble};
  bubble.maxHeight=Math.max(bubble.h,(bubbles[index+1]?.y??end)-bubble.y-8);
  detected.push(raw);
 }
 if(detected.length<3)return false;
 Object.assign(d,{app:'微信',layout:'聊天消息',wechatLayout:'聊天消息',theme:'浅色',fieldLayout:true,ocrRead:true});
 if(ios){
  Object.assign(d,{system:'iOS',device:'苹果'});
  const avatars=locateIosChatAvatars(pixel,d,bubbles);
  if(avatars.length)d.chatAvatars=avatars;
 }
 for(const raw of detected){
  const f=prepare(raw,d);
  f.font=f.refFont=font;f.basePx=f.px=d.w*.043;
  d.fields.push(f);
 }
 return true;
}
function chatGlyphFont(f,glyph,index){
 return f.charFonts?.[index]||(f.font===f.refFont&&f.latinFont&&/^[\x20-\x7e]+$/.test(glyph)?f.latinFont:f.font);
}
function measureChatMessage(f,value,limit){
 const words=new Intl.Segmenter(undefined,{granularity:'grapheme'});
 const space=Math.max(1,limit),rows=[];
 let row=[],width=0,index=0;
 function flush(){rows.push({row,width});row=[];width=0}
 for(const {segment} of words.segment(value)){
  if(segment==='\n'){flush();index+=segment.length;continue}
  const id=chatGlyphFont(f,segment,index),font=fontWeight(id)+' '+f.px+'px '+fontFamily({font:id})+',"Apple Color Emoji","Segoe UI Emoji"';
  metricCtx.font=font;
  const advance=Math.max(0,metricCtx.measureText(segment).width+f.tracking);
  if(row.length&&width+advance>space)flush();
  row.push({segment,font,x:width});width+=advance;index+=segment.length;
 }
 flush();
 const w=Math.max(1,...rows.map(line=>line.width)),lineHeight=f.px*1.25,h=rows.length*lineHeight;
 return {rows,w,h,lineHeight};
}
function chatMessageRaster(f,value,limit,maxHeight=Infinity){
 let measured=measureChatMessage(f,value,limit);
 // A screenshot has fixed vertical space. Fit long edits before they overlap the next row.
 if(measured.h>maxHeight){
  let low=0,high=f.px;
  for(let i=0;i<11;i++){
   const px=(low+high)/2;
   if(measureChatMessage({...f,px},value,limit).h<=maxHeight)low=px;else high=px;
  }
  f={...f,px:low};measured=measureChatMessage(f,value,limit);
 }
 const {rows,w,h,lineHeight}=measured;
 const c=makeCanvas(w+8,h+8),ctx=c.getContext('2d');
 ctx.fillStyle=f.color;ctx.textBaseline='alphabetic';
 for(const [i,line] of rows.entries())for(const glyph of line.row){
  ctx.font=glyph.font;ctx.fillText(glyph.segment,glyph.x+3,3+f.px*.98+i*lineHeight);
 }
 return {c,w,h};
}
function layoutChatMessage(f,im,alignmentKey,overlayColor,parts,byKey){
 const box=f.chatBubble,align=alignmentKey===f.key,dirty=!align&&changed(f);
 if(!dirty&&!align){byKey[f.key]=[f];return}
 const maxTextHeight=align?Infinity:Math.max(f.px, (box.maxHeight??box.h)-box.pad*1.2);
 const g=chatMessageRaster(f,align?f.original:f.value,box.limit-2*box.pad,maxTextHeight);
 const gap=box.side==='right'?box.x+box.w-f.x-f.w:f.x-box.x;
 const keepSize=align||f.value===f.original&&f.px===f.basePx&&f.font===f.refFont&&f.tracking===(f.baseTracking??0);
 const w=keepSize?box.w:Math.min(box.limit,Math.max(box.pad*2+g.w,box.h*.55));
 const h=Math.max(box.h,g.h+box.pad*1.2);
 const x=(box.side==='right'?box.x+box.w-w:box.x)+(align?0:f.dx);
 const y=box.y+(align?0:f.dy);
 const textX=align?f.x:box.side==='right'?x+w-box.pad-g.w:x+(keepSize?gap:box.pad);
 const target={x:textX,y:align?f.y-f.px*.18:y+Math.max(0,(h-g.h)/2),w:g.w,h:g.h};
 const bubble=dirty?{...box,x,y,w,h}:null;
 parts.push({g,im,key:f.key,src:f,target,dirty,bubble,phaseX:0,phaseY:0,
  align:align?tint(g,overlayColor):null,renderValue:align?f.original:f.value});
 byKey[f.key]=[target];
}
function paintChatBubble(ctx,part){
 const source=part.src.chatBubble,box=part.bubble;
 const tailY=source.y+Math.min(source.h*.5,source.r*4.5);
 const tipOnRight=source.side==='right',edge=tipOnRight?box.x+box.w:box.x,sign=tipOnRight?1:-1;
 ctx.fillStyle=source.outside;
 ctx.fillRect(source.x-(tipOnRight?2:source.tail+2),source.y-2,source.w+source.tail+4,source.h+4);
 ctx.fillStyle=box.color;ctx.beginPath();ctx.roundRect(box.x,box.y,box.w,box.h,box.r);ctx.fill();
 ctx.beginPath();const ny=tailY+box.y-source.y;
 ctx.moveTo(edge-sign*2,ny-box.tail);
 ctx.lineTo(edge+sign*box.tail,ny-2);
 ctx.quadraticCurveTo(edge+sign*(box.tail+3),ny,edge+sign*box.tail,ny+2);
 ctx.lineTo(edge-sign*2,ny+box.tail);ctx.closePath();ctx.fill();
}
