// Android container handles the original PDF bytes locally, not a re-render.
// The web version continues using its normal browser print/download controls.
export const nativeAvailable=()=>typeof globalThis.PasResiNative?.begin==='function';
let transferring=false;
export async function sendNativePdf(url,name='Resi.pdf',action='print',env=globalThis){
 const bridge=env.PasResiNative;
 if(!bridge||!['print','save'].includes(action)||!String(url).startsWith('blob:'))throw Error('Fungsi PDF Android belum tersedia.');
 if(transferring)throw Error('PDF sedang disiapkan.');
 transferring=true;let token='';
 try{
  const res=await env.fetch(url);if(!res.ok)throw Error('PDF belum siap.');
  const blob=await res.blob();token=bridge.begin(action,name,blob.size);
  if(!token)throw Error('PDF terlalu besar atau tidak dapat dibuka.');
  for(let at=0;at<blob.size;at+=196608){
   const bytes=new Uint8Array(await blob.slice(at,at+196608).arrayBuffer());let binary='';
   for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   if(!bridge.chunk(token,env.btoa(binary)))throw Error('PDF belum dapat disiapkan.');
  }
  if(!bridge.end(token))throw Error('PDF belum selesai disiapkan.');
  token='';
 }finally{if(token)try{bridge.cancel(token)}catch{}transferring=false}
}
export function setupNativePdf({toast}){
 if(!nativeAvailable())return;
 document.documentElement.classList.add('android-app');
 document.addEventListener('click',async e=>{
  const a=e.target.closest('a[href^="blob:"]');
  if(!a)return;
  const name=a.getAttribute('download')||a.dataset.pdfName||'Resi.pdf';
  const action=a.hasAttribute('download')?'save':'print';
  e.preventDefault();try{await sendNativePdf(a.href,name,action)}catch(err){toast(err.message||'PDF belum bisa dibuka.')}
 },true);
}
