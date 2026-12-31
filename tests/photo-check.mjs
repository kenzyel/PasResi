import assert from 'node:assert/strict';
import {layout,fit,makePhotoPdf,jpegOrientation} from '../dist/photo-pdf.mjs';
const {PDFDocument}= (await import('../dist/vendor/print.mjs')).default;
const png=new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X4iUAAAAASUVORK5CYII=','base64'));
for(const per of [1,2,4]){
 const slots=layout(10,per);assert.equal(slots.length,10);
 assert.equal(slots.at(-1).sheet+1,Math.ceil(10/per));
 for(const s of slots)for(const r of [0,90,180,270]){
   const f=fit(1000,1500,s,r);
   assert.ok(f.width>0&&f.height>0);
   assert.ok(Math.abs(f.width/f.height-2/3)<0.000001);
   const left=f.x-(r===90?f.height:r===180?f.width:0),bottom=f.y-(r===180?f.height:r===270?f.width:0);
   assert.ok(left>=s.x-1e-8&&bottom>=s.y-1e-8);
   assert.ok(left+(r%180?f.height:f.width)<=s.x+s.width+1e-8&&bottom+(r%180?f.width:f.height)<=s.y+s.height+1e-8);
 }
 const images=Array.from({length:10},(_,i)=>({kind:'png',bytes:png,rotation:[0,90,180,270][i%4]}));
 const result=await makePhotoPdf(images,per),doc=await PDFDocument.load(result);
 assert.equal(doc.getPageCount(),Math.ceil(10/per));
 for(const page of doc.getPages())assert.ok(Math.abs(page.getWidth()-595.276)<.01&&Math.abs(page.getHeight()-841.89)<.01);
}
assert.throws(()=>layout(10,3));assert.throws(()=>layout(0));
assert.equal(jpegOrientation(png),1);
console.log('OK · 10 photos -> 10, 5, or 3 A4 sheets; aspect ratios, bounds, rotations, and output PDF verified.');
