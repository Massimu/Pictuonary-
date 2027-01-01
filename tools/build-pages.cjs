// Fingerprint every published asset so a refreshed page cannot mix old and new scripts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=process.argv[2];
if(!dir)throw Error('Provide the prepared site directory');
const files=fs.readdirSync(dir).sort(),hash=crypto.createHash('sha256');
for(const f of files){hash.update(f);hash.update(fs.readFileSync(path.join(dir,f)))}
const build=hash.digest('hex').slice(0,16);
for(const name of ['index.html','telephone.html']){
 const file=path.join(dir,name);
 let html=fs.readFileSync(file,'utf8');
 html=html.replace(/<head([^>]*)>/i,`<head$1><meta name="app-build" content="${build}">`);
 html=html.replace(/(\b(?:src|href)=")(\.\/[^"?#]+\.(?:js|css))(")/g,`$1$2?build=${build}$3`);
 fs.writeFileSync(file,html);
}
const sw=path.join(dir,'sw.js');
fs.writeFileSync(sw,fs.readFileSync(sw,'utf8').replace('pict-farsi-shell-room','pict-farsi-shell-'+build));
console.log('Published asset fingerprint',build);
