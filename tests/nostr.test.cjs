const test=require('node:test'),assert=require('node:assert/strict');
require('../nostr-crypto.js');
const C=globalThis.PictNostrCrypto;
test('ephemeral relay events authenticate content and topic',()=>{
 const id=C.identity(),event=C.sign(id,'pict-lab/test','["ciphertext"]');
 assert.equal(event.kind,20001);assert.ok(C.verify(event));
 assert.equal(C.verify({...event,content:'changed'}),false);
 assert.equal(C.verify({...event,tags:[['t','other']]}),false);
 assert.equal(C.verify({...event,created_at:0}),false);
});
