(function(root){
'use strict';
const levels=['easy','medium','hard'],points={easy:1,medium:2,hard:3};
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ي|ى/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f]/g,'').replace(/[\u200c\u200d\u200e\u200f]/g,' ').replace(/[\p{P}\p{S}]/gu,' ').replace(/\s+/g,' ').trim();
const clamp=(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0));
function pick(bank,level,category,used,random=Math.random){
 let candidates=bank.filter(w=>w.level===level&&(!category||category==='all'||w.category===category)&&!used.includes(normalize(w.word)));
 if(!candidates.length)return null;
 return candidates[Math.min(candidates.length-1,Math.floor(random()*candidates.length))];
}
function create(players,settings){
 return {schema:1,players:players.map((p,i)=>({id:p.id||'p'+i,name:String(p.name).trim().slice(0,24),team:i%settings.teams,connected:true})),
 settings:{rounds:settings.rounds,seconds:settings.seconds,level:settings.level,teams:settings.teams,category:settings.category||'all'},
 scores:Array(settings.teams).fill(0),phase:'lobby',round:0,lastDrawerIndex:-1,drawer:null,word:null,used:[],strokes:[],deadline:null,remaining:settings.seconds,result:null,log:[]};
}
function begin(s,bank,random=Math.random,now=Date.now()){
 if(s.round>=s.settings.rounds||s.players.filter(p=>p.connected).length<2){s.phase='finished';return false}
 if(s.round===0){s.settings.teams=Math.min(s.settings.teams,s.players.filter(p=>p.connected).length);s.scores=Array(s.settings.teams).fill(0);s.players.forEach((p,i)=>p.team=i%s.settings.teams)}
 const order=s.settings.level==='mixed'?Array.from({length:3},(_,i)=>levels[(s.round+i)%3]):[s.settings.level];
 let w=null;
 for(const level of order){w=pick(bank,level,s.settings.category,s.used,random);if(w)break}
 if(!w){s.phase='finished';s.result={reason:'words'};return false}
 let index=s.lastDrawerIndex??-1;do{index=(index+1)%s.players.length}while(!s.players[index].connected);
 s.lastDrawerIndex=index;s.drawer=s.players[index].id;s.round++;s.word=w;s.used.push(normalize(w.word));
 s.strokes=[];s.phase='reveal';s.deadline=null;s.remaining=s.settings.seconds;s.result=null;return true;
}
function start(s,now=Date.now()){if(s.phase!=='reveal')return false;s.phase='drawing';s.deadline=now+s.settings.seconds*1000;return true}
function end(s,reason,winner=null){
 if(!['drawing','reveal','paused'].includes(s.phase))return false;
 const p=s.players.find(x=>x.id===winner);
 if(p&&p.id!==s.drawer)s.scores[p.team]+=points[s.word.level]||1;
 s.result={reason,winner:p?.id||null,word:s.word?.word||''};s.phase='result';s.deadline=null;
 s.log.push({round:s.round,drawer:s.drawer,...s.result});return true;
}
function guess(s,id,value,now=Date.now()){
 if(s.phase!=='drawing'||now>=s.deadline||id===s.drawer||!s.players.some(p=>p.id===id&&p.connected))return false;
 if(normalize(value)!==normalize(s.word.word))return false;
 return end(s,'correct',id);
}
function pause(s,now=Date.now()){
 if(s.phase==='drawing'){s.remaining=Math.max(0,Math.ceil((s.deadline-now)/1000));s.phase='paused';s.deadline=null;return true}
 if(s.phase==='paused'){s.phase='drawing';s.deadline=now+s.remaining*1000;return true}return false;
}
// Views deliberately omit the secret from every player except the current artist.
// The host owns the authoritative state and can inspect it.
function view(s,id){
 const {word,used,...rest}=s;
 return {...rest,word:s.drawer===id&&['reveal','drawing','paused'].includes(s.phase)?word:null,
  clue:word?{level:word.level,category:word.category}:null,
  result:s.phase==='result'||s.phase==='finished'?s.result:null};
}
function drawOp(s,id,op){
 if(s.phase!=='drawing'||id!==s.drawer||!op||typeof op!=='object')return false;
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
 if(op.kind==='begin'){
  if(s.strokes.length>=300||s.strokes.reduce((n,x)=>n+x.points.length,0)>=20000||!point(op.point))return false;
  const color=['#202b45','#e34c68','#2563eb','#078477','#e4931c','#ffffff'].includes(op.color)?op.color:'#202b45';
  s.strokes.push({color,width:clamp(op.width,.002,.055),points:[op.point]});return true;
 }
 if(op.kind==='points'){
  const stroke=s.strokes.at(-1);if(!stroke||!Array.isArray(op.points)||op.points.length>30||stroke.points.length+op.points.length>1800||s.strokes.reduce((n,x)=>n+x.points.length,0)+op.points.length>20000||!op.points.every(point))return false;
  stroke.points.push(...op.points);return true;
 }
 if(op.kind==='undo'){s.strokes.pop();return true}
 if(op.kind==='clear'){s.strokes=[];return true}
 return false;
}
const api={levels,points,normalize,pick,create,begin,start,end,guess,pause,view,drawOp};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Game=api;
})(globalThis);
