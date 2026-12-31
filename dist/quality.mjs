// Digital barcode QA. No label or barcode is uploaded; checks actual rendered PDF pixels.
import {layout} from './photo-pdf.mjs';
const unique=a=>[...new Set(a.map(v=>String(v??'').trim()).filter(Boolean))];
export function compareCodes(before,after){
 const expected=unique(before),seen=unique(after),missing=expected.filter(c=>!seen.includes(c)),extra=seen.filter(c=>!expected.includes(c));
 return {status:!expected.length?'unknown':missing.length||extra.length?'warn':'ok',count:expected.length,found:seen.length,missing:missing.length,extra:extra.length};
}
let detectorPromise,libraryPromise;
async function nativeDetector(){
 if(typeof globalThis.BarcodeDetector!=='function')return null;
 try{return new BarcodeDetector({formats:await BarcodeDetector.getSupportedFormats()});}catch{return null;}
}
async function zxing(){
 if(globalThis.ZXing)return globalThis.ZXing;
 if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
  const s=document.createElement('script');s.src=new URL('./vendor/barcode/zxing.min.js',import.meta.url).href;
  s.onload=()=>globalThis.ZXing?resolve(globalThis.ZXing):reject(Error('Pembaca barcode belum tersedia.'));
  s.onerror=()=>reject(Error('Pembaca barcode belum dapat dimuat.'));document.head.append(s);
 });
 return libraryPromise;
}
function cutCanvas(source,x,y,w,h,max=2400){
 const scale=Math.min(1,max/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale));
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,x,y,w,h,0,0,c.width,c.height);return c;
}
function zxingRead(Z,canvas){
 const ctx=canvas.getContext('2d',{willReadFrequently:true}),rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,gray=new Uint8ClampedArray(canvas.width*canvas.height);
 for(let i=0,j=0;i<rgba.length;i+=4,j++)gray[j]=(rgba[i]+2*rgba[i+1]+rgba[i+2])>>2;
 const hints=new Map();hints.set(Z.DecodeHintType.TRY_HARDER,true);
 const reader=new Z.MultiFormatReader();
 try{return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(gray,canvas.width,canvas.height))),hints).getText();}catch{return '';}finally{reader.reset();}
}
export async function readCodes(canvas,expected=[]){
 detectorPromise ||= nativeDetector();const detector=await detectorPromise,values=[];
 if(detector){try{for(const hit of await detector.detect(canvas))if(hit.rawValue)values.push(hit.rawValue);if(values.length&&(!expected.length||expected.every(x=>values.includes(x))))return unique(values);}catch{}}
 // Supplement native detection with an independent reader on overlapping
 // regions, especially for documents with both 1D barcodes and QR codes.
 const Z=await zxing().catch(()=>null);if(!Z)return unique(values);
 const w=canvas.width,h=canvas.height;
 const regions=[[0,0,1,1],[0,0,1,.62],[0,.38,1,.62],[0,0,.62,1],[.38,0,.62,1],[0,0,.64,.64],[.36,0,.64,.64],[0,.36,.64,.64],[.36,.36,.64,.64]];
 for(const [x,y,a,b] of regions){
  const c=cutCanvas(canvas,x*w,y*h,a*w,b*h,1900);
  const value=zxingRead(Z,c);if(value)values.push(value);
  c.width=c.height=1;
  if(expected.length&&expected.every(x=>values.includes(x)))break;
 }
 return unique(values);
}
async function sourceCanvas(photo){
 const img=new Image();img.src=(photo.original||photo).url;await img.decode();return cutCanvas(img,0,0,img.naturalWidth,img.naturalHeight,2500);
}
async function openPdf(bytes){
 const pdf=await import('./vendor/pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
 return pdf.getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:true,standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href}).promise;
}
async function renderPage(doc,n,dpi){
 const page=await doc.getPage(n),vp=page.getViewport({scale:dpi/72}),c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
 await page.render({canvasContext:c.getContext('2d',{willReadFrequently:true}),viewport:vp,background:'white'}).promise;page.cleanup();return c;
}
export async function verifyPhotoPdf(bytes,photos,per,onProgress=()=>{}){
 const slots=layout(photos.length,per),doc=await openPdf(bytes),results=[];
 try{
  for(let s=0;s<doc.numPages;s++){
   const page203=await renderPage(doc,s+1,203),page300=await renderPage(doc,s+1,300);
   try{
    for(let i=s*per;i<Math.min(photos.length,(s+1)*per);i++){
     onProgress(i+1,photos.length);const p=await sourceCanvas(photos[i]);let source;try{source=await readCodes(p);}finally{p.width=p.height=1;}
     const bounds=slots[i];
     const read=async(canvas,dpi)=>{const k=dpi/72,c=cutCanvas(canvas,bounds.x*k,(841.89-bounds.y-bounds.height)*k,bounds.width*k,bounds.height*k,2400);try{return await readCodes(c,source);}finally{c.width=c.height=1;}};
     const a=compareCodes(source,await read(page203,203)),b=compareCodes(source,await read(page300,300));
     results.push({name:photos[i].name,sheet:s+1,source:source.length,at203:a,at300:b,status:a.status==='ok'&&b.status==='ok'?'ok':a.status==='unknown'?'unknown':'warn'});
    }
   }finally{page203.width=page203.height=page300.width=page300.height=1;}
  }
 }finally{await doc.destroy();}
 return results;
}
export async function verifyPdfCodes(bytes,expected,onProgress=()=>{}){
 const doc=await openPdf(bytes),results=[];
 try{
  for(let i=0;i<doc.numPages;i++){
   onProgress(i+1,doc.numPages);
   const codes=expected[i]||[];
   if(!codes.length){results.push({page:i+1,status:'unknown',source:0});continue;}
   const c=await renderPage(doc,i+1,300);
   try{const detected=await readCodes(c,codes);const missing=codes.filter(x=>!detected.some(y=>y.trim().toUpperCase()===x.trim().toUpperCase()));results.push({page:i+1,status:missing.length?'warn':'ok',source:codes.length,missing:missing.length});}finally{c.width=c.height=1;}
  }
 }finally{await doc.destroy();}
 return results;
}
