// Record the source-image point under a pane's center so both panes frame the same detail.
const originalPane=$('#originalViewport'),peekButton=$('#compareTool'),splitButton=$('#splitTool');
const mirroredScroll=new WeakMap();
function viewCenter(v){
 const paper=v.querySelector('.paper');if(!paper)return null;
 const image=paper.getBoundingClientRect(),pane=v.getBoundingClientRect();
 return {x:(pane.left+v.clientWidth/2-image.left)/zoom,y:(pane.top+v.clientHeight/2-image.top)/zoom};
}
function centerOn(v,point){
 if(!point)return;
 const current=viewCenter(v);if(!current)return;
 v.scrollLeft+=(point.x-current.x)*zoom;v.scrollTop+=(point.y-current.y)*zoom;
 mirroredScroll.set(v,[v.scrollLeft,v.scrollTop]);
}
function matchPane(v){
 if(compare)centerOn(v===vport?originalPane:vport,viewCenter(v));
}
for(const pane of [originalPane,vport])pane.addEventListener('scroll',()=>{
 if(!compare)return;
 const pos=mirroredScroll.get(pane);
 if(pos&&pos[0]===pane.scrollLeft&&pos[1]===pane.scrollTop)return;
 matchPane(pane);
},{passive:true});
splitButton.onclick=()=>{
 const center=viewCenter(vport);compare=!compare;board();centerOn(vport,center);matchPane(vport);
};
function peek(active){
 $('#workspace').classList.toggle('peekOriginal',active);
 peekButton.classList.toggle('on',active);peekButton.setAttribute('aria-pressed',String(active));
}
peekButton.onpointerdown=e=>{
 if(e.button!==0)return;e.preventDefault();peekButton.setPointerCapture(e.pointerId);peek(true);
};
for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])peekButton.addEventListener(event,()=>peek(false));
peekButton.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();peek(true)}};
peekButton.onkeyup=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();peek(false)}};
for(const type of ['pointerup','pointercancel','mouseup','blur'])window.addEventListener(type,()=>peek(false),true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)peek(false)});
let originalDrag=null;
originalPane.onpointerdown=e=>{
 if(e.button!==1&&!(e.button===0&&(hand||spaceDown)))return;
 e.preventDefault();originalPane.setPointerCapture(e.pointerId);
 originalDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:originalPane.scrollLeft,top:originalPane.scrollTop};
};
originalPane.onpointermove=e=>{
 const p=originalDrag;if(!p||p.id!==e.pointerId)return;
 originalPane.scrollLeft=p.left+p.x-e.clientX;originalPane.scrollTop=p.top+p.y-e.clientY;matchPane(originalPane);
};
originalPane.onlostpointercapture=()=>{originalDrag=null};
originalPane.onauxclick=e=>{if(e.button===1)e.preventDefault()};
