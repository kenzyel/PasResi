import {icon as I} from './icons.mjs';
import {layout,fit,makePhotoPdf,prepareImage} from './photo-pdf.mjs';
import {createCropEditor} from './crop-view.mjs';
import {detectPhoto,warpPhoto} from './photo-crop.mjs';
const $=(s,r=document)=>r.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
export function createPhotoUI({onHome,onOpen,toast}){
 const root=$('#photo-view');
 let active=false,photos=[],per=2,working=false,sheet=0,result=null;
 const original=p=>p.original||p;
 const release=p=>{URL.revokeObjectURL(p.url);if(p.original&&p.original.url!==p.url)URL.revokeObjectURL(p.original.url);};
 function applyCrop(i,replacement){
   const p=photos[i];if(!p){URL.revokeObjectURL(replacement.url);return;}
   const base=original(p);if(p.original)URL.revokeObjectURL(p.url);
   photos[i]={...p,...replacement,original:base};dirty();
 }
 const editor=createCropEditor({onApply:applyCrop,toast});
 const clearResult=()=>{if(result){URL.revokeObjectURL(result.url);result=null}};
 const dirty=()=>{clearResult();sheet=Math.min(sheet,Math.max(0,Math.ceil(photos.length/per)-1));render()};
 const btn=(act,label,icon='',cls='outline',idx='')=>`<button class="${cls}" type="button" data-photo="${act}" data-idx="${idx}">${icon?I(icon,18):''}${label}</button>`;
 const icon=(act,label,symbol,idx,disabled=false)=>`<button type="button" class="iconbtn" title="${label}" aria-label="${label}" data-photo="${act}" data-idx="${idx}" ${disabled?'disabled':''}>${I(symbol,20)}</button>`;
 function qualityMarkup(){
  if(!result)return '';
  const results=result.quality;
  if(!results)return '<p class="smallnote">Periksa barcode pada PDF akhir di resolusi 203 dan 300 dpi sebelum mencetak.</p>'+btn('quality','Periksa barcode','ScanBarcode','outline full');
  const ok=results.filter(x=>x.status==='ok').length,warn=results.filter(x=>x.status==='warn').length,unknown=results.length-ok-warn;
  return `<div class="quality-box"><b>${ok} foto cocok · ${warn} perlu dicek · ${unknown} belum terbaca</b><p>Kode yang terdeteksi pada foto asli dibandingkan pada PDF akhir. Ini tes digital, bukan jaminan hasil printer fisik.</p><details><summary>Rincian per foto</summary>${results.map((r,i)=>`<div class="quality-line ${r.status}"><span>${i+1}. ${esc(r.name)} · hal. ${r.sheet}</span><b>${r.status==='ok'?'Cocok':r.status==='warn'?'Periksa':'Belum terbaca'}</b><small>Asli ${r.source} kode · 203 dpi ${r.at203.found} · 300 dpi ${r.at300.found}</small></div>`).join('')}</details>${btn('quality','Periksa ulang','RefreshCw','outline full')}</div>`;
 }
 async function qualityCheck(){
  if(!result||working)return;
  const current=result;working=true;render();
  try{const {verifyPhotoPdf}=await import('./quality.mjs');current.quality=await verifyPhotoPdf(current.bytes,photos,per,(i,n)=>{$('.photo-status',root).textContent=`Memeriksa barcode foto ${i} dari ${n}…`;});toast('Pemeriksaan barcode selesai. Lihat rinciannya.')}
  catch(e){toast('Pemeriksaan barcode belum berhasil. Coba lagi atau periksa secara manual.');}
  finally{working=false;render();$('.photo-output',root)?.scrollIntoView({block:'nearest'});}
 }
 function render(){
  if(!active)return;const count=photos.length,pages=Math.ceil(count/per),slots=count?layout(count,per):[];
  root.innerHTML=`<div class="photo-heading"><div><button data-photo="back" class="text">${I('ChevronLeft',18)} Beranda</button><h1>Foto ke PDF</h1><p>Gabungkan foto resi tanpa mengetik ulang atau mengubah isi.</p></div>${btn('choose','Tambah foto','Plus','primary')}</div>
  <input type="file" id="photo-input" accept="image/*,.heic,.heif" multiple hidden>
  ${count?`<div class="photo-grid"><section class="photo-panel"><div class="photo-title"><div><span class="step-label">LANGKAH 1</span><h2>Siapkan ${count} foto</h2><p>Rapikan dan atur urutannya.</p></div>${btn('clear','Hapus semua','Trash2','text')}</div><div class="photo-crop-toolbar">${btn('auto-all','Rapikan semua otomatis','ScanLine','outline full')}<p>Gunakan hanya bila batas kertas dapat dideteksi. Periksa pratinjau sebelum mencetak.</p></div><div id="photo-list">${photos.map((p,i)=>`<article class="photo-row"><div class="photo-thumb"><img src="${p.url}" alt="Foto resi ${i+1}" style="transform:rotate(${-p.rotation}deg)"></div><div class="photo-copy"><b>${i+1}. ${esc(p.name)}</b><small>${p.width} × ${p.height} px ${p.original?' · Dirapikan':''}</small><div class="photo-controls">${icon('up','Pindah ke atas','ChevronUp',i,i===0)}${icon('down','Pindah ke bawah','ChevronDown',i,i===count-1)}${icon('rotate','Putar 90 derajat','RotateCcw',i)}${icon('remove','Hapus foto','Trash2',i)}</div><div class="photo-edit-actions">${btn('crop','Rapikan','ScanLine','text',i)}${p.original?btn('restore-photo','Foto asli','RotateCcw','text',i):''}</div></div></article>`).join('')}</div></section><section class="photo-panel layout-panel"><div class="photo-title"><div><span class="step-label">LANGKAH 2</span><h2>Susun &amp; buat PDF</h2><p>Pilih jumlah resi per lembar A4.</p></div></div><div class="layout-options">${[1,2,4].map(n=>`<button data-photo="per" data-idx="${n}" aria-pressed="${per===n}"><span>${n}</span> resi</button>`).join('')}</div><div class="sheet-preview" aria-label="Pratinjau halaman A4">${slots.map((s,i)=>s.sheet===sheet?`<div class="sheet-slot" style="left:${s.x/595.276*100}%;top:${(841.89-s.y-s.height)/841.89*100}%;width:${s.width/595.276*100}%;height:${s.height/841.89*100}%"><img src="${photos[i].url}" alt="Resi ${i+1}" style="transform:rotate(${-photos[i].rotation}deg);width:${fit(photos[i].width,photos[i].height,s,photos[i].rotation).width/s.width*100}%;height:${fit(photos[i].width,photos[i].height,s,photos[i].rotation).height/s.height*100}%"></div>`:'').join('')}</div><div class="sheet-control">${icon('prev','Halaman sebelumnya','ChevronLeft','',sheet===0)}<span>Halaman ${sheet+1} dari ${pages}</span>${icon('next','Halaman berikutnya','ChevronRight','',sheet>=pages-1)}</div><div class="photo-summary"><b>${count} foto · ${pages} lembar A4</b><p>Hanya foto yang kamu rapikan akan dipotong. Cek seluruh tulisan dan barcode pada pratinjau, terutama 4 resi per lembar.</p></div>${btn('generate','Buat PDF','FileCheck2','primary full')}${result?`<div class="photo-output" role="status"><span class="step-label">LANGKAH 3</span><b>Periksa &amp; cetak PDF</b>${qualityMarkup()}<div class="actions"><a class="outline" target="_blank" rel="noopener" href="${result.url}">${I('Printer',18)}Buka / Cetak</a><a class="primary" download="Resi-Foto-A4.pdf" href="${result.url}">${I('Download',18)}Unduh PDF</a></div><p>Buka PDF lalu gunakan menu Cetak. Pastikan ukuran A4 dan skala 100%.</p></div>`:''}</section></div>`:`<button class="photo-empty" data-photo="choose"><span class="workflow-icon green">${I('Camera',30)}</span><b>Pilih beberapa foto resi</b><span>JPG, PNG, WebP, atau format foto yang didukung perangkat.</span><span class="primary">${I('Plus',18)} Pilih foto</span></button>`}
  <div class="photo-status" role="status" aria-live="polite"></div>`;
  if(working)root.querySelectorAll('button,input').forEach(el=>el.disabled=true);
 }
 async function add(files){
  if(working||!files.length)return;working=true;clearResult();render();let failed=[];
  try{for(const [i,f] of files.entries()){
    $('.photo-status',root).textContent=`Membaca foto ${i+1} dari ${files.length}…`;
    try{photos.push(await prepareImage(f));}catch{failed.push(f.name);}
  }}finally{working=false;dirty();if(failed.length){$('.photo-status',root).textContent=`Tidak dapat membuka ${failed.length} foto: ${failed.join(', ')}. Coba ubah ke JPG atau PNG.`;}}
 }
 async function generate(){
  if(working||!photos.length)return;clearResult();working=true;render();
  try{
    const pdf=await makePhotoPdf(photos,per,(i,n)=>{$('.photo-status',root).textContent=`Membuat PDF: ${i}/${n} foto…`});
    result={url:URL.createObjectURL(new Blob([pdf],{type:'application/pdf'})),bytes:pdf,quality:null};toast('PDF siap dibuka atau diunduh.');
  }catch(e){working=false;render();$('.photo-status',root).textContent='PDF belum berhasil dibuat. Coba kurangi jumlah foto atau ubah foto ke JPG/PNG.';return;}
  working=false;render();$('.photo-output',root)?.scrollIntoView({block:'nearest'});
 }
 async function autoAll(){
  if(working||!photos.length)return;
  working=true;clearResult();render();let changed=0,skipped=0;
  for(let i=0;i<photos.length;i++){
   const p=photos[i];if(p.original){skipped++;continue;}
   $('.photo-status',root).textContent=`Merapikan foto ${i+1} dari ${photos.length}…`;
   try{const quad=await detectPhoto(p);if(!quad){skipped++;continue;}await new Promise(r=>setTimeout(r,10));const cropped=await warpPhoto(p,quad);photos[i]={...p,...cropped,original:p};changed++;}
   catch{skipped++;}
  }
  working=false;dirty();$('.photo-status',root).textContent=`${changed} foto dirapikan, ${skipped} dilewati. Cek pratinjau tiap resi; tekan Foto asli untuk mengembalikan.`;
 }
 function close(){if(working)return;photos.forEach(release);photos=[];clearResult();active=false;root.hidden=true;root.innerHTML='';per=2;sheet=0;onHome();}
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-photo]');if(!b||working)return;
  const i=Number(b.dataset.idx),act=b.dataset.photo;
  if(act==='choose'){const f=$('#photo-input',root);f.value='';f.click();return;}
  if(act==='back'){if(!photos.length||confirm('Kembali ke beranda dan kosongkan foto?'))close();return;}
  if(act==='generate'){generate();return;}
  if(act==='quality'){qualityCheck();return;}
  if(act==='crop'&&photos[i]){editor.open(original(photos[i]),i);return;}
  if(act==='auto-all'){autoAll();return;}
  if(act==='restore-photo'&&photos[i]?.original){const p=photos[i];URL.revokeObjectURL(p.url);photos[i]={...p.original,rotation:p.rotation};dirty();return;}
  if(act==='prev'||act==='next'){sheet+=act==='prev'?-1:1;render();return;}
  if(act==='per')per=i;
  if(act==='up'&&i>0)[photos[i],photos[i-1]]=[photos[i-1],photos[i]];
  if(act==='down'&&i<photos.length-1)[photos[i],photos[i+1]]=[photos[i+1],photos[i]];
  if(act==='rotate')photos[i].rotation=(photos[i].rotation+270)%360;
  if(act==='remove'){release(photos[i]);photos.splice(i,1);}
  if(act==='clear'){if(!confirm('Hapus semua foto dari daftar?'))return;photos.forEach(release);photos=[];}
  dirty();
 });
 root.addEventListener('change',e=>{if(e.target.id==='photo-input')add([...e.target.files]);});
 root.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
 root.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();add([...e.dataTransfer.files]);});
 return {get active(){return active},open(files=[]){active=true;root.hidden=false;onOpen();render();if(files.length)add(files);else window.scrollTo(0,0);},close};
}
