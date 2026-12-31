// Photo conversion is separate from original-PDF reordering. All photos stay in memory.
export const A4=[595.276,841.89];
export function layout(count,per=2){
  if(![1,2,4].includes(per)||!Number.isInteger(count)||count<1)throw Error('Susunan tidak valid.');
  const [w,h]=A4,cols=per===1?1:2,rows=per===4?2:1,margin=14,gap=10;
  const cw=(w-2*margin-(cols-1)*gap)/cols,ch=(h-2*margin-(rows-1)*gap)/rows;
  return Array.from({length:count},(_,i)=>({sheet:Math.floor(i/per),x:margin+(i%per%cols)*(cw+gap),y:h-margin-(Math.floor(i%per/cols)+1)*ch-Math.floor(i%per/cols)*gap,width:cw,height:ch}));
}
export function fit(width,height,cell,rotation=0){
  if(!(width>0&&height>0))throw Error('Ukuran foto tidak valid.');
  const r=((rotation%360)+360)%360,turn=r===90||r===270;
  const scale=Math.min(cell.width/(turn?height:width),cell.height/(turn?width:height));
  const w=width*scale,h=height*scale,bw=turn?h:w,bh=turn?w:h;
  const x=cell.x+(cell.width-bw)/2,y=cell.y+(cell.height-bh)/2;
  return {x:x+(r===90?h:r===180?w:0),y:y+(r===180?h:r===270?w:0),width:w,height:h,rotation:r};
}
export async function makePhotoPdf(photos,per=2,onProgress=()=>{}){
  const {PDFDocument,degrees}=(await import('./vendor/print.mjs')).default;
  const pdf=await PDFDocument.create();
  const slots=layout(photos.length,per),pages=[];
  for(let i=0;i<photos.length;i++){
    const p=photos[i],slot=slots[i];
    if(!pages[slot.sheet])pages[slot.sheet]=pdf.addPage(A4);
    const image=p.kind==='jpeg'?await pdf.embedJpg(p.bytes):await pdf.embedPng(p.bytes);
    const pos=fit(image.width,image.height,slot,p.rotation||0);
    pages[slot.sheet].drawImage(image,{x:pos.x,y:pos.y,width:pos.width,height:pos.height,rotate:degrees(pos.rotation)});
    onProgress(i+1,photos.length);
  }
  return pdf.save({useObjectStreams:false});
}
// EXIF orientation is applied by the browser decoder. Preserve original JPEG bytes
// only when no non-default EXIF orientation is present; otherwise encode losslessly.
export function jpegOrientation(bytes){
  try{
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(v.getUint16(0)!==0xffd8)return 1;
    let pos=2;
    while(pos+4<=v.byteLength){
      const marker=v.getUint16(pos); if(marker===0xffda||marker===0xffd9)break;
      const len=v.getUint16(pos+2); if(len<2||pos+2+len>v.byteLength)break;
      const start=pos+4;
      if(marker===0xffe1&&len>=16&&v.getUint32(start)===0x45786966&&v.getUint16(start+4)===0){
        const t=start+6,le=v.getUint16(t)===0x4949;
        const offset=t+v.getUint32(t+4,le),n=v.getUint16(offset,le);
        for(let i=0;i<n;i++){const e=offset+2+i*12;if(e+12>v.byteLength)break;if(v.getUint16(e,le)===0x0112)return v.getUint16(e+8,le)||1;}
      }
      pos+=2+len;
    }
  }catch{}
  return 1;
}
export async function prepareImage(file){
  const original=new Uint8Array(await file.arrayBuffer());
  const jpeg=original[0]===0xff&&original[1]===0xd8;
  const png=original[0]===0x89&&original[1]===0x50&&original[2]===0x4e&&original[3]===0x47;
  const url=URL.createObjectURL(file);
  let img;
  try{
    img=new Image();img.src=url;await img.decode();
    if(!img.naturalWidth||!img.naturalHeight)throw Error('Foto tidak dapat dibuka.');
    let bytes=original,kind=jpeg?'jpeg':'png';
    if(!png&&(!jpeg||jpegOrientation(original)!==1)){
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');if(!ctx)throw Error('Perangkat tidak dapat membaca foto ini.');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('Foto terlalu besar.')),'image/png'));
      bytes=new Uint8Array(await blob.arrayBuffer());canvas.width=canvas.height=1;kind='png';
    }
    return {file,name:file.name,bytes,kind,url,width:img.naturalWidth,height:img.naturalHeight,rotation:0};
  }catch(e){URL.revokeObjectURL(url);throw e;}
}
