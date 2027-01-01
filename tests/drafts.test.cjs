const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../telephone.js'),G=require('../game.js');
test('telephone confirms latest private drafts at timeout, including drawings',()=>{
 const s=T.create('host','میزبان');T.join(s,'guest','دوست','secret');T.configure(s,30,3);T.start(s,1000);
 assert.equal(T.setDraft(s,'guest',s.run,0,{text:'قدیمی'},1,2000),true);
 assert.equal(T.setDraft(s,'guest',s.run,0,{text:'تازه'},2,3000),true);
 assert.equal(T.setDraft(s,'guest',s.run,0,{text:'قدیمی'},1,4000),false);
 assert.equal(T.setDraft(s,'host',s.run,0,{text:'گربه'},1,4000),true);
 assert.equal(T.view(s,'host').drafts,undefined);
 assert.equal(T.advance(s,s.deadline),false);
 assert.equal(T.advance(s,s.deadline+T.GRACE),true);
 assert.equal(T.view(s,'host').task.previous.text,'تازه');
 assert.equal(T.view(s,'guest').task.previous.text,'گربه');
 const drawing={strokes:[{c:'#6548c7',w:.01,p:[[.1,.2],[.4,.8]]}]};
 assert.equal(T.setDraft(s,'host',s.run,1,drawing,1,s.deadline-1),true);
 assert.equal(T.setDraft(s,'guest',s.run,1,drawing,1,s.deadline+T.GRACE),false);
 assert.equal(T.advance(s,s.deadline+T.GRACE),true);
 assert.equal(T.view(s,'guest').task.previous.kind,'draw');
 assert.equal(T.setDraft(s,'host',s.run-1,2,{text:'old'},2,s.deadline-1),false);
});
test('standard guesses are private and resolved once at timeout',()=>{
 const s=G.create({id:'host',name:'میزبان'});
 G.addPlayer(s,'guest','دوست','secret');
 const bank=[{word:'سیب',level:'easy',category:'خوراکی',classic:true}];
 G.begin(s,bank,()=>0);G.start(s,1000);
 assert.equal(G.setDraft(s,'guest',s.round,'سیب',2000),true);
 assert.equal(G.view(s,'host').drafts,undefined);
 assert.equal(G.timeout(s,s.deadline),false);
 assert.equal(G.timeout(s,s.deadline+G.GRACE),true);
 assert.equal(s.solved.length,1);assert.equal(s.solved[0].points,100);
 assert.equal(G.timeout(s,999999),false);
 assert.equal(s.drafts&&Object.keys(s.drafts).length,0);
});
test('explicit answers replace drafts and stale rounds cannot write',()=>{
 const s=G.create({id:'host',name:'میزبان'});G.addPlayer(s,'guest','دوست');
 G.begin(s,[{word:'سیب',level:'easy',category:'all',classic:true}],()=>0);
 // Default category is classic.
 G.start(s,1000);
 assert.equal(G.setDraft(s,'guest',s.round-1,'سیب',2000),false);
 G.setDraft(s,'guest',s.round,'سیب',2000);G.clearDraft(s,'guest');
 G.timeout(s,s.deadline+G.GRACE);assert.equal(s.solved.length,0);
});
