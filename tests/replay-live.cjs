// Optional public-relay integration test using synthetic game data.
const assert=require('node:assert/strict'),O=require('../online.js'),G=require('../game.js'),R=require('../replay.js');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const identity=await O.createIdentity(),room=O.token(18),secret=O.token(32),id=O.token(18);
 const state=G.create({id:'host',name:'میزبان'});let host,guest,view,archive,pong=0;
 const wait=async(pred,label)=>{const end=Date.now()+35000;while(Date.now()<end){if(pred())return;await delay(100)}throw Error('Timeout: '+label)};
 const send=()=>{
  const v=G.view(state,id);
  host.sendLatest(id,'view',{type:'view',value:v});
 };
 host=new O.Room({room,secret,id:'host',host:true,identity,onData:(who,m)=>{
  if(m.type==='join'){if(!state.players.some(p=>p.id===who))G.addPlayer(state,who,'دوست');send();return true}
  if(m.type==='replay'){const item=G.replay(state,m.round);if(item)host.sendLatest(who,'replay',{type:'replay',item})}
  if(m.type==='sync')send();
 }});
 guest=new O.Room({room,secret,id,publicKeys:identity,onJoin:()=>guest.send('host',{type:'join'}),
  onData:(_,m)=>{if(m.type==='view')view=m.value;if(m.type==='replay')archive=m.item}});
 try{
  await host.connect();await guest.connect();await wait(()=>view?.players.length===2,'lobby');
  G.begin(state,[{word:'سیب',level:'easy',category:'x',classic:true}],()=>0);
  G.start(state);G.drawOp(state,'host',{kind:'begin',point:[.1,.2],width:.01,color:'#2563eb'});
  G.drawOp(state,'host',{kind:'points',points:[[.3,.5],[.8,.7]]});
  G.end(state,'skip');send();await wait(()=>view?.phase==='result','result');
  assert.equal(view.replays,undefined);assert.equal(view.replayIndex[0].art,undefined);
  guest.send('host',{type:'replay',round:1});await wait(()=>archive,'archive');
  assert.equal(R.unpack(archive.art)[0].points.length,3);
  guest.heartbeat();await wait(()=>guest.metrics.rtt!=null,'round trip');
  console.log('PASS: encrypted replay delivery, metadata privacy and round-trip health');
 }finally{guest.close();host.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
