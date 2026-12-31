import assert from 'node:assert/strict';
import {mergeOriginalPdfs,reorderPdf} from '../dist/export.mjs';
import {restorePrinted,rememberPrinted,rememberAttached} from '../dist/selection.mjs';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {PDFDocument,StandardFonts,degrees,rgb}=(await import('../dist/vendor/print.mjs')).default;
const input=[],geom=[];
for(let i=0;i<12;i++){
 const pdf=await PDFDocument.create({updateMetadata:false}),font=await pdf.embedFont(StandardFonts.Helvetica);
 for(let j=0;j<2;j++){
  const p=pdf.addPage([320+i*8,450+j*40]);
  p.drawText('SYNTHETIC-TEST-'+(i+1)+'-'+(j+1),{x:25,y:315,font,size:14});
  p.drawRectangle({x:25,y:200,width:80+i,height:40+j,color:rgb(.1,.2,.3)});
  if(j===1){p.setRotation(degrees(90));p.setCropBox(10,10,300+i*8,460);}
  geom.push({width:p.getWidth(),height:p.getHeight(),rotation:p.getRotation().angle,box:p.getCropBox()});
 }
 const bytes=await pdf.save({useObjectStreams:false});input.push({name:'synthetic-'+i+'.pdf',bytes,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
}
const before=input.map(f=>f.bytes.slice());
const result=await mergeOriginalPdfs(input),doc=await PDFDocument.load(result.bytes);
assert.equal(result.sources.length,12);assert.equal(doc.getPageCount(),24);
for(let i=0;i<12;i++)assert.deepEqual(result.sources[i],{name:input[i].name,first:i*2+1,last:i*2+2,count:2});
for(let i=0;i<24;i++){const p=doc.getPage(i),g=geom[i];assert.equal(p.getWidth(),g.width);assert.equal(p.getHeight(),g.height);assert.equal(p.getRotation().angle,g.rotation);assert.deepEqual(p.getCropBox(),g.box)}
for(let i=0;i<input.length;i++)assert.deepEqual(input[i].bytes,before[i]);
await assert.rejects(()=>mergeOriginalPdfs([input[0],input[0]]),/PDF yang sama dipilih dua kali/);
const mergedAgain=await mergeOriginalPdfs(input);
assert.deepEqual(mergedAgain.fingerprintBytes,result.fingerprintBytes);
const sw=await mergeOriginalPdfs([input[1],input[0],...input.slice(2)]);
assert.notDeepEqual(sw.fingerprintBytes,result.fingerprintBytes);
const singleton=await mergeOriginalPdfs([input[0]]);assert.deepEqual(singleton.bytes,input[0].bytes);
const records=()=>Array.from({length:24},(_,i)=>({page:i+1,done:false,printed:false}));
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
const batch={...result,records:records()};await restorePrinted(batch);rememberPrinted(batch,[batch.records[8]],true);batch.records[8].done=true;rememberAttached(batch);
const reopened={...mergedAgain,records:records()};await restorePrinted(reopened);assert.equal(reopened.records[8].done,true);assert.equal(reopened.records[8].printed,true);
const reordered=await reorderPdf(result.bytes,Array.from({length:24},(_,i)=>24-i));
assert.equal((await PDFDocument.load(reordered)).getPageCount(),24);
if(process.env.PASRESI_RENDER_CHECK==='1'){
 const tmp=await mkdtemp(join(tmpdir(),'pasresi-multi-'));
 for(let i=0;i<input.length;i++)await writeFile(join(tmp,input[i].name),input[i].bytes);
 await writeFile(join(tmp,'merged.pdf'),result.bytes);await writeFile(join(tmp,'reordered.pdf'),reordered);
 console.log('RENDER_PATH='+tmp);
}
console.log('OK · 12 PDFs and 24 original pages merged, sizes/crop/rotation preserved, exact duplicate file rejected, input bytes untouched, checklist fingerprint restored.');
