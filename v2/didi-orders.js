// A list can contain multiple independent orders. Keep line and token IDs local to each card.
function readDidiOrders(d,im,lines){
 const content=lines.map(l=>l.text).join('\n');
 if(!/待出发|查看出行消费|滴滴轻享/.test(content)||!/起点[:：]/.test(content)||!/终点[:：]/.test(content))return false;
 const groups=[],fields=[];
 for(const l of lines){
  const match=/^(起点|终点|下单时间)[:：](.+)$/.exec(l.text);
  if(!match)continue;
  const [,label,value]=match,ink=readInkLine(im,l,'','body');
  if(!ink)continue;
  const {field,columns}=ink;
  const ctx=ticketRegion(im,field);
  function box(a,b){
   let top=field.h,bottom=-1;
   for(let x=a;x<b;x++)for(let y=0;y<field.h;y++)if(ctx.data[(y*field.w+x-field.x)*4]<156){top=Math.min(top,y);bottom=Math.max(bottom,y)}
   return {x:a,y:field.y+top,w:b-a,h:bottom-top+1};
  }
  // The label/value gap is wider than the gaps inside the Chinese label.
  const pitch=field.h*1.08;
  const gap=columns.slice(1).map(([x],i)=>({i:i+1,x,g:x-columns[i][1]}))
   .filter(v=>v.x-field.x>pitch*(label.length-.3)&&v.x-field.x<pitch*(label.length+2))
   .sort((a,b)=>b.g-a.g)[0];
  if(!gap)continue;
  const runs=columns.slice(gap.i),parts=[];
  function add(text,font,a,b){
   if(!text||a>=b)return;
   const key='didiRow'+groups.length+'Part'+parts.length;
   parts.push({...field,...box(runs[a][0],runs[b-1][1]),key,role:label+' · '+text,original:text,font});
  }
  if(label==='下单时间'){
   const date=/^(\d{4})年(\d{1,2})月(\d{1,2})日(\d{1,2}:\d{2})$/.exec(value);
   if(!date)continue;
   const tokens=[date[1],'年',date[2],'月',date[3],'日',date[4]];
   const length=tokens.join('').length;
   if(runs.length===length+1&&date[2]==='1'){
    const one=runs.slice(5,7);
    if(one.every(([a,b])=>b-a<field.h*.37)&&Math.abs((one[0][1]-one[0][0])-(one[1][1]-one[1][0]))<=2)tokens[2]='11';
   }
   if(runs.length!==tokens.join('').length)continue;
   let pos=0;
   for(const s of tokens){add(s,/^\d/.test(s)?'sfDisplay':'pf',pos,pos+s.length);pos+=s.length}
  }else{
   const tokens=value.match(/[0-9]+|[-－–—]|[^0-9－–—-]+/g)||[];
   const dashes=runs.map(([a,b],i)=>({i,r:box(a,b)})).filter(({r})=>r.w>field.h*.25&&r.h<field.h*.19&&r.w>r.h*2.5);
   if(tokens.filter(s=>/^[-－–—]$/.test(s)).length!==dashes.length)continue;
   let pos=0,dash=0;
   for(let i=0;i<tokens.length;i++){
    const s=tokens[i],number=/^\d+$/.test(s);
    let end;
    if(/^[-－–—]$/.test(s))end=dashes[dash++].i+1;
    else if(number)end=pos+s.length;
    else{
     end=dashes[dash]?.i??runs.length;
     for(let j=i+1;j<tokens.length&&!/^[-－–—]$/.test(tokens[j]);j++){
      if(/^\d+$/.test(tokens[j]))end-=tokens[j].length;
      else {metricCtx.font=canvasFont('pf');const target=runs[pos][0]+metricCtx.measureText(s).width*field.h/measure('pf',s).h;
       end=runs.reduce((best,r,k)=>k>pos&&Math.abs(r[0]-target)<Math.abs(runs[best][0]-target)?k:best,pos);break}
     }
    }
    if(end<=pos||end>runs.length){parts.length=0;break}
    add(s,number?'sfDisplay':'pf',pos,end);pos=end;
   }
   if(pos!==runs.length)continue;
  }
  if(parts.length){groups.push({parts,redrawTogether:true});fields.push(...parts.map(p=>prepare(p,{...d,device:'苹果'})))}
 }
 if(!groups.length)return false;
 for(const line of lines){
  const fare=/^[¥￥关Y](\d+(?:\.\d{2}))$/.exec(line.text);
  if(fare&&line.x>d.w*.65&&lines.some(l=>/^起点[:：]/.test(l.text)&&Math.abs(l.y+l.h/2-line.y-line.h/2)<Math.max(l.h,line.h)*.75)){
   const ink=readInkLine(im,line,'¥'+fare[1],'didiFare'+d.mainText.length);
   if(ink)d.mainText.push(prepare({...ink.field,role:'行程金额',defaultAlign:'right',font:'barlowSCRegular'},{...d,device:'苹果'}));
   continue;
  }
  if(line.x<d.w*.68||!/^(已关闭|已完成|已取消|待支付|进行中)$/.test(line.text))continue;
  if(!lines.some(l=>/^起点[:：]/.test(l.text)&&l.y>line.y&&l.y-line.y<d.w*.15))continue;
  const ink=readInkLine(im,line,line.text,'body'+d.mainText.length);
  if(ink)d.mainText.push(prepare({...ink.field,role:'订单状态',defaultAlign:'right',font:'pf'},{...d,device:'苹果'}));
 }
 Object.assign(d,{app:'滴滴',layout:'出行订单列表',device:'苹果',system:'iOS',evidence:'订单列表版式匹配 · iOS 字体预设',theme:'浅色',ocrRead:true,ticketGroups:groups,fields});return true;
}
