/* Encrypted signaling over ntfy; game data travels over WebRTC data channels.
   The invite fragment is a capability. Never send GitHub credentials here. */
(function(root){
'use strict';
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
class Room{
 constructor({room,secret,id,host,onData,onStatus,onJoin}){
  if(!/^[a-zA-Z0-9_-]{20,50}$/.test(room)||!/^[a-zA-Z0-9_-]{43}$/.test(secret))throw Error('لینک اتاق معتبر نیست');
  Object.assign(this,{room,secret,id,host,onData,onStatus,onJoin});this.peers=new Map();this.closed=false;this.pending=new Map();this.serial=Promise.resolve();this.key=roomKey(secret);
 }
 async connect(){
  await this.key;
  this.ws=new WebSocket('wss://ntfy.sh/pict-'+this.room+'/ws');
  this.ws.onopen=()=>{this.onStatus('اتصال اتاق برقرار شد');if(!this.host)this.hello()};
  this.ws.onmessage=e=>{this.serial=this.serial.then(()=>this.receive(JSON.parse(e.data))).catch(()=>{})};
  this.ws.onerror=()=>this.onStatus('ارتباط با سرویس اتصال برقرار نشد');
  this.ws.onclose=()=>{if(!this.closed){this.onStatus('اتصال اتاق قطع شد؛ تلاش دوباره');this.retry=setTimeout(()=>this.connect().catch(()=>{}),4000)}};
  if(!this.host){clearInterval(this.interval);this.interval=setInterval(()=>this.hello(),7000)}
 }
 hello(){if(!this.closed&&this.ws?.readyState===WebSocket.OPEN&&!this.peers.get('host')?.connected)this.signal({type:'hello'}).catch(()=>{})}
 async signal(payload){
  if(this.closed)return;
  const raw=JSON.stringify(payload);
  const post=async obj=>{
   const message=await seal(await this.key,{...obj,from:this.id,at:Date.now()});
   const r=await fetch('https://ntfy.sh/pict-'+this.room,{method:'POST',headers:{'Content-Type':'text/plain'},body:message});
   if(!r.ok)throw Error('ارسال پیام اتصال ناموفق بود');
  };
  if(raw.length<1500)return post(payload);
  const id=token(12),total=Math.ceil(raw.length/1400);
  if(total>30)throw Error('پیام اتصال بیش از حد بزرگ است');
  for(let index=0;index<total;index++)await post({type:'fragment',id,index,total,data:raw.slice(index*1400,(index+1)*1400)});
 }
 async receive(m){
  if(m.event!=='message'||typeof m.message!=='string')return;
  let p;try{p=await unseal(await this.key,m.message)}catch{return}
  if(!p||p.from===this.id||!Number.isFinite(p.at)||Math.abs(Date.now()-p.at)>120000)return;
  if(p.type==='fragment'){
   if(!this.fragments)this.fragments=new Map();
   if(!/^[a-zA-Z0-9_-]{16}$/.test(p.id)||!Number.isInteger(p.total)||p.total<1||p.total>30||!Number.isInteger(p.index)||p.index<0||p.index>=p.total||typeof p.data!=='string'||p.data.length>1400)return;
   const id=p.from+':'+p.id;let f=this.fragments.get(id);
   if(!f){if(this.fragments.size>=30)return;f={parts:Array(p.total).fill(null),at:Date.now()};this.fragments.set(id,f)}
   if(f.parts.length!==p.total)return;f.parts[p.index]=p.data;
   for(const [k,v] of this.fragments)if(Date.now()-v.at>30000)this.fragments.delete(k);
   if(!f.parts.every(x=>x!==null))return;
   this.fragments.delete(id);try{p={...JSON.parse(f.parts.join('')),from:p.from,at:p.at}}catch{return}
  }
  await this.process(p);
 }
 async process(p){
  if(this.host&&p.type==='hello'){
   if(!/^[a-zA-Z0-9_-]{16,50}$/.test(p.from))return;
   const old=this.peers.get(p.from);if(old?.connected||old&&Date.now()-old.created<15000)return;
   if(this.peers.size>=15&&!old)return;
   old?.pc.close();await this.makePeer(p.from,true);return;
  }
  if(p.to!==this.id||(!this.host&&p.from!=='host')||this.host&&!this.peers.has(p.from))return;
  if(p.type==='offer'&&!this.host){
   this.peers.get('host')?.pc.close();const peer=await this.makePeer('host',false);
   await peer.pc.setRemoteDescription(p.sdp);await this.flush('host');
   const answer=await peer.pc.createAnswer();await peer.pc.setLocalDescription(answer);
   await this.signal({type:'answer',to:'host',sdp:peer.pc.localDescription});return;
  }
  const peer=this.peers.get(p.from);
  if(p.type==='answer'&&peer&&peer.pc.signalingState==='have-local-offer'){await peer.pc.setRemoteDescription(p.sdp);await this.flush(p.from)}
  if(p.type==='ice'){
   if(peer?.pc.remoteDescription)await peer.pc.addIceCandidate(p.candidate).catch(()=>{});
   else{const a=this.pending.get(p.from)||[];if(a.length<100)a.push(p.candidate);this.pending.set(p.from,a)}
  }
 }
 async flush(id){const peer=this.peers.get(id);for(const c of this.pending.get(id)||[])await peer.pc.addIceCandidate(c).catch(()=>{});this.pending.delete(id)}
 async makePeer(id,initiator){
  const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  const peer={pc,created:Date.now(),connected:false,channel:null,parts:new Map()};this.peers.set(id,peer);
  pc.onicecandidate=e=>{if(e.candidate)this.signal({type:'ice',to:id,candidate:e.candidate.toJSON()}).catch(()=>{})};
  const drop=()=>{
   if(this.peers.get(id)!==peer)return;
   this.peers.delete(id);peer.connected=false;clearTimeout(peer.dropTimer);
   try{pc.close()}catch{}
   if(this.closed)return;
   this.onPeerClose?.(id);this.onStatus('اتصال بازیکن قطع شد');
   if(!this.host){clearInterval(this.interval);this.interval=setInterval(()=>this.hello(),7000)}
  };
  pc.onconnectionstatechange=()=>{
   if(pc.connectionState==='connected')clearTimeout(peer.dropTimer);
   if(pc.connectionState==='disconnected')peer.dropTimer=setTimeout(drop,6000);
   if(pc.connectionState==='failed'||pc.connectionState==='closed')drop();
  };
  const attach=ch=>{
   peer.channel=ch;
   ch.onopen=()=>{peer.connected=true;clearInterval(this.interval);this.onStatus('بازی آنلاین متصل است');this.onJoin?.(id)};
   ch.onclose=drop;
   ch.onmessage=e=>{try{
    if(typeof e.data!=='string'||e.data.length>18000)return;
    const msg=JSON.parse(e.data);
    if(msg.chunk){
     const {id,index,total,data}=msg.chunk;if(typeof id!=='string'||total<1||total>100||index<0||index>=total||typeof data!=='string'||data.length>12000)return;
     let p=peer.parts.get(id);if(!p){if(peer.parts.size>5)return;p={parts:Array(total).fill(null),at:Date.now()};peer.parts.set(id,p)}
     if(p.parts.length!==total)return;p.parts[index]=data;
     if(p.parts.every(x=>x!==null)){peer.parts.delete(id);this.onData(id,JSON.parse(p.parts.join('')))}
     for(const [k,v] of peer.parts)if(Date.now()-v.at>30000)peer.parts.delete(k);
    }else this.onData(id,msg);
   }catch{}};
  };
  if(initiator){
   attach(pc.createDataChannel('game',{ordered:true}));
   await pc.setLocalDescription(await pc.createOffer());
   await this.signal({type:'offer',to:id,sdp:pc.localDescription});
  }else pc.ondatachannel=e=>attach(e.channel);
  return peer;
 }
 send(id,obj){
  const ch=this.peers.get(id)?.channel;if(ch?.readyState!=='open')return false;
  const s=JSON.stringify(obj);
  if(s.length>1000000||ch.bufferedAmount>2000000)return false;
  if(s.length<12000){ch.send(s);return true}
  const idPart=token(8),total=Math.ceil(s.length/12000);
  for(let i=0;i<total;i++)ch.send(JSON.stringify({chunk:{id:idPart,index:i,total,data:s.slice(i*12000,(i+1)*12000)}}));
  return true;
 }
 close(){this.closed=true;clearInterval(this.interval);clearTimeout(this.retry);this.ws?.close();for(const p of this.peers.values())p.pc.close();this.peers.clear()}
}
const api={b64,unb64,token,random,seal,unseal,derive,roomKey,Room};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Online=api;
})(globalThis);
