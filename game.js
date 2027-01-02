(function(root){
'use strict';
const ReplayCodec=typeof module!=='undefined'&&module.exports?require('./replay.js'):root.Replay;
const GRACE=4000;
const levels=['easy','medium','hard'];
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ي|ى/g,'ی').replace(/ك/g,'ک').replace(/[\u064b-\u065f]/g,'').replace(/[\u200c\u200d\u200e\u200f]/g,' ').replace(/[\p{P}\p{S}]/gu,' ').replace(/\s+/g,' ').trim();
const clamp=(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0));
function pick(bank,level,category,used,random=Math.random){
 const options=bank.filter(w=>(level==='mixed'||w.level===level)&&(!category||category==='all'||(category==='classic'?w.classic===true:w.category===category))&&!used.includes(normalize(w.word)));
 return options.length?options[Math.min(options.length-1,Math.floor(random()*options.length))]:null;
}
function create(host,settings={}){
 const st={rounds:6,seconds:60,level:'mixed',category:'classic',teams:2,artistBonus:100,...settings};
 return {schema:2,players:[{id:host.id,name:String(host.name).trim().slice(0,24),team:0,connected:true}],settings:st,
  scores:Array(st.teams).fill(0),phase:'lobby',round:0,drawer:null,lastTeam:-1,turnCounts:{},word:null,used:[],
  strokes:[],drafts:{},boardRev:0,deadline:null,remaining:st.seconds,solved:[],correctIds:[],result:null,log:[],replays:[]};
}
function counts(s){return Array.from({length:s.settings.teams},(_,i)=>s.players.filter(p=>p.connected&&p.team===i).length)}
function ready(s){const c=counts(s);return c.length>=2&&c.every(n=>n>=1)}
function addPlayer(s,id,name,auth=null){
 if(s.phase!=='lobby'||s.players.length>=16||s.players.some(p=>p.id===id||normalize(p.name)===normalize(name)))return false;
 const c=counts(s),team=c.indexOf(Math.min(...c));s.players.push({id,name:String(name).trim().slice(0,24),team,connected:true,auth});return true;
}
function configure(s,settings){
 if(s.phase!=='lobby')return false;
 const teams=clamp(Math.trunc(settings.teams),2,Math.max(2,Math.min(16,s.players.length)));
 const rounds=Number(settings.rounds),seconds=clamp(Math.trunc(settings.seconds),15,180);
 // Zero means the host ends the match manually. Finite matches can exceed the player count.
 if(!Number.isSafeInteger(rounds)||rounds<0)return false;
 if(!['easy','medium','hard','mixed'].includes(settings.level))return false;
 s.settings={teams,rounds,seconds,level:settings.level,category:String(settings.category||'all').slice(0,60),artistBonus:clamp(Math.trunc(settings.artistBonus),0,500)};
 s.scores=Array(teams).fill(0);
 for(const p of s.players)if(p.team>=teams)p.team%=teams;
 return true;
}
function assign(s,id,team){
 const p=s.players.find(x=>x.id===id);
 if(s.phase!=='lobby'||!p||!Number.isInteger(team)||team<0||team>=s.settings.teams)return false;
 p.team=team;return true;
}
function autoTeams(s){
 if(s.phase!=='lobby')return false;
 s.players.forEach((p,i)=>p.team=i%s.settings.teams);return true;
}
function begin(s,bank,random=Math.random){
 if(s.settings.rounds>0&&s.round>=s.settings.rounds){s.phase='finished';return false}
 if(!ready(s))return false;
 let w=pick(bank,s.settings.level,s.settings.category,s.used,random);
 // Recycle a depleted pool without immediately repeating the last word when possible.
 if(!w&&s.used.length){
  const last=s.used.at(-1);s.used=[];
  w=pick(bank,s.settings.level,s.settings.category,[last],random)||pick(bank,s.settings.level,s.settings.category,[],random);
 }
 if(!w){s.phase='finished';s.result={reason:'words',word:''};return false}
 const n=s.settings.teams;
 let team=s.lastTeam;
 do{team=(team+1)%n}while(!s.players.some(p=>p.connected&&p.team===team));
 const candidates=s.players.filter(p=>p.connected&&p.team===team).sort((a,b)=>(s.turnCounts[a.id]||0)-(s.turnCounts[b.id]||0));
 const artist=candidates[0];s.lastTeam=team;s.drawer=artist.id;s.turnCounts[artist.id]=(s.turnCounts[artist.id]||0)+1;
 s.round++;s.drafts={};s.word=w;s.used.push(normalize(w.word));s.strokes=[];s.boardRev=0;s.phase='reveal';s.deadline=null;s.remaining=s.settings.seconds;
 s.solved=[];s.correctIds=[];s.result=null;return true;
}
function start(s,now=Date.now()){if(s.phase!=='reveal')return false;s.phase='drawing';s.deadline=now+s.settings.seconds*1000;return true}
function eligibleTeams(s){return [...new Set(s.players.filter(p=>p.connected&&p.id!==s.drawer).map(p=>p.team))]}
function canGuess(s,id){return s.phase==='drawing'&&id!==s.drawer&&s.players.some(p=>p.id===id&&p.connected)&&!s.correctIds.includes(id)}
function scoreAt(s,now){return 100+Math.floor(900*clamp((s.deadline-now)/(s.settings.seconds*1000),0,1))}
function end(s,reason,now=Date.now()){
 if(!['drawing','reveal','paused'].includes(s.phase))return false;
 const artist=s.players.find(p=>p.id===s.drawer),other=s.solved.filter(x=>x.team!==artist?.team);
 const bonus=other.length&&artist?s.settings.artistBonus:0;
 if(bonus)s.scores[artist.team]+=bonus;
 s.result={reason,word:s.word?.word||'',solved:s.solved.map(x=>({...x})),artistTeam:artist?.team,artistBonus:bonus};
 s.phase='result';s.deadline=null;s.drafts={};s.log.push({round:s.round,drawer:s.drawer,...s.result});
 s.replays=s.replays||[];
 s.replays.push({round:s.round,drawer:s.drawer,word:s.result.word,scores:[...s.scores],
  solved:s.result.solved,art:ReplayCodec.pack(s.strokes)});
 // Keep long and open-ended sessions within browser storage and message limits.
 if(s.replays.length>200)s.replays.splice(0,s.replays.length-200);
 if(s.log.length>500)s.log.splice(0,s.log.length-500);
 s.replayIndex=s.replays.map(({art,...meta})=>meta);
 return true;
}
function finishIfComplete(s,now=Date.now()){
 const teams=eligibleTeams(s);
 return teams.length>0&&teams.every(t=>s.solved.some(x=>x.team===t))?end(s,'all',now):false;
}
function award(s,id,now=Date.now()){
 if(s.phase!=='drawing'||now>=s.deadline||!canGuess(s,id))return {kind:'denied'};
 const p=s.players.find(x=>x.id===id),already=s.solved.some(x=>x.team===p.team);
 const points=already?0:scoreAt(s,now);
 s.correctIds.push(id);
 if(!already){s.scores[p.team]+=points;s.solved.push({team:p.team,id,points,elapsed:Math.max(0,now-(s.deadline-s.settings.seconds*1000))})}
 const ended=finishIfComplete(s,now);
 return {kind:'correct',points,team:p.team,ended};
}
function guess(s,id,value,now=Date.now()){
 if(s.phase!=='drawing'||now>=s.deadline||!canGuess(s,id))return {kind:'denied'};
 if(!normalize(value)||normalize(value)!==normalize(s.word.word))return {kind:'wrong'};
 return award(s,id,now);
}
// Keep unsubmitted guesses private until the host resolves the timeout.
function setDraft(s,id,round,text,now=Date.now()){
 if(s.phase!=='drawing'||round!==s.round||now>=s.deadline+GRACE||!canGuess(s,id))return false;
 s.drafts=s.drafts||{};s.drafts[id]=String(text||'').trim().slice(0,120);return true;
}
function clearDraft(s,id){if(s.drafts)delete s.drafts[id]}
function timeout(s,now=Date.now()){
 if(s.phase!=='drawing'||now<s.deadline+GRACE)return false;
 const at=s.deadline-1;
 for(const [id,text] of Object.entries(s.drafts||{})){
  if(s.phase!=='drawing')break;
  if(text)guess(s,id,text,at);
 }
 if(s.phase==='drawing')end(s,'timeout',now);
 return true;
}
function pause(s,now=Date.now()){
 if(s.phase==='drawing'){s.remaining=Math.max(0,Math.ceil((s.deadline-now)/1000));s.phase='paused';s.deadline=null;return true}
 if(s.phase==='paused'){s.phase='drawing';s.deadline=now+s.remaining*1000;return true}return false;
}
function view(s,id){
 const {word,used,drafts,replays,...rest}=s;
 return {...rest,replayIndex:(replays||[]).map(({art,...meta})=>meta),players:s.players.map(({auth,...p})=>p),word:s.drawer===id&&['reveal','drawing','paused'].includes(s.phase)?word:null,
  clue:word?{level:word.level,category:word.category}:null,result:['result','finished'].includes(s.phase)?s.result:null};
}
function drawOp(s,id,op){
 if(s.phase!=='drawing'||id!==s.drawer||!op||typeof op!=='object')return false;
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
 const total=()=>s.strokes.reduce((n,x)=>n+x.points.length,0);
 if(op.kind==='begin'){
  if(s.strokes.length>=300||total()>=20000||!point(op.point))return false;
  const color=['#202b45','#e34c68','#2563eb','#078477','#e4931c','#ffffff'].includes(op.color)?op.color:'#202b45';
  s.strokes.push({color,width:clamp(op.width,.002,.055),points:[op.point]});return true;
 }
 if(op.kind==='points'){
  const stroke=s.strokes.at(-1);
  if(!stroke||!Array.isArray(op.points)||op.points.length>30||stroke.points.length+op.points.length>1800||total()+op.points.length>20000||!op.points.every(point))return false;
  stroke.points.push(...op.points);return true;
 }
 if(op.kind==='undo'){s.strokes.pop();return true}
 if(op.kind==='clear'){s.strokes=[];return true}return false;
}
function replay(s,round){return Number.isInteger(round)?s.replays?.find(r=>r.round===round)||null:null}
const api={replay,GRACE,setDraft,clearDraft,timeout,levels,normalize,pick,create,counts,ready,addPlayer,configure,assign,autoTeams,begin,start,end,guess,award,canGuess,eligibleTeams,finishIfComplete,scoreAt,pause,view,drawOp};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Game=api;
})(globalThis);
