import {nativeAvailable,sendNativePdf} from './native-pdf.mjs'
import {icon as I} from './icons.mjs'
import {pagesOf,originalSpan,variant} from './packing.mjs'
import {safe} from './export.mjs'
import {printGroups,filterGroups,chooseOrders,printPdf,shortLine,groupSubtitle,printedCount} from './selection.mjs'

const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))
const code=r=>r.awb||(r.pickup?'Sameday · '+r.pickup:'ID '+r.order)
const title=g=>g.items.map(shortLine).join(' + ')
const unitLabel=g=>g.amount+' '+g.unit
const detail=g=>[groupSubtitle(g),g.mixed?'Campuran':'Qty '+g.qty].filter(Boolean).join(' · ')
const action=(id,label,ico,cls='outline')=>`<button type="button" class="${cls}" data-choose="${id}">${ico?I(ico,18):''}${label}</button>`

export function createPrintUI({dialog,modal,progress,finish,notify,mark,toast}){
  let batch,groups,chosen,expanded,visible,query,filter,status,ready,frame=null,url='',job=0
  const q=s=>dialog.querySelector(s)
  const all=s=>[...dialog.querySelectorAll(s)]
  function dispose(){
    job++
    if(frame){frame.remove();frame=null}
    if(url){
      const old=url
      setTimeout(()=>URL.revokeObjectURL(old),60000)
      url=''
    }
    ready=null
  }
  function reset(){
    dispose()
    batch=groups=chosen=expanded=visible=null
  }
  function start(data,plan,rows=null){
    if(!data||!plan.sorted.length)return
    batch=data
    groups=printGroups(plan)
    query='';filter='all';status='unprinted';chosen=new Set();expanded=new Set()
    if(rows?.length){
      const pending=rows.filter(r=>!r.printed)
      const these=pending.length?pending:rows
      if(!pending.length)status='printed'
      chosen=new Set(these.map(r=>r.page))
      prepare(pending.length?rows.length-pending.length:0)
    }else selector()
  }
  function keepStatus(){
    const eligible=filterGroups(groups,'','all',status).flatMap(g=>g.rows)
    chosen=new Set(eligible.filter(r=>chosen.has(r.page)).map(r=>r.page))
  }
  function selector(){
    keepStatus()
    const rows=groups.flatMap(g=>g.rows)
    const n=printedCount(rows)
    const opts=Array.from(new Set(groups.map(unitLabel)))
    const opt=(value,label)=>`<option value="${value}" ${value===filter?'selected':''}>${label}</option>`
    const stateTab=(value,label)=>`<button data-choose="status" data-filter="${value}" aria-pressed="${status===value}">${label}</button>`
    const ignored=batch.doc.numPages-rows.reduce((a,r)=>a+pagesOf(r).length,0)
    modal('Cetak sesuai isi pesanan',`<div class="pickfilter">
      <div class="segment printtabs">${stateTab('unprinted','Belum ('+(rows.length-n)+')')}${stateTab('printed','Dicetak ('+n+')')}${stateTab('all','Semua ('+rows.length+')')}</div>
      <div class="picksearch"><div class="search">${I('Search',18)}<input id="print-query" type="search" value="${esc(query)}" aria-label="Cari produk atau nomor resi" placeholder="Cari produk atau resi"></div>
      <select id="print-amount" aria-label="Saring isi paket">${opt('all','Semua isi')}${opts.map(x=>opt(x,x)).join('')}${groups.some(g=>g.mixed)?opt('mixed','Campuran'):''}</select></div>
      </div>
      ${ignored?`<p class="smallnote">${ignored} halaman di luar kelompok belum disertakan. Periksa di layar utama.</p>`:''}
      <div class="pickbulk"><label><input type="checkbox" data-select="visible"><span id="pick-all-label">Pilih semua</span></label>${action('clear','Kosongkan','','text')}</div>
      <div id="pick-list"></div>`,{
        size:'medium printpicker',foot:`<div class="picked" role="status"></div>${action('prepare','Lanjut','Printer','primary')}`})
    refresh()
  }
  function refresh(){
    visible=filterGroups(groups,query,filter,status)
    const list=q('#pick-list')
    q('#pick-all-label').textContent=(query||filter!=='all'?'Pilih hasil':'Pilih semua')+' ('+visible.reduce((n,g)=>n+g.rows.length,0)+')'
    list.innerHTML=visible.length?visible.map(g=>{
      const open=expanded.has(g.no)
      const count=g.rows.length
      const t=esc(title(g))
      const multi=g.rows.filter(r=>pagesOf(r).length>1).length
      const sub=esc(detail(g))
      return `<div class="pickgroup">
        <div class="pickrow"><label>
        <input type="checkbox" data-select="group" value="${g.no}" aria-label="Pilih ${t}, ${sub}">
        <span class="picktitle"><b>${t}</b><small>${sub}</small>
        <span class="pickmeta"><span class="pill tone${Math.min(4,g.amount)}">${unitLabel(g)}</span><span>${count} resi</span>${multi?`<span>${multi} bersambung</span>`:''}</span></span></label>
        <button type="button" class="expand" data-choose="expand" data-no="${g.no}" aria-expanded="${open}" aria-label="Lihat resi ${t}">${I('ChevronDown',20)}</button></div>
        ${open?`<div class="pickorders">
          <div class="pickdesc">${g.items.map(i=>`<div>${esc(i.name)} · ${esc(variant(i))} · Qty ${i.qty}</div>`).join('')}</div>
          ${g.rows.map(r=>`<label><input data-select="one" type="checkbox" value="${r.page}"><span>${esc(code(r))}${r.printed?'<small>Sudah dicetak</small>':''}</span><small>Asal ${originalSpan(r)}</small></label>`).join('')}
        </div>`:''}
      </div>`
    }).join(''):`<div class="empty">${I('Printer',26)}<b>${!query&&filter==='all'&&status==='unprinted'?'Semua resi sudah dicentang':!query&&filter==='all'&&status==='printed'?'Belum ada resi yang dicentang':'Tidak ada resi yang cocok'}</b><span>Ganti filter atau pilih tab Semua.</span></div>`
    sync()
  }
  function sync(){
    const shown=visible.flatMap(g=>g.rows)
    const set=(box,rows)=>{
      const selected=rows.filter(r=>chosen.has(r.page)).length
      box.checked=!!rows.length&&rows.length===selected
      box.indeterminate=selected>0&&selected<rows.length
      box.disabled=!rows.length
    }
    set(q('[data-select="visible"]'),shown)
    const map=new Map(visible.map(g=>[g.no,g]))
    for(const el of all('[data-select="group"]'))set(el,map.get(+el.value).rows)
    for(const el of all('[data-select="one"]'))el.checked=chosen.has(+el.value)
    for(const row of all('.pickgroup')){
      const checkbox=row.querySelector('[data-select=group]')
      row.classList.toggle('selected',checkbox.checked||checkbox.indeterminate)
    }
    const {orders,pages}=chooseOrders(groups,chosen)
    const hidden=orders.length-shown.filter(r=>chosen.has(r.page)).length
    q('.picked').innerHTML=`<b>${orders.length} resi dipilih</b><small>${pages.length} halaman${hidden?' · '+hidden+' resi di luar filter':''}</small>`
    q('[data-choose="prepare"]').disabled=!chosen.size
    q('[data-choose="clear"]').disabled=!chosen.size
  }
  function markPanel(){
    const {orders}=ready
    const count=printedCount(orders)
    const field=q('#mark-batch')
    const btn=q('[data-choose="print"]')
    btn.innerHTML=I('Printer',18)+(count?'Cetak ulang':'Cetak sekarang')
    const warn=q('#repeat-note')
    warn.hidden=!count
    warn.textContent=count+' resi sudah ditandai dicetak. Lanjutkan hanya untuk cetak ulang.'
    field.checked=count===orders.length
    field.indeterminate=count>0&&count<orders.length
    q('#mark-label').textContent=orders.length===1?'Sudah dicetak':'Tandai '+orders.length+' resi sudah dicetak'
    q('#mark-help').textContent=(count===orders.length?'Semua resi pilihan sudah dicentang.':'Centang setelah hasil cetak keluar.')+(batch.printKey?'':' Tanda hanya tersimpan selama sesi ini.')
  }
  async function prepare(omitted=0){
    if(!chosen.size)return
    const picked=chooseOrders(groups,chosen)
    progress('Menyiapkan cetak','Mengambil '+picked.pages.length+' halaman asli…')
    try{
      const bytes=await printPdf(batch.bytes,picked,batch.doc.numPages)
      const blob=new Blob([bytes],{type:'application/pdf'})
      const fileUrl=URL.createObjectURL(blob)
      const name=safe(batch.name.replace(/\.pdf$/i,''))+'-'+(picked.chosen.length===1?safe(title(picked.chosen[0])):'Pilihan')+'-'+picked.orders.length+'-resi.pdf'
      const already=printedCount(picked.orders)
      const n=picked.orders.length,m=picked.pages.length
      const lines=picked.chosen.map(g=>`<div class="printline"><div><b>${esc(title(g))}</b><small>${esc(detail(g))} · ${unitLabel(g)} per paket</small></div><strong>${g.rows.length} resi</strong></div>`).join('')
      const extra=`<div class="message" id="repeat-note" hidden></div>`+(omitted?`<p class="smallnote">${omitted} resi yang sudah dicetak tidak disertakan.</p>`:'')
      finish()
      modal('Konfirmasi cetak',`<div class="printtotal"><div><b>${n} resi</b><span>${m} halaman asli · ${picked.amount} ${picked.unit}</span></div>${action('edit','Ubah pilihan','Pencil','text')}</div>
        ${extra}<div class="printlines">${lines}</div>
        ${n!==m?'<p class="smallnote">Halaman lanjutan ikut dicetak bersama resinya.</p>':''}
        <div class="printlinks">
          <a href="${fileUrl}" target="_blank" rel="noopener" class="text">${I('Eye',18)}Buka PDF</a>
          <a href="${fileUrl}" download="${esc(name)}" class="text">${I('Download',18)}Unduh PDF</a>
        </div>
        <div id="printhint" class="smallnote" role="status">Jika dialog cetak tidak muncul, buka PDF lalu pilih Cetak di pembaca PDF.</div>
        <label class="markbatch"><input type="checkbox" id="mark-batch"><span><b id="mark-label"></b><small id="mark-help"></small></span></label>`,{
          size:'printready',foot:action('done','Selesai','','outline')+action('print',already?'Cetak ulang':'Cetak sekarang','Printer','primary')})
      ready=picked;url=fileUrl
      markPanel()
    }catch(e){
      finish();notify('Pilihan belum bisa dicetak','Periksa PDF asli dan coba pilih lagi. Tidak ada resi yang dicentang otomatis.')
    }
  }
  dialog.addEventListener('input',ev=>{
    if(ev.target.id==='print-query'){query=ev.target.value;refresh()}
  })
  dialog.addEventListener('change',ev=>{
    const el=ev.target
    if(el.id==='print-amount'){filter=el.value;refresh();return}
    if(el.id==='mark-batch'&&ready){mark(ready.orders,el.checked);markPanel();return}
    if(!el.dataset.select)return
    const pages=el.dataset.select==='one'?[+el.value]:(el.dataset.select==='visible'?visible.flatMap(g=>g.rows):visible.find(g=>g.no===+el.value).rows).map(r=>r.page)
    for(const page of pages)el.checked?chosen.add(page):chosen.delete(page)
    sync()
  })
  dialog.addEventListener('click',ev=>{
    const button=ev.target.closest('[data-choose]')
    if(!button)return
    const {choose,no}=button.dataset
    if(choose==='status'){
      status=button.dataset.filter
      keepStatus()
      for(const btn of all('.printtabs button'))btn.setAttribute('aria-pressed',String(btn===button))
      refresh()
    }
    if(choose==='expand'){
      const old=q('.dbody').scrollTop
      if(expanded.has(+no))expanded.delete(+no);else expanded.add(+no)
      refresh()
      q('.dbody').scrollTop=old
      q('[data-no="'+no+'"]')?.focus({preventScroll:true})
    }
    if(choose==='clear'){chosen.clear();sync()}
    if(choose==='prepare')prepare()
    if(choose==='edit'){
      if(status==='all'&&ready&&printedCount(ready.orders)===ready.orders.length){status='unprinted';query='';filter='all'}
      selector()
    }
    if(choose==='print')printReady(button)
    if(choose==='done')dialog.querySelector('[data-act=close]').click()
  })


  // Use the viewer's native PDF print command when available. For browsers without
  // inline PDFs, use the source PDF's print render at the original physical size.
  async function printReady(button){
    if(!ready||button.disabled)return
    const hint=q('#printhint')
    if(nativeAvailable()){
      button.disabled=true;hint.textContent='Menyiapkan PDF asli untuk cetak Android…';
      try{await sendNativePdf(url,'Resi-pilihan.pdf','print');hint.textContent='Konfirmasi cetak di Android. Centang setelah kertas keluar.';}
      catch(e){hint.textContent=e.message||'PDF belum bisa dicetak.';}finally{button.disabled=false}return;
    }
    const id=++job
    const source=batch.doc
    const selected=ready.pages.slice()
    if(frame)frame.remove()
    const child=frame=document.createElement('iframe')
    child.className='printframe'
    child.title='Dokumen cetak'
    child.setAttribute('aria-hidden','true')
    child.tabIndex=-1
    const fallback='Jika dialog cetak tidak muncul, pilih Buka PDF lalu Cetak di pembaca PDF.'
    button.disabled=true
    hint.textContent='Menyiapkan halaman asli…'
    try{
      if(navigator.pdfViewerEnabled&&!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)){
        const loaded=new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('PDF belum terbuka')),15000)
          child.addEventListener('load',()=>{clearTimeout(timeout);resolve()},{once:true})
          child.addEventListener('error',()=>{clearTimeout(timeout);reject(Error('PDF tidak terbuka'))},{once:true})
        })
        child.src=url;document.body.append(child)
        await loaded
      }else{
        document.body.append(child)
        const doc=child.contentDocument
        doc.title='Resi pilihan'
        const style=doc.createElement('style')
        doc.head.append(style)
        let baseSize=''
        const rules=['html,body{padding:0;margin:0} img{display:block;margin:0;object-fit:contain;break-inside:avoid;break-after:page}img:last-child{break-after:auto}']
        const canvas=document.createElement('canvas')
        for(const [idx,n] of selected.entries()){
          if(job!==id)return
          hint.textContent='Menyiapkan halaman '+(idx+1)+' dari '+selected.length+'…'
          const p=await source.getPage(n)
          if(job!==id)return
          const v=p.getViewport({scale:1})
          const size=v.width+'pt '+v.height+'pt'
          if(!baseSize){
            baseSize=size
            rules.push('@page {size:'+size+';margin:0}')
          }
          if(size!==baseSize)throw Error('Ukuran halaman beragam')
          const viewport=p.getViewport({scale:Math.min(4,Math.sqrt(8200000/(v.width*v.height)))})
          canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
          await p.render({canvasContext:canvas.getContext('2d'),viewport,intent:'print'}).promise
          if(job!==id)return
          const im=doc.createElement('img')
          im.style.width=v.width+'pt';im.style.height=v.height+'pt'
          im.src=canvas.toDataURL('image/png')
          doc.body.append(im)
          await im.decode()
          p.cleanup()
        }
        canvas.width=canvas.height=0
        style.textContent=rules.join('\n')
        await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
      }
      if(job!==id)return
      if(!child.contentWindow||typeof child.contentWindow.print!=='function')throw Error('Printer tidak tersedia')
      hint.textContent=fallback
      child.contentWindow.focus()
      child.contentWindow.print()
    }catch(e){
      if(job===id)hint.textContent='Gunakan Buka PDF, lalu pilih Cetak di pembaca PDF untuk mencetak halaman pilihan.'
    }finally{
      if(job===id)button.disabled=false
    }
  }
  return {start,dispose,reset}
}
