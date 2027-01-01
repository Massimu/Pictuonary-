/* Compact, bounded drawing archives. Coordinates are stored at 1/1000 precision. */
(function(root){
'use strict';
const LIMIT=3200;
function pack(strokes){
 const valid=(strokes||[]).filter(s=>Array.isArray(s.points)&&s.points.length).slice(0,300);
 const total=valid.reduce((n,s)=>n+s.points.length,0),reserve=valid.reduce((n,s)=>n+Math.min(2,s.points.length),0);
 return valid.map(s=>{
  const n=s.points.length,keep=total<=LIMIT?n:Math.min(n,Math.min(2,n)+Math.floor(Math.max(0,LIMIT-reserve)*n/total));
  const bytes=new Uint8Array(keep*4),v=new DataView(bytes.buffer);
  for(let i=0;i<keep;i++){
   const p=s.points[keep===1?0:Math.round(i*(n-1)/(keep-1))];
   v.setUint16(i*4,Math.round(Math.max(0,Math.min(1,p[0]))*1000));
   v.setUint16(i*4+2,Math.round(Math.max(0,Math.min(1,p[1]))*1000));
  }
  let raw='';for(const b of bytes)raw+=String.fromCharCode(b);
  return [s.color,Math.round(s.width*10000),btoa(raw)];
 });
}
function unpack(packed){
 if(!Array.isArray(packed))return [];
 const out=[];let count=0;
 for(const [color,width,data] of packed.slice(0,300)){
  if(typeof data!=='string'||data.length>18000||!/^#[0-9a-f]{6}$/i.test(color)||!Number.isFinite(width))continue;
  let raw;try{raw=atob(data)}catch{continue}
  if(raw.length%4||count+raw.length/4>LIMIT)continue;
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),v=new DataView(bytes.buffer),points=[];
  for(let i=0;i<bytes.length;i+=4)points.push([Math.min(1000,v.getUint16(i))/1000,Math.min(1000,v.getUint16(i+2))/1000]);
  count+=points.length;if(points.length)out.push({color,width:Math.max(.002,Math.min(.055,width/10000)),points});
 }
 return out;
}
// Playback follows the recorded stroke order. Undo and clear are reflected in the final artwork.
function frame(strokes,progress){
 const total=strokes.reduce((n,s)=>n+s.points.length,0),limit=Math.floor(total*Math.max(0,Math.min(1,progress)));
 let used=0;const out=[];
 for(const s of strokes){
  const n=Math.min(s.points.length,limit-used);if(n<=0)break;
  out.push({...s,points:s.points.slice(0,n)});used+=n;
 }
 return out;
}
const api={pack,unpack,frame,LIMIT};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Replay=api;
})(globalThis);
