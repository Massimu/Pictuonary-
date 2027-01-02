const test=require('node:test'),assert=require('node:assert/strict');
const G=require('../game.js'),T=require('../telephone.js');
test('host can run more than 50 rounds and recycle a small word pool',()=>{
 const s=G.create({id:'a',name:'A'});G.addPlayer(s,'b','B');
 assert.ok(G.configure(s,{...s.settings,rounds:80,category:'all'}));
 const bank=[{word:'سیب',level:'easy',category:'food'},{word:'گلابی',level:'easy',category:'food'}];
 let previous;
 for(let i=0;i<80;i++){
  assert.ok(G.begin(s,bank,()=>0));assert.notEqual(s.word.word,previous);previous=s.word.word;
  assert.ok(G.end(s,'skip'));
 }
 assert.equal(G.begin(s,bank),false);assert.equal(s.phase,'finished');
 assert.equal(s.replays.length,80);
});
test('open-ended matches do not end at zero rounds',()=>{
 const s=G.create({id:'a',name:'A'});G.addPlayer(s,'b','B');
 assert.ok(G.configure(s,{...s.settings,rounds:0,category:'all'}));
 assert.ok(G.begin(s,[{word:'سیب',level:'easy',category:'food'}]));assert.equal(s.round,1);
});
test('long telephone chains rotate correctly over multiple passes',()=>{
 const s=T.create('a','A');T.join(s,'b','B','auth');T.join(s,'c','C','auth');
 T.configure(s,90,25);assert.ok(T.start(s,1000));assert.equal(s.totalSteps,25);
 for(let step=0;step<25;step++)for(const id of s.order){
  const chain=T.chainFor(s,id,step);assert.ok(chain>=0&&chain<s.order.length);
  assert.equal(T.author(s,chain,step),id);
 }
});
test('host can end a long telephone chain early and reveal completed work',()=>{
 const s=T.create('a','A');T.join(s,'b','B','auth');T.configure(s,90,1200);T.start(s,1000);
 T.setDraft(s,'a',s.run,0,{text:'گربه'},1,1100);
 assert.ok(T.finish(s,1200));assert.equal(s.phase,'reveal');assert.equal(s.totalSteps,1);
 assert.equal(s.chains[0].entries[0].text,'گربه');
});
