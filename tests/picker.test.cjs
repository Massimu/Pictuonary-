const test=require('node:test'),assert=require('node:assert/strict');
const {Picker}=require('../picker.js'),{words}=require('../words.js');
test('each level produces fresh words before repeating',()=>{
 for(const level of ['easy','medium','hard','mixed']){
  const p=new Picker(words),pool=words.filter(w=>level==='mixed'||w.level===level);
  const seen=new Set();for(let i=0;i<new Set(pool.map(w=>w.word)).size;i++){const w=p.next(level,()=>0);assert.ok(!seen.has(w.word));seen.add(w.word);if(level!=='mixed')assert.equal(w.level,level)}
  assert.ok(seen.has(p.next(level,()=>0).word)); // The pool cycles after exhaustion.
 }
});
