import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {sendNativePdf} from '../dist/native-pdf.mjs';
import {decodeGray} from '../dist/camera-decode.mjs';
const Z=createRequire(import.meta.url)('../dist/vendor/barcode/zxing.min.js');
const matrix=new Z.QRCodeWriter().encode('PASRESI-APK-SYNTHETIC',Z.BarcodeFormat.QR_CODE,300,300,new Map());
const w=matrix.getWidth(),h=matrix.getHeight(),gray=new Uint8ClampedArray(w*h);
for(let y=0;y<h;y++)for(let x=0;x<w;x++)gray[y*w+x]=matrix.get(x,y)?0:255;
assert.equal(decodeGray(Z,gray,w,h),'PASRESI-APK-SYNTHETIC');
const bytes=new Uint8Array(500000);bytes.set(new TextEncoder().encode('%PDF-1.7'));for(let i=8;i<bytes.length;i++)bytes[i]=i%256;
let op,chunks=[],ended=false,cancelled=false;
const env={fetch:async()=>({ok:true,blob:async()=>new Blob([bytes],{type:'application/pdf'})}),btoa,PasResiNative:{
 begin(action,name,size){op=action;assert.equal(name,'Test.pdf');assert.equal(size,bytes.length);return 't'},
 chunk(id,b64){assert.equal(id,'t');assert.ok(b64.length<=400000);chunks.push(Buffer.from(b64,'base64'));return true},
 end(id){assert.equal(id,'t');ended=true;return true},cancel(){cancelled=true}
}};
await sendNativePdf('blob:synthetic','Test.pdf','print',env);
assert.equal(op,'print');assert.ok(ended);assert.equal(cancelled,false);assert.deepEqual(Buffer.concat(chunks),Buffer.from(bytes));
chunks=[];await sendNativePdf('blob:synthetic','Test.pdf','save',env);assert.equal(op,'save');assert.deepEqual(Buffer.concat(chunks),Buffer.from(bytes));
env.PasResiNative.chunk=()=>false;
await assert.rejects(()=>sendNativePdf('blob:synthetic','Test.pdf','save',env));assert.equal(cancelled,true);
await assert.rejects(()=>sendNativePdf('https://example.org/other.pdf','Test.pdf','save',env));
console.log('OK · WebView camera fallback decoder, exact original PDF bytes across multiple native chunks, save/print, invalid URL and failure cancellation.');
