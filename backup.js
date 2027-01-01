/* Optional host-only encrypted GitHub backup. Credentials live in memory only. */
(function(root){
'use strict';
const O=typeof module!=='undefined'&&module.exports?require('./online.js'):root.Online;
const enc=new TextEncoder(),dec=new TextDecoder();
function repoName(s){const v=String(s).trim().replace(/^https:\/\/github\.com\//,'').replace(/\.git\/?$/,'').replace(/\/$/,'');if(!/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/.test(v))throw Error('نام مخزن معتبر نیست');return v}
class Backup{
 constructor(repo,token,password){this.repo=repoName(repo);this.token=token.trim();this.password=password;if(!this.token||password.length<12)throw Error('توکن و گذرواژه حداقل ۱۲ نویسه لازم است');this.sha=null;this.last=0;this.busy=false;this.pending=null}
 async api(path,method='GET',body){
  const r=await fetch('https://api.github.com/repos/'+this.repo+path,{method,headers:{Authorization:'Bearer '+this.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(r.status===404&&method==='GET')return null;
  if(!r.ok)throw Error('خطای GitHub: '+r.status);return r.json();
 }
 async verify(){const r=await this.api('');if(!r?.private)throw Error('مخزن پشتیبان باید خصوصی و قابل دسترسی باشد');this.branch=r.default_branch;return true}
 async read(){
  await this.verify();const f=await this.api('/contents/pictionary-backup.json?ref='+encodeURIComponent(this.branch));
  if(!f)return null;this.sha=f.sha;
  const envelope=JSON.parse(dec.decode(O.unb64(f.content.replace(/\s/g,''))));
  if(envelope.format!=='pict-encrypted-1')throw Error('قالب پشتیبان معتبر نیست');
  const key=await O.derive(this.password,O.unb64(envelope.salt));return O.unseal(key,envelope.data);
 }
 async write(state){
  if(this.busy){this.pending=state;return}
  this.busy=true;
  try{
   if(!this.branch)await this.verify();
   // Check the existing revision before writing. A changed revision must be
   // restored or explicitly resolved by the host.
   const f=await this.api('/contents/pictionary-backup.json?ref='+encodeURIComponent(this.branch));
   if((f?.sha||null)!==this.sha)throw Error('پشتیبان در دستگاه دیگری تغییر کرده؛ ابتدا بازیابی کنید');
   const salt=O.random(16),key=await O.derive(this.password,salt);
   const env={format:'pict-encrypted-1',salt:O.b64(salt),data:await O.seal(key,state)};
   const res=await this.api('/contents/pictionary-backup.json','PUT',{message:'Update encrypted Pictionary backup',branch:this.branch,content:O.b64(enc.encode(JSON.stringify(env))),...(this.sha?{sha:this.sha}:{})});
   this.sha=res.content.sha;this.last=Date.now();
  }finally{this.busy=false}
 }
}
const api={Backup,repoName};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.GameBackup=api;
})(globalThis);
