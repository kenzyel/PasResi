import {detectPhoto,fullFrame,validQuad,warpPhoto} from './photo-crop.mjs';
import {icon as I} from './icons.mjs';
export function createCropEditor({onApply,toast}){
 const dialog=document.createElement('dialog');dialog.className='crop-dialog';dialog.setAttribute('aria-label','Rapikan foto resi');document.body.append(dialog);
 let source=null,index=-1,points=fullFrame(),proposed=null,chosen=null,busy=false,drag=-1;
 const $=q=>dialog.querySelector(q);
 const clearPreview=()=>{if(chosen){URL.revokeObjectURL(chosen.url);chosen=null;}const prev=$('#crop-preview');if(prev){prev.hidden=true;prev.removeAttribute('src');}const apply=$('[data-crop="apply"]');if(apply)apply.disabled=true;};
 function setStatus(t){const e=$('#crop-status');if(e)e.textContent=t;}
 function renderPoints(){
  const poly=$('#crop-shape');if(!poly)return;
  const coords=points.map(p=>[p[0]*1000,p[1]*1000]);
  poly.setAttribute('points',coords.map(p=>p.join(',')).join(' '));
  dialog.querySelectorAll('[data-corner]').forEach((el,i)=>{el.setAttribute('cx',coords[i][0]);el.setAttribute('cy',coords[i][1]);});
 }
 function close(){
  if(busy)return;clearPreview();if(dialog.open)dialog.close();dialog.innerHTML='';source=null;index=-1;drag=-1;
 }
 async function begin(photo,i){
  if(busy||dialog.open)return;
  source=photo;index=i;points=fullFrame();proposed=null;chosen=null;
  dialog.innerHTML=`<div class="dhead"><h2>Rapikan foto resi</h2><button type="button" data-crop="close" aria-label="Tutup" class="iconbtn">${I('X',20)}</button></div><div class="dbody"><p class="description">Pastikan semua sudut resi, tulisan, dan barcode berada di dalam garis. Geser titik jika perlu.</p><div class="crop-sheet"><img id="crop-original" alt="Foto asli dan batas potong"><svg class="crop-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-label="Empat sudut area yang dipertahankan"><polygon id="crop-shape" fill="#2563eb26" stroke="#3b82f6" stroke-width="4" vector-effect="non-scaling-stroke"></polygon>${[0,1,2,3].map(i=>`<circle data-corner="${i}" role="slider" aria-label="Sudut ${i+1}, gunakan tombol panah untuk menggeser" tabindex="0" r="42" fill="#2563eb" stroke="white" stroke-width="8" vector-effect="non-scaling-stroke"></circle>`).join('')}</svg></div><p id="crop-status" role="status" aria-live="polite">Mendeteksi batas kertas…</p><div class="crop-controls"><button type="button" class="outline" data-crop="auto">${I('ScanLine',18)} Deteksi otomatis</button><button type="button" class="outline" data-crop="reset">${I('RotateCcw',18)} Seluruh foto</button></div><div class="crop-preview-area"><img id="crop-preview" alt="Pratinjau potongan dan pelurusan" hidden></div></div><div class="dfoot"><button type="button" class="outline" data-crop="preview">Pratinjau hasil</button><button type="button" class="primary" data-crop="apply" disabled>Gunakan hasil</button></div>`;
  $('#crop-original').src=source.url;dialog.showModal();renderPoints();await auto();
 }
 async function auto(){
  if(busy||!source)return;busy=true;clearPreview();setStatus('Mendeteksi batas kertas…');
  try{proposed=await detectPhoto(source);points=proposed||fullFrame();renderPoints();setStatus(proposed?'Batas resi terdeteksi. Periksa dan sesuaikan sudut sebelum melihat hasil.':'Batas kertas belum jelas. Foto asli dipertahankan; geser empat sudut sendiri jika ingin memotong.');}
  catch{setStatus('Deteksi tidak berhasil. Gunakan foto asli atau sesuaikan sudut secara manual.');}
  busy=false;
 }
 async function preview(){
  if(busy||!source)return;
  if(!validQuad(points)){setStatus('Empat sudut belum valid. Pastikan tidak saling bersilangan.');return;}
  busy=true;clearPreview();setStatus('Meluruskan foto…');await new Promise(r=>setTimeout(r,30));
  try{chosen=await warpPhoto(source,points);const img=$('#crop-preview');img.src=chosen.url;img.hidden=false;$('[data-crop="apply"]').disabled=false;setStatus('Pratinjau siap. Pastikan barcode dan seluruh tulisan masih terlihat sebelum menggunakan hasil.');img.scrollIntoView({block:'nearest'});}
  catch(e){setStatus(e.message||'Foto belum bisa dirapikan.');}
  busy=false;
 }
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 dialog.addEventListener('click',e=>{
  const t=e.target.closest('[data-crop]');if(!t||busy)return;
  switch(t.dataset.crop){
   case 'close':close();break;
   case 'auto':auto();break;
   case 'reset':clearPreview();points=fullFrame();renderPoints();setStatus('Seluruh foto dipertahankan. Geser sudut jika ingin menyesuaikan.');break;
   case 'preview':preview();break;
   case 'apply':if(chosen){const replacement=chosen;chosen=null;onApply(index,replacement);close();toast('Foto dirapikan. Foto asli tetap tersedia.');}break;
  }
 });
 dialog.addEventListener('pointerdown',e=>{
  const el=e.target.closest('[data-corner]');if(!el||busy)return;e.preventDefault();drag=Number(el.dataset.corner);el.setPointerCapture(e.pointerId);clearPreview();
 });
 dialog.addEventListener('pointermove',e=>{
  if(drag<0||busy)return;const box=$('.crop-overlay').getBoundingClientRect();points[drag]=[Math.max(0,Math.min(1,(e.clientX-box.left)/box.width)),Math.max(0,Math.min(1,(e.clientY-box.top)/box.height))];renderPoints();
 });
 for(const name of ['pointerup','pointercancel','lostpointercapture'])dialog.addEventListener(name,()=>{if(drag>=0){drag=-1;setStatus(validQuad(points)?'Sudut disesuaikan. Lihat pratinjau hasil.':'Sudut belum valid; hindari garis yang bersilangan.');}});
 dialog.addEventListener('keydown',e=>{
  const c=e.target.closest('[data-corner]');if(!c||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||busy)return;e.preventDefault();const i=Number(c.dataset.corner),d=e.shiftKey?.025:.006;
  points[i]=[Math.max(0,Math.min(1,points[i][0]+(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0))),Math.max(0,Math.min(1,points[i][1]+(e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0)))];clearPreview();renderPoints();
 });
 return {open:begin};
}
