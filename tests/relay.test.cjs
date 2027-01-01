const test=require('node:test'),assert=require('node:assert/strict');
const {RelayGroup}=require('../online.js');
class Client{
 constructor(id,available){this.brokerId=id;this.available=available;this.ready=false;this.sent=[]}
 async connect(){if(!this.available)throw Error('blocked');this.ready=true;this.onReady()}
 schedule(){this.scheduled=true}
 publish(t,p){this.sent.push([t,p]);return this.ready}
 close(){this.ready=false;this.closed=true}
 drop(){this.ready=false;this.onLost()}
 restore(){this.ready=true;this.onReady()}
}
test('host remains online when one of several routes fails',async()=>{
 const clients=[new Client('blocked',false),new Client('a',true),new Client('b',true)];
 let lost=0,ready=0;const g=new RelayGroup(clients,()=>ready++,()=>lost++,true);
 await g.connect();assert.equal(g.ready,true);assert.equal(clients[0].scheduled,true);
 g.publish('room','ciphertext');assert.equal(clients[1].sent.length,1);assert.equal(clients[2].sent.length,1);
 clients[1].drop();assert.equal(lost,0);clients[2].drop();assert.equal(lost,1);
 clients[1].restore();assert.equal(ready,1);g.close();assert.ok(clients.every(c=>c.closed));
});
test('guest sends only once via a verified preferred route',async()=>{
 const clients=[new Client('a',true),new Client('b',true)];
 const g=new RelayGroup(clients,()=>{},()=>{},false);await g.connect();
 g.preferred='b';g.publish('room','ciphertext');
 assert.equal(clients[0].sent.length,0);assert.equal(clients[1].sent.length,1);
 clients[1].drop();g.publish('room','next');assert.equal(clients[0].sent.length,1);g.close();
});
test('all blocked routes fail clearly',async()=>{
 const clients=[new Client('a',false),new Client('b',false)];
 const g=new RelayGroup(clients,()=>{},()=>{},true);
 await assert.rejects(g.connect());assert.ok(clients.every(c=>c.closed));
});
test('host keeps room open and recovers when all routes initially fail',async()=>{
 const clients=[new Client('a',false),new Client('b',false)];
 let ready=0;const g=new RelayGroup(clients,()=>ready++,()=>{},true);
 assert.equal(await g.connect({keepTrying:true}),false);
 assert.ok(clients.every(c=>c.scheduled&&!c.closed));
 clients[0].restore();assert.equal(g.ready,true);assert.equal(ready,1);g.close();
});
