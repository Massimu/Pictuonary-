// Optional live integration check. Uses synthetic data on the public test broker.
const assert=require('node:assert/strict');
const Online=require('../online.js');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const identity=await Online.createIdentity(),room=Online.token(18),secret=Online.token(32);
 const guests=[],received=[[],[],[]],hostEvents=[];let host;
 const ids=Array.from({length:3},()=>Online.token(18));
 host=new Online.Room({room,secret,id:'host',host:true,identity,onData:(id,data)=>{
  hostEvents.push({id,data});
  if(data.type==='join'){host.send(id,{type:'view',privateWord:id===ids[0]?'سیب':null});return true}
  if(data.type==='guess')host.send(id,{type:'reaction',kind:'win'});
 }});
 const wait=async(pred,label)=>{const end=Date.now()+35000;while(Date.now()<end){if(pred())return;await delay(100)}throw Error('Timeout: '+label)};
 try{
  await host.connect();console.log("Host connected");
  for(let i=0;i<ids.length;i++){
   let g;
   g=new Online.Room({room,secret,id:ids[i],host:false,publicKeys:identity,onJoin:()=>g.send('host',{type:'join',name:'test'+i}),
    onData:(_,d)=>received[i].push(d)});
   guests.push(g);
  }
  await Promise.all(guests.map(g=>g.connect()));console.log('Guests connected');
  await wait(()=>received.every(a=>a.some(d=>d.type==='view')),'three guest views');
  assert.equal(received[0].find(d=>d.type==='view').privateWord,'سیب');
  assert.equal(received[1].find(d=>d.type==='view').privateWord,null);
  host.broadcast({type:'draw',op:{kind:'begin',point:[.2,.3]}});
  await wait(()=>received.every(a=>a.some(d=>d.type==='draw')),'signed drawing broadcast');
  guests[1].send('host',{type:'guess',text:'سیب'});
  await wait(()=>received[1].some(d=>d.type==='reaction'),'guess response');
  assert.ok(hostEvents.some(e=>e.id===ids[1]&&e.data.type==='guess'));
  console.log('PASS: host + 3 independent clients, private views, signed drawing and guess response');
 }finally{guests.forEach(g=>g.close());host.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
