/* Encrypted room relay over MQTT/WebSocket. The public broker sees ciphertext
   and topic metadata only. No WebRTC or cross-site HTTP publishing is needed. */
(function(root){
'use strict';
const Transport=typeof module!=='undefined'&&module.exports?require('./nostr-relay.js'):root.PictNostr;
const enc=new TextEncoder(),dec=new TextDecoder();
function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
function unb64(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))}
function random(n){return crypto.getRandomValues(new Uint8Array(n))}
function token(n){return b64(random(n)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function seal(key,obj){
 const iv=random(12),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(obj)));
 return b64(iv)+'.'+b64(new Uint8Array(data));
}
async function unseal(key,s){
 const [iv,body]=s.split('.');const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},key,unb64(body));
 return JSON.parse(dec.decode(data));
}
async function roomKey(secret){return crypto.subtle.importKey('raw',unb64(secret),'AES-GCM',false,['encrypt','decrypt'])}
async function derive(password,salt){
 const base=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const url64=b=>b64(new Uint8Array(b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const ecdh={name:'ECDH',namedCurve:'P-256'},ecdsa={name:'ECDSA',namedCurve:'P-256'},signAlg={name:'ECDSA',hash:'SHA-256'};
async function createIdentity(){
 const x=await crypto.subtle.generateKey(ecdh,true,['deriveKey']),s=await crypto.subtle.generateKey(ecdsa,true,['sign','verify']);
 return {pub:url64(await crypto.subtle.exportKey('raw',x.publicKey)),verify:url64(await crypto.subtle.exportKey('raw',s.publicKey)),
  exchange:await crypto.subtle.exportKey('jwk',x.privateKey),sign:await crypto.subtle.exportKey('jwk',s.privateKey)};
}
async function exchange(privateKey,publicBytes){
 const pub=await crypto.subtle.importKey('raw',unb64(publicBytes),ecdh,false,[]);
 return crypto.subtle.deriveKey({name:'ECDH',public:pub},privateKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
// Mobile browsers may suspend sockets briefly. Keep seats through a network handover.
const STABILITY={lossGrace:20000,peerTimeout:120000,hostTimeout:90000,pulseInterval:8000,routeStale:24000};
// Independent public test brokers provide redundant routes for the same room.
const BROKERS={
 eclipse:'wss://mqtt.eclipseprojects.io:443/mqtt',
 hive:'wss://broker.hivemq.com:8884/mqtt',
 emqx:'wss://broker.emqx.io:8084/mqtt',
 connect:'wss://broker.connectmq.com:8084/mqtt'
};
const brokerIds=[...Object.keys(BROKERS),...Transport.ids];
// MQTT 3.1.1 framing, QoS 0 subscriptions and publications.
const joinBytes=(...parts)=>{const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length}return a};
const utf=s=>{const b=enc.encode(s);if(b.length>65535)throw Error('متن پیام بیش از حد طولانی است');return joinBytes(Uint8Array.of(b.length>>8,b.length&255),b)};
function packet(type,body){
 let n=body.length;const len=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;len.push(b)}while(n);
 return joinBytes(Uint8Array.of(type,...len),body);
}
class Mqtt{
 constructor(topics,onMessage,onReady,onLost,onStatus,brokerId){
  Object.assign(this,{topics,onMessage,onReady,onLost,onStatus,brokerId});this.client='pg'+token(12).slice(0,20);
  this.ready=false;this.closed=false;this.autoReconnect=false;this.buf=new Uint8Array();this.retry=0;this.delay=1000;
 }
 connect(){
  if(this.closed)return Promise.reject(Error('اتصال بسته است'));
  return new Promise((resolve,reject)=>{
   let settled=false,ws;
   const fail=e=>{if(!settled){settled=true;clearTimeout(timeout);reject(e)}};
   const timeout=setTimeout(()=>{fail(Error('زمان اتصال به سرویس بازی تمام شد'));try{ws?.close()}catch{}},25000);
   try{ws=new WebSocket(BROKERS[this.brokerId],'mqtt');this.ws=ws;ws.binaryType='arraybuffer'}
   catch(e){fail(e);return}
   ws.onopen=()=>ws.send(packet(0x10,joinBytes(utf('MQTT'),Uint8Array.of(4,2,0,30),utf(this.client))));
   ws.onmessage=e=>{
    if(ws!==this.ws)return;
    this.lastReceived=Date.now();
    try{
     this.buf=joinBytes(this.buf,new Uint8Array(e.data));
     while(this.buf.length>=2){
      let rem=0,mul=1,i=1,b;
      do{if(i>=this.buf.length)return;b=this.buf[i++];rem+=(b&127)*mul;mul*=128;if(i>5)throw Error('MQTT packet')}while(b&128);
      if(rem>2000000)throw Error('MQTT packet too large');
      if(this.buf.length<i+rem)return;
      const type=this.buf[0]>>4,body=this.buf.slice(i,i+rem);this.buf=this.buf.slice(i+rem);
      if(type===2){
       if(body.length<2||body[1]!==0)throw Error('MQTT connection refused');
       ws.send(packet(0x82,joinBytes(Uint8Array.of(0,1),...this.topics.map(t=>joinBytes(utf(t),Uint8Array.of(0))))));
      }else if(type===9){
       if(body.length<3||body.slice(2).some(x=>x===128))throw Error('MQTT subscription refused');
       this.ready=true;this.delay=1000;clearTimeout(timeout);
       if(!settled){settled=true;resolve()}
       clearInterval(this.keep);this.keep=setInterval(()=>{
        if(!this.ready||ws.readyState!==1)return;
        if(Date.now()-(this.lastReceived||0)>45000){ws.close();return}
        ws.send(Uint8Array.of(0xc0,0))
       },15000);
       this.onReady();
      }else if(type===3){
       if(body.length<2)continue;
       const n=(body[0]<<8)|body[1];if(n+2>body.length)continue;
       const topic=dec.decode(body.slice(2,n+2));this.onMessage(topic,dec.decode(body.slice(n+2)));
      }
     }
    }catch(err){fail(err);ws.close()}
   };
   ws.onerror=()=>{fail(Error('سرویس اتصال بازی در دسترس نیست'));try{ws.close()}catch{}};
   ws.onclose=()=>{
    if(ws!==this.ws)return;
    this.buf=new Uint8Array();clearInterval(this.keep);
    const was=this.ready;this.ready=false;fail(Error('اتصال سرویس بازی قطع شد'));
    if(was)this.onLost();
    if(!this.closed&&this.autoReconnect)this.schedule();
   };
  });
 }
 schedule(){
  clearTimeout(this.retry);if(this.closed)return;
  this.retry=setTimeout(()=>{this.connect().catch(()=>this.schedule())},this.delay+Math.floor(Math.random()*500));
  this.delay=Math.min(10000,this.delay*2);
 }
 publish(topic,payload){
  if(!this.ready||this.ws?.readyState!==1||this.ws.bufferedAmount>4000000)return false;
  this.ws.send(packet(0x30,joinBytes(utf(topic),enc.encode(payload))));return true;
 }
 close(){this.closed=true;this.ready=false;clearInterval(this.keep);clearTimeout(this.retry);try{this.ws?.close()}catch{}}
}
// Host fan-out keeps one authoritative room reachable through independent brokers.
class RelayGroup{
 constructor(clients,onReady,onLost,fanout){this.clients=clients;this.onReady=onReady;this.onLost=onLost;this.fanout=fanout;this.started=false;this.online=false;this.closed=false}
 get ready(){return this.clients.some(c=>c.ready)}
 isReady(id){return this.clients.some(c=>c.brokerId===id&&c.ready)}
 async connect({keepTrying=false}={}){
  const attempts=this.clients.map(c=>{
   c.onReady=()=>{if(this.started&&!this.online){this.online=true;this.onReady()}};
   c.onLost=()=>{if(this.started&&this.online&&!this.ready){this.online=false;this.onLost()}};
   c.autoReconnect=true;
   return c.connect().catch(e=>{if(!this.closed)c.schedule();throw e});
  });
  let timer;
  try{
   const first=Promise.any(attempts);
   const result=keepTrying?await Promise.race([first.then(()=>true),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),2500)})]):await first.then(()=>true);
   clearTimeout(timer);this.started=true;this.online=this.ready;
   return result||this.ready;
  }catch{
   clearTimeout(timer);
   if(keepTrying){this.started=true;this.online=false;return false}
   this.close();throw Error('هیچ مسیر اتصال در دسترس نیست؛ اینترنت یا شبکه دیگری را امتحان کنید.')
  }
 }
 publish(topic,payload,discovery=false){
  if(!this.fanout){
   const c=this.clients.find(c=>c.ready&&c.brokerId===this.preferred)||this.clients.find(c=>c.ready);
   return c?c.publish(topic,payload):false;
  }
  let sent=false;
  for(const c of this.clients)if(c.ready&&(c.kind!=='nostr'||discovery||this.nostrActive))sent=c.publish(topic,payload)||sent;
  return sent;
 }
 publishTo(id,topic,payload){
  const c=this.clients.find(c=>c.brokerId===id&&c.ready);
  return c?c.publish(topic,payload):this.publish(topic,payload,true);
 }
 close(){this.closed=true;for(const c of this.clients)c.close()}
}
class Room{
 constructor({room,secret,id,host,identity,publicKeys,brokerId,onData,onStatus,onJoin,onConnection}){
  if(!/^[a-zA-Z0-9_-]{20,50}$/.test(room)||!/^[a-zA-Z0-9_-]{43}$/.test(secret))throw Error('لینک اتاق معتبر نیست');
  Object.assign(this,{room,secret,id,host,identity,publicKeys,brokerId,onData,onStatus,onJoin,onConnection});
  this.base='pict-lab/'+room;this.peers=new Map();this.parts=new Map();this.incoming=Promise.resolve();this.outgoing=Promise.resolve();
  this.latest=new Map();this.metrics={switches:0,reconnects:0,rtt:null};this.routeSeen=new Map();this.lastPrivate=0;this.epoch=token(12);this.seq=0;this.broadcastSeq=0;this.lastBroadcast=0;this.retiredEpochs=new Set();this.closed=false;this.joined=false;
 }
 async init(){
  this.group=await roomKey(this.secret);
  if(this.host){
   this.exchangeKey=await crypto.subtle.importKey('jwk',this.identity.exchange,ecdh,false,['deriveKey']);
   this.signKey=await crypto.subtle.importKey('jwk',this.identity.sign,ecdsa,false,['sign']);
  }else{
   if(!this.publicKeys?.pub||!this.publicKeys?.verify)throw Error('لینک قدیمی است؛ میزبان باید لینک تازه بفرستد');
   const pair=await crypto.subtle.generateKey(ecdh,true,['deriveKey']);
   this.pub=url64(await crypto.subtle.exportKey('raw',pair.publicKey));
   this.key=await exchange(pair.privateKey,this.publicKeys.pub);
   this.verifyKey=await crypto.subtle.importKey('raw',unb64(this.publicKeys.verify),ecdsa,false,['verify']);
  }
 }
 async connect(){
  await this.init();
  const topics=this.host?[this.base+'/up']:[this.base+'/down/'+this.id,this.base+'/broadcast'];
  const make=id=>new (Transport.ids.includes(id)?Transport.NostrRelay:Mqtt)(topics,(t,p)=>{this.incoming=this.incoming.then(()=>this.receive(t,p,id)).catch(()=>{})},
   ()=>{},()=>{},t=>this.onStatus?.(t),id);
  this.onStatus?.('در حال پیدا کردن مسیر اتصال…');
  // Subscribe on every reachable broker. Guests publish on one route, preferring
  // a route on which they have received a verified host heartbeat.
  const group=new RelayGroup((this.brokerId?[this.brokerId].flat():brokerIds).map(make),()=>this.ready(),()=>this.lost(),this.host);
  this.mqtt=group;const connected=await group.connect({keepTrying:true});
  if(connected!==false)this.ready();else this.onStatus?.('در حال تلاش دوباره برای اتصال…');
  this.timer=setInterval(()=>this.heartbeat(),4000);
  this.wake=()=>{if(!this.closed){this.heartbeat();if(!this.host&&this.joinData)this.hello(true)}};
  globalThis.addEventListener?.('online',this.wake);
  globalThis.document?.addEventListener('visibilitychange',this.wake);
 }
 ready(){
  clearTimeout(this.lossTimer);this.lossTimer=null;
  if(this.wasReady)this.metrics.reconnects++;this.wasReady=true;
  this.onStatus?.('سرویس اتصال بازی آماده است');this.onConnection?.(true);
  if(this.host){this.epoch=token(12);this.broadcastSeq=0;this.broadcast({type:'pulse'})}
  else this.onJoin?.('host');
 }
 lost(){
  this.onStatus?.('ارتباط موقتاً قطع شد؛ اتصال دوباره در حال انجام است');
  // A short network handover should never pause a round or remove a seat.
  clearTimeout(this.lossTimer);
  this.lossTimer=setTimeout(()=>{
   if(this.closed||this.mqtt?.ready)return;
   this.onConnection?.(false);
   if(!this.host){this.joined=false;this.onPeerClose?.('host')}
   // Retain authenticated peers so reconnects can recover their existing seats.
  },STABILITY.lossGrace);
 }
 queue(fn,always=false){
  this.outgoing=this.outgoing.then(()=>{if(always||(!this.closed&&this.mqtt?.ready))return fn()}).catch(()=>this.onStatus?.('ارسال پیام بازی ناموفق بود'));
 }
 queueLatest(key,fn){
  const existing=this.latest.has(key);this.latest.set(key,fn);if(existing)return;
  this.queue(()=>{
   const work=this.latest.get(key);this.latest.delete(key);
   if(!this.closed&&this.mqtt?.ready)return work?.();
  },true);
 }
 sendLatest(id,channel,data){
  if(!this.host||this.closed||!this.mqtt?.ready||!this.peers.has(id))return false;
  this.queueLatest('private:'+id+':'+channel,async()=>{
   const peer=this.peers.get(id);if(!peer)return;
   const box=await seal(peer.key,{at:Date.now(),epoch:this.epoch,seq:++peer.outSeq,data});
   this.emit(this.base+'/down/'+id,{kind:'data',box},peer.route);
  });return true;
 }
 emit(topic,obj,route,discovery=false){
  if(this.host)this.mqtt.nostrActive=[...this.peers.values()].some(p=>Transport.ids.includes(p.route));
  const publish=payload=>route?this.mqtt.publishTo(route,topic,payload):this.mqtt.publish(topic,payload,discovery);
  const raw=JSON.stringify(obj);
  if(raw.length<11000)return publish(raw);
  const id=token(12),n=Math.ceil(raw.length/10000);if(n>200)return false;
  for(let i=0;i<n;i++)if(!publish(JSON.stringify({kind:'part',id,i,n,data:raw.slice(i*10000,(i+1)*10000)})))return false;
  return true;
 }
 send(id,data){
  if(this.closed||!this.mqtt?.ready)return false;
  if(this.host){
   const peer=this.peers.get(id);if(!peer)return false;
   this.queue(async()=>{
    if(this.peers.get(id)!==peer)return;
    const box=await seal(peer.key,{at:Date.now(),epoch:this.epoch,seq:++peer.outSeq,data});
    this.emit(this.base+'/down/'+id,{kind:'data',box},peer.route)
   });
  }else if(id==='host'&&data.type==='join'){
   this.joinData=data;this.hello();
  }else if(id==='host'&&this.joined){
   this.queue(async()=>{const box=await seal(this.key,{at:Date.now(),seq:++this.seq,data});this.emit(this.base+'/up',{kind:'data',id:this.id,box})});
  }else return false;
  return true;
 }
 hello(keepalive=false){
  if(!this.joinData||!this.mqtt?.ready)return;
  this.queueLatest('hello',async()=>{
   const box=await seal(this.key,{at:Date.now(),secret:this.secret,data:{...this.joinData,...this.resumeState?.(),keepalive}});
   this.emit(this.base+'/up',{kind:'hello',id:this.id,pub:this.pub,box});
  });
 }
 broadcast(data){
  if(!this.host||this.closed||!this.mqtt?.ready)return false;
  const enqueue=data?.type==='pulse'?fn=>this.queueLatest('pulse',fn):fn=>this.queue(fn);
  enqueue(async()=>{
   const box=await seal(this.group,{at:Date.now(),epoch:this.epoch,seq:++this.broadcastSeq,data});
   const sig=url64(await crypto.subtle.sign(signAlg,this.signKey,enc.encode(box)));
   this.emit(this.base+'/broadcast',{kind:'broadcast',box,sig},undefined,data?.type==='pulse');
  });return true;
 }
 async receive(topic,raw,brokerId){
  let m;try{m=JSON.parse(raw)}catch{return}
  if(!m||typeof m!=='object')return;
  if(m.kind==='part'){
   if(!/^[\w-]{16}$/.test(m.id)||!Number.isInteger(m.i)||!Number.isInteger(m.n)||m.n<1||m.n>200||m.i<0||m.i>=m.n||typeof m.data!=='string'||m.data.length>10000)return;
   const k=topic+':'+m.id;let p=this.parts.get(k);
   if(!p){if(this.parts.size>=40)return;p={chunks:Array(m.n).fill(null),at:Date.now()};this.parts.set(k,p)}
   if(p.chunks.length!==m.n)return;p.chunks[m.i]=m.data;
   for(const [key,v] of this.parts)if(Date.now()-v.at>30000)this.parts.delete(key);
   if(!p.chunks.every(x=>x!==null))return;
   this.parts.delete(k);try{m=JSON.parse(p.chunks.join(''))}catch{return}
  }
  if(this.host&&topic===this.base+'/up'){
   if(!/^[a-zA-Z0-9_-]{16,50}$/.test(m.id||''))return;
   if(m.kind==='hello'){
    if(typeof m.pub!=='string'||m.pub.length>100||typeof m.box!=='string')return;
    if(!this.peers.has(m.id)&&this.peers.size>=15)return;
    let key,p;try{key=await exchange(this.exchangeKey,m.pub);p=await unseal(key,m.box)}catch{return}
    if(p.secret!==this.secret||!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>60000)return;
    const old=this.peers.get(m.id),same=old?.pub===m.pub;
    // Reuse the peer object on keepalive so queued sends cannot fork its sequence.
    const peer=same?old:{key,pub:m.pub,route:brokerId,last:Date.now(),inSeq:0,outSeq:Date.now()*1000};
    peer.route=brokerId;peer.last=Date.now();
    this.peers.set(m.id,peer);
    if(this.onData?.(m.id,p.data)===false){if(old)this.peers.set(m.id,old);else this.peers.delete(m.id)}
    return;
   }
   const peer=this.peers.get(m.id);if(m.kind!=='data'||!peer)return;
   let p;try{p=await unseal(peer.key,m.box)}catch{return}
   if(!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>60000||!Number.isInteger(p.seq)||p.seq<=peer.inSeq)return;
   peer.inSeq=p.seq;peer.last=Date.now();peer.route=brokerId;
   if(p.data?.type==='__ping'){this.sendLatest(m.id,'pong',{type:'__pong',sent:p.data.sent});return}
   this.onData?.(m.id,p.data);
  }else if(!this.host&&topic===this.base+'/down/'+this.id&&m.kind==='data'){
   let p;try{p=await unseal(this.key,m.box)}catch{return}
   if(!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>60000||!Number.isInteger(p.seq)||p.seq<=(this.downSeq||0))return;
   if(p.epoch&&this.hostEpoch!==p.epoch){
    if(this.retiredEpochs.has(p.epoch))return;
    if(this.hostEpoch)this.retiredEpochs.add(this.hostEpoch);
    this.hostEpoch=p.epoch;this.lastBroadcast=0;
   }
   this.downSeq=p.seq;this.lastPrivate=Date.now();this.lastHost=Date.now();this.joined=true;
   if(p.data?.type==='__pong'){
    const rtt=Date.now()-p.data.sent;if(Number.isFinite(rtt)&&rtt>=0&&rtt<60000)this.metrics.rtt=Math.round(rtt);
    return;
   }
   this.onData?.('host',p.data);
  }else if(!this.host&&topic===this.base+'/broadcast'&&m.kind==='broadcast'){
   let p;try{
    if(!await crypto.subtle.verify(signAlg,this.verifyKey,unb64(m.sig),enc.encode(m.box)))return;
    p=await unseal(this.group,m.box);
   }catch{return}
   if(!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>30000||!Number.isInteger(p.seq))return;
   if(this.retiredEpochs.has(p.epoch))return;
   if(this.hostEpoch!==p.epoch){
    if(this.hostEpoch)this.retiredEpochs.add(this.hostEpoch);
    const restarted=this.hostEpoch!=null;
    this.hostEpoch=p.epoch;this.lastBroadcast=0;
    if(restarted){this.joined=false;this.onJoin?.('host')}
   }
   // Track every verified route. Switch only after the current route goes stale
   // or its socket closes, so a mobile network change does not strand a player.
   const now=Date.now(),preferred=this.mqtt.preferred;
   this.routeSeen.set(brokerId,now);
   if(!preferred||!this.mqtt.isReady(preferred)||now-(this.routeSeen.get(preferred)||0)>STABILITY.routeStale){
    this.mqtt.preferred=brokerId;
    if(preferred&&preferred!==brokerId){
     this.metrics.switches++;if(this.joined)this.hello(true);
    }
   }
   if(brokerId!==this.mqtt.preferred)return;
   this.lastPreferred=now;
   if(p.seq<=this.lastBroadcast)return;
   this.lastBroadcast=p.seq;this.lastHost=Date.now();
   if(p.data?.type!=='pulse'&&this.joined)this.onData?.('host',p.data);
  }
 }
 heartbeat(){
  if(!this.mqtt?.ready)return;
  const now=Date.now();
  if(this.host){
   if(!this.lastPulse||now-this.lastPulse>=STABILITY.pulseInterval){this.lastPulse=now;this.broadcast({type:'pulse'})}
   for(const [id,p] of this.peers)if(now-p.last>STABILITY.peerTimeout){this.peers.delete(id);this.onPeerClose?.(id)}
  }else{
   if(this.joined&&now-(this.lastHost||0)>STABILITY.hostTimeout){this.joined=false;this.onPeerClose?.('host')}
   if(this.joined){
    if(!this.lastPing||now-this.lastPing>=12000){this.lastPing=now;this.send('host',{type:'__ping',sent:now})}
    // Reannounce periodically so a host that expired this peer can recover it.
    if(!this.lastHello||now-this.lastHello>12000||now-this.lastPrivate>30000){this.lastHello=now;this.hello(true)}
   }else this.hello();
  }
 }
 reconnect(){
  if(this.closed||!this.mqtt)return;
  for(const c of this.mqtt.clients){
   // Never open a second socket while an existing connection is still starting.
   if(c.ready||c.ws?.readyState===0||c.ws?.readyState===1)continue;
   c.delay=1000;c.schedule();
  }
  this.wake?.();
 }
 health(){return {...this.metrics,routes:this.mqtt?.clients.filter(c=>c.ready).length||0,preferred:this.mqtt?.preferred||null}}
 close(){this.closed=true;clearTimeout(this.lossTimer);clearInterval(this.timer);this.mqtt?.close();this.peers.clear();
  if(this.wake){globalThis.removeEventListener?.('online',this.wake);globalThis.document?.removeEventListener('visibilitychange',this.wake)}
 }
}
const api={b64,unb64,token,random,seal,unseal,derive,roomKey,createIdentity,Room,Mqtt,RelayGroup,brokerIds,STABILITY};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Online=api;
})(globalThis);
