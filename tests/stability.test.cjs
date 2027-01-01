const test=require('node:test'),assert=require('node:assert/strict');
const {Room,STABILITY,RelayGroup}=require('../online.js');
test('brief total route loss does not interrupt the room',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let losses=0,joins=0;
 const r={host:false,closed:false,mqtt:{ready:false},joined:true,
  onConnection:v=>{if(!v)losses++},onJoin:()=>joins++};
 Room.prototype.lost.call(r);
 t.mock.timers.tick(STABILITY.lossGrace-1);assert.equal(losses,0);assert.equal(r.joined,true);
 r.mqtt.ready=true;Room.prototype.ready.call(r);
 t.mock.timers.tick(STABILITY.lossGrace+1);assert.equal(losses,0);assert.equal(joins,1);
});
test('sustained loss notifies once and preserves host seats',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let losses=0;const peers=new Map([['player',{last:1}]]);
 const r={host:true,closed:false,mqtt:{ready:false},peers,onConnection:v=>{if(!v)losses++}};
 Room.prototype.lost.call(r);t.mock.timers.tick(STABILITY.lossGrace+1);
 assert.equal(losses,1);assert.equal(peers.size,1);
});
test('guests can stay in a reconnecting room while routes are unavailable',async()=>{
 const client={ready:false,async connect(){throw Error('offline')},schedule(){this.scheduled=true},close(){}};
 const group=new RelayGroup([client],()=>{},()=>{},false);
 assert.equal(await group.connect({keepTrying:true}),false);assert.equal(client.scheduled,true);
 group.close();
});
test('stale peers retain their seat during a brief mobile handover',()=>{
 const old=Date.now()-STABILITY.peerTimeout+10000,peers=new Map([['p',{last:old}]]);
 let dropped=0;Room.prototype.heartbeat.call({host:true,mqtt:{ready:true},peers,broadcast(){},onPeerClose(){dropped++}});
 assert.equal(peers.size,1);assert.equal(dropped,0);
});
