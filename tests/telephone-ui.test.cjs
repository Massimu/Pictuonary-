const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('telephone host can create, write, draw, guess and reveal',async()=>{
 const html=fs.readFileSync(require.resolve('../telephone.html'),'utf8'),ids=new Map();
 const ctx={fillRect(){},beginPath(){},arc(){},fill(){},moveTo(){},lineTo(){},stroke(){}};
 class El{
  constructor(tag='div'){this.tag=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.value='';this.classList={toggle(){}}}
  append(...x){this.children.push(...x)} replaceChildren(...x){this.children=[...x]} add(x){this.children.push(x)}
  setAttribute(){} getContext(){return ctx} getBoundingClientRect(){return {left:0,top:0,width:100,height:75}}
  setPointerCapture(){} closest(){return new El()} scrollIntoView(){}
  get lastElementChild(){return this.children.at(-1)}
 }
 for(const m of html.matchAll(/<([a-z]+)[^>]*\bid="([^"]+)"/g))ids.set(m[2],new El(m[1]));
 ids.get('duration').value='90';ids.get('steps').value='0';ids.get('width').value='8';
 const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
 const document={getElementById(id){assert.ok(ids.has(id),'missing #'+id);return ids.get(id)},createElement:t=>new El(t),querySelector:()=>new El(),querySelectorAll:()=>[],addEventListener(){}};
 let active;
 class Room{constructor(o){this.o=o;this.sent=[];this.mqtt={ready:true};active=this}async connect(){}send(id,msg){this.sent.push({id,msg});return true}close(){}}
 class Option{constructor(text,value){this.text=text;this.value=value}}
 const context=vm.createContext({document,Option,Telephone:require('../telephone.js'),GameSound:{enabled:true,play(){},unlock(){},setEnabled(){}},
  Online:{Room,token:n=>'a'.repeat(Math.ceil(n*4/3)),createIdentity:async()=>({pub:'pub',verify:'verify'})},
  URL,URLSearchParams,location:{href:'https://example.test/telephone.html',hash:''},
  localStorage:storage(),sessionStorage:storage(),navigator:{},setInterval(){},setTimeout(){},clearTimeout(){},
  matchMedia:()=>({matches:false}),confirm:()=>true});
 vm.runInContext(fs.readFileSync(require.resolve('../telephone-app.js'),'utf8'),context);
 const run=s=>vm.runInContext(s,context);
 ids.get('hostName').value='میزبان';await ids.get('hostForm').onsubmit({preventDefault(){}});
 active.o.onData('guest',{type:'join',name:'دوست',auth:'a'.repeat(32)});
 assert.equal(run('model.players.length'),2);
 ids.get('start').onclick();assert.equal(run('model.phase'),'play');
 ids.get('textInput').value='گربه روی ماه';run('submit()');
 active.o.onData('guest',{type:'submit',run:1,step:0,payload:{text:'اسب'}});
 run('Telephone.advance(model, Date.now()+1500); render()');
 assert.equal(run('current().task.kind'),'draw');
 ids.get('canvas').onpointerdown({preventDefault(){},pointerId:1,clientX:20,clientY:20});
 ids.get('canvas').onpointerup();run('submit()');
 active.o.onData('guest',{type:'submit',run:1,step:1,payload:{strokes:[{c:'#252243',w:.01,p:[[.1,.2]]}]}});
 run('Telephone.advance(model, Date.now()+1500); render()');
 assert.equal(run('current().task.kind'),'text');
 ids.get('textInput').value='اسب';run('submit()');
 active.o.onData('guest',{type:'submit',run:1,step:2,payload:{text:'ماه'}});
 run('Telephone.advance(model, Date.now()+1500); render()');
 assert.equal(run('model.phase'),'reveal');
 ids.get('unlockAlbum').onclick();assert.equal(run('model.reveal.unlocked'),true);
 assert.ok(active.sent.some(x=>x.msg.type==='view'&&x.msg.value.album));
});
