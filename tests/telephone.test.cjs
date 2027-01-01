const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../telephone.js');
const stroke=[{c:'#6548c7',w:.01,p:[[.1,.2],[.4,.8]]}];
function room(n=4){
 const s=T.create('host','میزبان');
 for(let i=1;i<n;i++)assert.equal(T.join(s,'p'+i,'بازیکن '+i,'secret'+i),true);
 return s;
}
test('lobby validation and settings',()=>{
 const s=room(2);
 assert.equal(T.join(s,'p2','میزبان','x'),false);
 assert.equal(T.configure(s,30,3),true);
 assert.equal(T.start(s,1000),true);
 assert.equal(s.totalSteps,3);
 assert.equal(T.join(s,'late','دیر','x'),false);
 assert.equal(T.configure(s,60,2),false);
 assert.equal(T.start(T.create('host','تنها'),0),false);
});
test('all players rotate through private chains and reveal in order',()=>{
 for(const n of [2,3,4,8]){
  const s=room(n),ids=s.players.map(p=>p.id);T.configure(s,30,0);T.start(s,1000);
  for(let step=0;step<s.totalSteps;step++){
   const chainIndexes=ids.map(id=>T.chainFor(s,id));
   assert.equal(new Set(chainIndexes).size,n);
   for(const id of ids){
    const c=T.chainFor(s,id),v=T.view(s,id);
    assert.equal(T.author(s,c,step),id);
    assert.equal(v.task.kind,step%2?'draw':'text');
    assert.equal(v.entries,undefined);assert.equal(v.album,undefined);
    assert.ok(v.players.every(p=>!('auth' in p)));
    assert.equal(v.task.previous?.kind,step?(step%2?'text':'draw'):undefined);
    const payload=step%2?{strokes:stroke}:{text:'متن '+id};
    assert.equal(T.submit(s,id,step,payload,1100+step*2000),true);
    assert.equal(T.submit(s,id,step,payload,1100+step*2000),false);
   }
   assert.equal(T.advance(s,2200+step*2000),false);
   assert.equal(T.advance(s,2400+step*2000),true);
  }
  assert.equal(s.phase,'reveal');
  assert.equal(T.albumChain(s,0),null);
  assert.equal(T.view(s,'host').entries.length,1);
  assert.equal(T.revealControl(s,'unlock'),true);
  assert.equal(T.view(s,'p1').album.length,n);
  assert.equal(T.albumChain(s,0).entries.length,s.totalSteps);
  assert.equal(T.selectChain(s,n-1),true);
  assert.equal(T.albumChain(s,0).entries.length,s.totalSteps);
  assert.equal(T.selectChain(s,n),false);
 }
});
test('pause, timeout, invalid drawings and missing tasks',()=>{
 const s=room(2);T.configure(s,30,3);T.start(s,1000);
 assert.equal(T.submit(s,'host',0,{text:'   '},1100),false);
 T.pause(s,2000);assert.equal(s.remaining,29000);
 assert.equal(T.submit(s,'host',0,{text:'a'},3000),false);
 assert.equal(T.advance(s,50000),false);
 T.pause(s,50000);assert.equal(s.deadline,79000);
 assert.equal(T.advance(s,79000+T.GRACE),true);
 assert.equal(T.view(s,'host').task.previous.kind,'missing');
 assert.equal(T.cleanDrawing([{p:[[NaN,0],[-1,0]]}]),null);
 assert.equal(T.submit(s,'host',1,{strokes:[]},80000),false);
 assert.equal(T.advance(s,80000,true),true);
 assert.equal(T.advance(s,81000,true),true);
 assert.equal(s.phase,'reveal');
 assert.equal(T.revealControl(s,'play',90000),true);
 assert.equal(T.revealControl(s,'tick',92499),false);
 assert.equal(T.revealControl(s,'tick',92500),true);
 assert.equal(s.reveal.step,1);
 assert.equal(T.lobby(s),true);assert.equal(s.phase,'lobby');
});
test('drawing validation caps points and sanitizes colors',()=>{
 const clean=T.cleanDrawing([{c:'url(bad)',w:200,p:Array.from({length:2200},()=>[.12345,.5])}]);
 assert.equal(clean[0].p.length,1800);assert.equal(clean[0].c,T.colors[0]);
 assert.equal(clean[0].w,.04);assert.equal(clean[0].p[0][0],.123);
});
test('telephone page contains all app controls and deployment assets',()=>{
 const fs=require('node:fs'),html=fs.readFileSync(require.resolve('../telephone.html'),'utf8');
 const js=fs.readFileSync(require.resolve('../telephone-app.js'),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'missing '+m[1]);
 assert.match(html,/<span id="textLabel">[^<]*<\/span><textarea id="textInput"/);
 const workflow=fs.readFileSync(require.resolve('../.github/workflows/pages.yml'),'utf8');
 const sw=fs.readFileSync(require.resolve('../sw.js'),'utf8');
 for(const f of ['telephone.html','telephone.css','telephone.js','telephone-app.js'])assert.ok(sw.includes(f));
 assert.ok(workflow.includes('telephone.html'));
});
