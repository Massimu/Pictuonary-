const test=require('node:test'),assert=require('node:assert/strict');
const {NostrRelay}=require('../nostr-relay.js');
test('fallback resumes sending after a socket closes during a batch',async()=>{
 const original=globalThis.WebSocket;
 class Socket{
  constructor(){this.readyState=1;this.sent=[]}
  send(s){this.sent.push(JSON.parse(s))}
  close(){this.readyState=3;this.onclose?.()}
 }
 globalThis.WebSocket=Socket;
 const r=new NostrRelay(['pict-lab/test'],()=>{},()=>{},()=>{},()=>{},'nostr-primal');
 const connect=async()=>{
  const ready=r.connect(),ws=r.ws;ws.onopen();
  ws.onmessage({data:JSON.stringify(['EOSE','pict'])});
  const probe=ws.sent.at(-1)[1];
  ws.onmessage({data:JSON.stringify(['OK',probe.id,true,''])});await ready;return ws;
 };
 try{
  const first=await connect();r.publish('pict-lab/test','old');first.close();
  const second=await connect();r.publish('pict-lab/test','new');
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.ok(second.sent.filter(m=>m[0]==='EVENT').length>=2);
 }finally{r.close();globalThis.WebSocket=original}
});
