// Cache only the application shell. Files selected by the user stay in memory.
const CACHE='pasresi-shell-v20'
const ASSETS=['./','./index.html','./style.css?v=19','./app.mjs?v=19','./icons.mjs','./packing.mjs','./ocr.mjs','./quality.mjs','./export.mjs','./selection.mjs','./status-filter.mjs','./scan-feedback.mjs','./native-pdf.mjs','./native-init.js','./camera-decode.mjs','./print-view.mjs','./photo-view.mjs','./photo-pdf.mjs','./photo-crop.mjs','./crop-view.mjs','./barcode.mjs','./vendor/pdf.min.mjs','./vendor/pdf.worker.min.mjs','./vendor/print.mjs','./vendor/Inter.woff2','./logo.svg','./label-box.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest']
const urls=new Set(ASSETS.map(s=>new URL(s,self.registration.scope).href))
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE)
  await c.addAll(ASSETS)
  await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const keys=await caches.keys()
  await Promise.all(keys.filter(k=>k.startsWith('pasresi-shell-')&&k!==CACHE).map(k=>caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch',e=>{
  const r=e.request
  if(r.method!=='GET'||!urls.has(r.url))return
  e.respondWith(fetch(r,{cache:"no-store"}).catch(async()=> (await (await caches.open(CACHE)).match(r))||Response.error()))
})
