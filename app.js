'use strict';
const $=id=>document.getElementById(id),fa=n=>Number(n).toLocaleString('fa-IR');
const teamColors=['#086f62','#d34e69','#3267bd','#a56813','#7754b1','#087f9d','#a44780','#476631','#a9502a','#4057a6','#087a78','#914a3d','#61559a','#607126','#974d64','#305d83','#6b4c83'];
const colors=['#202b45','#e34c68','#2563eb','#078477','#e4931c','#ffffff'];
let mode=null,state=null,view=null,room=null,self='host',invite='',custom=[],guestOnline=false,clockOffset=0;
let lastPhase='',lastRound=0,lastTick=null,peek=false,focus=false,draw=false,points=[],flushTimer=0,lastFlush=0,paintFrame=0,previewAnchor=null;
let drawPending=[],actionSession='',actionSeq=0,actionAck=0,actionOutbox=new Map();
const actionStreams=new Map(),ackTimers=new Map();
let lastSyncRequest=0,lastHostUpdate=0,syncTarget=0,guessDirty=false,guessSent=0,guessRound=0;
let replayRound=0,replayKey='',replayDispose=null,replayRequest=0,replayCache=new Map();
let color=colors[0],eraser=false,toastTimer=0,reactionTimer=0,lastSave=0,backup=null,backupTimer=0,dirty=false,backupBusy=false;
const hostKey='pict-room-host',storageKey='pict-room-checkpoint';
const params=new URLSearchParams(location.hash.slice(1)),isInvite=params.has('room')&&params.has('key');
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function btn(text,fn,cls='quiet'){const b=node('button',text,cls);b.type='button';b.onclick=fn;return b}
function readSession(k){try{return JSON.parse(sessionStorage.getItem(k))}catch{return null}}
function writeSession(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch{}}
function removeSession(k){try{sessionStorage.removeItem(k)}catch{}}
function toast(t){$('toast').textContent=t;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500)}
function current(){return mode==='guest'?view:state}
function me(v=current()){return v?.players.find(p=>p.id===self)}
function soundButton(){
 $('soundBtn').textContent=GameSound.enabled?'🔊 صدا':'🔇 بی‌صدا';
 $('soundBtn').setAttribute('aria-pressed',String(GameSound.enabled));
}
$('soundBtn').onclick=()=>{GameSound.setEnabled(!GameSound.enabled);soundButton();if(GameSound.enabled)GameSound.play('turn')};
document.addEventListener('pointerdown',()=>GameSound.unlock(),{passive:true});
document.addEventListener('keydown',()=>GameSound.unlock());
function reaction(kind,detail=''){
 const text=GameSound.reaction(kind),box=$('reactionBox');
 box.textContent=text+(detail?' · '+detail:'');box.hidden=false;
 clearTimeout(reactionTimer);reactionTimer=setTimeout(()=>box.hidden=true,5500);
}
$('helpBtn').onclick=()=>$('helpDialog').showModal();
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
function save(){
 if(mode!=='host'||!state)return;
 const snapshot={state,custom,streams:[...actionStreams].map(([id,s])=>[id,{session:s.session,last:s.last}]),savedAt:Date.now()};
 try{localStorage.setItem(storageKey,JSON.stringify(snapshot))}catch{}
 const session=readSession(hostKey);
 if(session)writeSession(hostKey,{...session,snapshot});
 if(backup){dirty=true;queueBackup()}
}
function broadcast(){
 if(mode!=='host'||!room||!state)return;
 for(const p of state.players)if(p.id!=='host'&&p.connected&&authenticated.has(p.id))sendView(p.id);
}
function sendView(id,knownRev=null,knownRound=null){
 if(!room||!state)return;
 const stream=actionStreams.get(id);
 // Freeze the snapshot before asynchronous encryption and relay fan-out.
 const raw=Game.view(state,id);
 if(state.phase==='drawing'&&knownRound===state.round&&knownRev===state.boardRev)raw.strokes=null;
 const value=JSON.parse(JSON.stringify(raw));
 const packet={type:'view',value,ack:stream?.last||0,session:stream?.session||'',serverNow:Date.now()};
 if(room.sendLatest)room.sendLatest(id,'view',packet);else room.send(id,packet);
}
function sendDraw(op,artist='host',seq=null){
 if(mode==='host'){
  state.boardRev=(state.boardRev||0)+1;
  room?.broadcast({type:'draw',op,artist,seq,round:state.round,rev:state.boardRev});
 }
 requestPaint();
}
function changed(){if(mode==='host'){save();broadcast()}render()}
function closeRoom(){room?.close();room=null}
function reset(keepInvite=false){
 closeRoom();backup=null;dirty=false;clearTimeout(backupTimer);clearCredentials();if(mode==='host')removeSession(hostKey);
 mode=null;state=null;view=null;self='host';guestOnline=false;drawPending=[];actionOutbox.clear();actionStreams.clear();for(const t of ackTimers.values())clearTimeout(t);ackTimers.clear();actionSeq=0;actionAck=0;syncTarget=0;resetReplay();guessRound=0;guessDirty=false;invite='';custom=[];lastPhase='';lastRound=0;lastTick=null;peek=false;
 if(focus)setFocus(false);
 if(isInvite&&!keepInvite){location.href=location.pathname;return}
 $('roomArea').hidden=true;$('home').hidden=false;window.scrollTo(0,0);
}
function inviteUrl(id,key,identity){const u=new URL(location.href);u.search='';u.hash=new URLSearchParams({room:id,key,pub:identity.pub,verify:identity.verify}).toString();return u.href}
async function openHost(id,key,identity){
 invite=inviteUrl(id,key,identity);
 room=new Online.Room({room:id,secret:key,id:'host',host:true,identity,onData:receiveHost,onStatus:t=>{$('relayStatus').textContent=t}});
 authenticated.clear();
 room.onConnection=connected=>{
  if(!connected&&state?.phase==='drawing'){Game.pause(state);state.autoPaused=true;changed()}
  else if(connected&&state?.phase==='paused'&&state.autoPaused&&state.players.find(p=>p.id===state.drawer)?.connected){state.autoPaused=false;Game.pause(state);changed()}
 };
 room.onPeerClose=id=>{
  authenticated.delete(id);const p=state?.players.find(x=>x.id===id);if(!p)return;
  p.connected=false;
  if(state.phase==='drawing'&&state.drawer===id){Game.pause(state);state.autoPaused=true}
  else if(state.phase==='drawing')Game.finishIfComplete(state);
  changed();
 };
 await room.connect();
}
function connectionStatus(id,text,error=false){
 const el=$(id);el.hidden=!text;el.textContent=text;el.dataset.error=String(error);
}
$('createForm').onsubmit=async e=>{
 e.preventDefault();const name=$('hostName').value.trim();if(!name||$('createButton').disabled)return;
 $('createButton').disabled=true;connectionStatus('createStatus','در حال اتصال به مسیرهای بازی…');
 try{
  mode='host';self='host';state=Game.create({id:self,name});
  const id=Online.token(18),key=Online.token(32);
  const identity=await Online.createIdentity();
  writeSession(hostKey,{id,key,identity});await openHost(id,key,identity);changed();
  connectionStatus('createStatus','');
 }catch(err){reset(true);connectionStatus('createStatus',err.message,true)}
 finally{$('createButton').disabled=false}
};
async function recoverHost(){
 const saved=readSession(hostKey);
 if(!saved?.snapshot||saved.snapshot.state?.schema!==2||isInvite)return;
 if(!saved.identity){removeSession(hostKey);return}
 mode='host';self='host';state=saved.snapshot.state;custom=saved.snapshot.custom||[];
 state.players.forEach(p=>p.connected=p.id==='host');
 for(const [id,s] of saved.snapshot.streams||[])actionStreams.set(id,{...s,buffer:new Map()});
 if(state.phase==='drawing'){Game.pause(state,saved.snapshot.savedAt);state.autoPaused=true;}
 try{await openHost(saved.id,saved.key,saved.identity);changed();toast('اتاق بازیابی شد؛ منتظر اتصال بازیکنان بمانید.')}
 catch(err){toast(err.message);reset()}
}
async function joinRoom(name,resume=false){
 $('joinButton').disabled=true;connectionStatus('joinStatus','در حال اتصال به اتاق…');
 mode='guest';actionSession=Online.token(12);actionSeq=0;actionAck=0;actionOutbox.clear();const id=params.get('room'),key=params.get('key'),sessionKey='pict-guest:'+id;
 const saved=readSession(sessionKey);
 const savedActions=readSession(sessionKey+':actions');
 if(savedActions&&/^[\w-]{16}$/.test(savedActions.session||'')&&Number.isSafeInteger(savedActions.seq)&&savedActions.seq>=0&&Array.isArray(savedActions.pending)){
  actionSession=savedActions.session;actionSeq=savedActions.seq;actionAck=Number.isSafeInteger(savedActions.ack)?savedActions.ack:0;
  for(const [n,packet] of savedActions.pending.slice(0,256))if(Number.isSafeInteger(n)&&n>actionAck&&n<=actionSeq&&packet?.session===actionSession)
   actionOutbox.set(n,{packet,sent:0});
 }
 let device=null;try{device=JSON.parse(localStorage.getItem('pict-room-device'))}catch{}
 if(!device?.id||!device.auth)device={id:Online.token(18),auth:Online.token(24)};
 try{localStorage.setItem('pict-room-device',JSON.stringify(device))}catch{}
 self=saved?.id||device.id;const auth=saved?.auth||device.auth;
 writeSession(sessionKey,{id:self,auth,name});
 try{
  room=new Online.Room({room:id,secret:key,id:self,host:false,publicKeys:{pub:params.get('pub'),verify:params.get('verify')},onData:receiveGuest,onStatus:()=>{},onJoin:()=>{
   $('connectionBanner').hidden=guestOnline;room.send('host',{type:'join',name,auth,session:actionSession,base:actionAck});
  }});
  let resumeCount=0;
  room.resumeState=()=>++resumeCount%4===0?{}:({boardRev:view?.boardRev,round:view?.round});
  room.onPeerClose=()=>{guestOnline=false;if(view){view.word=null;render()}$('connectionBanner').hidden=false};
  $('home').hidden=true;$('roomArea').hidden=false;
  $('connectionBanner').hidden=false;$('roundTitle').textContent='در انتظار میزبان';$('phaseLabel').textContent='اتصال به اتاق';
  await room.connect();connectionStatus('joinStatus','');
 }catch(err){reset(true);connectionStatus('joinStatus',err.message,true)}
 finally{$('joinButton').disabled=false}
}
$('joinForm').onsubmit=e=>{e.preventDefault();const name=$('joinName').value.trim();if(name)joinRoom(name)};
const rate=new Map(),authenticated=new Set();
function receiveHost(id,msg){
 if(mode!=='host'||!msg||typeof msg!=='object')return false;
 if(msg.type==='join'){
  if(typeof msg.session!=='string'||!/^[\w-]{16}$/.test(msg.session)||!Number.isSafeInteger(msg.base)||msg.base<0)return false;
  const name=String(msg.name||'').trim().slice(0,24);if(!name)return false;
  if(typeof msg.auth!=='string'||!/^[a-zA-Z0-9_-]{32}$/.test(msg.auth))return false;
  const p=state.players.find(x=>x.id===id);
  if(p){
   if(p.auth!==msg.auth){room.send(id,{type:'error',text:'شناسه اتصال معتبر نیست.'});return false}
   if(msg.keepalive&&p.connected&&authenticated.has(id)&&actionStreams.get(id)?.session===msg.session){sendView(id,msg.boardRev,msg.round);return true}
   p.connected=true;
  }
  else if(!Game.addPlayer(state,id,name,msg.auth)){room.send(id,{type:'error',text:'اتاق پر است، نام تکراری است یا بازی شروع شده.'});return false}
  if(typeof msg.session==='string'&&/^[\w-]{16}$/.test(msg.session)){
   const old=actionStreams.get(id);
   if(old?.session!==msg.session)actionStreams.set(id,{session:msg.session,last:msg.base,buffer:new Map()});
  }else return false;
  authenticated.add(id);
  if(state.phase==='paused'&&state.autoPaused&&state.players.find(p=>p.id===state.drawer)?.connected&&room?.mqtt?.ready){
   state.autoPaused=false;Game.pause(state);
  }
  changed();return true;
 }
 if(!authenticated.has(id)||!state.players.some(p=>p.id===id&&p.connected))return;
 if(msg.type==='sync'){sendView(id);return}
 if(msg.type==='replay'){
  const item=Game.replay(state,msg.round);
  if(item)room.sendLatest(id,'replay', {type:'replay',item});
  return;
 }
 if(msg.type==='action'){
  const stream=actionStreams.get(id);
  if(!stream||msg.session!==stream.session||!Number.isSafeInteger(msg.n)||msg.n<1||msg.n>stream.last+256)return;
  if(msg.n>stream.last&&!stream.buffer.has(msg.n))stream.buffer.set(msg.n,msg);
  while(stream.buffer.has(stream.last+1)){
   const item=stream.buffer.get(++stream.last);stream.buffer.delete(stream.last);
   // Late retries from an earlier round must never affect the current one.
   if(item.round===state.round&&['draw','ready','guess','draft'].includes(item.body?.type)){
    const body=item.body;
    if(body.type==='draw'&&Game.drawOp(state,id,body.op)){
     sendDraw(body.op,id,item.n);
     if(body.op.kind!=='points'||Date.now()-lastSave>1000){lastSave=Date.now();save()}
    }else if(body.type==='ready'&&state.drawer===id&&Game.start(state))changed();
    else if(body.type==='guess')receiveHost(id,body);
    else if(body.type==='draft')Game.setDraft(state,id,item.round,body.text);
   }
  }
  if(!ackTimers.has(id)){
   const t=setTimeout(()=>{ackTimers.delete(id);const s=actionStreams.get(id);
    if(s){save();room?.send(id,{type:'ack',session:s.session,ack:s.last})}
   },250);ackTimers.set(id,t);
  }
  return;
 }
 if(msg.type==='draw'&&Game.drawOp(state,id,msg.op)){sendDraw(msg.op,id,Number.isInteger(msg.seq)?msg.seq:null);if(msg.op.kind!=='points'||Date.now()-lastSave>1000){lastSave=Date.now();save()}return}
 if(msg.type==='ready'&&state.drawer===id&&Game.start(state)){changed();return}
 if(msg.type==='guess'){
  const now=Date.now();if(now-(rate.get(id)||0)<350)return;rate.set(id,now);
  Game.clearDraft(state,id);
  const at=state.phase==='drawing'&&now<state.deadline+Game.GRACE?Math.min(now,state.deadline-1):now;
  const out=Game.guess(state,id,String(msg.text||'').slice(0,120),at);handleGuess(id,out);return;
 }
}
function handleGuess(id,out){
 if(out.kind==='correct'){
  const detail=out.points?'امتیاز +'+fa(out.points):'تیم شما قبلاً امتیاز گرفته';
  if(id==='host')reaction('win',detail);else room?.send(id,{type:'reaction',kind:'win',detail});
  changed();
 }else if(out.kind==='wrong'){
  if(id==='host')reaction('wrong');else room?.send(id,{type:'reaction',kind:'wrong'});
 }else if(id==='host')toast('در این مرحله نمی‌توانید حدس بزنید.');
}
function receiveGuest(id,msg){
 if(mode!=='guest'||!msg||typeof msg!=='object')return;
 if(msg.type==='ack'){acceptAck(msg.session,msg.ack);return}
 if(msg.type==='replay'&&msg.item){
  replayCache.set(msg.item.round,msg.item);renderReplay(current());return;
 }
 if(msg.type==='view'){
  if(msg.session===actionSession)acceptAck(msg.session,msg.ack);
  const old=view, incoming=msg.value;
  if(!incoming)return;
  if(incoming.strokes===null){
   if(!old||old.round!==incoming.round||old.boardRev!==incoming.boardRev){requestSync();return}
   incoming.strokes=old.strokes;
  }
  // A snapshot can arrive after newer drawing events over another relay.
  if(old&&old.round===incoming.round&&old.phase==='drawing'&&incoming.phase==='drawing'&&(old.boardRev||0)>(incoming.boardRev||0)){
   incoming.strokes=old.strokes;incoming.boardRev=old.boardRev;
  }
  lastHostUpdate=Date.now();
  if(!old||old.round!==incoming.round||incoming.phase!=='drawing'||(incoming.boardRev||0)>=syncTarget)syncTarget=0;
  guestOnline=true;$('connectionBanner').hidden=true;clockOffset=Number.isFinite(msg.serverNow)?msg.serverNow-Date.now():0;view=incoming;
  if(view.phase==='drawing'&&view.drawer===self){
   drawPending=drawPending.filter(x=>x.seq>(msg.ack||0)&&x.round===view.round);
   // If the previous board was retained, it already includes optimistic strokes.
   if(!(old&&old.round===view.round&&old.strokes===view.strokes))
    for(const item of drawPending)Game.drawOp(view,self,item.op);
  }else drawPending=[];
  render()
 }
 else if(msg.type==='draw'&&view){
  if(msg.round!==view.round||view.phase!=='drawing')return;
  const rev=view.boardRev||0;
  if(msg.artist===self)drawPending=drawPending.filter(x=>x.seq!==msg.seq);
  if(msg.rev<=rev)return;
  if(msg.rev!==rev+1){requestSync(msg.rev);return}
  view.boardRev=msg.rev;
  if(msg.artist!==self)Game.drawOp(view,view.drawer,msg.op);
  requestPaint();
 }
 else if(msg.type==='reaction')reaction(msg.kind,msg.detail||'');
 else if(msg.type==='error'){guestOnline=false;toast(msg.text);room?.close();$('connectionBanner').hidden=false}
}
function saveActions(){
 if(mode!=='guest')return;
 const key='pict-guest:'+params.get('room')+':actions';
 writeSession(key,{session:actionSession,seq:actionSeq,ack:actionAck,pending:[...actionOutbox].map(([n,x])=>[n,x.packet])});
}
function acceptAck(session,n){
 if(session!==actionSession||!Number.isSafeInteger(n)||n>actionSeq)return;
 actionAck=Math.max(actionAck,n);
 for(const k of actionOutbox.keys())if(k<=n)actionOutbox.delete(k);
 saveActions();
}
function requestSync(target=0){
 syncTarget=Math.max(syncTarget,target);
 if(mode!=='guest'||Date.now()-lastSyncRequest<1000)return;
 lastSyncRequest=Date.now();room?.send('host',{type:'sync'});
}
function sendReliable(body){
 if(!guestOnline||!room||actionOutbox.size>=256)return null;
 const n=++actionSeq,packet={type:'action',session:actionSession,n,round:view?.round,body};
 actionOutbox.set(n,{packet,sent:Date.now()});saveActions();
 room.send('host',packet);return n;
}
function retryActions(){
 if(mode!=='guest'||!guestOnline)return;
 const now=Date.now();
 for(const item of actionOutbox.values())if(now-item.sent>=1300){
  if(room?.send('host',item.packet))item.sent=now;
 }
}
function command(type,extra={}){
 if(mode==='guest'){if(sendReliable({type,...extra})==null)toast('ارتباط با میزبان قطع است');return}
 if(mode!=='host')return;
 if(type==='draw'&&Game.drawOp(state,self,extra.op)){sendDraw(extra.op);if(extra.op.kind!=='points'||Date.now()-lastSave>1000){lastSave=Date.now();save()}return}
 if(type==='guess'){Game.clearDraft(state,self);handleGuess(self,Game.guess(state,self,extra.text));return}
 if(type==='draft'){Game.setDraft(state,self,state.round,extra.text);return}
 if(type==='ready'&&state.drawer===self&&Game.start(state)){changed();return}
}
function populateCategories(){
 const sel=$('category');sel.replaceChildren(new Option('کلاسیک · پیشنهاد بازی','classic'),new Option('همه موضوع‌ها','all'));
 for(const c of new Set(PersianWords.words.map(w=>w.category)))if(c!=='کلاسیک')sel.add(new Option(c,c));
 sel.add(new Option('واژه‌های دلخواه','custom'));
}
function readCustom(){
 return [...new Set($('custom').value.split(/\n/).map(x=>x.trim().slice(0,100)).filter(Boolean))].slice(0,200).map(word=>({word,level:$('customLevel').value,category:'custom'}));
}
function config(){
 return {teams:Number($('teamCount').value),rounds:$('roundMode').value==='open'?0:Number($('roundCount').value),seconds:Number($('seconds').value),
 level:$('level').value,category:$('category').value,artistBonus:Number($('artistBonus').value)};
}
function applyConfig(){
 if(mode!=='host'||state?.phase!=='lobby')return;
 const st=config(),old=state.settings.teams;
 if(Game.configure(state,st)){
  // Fill newly created teams while keeping existing assignments wherever possible.
  if(state.settings.teams>old){
   const counts=Game.counts(state);
   for(let i=old;i<counts.length;i++)if(!counts[i]){
    const largest=counts.indexOf(Math.max(...counts));
    const player=state.players.findLast(p=>p.connected&&p.team===largest);
    if(player&&counts[largest]>1&&Game.assign(state,player.id,i)){counts[largest]--;counts[i]++}
   }
  }
  custom=readCustom();changed()
 }
}
$('configForm').onchange=applyConfig;
const matchPresets={quick:[3,30,'easy'],classic:[6,60,'mixed'],long:[12,90,'mixed']};
document.querySelectorAll('[data-preset]').forEach(button=>button.onclick=()=>{
 if(mode!=='host'||state?.phase!=='lobby')return;
 const [rounds,seconds,level]=matchPresets[button.dataset.preset];
 $('roundMode').value='fixed';$('roundCount').value=String(rounds);$('seconds').value=String(seconds);$('level').value=level;
 applyConfig();
});
$('roundMode').onchange=()=>{
 const open=$('roundMode').value==='open';
 $('roundCountLabel').hidden=open;$('roundCount').disabled=open;
 if(!open&&Number($('roundCount').value)<1)$('roundCount').value='6';
};
$('custom').oninput=()=>{if(mode==='host'){custom=readCustom();save()}};
$('configForm').onsubmit=e=>{
 e.preventDefault();if(mode!=='host'||!Game.ready(state))return;
 applyConfig();const words=[...PersianWords.words,...custom];
 if(!Game.begin(state,words)){toast('واژه یا تیم کافی نیست');return}changed();
};
$('autoTeams').onclick=()=>{if(mode==='host'&&Game.autoTeams(state))changed()};
function syncConfig(v){
 const host=mode==='host',count=$('teamCount'),max=Math.max(2,v.players.filter(p=>p.connected).length);
 const desired=v.settings.teams;
 if(count.options.length!==max-1){count.replaceChildren();for(let i=2;i<=max;i++)count.add(new Option('تیم '+fa(i),String(i)))}
 count.value=String(desired);
 $('roundMode').value=v.settings.rounds===0?'open':'fixed';
 $('roundMode').disabled=!host;
 $('roundCountLabel').hidden=v.settings.rounds===0;
 for(const id of ['teamCount','roundCount','seconds','level','category','artistBonus']){
  const el=$(id);el.disabled=!host||(id==='roundCount'&&v.settings.rounds===0);
  if(document.activeElement!==el&&!(id==='roundCount'&&v.settings.rounds===0))el.value=String(v.settings[id==='roundCount'?'rounds':id==='teamCount'?'teams':id]??'');
 }
 $('configForm').querySelector('details').hidden=!host;
 $('lobbyStartBar').hidden=!host;
 $('startGame').disabled=!Game.ready(v);
 $('startHint').textContent=Game.ready(v)?'تیم‌ها آماده‌اند':'هر تیم به یک بازیکن نیاز دارد';
 $('configEstimate').textContent=v.settings.rounds
  ?'زمان تقریبی نقاشی: '+fa(Math.ceil(v.settings.rounds*v.settings.seconds/60))+' دقیقه، بدون زمان آماده‌سازی'
  :'زمان آزاد · میزبان پس از هر دور می‌تواند مسابقه را تمام کند.';
 document.querySelectorAll('[data-preset]').forEach(b=>{
  const [r,t,l]=matchPresets[b.dataset.preset];
  b.disabled=!host;b.setAttribute('aria-pressed',String(v.settings.rounds===r&&v.settings.seconds===t&&v.settings.level===l));
 });
 $('teamTotal').textContent=fa(desired)+' تیم';
 $('teamStepper').hidden=!host;
 $('fewerTeams').disabled=desired<=2;
 $('moreTeams').disabled=desired>=max||desired>=16;
 $('autoTeams').hidden=!host;
 document.querySelectorAll('[data-setting]').forEach(b=>{
  b.disabled=!host;b.setAttribute('aria-pressed',String($(b.dataset.setting).value===b.dataset.value));
 });
}
$('fewerTeams').onclick=()=>{if(mode==='host'&&state?.phase==='lobby'&&state.settings.teams>2){$('teamCount').value=String(state.settings.teams-1);applyConfig()}};
$('moreTeams').onclick=()=>{if(mode==='host'&&state?.phase==='lobby'&&state.settings.teams<Math.min(16,Game.counts(state).reduce((a,b)=>a+b,0))){$('teamCount').value=String(state.settings.teams+1);applyConfig()}};
document.querySelectorAll('[data-setting]').forEach(b=>b.onclick=()=>{
 if(mode!=='host')return;$(b.dataset.setting).value=b.dataset.value;applyConfig();
});
function renderLobby(v){
 syncConfig(v);const list=$('teamChoices');list.replaceChildren();
 const c=Game.counts(v);
 $('teamHint').textContent=Game.ready(v)?'برای جابه‌جایی، تیم کنار نام بازیکن را انتخاب کنید.':'حداقل دو تیم با یک عضو لازم است.';
 for(let i=0;i<v.settings.teams;i++){
  const group=node('div',null,'team-group');group.style.setProperty('--team-color',teamColors[i]);
  const head=node('div',null,'team-card-head');
  head.append(node('strong','تیم '+fa(i+1)),node('span',fa(c[i])+' نفر','team-badge'));group.append(head);
  const members=v.players.filter(p=>p.team===i);
  if(!members.length)group.append(node('p','هنوز بازیکنی ندارد','muted'));
  for(const p of members){
   const row=node('div',null,'team-choice'),identity=node('div',null,'player-identity');
   identity.append(node('span',p.name.slice(0,1),'player-avatar'),node('span',p.name+(p.id==='host'?' · میزبان':'')+(p.connected?'':' · قطع')));
   row.append(identity);
   if(mode==='host'&&v.settings.teams===2){
    row.append(btn('انتقال به تیم '+fa(2-i),()=>{if(Game.assign(state,p.id,1-i))changed()},'move-player'));
   }else if(mode==='host'){
    const sel=node('select');sel.setAttribute('aria-label','انتقال '+p.name+' به تیم');
    for(let n=0;n<v.settings.teams;n++)sel.add(new Option('تیم '+fa(n+1),String(n)));
    sel.value=String(p.team);sel.onchange=()=>{if(Game.assign(state,p.id,Number(sel.value)))changed()};row.append(sel);
   }
   group.append(row);
  }
  list.append(group);
 }
}
function renderControls(v){
 const el=$('controls');el.replaceChildren();el.hidden=mode!=='host';if(el.hidden)return;
 el.append(node('h2','کنترل میزبان'));
 if(v.phase==='reveal'){
  if(v.drawer==='host')el.append(btn('شروع زمان',()=>command('ready'),'primary'));
  else el.append(node('p','منتظر شروع نقاش بمانید.','muted'));
  el.append(btn('رد کردن دور',()=>{Game.end(state,'skip');changed()}));
 }else if(v.phase==='drawing'||v.phase==='paused'){
  el.append(btn(v.phase==='paused'?'ادامه زمان':'توقف زمان',()=>{
   if(v.phase==='paused'&&!state.players.find(p=>p.id===state.drawer)?.connected){toast('منتظر اتصال نقاش بمانید');return}
   state.autoPaused=false;Game.pause(state);changed();
  },'primary'));
  el.append(btn('پایان دور',()=>{Game.end(state,'skip');changed()}));
  if(v.phase==='drawing'){
   const sel=node('select');sel.setAttribute('aria-label','امتیاز دستی');
   for(const p of v.players.filter(p=>Game.canGuess(v,p.id)))sel.add(new Option(p.name,p.id));
   el.append(sel,btn('تأیید پاسخ هم‌معنی',()=>{if(sel.value)handleGuess(sel.value,Game.award(state,sel.value))}));
  }
 }else if(v.phase==='result'){
  const limit=state.settings.rounds>0&&state.round>=state.settings.rounds;
  const finish=()=>{
   state.phase='finished';
   const max=Math.max(...state.scores),wins=state.scores.map((n,i)=>n===max?i:-1);
   for(const p of state.players.filter(p=>p.connected&&wins.includes(p.team))){
    if(p.id==='host')reaction('win','برنده نهایی');else room.send(p.id,{type:'reaction',kind:'win',detail:'برنده نهایی'});
   }
   changed();
  };
  if(limit)el.append(btn('نتیجه نهایی',finish,'primary'));
  else{
   el.append(btn('دور بعد',()=>{
    if(!Game.begin(state,[...PersianWords.words,...custom]))toast('واژه یا تیم کافی نیست');
    changed();
   },'primary'));
   el.append(btn('پایان مسابقه',()=>{if(confirm('مسابقه پایان یابد؟'))finish()}));
  }
 }else if(v.phase==='finished')el.append(btn('اتاق تازه',()=>{if(confirm('اتاق بسته شود؟'))reset()},'primary'));
}
function resetReplay(){
 if(replayDispose)replayDispose();replayDispose=null;replayKey='';replayRound=0;replayRequest=0;replayCache.clear();
}
function renderReplay(v){
 const box=$('replayStudio'),items=v?.replayIndex||[],show=!!v&&['result','finished'].includes(v.phase)&&items.length>0;
 box.hidden=!show;if(!show)return;
 if(!replayRound||!items.some(x=>x.round===replayRound))replayRound=items.at(-1).round;
 const select=$('replayRound'),signature=items.map(x=>x.round).join(',');
 if(select.dataset.items!==signature){
  select.replaceChildren();for(const x of items)select.add(new Option('دور '+fa(x.round)+' · '+x.word,String(x.round)));
  select.dataset.items=signature;
 }
 select.value=String(replayRound);
 $('replayPrev').disabled=replayRound===items[0].round;$('replayNext').disabled=replayRound===items.at(-1).round;
 const meta=items.find(x=>x.round===replayRound),item=mode==='host'?Game.replay(state,replayRound):replayCache.get(replayRound);
 const artist=v.players.find(p=>p.id===meta?.drawer)?.name||'نقاش';
 $('replayInfo').textContent='دور '+fa(replayRound)+' · '+meta.word+' · '+artist;
 const stats=$('replayStats');stats.replaceChildren();
 for(const x of meta.solved||[])stats.append(node('span','تیم '+fa(x.team+1)+' · +'+fa(x.points),'replay-stat'));
 if(!item){
  if(mode==='guest'&&guestOnline&&Date.now()-replayRequest>2500){replayRequest=Date.now();room?.send('host',{type:'replay',round:replayRound})}
  if(replayKey!=='loading'){if(replayDispose)replayDispose();replayDispose=null;replayKey='loading';$('replayPlayer').textContent='در حال دریافت بازپخش…'}
  return;
 }
 const key='round:'+replayRound;
 if(replayKey===key)return;
 if(replayDispose)replayDispose();replayKey=key;
 replayDispose=ReplayUI.mount($('replayPlayer'),Replay.unpack(item.art),{autoplay:true,filename:'drawing-round-'+replayRound});
}
function chooseReplay(n){
 const v=current();if(!v?.replayIndex?.some(x=>x.round===n))return;
 replayRound=n;replayRequest=0;renderReplay(v);
}
$('replayRound').onchange=()=>chooseReplay(Number($('replayRound').value));
$('replayPrev').onclick=()=>chooseReplay(replayRound-1);
$('replayNext').onclick=()=>chooseReplay(replayRound+1);
let resultKey='';
function renderResults(v){
 const box=$('resultsShowcase'),show=['result','finished'].includes(v.phase);
 box.hidden=!show;if(!show){resultKey='';return}
 const key=JSON.stringify([v.phase,v.round,v.scores,v.result]);if(key===resultKey)return;resultKey=key;
 box.replaceChildren();
 const head=node('div',null,'showcase-head'),badge=node('span',v.phase==='finished'?'🏆':'✦','showcase-badge');
 const title=node('div');title.append(node('small',v.phase==='finished'?'نتیجه نهایی':'نتیجه دور '+fa(v.round)),node('h2',v.phase==='finished'?'سکوی برندگان':'واژه این دور'));
 head.append(badge,title);box.append(head);
 if(v.phase==='result')box.append(node('div',v.result?.word||'','result-word'));
 const ranking=node('div',null,'podium-grid');
 const sorted=v.scores.map((score,i)=>({score,i})).sort((a,b)=>b.score-a.score);
 const max=Math.max(1,...v.scores);
 if(v.phase==='finished'){
  const winners=sorted.filter(x=>x.score===sorted[0].score);
  title.append(node('p',winners.map(x=>'تیم '+fa(x.i+1)).join(' و ')+' · '+fa(sorted[0].score)+' امتیاز','winner-line'));
  const confetti=node('div',null,'confetti');confetti.setAttribute('aria-hidden','true');
  for(let i=0;i<14;i++){const bit=node('i');bit.style.setProperty('--i',i);confetti.append(bit)}box.append(confetti);
 }
 for(const [rank,item] of sorted.entries()){
  const card=node('div',null,'podium-card');card.dataset.winner=String(item.score===sorted[0].score);
  card.dataset.rank=String(rank+1);card.style.setProperty('--team-color',teamColors[item.i]);
  card.append(node('span',item.score===sorted[0].score?'★':'#'+fa(rank+1),'rank-mark'),node('strong','تیم '+fa(item.i+1)),node('small',fa(item.score)+' امتیاز'));
  const meter=node('div',null,'podium-meter'),fill=node('span');fill.style.width=(100*item.score/max)+'%';meter.append(fill);card.append(meter);
  ranking.append(card);
 }
 box.append(ranking);
 if(v.phase==='finished'&&v.replayIndex?.length){
  const rounds=v.replayIndex,solves=rounds.flatMap(r=>r.solved||[]);
  const fastest=solves.length?Math.min(...solves.map(x=>x.elapsed)):null;
  const stats=node('div',null,'recap-stats');
  for(const [label,value] of [['دورهای ثبت‌شده',fa(rounds.length)],['حدس‌های امتیازآور',fa(solves.length)],['سریع‌ترین حدس',fastest==null?'—':fa((fastest/1000).toFixed(1))+' ثانیه']]){
   const cell=node('div');cell.append(node('small',label),node('strong',value));stats.append(cell);
  }
  box.append(stats,node('h3','مرور دورهای بازی','history-title'));
  const strip=node('div',null,'round-strip');
  for(const r of rounds){
   const b=btn('دور '+fa(r.round)+' · '+r.word,()=>{chooseReplay(r.round);$('replayStudio').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})},'history-chip');
   strip.append(b);
  }
  box.append(strip);
 }
}
function render(){
 const v=current();if(!v)return;
 updateLiveStatus();
 $('home').hidden=true;$('roomArea').hidden=false;
 renderResults(v);
 if(v.phase==='result'&&replayRound!==v.round&&(!replayRound||replayRound<v.round&&lastPhase!=='result')){replayRound=v.round;replayRequest=0}
 renderReplay(v);
 const lobby=v.phase==='lobby';
 $('matchProgress').hidden=lobby;
 $('matchProgressLabel').textContent='پیشرفت مسابقه · '+fa(v.round)+(v.settings.rounds?' از '+fa(v.settings.rounds):' دور');
 $('matchProgressBar').max=v.settings.rounds||Math.max(1,v.round);
 $('matchProgressBar').value=v.round;$('matchProgressBar').hidden=!v.settings.rounds;
 $('timer').hidden=lobby;$('lobby').hidden=!lobby;$('play').hidden=lobby;
 $('inviteBox').hidden=mode!=='host';$('inviteLink').value=invite;
 $('connectionBanner').hidden=mode==='host'?!!room?.mqtt?.ready:guestOnline;
 $('connectionBanner').textContent=mode==='host'?'اتاق ساخته شد. در حال اتصال به سرویس بازی؛ پس از اتصال دوستان می‌توانند وارد شوند.':'ارتباط قطع شده؛ در حال اتصال دوباره…';
 $('phaseLabel').textContent=({lobby:'اتاق بازی',reveal:'آماده‌سازی',drawing:'نقاشی و حدس',paused:'توقف',result:'نتیجه دور',finished:'پایان بازی'})[v.phase];
 $('roundTitle').textContent=lobby?'آماده‌سازی اتاق':v.phase==='finished'?'نتیجه نهایی':'دور '+fa(v.round)+(v.settings.rounds?' از '+fa(v.settings.rounds):' · آزاد');
 if(lobby){renderLobby(v);return}
 const artist=v.players.find(p=>p.id===v.drawer),mine=me(v),phase=v.phase;
 if(phase!==lastPhase||v.round!==lastRound){
  peek=false;
  if(phase==='drawing'){GameSound.play('turn');lastTick=null}
  if(phase==='result'&&lastPhase==='drawing'&&!v.solved.length)GameSound.play('end');
  lastPhase=phase;lastRound=v.round;
 }
 for(const el of $('phaseSteps').children){
  const active=el.dataset.step===(phase==='paused'?'drawing':phase);el.classList.toggle('current',active);
  if(active)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');
 }
 $('phaseSteps').hidden=phase==='finished';
 $('artistLabel').textContent=artist?'نقاش · '+artist.name+' · تیم '+fa(artist.team+1):'بوم';
 const solved=v.correctIds.includes(self),isArtist=self===v.drawer;
 const canDraw=phase==='drawing'&&isArtist&&(mode!=='guest'||guestOnline);
 const canGuess=phase==='drawing'&&!isArtist&&!solved&&(mode!=='guest'||guestOnline);
 const role=$('roleBanner');
 role.dataset.role=isArtist?'artist':solved?'guesser':'viewer';
 role.textContent=phase==='result'||phase==='finished'?'نتیجه برای همه نمایش داده می‌شود.':
  isArtist?'شما نقاش هستید':solved?'حدس شما ثبت شد؛ بوم را دنبال کنید.':'شما حدس‌زن هستید · همه تیم‌ها می‌توانند حدس بزنند';
 $('board').classList.toggle('drawable',canDraw);$('tools').hidden=!canDraw;
 $('boardHint').hidden=phase!=='reveal'&&v.strokes.length>0;
 $('boardHint').textContent=phase==='reveal'?'آماده‌سازی نقاش':'بوم زنده';
 $('guessForm').hidden=!canGuess;
 const w=$('wordBox');w.replaceChildren();
 if(phase==='reveal'){
  if(isArtist&&v.word){
   w.append(node('span','کلمه فقط برای شما'),node('strong',v.word.word),btn('پنهان کن و شروع کن',()=>command('ready'),'primary'));
  }else w.append(node('strong',artist?.name+' در حال آماده‌سازی است'));
 }else if(phase==='drawing'||phase==='paused'){
  w.append(node('strong',phase==='paused'?'زمان متوقف شده':'حدس‌های ثبت‌شده · '+fa(v.solved.length)));
  if(isArtist&&v.word){
   w.append(btn(peek?'پنهان کردن کلمه':'نمایش خصوصی کلمه',()=>{peek=!peek;render()},'quiet'));
   if(peek)w.append(node('strong',v.word.word));
  }
 }else if(phase==='result'){
  w.append(node('span','کلمه دور'),node('strong',v.result?.word||''));
  for(const x of v.result?.solved||[])w.append(node('small','تیم '+fa(x.team+1)+' · +'+fa(x.points)));
  if(v.result?.artistBonus)w.append(node('small','پاداش نقاش +'+fa(v.result.artistBonus)));
 }else if(phase==='finished'){
  const max=Math.max(...v.scores),wins=v.scores.map((n,i)=>n===max?'تیم '+fa(i+1):null).filter(Boolean);
  w.append(node('strong','برنده · '+wins.join(' و ')),node('span',fa(max)+' امتیاز'));
 }
 $('scores').replaceChildren();v.scores.forEach((s,i)=>{
  const row=node('div',null,'score-row');row.style.setProperty('--team-color',teamColors[i]);
  const scored=v.solved.some(x=>x.team===i)&&['drawing','paused'].includes(phase);
  const line=node('div',null,'score-line');
  line.append(node('span','تیم '+fa(i+1)+(scored?' ✓':'')),node('strong',fa(s),'score-num'));
  const track=node('div',null,'score-track'),fill=node('span');
  fill.style.width=(100*s/Math.max(1000,...v.scores))+'%';track.append(fill);row.append(line,track);$('scores').append(row);
 });
 $('players').replaceChildren();for(const p of v.players){
  const row=node('div',null,'player-row');row.append(node('strong',p.name+(p.id===self?' · شما':'')+(p.id===v.drawer?' ✎':'')),node('small','تیم '+fa(p.team+1)+(p.connected?'':' · قطع')));$('players').append(row);
 }
 renderControls(v);requestPaint();updateTimer();
}
// Show the same room state and connection health without exposing private words.
$('syncRoom').onclick=()=>{
 if(!room?.mqtt?.ready||(mode==='guest'&&!guestOnline)){room?.reconnect?.();toast('در حال تلاش دوباره برای اتصال…');return}

 if(mode==='host'){broadcast();toast('وضعیت اتاق دوباره ارسال شد.')}
 else if(mode==='guest'){room?.send('host',{type:'sync'});toast('درخواست همگام‌سازی ارسال شد.')}
};
function updateLiveStatus(){
 const bar=$('liveBar'),v=current();
 if(!v||!mode){bar.hidden=true;return}
 bar.hidden=false;
 const connected=!!room?.mqtt?.ready&&(mode==='host'||(guestOnline&&Date.now()-(room.lastHost||0)<Online.STABILITY.hostTimeout));
 if(mode==='host')$('connectionBanner').hidden=connected;
 $('connectionHelp').hidden=connected;
 const pending=mode==='guest'?actionOutbox.size+(syncTarget?1:0):0;
 bar.dataset.state=!connected?'offline':pending?'syncing':'live';
 $('liveState').textContent=!connected?'در حال بازیابی ارتباط':pending?'در حال همگام‌سازی':'زنده و همگام';
 $('syncRoom').textContent=connected?'همگام‌سازی':'تلاش دوباره';
 $('livePlayers').textContent=fa(v.players.filter(p=>p.connected).length)+' بازیکن آنلاین';
 const h=room?.health?.();
 $('linkHealth').textContent=h?(mode==='host'?fa(h.routes)+' مسیر فعال':h.rtt!=null?fa(h.rtt)+' ms · '+fa(h.routes)+' مسیر':fa(h.routes)+' مسیر فعال'):'';
 $('liveRound').textContent=v.phase==='lobby'?'آماده‌سازی':'دور '+fa(v.round)+(v.settings.rounds?' از '+fa(v.settings.rounds):' · آزاد');
}
function updateTimer(){
 const v=current();if(!v)return;
 const now=Date.now()+(mode==='guest'?clockOffset:0);
 const n=v.phase==='drawing'?Math.max(0,Math.ceil((v.deadline-now)/1000)):v.phase==='paused'?v.remaining:v.settings.seconds;
 const fraction=Math.max(0,Math.min(1,n/v.settings.seconds));
 $('roundMeter').style.setProperty('--remaining',fraction*100+'%');
 $('roundMeter').hidden=!['drawing','paused'].includes(v.phase);
 $('guess').disabled=v.phase==='drawing'&&n===0;
 $('timer').textContent=fa(n);$('timer').classList.toggle('urgent',v.phase==='drawing'&&n<=10);
 if(v.phase==='drawing'&&n>0&&n<=10&&lastTick!==n){GameSound.play('tick',n);lastTick=n}
 if(v.phase==='drawing'){
  if(guessRound!==v.round){
   guessRound=v.round;guessDirty=false;guessSent=0;
   try{$('guess').value=sessionStorage.getItem(guessStorageKey(v.round))||''}catch{$('guess').value=''}
  }
  if(guessDirty&&(Date.now()-guessSent>=800||n===0))flushGuessDraft(v);
  if(n===0&&draw)finishStroke();
  if(mode==='host'&&Game.timeout(state)){changed()}
 }
}
function guessStorageKey(round){return 'pict-guess:'+(params.get('room')||readSession(hostKey)?.id||'room')+':'+round}
function flushGuessDraft(v=current()){
 if(!v||v.phase!=='drawing'||v.drawer===self)return;
 const text=$('guess').value;
 try{sessionStorage.setItem(guessStorageKey(v.round),text)}catch{}
 if(mode==='guest'){if(sendReliable({type:'draft',text})==null)return}
 else if(mode==='host'){Game.setDraft(state,self,v.round,text);save()}
 guessDirty=false;guessSent=Date.now();
}
$('guess').oninput=()=>{guessDirty=true};
$('guessForm').onsubmit=e=>{e.preventDefault();const text=$('guess').value.trim();if(text){command('guess',{text});$('guess').value='';guessDirty=false;try{sessionStorage.removeItem(guessStorageKey(current().round))}catch{}}};
$('leave').onclick=()=>{if(confirm('از اتاق خارج شوید؟ خروج میزبان اتاق را می‌بندد.')){if(mode==='guest')removeSession('pict-guest:'+params.get('room')+':actions');reset()}};
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(invite);toast('لینک کپی شد')}catch{$('inviteDetails').open=true;$('inviteLink').select();toast('لینک را کپی کنید')}};
const canvas=$('board'),ctx=canvas.getContext('2d'),preview=$('preview'),previewCtx=preview.getContext('2d');
function requestPaint(){if(!paintFrame)paintFrame=requestAnimationFrame(()=>{paintFrame=0;paint()})}
function paint(){
 const strokes=current()?.strokes||[];
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 for(const s of strokes){
  if(!s.points?.length)continue;
  ctx.strokeStyle=ctx.fillStyle=s.color;ctx.lineWidth=s.width*canvas.width;ctx.lineCap='round';ctx.lineJoin='round';
  const [x,y]=s.points[0];ctx.beginPath();
  if(s.points.length===1){ctx.arc(x*canvas.width,y*canvas.height,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();continue}
  ctx.moveTo(x*canvas.width,y*canvas.height);
  for(const [a,b] of s.points.slice(1))ctx.lineTo(a*canvas.width,b*canvas.height);
  ctx.stroke();
 }
}
function canDraw(){const v=current();return v?.phase==='drawing'&&v.drawer===self&&(mode!=='guest'||guestOnline)}
function drawCommand(op){
 if(!canDraw())return;
 if(mode==='guest'){
  if(!guestOnline||actionOutbox.size>=256)return;
  if(Game.drawOp(view,self,op)){
   const seq=sendReliable({type:'draw',op});
   if(seq!=null){drawPending.push({seq,op,round:view.round});requestPaint()}
  }
 }else command('draw',{op});
}
function pos(e){
 const r=canvas.getBoundingClientRect();
 return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];
}
function paintPreview(){
 previewCtx.clearRect(0,0,preview.width,preview.height);
 if(!previewAnchor||!points.length)return;
 previewCtx.strokeStyle=eraser?'#ffffff':color;
 previewCtx.lineWidth=Number($('penWidth').value)/1000*(eraser?3:1)*preview.width;
 previewCtx.lineCap='round';previewCtx.lineJoin='round';previewCtx.beginPath();
 previewCtx.moveTo(previewAnchor[0]*preview.width,previewAnchor[1]*preview.height);
 for(const [x,y] of points)previewCtx.lineTo(x*preview.width,y*preview.height);
 previewCtx.stroke();
}
function flush(){
 clearTimeout(flushTimer);flushTimer=0;
 if(points.length)previewAnchor=points[points.length-1];
 while(points.length)drawCommand({kind:'points',points:points.splice(0,30)});
 paintPreview();lastFlush=Date.now();
}
canvas.onpointerdown=e=>{
 if(!canDraw()||draw||current().deadline<=Date.now()+clockOffset)return;e.preventDefault();draw=true;points=[];previewAnchor=pos(e);canvas.setPointerCapture(e.pointerId);
 drawCommand({kind:'begin',point:previewAnchor,color:eraser?'#ffffff':color,width:Number($('penWidth').value)/1000*(eraser?3:1)});
};
canvas.onpointermove=e=>{
 if(!draw||!canDraw()||current().deadline<=Date.now()+clockOffset)return;e.preventDefault();
 const samples=e.getCoalescedEvents?.()||[];
 for(const sample of samples.length?samples:[e]){
  points.push(pos(sample));if(points.length>=30)flush();
 }
 paintPreview();
 if(points.length>=30||Date.now()-lastFlush>=90)flush();else if(!flushTimer)flushTimer=setTimeout(flush,90);
};
function finishStroke(){if(!draw)return;draw=false;flush();previewAnchor=null;if(mode==='host')save()}
canvas.onpointerup=finishStroke;canvas.onpointercancel=finishStroke;canvas.onlostpointercapture=finishStroke;
function palette(){
 $('palette').replaceChildren();colors.forEach((c,i)=>{
  const b=btn('',()=>{color=c;eraser=false;palette()},'swatch');b.style.background=c;
  b.setAttribute('aria-label',['سرمه‌ای','صورتی','آبی','سبز','نارنجی','سفید'][i]);
  b.setAttribute('aria-pressed',String(color===c&&!eraser));$('palette').append(b);
 });$('eraser').setAttribute('aria-pressed',String(eraser));
}
$('eraser').onclick=()=>{eraser=!eraser;palette()};
$('undo').onclick=()=>drawCommand({kind:'undo'});
$('clear').onclick=()=>{if(canDraw()&&confirm('بوم پاک شود؟'))drawCommand({kind:'clear'})};
function setFocus(on){
 focus=on;$('boardStage').classList.toggle('focus',on);
 $('expandBoard').textContent=on?'بستن بزرگ‌نمایی':'⛶ بزرگ‌نمایی';$('expandBoard').setAttribute('aria-pressed',String(on));
}
$('expandBoard').onclick=()=>setFocus(!focus);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&focus)setFocus(false)});
function queueBackup(){
 clearTimeout(backupTimer);if(!backup||!dirty)return;
 backupTimer=setTimeout(runBackup,Math.max(1500,90000-(Date.now()-backup.last)));
}
async function runBackup(){
 if(!backup||!dirty||!state||backupBusy)return;
 const b=backup;backupBusy=true;dirty=false;
 try{await b.write(JSON.parse(JSON.stringify({state,custom,savedAt:Date.now()})));$('backupStatus').textContent='پشتیبان رمزگذاری‌شده ذخیره شد.'}
 catch(e){dirty=true;$('backupStatus').textContent=e.message}
 finally{backupBusy=false;if(dirty&&backup===b){clearTimeout(backupTimer);backupTimer=setTimeout(runBackup,120000)}}
}
function backupForm(){return new GameBackup.Backup($('backupRepo').value,$('backupToken').value,$('backupPass').value)}
function clearCredentials(){$('backupToken').value='';$('backupPass').value=''}
$('backupBtn').onclick=()=>$('backupDialog').showModal();
$('backupForm').onsubmit=async e=>{
 e.preventDefault();const status=$('backupStatus');status.textContent='در حال بررسی…';
 try{
  if(mode!=='host')throw Error('پشتیبان خودکار فقط برای میزبان اتاق فعال است.');
  const b=backupForm(),old=await b.read();
  if(old&&!confirm('پشتیبان موجود با اتاق فعلی جایگزین شود؟'))return;
  backup=b;dirty=true;clearCredentials();status.textContent='پشتیبان خودکار فعال است.';queueBackup();
 }catch(err){status.textContent=err.message}
};
$('restoreGit').onclick=async()=>{
 if(!$('backupForm').reportValidity())return;
 const status=$('backupStatus');status.textContent='در حال بازیابی…';
 try{
  if(mode)throw Error('برای بازیابی، ابتدا از اتاق خارج شوید.');
  const b=backupForm(),snap=await b.read();
  if(snap?.state?.schema!==2||!Array.isArray(snap.custom))throw Error('پشتیبان این ساختار را ندارد.');
  if(!confirm('اتاق تازه با امتیازهای ذخیره‌شده ساخته شود؟ لینک دعوت جدید لازم است.'))return;
  state=snap.state;custom=snap.custom;mode='host';self='host';
  state.players.forEach(p=>p.connected=p.id==='host');
  if(state.phase==='drawing')Game.pause(state,snap.savedAt);
  const id=Online.token(18),key=Online.token(32),identity=await Online.createIdentity();writeSession(hostKey,{id,key,identity});
  await openHost(id,key,identity);backup=b;clearCredentials();changed();$('backupDialog').close();toast('اتاق بازیابی شد؛ لینک جدید را برای بازیکنان بفرستید.');
 }catch(err){status.textContent=err.message}
};
$('backupOff').onclick=()=>{backup=null;dirty=false;clearTimeout(backupTimer);clearCredentials();$('backupStatus').textContent='پشتیبان خودکار قطع شد.'};
populateCategories();palette();soundButton();
$('wordCount').textContent=fa(PersianWords.words.length)+' واژه فارسی';
$('createForm').hidden=isInvite;$('joinForm').hidden=!isInvite;
if(isInvite){
 const saved=readSession('pict-guest:'+params.get('room'));
 if(!params.has('pub')||!params.has('verify')){toast('لینک قدیمی است؛ از میزبان لینک تازه بگیرید.');$('joinButton').disabled=true}
 else if(saved?.name){$('joinName').value=saved.name;joinRoom(saved.name)}
}else recoverHost();
setInterval(updateTimer,200);
// Refresh the authoritative board periodically in case a relay packet was lost.
setInterval(()=>{if(mode==='host'&&state?.phase==='drawing'&&room?.mqtt?.ready)broadcast()},15000);
setInterval(retryActions,500);
setInterval(()=>{
 if(mode==='guest'&&guestOnline&&view?.phase==='drawing'&&(syncTarget||Date.now()-lastHostUpdate>22000))requestSync();
 if(mode==='guest'&&guestOnline&&['result','finished'].includes(view?.phase))renderReplay(view);
 updateLiveStatus();
},1500);
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./sw.js?build='+encodeURIComponent(document.querySelector('meta[name=app-build]')?.content||'source'),{updateViaCache:'none'}).catch(()=>{});
const wordPicker=new WordPicker.Picker(PersianWords.words);
$('pickWord').onclick=()=>{
 const word=wordPicker.next($('pickerLevel').value);if(!word)return;
 const box=$('pickedWord');box.replaceChildren(node('strong',word.word),node('small',word.category+' · '+({easy:'آسان',medium:'متوسط',hard:'سخت'})[word.level]));
};
$('pickerLevel').onchange=()=>{$('pickedWord').textContent='برای دیدن واژه دکمه را بزنید.'};
