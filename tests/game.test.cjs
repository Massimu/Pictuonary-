const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../game.js'),B=require('../words.js').words,O=require('../online.js'),Backup=require('../backup.js');
const settings={level:'mixed',category:'all',teams:2,rounds:6,seconds:60};
const make=()=>G.create([{id:'host',name:'مریم'},{id:'guest',name:'علی'}],settings);
test('Persian bank has distinct words and all three levels',()=>{
 assert.equal(B.length,368);
 assert.equal(new Set(B.map(w=>G.normalize(w.word))).size,B.length);
 for(const l of G.levels)assert.ok(B.filter(w=>w.level===l).length>=100);
});
test('secret is visible only to the artist until the round ends',()=>{
 const s=make();G.begin(s,B,()=>0);assert.equal(s.drawer,'host');
 assert.ok(G.view(s,'host').word);assert.equal(G.view(s,'guest').word,null);
 assert.ok(!JSON.stringify(G.view(s,'guest')).includes('"word":"'+s.word.word+'"'));
 G.start(s,1000);assert.equal(G.guess(s,'host',s.word.word,2000),false);
 assert.equal(G.guess(s,'guest',s.word.word,2000),true);
 assert.equal(s.scores[1],1);assert.equal(G.view(s,'guest').result.word,s.word.word);
});
test('rotation, mixed levels, no repeats, timeout and pause',()=>{
 const s=make();G.begin(s,B,()=>0);G.start(s,1000);
 assert.equal(G.pause(s,11000),true);assert.equal(s.remaining,50);
 assert.equal(G.pause(s,20000),true);assert.equal(s.deadline,70000);
 assert.equal(G.guess(s,'guest',s.word.word,70000),false);
 G.end(s,'timeout');const seen=new Set([s.word.word]);
 for(let i=1;i<6;i++){G.begin(s,B,()=>0);assert.equal(s.drawer,i%2?'guest':'host');assert.ok(!seen.has(s.word.word));seen.add(s.word.word);G.start(s,1000);G.end(s,'skip')}
 assert.equal(seen.size,6);G.begin(s,B);assert.equal(s.phase,'finished');
});
test('normalizes Arabic keyboard forms and diacritics',()=>{
 assert.equal(G.normalize('كِتاب‌خانه'),G.normalize('کتاب خانه'));
 assert.equal(G.normalize('  علي! '),G.normalize('علی'));
});
test('drawing permissions and bounds',()=>{
 const s=make();G.begin(s,B);G.start(s,0);
 const op={kind:'begin',point:[.2,.3],color:'#2563eb',width:.01};
 assert.equal(G.drawOp(s,'guest',op),false);assert.equal(G.drawOp(s,'host',op),true);
 assert.equal(G.drawOp(s,'host',{kind:'points',points:[[2,1]]}),false);
 assert.equal(G.drawOp(s,'host',{kind:'points',points:[[.3,.4]]}),true);
 assert.equal(s.strokes[0].points.length,2);
 assert.equal(G.drawOp(s,'host',{kind:'undo'}),true);assert.equal(s.strokes.length,0);
});
test('selected category is respected and exhausted categories stop',()=>{
 const s=G.create([{id:'a',name:'الف'},{id:'b',name:'ب'}],{...settings,level:'easy',category:'حیوانات'});
 G.begin(s,B,()=>0);assert.equal(s.word.category,'حیوانات');
 s.used=B.filter(w=>w.level==='easy'&&w.category==='حیوانات').map(w=>G.normalize(w.word));
 G.start(s);G.end(s,'skip');G.begin(s,B);assert.equal(s.phase,'finished');
});
test('encrypted signaling and backup round trip, rejects tampering',async()=>{
 const key=await O.roomKey(O.token(32)),cipher=await O.seal(key,{text:'سلام'});
 assert.deepEqual(await O.unseal(key,cipher),{text:'سلام'});
 await assert.rejects(O.unseal(key,cipher.replace(/^./,cipher[0]==='A'?'B':'A')));
 const salt=O.random(16),a=await O.derive('a strong password',salt),b=await O.derive('a strong password',salt);
 assert.deepEqual(await O.unseal(b,await O.seal(a,{round:2})),{round:2});
});
test('private repository name validation',()=>{
 assert.equal(Backup.repoName('https://github.com/me/private.git'),'me/private');
 assert.throws(()=>Backup.repoName('https://evil.example/me/private'));
 assert.throws(()=>new Backup.Backup('me/repo','token','short'));
});
