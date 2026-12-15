import {defineConfig} from 'vite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// All generated PWA files are emitted at the deployment root.
// Relative paths support GitHub Pages subdirectory hosting.
export default defineConfig({
 plugins:[{
  name:'deutsch-drill-pwa',
  apply:'build',
  enforce:'post',
  transformIndexHtml:{
   order:'post',
   handler(){return [
    {tag:'link',attrs:{rel:'manifest',href:'./manifest.webmanifest'},injectTo:'head'},
    {tag:'link',attrs:{rel:'icon',type:'image/png',href:'./icon-192.png'},injectTo:'head'},
    {tag:'link',attrs:{rel:'apple-touch-icon',href:'./icon-192.png'},injectTo:'head'},
    {tag:'meta',attrs:{name:'mobile-web-app-capable',content:'yes'},injectTo:'head'}
   ]}
  },
  generateBundle:{
   order:'post',
   handler(_,bundle){
    const manifest={
      id:'./',name:'Deutsch Drill – Ramadan',short_name:'Deutsch Drill',
      description:'تدريب النطق الألماني من A1 إلى B1',
      lang:'ar',dir:'rtl',start_url:'./',scope:'./',display:'standalone',
      background_color:'#101b2c',theme_color:'#101b2c',
      prefer_related_applications:false,
      icons:[{src:'icon-192.png',sizes:'192x192',type:'image/png',purpose:'any maskable'},{src:'icon-512.png',sizes:'512x512',type:'image/png',purpose:'any maskable'}]
    };
    this.emitFile({type:'asset',fileName:'manifest.webmanifest',source:JSON.stringify(manifest,null,2)});
    for(const size of [192,512])this.emitFile({type:'asset',fileName:'icon-'+size+'.png',source:readFileSync(new URL('./icon-'+size+'.png',import.meta.url))});
    const names=[...new Set(['index.html','manifest.webmanifest','icon-192.png','icon-512.png',...Object.keys(bundle).filter(x=>!x.endsWith('.map'))])].sort();
    const hash=createHash('sha256');for(const name of names){const b=bundle[name];hash.update(name);if(b)hash.update(b.type==='chunk'?b.code:b.source)}hash.update(JSON.stringify(manifest));
    const build=hash.digest('hex').slice(0,16);
    const worker=`
const PREFIX='deutsch-drill-shell-';
const CACHE=PREFIX+${JSON.stringify(build)};
const ROOT=new URL(self.registration.scope);
const INDEX=new URL('index.html',ROOT).href;
const ASSETS=${JSON.stringify(names)}.map(x=>new URL(x,ROOT).href);
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(ASSETS.map(url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==ROOT.origin||!url.pathname.startsWith(ROOT.pathname)||request.headers.has('range'))return;
 if(request.mode==='navigate'){
  event.respondWith((async()=>{
   try{const response=await fetch(request,{cache:'no-cache'});if(response.ok)return response;const cached=await caches.match(INDEX,{cacheName:CACHE});return cached||response}
   catch(error){const cached=await caches.match(INDEX,{cacheName:CACHE});if(cached)return cached;throw error}
  })());
  return;
 }
 if(ASSETS.includes(url.href)){
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(request))||fetch(request)})());
 }
});
`;
    this.emitFile({type:'asset',fileName:'sw.js',source:worker});
   }
  }
 }]
});
