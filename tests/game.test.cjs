const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../game.js'),B=require('../words.js').words,O=require('../online.js'),Backup=require('../backup.js');
function room(names=['a','b','c','d'],settings={}){
 const s=G.create({id:names[0],name:names[0]});
 for(const id of names.slice(1))assert.equal(G.addPlayer(s,id,id),true);
 G.configure(s,{...s.settings,...settings});G.autoTeams(s);return s;
}
test('bank, normalization and custom categories',()=>{
 assert.ok(B.length>=1200);assert.equal(new Set(B.map(w=>G.normalize(w.word))).size,B.length);
 for(const level of ['easy','medium','hard'])assert.ok(B.filter(w=>w.level===level).length>=300);
 assert.equal(G.normalize('كِتاب‌خانه'),G.normalize('کتاب خانه'));
 assert.equal(G.pick(B,'easy','missing',[]),null);
});
test('solo teams can play and artists rotate across teams and members',()=>{
 const s=room();assert.equal(G.ready(s),true);
 const artists=[];
 for(let i=0;i<6;i++){
  assert.equal(G.begin(s,B,()=>0),true);artists.push(s.drawer);
  assert.equal(G.start(s,1000),true);G.end(s,'skip',2000);
 }
 assert.deepEqual(artists,['a','b','c','d','a','b']);
 const solo=room(['a','b']);assert.equal(G.ready(solo),true);G.begin(solo,B);G.start(solo,0);
 assert.equal(G.guess(solo,'b',solo.word.word,1000).ended,true);
});
test('only artist sees secret; all other teams can guess at their own speed',()=>{
 const s=room(['a','b','c'],{teams:3});G.begin(s,B,()=>0);G.start(s,1000);
 assert.ok(G.view(s,'a').word);for(const id of ['b','c'])assert.equal(G.view(s,id).word,null);
 assert.equal(G.guess(s,'a',s.word.word,2000).kind,'denied');
 assert.equal(G.guess(s,'b','wrong',2000).kind,'wrong');
 const first=G.guess(s,'b',s.word.word,7000);assert.equal(first.kind,'correct');assert.equal(first.ended,false);
 const second=G.guess(s,'c',s.word.word,31000);assert.ok(first.points>second.points);assert.equal(second.ended,true);
 assert.equal(s.phase,'result');assert.equal(s.result.word,s.word.word);assert.equal(s.result.artistBonus,100);
});
test('one award per team and one correct per player',()=>{
 const s=room();G.begin(s,B,()=>0);G.start(s,0);
 // Team 0 has artist a and teammate c. Team 1 has b and d.
 const b=G.guess(s,'b',s.word.word,1000),d=G.guess(s,'d',s.word.word,2000);
 assert.ok(b.points>0);assert.equal(d.points,0);assert.equal(G.guess(s,'b',s.word.word,3000).kind,'denied');
 assert.equal(G.guess(s,'c',s.word.word,4000).ended,true);
 assert.equal(s.solved.length,2);
});
test('host time controls scoring, pause and timeout',()=>{
 const s=room(['a','b']);G.begin(s,B);G.start(s,1000);G.pause(s,11000);
 assert.equal(s.remaining,50);assert.equal(G.guess(s,'b',s.word.word,12000).kind,'denied');
 G.pause(s,20000);assert.equal(s.deadline,70000);
 assert.equal(G.guess(s,'b',s.word.word,70000).kind,'denied');
 assert.equal(G.scoreAt(s,70000),100);assert.equal(G.scoreAt(s,20000),850);
});
test('lobby configuration, assignment, disconnects and capacity',()=>{
 const s=room(['a','b','c'],{teams:3});assert.equal(G.ready(s),true);
 assert.equal(G.assign(s,'c',9),false);assert.equal(G.assign(s,'c',0),true);assert.equal(G.ready(s),false);
 G.autoTeams(s);assert.equal(G.ready(s),true);s.players[1].connected=false;assert.equal(G.ready(s),false);
 assert.equal(G.addPlayer(s,'z','a'),false);
});
test('drawing permissions and bounds',()=>{
 const s=room();G.begin(s,B);G.start(s,0);
 const op={kind:'begin',point:[.2,.3],color:'#2563eb',width:.01};
 assert.equal(G.drawOp(s,'b',op),false);assert.equal(G.drawOp(s,'a',op),true);
 assert.equal(G.drawOp(s,'a',{kind:'points',points:[[2,1]]}),false);
 assert.equal(G.drawOp(s,'a',{kind:'points',points:[[.3,.4]]}),true);
 assert.equal(G.drawOp(s,'a',{kind:'undo'}),true);assert.equal(s.strokes.length,0);
});
test('encrypted backup round trip rejects tampering',async()=>{
 const key=await O.roomKey(O.token(32)),cipher=await O.seal(key,{text:'سلام'});
 assert.deepEqual(await O.unseal(key,cipher),{text:'سلام'});
 await assert.rejects(O.unseal(key,cipher.replace(/^./,cipher[0]==='A'?'B':'A')));
 const salt=O.random(16),a=await O.derive('a strong password',salt),b=await O.derive('a strong password',salt);
 assert.deepEqual(await O.unseal(b,await O.seal(a,{round:2})),{round:2});
 assert.equal(Backup.repoName('https://github.com/me/private.git'),'me/private');
});
test('private reconnect credentials never appear in player views',()=>{
 const s=G.create({id:'host',name:'میزبان'});
 G.addPlayer(s,'guest','مهمان','private-credential');
 assert.ok(!JSON.stringify(G.view(s,'guest')).includes('private-credential'));
 assert.equal(s.players[1].auth,'private-credential');
});

test('classic mode only draws curated prompts at each level',()=>{
 for(const level of ['easy','medium','hard']){
  const pool=B.filter(w=>w.classic&&w.level===level);
  assert.ok(pool.length>=30);
  const picked=G.pick(B,level,'classic',[],()=>.5);
  assert.equal(picked.classic,true);assert.equal(picked.level,level);
 }
});
