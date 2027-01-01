const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../replay.js'),G=require('../game.js');
test('archive round trip preserves colors, endpoints and bounded playback',()=>{
 const strokes=[{color:'#2563eb',width:.01,points:[[.1234,.2],[.6,.7],[1,1]]},{color:'#ffffff',width:.03,points:[[.5,.5]]}];
 const out=R.unpack(R.pack(strokes));assert.equal(out[0].color,'#2563eb');assert.equal(out[0].width,.01);
 assert.deepEqual(out[0].points[0],[.123,.2]);assert.deepEqual(out[0].points.at(-1),[1,1]);
 assert.equal(R.frame(out,0).length,0);assert.deepEqual(R.frame(out,1),out);
 const big=Array.from({length:300},()=>({color:'#2563eb',width:.01,points:Array.from({length:60},(_,i)=>[i/60,.5])}));
 const small=R.unpack(R.pack(big));assert.ok(small.reduce((n,s)=>n+s.points.length,0)<=R.LIMIT);
 assert.deepEqual(R.unpack([['bad',1,'@@@@']]),[]);
});
test('completed rounds are archived privately and can be retrieved individually',()=>{
 const s=G.create({id:'host',name:'میزبان'});G.addPlayer(s,'guest','دوست');
 G.begin(s,[{word:'سیب',level:'easy',category:'x',classic:true}],()=>0);G.start(s,1000);
 G.drawOp(s,s.drawer,{kind:'begin',point:[.1,.2],color:'#2563eb',width:.01});
 G.drawOp(s,s.drawer,{kind:'points',points:[[.4,.6]]});
 assert.equal(G.replay(s,1),null);G.end(s,'skip',2000);
 const view=G.view(s,'guest');assert.equal(view.replays,undefined);
 assert.equal(view.replayIndex[0].art,undefined);assert.equal(view.replayIndex[0].word,'سیب');
 assert.equal(R.unpack(G.replay(s,1).art).length,1);assert.equal(G.replay(s,2),null);
});
test('latest queued snapshots replace obsolete work and recover after disconnect',async()=>{
 const O=require('../online.js'),room=new O.Room({room:O.token(18),secret:O.token(32),id:'host',host:true});
 room.mqtt={ready:true,close(){}};const seen=[];
 room.queueLatest('view',()=>seen.push(1));room.queueLatest('view',()=>seen.push(2));
 await room.outgoing;assert.deepEqual(seen,[2]);
 room.mqtt.ready=false;room.queueLatest('view',()=>seen.push(3));await room.outgoing;
 room.mqtt.ready=true;room.queueLatest('view',()=>seen.push(4));await room.outgoing;
 assert.deepEqual(seen,[2,4]);room.close();
});
