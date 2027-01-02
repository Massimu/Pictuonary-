/* Authoritative rules for the private drawing-telephone game. */
(function(root){
'use strict';
const colors=['#252243','#6548c7','#e05275','#218e81','#3476cf','#e59a25','#ffffff'];
const GRACE=4000;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
function create(id,name){
 return {schema:1,phase:'lobby',players:[{id,name:name.trim().slice(0,24),connected:true}],
  run:0,drafts:{},settings:{seconds:90,steps:0},order:[],chains:[],step:0,deadline:0,paused:false,remaining:0,advanceAt:0,
  reveal:{chain:0,step:0,playing:false,nextAt:0,complete:false,unlocked:false}};
}
function join(s,id,name,auth){
 name=String(name||'').trim().slice(0,24);
 if(s.phase!=='lobby'||s.players.length>=16||!name||s.players.some(p=>p.id===id||p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return false;
 s.players.push({id,name,auth,connected:true});return true;
}
function configure(s,seconds,steps){
 if(s.phase!=='lobby')return false;
 const count=Number(steps)||0;
 if(!Number.isSafeInteger(count)||count<0)return false;
 s.settings={seconds:clamp(Math.trunc(seconds),30,300),steps:count===0?0:Math.max(2,count)};return true;
}
function start(s,now=Date.now()){
 if(s.phase!=='lobby')return false;
 const ids=s.players.filter(p=>p.connected).map(p=>p.id);if(ids.length<2)return false;
 const steps=s.settings.steps?Math.max(2,s.settings.steps):Math.max(3,ids.length);
 s.run=(s.run||0)+1;s.drafts={};s.order=ids;s.totalSteps=steps;s.chains=ids.map(owner=>({owner,entries:[]}));
 s.phase='play';s.step=0;s.deadline=now+s.settings.seconds*1000;s.paused=false;s.advanceAt=0;return true;
}
function author(s,chain,step){return s.order[(chain+step)%s.order.length]}
function chainFor(s,id,step=s.step){
 const pos=s.order.indexOf(id);return pos<0?-1:((pos-step)%s.order.length+s.order.length)%s.order.length;
}
function cleanDrawing(input){
 if(!Array.isArray(input))return null;
 let count=0;const out=[];
 for(const stroke of input.slice(0,150)){
  if(!stroke||!Array.isArray(stroke.p)||!stroke.p.length)continue;
  const p=[];
  for(const point of stroke.p){
   if(count>=1800)break;
   if(!Array.isArray(point)||point.length!==2||!point.every(n=>Number.isFinite(n)&&n>=0&&n<=1))continue;
   p.push(point.map(n=>Math.round(n*1000)/1000));count++;
  }
  if(p.length)out.push({c:colors.includes(stroke.c)?stroke.c:colors[0],w:clamp(stroke.w,.002,.04),p});
 }
 return out.length?out:null;
}
function submit(s,id,step,payload,now=Date.now()){
 if(s.phase!=='play'||s.paused||step!==s.step||now>=s.deadline+GRACE)return false;
 const chain=chainFor(s,id),c=s.chains[chain];
 if(!c||author(s,chain,step)!==id||c.entries[step])return false;
 const kind=step%2?'draw':'text';let value;
 if(kind==='text'){value=String(payload?.text||'').trim().slice(0,180);if(!value)return false}
 else {value=cleanDrawing(payload?.strokes);if(!value)return false}
 c.entries[step]={kind,author:id,...(kind==='text'?{text:value}:{strokes:value})};
 if(s.chains.every(x=>x.entries[step]))s.advanceAt=now+1200;
 return true;
}
// Drafts are private to the host. A newer revision replaces the previous one.
function setDraft(s,id,run,step,payload,revision,now=Date.now()){
 if(s.phase!=='play'||s.paused||run!==(s.run||0)||step!==s.step||now>=s.deadline+GRACE||!s.order.includes(id))return false;
 const c=s.chains[chainFor(s,id)];if(!c||c.entries[step])return false;
 s.drafts=s.drafts||{};if(!Number.isSafeInteger(revision)||revision<0||revision<=(s.drafts[id]?.revision??-1))return false;
 const value=step%2?cleanDrawing(payload?.strokes):String(payload?.text||'').trim().slice(0,180);
 s.drafts[id]={revision,payload:step%2?{strokes:value}:{text:value}};return true;
}
function advance(s,now=Date.now(),force=false){
 if(s.phase!=='play'||(s.paused&&!force))return false;
 if(force)s.paused=false;
 if(!force&&now<s.deadline+GRACE&&(!s.advanceAt||now<s.advanceAt))return false;
 // At timeout or host skip, confirm the most recent received draft for each player.
 for(const id of s.order){
  const draft=s.drafts?.[id];if(draft)submit(s,id,s.step,draft.payload,Math.min(now,s.deadline-1));
 }
 s.drafts={};
 for(let c=0;c<s.chains.length;c++)if(!s.chains[c].entries[s.step])
  s.chains[c].entries[s.step]={kind:'missing',author:author(s,c,s.step)};
 if(s.step+1>=s.totalSteps){
  s.phase='reveal';s.reveal={chain:0,step:0,playing:false,nextAt:0,complete:false};s.deadline=0;
 }else{s.step++;s.deadline=now+s.settings.seconds*1000}
 s.advanceAt=0;return true;
}
// End a long chain early, preserving the current drafts and all completed entries.
function finish(s,now=Date.now()){
 if(s.phase!=='play')return false;
 const step=s.step;
 if(!advance(s,now,true))return false;
 if(s.phase==='play'){
  s.step=step;s.totalSteps=step+1;s.phase='reveal';s.deadline=0;
  s.reveal={chain:0,step:0,playing:false,nextAt:0,complete:false};
 }
 return true;
}
function pause(s,now=Date.now()){
 if(s.phase!=='play')return false;
 if(s.paused){s.deadline=now+s.remaining;s.paused=false;if(s.chains.every(c=>c.entries[s.step]))s.advanceAt=now+1200}
 else{s.remaining=Math.max(0,s.deadline-now);s.paused=true;s.advanceAt=0}
 return true;
}
function revealControl(s,action,now=Date.now()){
 if(s.phase!=='reveal')return false;
 const r=s.reveal,last=s.totalSteps-1;
 if(action==='play'){if(r.complete){r.chain=0;r.step=0}r.playing=true;r.complete=false;r.nextAt=now+2500}
 else if(action==='unlock'){r.playing=false;r.step=last;r.complete=true;r.unlocked=true}
 else if(action==='pause'){r.playing=false}
 else if(action==='next'){r.playing=false;if(r.step<last)r.step++;else if(r.chain+1<s.chains.length){r.chain++;r.step=0}else {r.complete=true;r.unlocked=true}}
 else if(action==='prev'){r.playing=false;r.complete=false;if(r.step>0)r.step--;else if(r.chain>0){r.chain--;r.step=last}}
 else if(action==='tick'&&r.playing&&now>=r.nextAt){
  revealControl(s,'next',now);if(!r.complete){r.playing=true;r.nextAt=now+2500}
 }else return false;
 return true;
}
function selectChain(s,index){
 if(s.phase!=='reveal'||!Number.isInteger(index)||index<0||index>=s.chains.length)return false;
 s.reveal={chain:index,step:0,playing:false,nextAt:0,complete:false,unlocked:!!s.reveal.unlocked};return true;
}
function view(s,id){
 const base={phase:s.phase,players:s.players.map(({auth,...p})=>p),settings:{...s.settings},
  run:s.run||0,step:s.step,totalSteps:s.totalSteps||0,deadline:s.deadline,paused:s.paused,remaining:s.remaining,
  submitted:s.chains.some(c=>c.entries[s.step]?.author===id),count:s.chains.filter(c=>c.entries[s.step]).length,
  total:s.chains.length};
 if(s.phase==='play'){
  base.doneIds=s.chains.map(c=>c.entries[s.step]?.author).filter(Boolean);
  const c=chainFor(s,id);
  if(c>=0){base.task={kind:s.step%2?'draw':'text',previous:s.step?s.chains[c].entries[s.step-1]:null}}
 }else if(s.phase==='reveal'){
  base.reveal={...s.reveal};base.owner=s.chains[s.reveal.chain]?.owner;
  base.entries=s.chains[s.reveal.chain]?.entries.slice(0,s.reveal.step+1)||[];
  if(s.reveal.unlocked||s.reveal.complete)base.album=s.chains.map(c=>({owner:c.owner,steps:c.entries.length}));
 }
 return base;
}
function lobby(s){
 if(s.phase!=='reveal')return false;
 s.phase='lobby';s.drafts={};s.order=[];s.chains=[];s.step=0;s.totalSteps=0;s.paused=false;s.deadline=0;s.advanceAt=0;return true;
}
function albumChain(s,i){return s.phase==='reveal'&&(s.reveal.unlocked||s.reveal.complete)&&Number.isInteger(i)&&i>=0&&i<s.chains.length?s.chains[i]:null}
const api={GRACE,setDraft,albumChain,colors,create,join,configure,start,author,chainFor,cleanDrawing,submit,advance,finish,pause,revealControl,selectChain,view,lobby};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Telephone=api;
})(globalThis);
