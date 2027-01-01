/* Local word picker for in-person games. Avoid repeats until a level is exhausted. */
(function(root){
'use strict';
class Picker{
 constructor(words){this.words=words;this.used=new Map();this.last=null}
 next(level,random=Math.random){
  const pool=this.words.filter(w=>level==='mixed'||w.level===level);
  if(!pool.length)return null;
  let used=this.used.get(level);if(!used){used=new Set();this.used.set(level,used)}
  let available=pool.filter(w=>!used.has(w.word));
  if(!available.length){used.clear();available=pool.filter(w=>w.word!==this.last);if(!available.length)available=pool}
  const choice=available[Math.min(available.length-1,Math.floor(random()*available.length))];
  used.add(choice.word);this.last=choice.word;return choice;
 }
}
const api={Picker};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WordPicker=api;
})(globalThis);
