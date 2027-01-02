'use strict';
const $=id=>document.getElementById(id),fa=n=>Number(n).toLocaleString('fa-IR');
const params=new URLSearchParams(location.hash.slice(1)),invited=params.has('room')&&params.has('key');
const HOST='telephone-host',DEVICE='telephone-device';
let mode=null,room=null,model=null,view=null,self='host',invite='',online=false,clockOffset=0;
let taskKey='',pending=null,lastSent=0,lastSync=0,lastSecond=-1,strokes=[],drawing=false,ink=Telephone.colors[0],eraser=false;
let browse=-1,albumData=null,lastPath='',toastTimer=0,exportIndex=-1;
let localStep=null,localPlaying=false,localNextAt=0,albumGridKey='';
const authPeers=new Set();
let draftDirty=false,draftSent=0,draftRevision=0,draftStorageKey='',lastDraftSave=0;
function markDraft(){draftDirty=true}
function flushDraft(force=false){
 const v=current(),now=Date.now();
 if(!v||v.phase!=='play'||v.paused||v.submitted||pending)return;
 if(!force&&now-draftSent<800)return;
 if(!draftDirty&&!force&&now-draftSent<4000)return;
 const payload=v.task.kind==='draw'?{strokes:JSON.parse(JSON.stringify(strokes))}:{text:$('textInput').value};
 draftRevision=Math.max(draftRevision+1,now);
 if(draftStorageKey)write(draftStorageKey,payload);
 if(mode==='host'){
  Telephone.setDraft(model,self,v.run,v.step,payload,draftRevision);
  if(now-lastDraftSave>1500||force){save();lastDraftSave=now}
 }else if(!online||!room?.send('host',{type:'draft',run:v.run,step:v.step,revision:draftRevision,payload}))return;
 draftDirty=false;draftSent=now;
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function read(k,store=sessionStorage){try{return JSON.parse(store.getItem(k))}catch{return null}}
function write(k,v,store=sessionStorage){try{store.setItem(k,JSON.stringify(v))}catch{}}
function remove(k){try{sessionStorage.removeItem(k)}catch{}}
function toast(t){$('toast').textContent=t;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3500)}
function status(id,text,error=false){const e=$(id);e.hidden=!text;e.textContent=text;e.dataset.error=String(error)}
function player(id,v=current()){return v?.players.find(p=>p.id===id)}
function current(){return mode==='host'&&model?Telephone.view(model,'host'):view}
function save(){
 if(mode!=='host'||!model)return;
 const s=read(HOST);if(s)write(HOST,{...s,model,savedAt:Date.now()});
}
function sendView(id){
 if(!room||!model)return;
 const value=JSON.parse(JSON.stringify(Telephone.view(model,id)));
 const packet={type:'view',value,now:Date.now()};
 if(room.sendLatest)room.sendLatest(id,'view',packet);else room.send(id,packet);
}
function publish(){
 if(mode==='host'){save();for(const p of model.players)if(p.id!=='host'&&p.connected&&authPeers.has(p.id))sendView(p.id)}
 render();
}
function inviteUrl(id,key,identity){
 const u=new URL('./telephone.html',location.href);
 u.hash=new URLSearchParams({room:id,key,pub:identity.pub,verify:identity.verify}).toString();return u.href;
}
async function hostConnect(saved){
 invite=inviteUrl(saved.id,saved.key,saved.identity);
 room=new Online.Room({room:saved.id,secret:saved.key,id:'host',host:true,identity:saved.identity,onData:hostReceive,onStatus:t=>{$('connection').textContent=t}});
 room.onConnection=connected=>{
  if(!connected&&model?.phase==='play'&&!model.paused){flushDraft(true);Telephone.pause(model);model.autoPaused=true;publish()}
  else if(connected&&model?.phase==='play'&&model.paused&&model.autoPaused&&model.order.every(x=>model.players.find(p=>p.id===x)?.connected)){model.autoPaused=false;Telephone.pause(model);publish()}
 };
 room.onPeerClose=id=>{
  authPeers.delete(id);const p=model?.players.find(x=>x.id===id);
  if(p){p.connected=false;
   if(model.phase==='play'&&!model.paused&&model.order.includes(id)){flushDraft(true);Telephone.pause(model);model.autoPaused=true}
   publish()
  }
 };
 await room.connect();
}
function hostReceive(id,msg){
 if(mode!=='host'||!msg||typeof msg!=='object')return false;
 if(msg.type==='join'){
  if(!/^[a-zA-Z0-9_-]{32}$/.test(msg.auth||''))return false;
  const p=model.players.find(x=>x.id===id);
  if(p){
   if(p.auth!==msg.auth){room.send(id,{type:'error',text:'شناسه بازیکن معتبر نیست.'});return false}
   if(msg.keepalive&&p.connected&&authPeers.has(id)){sendView(id);return true}
   p.connected=true;
  }else if(!Telephone.join(model,id,msg.name,msg.auth)){
   room.send(id,{type:'error',text:'اتاق پر است، نام تکراری است یا بازی شروع شده.'});return false;
  }
  authPeers.add(id);
  if(model.phase==='play'&&model.paused&&model.autoPaused&&model.order.every(x=>model.players.find(p=>p.id===x)?.connected)){
   model.autoPaused=false;Telephone.pause(model);
  }
  publish();return true;
 }
 if(!authPeers.has(id)||!model.players.some(p=>p.id===id&&p.connected))return false;
 if(msg.type==='sync'){sendView(id);return true}
 if(msg.type==='draft'){
  if(Telephone.setDraft(model,id,msg.run,msg.step,msg.payload,msg.revision)&&Date.now()-lastDraftSave>1500){save();lastDraftSave=Date.now()}
  return true;
 }
 if(msg.type==='submit'){
  if(msg.run===(model.run||0))Telephone.submit(model,id,msg.step,msg.payload);
  publish();return true;
 }
 if(msg.type==='album'){
  const c=Telephone.albumChain(model,msg.index);
  if(c)room.send(id,{type:'album',index:msg.index,chain:c});
  return true;
 }
 return false;
}
$('hostForm').onsubmit=async e=>{
 e.preventDefault();const name=$('hostName').value.trim();if(!name||$('hostBtn').disabled)return;
 $('hostBtn').disabled=true;status('hostStatus','در حال اتصال به اتاق…');
 try{
  mode='host';self='host';model=Telephone.create(self,name);
  const saved={id:Online.token(18),key:Online.token(32),identity:await Online.createIdentity(),model};
  write(HOST,saved);await hostConnect(saved);openRoom();publish();status('hostStatus','');
 }catch(err){room?.close();room=null;mode=null;model=null;remove(HOST);status('hostStatus',err.message,true)}
 finally{$('hostBtn').disabled=false}
};
async function recover(){
 const saved=read(HOST);if(!saved?.model||saved.model.schema!==1||invited)return;
 try{
  mode='host';self='host';model=saved.model;model.players.forEach(p=>p.connected=p.id==='host');
  if(model.phase==='play'&&!model.paused){Telephone.pause(model,saved.savedAt||Date.now());model.autoPaused=true}
  await hostConnect(saved);openRoom();publish();toast('اتاق بازیابی شد.');
 }catch(err){room?.close();room=null;mode=null;model=null;status('hostStatus',err.message,true)}
}
$('joinForm').onsubmit=async e=>{
 e.preventDefault();const name=$('joinName').value.trim();if(!name||$('joinBtn').disabled)return;
 $('joinBtn').disabled=true;status('joinStatus','در حال اتصال…');
 try{
  const id=params.get('room'),key=params.get('key'),saved=read('telephone-guest:'+id);
  let device=read(DEVICE,localStorage);if(!device?.id||!device.auth){device={id:Online.token(18),auth:Online.token(24)};write(DEVICE,device,localStorage)}
  self=saved?.id||device.id;const auth=saved?.auth||device.auth;
  write('telephone-guest:'+id,{id:self,auth,name});mode='guest';
  pending=read('telephone-pending:'+id);
  room=new Online.Room({room:id,secret:key,id:self,host:false,publicKeys:{pub:params.get('pub'),verify:params.get('verify')},
   onData:guestReceive,onStatus:t=>{$('connection').textContent=t},onJoin:()=>{
    room.send('host',{type:'join',name,auth}); 
   }});
  room.onPeerClose=()=>{online=false;render()};
  await room.connect();openRoom();status('joinStatus','');
 }catch(err){room?.close();room=null;mode=null;status('joinStatus',err.message,true)}
 finally{$('joinBtn').disabled=false}
};
function guestReceive(_,msg){
 if(mode!=='guest'||!msg)return;
 if(msg.type==='view'){
  online=true;draftDirty=true;clockOffset=Number.isFinite(msg.now)?msg.now-Date.now():0;
  if(!view||view.phase!==msg.value.phase||view.step!==msg.value.step)pending=null;
  view=msg.value;
  if(view.submitted||pending&&(view.run!==pending.run||view.step!==pending.step||view.phase!=='play')){
   pending=null;remove('telephone-pending:'+params.get('room'));
  }
  render();
 }else if(msg.type==='album'){
  if(msg.index===exportIndex){exportIndex=-1;downloadAlbum([msg.chain],msg.index)}
  if(msg.index===browse){albumData=msg.chain;renderReveal(view)}
 }
 else if(msg.type==='error'){online=false;room?.close();toast(msg.text);leave(true)}
}
function openRoom(){$('landing').hidden=true;$('room').hidden=false;$('invite').hidden=mode!=='host';$('link').value=invite;render()}
function leave(keep=false){
 room?.close();room=null;mode=null;model=null;view=null;online=false;pending=null;taskKey='';browse=-1;albumData=null;lastPath='';authPeers.clear();
 if(!keep)remove(HOST);
 if(invited&&!keep){location.href='./telephone.html';return}
 $('room').hidden=true;$('landing').hidden=false;
}
$('leave').onclick=()=>{if(confirm('از اتاق خارج شوید؟ خروج میزبان اتاق را می‌بندد.')){if(mode==='guest')remove('telephone-pending:'+params.get('room'));leave()}};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(invite);toast('لینک کپی شد')}catch{$('link').closest('details').open=true;$('link').select()}};
function changeSettings(){
 if(mode==='host'&&model.phase==='lobby'&&Telephone.configure(model,$('duration').value,$('steps').value==='custom'?$('stepCount').value:0))publish();
}
const phonePresets={quick:[60,0],classic:[90,0],long:[90,12]};
document.querySelectorAll('[data-phone-preset]').forEach(b=>b.onclick=()=>{
 if(mode!=='host'||model?.phase!=='lobby')return;
 const [seconds,steps]=phonePresets[b.dataset.phonePreset];
 $('duration').value=String(seconds);$('steps').value=steps?'custom':'0';
 if(steps)$('stepCount').value=String(steps);
 $('stepCountLabel').hidden=!steps;changeSettings();
});
$('duration').onchange=changeSettings;
$('steps').onchange=()=>{ $('stepCountLabel').hidden=$('steps').value!=='custom';changeSettings() };
$('stepCount').onchange=()=>{ $('stepCount').value=String(Number.isSafeInteger(Number($('stepCount').value))?Math.max(2,Number($('stepCount').value)):6);changeSettings() };
$('start').onclick=()=>{
 if(mode!=='host')return;
 Telephone.configure(model,$('duration').value,$('steps').value==='custom'?$('stepCount').value:0);
 if(Telephone.start(model)){GameSound.play('turn');publish()}
};
$('pause').onclick=()=>{if(mode==='host'){if(!model.paused)flushDraft(true);model.autoPaused=false;if(Telephone.pause(model))publish()}};
$('finishGame').onclick=()=>{
 if(mode==='host'&&confirm('بازی اکنون پایان یابد و آلبوم نمایش داده شود؟')){
  flushDraft(true);if(Telephone.finish(model))publish();
 }
};
$('skip').onclick=()=>{if(mode==='host'&&confirm('این مرحله پایان یابد؟ پاسخ‌های ثبت‌نشده خالی می‌مانند.')){
 flushDraft(true);if(Telephone.advance(model,Date.now(),true))publish();
}};
function revealAction(action){if(mode==='host'&&Telephone.revealControl(model,action)){publish()}}
$('prev').onclick=()=>revealAction('prev');$('next').onclick=()=>revealAction('next');
$('auto').onclick=()=>revealAction(model?.reveal.playing?'pause':'play');
$('unlockAlbum').onclick=()=>revealAction('unlock');
$('chainSelect').onchange=()=>{if(mode==='host'&&Telephone.selectChain(model,Number($('chainSelect').value))){browse=-1;albumData=null;lastPath='';publish()}};
$('restart').onclick=()=>{if(mode==='host'&&confirm('زنجیره‌های فعلی پاک و بازی تازه ساخته شود؟')){
 if(Telephone.lobby(model)){taskKey='';browse=-1;albumData=null;publish()}
}};
function browseChain(index){
 browse=index;albumData=null;lastPath='';localStep=null;localPlaying=false;
 if(browse>=0){if(mode==='host')albumData=Telephone.albumChain(model,browse);else room?.send('host',{type:'album',index:browse})}
 renderReveal(current());
}
$('localChain').onchange=()=>browseChain(Number($('localChain').value));
$('localPrev').onclick=()=>{if(albumData){localPlaying=false;localStep=Math.max(0,(localStep??albumData.entries.length-1)-1);renderReveal(current())}};
$('localNext').onclick=()=>{if(albumData){localPlaying=false;localStep=Math.min(albumData.entries.length-1,(localStep??-1)+1);renderReveal(current())}};
$('localPlay').onclick=()=>{
 if(!albumData)return;
 if(localPlaying)localPlaying=false;
 else{if(localStep==null||localStep>=albumData.entries.length-1)localStep=0;localPlaying=true;localNextAt=Date.now()+2200}
 renderReveal(current());
};
function options(el,items,value){
 const signature=JSON.stringify(items);
 if(el.dataset.options!==signature){el.replaceChildren();for(const [v,t] of items)el.add(new Option(t,String(v)));el.dataset.options=signature}
 el.value=String(value);
}
function nameOf(id,v=current()){return v?.players.find(p=>p.id===id)?.name||'بازیکن'}
function renderLobby(v){
 $('roster').replaceChildren();
 for(const p of v.players){
  const row=node('div',null,'person'),who=node('strong');
  who.append(node('b',p.name.slice(0,1)),node('span',p.name+(p.id===self?' · شما':'')+(p.id==='host'?' · میزبان':'')));
  row.append(who,node('small',p.connected?'آنلاین':'قطع'));$('roster').append(row);
 }
 const n=v.players.filter(p=>p.connected).length;
 $('steps').value=v.settings.steps?'custom':'0';
 $('stepCountLabel').hidden=!v.settings.steps;
 if(document.activeElement!==$('stepCount')&&v.settings.steps)$('stepCount').value=String(v.settings.steps);
 $('duration').value=String(v.settings.seconds);$('duration').disabled=mode!=='host';$('steps').disabled=mode!=='host';$('stepCount').disabled=mode!=='host';
 $('start').hidden=mode!=='host';$('start').disabled=n<2;
 const steps=v.settings.steps||Math.max(3,n);
 $('chainEstimate').textContent=fa(steps)+' مرحله · حدود '+fa(Math.ceil(steps*v.settings.seconds/60))+' دقیقه بدون نمایش آلبوم';
 document.querySelectorAll('[data-phone-preset]').forEach(b=>{
  const [t,k]=phonePresets[b.dataset.phonePreset];b.disabled=mode!=='host';
  b.setAttribute('aria-pressed',String(v.settings.seconds===t&&v.settings.steps===k));
 });
}
const canvas=$('canvas'),ctx=canvas.getContext('2d');
function paint(target,lines=[]){
 const c=target.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,target.width,target.height);
 for(const s of lines){
  if(!s.p?.length)continue;
  c.strokeStyle=c.fillStyle=s.c;c.lineWidth=s.w*target.width;c.lineCap='round';c.lineJoin='round';
  const [x,y]=s.p[0];c.beginPath();
  if(s.p.length===1){c.arc(x*target.width,y*target.height,c.lineWidth/2,0,Math.PI*2);c.fill();continue}
  c.moveTo(x*target.width,y*target.height);for(const [a,b] of s.p.slice(1))c.lineTo(a*target.width,b*target.height);c.stroke();
 }
}
function picture(lines){
 const c=node('canvas');c.width=800;c.height=600;paint(c,lines);return c;
}
function point(e){
 const r=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];
}
function drawEnabled(){const v=current();return !!v&&v.phase==='play'&&!v.paused&&!v.submitted&&!pending&&v.deadline>(Date.now()+clockOffset)&&v.task?.kind==='draw'}
canvas.onpointerdown=e=>{
 if(!drawEnabled()||strokes.length>=150||drawing||strokes.reduce((n,s)=>n+s.p.length,0)>=1800)return;
 e.preventDefault();drawing=true;canvas.setPointerCapture(e.pointerId);
 strokes.push({c:eraser?'#ffffff':ink,w:Number($('width').value)/1000*(eraser?2:1),p:[point(e)]});markDraft();paint(canvas,strokes);
};
canvas.onpointermove=e=>{
 if(!drawing||!drawEnabled())return;e.preventDefault();
 const s=strokes.at(-1),count=strokes.reduce((n,x)=>n+x.p.length,0);if(count>=1800)return;
 s.p.push(point(e));markDraft();paint(canvas,strokes);
};
const endStroke=()=>drawing=false;
canvas.onpointerup=endStroke;canvas.onpointercancel=endStroke;canvas.onlostpointercapture=endStroke;
function palette(){
 $('palette').replaceChildren();
 Telephone.colors.forEach((c,i)=>{
  const b=node('button',null,'swatch');b.type='button';b.style.background=c;
  b.setAttribute('aria-label',['سرمه‌ای','بنفش','صورتی','سبز','آبی','نارنجی','سفید'][i]);b.setAttribute('aria-pressed',String(ink===c&&!eraser));
  b.onclick=()=>{ink=c;eraser=false;palette()};$('palette').append(b);
 });$('erase').setAttribute('aria-pressed',String(eraser));
}
$('erase').onclick=()=>{eraser=!eraser;palette()};
$('undo').onclick=()=>{if(drawEnabled()){strokes.pop();markDraft();paint(canvas,strokes)}};
$('clear').onclick=()=>{if(drawEnabled()&&confirm('بوم پاک شود؟')){strokes=[];markDraft();paint(canvas,strokes)}};
$('textInput').oninput=()=>{ $('charCount').textContent=fa($('textInput').value.length)+' / ۱۸۰';markDraft() };
$('textForm').onsubmit=e=>{e.preventDefault();submit()};
$('idea').onclick=()=>{
 const prompts=['گربه‌ای که دوچرخه می‌راند','پنگوئنی در بازار','هفت‌سین روی ماه','یک اژدها در آشپزخانه','مسافری با چمدان پر از انار'];
 const bank=typeof PersianWords!=='undefined'?PersianWords.words.filter(w=>w.level==='easy'&&w.classic):[];
 $('textInput').value=Math.random()<.5&&bank.length?bank[Math.floor(Math.random()*bank.length)].word:prompts[Math.floor(Math.random()*prompts.length)];
 $('textInput').oninput();
};
function submit(){
 const v=current();if(!v||v.phase!=='play'||v.paused||v.submitted||pending)return;
 const payload=v.task.kind==='draw'?{strokes:JSON.parse(JSON.stringify(strokes))}:{text:$('textInput').value.trim()};
 if(v.task.kind==='draw'?!strokes.length:!payload.text){toast('ابتدا پاسخ را وارد کنید.');return}
 if(mode==='host'){
  if(Telephone.submit(model,self,v.step,payload)){GameSound.play('correct');publish()}return;
 }
 if(!online){toast('ارتباط قطع است؛ پاسخ شما در صفحه باقی می‌ماند.');return}
 pending={type:'submit',run:v.run,step:v.step,payload};
 write('telephone-pending:'+params.get('room'),pending);sendPending();render();
}
function sendPending(){
 if(mode==='guest'&&online&&pending&&room?.send('host',pending))lastSent=Date.now();
}
$('submit').onclick=submit;
function renderPlay(v){
 const kind=v.task?.kind||'text',key=v.run+':'+v.step+':'+kind;
 if(key!==taskKey){
  if(draftStorageKey)remove(draftStorageKey);
  taskKey=key;strokes=[];drawing=false;eraser=false;draftSent=0;draftDirty=false;draftRevision=0;
  draftStorageKey='telephone-draft:'+((mode==='host'?read(HOST)?.id:params.get('room'))||'room')+':'+v.run+':'+v.step;
  const draft=read(draftStorageKey);
  $('textInput').value=draft?.text||'';strokes=Telephone.cleanDrawing(draft?.strokes)||[];
  $('textInput').oninput();paint(canvas,strokes);palette();
  const ref=$('reference');ref.replaceChildren();ref.hidden=!v.task?.previous;
  if(v.task?.previous){
   const prev=v.task.previous;ref.append(node('small',kind==='draw'?'این متن را نقاشی کنید':'این تصویر را حدس بزنید'));
   if(prev.kind==='text')ref.append(node('strong',prev.text));
   else if(prev.kind==='draw')ref.append(picture(prev.strokes));
   else ref.append(node('strong','پاسخ قبلی ثبت نشد؛ خلاق باشید!'));
  }
 }
 $('stepLabel').textContent='مرحله '+fa(v.step+1)+' از '+fa(v.totalSteps);
 $('taskTitle').textContent=kind==='draw'?'نقاشی کنید':v.step===0?'یک جمله بنویسید':'تصویر را توصیف کنید';
 $('taskBadge').textContent=kind==='draw'?'تصویر':'متن';
 $('waiting').hidden=!v.submitted;const hide=v.submitted;
 document.querySelector('.task-layout').hidden=hide;
 $('textForm').hidden=kind!=='text';$('drawArea').hidden=kind!=='draw';
 $('textLabel').textContent= v.step===0?'جمله یا ایده شما':'حدس شما';
 // Keep the label's textarea intact when updating its caption.
 if(!$('textInput'))throw Error('Missing input');
 $('textInput').disabled=v.paused||!!pending||v.deadline<=(Date.now()+clockOffset);
 $('submit').disabled=v.paused||!!pending||(mode==='guest'&&!online)||v.deadline+Telephone.GRACE<=(Date.now()+clockOffset);
 $('submit').textContent=pending?'در حال ارسال…':'ثبت و ارسال';
 $('hostPlay').hidden=mode!=='host';$('pause').textContent=v.paused?'ادامه زمان':'توقف زمان';
 $('progressList').replaceChildren();
 for(const p of v.players){
  const row=node('div',null,'progress-person'),done=v.doneIds?.includes(p.id);row.dataset.done=String(!!done);row.append(node('strong',p.name),node('small',done?'ثبت شد':p.connected?'در حال انجام':'قطع'));$('progressList').append(row);
 }
 $('progressText').textContent=fa(v.count)+' از '+fa(v.total)+' ثبت شده';
}
function renderReveal(v){
 if(!v||v.phase!=='reveal')return;
 $('revealControls').hidden=mode!=='host';$('albumPicker').hidden=!v.album;
 $('export').hidden=!v.album;
 $('export').textContent=mode==='host'?'ذخیره آلبوم':'ذخیره زنجیره';
 if(mode==='host'){
  options($('chainSelect'),Array.from({length:v.total},(_,i)=>[i,'زنجیره '+fa(i+1)]),v.reveal.chain);
  $('auto').textContent=v.reveal.playing?'توقف پخش':'پخش خودکار';$('unlockAlbum').hidden=!!v.album;
 }
 if(v.album){
  options($('localChain'),[[-1,'همراه میزبان'],...v.album.map((c,i)=>[i,'زنجیره '+fa(i+1)+' · '+nameOf(c.owner,v)])],browse);
  const sig=JSON.stringify([v.album,browse]);
  if(sig!==albumGridKey){
   albumGridKey=sig;const grid=$('albumGrid');grid.replaceChildren();
   v.album.forEach((c,i)=>{
    const b=node('button',null,'album-tile');b.type='button';b.setAttribute('aria-pressed',String(i===browse));
    b.append(node('span',fa(i+1),'album-number'),node('strong',nameOf(c.owner,v)),node('small',fa(c.steps)+' مرحله'));
    b.onclick=()=>browseChain(i);grid.append(b);
   });
  }
 }
 const length=albumData?.entries.length||0;
 $('localPlay').disabled=!length;$('localPrev').disabled=!length||localStep===0;
 $('localNext').disabled=!length||localStep===length-1;
 $('localPlay').textContent=localPlaying?'Ⅱ توقف':'▶ پخش داستان';
 $('localProgress').textContent=length?fa((localStep??length-1)+1)+' / '+fa(length):'';
 const allEntries=browse>=0?(albumData?.entries||[]):v.entries;
 const entries=browse>=0&&localStep!=null?allEntries.slice(0,localStep+1):allEntries;
 const chain=browse>=0?browse:v.reveal.chain,key=chain+':'+entries.length+':'+(browse>=0)+':'+!!albumData;
 $('revealLabel').textContent='زنجیره '+fa(chain+1)+' · آغازگر '+nameOf(browse>=0&&albumData?albumData.owner:v.owner,v);
 if(key===lastPath)return;lastPath=key;
 const path=$('path');path.replaceChildren();
 if(browse>=0&&!albumData){path.append(node('p','در حال دریافت زنجیره…'));return}
 entries.forEach((entry,i)=>{
  if(i)path.append(node('span','←','path-arrow'));
  const card=node('article',null,'reveal-card');card.dataset.kind=entry.kind;
  const kindLabel=entry.kind==='draw'?'نقاشی':entry.kind==='missing'?'بدون پاسخ':i===0?'ایده آغازین':'حدس';
  card.append(node('small',fa(i+1)+' · '+kindLabel+' · '+nameOf(entry.author,v)));
  if(entry.kind==='text')card.append(node('strong',entry.text));
  else if(entry.kind==='draw'){
   card.append(picture(entry.strokes));
   const b=node('button','▶ بازپخش نقاشی','replay-open');b.type='button';
   b.onclick=()=>ReplayUI.open(entry.strokes.map(s=>({color:s.c,width:s.w,points:s.p})),'بازپخش نقاشی');
   card.append(b);
  }
  else card.append(node('strong','بدون پاسخ'));
  path.append(card);
 });
 if(browse<0)path.lastElementChild?.scrollIntoView({block:'nearest',inline:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
function render(){
 const v=current();if(!v||!mode)return;
 $('landing').hidden=true;$('room').hidden=false;$('lobby').hidden=v.phase!=='lobby';
 $('play').hidden=v.phase!=='play';$('reveal').hidden=v.phase!=='reveal';
 $('chainProgress').hidden=v.phase!=='play';
 if(v.phase==='play'){
  $('chainProgressLabel').textContent='پیشرفت زنجیره · '+fa(v.step+1)+' از '+fa(v.totalSteps);
  $('chainProgressBar').max=v.totalSteps;$('chainProgressBar').value=v.step+1;
 }
 $('invite').hidden=mode!=='host';$('link').value=invite;
 $('phase').textContent=v.phase==='lobby'?'اتاق انتظار':v.phase==='play'?'زنجیره زنده':'آلبوم مشترک';
 $('title').textContent=v.phase==='lobby'?'آماده‌سازی اتاق':v.phase==='play'?'تلفن نقاشی':'نمایش داستان‌ها';
 $('presence').textContent=fa(v.players.filter(p=>p.connected).length)+' بازیکن آنلاین';
 if(v.phase==='lobby'){albumGridKey='';localStep=null;localPlaying=false;if(draftStorageKey)remove(draftStorageKey);draftStorageKey='';taskKey='';browse=-1;albumData=null;lastPath='';renderLobby(v)}
 if(v.phase==='play'){localStep=null;localPlaying=false;albumGridKey='';browse=-1;albumData=null;lastPath='';renderPlay(v)}
 if(v.phase==='reveal'){if(draftStorageKey)remove(draftStorageKey);draftStorageKey='';renderReveal(v)}
 updateClock();
}
$('syncRoom').onclick=()=>{
 if(!room?.mqtt?.ready||(mode==='guest'&&!online)){room?.reconnect?.();toast('در حال تلاش دوباره برای اتصال…');return}

 if(mode==='host'){publish();toast('وضعیت اتاق دوباره ارسال شد.')}
 else if(mode==='guest'){room?.send('host',{type:'sync'});toast('درخواست همگام‌سازی ارسال شد.')}
};
function updateClock(){
 const v=current();if(!v||!mode)return;
 const connected=mode==='host'?!!room?.mqtt?.ready:online&&!!room?.mqtt?.ready&&Date.now()-(room.lastHost||0)<Online.STABILITY.hostTimeout;
 $('connection').textContent=connected?'زنده و همگام':'در حال بازیابی ارتباط';
 $('syncRoom').textContent=connected?'همگام‌سازی':'تلاش دوباره';
 $('hostOffline').hidden=mode!=='host'||connected;
 $('connectionHelp').hidden=connected;
 $('connection').closest('.live-bar').dataset.state=connected?'live':'offline';
 const h=room?.health?.();$('linkHealth').textContent=h?(mode==='host'?fa(h.routes)+' مسیر فعال':h.rtt!=null?fa(h.rtt)+' ms · '+fa(h.routes)+' مسیر':fa(h.routes)+' مسیر فعال'):'';
 const play=v.phase==='play';$('clock').hidden=!play;$('timeBar').hidden=!play;
 if(!play){$('progressText').textContent=v.phase==='reveal'?'نمایش زنجیره‌ها':'اتاق انتظار';return}
 const ms=v.paused?v.remaining:Math.max(0,v.deadline-(Date.now()+clockOffset));
 const n=Math.ceil(ms/1000);
 $('textInput').disabled=v.paused||!!pending||n===0;
 $('clock').textContent=fa(n);
 $('taskBadge').textContent=n===0?'در حال ثبت خودکار':v.task?.kind==='draw'?'تصویر':'متن';$('clock').classList.toggle('urgent',n<=10);
 $('timeBar').style.setProperty('--remaining',Math.min(100,ms/(v.settings.seconds*10))+'%');
 if(n<=10&&n>0&&n!==lastSecond&&!v.paused)GameSound.play('tick',n);
 lastSecond=n;
 if(!connected&&mode==='guest')$('submit').disabled=true;
}
function tick(){
 const v=current();
 if(v?.phase==='reveal'&&localPlaying&&albumData&&Date.now()>=localNextAt){
  if(localStep<albumData.entries.length-1){localStep++;localNextAt=Date.now()+2200}else localPlaying=false;
  renderReveal(v);
 }
 if(v?.phase==='play'&&!v.paused){
  const remaining=v.deadline-(Date.now()+clockOffset);
  if(remaining<=0&&remaining>-Telephone.GRACE&&Date.now()-draftSent>800)flushDraft(true);
  else if(remaining>0)flushDraft();
 }
 if(mode==='host'&&model){
  if(model.phase==='play'&&Telephone.advance(model)){GameSound.play('turn');publish()}
  else if(model.phase==='reveal'&&model.reveal.playing&&Date.now()>=model.reveal.nextAt){
   Telephone.revealControl(model,'tick');GameSound.play('turn');publish();
  }
 }else if(mode==='guest'&&online){
  if(pending&&Date.now()-lastSent>1200)sendPending();
  if(Date.now()-lastSync>10000){lastSync=Date.now();room?.send('host',{type:'sync'});if(browse>=0&&!albumData)room?.send('host',{type:'album',index:browse})}
 }
 updateClock();
}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
$('export').onclick=()=>{
 const v=current();if(!v?.album)return;
 if(mode==='host'){downloadAlbum(model.chains);return}
 const index=browse>=0?browse:v.reveal.chain;
 if(browse===index&&albumData){downloadAlbum([albumData],index);return}
 exportIndex=index;
 if(!online||!room?.send('host',{type:'album',index})){exportIndex=-1;toast('برای ذخیره به اتصال نیاز دارید.')}
};
function downloadAlbum(chains,offset=0){
 if(!chains?.length)return;
 const v=current(),body=chains.map((c,i)=>'<section><h2>زنجیره '+fa(offset+i+1)+' · '+escapeHtml(nameOf(c.owner,v))+'</h2>'+c.entries.map((e,j)=>{
  let content=e.kind==='text'?'<p>'+escapeHtml(e.text)+'</p>':e.kind==='draw'?'<img alt="نقاشی" src="'+picture(e.strokes).toDataURL('image/png')+'">':'<p>بدون پاسخ</p>';
  return '<article><small>'+fa(j+1)+' · '+escapeHtml(nameOf(e.author,v))+'</small>'+content+'</article>';
 }).join('')+'</section>').join('');
 const html='<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>آلبوم تلفن نقاشی</title><style>body{font-family:Tahoma,Arial;max-width:900px;margin:auto;padding:16px;background:#f4f0ff;color:#282345}section{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0}h2{width:100%}article{background:white;border-radius:14px;padding:12px;flex:1 1 220px}img{width:100%}</style><h1>آلبوم تلفن نقاشی</h1>'+body+'</html>';
 const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),a=node('a');a.href=url;a.download='telephone-album.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function soundButton(){$('sound').textContent=GameSound.enabled?'🔊 صدا':'🔇 بی‌صدا';$('sound').setAttribute('aria-pressed',String(GameSound.enabled))}
$('sound').onclick=()=>{GameSound.setEnabled(!GameSound.enabled);soundButton();GameSound.play('turn')};
document.addEventListener('pointerdown',()=>GameSound.unlock(),{passive:true});
$('joinForm').hidden=!invited;$('hostForm').hidden=invited;
if(invited&&(!params.has('pub')||!params.has('verify'))){$('joinBtn').disabled=true;status('joinStatus','لینک معتبر نیست؛ لینک تازه بگیرید.',true)}
else if(invited){const saved=read('telephone-guest:'+params.get('room'));if(saved?.name){$('joinName').value=saved.name;$('joinForm').requestSubmit()}}
else recover();
palette();soundButton();setInterval(tick,250);

if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./sw.js?build='+encodeURIComponent(document.querySelector('meta[name=app-build]')?.content||'source'),{updateViaCache:'none'}).catch(()=>{});
