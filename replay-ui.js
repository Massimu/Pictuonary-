/* Shared drawing player for round results and telephone albums. */
(function(root){
'use strict';
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function paint(canvas,strokes){
 const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);
 for(const s of strokes){
  if(!s.points?.length)continue;
  c.strokeStyle=c.fillStyle=s.color;c.lineWidth=s.width*canvas.width;c.lineCap='round';c.lineJoin='round';
  const [x,y]=s.points[0];c.beginPath();
  if(s.points.length===1){c.arc(x*canvas.width,y*canvas.height,c.lineWidth/2,0,2*Math.PI);c.fill();continue}
  c.moveTo(x*canvas.width,y*canvas.height);
  for(const [a,b] of s.points.slice(1))c.lineTo(a*canvas.width,b*canvas.height);c.stroke();
 }
}
function mount(container,strokes,{autoplay=false,filename='drawing'}={}){
 container.replaceChildren();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let progress=autoplay&&!reduced?0:1,playing=false,frame=0,last=0,speed=1;
 const canvas=el('canvas',null,'replay-canvas');canvas.width=900;canvas.height=675;canvas.setAttribute('aria-label','بازپخش نقاشی');
 const stage=el('div',null,'replay-stage');stage.append(canvas);
 const controls=el('div',null,'replay-tools'),play=el('button','▶ پخش','primary'),seek=el('input'),percent=el('span',null,'replay-percent');
 play.type='button';seek.type='range';seek.min='0';seek.max='1000';seek.value=String(progress*1000);seek.setAttribute('aria-label','موقعیت بازپخش');
 const rate=el('select');rate.setAttribute('aria-label','سرعت بازپخش');
 for(const [v,t] of [[.5,'۰٫۵×'],[1,'۱×'],[2,'۲×']])rate.add(new Option(t,String(v)));
 rate.value='1';rate.onchange=()=>speed=Number(rate.value)||1;
 const save=el('button','ذخیره تصویر','quiet');save.type='button';
 const share=el('button','اشتراک تصویر','quiet');share.type='button';share.hidden=!navigator.canShare;
 controls.append(play,seek,percent,rate,save,share);container.append(stage,controls);
 const draw=()=>{paint(canvas,root.Replay.frame(strokes,progress));seek.value=String(Math.round(progress*1000));percent.textContent=Math.round(progress*100).toLocaleString('fa-IR')+'٪';play.textContent=playing?'Ⅱ توقف':'▶ پخش'};
 function pause(){playing=false;cancelAnimationFrame(frame);last=0;draw()}
 function tick(t){
  if(!playing)return;if(last)progress=Math.min(1,progress+(t-last)*speed/7000);last=t;
  if(progress>=1){pause();return}draw();frame=requestAnimationFrame(tick);
 }
 function start(){if(!strokes.length)return;if(progress>=1)progress=0;playing=true;last=0;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick);draw()}
 play.onclick=()=>playing?pause():start();
 seek.oninput=()=>{progress=Number(seek.value)/1000;last=0;draw()};
 const full=()=>{const c=document.createElement('canvas');c.width=900;c.height=675;paint(c,strokes);return c};
 save.onclick=()=>{const a=el('a');a.download=filename+'.png';a.href=full().toDataURL('image/png');a.click()};
 share.onclick=()=>full().toBlob(async blob=>{
  if(!blob)return;const file=new File([blob],filename+'.png',{type:'image/png'});
  try{if(navigator.canShare?.({files:[file]}))await navigator.share({files:[file],title:'نقاشی'})}catch{}
 },'image/png');
 if(!strokes.length){play.disabled=true;seek.disabled=true;save.disabled=true;share.disabled=true}
 draw();if(autoplay&&!reduced)start();
 return ()=>{playing=false;cancelAnimationFrame(frame)};
}
function open(strokes,title='بازپخش نقاشی'){
 const dialog=el('dialog',null,'replay-dialog'),head=el('div',null,'dialog-head'),close=el('button','بستن','quiet'),body=el('div');
 close.type='button';head.append(el('h2',title),close);dialog.append(head,body);document.body.append(dialog);
 const dispose=mount(body,strokes,{autoplay:true});close.onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{dispose();dialog.remove()},{once:true});dialog.showModal();
}
root.ReplayUI={paint,mount,open};
})(globalThis);
