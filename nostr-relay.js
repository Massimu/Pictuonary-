/* Optional port-443 transport. Only the application's encrypted envelopes are relayed.
   Nostr events are ephemeral and signed with a disposable, in-memory key. */
(function(root){
'use strict';
if(typeof module!=='undefined'&&module.exports&&!root.PictNostrCrypto)require('./nostr-crypto.js');
const ENDPOINTS={
 'nostr-primal':'wss://relay.primal.net',
 'nostr-net':'wss://relay.nostr.net',
 'nostr-snort':'wss://relay.snort.social'
};
class NostrRelay{
 constructor(topics,onMessage,onReady,onLost,onStatus,brokerId){
  Object.assign(this,{topics,onMessage,onReady,onLost,onStatus,brokerId});
  this.kind='nostr';this.ready=false;this.closed=false;this.autoReconnect=false;this.delay=1000;
  this.pending=new Map();this.seen=new Set();this.sub='pict';
 }
 connect(){
  if(this.closed)return Promise.reject(Error('اتصال بسته است'));
  return new Promise((resolve,reject)=>{
   let settled=false,ws,probeId;
   const fail=e=>{if(!settled){settled=true;clearTimeout(timeout);reject(e)}};
   const timeout=setTimeout(()=>{fail(Error('زمان اتصال مسیر جایگزین تمام شد'));try{ws?.close()}catch{}},12000);
   try{
    this.identity ||= root.PictNostrCrypto.identity();
    ws=new WebSocket(ENDPOINTS[this.brokerId]);this.ws=ws;
   }catch(e){fail(e);return}
   ws.onopen=()=>{
    ws.send(JSON.stringify(['REQ',this.sub,{kinds:[20001],'#t':this.topics,limit:0}]));
   };
   ws.onmessage=e=>{
    if(ws!==this.ws||typeof e.data!=='string'||e.data.length>70000)return;
    let m;try{m=JSON.parse(e.data)}catch{return}
    if(!Array.isArray(m))return;
    if(m[0]==='EOSE'&&m[1]===this.sub&&!probeId){
     // A subscription alone does not establish that publishing is permitted.
     const probe=root.PictNostrCrypto.sign(this.identity,this.topics[0],'[]');probeId=probe.id;
     ws.send(JSON.stringify(['EVENT',probe]));return;
    }
    if(m[0]==='OK'&&m[1]===probeId){
     if(m[2]!==true){fail(Error('مسیر جایگزین انتشار را نپذیرفت'));ws.close();return}
     if(!settled){settled=true;clearTimeout(timeout);this.ready=true;this.delay=1000;resolve();this.onReady()}
     return;
    }
    if(m[0]==='OK'&&m[2]===false&&this.ready){this.onStatus?.('مسیر جایگزین محدود شده است');ws.close();return}
    if(m[0]!=='EVENT'||m[1]!==this.sub)return;
    const event=m[2];
    if(!event||this.seen.has(event.id)||!root.PictNostrCrypto.verify(event))return;
    const topic=event.tags[0][1];if(!this.topics.includes(topic))return;
    this.seen.add(event.id);if(this.seen.size>512)this.seen.delete(this.seen.values().next().value);
    let list;try{list=JSON.parse(event.content)}catch{return}
    if(!Array.isArray(list)||list.length>100)return;
    for(const payload of list)if(typeof payload==='string'&&payload.length<=12000)this.onMessage(topic,payload);
   };
   ws.onerror=()=>{fail(Error('مسیر جایگزین در دسترس نیست'));try{ws.close()}catch{}};
   ws.onclose=()=>{
    if(ws!==this.ws)return;
    clearTimeout(timeout);clearTimeout(this.flushTimer);this.flushTimer=null;this.pending.clear();
    const was=this.ready;this.ready=false;fail(Error('اتصال مسیر جایگزین قطع شد'));
    if(was)this.onLost();
    if(!this.closed&&this.autoReconnect)this.schedule();
   };
  });
 }
 schedule(){
  clearTimeout(this.retry);if(this.closed)return;
  this.retry=setTimeout(()=>this.connect().catch(()=>this.schedule()),this.delay+Math.floor(Math.random()*500));
  this.delay=Math.min(15000,this.delay*2);
 }
 publish(topic,payload){
  if(!this.ready||this.ws?.readyState!==1||this.ws.bufferedAmount>4000000||payload.length>12000)return false;
  const list=this.pending.get(topic)||[];list.push(payload);this.pending.set(topic,list);
  if(!this.flushTimer)this.flushTimer=setTimeout(()=>this.flush(),150);
  return true;
 }
 flush(){
  clearTimeout(this.flushTimer);this.flushTimer=null;
  if(!this.ready||this.ws?.readyState!==1){this.pending.clear();return}
  for(const [topic,list] of this.pending){
   let batch=[];
   const send=()=>{
    if(!batch.length)return;
    const event=root.PictNostrCrypto.sign(this.identity,topic,JSON.stringify(batch));
    this.ws.send(JSON.stringify(['EVENT',event]));batch=[];
   };
   for(const p of list){if(batch.length>=100||JSON.stringify([...batch,p]).length>50000)send();batch.push(p)}
   send();
  }
  this.pending.clear();
 }
 close(){
  this.closed=true;this.ready=false;clearTimeout(this.retry);clearTimeout(this.flushTimer);
  this.pending.clear();try{this.ws?.close()}catch{}
 }
}
const api={NostrRelay,ids:Object.keys(ENDPOINTS)};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.PictNostr=api;
})(globalThis);
