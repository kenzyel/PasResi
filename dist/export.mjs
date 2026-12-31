import {pagesOf} from './packing.mjs'
export const pad=n=>String(n).padStart(2,'0')
export const safe=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9_-]+/gi,'-').replace(/^-|-$/g,'').slice(0,43)||'Resi'

// Change the page tree in a copy of the source only. No overlays, rasterization, or remade labels.
export function pageOrder(plan){
  return [...plan.sorted,...plan.skipped].flatMap(pagesOf)
}
export async function reorderPdf(bytes,order){
  const {PDFDocument,PDFName}=(await import('./vendor/print.mjs')).default
  const src=await PDFDocument.load(bytes,{updateMetadata:false})
  const original=src.getPages().slice()
  if(!original.length||order.length!==original.length||new Set(order).size!==original.length||
    order.some(n=>!Number.isInteger(n)||n<1||n>original.length))
    throw Error('Urutan halaman tidak lengkap.')
  if(order.every((n,i)=>n===i+1))return bytes
  // Moving to a different parent must not change inherited page properties.
  for(const page of original){
    for(const k of ['Resources','MediaBox','CropBox','Rotate']){
      const key=PDFName.of(k)
      if(!page.node.has(key)){
        const inherited=page.node.getInheritableAttribute(key)
        if(inherited)page.node.set(key,inherited)
      }
    }
  }
  for(let i=original.length-1;i>=0;i--)src.removePage(i)
  for(const n of order)src.addPage(original[n-1])
  if(src.getPageCount()!==original.length)throw Error('Jumlah halaman tidak sesuai.')
  return src.save({addDefaultPage:false,updateFieldAppearances:false,useObjectStreams:false,objectsPerTick:110})
}

// Merge copies of original page objects, not screenshots or recreated labels.
// Read source PDFs one at a time, keeping only the merged copy and metadata.
export async function mergeOriginalPdfs(files,onProgress=()=>{}){
  if(!files.length)throw Error('Pilih sedikitnya satu PDF.')
  if(files.length===1){
    const f=files[0],bytes=new Uint8Array(await f.arrayBuffer());
    return {bytes,sources:[],fingerprintBytes:null};
  }
  const {PDFDocument,PDFName}=(await import('./vendor/print.mjs')).default;
  const dest=await PDFDocument.create({updateMetadata:false}),sources=[],fingerprints=[],seen=new Map();
  let first=1;
  for(const [i,f] of files.entries()){
    onProgress(i+1,files.length,f.name);
    try{
      const data=new Uint8Array(await f.arrayBuffer());
      if(globalThis.crypto?.subtle){
        const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
        const key=Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
        if(seen.has(key))throw Error('PDF yang sama dipilih dua kali: '+seen.get(key)+' dan '+f.name+'. Pilih masing-masing satu kali.');
        seen.set(key,f.name);fingerprints.push(hash);
      }
      const doc=await PDFDocument.load(data,{updateMetadata:false});
      const original=doc.getPages(),count=original.length;
      if(!count)throw Error('PDF tidak memiliki halaman.');
      for(const page of original){
        for(const k of ['Resources','MediaBox','CropBox','Rotate']){
          const key=PDFName.of(k);
          if(!page.node.has(key)){const inherited=page.node.getInheritableAttribute(key);if(inherited)page.node.set(key,inherited);}
        }
      }
      const pages=await dest.copyPages(doc,doc.getPageIndices());
      if(pages.length!==count)throw Error('Jumlah halaman tidak sesuai.');
      pages.forEach((page,j)=>{
        const a=original[j],b=page;
        if(a.getWidth()!==b.getWidth()||a.getHeight()!==b.getHeight()||a.getRotation().angle!==b.getRotation().angle||
          JSON.stringify(a.getCropBox())!==JSON.stringify(b.getCropBox()))throw Error('Ukuran atau rotasi halaman berubah.');
        dest.addPage(page);
      });
      sources.push({name:f.name,first,last:first+count-1,count});first+=count;
    }catch(e){throw Error('Tidak dapat menggabungkan '+f.name+': '+(e.message||'PDF tidak dapat dibuka.'));}
    await new Promise(r=>setTimeout(r,0));
  }
  if(dest.getPageCount()!==first-1)throw Error('Satu atau beberapa halaman belum tersalin.');
  const bytes=await dest.save({addDefaultPage:false,updateFieldAppearances:false,useObjectStreams:false,objectsPerTick:120});
  // Ordered exact-file hashes preserve the checklist even across deterministic or nondeterministic PDF packaging.
  let fingerprintBytes=null;
  if(fingerprints.length===files.length){fingerprintBytes=new Uint8Array(12+fingerprints.length*32);fingerprintBytes.set(new TextEncoder().encode('PASRESI-MULT'),0);fingerprints.forEach((h,i)=>fingerprintBytes.set(h,12+i*32));}
  return {bytes,sources,fingerprintBytes};
}

export async function sourceHashes(batch){
  if(batch.fingerprintBytes?.length>=44){
    const hashes=[];
    for(let i=12;i<batch.fingerprintBytes.length;i+=32)hashes.push(batch.fingerprintBytes.slice(i,i+32));
    return hashes;
  }
  if(!globalThis.crypto?.subtle)return [];
  return [new Uint8Array(await crypto.subtle.digest('SHA-256',batch.bytes))];
}
export function joinFingerprints(oldHashes,newHashes){
  if(!oldHashes.length||!newHashes.length)return null;
  const keys=new Set(oldHashes.map(h=>Array.from(h).join(',')));
  for(const h of newHashes){const key=Array.from(h).join(',');if(keys.has(key))throw Error('Ada PDF yang sudah berada di batch ini. Pilih hanya file baru.');keys.add(key);}
  const all=[...oldHashes,...newHashes],out=new Uint8Array(12+all.length*32);out.set(new TextEncoder().encode('PASRESI-MULT'),0);all.forEach((h,i)=>out.set(h,12+i*32));return out;
}
export function appendRecords(oldRecords,newRecords,offset){
  return [...oldRecords,...newRecords.map(r=>({...r,page:r.page+offset,...(r.pages?{pages:r.pages.map(n=>n+offset)}:{})}))];
}
