/* Small, entirely local sound effects. No audio files or network requests. */
(function(root){
'use strict';
let context=null,enabled=true;
try{enabled=localStorage.getItem('pict-sound')!=='off'}catch{}
function unlock(){
 if(!enabled)return;
 try{
  const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
  if(!Audio)return;
  context ||= new Audio();
  if(context.state==='suspended')context.resume().catch(()=>{});
 }catch{}
}
function setEnabled(value){
 enabled=!!value;try{localStorage.setItem('pict-sound',enabled?'on':'off')}catch{}
 if(enabled)unlock();return enabled;
}
function play(kind,second=0){
 if(!enabled||!context||context.state!=='running')return;
 const notes=kind==='wrong'?[440,370,294]:kind==='correct'?[523,659,784,1047]:
  kind==='end'?[392,330,262]:kind==='turn'?[440,587]:[second<=3?880:660];
 const start=context.currentTime+.012;
 notes.forEach((hz,i)=>{
  const t=start+i*(kind==='tick'?0:.115),osc=context.createOscillator(),gain=context.createGain();
  osc.type=kind==='wrong'?'triangle':'sine';osc.frequency.setValueAtTime(hz,t);
  gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(kind==='tick'?.065:.09,t+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,t+(kind==='tick'?.09:.16));
  osc.connect(gain);gain.connect(context.destination);osc.start(t);osc.stop(t+(kind==='tick'?.1:.18));
 });
}
const cheers=['اوس حسن کارت درسته','عجب برد گوشتی ای','تقلب نکن','وقتمونو تلف کردیم','این چه بازی ایه','دمت گرم، عالی بود!','آفرین، زدی تو خال!','چه حدس خفنی!','قهرمان بازی پیدا شد!','ایول، درست گفتی!'];
const misses=['اوه اوه اوه!','یه بار دیگه امتحان کن!','نزدیک بود؟ دوباره فکر کن!'];
function reaction(kind){
 const list=kind==='win'?cheers:misses,text=list[Math.floor(Math.random()*list.length)];
 play(kind==='win'?'correct':'wrong');
 if(enabled&&kind==='win'&&'speechSynthesis' in root&&'SpeechSynthesisUtterance' in root){
  try{
   const voices=root.speechSynthesis.getVoices().filter(v=>/^fa(?:-|_|$)/i.test(v.lang));
   const voice=voices.find(v=>v.localService)||voices[0];
   if(voice){const u=new SpeechSynthesisUtterance(text);u.voice=voice;u.lang=voice.lang;u.rate=1;u.volume=.8;root.speechSynthesis.cancel();root.speechSynthesis.speak(u)}
  }catch{}
 }
 return text;
}
root.GameSound={unlock,setEnabled,play,reaction,get enabled(){return enabled}};
})(globalThis);
