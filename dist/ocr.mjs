// OCR engine is loaded only when a PDF page has no selectable text.
// Worker, WASM and language data are served as static local assets, not a remote OCR service.
let worker=null,progressListener=()=>{};
export function parseTsv(tsv,scale=1){
 const lines=String(tsv||'').split(/\r?\n/).slice(1),out=[];
 for(const line of lines){
  const a=line.split('\t');if(a[0]!=='5'||a.length<12)continue;
  const [left,top,width,height,conf]=a.slice(6,11).map(Number),str=a.slice(11).join('\t').trim();
  if(!str||![left,top,width,height,conf].every(Number.isFinite)||width<=0||height<=0)continue;
  out.push({str,x:left/scale,y:(top+height/2)/scale,h:height/scale,w:width/scale,conf});
 }
 return out;
}
export async function prepareOcr(onProgress=()=>{}){
 progressListener=onProgress;
 if(worker)return worker;
 const base=new URL('./vendor/ocr/',import.meta.url).href.replace(/\/$/,'');
 const {default:T}=await import('./vendor/ocr/tesseract.esm.min.mjs');
 worker=await T.createWorker('eng',1,{workerPath:base+'/worker.min.js',corePath:base,langPath:base,workerBlobURL:false,gzip:true,cacheMethod:'none',logger:m=>{if(m.status&&Number.isFinite(m.progress))progressListener(m.status,m.progress);}});
 await worker.setParameters({tessedit_pageseg_mode:'6',preserve_interword_spaces:'1'});
 return worker;
}
export async function ocrPage(page,onProgress=()=>{}){
 const w=await prepareOcr(onProgress),base=page.getViewport({scale:1});
 const scale=Math.min(3,Math.sqrt(6000000/(base.width*base.height)));
 const vp=page.getViewport({scale}),canvas=document.createElement('canvas');
 canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
 try{
  const context=canvas.getContext('2d',{willReadFrequently:true});
  await page.render({canvasContext:context,viewport:vp,background:'white'}).promise;
  const res=await w.recognize(canvas,{}, {text:true,tsv:true});
  return parseTsv(res.data.tsv,scale);
 }finally{canvas.width=canvas.height=1;}
}
export async function stopOcr(){const w=worker;worker=null;progressListener=()=>{};if(w)await w.terminate().catch(()=>{});}
