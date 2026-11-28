var CACHE='helal-story-v1';
var ASSETS=['./','./index.html','./game.js','./assets.js','./t1.txt','./t2.txt','./t3.txt','./manifest.webmanifest','./sw.js'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(CACHE).then(function(c){return Promise.all(ASSETS.map(function(u){return c.add(u);}));}).then(function(){return self.skipWaiting();}));});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==CACHE;}).map(function(k){return caches.delete(k);}));}).then(function(){return self.clients.claim();}));});
self.addEventListener('fetch',function(e){var r=e.request;if(r.method!=='GET')return;
 if(r.mode==='navigate'){e.respondWith(caches.match('./index.html').then(function(c){return c||fetch(r);}));return;}
 e.respondWith(caches.match(r,{ignoreSearch:true}).then(function(c){return c||fetch(r).then(function(res){var cp=res.clone();caches.open(CACHE).then(function(ch){ch.put(r,cp);});return res;});}));});
