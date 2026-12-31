import {icon as I} from './icons.mjs'
import {createPrintUI} from './print-view.mjs'
import {restorePrinted,rememberPrinted,printedCount,rememberAttached,clearChecklist} from './selection.mjs'
import {groupRecords,openPdf,openDocument,qty,pieces,item,identity,clean,variant,warning,key,unitOf,pagesOf,originalSpan,printedSpan,nameOf,lineTitle,CARRIERS,carrierOf,carrierLabel} from './packing.mjs'
import {reorderPdf,pageOrder,safe,pad,mergeOriginalPdfs,sourceHashes,joinFingerprints,appendRecords} from './export.mjs'
import {createPhotoUI} from './photo-view.mjs'
import {STATUSES,statusCounts,visibleGroups} from './status-filter.mjs'
import {setupNativePdf,nativeAvailable} from './native-pdf.mjs'
import {createFeedback,feedbackKind} from './scan-feedback.mjs'
import {lookupCodes,normalizeCode,createBarcodeScanner} from './barcode.mjs'
const $=(q,scope=document)=>scope.querySelector(q)
const dialog=$('#modal')
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
const idOf=r=>r.awb||(r.pickup?'Sameday · '+r.pickup:'ID '+r.order)
const btn=(act,txt,ico='',cls='outline',id='')=>`<button class="${cls}" data-act="${act}" data-id="${id}" type="button">${ico?I(ico,18):''}${txt}</button>`
const ico=(act,title,icon,id='',cls='iconbtn')=>`<button type="button" class="${cls}" title="${esc(title)}" aria-label="${esc(title)}" data-act="${act}" data-id="${id}">${I(icon,19)}</button>`
const section=$('#results'),bar=$('#filebar'),intro=$('#intro')
let appendMode=false,qualityJob=null;
let batch=null,plan,mode='product',search='',statusFilter='all',toaster,installPrompt,busy=false,revision=0,saveUrl='',activeRender=null
let lookupActive=false,lookupRow=null,lookupValues=[],ignoreCamera=new Set()
const feedback=createFeedback();let lastFeedback='',lastFeedbackAt=0;
const scanner=createBarcodeScanner({root:dialog,onResult:scanHits,onError:scanError,continuous:true})
const printer=createPrintUI({dialog,modal,progress,finish:()=>{busy=false},notify,mark:markPrinted,toast})
const state=()=>batch?.records||[]
const photo=createPhotoUI({onHome:()=>render(),onOpen:()=>{intro.hidden=true;bar.hidden=true;section.hidden=true},toast})
const findRow=page=>state().find(r=>r.page===Number(page))
const resetSearch=()=>{search='';statusFilter='all'}
setupNativePdf({toast});
document.querySelectorAll('i[data-i]').forEach(el=>el.outerHTML=I(el.dataset.i,el.parentNode.matches('.privacy,footer span')?16:19))
function toast(text){
  const el=$('#toast');el.textContent=text;el.hidden=false
  clearTimeout(toaster);toaster=setTimeout(()=>el.hidden=true,3500)
}
function cleanDialog(){
  scanner.stop();feedback.stop();lastFeedback='';lookupActive=false;lookupRow=null;lookupValues=[];ignoreCamera.clear()
  printer.dispose();qualityJob=null
  revision++
  if(activeRender){activeRender.cancel();activeRender=null}
  if(saveUrl){const url=saveUrl;setTimeout(()=>URL.revokeObjectURL(url),60000);saveUrl=''}
}
function close(){if(busy)return;cleanDialog();printer.reset();dialog.close();dialog.innerHTML='';document.body.classList.remove('locked')}
function modal(title,body,opts={}){
  cleanDialog()
  dialog.className=opts.size||''
  dialog.innerHTML=`<div class="dhead"><h2 id="modal-title">${esc(title)}</h2>${opts.hold?'':ico('close','Tutup','X')}</div><div class="dbody">${body}</div>${opts.foot?'<div class="dfoot">'+opts.foot+'</div>':''}`
  if(!dialog.open)dialog.showModal()
  document.body.classList.add('locked');$('.dbody',dialog).scrollTop=0
  return revision
}
function progress(title,desc){
  busy=true
  modal(title,`<div class="loader">${I('LoaderCircle',28)}<span id="progress">${esc(desc)}</span></div>`,{hold:true})
}
function notify(title,desc){busy=false;modal(title,`<p class="description">${esc(desc)}</p>`,{foot:btn('close','Mengerti','','primary')})}
document.addEventListener('visibilitychange',()=>{if(document.hidden)scanner.stop()});window.addEventListener('pagehide',()=>scanner.stop());
dialog.addEventListener('cancel',ev=>{ev.preventDefault();close()})
dialog.addEventListener('click',ev=>{if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close()}})
function pill(n,unit){return `<span class="pill tone${Math.min(4,n)}">${n} ${unit}</span>`}
function sourceNote(r){
  if(!batch?.sources?.length)return '';
  const labels=pagesOf(r).map(n=>{const f=batch.sources.find(x=>n>=x.first&&n<=x.last);return f?f.name+' · halaman '+(n-f.first+1):'';}).filter(Boolean);
  return labels.length?`<div class="source-note">${I('FileText',16)}<span>${labels.map(esc).join('<br>')}</span></div>`:'';
}
function carrierBadge(r){return `<div class="carrier-note"><span><b>Ekspedisi: ${esc(carrierLabel(r))}</b>${r.carrierSource==='pattern'?'<small> · Berdasarkan pola resi, cek jika perlu</small>':''}</span>${btn('edit-carrier','Ubah','SquarePen','text',r.page)}</div>`;}
function editCarrier(page){
  const r=findRow(page);if(!r)return;
  const options=['',...CARRIERS].map(x=>`<option value="${esc(x)}" ${r.carrier===x?'selected':''}>${esc(x||'Belum diketahui')}</option>`).join('');
  modal('Atur ekspedisi',`<p class="description">Hanya mengubah pengelompokan di PasResi, bukan isi label.</p><form class="editform" id="carrier-form" data-page="${r.page}"><label>Ekspedisi<select name="carrier">${options}</select></label><label>Layanan (opsional)<input name="service" maxlength="50" value="${esc(r.service||'')}" placeholder="Misalnya EZ, ECO, Sameday"></label></form>`,{foot:btn('view','Kembali','','outline',r.page)+'<button class="primary" form="carrier-form">Simpan</button>'});
}
function packageNote(r){
  const note=pagesOf(r).length>1?`<div class="combined">${I('Files',18)}<span>Halaman ${originalSpan(r)} adalah satu pesanan. Tempel satu resi saja.</span></div>`:''
  const pickup=r.pickup?`<p class="smallnote">Kode pengambilan <b>${esc(r.pickup)}</b> · ID ${esc(r.order)}</p>`:''
  return note+sourceNote(r)+carrierBadge(r)+pickup+(r.note?`<div class="message"><b>Catatan pembeli</b> ${esc(r.note)}</div>`:'')
}
function special(){
  if(!batch)return ''
  const linked=plan.sorted.filter(r=>pagesOf(r).length>1)
  const summary=[]
  if(linked.length){
    const one=linked[0]
    const explain=linked.length===1?'Halaman asal '+originalSpan(one)+' tetap bersama di halaman cetak '+printedSpan(one)+'.':'Ada '+linked.length+' pesanan dengan halaman lanjutan.'
    summary.push(`<div class="combined">${I('Files',20)}<span><b>${plan.nPages} halaman · ${plan.sorted.length} resi.</b> ${explain} Hitung setiap pesanan satu kali.</span>${btn('view','Lihat','','text',one.page)}</div>`)
  }
  if(plan.sorted.some(r=>r.items.length>1||r.items.some(it=>it.inside))){
    const list=new Map()
    for(const r of plan.sorted)for(const it of r.items){
      const id=identity(it)
      if(!list.has(id))list.set(id,{it,count:0})
      list.get(id).count+=it.qty*it.factor
    }
    const rows=Array.from(list.values()).sort((a,b)=>b.count-a.count)
    const desc=rows.map(({it,count})=>`<div class="prep"><span>${esc(nameOf(it))}${it.sku&&it.sku!=='Default'&&nameOf(it)===it.name?' · '+esc(it.sku):''}</span><b>${count} ${it.unit}${it.inside?` × ${it.inside} = ${count*it.inside} buah`:''}</b></div>`).join('')
    summary.push(`<details class="stock" ${plan.sorted.length===1?'open':''}><summary>${I('Boxes',20)}<strong>Barang yang perlu disiapkan</strong>${I('ChevronDown',18)}</summary>${desc}</details>`)
  }
  if(plan.sorted.length===1&&(plan.sorted[0].note||plan.sorted[0].pickup))summary.push(`<div class="pickupinfo">${packageNote(plan.sorted[0])}</div>`)
  return summary.join('')
}
const stat=(label,val,icon,color)=>`<div class="workstat"><span class="workstat-icon ${color}">${I(icon,22)}</span><div><span>${label}</span><strong>${val}</strong></div></div>`
function currentGroups(){return visibleGroups(plan.groups,statusFilter,search,carrierLabel)}
function render(){
  if(photo.active)return
  section.hidden=false
  plan=groupRecords(state(),mode)
  const {groups,sorted,review,skipped,done}=plan
  intro.hidden=!!batch;bar.hidden=!batch
  if(!batch){section.innerHTML='';return}
  const printed=printedCount(sorted), total=sorted.length, percent=total?Math.round(done/total*100):0;
  bar.innerHTML=`<div class="batch-heading"><button class="text home-return" data-act="reset">${I('ChevronLeft',18)} Beranda</button><h1>Ruang packing</h1><p>Atur, cetak, dan tempel resi dalam satu tempat.</p></div>
    <div class="batch-file"><div class="file-name"><div class="fileicon">${I('Files',24)}</div><div><h2>${esc(batch.name)}</h2><p>${batch.sources?.length||1} PDF · ${batch.doc.numPages} halaman</p></div></div>
    <div class="actions">${btn('append','Tambah PDF','Plus','primary')}<details class="more-menu"><summary>${I('Ellipsis',22)}<span>File</span></summary><div class="more-items">${batch.sources?.length?btn('sources','Daftar PDF','Files','plain'):''}${btn('choose','Ganti PDF','RefreshCw','plain')}${btn('reset','Tutup batch','X','plain')}</div></details></div></div>`
  const info=review.length||skipped.length?`<div class="notice"><div>${I('CircleAlert',22)}<span><b>Periksa resi terlebih dahulu.</b> ${review.length?review.length+' perlu diperiksa. ':''}${skipped.length?skipped.length+' dipertahankan di akhir. ':''}</span></div>${btn('review','Periksa','','outline small')}</div>`:''
  section.innerHTML=`<div class="workspace-layout">
    <aside class="workspace-side">
      <div class="progress-card"><div class="progress-title"><h2>Progres packing</h2><strong>${percent}%</strong></div><progress max="${total||1}" value="${done}" aria-label="Progres tempel"></progress><p><b>${done} dari ${total}</b> resi ditempel</p>
        <div class="progress-stats">${stat('Total resi',total,'FileText','neutral')}${stat('Dicetak',printed,'Printer','cyan')}${stat('Ditempel',done,'PackageCheck','mint')}${stat('Tersisa',total-done,'Package','orange')}</div>
      </div>
      <div class="task-card"><h2>Mulai bekerja</h2><button class="work-action" data-act="pick-print"><span class="task-icon cyan">${I('Printer',23)}</span><span><b>Cetak resi</b><small>Pilih pesanan yang akan dicetak</small></span></button><button class="work-action" data-act="lookup"><span class="task-icon mint">${I('ScanBarcode',23)}</span><span><b>Scan &amp; cari resi</b><small>Temukan resi dari seluruh batch</small></span></button><button class="work-action" data-act="pack"><span class="task-icon orange">${I('PackageCheck',23)}</span><span><b>Mode tempel</b><small>Lanjutkan satu per satu</small></span></button></div>
      <details class="tools-card"><summary>${I('Settings2',20)}<b>Pengaturan &amp; lainnya</b>${I('ChevronDown',18)}</summary><div class="tools-list">${btn('export','Unduh PDF terurut','Download','outline full')}${btn('settings','Atur isi kemasan','SlidersHorizontal','outline full')}${btn('clear-status','Hapus status batch','RotateCcw','outline full')}</div></details>
      <details class="tools-card summary-card"><summary>${I('ClipboardList',20)}<b>Rincian batch</b>${I('ChevronDown',18)}</summary><div class="summary-content"><p>${groups.length} kelompok · Qty PDF ${plan.qty} · ${plan.pieces} ${esc(plan.unit)}</p>
      ${state().some(r=>r.carrier)?`<div class="carrier-summary"><b>Ekspedisi</b>${Object.entries(sorted.reduce((a,r)=>(a[carrierOf(r)]=(a[carrierOf(r)]||0)+1,a),Object.create(null))).map(([c,n])=>`<span>${esc(c)} · ${n}</span>`).join('')}</div>`:''}
      ${state().some(r=>r.ocr)?'<p class="smallnote">OCR lokal digunakan. Periksa hasil yang meragukan sebelum mencetak.</p>':''}</div></details>
    </aside>
    <div class="workspace-main">${info}${special()}
      <div class="panel order-panel">
        <div class="list-heading"><div><h2>Daftar resi</h2><p id="visible-count" role="status"></p></div><label class="group-select"><span>Kelompokkan</span><select id="group-mode" aria-label="Kelompokkan berdasarkan"><option value="product" ${mode==='product'?'selected':''}>Produk &amp; Qty</option><option value="pieces" ${mode==='pieces'?'selected':''}>Jumlah ${esc(plan.unit)}</option><option value="carrier" ${mode==='carrier'?'selected':''}>Ekspedisi &amp; produk</option></select></label></div>
        <div class="list-controls"><div class="search">${I('Search',20)}<input type="search" id="search" autocomplete="off" placeholder="Cari nomor resi, produk, ekspedisi" aria-label="Cari nomor resi, ID pesanan, produk atau ekspedisi" value="${esc(search)}"></div><div class="status-filters" aria-label="Filter status" id="status-filters"></div></div>
        <div id="groups"></div>
      </div>
    </div>
    </div>
    ${total?`<div class="mobile-actions">${btn('lookup','Scan resi','ScanBarcode','outline')}${btn('pack','Tempel','PackageCheck','outline')}${btn('pick-print','Cetak','Printer','primary')}</div>`:''}`
  renderGroups()
}
function renderGroups(){
  const q=search.trim(),filtered=currentGroups(),scoped=!!q||statusFilter!=='all';
  const counts=statusCounts(plan.sorted),visible=filtered.reduce((n,g)=>n+g.matches.length,0)
  $('#status-filters').innerHTML=STATUSES.map(([id,label])=>`<button type="button" data-act="filter-status" data-id="${id}" aria-pressed="${statusFilter===id}">${label} <b>${counts[id]}</b></button>`).join('')
  $('#visible-count').textContent=`${visible} dari ${plan.sorted.length} resi · ${filtered.length} kelompok`
  $('#groups').innerHTML=filtered.length?filtered.map(g=>{
      const same=g.identical,first=g.items[0],rows=g.matches;
      const title=same?esc(g.items.length>1?g.items.map(lineTitle).join(' + '):first.name):'Gabungan produk'
      const carry=mode==='carrier'?g.carrier:Array.from(new Set(rows.map(carrierLabel))).join(' / ');
      const detail=same?g.items.length>1?'Paket campuran · '+g.items.length+' produk':esc(variant(first)):(new Set(rows.map(key)).size+' jenis pesanan')
      const amount=same?qty(g.rows[0]):'Beragam',printed=printedCount(rows),done=rows.filter(r=>r.done).length;
      const range=scoped?rows.map(printedSpan).join(', '):g.span;
      return `<article class="order-group">
        <div class="order-group-head"><button class="order-group-title" data-act="group" data-id="${g.no}"><span class="group-tag">Kelompok ${pad(g.no)}</span><b>${title}</b><small>${carry?esc(carry)+' · ':''}${detail}</small></button><span class="group-total"><strong>${rows.length}</strong> resi</span></div>
        <div class="group-meta"><span>Qty PDF <b>${amount}</b></span><span>Isi tiap paket <b>${g.count} ${esc(g.unit)}</b></span><span>Hal. cetak <b>${esc(range)}</b></span></div>
        <div class="group-footer"><span class="group-status">${I('Printer',17)} ${printed}/${rows.length} dicetak <span class="sep">·</span> ${I('PackageCheck',17)} ${done}/${rows.length} ditempel</span><div class="actions">${btn('group',scoped?'Semua resi':'Lihat resi','Eye','outline small',g.no)}${btn('print-visible-group',scoped?'Cetak hasil':'Cetak','Printer','primary small',g.no)}</div></div>
        ${scoped?`<div class="filtered-orders">${rows.map(r=>`<div class="filtered-order"><button class="text" data-act="view" data-id="${r.page}">${esc(idOf(r))}<small>Halaman ${printedSpan(r)}</small></button><div class="row-states"><span class="${r.printed?'complete':'waiting'}">${r.printed?'Dicetak':'Belum cetak'}</span><span class="${r.done?'complete':'waiting'}">${r.done?'Ditempel':'Belum tempel'}</span></div></div>`).join('')}</div>`:''}
        </article>`
    }).join(''):`<div class="empty">${I('PackageOpen',34)}<b>${scoped?'Tidak ada resi dengan filter ini':'Belum ada resi siap cetak'}</b><span>${scoped?'Ubah filter atau kata pencarian.':'Periksa halaman yang belum dikenali.'}</span>${scoped?btn('reset-filter','Tampilkan semua','','outline'):''}</div>`
}
function listSources(){
  modal('PDF dalam batch',`<p class="description">Nomor halaman gabungan dan sumber aslinya. Semua PDF tetap utuh.</p>${batch.sources.map((f,i)=>`<div class="itemline"><div><b>${i+1}. ${esc(f.name)}</b><small>${f.count} halaman</small></div><span>${f.first}–${f.last}</span></div>`).join('')}`,{foot:btn('close','Tutup','','outline')});
}
async function readBatch(input){
  if(busy)return false
  const files=Array.isArray(input)?input:[input];
  if(!files.length)return false;
  progress(files.length>1?'Menggabungkan PDF':'Membaca PDF','Menyiapkan halaman…')
  try{
    const {bytes,sources,fingerprintBytes}=await mergeOriginalPdfs(files,(i,n,name)=>{$('#progress').textContent='Membaca PDF '+i+' dari '+n+': '+name});
    const {records,doc}=await openPdf(bytes,(i,n,stage)=>{$('#progress').textContent=(stage||'Memeriksa halaman')+' · '+i+' dari '+n},{sourceRanges:sources})
    if(!records.length||records.every(r=>!r.items.length)){
      await doc.destroy()
      notify('Format belum terbaca','Gunakan PDF TikTok Shop, Tokopedia, atau Shopee dengan tabel produk dan Qty. Jika PDF berisi foto, OCR akan mencoba membacanya. Pastikan gambar cukup jelas atau masukkan data secara manual.')
      return false
    }
    const prev=batch
    batch={records,bytes,doc,sources,fingerprintBytes,name:files.length>1?'Gabungan-'+files.length+'-PDF.pdf':files[0].name}
    await restorePrinted(batch)
    if(prev)prev.doc.destroy().catch(()=>{})
    busy=false;close();resetSearch()
    mode=records.some(r=>r.carrier)?'carrier':'product'
    render();window.scrollTo({top:0,behavior:'instant'})
    return true
  }catch(e){
    notify('PDF belum bisa dibuka',e.name==='PasswordException'?'PDF ini diproteksi kata sandi. Gunakan salinan tanpa kata sandi.':files.length>1?String(e.message||'Gabungan terlalu besar untuk perangkat ini. Coba bagi menjadi beberapa batch.').slice(0,500):'Pastikan file berupa PDF yang bisa dibuka. Jika perangkat kehabisan memori, coba PDF yang lebih kecil.')
    return false
  }
}
async function appendBatch(files){
  if(!batch||!files.length||busy)return false;
  const previous=batch;let incomingDoc=null,nextDoc=null;
  progress('Menambah PDF','Batch lama dan centang status dipertahankan…');
  try{
    const incoming=await mergeOriginalPdfs(files,(i,n,name)=>{$('#progress').textContent='Menyiapkan PDF baru '+i+'/'+n+': '+name});
    const fingerprintBytes=joinFingerprints(await sourceHashes(previous),await sourceHashes(incoming));
    const parsed=await openPdf(incoming.bytes,(i,n,stage)=>{$('#progress').textContent=(stage||'Membaca halaman baru')+' · '+i+' dari '+n},{sourceRanges:incoming.sources});
    incomingDoc=parsed.doc;
    if(!parsed.records.length||parsed.records.every(r=>!r.items.length))throw Error('Rincian pesanan pada PDF baru belum terbaca. Batch lama tetap utuh.');
    const incomingCount=incomingDoc.numPages,offset=previous.doc.numPages;
    await restorePrinted({...incoming,records:parsed.records});
    await incomingDoc.destroy();incomingDoc=null;
    // Only the new PDF is parsed/OCR'd; the old record objects keep corrections and flags.
    const asFile=(name,bytes)=>({name,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
    $('#progress').textContent='Menggabungkan halaman tanpa mengubah label…';
    const merged=await mergeOriginalPdfs([asFile(previous.name,previous.bytes),asFile('PDF-baru.pdf',incoming.bytes)]);
    nextDoc=await openDocument(merged.bytes);
    if(nextDoc.numPages!==offset+incomingCount)throw Error('Jumlah halaman gabungan tidak sesuai.');
    const oldSources=previous.sources?.length?previous.sources:[{name:previous.name,first:1,last:offset,count:offset}];
    const newSources=(incoming.sources?.length?incoming.sources:[{name:files[0].name,first:1,last:incomingCount,count:incomingCount}]).map(f=>({...f,first:f.first+offset,last:f.last+offset}));
    const records=appendRecords(previous.records,parsed.records,offset);
    const flags=records.map(r=>({printed:!!r.printed,done:!!r.done}));
    const next={records,bytes:merged.bytes,doc:nextDoc,sources:[...oldSources,...newSources],fingerprintBytes,name:'Gabungan-'+(oldSources.length+newSources.length)+'-PDF.pdf'};
    await restorePrinted(next);records.forEach((r,i)=>Object.assign(r,flags[i]));
    rememberPrinted(next,[],false);rememberAttached(next);
    batch=next;nextDoc=null;previous.doc.destroy().catch(()=>{});
    busy=false;close();render();toast('PDF baru ditambahkan. Centang lama tetap ada.');
    return true;
  }catch(e){
    if(incomingDoc)await incomingDoc.destroy().catch(()=>{});if(nextDoc)await nextDoc.destroy().catch(()=>{});
    notify('PDF belum ditambahkan',String(e.message||'PDF baru belum bisa diproses.').slice(0,500)+' Batch lama tetap utuh.');
    return false;
  }
}
function groupInfo(g){
  if(!g.identical)return `<p class="description">Produk dengan jumlah kemasan yang sama digabung. Lihat rincian di tiap resi.</p>`
  return g.items.map(i=>`<div class="itemline"><div><b>${esc(i.name)}</b><small>${esc(variant(i))}</small></div><span>${i.qty} × ${i.factor} ${i.unit}${i.inside?`<small>${i.qty*i.factor*i.inside} buah</small>`:''}</span></div>`).join('')
}
function showGroup(id,scroll=0){
  const g=plan.groups[id-1];if(!g)return
  const body=`<div class="groupinfo">${g.carrier?'<div class="carrier-note"><b>'+esc(g.carrier)+'</b></div>':''}<div class="groupname">${pill(g.count,g.unit)}<strong>${g.rows.length} resi · ${g.total} ${g.unit}</strong></div>
    ${groupInfo(g)}<p class="smallnote">Halaman ${g.span} di PDF terurut. Ketuk nomor untuk melihat resi.</p></div>
    <label class="groupprinted"><input type="checkbox" id="printed-group" data-group-printed="${g.no}"><span>Tandai semua sudah dicetak</span></label>
    <div class="subhead"><span>Urut</span><span>Asal</span><span>Resi / kode</span><span>Cetak</span><span>Tempel</span></div>
    ${g.rows.map(r=>`<div class="subrow"><span>${pad(printedSpan(r))}</span><span>${pad(originalSpan(r))}</span><button class="text" data-act="view" data-id="${r.page}">${esc(idOf(r))}</button><label><input type="checkbox" aria-label="Sudah dicetak, halaman ${r.print}" data-printed="${r.page}" ${r.printed?'checked':''}></label><label><input type="checkbox" aria-label="Sudah ditempel, halaman ${r.print}" data-done="${r.page}" ${r.done?'checked':''}></label></div>`).join('')}`
  modal('Kelompok '+pad(g.no),body,{size:'medium',foot:btn('gpack','Mode tempel','PackageCheck','outline',id)+btn('print-group','Cetak kelompok','Printer','primary',id)})
  syncStatus(g)
  $('.dbody',dialog).scrollTop=scroll
}
function syncStatus(g){
  const cb=$('#printed-group',dialog)
  if(!cb)return
  const n=printedCount(g.rows)
  cb.checked=n===g.rows.length;cb.indeterminate=n>0&&n<g.rows.length
  for(const el of dialog.querySelectorAll('[data-printed]'))el.checked=!!findRow(el.dataset.printed).printed
}
function markPrinted(rows,flag){
  const ok=rememberPrinted(batch,rows,flag)
  render()
  const group=$('#printed-group',dialog)
  if(group)syncStatus(plan.groups[Number(group.dataset.groupPrinted)-1])
  if(!ok&&group)group.nextElementSibling.textContent='Tandai semua dicetak (sesi ini)'
}
async function previewPage(page,rev,root=dialog){
  const canvas=$('canvas',root)
  if(!canvas)return
  try{
    const p=await batch.doc.getPage(page)
    if(rev!==revision)return
    const vp=p.getViewport({scale:Math.min(2.5,1130/p.getViewport({scale:1}).width)})
    canvas.width=vp.width;canvas.height=vp.height
    const task=p.render({canvasContext:canvas.getContext('2d'),viewport:vp})
    activeRender=task;await task.promise
    if(rev===revision){activeRender=null;canvas.hidden=false;$('.loadingpreview',root).remove()}
  }catch(e){if(rev===revision&&$('.loadingpreview',root))$('.loadingpreview',root).textContent='Pratinjau tidak tersedia. Lihat PDF asli.'}
}
const canvasMarkup='<div class="preview"><span class="loadingpreview">Membuka halaman…</span><canvas aria-label="Halaman PDF asli" hidden></canvas></div>'
async function showAllPages(r,rev){
  const cards=[...dialog.querySelectorAll('.preview')]
  for(const [idx,p] of pagesOf(r).entries()){
    if(rev!==revision)return
    await previewPage(p,rev,cards[idx])
  }
}
function view(page){
  const r=findRow(page)
  const rev=modal((r.awb?'Resi ':'')+idOf(r),`<div class="groupname">${pill(pieces(r),unitOf(r.items))}<span>Cetak ${printedSpan(r)} · Asal ${originalSpan(r)}</span></div>${packageNote(r)}${groupInfo({items:r.items,identical:true})}<div class="printone"><label><input type="checkbox" data-printed="${page}" ${r.printed?'checked':''}>Sudah dicetak</label>${btn('print-one','Cetak resi ini','Printer','text',page)}</div>${pagesOf(r).map(()=>canvasMarkup).join('')}`,{size:'medium',foot:btn('group','Kelompok '+pad(r.group),'ListChecks','outline',r.group)+btn('toggle',r.done?'Batalkan tanda':'Sudah ditempel','Check','primary',page)})
  showAllPages(r,rev)
}


function guard(){
  if(plan.review.length){review();return false}
  if(!plan.sorted.length){notify('Urutan tetap sama','Semua halaman dipertahankan dalam urutan asal. Gunakan PDF asli.');return false}
  return true
}
let packGroup=0
function lookupProgress(){
  const count=plan?.sorted?.length||0,done=plan?.done||0,printed=printedCount(plan?.sorted||[]);
  return `<span><b>${printed}/${count}</b> dicetak</span><span><b>${done}/${count}</b> ditempel</span><span><b>${count-done}</b> tersisa</span>`;
}
function scannerMarkup(){
  return `<section class="scan-box" aria-label="Cari barcode resi"><div class="scan-title">${I('ScanBarcode',24)}<div><b>Scan &amp; cari dari seluruh PDF</b><p>Pindai satu label untuk mencari di seluruh ${state().length} pesanan. Kamera tetap menyala; tekan Scan resi berikutnya setelah selesai.</p></div></div>
    <div class="scan-totals" id="scan-totals">${lookupProgress()}</div>
    <div class="scan-actions">${btn('camera','Pindai kamera','Camera','outline')}${btn('stop-camera','Tutup kamera','X','text')}</div>
    <details class="scan-feedback"><summary>Suara &amp; getaran</summary><div class="feedback-switches"><label><input type="checkbox" data-feedback="sound" ${feedback.get().sound?'checked':''}> Bunyi</label><label><input type="checkbox" data-feedback="vibration" ${feedback.get().vibration?'checked':''}> Getar</label></div><p>1 bunyi pendek: cocok · Buzzer: tidak cocok/perlu diperiksa · 3 bunyi: sudah ditempel.</p><div class="feedback-demos">${btn('feedback-test','Cocok','','outline small','match')}${btn('feedback-test','Tidak cocok','','outline small','reject')}${btn('feedback-test','Sudah ditempel','','outline small','repeat')}</div></details>
    <video id="scan-video" playsinline muted autoplay hidden aria-label="Pratinjau kamera pemindai"></video>
    <div class="scan-next-near-camera">${btn('lookup-next','Scan resi berikutnya','ScanBarcode','primary full')}</div>
    <p id="scan-result" class="scan-result" role="status" aria-live="polite">Belum ada barcode dipindai. Tanda tempel tidak berubah otomatis.</p>
    <button type="button" class="outline full" data-act="manual-scan" aria-expanded="false">Masukkan nomor manual</button>
    <form id="scan-form" class="scan-input" hidden><label for="scan-code">Nomor resi / kode pengambilan</label><div><input id="scan-code" disabled readonly inputmode="none" autocomplete="off" spellcheck="false" autocapitalize="characters" maxlength="128" placeholder="Pindai atau ketik kode" required><button type="submit" class="primary">Cari</button></div></form>
    <div id="scan-details"></div></section>`;
}
function hideManual(){
  const form=$('#scan-form',dialog),field=$('#scan-code',dialog),toggle=$('[data-act="manual-scan"]',dialog);
  if(field){field.blur();field.disabled=true;field.readOnly=true;field.setAttribute('inputmode','none');}
  if(form)form.hidden=true;
  if(toggle)toggle.setAttribute('aria-expanded','false');
}
function showManual(){
  const form=$('#scan-form',dialog),field=$('#scan-code',dialog),toggle=$('[data-act="manual-scan"]',dialog);
  if(!form||!field)return;
  scanner.pause();
  form.hidden=false;field.disabled=false;field.readOnly=false;field.setAttribute('inputmode','text');
  if(toggle)toggle.setAttribute('aria-expanded','true');
  // The keyboard opens only if the user actually taps the manual field.
}
function lookup(){
  if(!batch)return;feedback.unlock();
  modal('Scan & cari resi',scannerMarkup(),{size:'medium',foot:btn('close','Tutup','','outline')});
  lookupActive=true;lookupRow=null;lookupValues=[];
  // Keep mobile keyboard closed until the user explicitly taps the input.
  hideManual();
}
function scanError(msg){
  const status=$('#scan-result',dialog);if(!status)return;
  status.className='scan-result warn';status.textContent=msg;
}
function scanFeedback(result,values,ready){
  const code=values.map(normalizeCode).sort().join('|'),kind=feedbackKind(result,ready),key=kind+':'+code,now=Date.now();
  // Do not beep on every video frame for an unchanged code.
  if(lastFeedback===key)return;
  lastFeedback=key;lastFeedbackAt=now;feedback.signal(kind);
}
function showLookupResult(values,justMarked=false,silent=false){
  if(!lookupActive)return false;
  const result=lookupCodes(state(),values);
  lookupValues=values;lookupRow=null;
  const output=$('#scan-result',dialog),details=$('#scan-details',dialog);
  if(!output||!details)return false;
  details.innerHTML='';
  if(!justMarked&&!silent)scanFeedback(result,values,plan.sorted.includes(result.matches[0]));
  if(result.status==='ambiguous'){
    output.className='scan-result bad';output.textContent='Lebih dari satu pesanan terdeteksi. Jangan tempel dahulu; pindai satu label saja. Jika nomor duplikat, periksa PDF.';
    return false;
  }
  if(result.status==='not_found'){
    output.className='scan-result bad';output.textContent='Nomor resi tidak ditemukan dalam PDF ini. Periksa barcode atau pilih PDF yang benar.';
    return false;
  }
  const r=result.matches[0];lookupRow=r;
  const ready=plan.sorted.includes(r);
  const totals=$('#scan-totals',dialog);if(totals)totals.innerHTML=lookupProgress();
  if(r.done&&!justMarked){
    output.className='scan-result bad';output.textContent='PERINGATAN: resi ini sudah ditempel. Jangan gunakan kembali untuk paket lain.';

  }else if(!ready){
    output.className='scan-result warn';output.textContent='Resi ditemukan, tetapi data harus diperiksa sebelum ditempel.';
  }else{
    output.className='scan-result good';output.textContent=justMarked?'Sudah ditempel. Siap mencari resi berikutnya.':'Ditemukan! Cocokkan barang sebelum menempel.';
  }
  const input=$('#scan-code',dialog);if(input)input.value=String(r.awb||r.pickup||'');
  details.innerHTML=`<div class="scan-found"><div class="scan-found-head"><b>${esc(idOf(r))}</b><span class="pill ${r.done?'tone2':'tone1'}">${r.done?'Sudah ditempel':'Belum ditempel'}</span></div>
       <p>${ready?'Kelompok '+pad(r.group)+' · Halaman cetak '+printedSpan(r)+' · ':''}Halaman asal ${originalSpan(r)}</p>
       ${ready?'<p><b>'+pieces(r)+' '+esc(unitOf(r.items))+'</b> · '+qty(r)+' Qty PDF</p>':''}
       ${r.items.length?groupInfo({items:r.items,identical:true}):'<p>Isi produk belum terbaca.</p>'}
       ${carrierBadge(r)}<p>Status cetak: <b>${r.printed?'Sudah dicetak':'Belum dicetak'}</b></p>
       ${ready?`<div class="scan-found-actions">${btn('view','Lihat resi','Eye','outline',r.page)}${(r.done?btn('lookup-undo','Batalkan tanda tempel','RotateCcw','outline',r.page):btn('lookup-mark','Sudah ditempel','Check','primary',r.page))}</div>`:'<p class="scan-result warn">Pesanan perlu diperiksa di daftar PDF sebelum ditandai.</p>'}
       </div>`;
  return true;
}
function scanHits(values){
  if(!lookupActive)return true;
  if(ignoreCamera.size){if(values.some(v=>ignoreCamera.has(normalizeCode(v))))return false;ignoreCamera.clear();}
  const result=lookupCodes(state(),values);
  if(result.status==='found'){showLookupResult(values);return true;}
  if(result.status==='ambiguous'){showLookupResult(values);return true;}
  if(values.length===1){showLookupResult(values);return true;}
  scanFeedback(result,values,false);
  scanError('Belum ada nomor resi yang cocok. Arahkan kamera hanya pada barcode nomor resi.');
  return false;
}
function lookupNext(){
  feedback.unlock();lastFeedback='';
  ignoreCamera=new Set(lookupValues.map(normalizeCode));lookupRow=null;lookupValues=[];
  const details=$('#scan-details',dialog),output=$('#scan-result',dialog),field=$('#scan-code',dialog);
  if(details)details.innerHTML='';if(output){output.className='scan-result';output.textContent='Siap mencari resi berikutnya.';}
  if(field){field.value='';field.blur();}
  hideManual();scanner.resume();
}
function pack(group=0,page=0){
  if(!guard())return
  packGroup=group
  const rows=group?plan.groups[group-1].rows:plan.sorted
  const r=page?rows.find(x=>x.page===page):rows.find(x=>!x.done)
  const total=rows.length,done=rows.filter(r=>r.done).length
  if(!r){
    modal('Mode tempel',`<div class="finished">${I('CircleCheckBig',46)}<h3>Semua resi sudah ditempel</h3><p>${total} resi selesai${group?' di kelompok '+pad(group):''}.</p></div>`,{foot:btn('again','Periksa lagi','Eye','outline',rows[0].page)+btn('close','Selesai','Check','primary')});return
  }
  const idx=rows.indexOf(r)
  const body=`<div class="packprogress"><span>${group?'Kelompok '+pad(group):'Semua kelompok'}</span><b>${done} / ${total} selesai</b></div>
    <progress max="${total}" value="${done}"></progress>
    <div class="cardpack"><span>Hal. cetak ${printedSpan(r)} · Hal. asal ${originalSpan(r)}</span><h3>${esc(idOf(r))}</h3><strong class="tone${Math.min(4,pieces(r))}">${pieces(r)} ${unitOf(r.items)}</strong></div>${packageNote(r)}
    ${groupInfo({items:r.items,identical:true})}
    <div class="scan-box"><b>Ingin mencari resi lain?</b><p>Scan nomor label untuk langsung mencari dari seluruh PDF.</p>${btn('lookup','Scan &amp; cari resi','ScanBarcode','outline full')}</div>
    <div class="stepper"><button class="outline" data-act="step" data-id="${idx?rows[idx-1].page:0}" ${idx?'':'disabled'}>${I('ChevronLeft',18)}Sebelumnya</button>
    <button class="outline" data-act="step" data-id="${rows[idx+1]?.page||0}" ${idx===total-1?'disabled':''}>Berikutnya${I('ChevronRight',18)}</button></div>`
  modal('Mode tempel',body,{foot:btn('finishone',r.done?'Batalkan tanda':'Sudah ditempel',r.done?'RotateCcw':'Check',r.done?'outline full':'primary full',r.page)})

}
function mark(page){
  const r=findRow(page)
  r.done=!r.done
  if(!rememberAttached(batch))toast('Tanda tersimpan hanya selama sesi ini.')
  render()
}
function review(){
  const entries=[...plan.review,...plan.skipped]
  modal('Periksa halaman',`<p class="description">Periksa halaman ini sebelum mencetak agar tidak ada paket yang terlewat atau terhitung dua kali.</p>${entries.map(r=>`<div class="itemline"><div><b>Halaman ${r.page} · ${esc(r.awb||r.order||'Resi')}</b><small>${r.skip?'Dipertahankan di akhir PDF':esc(warning(r))}</small></div>${btn(r.skip?'restore':'fix',r.skip?'Pulihkan':'Periksa','','outline small',r.page)}</div>`).join('')}`,{foot:btn('close','Kembali','','outline')})
}
function fix(page){
  const r=findRow(page)
  const multi=r.items.length>1||r.issue.some(x=>x.includes('lebih dari satu'))
  const rev=modal('Periksa halaman '+page,`<p class="description">${esc(warning(r))}</p>
    ${canvasMarkup}
    ${multi&&r.issue.length?'<p class="description">Letakkan halaman ini di akhir PDF agar tidak terpisah dari dokumen asli.</p>':`<form id="correction" data-page="${page}" class="editform">
      <p>Perubahan hanya berlaku untuk pengelompokan. Isi PDF tetap asli.</p>
      <label>Nomor resi atau ID<input required maxlength="60" name="awb" value="${esc(r.awb||r.order)}"></label>
      ${multi?'':`<label>Nama produk<input name="name" required maxlength="360" value="${esc(r.items[0]?.name||'')}"></label><label>Varian / SKU<input name="sku" maxlength="180" value="${esc(r.items[0]?.sku||'')}"></label>
      <div class="numbers"><label>Qty PDF<input name="qty" required type="number" min="1" max="9999" step="1" value="${r.items[0]?.qty||r.sourceQty||''}"></label><label>Kemasan per Qty<input name="factor" required type="number" min="1" max="999" step="1" value="${r.items[0]?.factor||1}"></label></div>`}
      ${r.duplicate?'<label class="confirm"><input required type="checkbox">Saya sudah memeriksa bahwa halaman ini tetap perlu dicetak.</label>':''}
    </form>`}`,{size:'medium',foot:btn('skip','Taruh di akhir','','outline',page)+(multi&&r.issue.length?'':'<button form="correction" class="primary">Simpan</button>')})
  previewPage(page,rev)
}
function afterReview(){render();if(plan.review.length)review();else close()}
const products=()=>Array.from(new Map(state().filter(r=>!r.skip).flatMap(r=>r.items.map(i=>[identity(i),i]))).values())
function settings(){
  modal('Atur isi per Qty',`<p class="description">Tentukan jumlah kemasan untuk satu unit tiap varian. Misalnya, Qty 1 untuk promo dua pouch dihitung sebagai 2 pouch. Perubahan hanya berlaku di aplikasi.</p><form id="settingsform">${products().map((it,k)=>`<label class="itemline"><div><b>${esc(it.name)}</b><small>${esc(variant(it))}</small></div><input aria-label="Kemasan per Qty produk ${k+1}" name="p${k}" type="number" inputmode="numeric" step="1" required min="1" max="999" value="${it.factor}"></label>`).join('')}</form>`,{foot:btn('close','Batal','','outline')+'<button form="settingsform" class="primary">Simpan</button>'})
}
dialog.addEventListener('submit',ev=>{
  ev.preventDefault();const f=ev.target,data=new FormData(f)
  if(f.id==='carrier-form'){const r=findRow(f.dataset.page);if(r){r.carrier=clean(data.get('carrier'));r.service=clean(data.get('service')).toUpperCase();r.carrierSource='manual';render();view(r.page);}return}
  if(f.id==='scan-form'){feedback.unlock();lastFeedback='';scanner.pause();const field=$('#scan-code',dialog);const value=field.value;hideManual();showLookupResult([value]);return}
  if(f.id==='settingsform'){
    const map=new Map(products().map((p,k)=>[identity(p),Number(data.get('p'+k))]))
    for(const r of state())for(const it of r.items)if(map.has(identity(it))&&it.factor!==map.get(identity(it))){it.factor=map.get(identity(it));r.done=false}
    rememberAttached(batch);close();render();toast('Jumlah kemasan diperbarui.')
  }else if(f.id==='correction'){
    const r=findRow(f.dataset.page)
    if(!clean(data.get('awb'))||(data.has('name')&&!clean(data.get('name')))){f.querySelector('input').focus();return}
    if(data.has('name'))r.items=[item(data.get('name'),data.get('sku'),Number(data.get('qty')),r.items[0]?.seller||'',Number(data.get('factor')))]
    r.awb=clean(data.get('awb'));r.allowDuplicate=!!r.duplicate;r.issue=[];r.done=false;rememberAttached(batch);afterReview()
  }
})
async function output(){
  if(!guard())return
  const order=pageOrder(plan)
  const unchanged=order.length===batch.doc.numPages&&order.every((v,i)=>i+1===v)
  const name=unchanged?batch.name:safe(batch.name.replace(/\.pdf$/i,''))+'-Terurut.pdf'
  progress('Menyiapkan PDF','Mengurutkan halaman asli…')
  try{
    const data=unchanged?batch.bytes:await reorderPdf(batch.bytes,order)
    const url=URL.createObjectURL(new Blob([data],{type:'application/pdf'}))
    busy=false
    const end=plan.skipped.flatMap(pagesOf)
    const body=unchanged?(order.length===1?'PDF ini hanya satu halaman. File asli bisa langsung dicetak.':'Halaman sudah berurutan. Kamu bisa langsung mencetak file asli.'):'Hanya urutan halaman yang berubah. Seluruh '+order.length+' halaman tetap dalam ukuran dan tampilan aslinya.'
    modal(unchanged?'PDF asli siap dicetak':'PDF terurut siap dicetak',`<div class="savedfile">${I('FileCheck2',30)}<b>${esc(name)}</b></div><p class="description">${body}</p>${end.length?`<p class="smallnote">Halaman yang kamu tempatkan di akhir tetap disertakan (${end.join(', ')}).</p>`:''}<div id="quality-pdf-result" class="quality-box" role="status">Periksa barcode pada PDF akhir sebelum mencetak.</div>${btn('quality-pdf','Periksa barcode','ScanBarcode','outline full')}`,{
      foot:`<a class="outline" target="_blank" rel="noopener" href="${url}">${I('Eye',18)}Buka PDF</a><a class="primary" download="${esc(name)}" href="${url}">${I('Download',18)}Unduh PDF</a>`})
    saveUrl=url
    qualityJob={bytes:data,expected:order.map(n=>{const r=state().find(r=>r.page===n);return r?.awb?[r.awb]:[]})}
  }catch(e){notify('PDF tidak diubah','Urutan lengkap belum bisa dibuat. Gunakan file asli atau coba lagi dengan PDF yang tidak dikunci.')}
}
async function qualityPdf(){
  if(!qualityJob||busy)return;
  const job=qualityJob,b=$('[data-act="quality-pdf"]',dialog),out=$('#quality-pdf-result',dialog);
  if(!b||!out)return;
  busy=true;b.disabled=true;
  try{
    const {verifyPdfCodes}=await import('./quality.mjs');
    const r=await verifyPdfCodes(job.bytes,job.expected,(i,n)=>{out.textContent='Memeriksa barcode halaman '+i+' dari '+n+'…'});
    const ok=r.filter(x=>x.status==='ok').length,warn=r.filter(x=>x.status==='warn').length,unknown=r.length-ok-warn;
    out.innerHTML=`<b>${ok} halaman cocok · ${warn} perlu dicek · ${unknown} tidak memiliki nomor barcode acuan</b><p>Hasil digital 300 dpi. Periksa resi bertanda peringatan sebelum mencetak.</p><details><summary>Rincian halaman</summary>${r.map(x=>`<div class="quality-line ${x.status}"><span>Halaman ${x.page}</span><b>${x.status==='ok'?'Cocok':x.status==='warn'?'Belum cocok':'Tanpa acuan'}</b></div>`).join('')}</details>`;
  }catch{out.textContent='Pemeriksaan belum berhasil. Coba lagi atau periksa hasil cetak secara manual.'}
  finally{busy=false;b.disabled=false;}
}
function guide(){
  modal('Panduan PasResi',`<div class="steps">
    <div><span>1</span><div><b>Pilih Foto ke PDF atau Urutkan PDF</b><p>Foto ke PDF: pilih banyak foto, atur urutan dan rotasi, pilih susunan per A4, lalu buat PDF. Periksa kode sebelum mencetak.</p><p>Pilih satu atau beberapa PDF TikTok Shop atau Tokopedia yang teksnya bisa dipilih. Semua halaman digabung tanpa menggambar ulang. Tambah PDF memasukkan file baru ke batch aktif tanpa mengulang pembacaan file lama. Gunakan tabel Product Name/Nama Produk, SKU, variasi, dan Qty. Format Shopee didukung melalui OCR untuk halaman foto. Halaman lanjutan dengan ID pesanan dan jumlah yang cocok akan disatukan. Resi Sameday bisa dicari lewat kode pengambilan. Untuk foto, gunakan Foto ke PDF. PDF hasil pindai dapat dicoba dengan OCR lokal. Periksa setiap hasil yang ditandai untuk ditinjau.</p></div></div>
    <div><span>2</span><div><b>Periksa kelompok</b><p>Ekspedisi &amp; Produk memisahkan kurir, layanan, nama, SKU, dan Qty. Pilih Produk &amp; Qty untuk mengelompokkan tanpa membedakan kurir. Jika kurir belum terbaca atau hanya berdasarkan pola nomor, periksa/nilai ulang lewat Ubah ekspedisi. Pilihan jumlah kemasan menggabungkan paket dengan jumlah dan satuan yang sama. Untuk barang bertanda “isi 10”, dua bungkus berisi total 20 buah. Cek promo seperti “Dua Pouch” lewat Atur isi.</p></div></div>
    <div><span>3</span><div><b>Cetak sesuai isi pesanan</b><p>Ketuk ikon printer di kelompok, atau pilih Cetak resi untuk mencentang beberapa produk. Buka rincian kelompok untuk memilih nomor resi tertentu. Periksa pilihan lalu tekan Cetak sekarang. PDF terurut tetap berisi semua halaman asli.</p></div></div>
    <div><span>4</span><div><b>Centang setelah mencetak</b><p>Jika kertas sudah keluar, centang Sudah dicetak. Kalau hanya sebagian berhasil, buka kelompok lalu centang per resi di kolom Cetak. Kolom Tempel terpisah. Gunakan Scan & cari resi untuk menemukan nomor label di seluruh PDF. ${nativeAvailable()?'Izinkan akses kamera untuk memindai;':'Kamera tersedia pada browser yang mendukung;'} pemindai USB/Bluetooth dan ketik nomor juga dapat digunakan. Tanda tempel tetap manual. Gunakan filter status di Daftar resi untuk melihat pesanan belum dicetak, sudah dicetak, belum ditempel, atau sudah ditempel. Filter tidak mengubah urutan PDF maupun centang. Tombol Cetak hasil hanya memilih resi yang tampil.</p></div></div>
    </div><div class="infobox">${I('ShieldCheck',21)}<span>PDF diproses di perangkat ini. Jika penyimpanan tersedia, centang cetak dan tempel tersimpan di ${nativeAvailable()?'aplikasi ini':'browser'} untuk file yang sama. Hanya nomor halaman dan pengenal file yang disimpan. Centang tempel juga tersimpan hanya sebagai nomor halaman.</span></div>`,{foot:btn('close','Mengerti','','primary')})
}
function installHelp(){
  modal('Pasang PasResi',`<p class="description">Buka aplikasi ini langsung di peramban untuk menambahkannya ke layar utama.</p><div class="steps">
    <div><span>1</span><div><b>Android</b><p>Di Chrome, buka menu tiga titik. Pilih Tambahkan ke layar utama, kemudian Instal atau Buat pintasan.</p></div></div>
    <div><span>2</span><div><b>iPhone atau iPad</b><p>Di Safari, pilih Bagikan lalu Tambahkan ke Layar Utama.</p></div></div>
    <div><span>3</span><div><b>Komputer</b><p>Gunakan ikon instal di bilah alamat Chrome atau Edge jika tersedia. Kamu juga bisa menandai halaman ini.</p></div></div></div>`,{foot:btn('close','Mengerti','','primary')})
}
function updateInstall(){
  const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone
  $('#install').hidden=!!standalone;$('.divider').hidden=!!standalone
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e})
window.addEventListener('appinstalled',()=>{installPrompt=null;toast('PasResi berhasil dipasang.')})
async function install(){
  if(!installPrompt)return installHelp()
  try{await installPrompt.prompt();await installPrompt.userChoice;installPrompt=null}catch{installHelp()}
}
function newFile(append=false){
  appendMode=append;const f=$('#file');f.value='';f.click()
}
function requestReset(){
  modal('Tutup PDF ini?',`<p class="description">Tampilan PDF akan ditutup. Centang cetak dan tempel tetap tersimpan apabila file yang sama (atau kumpulan PDF dengan urutan pilihan yang sama) dibuka kembali di ${nativeAvailable()?'aplikasi ini':'browser ini'}.</p>`,{foot:btn('close','Batal','','outline')+btn('clear','Tutup PDF','','primary')})
}
function clear(){
  batch.doc.destroy().catch(()=>{});batch=null;mode='product';resetSearch();close();render();window.scrollTo(0,0)
}
document.addEventListener('click',async e=>{
  const target=e.target.closest('[data-act]')
  if(busy)return
  if(!target){
    const row=e.target.closest('.grouprow')
    if(row&&!e.target.closest('button,a'))$('.product',row).click()
    return
  }
  const act=target.dataset.act,id=Number(target.dataset.id)
  switch(act){
    case 'guide':guide();break
    case 'install':install();break
    case 'choose':newFile(false);break
    case 'append':if(batch)newFile(true);break
    case 'sources':if(batch?.sources?.length)listSources();break
    case 'close':close();break
    case 'reset':requestReset();break
    case 'clear':clear();break
    case 'clear-status':modal('Hapus status file ini?', '<p class="description">Semua centang cetak dan tempel untuk PDF ini akan dikosongkan. Isi PDF tidak berubah.</p>',{foot:btn('close','Batal','','outline')+btn('confirm-clear-status','Hapus status','','primary')});break
    case 'confirm-clear-status':clearChecklist(batch);close();render();toast('Status file dikosongkan.');break
    case 'photos':photo.open();break
    case 'home':if(batch)requestReset();else{photo.close();render()}break
    case 'product':case 'pieces':case 'carrier':mode=act;render();break
    case 'filter-status':statusFilter=target.dataset.id;renderGroups();$('#status-filters [aria-pressed=true]')?.focus({preventScroll:true});break
    case 'reset-filter':resetSearch();render();break
    case 'print-visible-group':{const g=currentGroups().find(x=>x.no===id);if(g?.matches.length)printer.start(batch,plan,g.matches);break;}
    case 'edit-carrier':editCarrier(id);break
    case 'settings':settings();break
    case 'group':showGroup(id);break
    case 'view':view(id);break
    case 'toggle':mark(id);showGroup(findRow(id).group);break
    case 'export':await output();break
    case 'quality-pdf':await qualityPdf();break
    case 'pick-print':printer.start(batch,plan);break
    case 'print-group':printer.start(batch,plan,plan.groups[id-1].rows);break
    case 'print-one':printer.start(batch,plan,[findRow(id)]);break
    case 'lookup':lookup();break
    case 'feedback-test':if(lookupActive){feedback.unlock();feedback.signal(target.dataset.id);break;}break;
    case 'manual-scan':if(lookupActive){feedback.unlock();const form=$('#scan-form',dialog);if(form?.hidden)showManual();else hideManual()}break
    case 'camera':if(lookupActive){feedback.unlock();hideManual();if(scanner.active())lookupNext();else scanner.start()}break
    case 'lookup-next':lookupNext();break
    case 'lookup-mark':if(lookupActive&&lookupRow?.page===id&&!lookupRow.done&&plan.sorted.includes(lookupRow)){mark(id);showLookupResult(lookupValues,true);if(scanner.active()){ignoreCamera=new Set(lookupValues.map(normalizeCode));$('#scan-result',dialog).textContent='Sudah ditempel. Arahkan kamera ke barcode berikutnya.';scanner.resume();}}break
    case 'lookup-undo':if(lookupActive&&lookupRow?.page===id&&lookupRow.done&&confirm('Batalkan tanda tempel untuk resi ini? Pastikan resi memang belum ditempel.')){scanner.pause();mark(id);showLookupResult(lookupValues,false,true);}break
    case 'stop-camera':scanner.stop();break
    case 'pack':pack();break
    case 'gpack':pack(id);break
    case 'step':case 'again':if(id)pack(packGroup,id);break
    case 'finishone':{
      mark(id);const r=findRow(id)
      const pool=packGroup?plan.groups[packGroup-1].rows:plan.sorted
      const next=pool.find(t=>t.print>r.print&&!t.done)
      pack(packGroup,r.done?next?.page||0:id);break
    }
    case 'review':review();break
    case 'fix':fix(id);break
    case 'skip':case 'restore':findRow(id).skip=act==='skip';afterReview();break
  }
})
document.addEventListener('change',ev=>{
  if(ev.target.dataset.feedback){feedback.set(ev.target.dataset.feedback,ev.target.checked);if(ev.target.checked)feedback.unlock();return;}
  if(ev.target.id==='group-mode'){mode=ev.target.value;render();return;}
  if(ev.target===fileInput&&fileInput.files.length){const files=[...fileInput.files],add=appendMode;appendMode=false;if(add&&batch)appendBatch(files);else readBatch(files)}
  if(ev.target.dataset.groupPrinted)markPrinted(plan.groups[Number(ev.target.dataset.groupPrinted)-1].rows,ev.target.checked)
  if(ev.target.dataset.printed)markPrinted([findRow(ev.target.dataset.printed)],ev.target.checked)
  if(ev.target.dataset.done)mark(Number(ev.target.dataset.done))
})
const fileInput=$('#file')
document.addEventListener('input',ev=>{if(ev.target.id==='search'){search=ev.target.value;renderGroups()}if(ev.target.id==='scan-code'&&lookupActive){lookupRow=null;lookupValues=[];$('#scan-details',dialog).innerHTML='';const out=$('#scan-result',dialog);out.className='scan-result';out.textContent='Cari nomor resi yang dimasukkan.';}})
const hover=$('#drop')
document.addEventListener('dragover',ev=>{
  if(!ev.dataTransfer.types.includes('Files'))return
  ev.preventDefault()
  if(!dialog.open&&!photo.active)hover.hidden=false
})
document.addEventListener('dragleave',ev=>{if(!ev.relatedTarget)hover.hidden=true})
document.addEventListener('drop',ev=>{
  ev.preventDefault();hover.hidden=true
  if(dialog.open||photo.active)return
  const f=ev.dataTransfer.files
  if(f.length && [...f].every(x=>x.type.startsWith('image/')||/\.(jpe?g|png|webp|heic|heif|bmp)$/i.test(x.name))){if(batch){toast('Tutup PDF dulu untuk menggabungkan foto.');return}photo.open([...f]);return}
  if(!f.length||![...f].every(x=>/\.pdf$/i.test(x.name)||x.type==='application/pdf')){toast('Pilih beberapa PDF resi atau beberapa foto, jangan dicampur.');return}
  if(batch)appendBatch([...f]);else readBatch([...f]);
})
updateInstall();render()
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{})
