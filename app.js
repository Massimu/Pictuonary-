'use strict';
const $=id=>document.getElementById(id),bank=PersianWords.words;
const levels={easy:'آسان',medium:'متوسط',hard:'سخت',mixed:'ترکیبی'};
const colors=['#202b45','#e34c68','#2563eb','#078477','#e4931c','#ffffff'];
const teamColors=['#086f62','#d34e69','#3267bd','#a56813'];
const fa=n=>Number(n).toLocaleString('fa-IR');
let setupMode='local',mode=null,state=null,view=null,custom=[],room=null,self='host',invite='',revealed=false;
let lastDrawingSave=0;
let color=colors[0],eraser=false,drawing=false,points=[],lastFlush=0,flushTimer=0,backup=null,backupTimer=0,backupBusy=false,dirty=false,toastTimer=0;
const storageKey='pict-farsi-game';
function node(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function button(text,fn,cls='quiet'){const b=node('button',text,cls);b.type='button';b.onclick=fn;return b}
function toast(text){$('toast').textContent=text;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',3200)}
function chooseMode(m){
 setupMode=m;$('localMode').classList.toggle('selected',m==='local');$('onlineMode').classList.toggle('selected',m==='online');
 $('localMode').setAttribute('aria-pressed',String(m==='local'));$('onlineMode').setAttribute('aria-pressed',String(m==='online'));
 $('namesField').hidden=m!=='local';$('names').required=m==='local';$('hostField').hidden=m!=='online';$('hostName').required=m==='online';
 $('modeLabel').textContent=m==='local'?'یک دستگاه':'اتاق آنلاین';
 $('setupInfo').textContent=m==='local'?'گوشی را دست‌به‌دست کنید. اولین حدس درست امتیاز می‌گیرد.':'لینک خصوصی اتاق را به دوستان بدهید. اتصال از ntfy و WebRTC استفاده می‌کند و میزبان باید آنلاین بماند.';
 $('setup').querySelector('[type=submit]').textContent=m==='local'?'شروع بازی':'ساخت اتاق';
}
function categories(){
 const l=$('level').value,sel=$('category'),prev=sel.value;
 sel.replaceChildren(new Option('همه موضوع‌ها','all'));
 const cats=[...new Set(bank.filter(w=>l==='mixed'||w.level===l).map(w=>w.category))];
 for(const c of cats)sel.add(new Option(c,c));sel.add(new Option('واژه‌های دلخواه','دلخواه'));
 if([...sel.options].some(o=>o.value===prev))sel.value=prev;
}
$('localMode').onclick=()=>chooseMode('local');$('onlineMode').onclick=()=>chooseMode('online');$('level').onchange=categories;
$('helpBtn').onclick=()=>$('helpDialog').showModal();$('backupBtn').onclick=()=>$('backupDialog').showModal();
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
function persist(){
 if(!state||mode==='guest')return;
 try{localStorage.setItem(storageKey,JSON.stringify({state,custom,savedAt:Date.now()}))}catch{toast('فضای ذخیره دستگاه کافی نیست')}
 if(backup){dirty=true;queueBackup()}
}
function queueBackup(){
 clearTimeout(backupTimer);if(!backup||!dirty)return;
 // Coalesce changes and avoid creating a commit for every pen movement.
 backupTimer=setTimeout(runBackup,Math.max(1500,90000-(Date.now()-backup.last)));
}
async function runBackup(){
 if(!backup||!dirty||!state||backupBusy)return;
 const b=backup;backupBusy=true;dirty=false;
 try{await b.write(JSON.parse(JSON.stringify({state,custom,savedAt:Date.now()})));$('backupStatus').textContent='پشتیبان رمزگذاری‌شده در GitHub ذخیره شد.'}
 catch(e){dirty=true;$('backupStatus').textContent=e.message;toast(e.message)}
 finally{backupBusy=false;if(dirty&&backup===b){clearTimeout(backupTimer);backupTimer=setTimeout(runBackup,120000)}}
}
function validSaved(x){
 const s=x?.state;return s?.schema===1&&Array.isArray(s.players)&&s.players.length>=2&&s.players.length<=8&&
  Array.isArray(s.scores)&&s.settings&&Array.isArray(s.used)&&Array.isArray(s.strokes)&&Array.isArray(x.custom);
}
function resumeData(x){
 if(!validSaved(x))throw Error('ذخیره معتبر نیست');
 closeRoom();mode='local';state=x.state;custom=x.custom;self='host';
 state.players.forEach(p=>p.connected=true);
 if(state.phase==='drawing'){state.remaining=Math.max(0,Math.ceil((state.deadline-(x.savedAt||Date.now()))/1000));state.phase='paused';state.deadline=null}
 revealed=false;persist();render();
}
function closeRoom(){room?.close();room=null;invite='';}
function reset(){
 closeRoom();mode=null;state=null;view=null;self='host';custom=[];revealed=false;drawing=false;points=[];clearTimeout(flushTimer);
 $('gameArea').hidden=true;$('home').hidden=false;if(location.hash){location.hash='';location.reload();return}showResume();window.scrollTo(0,0);
}
function showResume(){let saved=null;try{saved=JSON.parse(localStorage.getItem(storageKey))}catch{}$('resumeBox').hidden=!validSaved(saved)||!!location.hash}
$('resume').onclick=()=>{try{resumeData(JSON.parse(localStorage.getItem(storageKey)))}catch(e){toast(e.message)}};
$('discard').onclick=()=>{if(confirm('ذخیره روی این دستگاه حذف شود؟')){localStorage.removeItem(storageKey);showResume()}};
function player(id){return state?.players.find(p=>p.id===id)}
function activeView(){
 if(mode==='guest')return view;
 if(!state)return null;
 const v=Game.view(state,mode==='local'?'':self);
 if(mode==='local'&&state.phase==='reveal'&&revealed)v.word=state.word;
 return v;
}
function broadcast(){
 if(mode!=='host'||!room||!state)return;
 for(const p of state.players)if(p.id!=='host'&&p.connected)room.send(p.id,{type:'view',value:Game.view(state,p.id)});
}
function changed(){if(mode!=='guest'){persist();broadcast()}render()}
function settings(){
 return {level:$('level').value,category:$('category').value,rounds:Number($('rounds').value),seconds:Number($('seconds').value),teams:Number($('teams').value)};
}
function customWords(){
 return [...new Set($('custom').value.split(/\n/).map(x=>x.trim().slice(0,100)).filter(Boolean))].slice(0,200).map(word=>({word,level:$('customLevel').value,category:'دلخواه'}));
}
$('setup').onsubmit=async e=>{
 e.preventDefault();const st=settings();custom=customWords();
 let names=setupMode==='local'?$('names').value.split(/\n/).map(x=>x.trim().slice(0,24)).filter(Boolean):[$('hostName').value.trim().slice(0,24)];
 if(names.length>(8)||names.length<(setupMode==='local'?2:1)||new Set(names.map(Game.normalize)).size!==names.length||names.some(x=>!x)){toast('نام‌های متفاوت و معتبر وارد کنید');return}
 if(st.category==='دلخواه'&&!custom.length){toast('ابتدا واژه‌های دلخواه را وارد کنید');return}
 if(setupMode==='online'&&!confirm('برای اتاق آنلاین، پیام‌های اتصال رمزگذاری‌شده به ntfy و اطلاعات اتصال شبکه به سرویس STUN گوگل ارسال می‌شود. ادامه؟'))return;
 closeRoom();mode=setupMode==='local'?'local':'host';self='host';
 state=Game.create(names.map((name,i)=>({name,id:i?'p'+i:'host'})),st);
 if(mode==='local'){Game.begin(state,[...bank,...custom]);revealed=false;changed()}
 else{
  const roomId=Online.token(18),secret=Online.token(32);
  invite=new URL(location.href);invite.hash=new URLSearchParams({room:roomId,key:secret}).toString();invite=invite.href;
  try{room=new Online.Room({room:roomId,secret,id:'host',host:true,onData:receiveHost,onStatus:toast});
   room.onPeerClose=id=>{const p=player(id);if(p){p.connected=false;if(state.phase==='drawing'&&state.drawer===id)Game.pause(state);changed()}};
   await room.connect();changed();
  }catch(err){toast(err.message);reset()}
 }
};
function receiveHost(id,msg){
 if(mode!=='host'||!msg||typeof msg!=='object')return;
 if(msg.type==='join'){
  const name=String(msg.name||'').trim().slice(0,24);if(!name)return;
  let p=player(id);
  if(p){p.connected=true}
  else{
   if(state.phase!=='lobby'||state.players.length>=8||state.players.some(x=>Game.normalize(x.name)===Game.normalize(name))){
    room.send(id,{type:'error',text:'اتاق پر است، بازی شروع شده یا نام تکراری است.'});return;
   }
   p={id,name,team:state.players.length%state.settings.teams,connected:true};state.players.push(p);
  }
  changed();return;
 }
 if(!player(id)?.connected)return;
 if(msg.type==='draw'){if(Game.drawOp(state,id,msg.op)){sendDraw(msg.op);if(msg.op.kind!=='points'||Date.now()-lastDrawingSave>1000){lastDrawingSave=Date.now();persist()}}return}
 if(msg.type==='guess'){const ok=Game.guess(state,id,String(msg.text||'').slice(0,120));
  if(ok){changed()}else room.send(id,{type:'feedback',text:'حدس درست نبود یا زمان تمام شده است.'});return}
 if(msg.type==='ready'&&state.phase==='reveal'&&state.drawer===id){Game.start(state);changed()}
}
function receiveGuest(id,msg){
 if(mode!=='guest'||!msg||typeof msg!=='object')return;
 if(msg.type==='view'){view=msg.value;render()}
 else if(msg.type==='draw'&&view){Game.drawOp(view,view.drawer,msg.op);paint()}
 else if(msg.type==='feedback')$('guessFeedback').textContent=msg.text;
 else if(msg.type==='error')toast(msg.text);
}
function sendDraw(op){
 if(mode==='host')for(const p of state.players)if(p.id!=='host'&&p.connected)room?.send(p.id,{type:'draw',op});
 paint();
}
const params=new URLSearchParams(location.hash.slice(1));
if(params.has('room')&&params.has('key')){
 $('setup').hidden=true;document.querySelector('.mode-grid').hidden=true;document.querySelector('.section-title').hidden=true;$('joinForm').hidden=false;
}
$('joinForm').onsubmit=async e=>{
 e.preventDefault();const name=$('joinName').value.trim();if(!name)return;
 if(!confirm('پیام‌های اتصال رمزگذاری‌شده از ntfy عبور می‌کنند و اتصال شبکه از STUN گوگل استفاده می‌کند. ادامه؟'))return;
 const roomId=params.get('room'),secret=params.get('key');mode='guest';
 const idKey='pict-guest:'+roomId;try{self=sessionStorage.getItem(idKey)||Online.token(18);sessionStorage.setItem(idKey,self)}catch{self=Online.token(18)}
 try{
  room=new Online.Room({room:roomId,secret,id:self,host:false,onData:receiveGuest,onStatus:toast,onJoin:()=>room.send('host',{type:'join',name})});
  await room.connect();view=null;$('home').hidden=true;$('gameArea').hidden=false;$('roundTitle').textContent='در انتظار میزبان';$('phaseLabel').textContent='اتصال آنلاین';
  $('wordBox').textContent='در حال برقراری ارتباط…';$('tools').hidden=true;$('guessForm').hidden=true;
 }catch(err){toast(err.message);reset()}
};
function cmd(type,extra={}){
 if(mode==='guest'){room?.send('host',{type,...extra});return}
 if(!state)return;
 if(type==='draw'){if(Game.drawOp(state,mode==='local'?state.drawer:self,extra.op)){sendDraw(extra.op);if(extra.op.kind!=='points'||Date.now()-lastDrawingSave>1000){lastDrawingSave=Date.now();persist()}}return}
 if(type==='guess'){
  const id=mode==='local'?extra.id:self;if(Game.guess(state,id,extra.text)){changed()}else $('guessFeedback').textContent='حدس درست نبود یا زمان تمام شده است.';return
 }
 if(type==='ready'&&state.phase==='reveal'){Game.start(state);changed()}
}
function nextRound(){
 revealed=false;
 if(state.phase==='result'){
  if(state.round>=state.settings.rounds){state.phase='finished';changed();return}
 }
 Game.begin(state,[...bank,...custom]);changed();
}
function controls(){
 const el=$('controls');el.replaceChildren();if(mode==='guest')return;
 const add=(t,f,c)=>el.append(button(t,f,c));
 if(state.phase==='lobby'){
  el.append(node('h2','اتاق آماده است'),node('p','وقتی همه پیوستند بازی را شروع کنید.','muted'));
  const b=button('شروع دور اول',nextRound,'primary');b.disabled=state.players.filter(p=>p.connected).length<2;el.append(b);
 }else if(state.phase==='reveal'&&mode==='host'){
  el.append(node('h2','آماده‌سازی'),node('p','نقاش کلمه را می‌بیند و شروع را می‌زند.','muted'));
  if(state.drawer==='host')add('شروع دور',()=>cmd('ready'),'primary');
  add('رد کردن دور',()=>{Game.end(state,'skip');changed()});
 }else if(state.phase==='drawing'||state.phase==='paused'){
  el.append(node('h2','کنترل میزبان'));
  add(state.phase==='paused'?'ادامه زمان':'توقف زمان',()=>{Game.pause(state);changed()},'primary');
  add('پایان دور بدون امتیاز',()=>{Game.end(state,'skip');changed()});
  const select=node('select');select.setAttribute('aria-label','بازیکن برنده');
  for(const p of state.players.filter(p=>p.id!==state.drawer))select.add(new Option(p.name,p.id));
  el.append(select,button('امتیاز به حدس‌زن',()=>{if(select.value){Game.end(state,'manual',select.value);changed()}}));
 }else if(state.phase==='result')add(state.round>=state.settings.rounds?'نتیجه نهایی':'دور بعد',nextRound,'primary');
 else if(state.phase==='finished')add('بازی تازه',()=>{if(confirm('بازی تازه ساخته شود؟')){localStorage.removeItem(storageKey);reset()}},'primary');
 if(mode==='host'&&state.phase==='lobby')for(const p of state.players.filter(p=>p.id!=='host'&&!p.connected)){
  add('حذف '+p.name,()=>{state.players=state.players.filter(x=>x.id!==p.id);changed()});
 }
}
function render(){
 const v=activeView();if(!v)return;view=v;
 $('home').hidden=true;$('gameArea').hidden=false;$('inviteBox').hidden=mode!=='host'||v.phase!=='lobby';
 $('inviteLink').value=invite;
 const drawer=v.players.find(p=>p.id===v.drawer),phase=v.phase;
 const phaseNames={lobby:'اتاق بازی',reveal:'آماده‌سازی',drawing:'نقاشی و حدس',paused:'توقف',result:'نتیجه دور',finished:'پایان بازی'};
 $('phaseLabel').textContent=phaseNames[phase]||'بازی';$('roundTitle').textContent=phase==='lobby'?'انتظار بازیکنان':phase==='finished'?'نتیجه نهایی':'دور '+fa(v.round)+' از '+fa(v.settings.rounds);
 const w=$('wordBox');w.replaceChildren();
 if(phase==='lobby')w.append(node('strong','دوستان را دعوت کنید'),node('span','میزبان پس از پیوستن بازیکنان بازی را شروع می‌کند.'));
 else if(phase==='reveal'){
  if(mode==='local'){
   w.append(node('span',revealed?'کلمه فقط برای نقاش':'گوشی را به '+(drawer?.name||'نقاش')+' بدهید'));
   if(revealed)w.append(node('strong',v.word.word),node('span',levels[v.word.level]+' · '+v.word.category),button('پنهان کن و شروع کن',()=>{revealed=false;Game.start(state);changed()},'primary'));
   else w.append(button('نمایش کلمه به نقاش',()=>{revealed=true;render()},'primary'));
  }else if(v.word)w.append(node('span','کلمه شما برای نقاشی'),node('strong',v.word.word),node('span',levels[v.word.level]+' · '+v.word.category),button('شروع دور',()=>cmd('ready'),'primary'));
  else w.append(node('strong','نقاش '+(drawer?.name||'')+' آماده می‌شود'));
 }else if(phase==='drawing'||phase==='paused'){
  w.append(node('strong',phase==='paused'?'زمان متوقف شده':'نقاش این دور '+(drawer?.name||'')));
  if(mode!=='local'&&v.word)w.append(node('span','کلمه شما · '+v.word.word));
  else w.append(node('span','سطح '+levels[v.clue?.level]+' · '+(v.clue?.category||''),'muted'));
 }else if(phase==='result'){
  const winner=v.players.find(p=>p.id===v.result?.winner);
  w.append(node('span',winner?'حدس درست از '+winner.name:'پایان دور'),node('strong',v.result?.word||''));
 }else if(phase==='finished'){
  const max=Math.max(...v.scores),wins=v.scores.map((n,i)=>n===max?'تیم '+fa(i+1):null).filter(Boolean);
  w.append(node('strong','برنده: '+wins.join(' و ')),node('span','امتیاز نهایی '+fa(max)));
 }
 const canDraw=phase==='drawing'&&(mode==='local'||v.drawer===self);
 $('board').classList.toggle('drawable',canDraw);$('tools').hidden=!canDraw;
 $('boardHint').hidden=phase!=='lobby'&&phase!=='reveal'&&v.strokes.length>0;
 $('boardHint').textContent=phase==='drawing'?'اینجا نقاشی کنید':'بوم نقاشی';
 const canGuess=phase==='drawing'&&(mode==='local'||self!==v.drawer);
 $('guessForm').hidden=!canGuess;
 let selector=$('guessPlayer');
 if(mode==='local'&&canGuess){
  if(!selector){const label=node('label','حدس‌زن');selector=node('select');selector.id='guessPlayer';label.id='guessPlayerLabel';label.append(selector);$('guessForm').prepend(label)}
  const old=selector.value;selector.replaceChildren();
  for(const p of v.players.filter(p=>p.id!==v.drawer))selector.add(new Option(p.name,p.id));
  if([...selector.options].some(o=>o.value===old))selector.value=old;
 }else $('guessPlayerLabel')?.remove();
 $('scores').replaceChildren();
 v.scores.forEach((s,i)=>{const r=node('div',null,'score-row'),label=node('span','تیم '+fa(i+1)),dot=node('i',null,'team-dot');dot.style.background=teamColors[i];label.prepend(dot);r.append(label,node('strong',fa(s),'score-num'));$('scores').append(r)});
 $('players').replaceChildren();
 for(const p of v.players){const r=node('div',null,'player-row');r.append(node('strong',p.name+(p.id===v.drawer?' ✎':'')),node('small','تیم '+fa(p.team+1)+(p.connected?'':' · قطع'),'muted'));$('players').append(r)}
 controls();paint();updateTimer();
}
function updateTimer(){
 const v=mode==='guest'?view:state;if(!v)return;
 const n=v.phase==='drawing'?Math.max(0,Math.ceil((v.deadline-Date.now())/1000)):v.phase==='paused'?v.remaining:v.settings.seconds;
 $('timer').textContent=fa(n);$('timer').classList.toggle('urgent',n<=10&&v.phase==='drawing');
 if(mode!=='guest'&&v.phase==='drawing'&&n===0){Game.end(state,'timeout');changed()}
}
$('guessForm').onsubmit=e=>{
 e.preventDefault();const text=$('guess').value.trim();if(!text)return;
 cmd('guess',{text,id:$('guessPlayer')?.value});$('guess').value='';
};
$('leave').onclick=()=>{if(confirm('از بازی خارج شوید؟ ذخیره میزبان روی این دستگاه باقی می‌ماند.'))reset()};
$('copyInvite').onclick=async()=>{try{await navigator.clipboard.writeText(invite);toast('لینک کپی شد')}catch{$('inviteLink').select();toast('لینک را کپی کنید')}};
const canvas=$('board'),ctx=canvas.getContext('2d');
function paint(){
 const strokes=(mode==='guest'?view:state)?.strokes||[];
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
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
function canDrawNow(){const v=mode==='guest'?view:state;return v?.phase==='drawing'&&(mode==='local'||v.drawer===self)}
function position(e){
 const r=canvas.getBoundingClientRect();
 return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];
}
function flush(){
 clearTimeout(flushTimer);flushTimer=0;
 while(points.length)cmd('draw',{op:{kind:'points',points:points.splice(0,30)}});
 lastFlush=Date.now();
}
canvas.onpointerdown=e=>{
 if(!canDrawNow()||drawing)return;e.preventDefault();drawing=true;points=[];canvas.setPointerCapture(e.pointerId);
 cmd('draw',{op:{kind:'begin',point:position(e),color:eraser?'#ffffff':color,width:Number($('penWidth').value)/1000*(eraser?3:1)}});
};
canvas.onpointermove=e=>{
 if(!drawing||!canDrawNow())return;e.preventDefault();points.push(position(e));
 if(points.length>=30||Date.now()-lastFlush>=32)flush();else if(!flushTimer)flushTimer=setTimeout(flush,32);
};
function finishStroke(){if(!drawing)return;drawing=false;flush();persist()}
canvas.onpointerup=finishStroke;canvas.onpointercancel=finishStroke;canvas.onlostpointercapture=finishStroke;
function palette(){
 $('palette').replaceChildren();
 colors.forEach((c,i)=>{
  const b=button('',()=>{color=c;eraser=false;palette()},'swatch');
  b.style.background=c;b.setAttribute('aria-label',['سرمه‌ای','صورتی','آبی','سبز','نارنجی','سفید'][i]);
  b.setAttribute('aria-pressed',String(color===c&&!eraser));$('palette').append(b);
 });
 $('eraser').setAttribute('aria-pressed',String(eraser));
}
$('eraser').onclick=()=>{eraser=!eraser;palette()};
$('undo').onclick=()=>{if(canDrawNow())cmd('draw',{op:{kind:'undo'}})};
$('clear').onclick=()=>{if(canDrawNow()&&confirm('بوم پاک شود؟'))cmd('draw',{op:{kind:'clear'}})};
function backupFromForm(){
 return new GameBackup.Backup($('backupRepo').value,$('backupToken').value,$('backupPass').value);
}
function clearBackupFields(){$('backupToken').value='';$('backupPass').value=''}
$('backupForm').onsubmit=async e=>{
 e.preventDefault();const status=$('backupStatus');status.textContent='در حال بررسی مخزن…';
 try{
  const b=backupFromForm(),existing=await b.read();
  if(existing&&!confirm('پشتیبان قبلی وجود دارد. با فعال‌سازی، بازی فعلی جای آن را می‌گیرد. ادامه؟')){status.textContent='اتصال لغو شد.';return}
  backup=b;clearBackupFields();dirty=!!state;status.textContent='پشتیبان خودکار فعال است تا زمانی که صفحه باز باشد.';queueBackup();
 }catch(err){status.textContent=err.message}
};
$('restoreGit').onclick=async()=>{
 const form=$('backupForm'),status=$('backupStatus');if(!form.reportValidity())return;
 status.textContent='در حال بازیابی…';
 try{
  const b=backupFromForm(),data=await b.read();if(!data)throw Error('پشتیبان پیدا نشد');
  if(!validSaved(data))throw Error('ذخیره معتبر نیست');
  if(!confirm('بازی فعلی دستگاه با پشتیبان جایگزین شود؟')){status.textContent='بازیابی لغو شد.';return}
  backup=null;dirty=false;resumeData(data);backup=b;clearBackupFields();status.textContent='بازیابی انجام شد؛ پشتیبان خودکار فعال است.';toast('بازیابی انجام شد');$('backupDialog').close();
 }catch(err){status.textContent=err.message}
};
$('backupOff').onclick=()=>{backup=null;dirty=false;clearTimeout(backupTimer);clearBackupFields();$('backupStatus').textContent='پشتیبان خودکار قطع شد.'};
categories();chooseMode('local');palette();showResume();
setInterval(updateTimer,200);
if('serviceWorker' in navigator&&isSecureContext)navigator.serviceWorker.register('./sw.js').catch(()=>{});
