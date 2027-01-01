const CACHE='pict-farsi-shell-room',FILES=['./','./index.html','./telephone.html','./telephone.css','./telephone.js','./telephone-app.js','./style.css','./icon.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest','./sound.js','./words-extra.js','./classic.js','./words.js','./replay.js','./replay-ui.js','./game.js','./nostr-crypto.js','./nostr-relay.js','./online.js','./backup.js','./picker.js','./app.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pict-farsi-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r}).catch(()=>caches.open(CACHE).then(async c=>(await c.match(e.request,{ignoreSearch:true}))||(e.request.mode==='navigate'?await c.match('./index.html'):Response.error()))));
});
