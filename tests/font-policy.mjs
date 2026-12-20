import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../v2/training-camp.js',import.meta.url),'utf8');
const segment=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const context=vm.createContext({macKeys:true,faces:[{id:'sfRounded700'}],harmonyPage:()=>false,paragraphFace:()=> 'inferred'});
vm.runInContext(segment('function numericPeer(', 'const replacedTrainingProfiles')+
  segment('function trainedStyle(', 'async function applyTraining('), context);
const field={font:'manual',original:'12****90',x:1,y:90,h:20};
const adjacent={x:1,y:110,h:20,dateInkFit:true,font:'adjacent'};
const profile={system:'iOS',explicitFonts:true,fields:[field,adjacent]};
assert.equal(context.numericPeer({...profile,explicitFonts:false},field),adjacent);
assert.equal(context.numericPeer(profile,field),null);
const phone={app:'电话',system:'iOS'};
assert.equal(context.trainedStyle(phone,profile,field).font,'manual');
const rounded={...field,roundedStyle:{font:'sfRounded700'}};
assert.equal(context.trainedStyle(phone,profile,rounded).font,'sfRounded700');
context.macKeys=false;
assert.equal(context.trainedStyle(phone,profile,rounded).font,'manual');
assert.equal(context.trainedStyle(phone,{explicitFonts:false},field).font,'inferred');
if(process.argv[2]){
 let protectedFields=0,conflicts=0;
 for(const p of Object.values(JSON.parse(readFileSync(process.argv[2])).profiles)){
  if(!p.explicitFonts) continue;
  for(const f of p.fields){
   const prior=context.numericPeer({...p,explicitFonts:false},f);
   if(prior && prior.font!==f.font)conflicts++;
   assert.equal(context.numericPeer(p,f),null);
   assert.equal(context.trainedStyle(p,p,f).font,f.font);
   protectedFields++;
  }
 }
 console.log({protectedFields,conflicts});
}
