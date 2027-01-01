const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('host lobby, guest joins, drawing and scoring render without missing controls',async()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),ids=new Map();
 class El{
  constructor(tag='div'){this.tag=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.value='';this.classList={toggle(){},add(){},remove(){}}}
  append(...x){this.children.push(...x)} prepend(...x){this.children.unshift(...x)}
  replaceChildren(...x){this.children=[...x];if(this.tag==='select')this.value=x[0]?.value||''}
  add(x){this.children.push(x);if(this.children.length===1)this.value=x.value}
  get options(){return this.children} setAttribute(){} removeAttribute(){}
  querySelector(){return new El()} showModal(){} close(){} getContext(){return {}}
 }
 for(const m of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"/g))ids.set(m[2],new El(m[1]));
 for(const [id,val] of Object.entries({roundCount:'6',seconds:'60',level:'mixed',artistBonus:'100',customLevel:'medium'}))ids.get(id).value=val;
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const document={getElementById(id){assert.ok(ids.has(id),'missing #'+id);return ids.get(id)},createElement:t=>new El(t),querySelectorAll:()=>[],addEventListener(){},activeElement:null};
 class Option{constructor(text,value){this.text=text;this.value=value}}
 let activeRoom;
 class Room{constructor(o){this.o=o;this.sent=[];activeRoom=this}async connect(){}broadcast(msg){this.sent.push({msg});return true}send(id,msg){this.sent.push({id,msg});return true}close(){}}
 let replayMounts=0;
 const context=vm.createContext({document,Option,Game:require('../game.js'),Replay:require('../replay.js'),
  ReplayUI:{mount(){replayMounts++;return ()=>{}}},PersianWords:require('../words.js'),
  GameSound:{enabled:true,setEnabled(){},unlock(){},play(){},reaction(){return 'آفرین'}},
  WordPicker:require('../picker.js'),Online:{Room,createIdentity:async()=>({pub:'pub',verify:'verify'}),token:n=>'a'.repeat(Math.ceil(n*4/3))},GameBackup:{},URL,URLSearchParams,
  location:{href:'https://example.test/',hash:'',pathname:'/'},localStorage:storage(),sessionStorage:storage(),
  navigator:{},isSecureContext:false,window:{scrollTo(){}},setInterval(){},setTimeout(){return 1},clearTimeout(){},
  requestAnimationFrame(){return 1},confirm:()=>true,console});
 vm.runInContext(fs.readFileSync(require.resolve('../app.js'),'utf8'),context);
 ids.get('hostName').value='مریم';
 await ids.get('createForm').onsubmit({preventDefault(){}});
 const run=s=>vm.runInContext(s,context);
 assert.equal(run('state.phase'),'lobby');
 activeRoom.o.onData('guestOne1234567890',{type:'join',name:'علی',auth:'a'.repeat(32),session:'s'.repeat(16),base:0});
 activeRoom.o.onData('guestTwo1234567890',{type:'join',name:'سارا',auth:'b'.repeat(32),session:'t'.repeat(16),base:0});
 activeRoom.o.onData('guestThree123456789',{type:'join',name:'رضا',auth:'c'.repeat(32),session:'u'.repeat(16),base:0});
 assert.equal(run('state.players.length'),4);
 assert.equal(run('Game.ready(state)'),true);
 assert.equal(run('state.settings.category'),'classic');
 ids.get('moreTeams').onclick();assert.equal(run('state.settings.teams'),3);
 assert.equal(run('Game.ready(state)'),true);
 ids.get('fewerTeams').onclick();assert.equal(run('state.settings.teams'),2);
 ids.get('configForm').onsubmit({preventDefault(){}});
 assert.equal(run('state.phase'),'reveal');
 run("command('ready')");assert.equal(run('state.phase'),'drawing');
 run("drawCommand({kind:'begin',point:[.2,.3],color:'#2563eb',width:.01})");
 assert.equal(run('state.strokes.length'),1);
 const action=(n,body)=>({type:'action',session:'s'.repeat(16),n,round:run('state.round'),body});
 // Out-of-order packets are buffered and retries do not award twice.
 activeRoom.o.onData('guestOne1234567890',action(2,{type:'guess',text:run('state.word.word')}));
 assert.equal(run('state.solved.length'),0);
 activeRoom.o.onData('guestOne1234567890',action(1,{type:'ready'}));
 activeRoom.o.onData('guestOne1234567890',action(2,{type:'guess',text:run('state.word.word')}));
 assert.equal(run('state.solved.length'),1);
 assert.ok(activeRoom.sent.some(x=>x.msg.type==='reaction'));
 const publicView=run("Game.view(state,'guestOne1234567890')");
 assert.equal(publicView.word,null);assert.ok(publicView.players.every(p=>!('auth' in p)));
 // A missed drawing revision requests a snapshot; old events cannot corrupt it.
 run(`mode='guest';self='guestOne1234567890';guestOnline=true;
  view=Game.view(state,self);view.phase='drawing';view.drawer='host';view.boardRev=2;view.strokes=[];
  receiveGuest('host',{type:'draw',round:view.round,rev:4,artist:'host',op:{kind:'clear'}});
 `);
 assert.equal(run('syncTarget'),4);
 assert.ok(activeRoom.sent.some(x=>x.msg.type==='sync'));
 run(`receiveGuest('host',{type:'view',value:{...view,boardRev:4},ack:0,session:actionSession,serverNow:Date.now()})`);
 assert.equal(run('syncTarget'),0);
 // The host and guests receive the same replay index after a round ends.
 run("mode='host';self='host';Game.end(state,'skip');render()");
 assert.equal(run('replayRound'),1);assert.equal(replayMounts,1);
 assert.equal(run('state.replayIndex.length'),1);

});
