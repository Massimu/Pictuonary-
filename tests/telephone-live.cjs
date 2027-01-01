// Optional integration test using synthetic data on the public relay.
const assert=require('node:assert/strict'),O=require('../online.js'),T=require('../telephone.js');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const identity=await O.createIdentity(),room=O.token(18),secret=O.token(32),ids=[O.token(18),O.token(18)];
 const s=T.create('host','میزبان'),guests=[],views=[null,null];let host;
 const wait=async(pred,label)=>{const end=Date.now()+35000;while(Date.now()<end){if(pred())return;await delay(100)}throw Error('Timeout: '+label)};
 const publish=()=>ids.forEach(id=>host.send(id,{type:'view',value:T.view(s,id)}));
 host=new O.Room({room,secret,id:'host',host:true,identity,onData:(id,m)=>{
  if(m.type==='join'){if(!s.players.some(p=>p.id===id))T.join(s,id,m.name,m.auth);publish();return true}
  if(m.type==='submit'){T.submit(s,id,m.step,m.payload);publish()}
  if(m.type==='album')host.send(id,{type:'album',chain:T.albumChain(s,m.index)});
 }});
 try{
  await host.connect();
  for(let i=0;i<2;i++){
   let g;g=new O.Room({room,secret,id:ids[i],publicKeys:identity,onJoin:()=>g.send('host',{type:'join',name:'بازیکن '+i,auth:'x'}),onData:(_,m)=>{if(m.type==='view')views[i]=m.value}});guests.push(g);
  }
  await Promise.all(guests.map(g=>g.connect()));await wait(()=>views.every(Boolean),'lobby');
  // Exercise a real preferred-route failure when a second broker is reachable.
  await delay(5000);
  const group=guests[0].mqtt,preferred=group.preferred;
  if(preferred&&group.clients.filter(c=>c.ready).length>1){
   group.clients.find(c=>c.brokerId===preferred).ws.close();
   await wait(()=>group.preferred!==preferred&&guests[0].joined,'route failover');
   console.log('PASS: preferred relay failover');
  }else console.log('Only one relay available; failover check skipped');
  T.configure(s,30,3);T.start(s);publish();
  for(let step=0;step<3;step++){
   await wait(()=>views.every(v=>v.phase==='play'&&v.step===step),'step '+step);
   assert.ok(views.every(v=>!v.entries&&!v.album));
   const payload=step%2?{strokes:[{c:'#6548c7',w:.01,p:[[.1,.2],[.4,.7]]}]}:{text:'آزمون'};
   T.submit(s,'host',step,payload);guests.forEach(g=>g.send('host',{type:'submit',step,payload}));
   await wait(()=>s.chains.every(c=>c.entries[step]),'submissions '+step);
   T.advance(s,Date.now(),true);publish();
  }
  T.revealControl(s,'unlock');publish();await wait(()=>views.every(v=>v.phase==='reveal'&&v.album?.length===3),'album');
  console.log('PASS: three clients, private turns and shared album');
 }finally{guests.forEach(g=>g.close());host.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
