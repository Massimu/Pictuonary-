const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
test('Pages builds fingerprint both game entry points and the service worker',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pict-pages-'));
 try{
  for(const name of fs.readdirSync('.'))if(/\.(html|js|css)$/.test(name))fs.copyFileSync(name,path.join(dir,name));
  cp.execFileSync(process.execPath,['tools/build-pages.cjs',dir]);
  const home=fs.readFileSync(path.join(dir,'index.html'),'utf8');
  const tel=fs.readFileSync(path.join(dir,'telephone.html'),'utf8');
  const id=home.match(/name="app-build" content="([a-f0-9]+)"/)[1];
  assert.ok(tel.includes('content="'+id+'"'));
  for(const html of [home,tel])for(const asset of ['online.js','nostr-relay.js','nostr-crypto.js'])
   assert.ok(html.includes('./'+asset+'?build='+id));
  assert.ok(fs.readFileSync(path.join(dir,'sw.js'),'utf8').includes('pict-farsi-shell-'+id));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
