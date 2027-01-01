// Optional live test. Forces all clients onto the HTTPS WebSocket fallback.
const assert=require('node:assert/strict'),O=require('../online.js');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const identity=await O.createIdentity(),room=O.token(18),secret=O.token(32);
 const ids=[O.token(18),O.token(18)],routes=['nostr-primal','nostr-net','nostr-snort'];
 const guests=[],received=[[],[]];let host;
 const wait=async(pred,label)=>{const end=Date.now()+45000;while(Date.now()<end){if(pred())return;await delay(100)}throw Error('Timeout: '+label)};
 host=new O.Room({room,secret,id:'host',host:true,identity,brokerId:routes,onData:(id,m)=>{
  if(m.type==='join'){host.sendLatest(id,'view',{type:'view',secretFor:id});return true}
  if(m.type==='guess')host.send(id,{type:'ack',text:m.text});
 }});
 try{
  await host.connect();await wait(()=>host.mqtt.ready,'host relay');
  for(let i=0;i<2;i++){
   let g;g=new O.Room({room,secret,id:ids[i],brokerId:routes,publicKeys:identity,
    onJoin:()=>g.send('host',{type:'join'}),onData:(_,m)=>received[i].push(m)});guests.push(g);
  }
  await Promise.all(guests.map(g=>g.connect()));
  await wait(()=>received.every(a=>a.some(x=>x.type==='view')),'private views');
  assert.equal(received[0].find(x=>x.type==='view').secretFor,ids[0]);
  host.broadcast({type:'draw',point:[.1,.2]});
  await wait(()=>received.every(a=>a.some(x=>x.type==='draw')),'broadcast');
  guests[0].send('host',{type:'guess',text:'آزمون'});
  await wait(()=>received[0].some(x=>x.type==='ack'),'ack');
  // Simulate a refreshed guest tab with the same seat identity and a new transport key.
  guests[0].close();received[0]=[];
  let refreshed;
  refreshed=new O.Room({room,secret,id:ids[0],brokerId:routes,publicKeys:identity,
   onJoin:()=>refreshed.send('host',{type:'join'}),onData:(_,m)=>received[0].push(m)});
  guests[0]=refreshed;await refreshed.connect();
  await wait(()=>received[0].some(x=>x.type==='view'),'refreshed private view');
  refreshed.send('host',{type:'guess',text:'بازگشت'});
  await wait(()=>received[0].some(x=>x.type==='ack'&&x.text==='بازگشت'),'refreshed guess');
  console.log('PASS: port-443 fallback, private views, live drawing, bidirectional messages and refreshed guest seat');
 }finally{guests.forEach(g=>g.close());host.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
