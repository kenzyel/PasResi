import {key,pagesOf,unitOf,pieces,qty,nameOf,warning,variant,carrierLabel} from './packing.mjs'
import {reorderPdf} from './export.mjs'

// Always select an order, never just the page that happens to carry its barcode.
// The first original page identifies an order within this one open PDF.
export function printGroups(plan){
  const groups=new Map()
  for(const r of plan.sorted){
    if(r.skip||warning(r))continue
    const id=plan.mode==='carrier'?JSON.stringify([carrierLabel(r),key(r)]):key(r)
    if(!groups.has(id))groups.set(id,{
      no:groups.size+1,items:r.items,amount:pieces(r),unit:unitOf(r.items),rows:[],
      qty:qty(r),mixed:r.items.length>1,carrier:plan.mode==='carrier'?carrierLabel(r):'',
    })
    groups.get(id).rows.push(r)
  }
  return [...groups.values()]
}
export const shortLine=i=>nameOf(i)+' × '+i.qty
export function groupSubtitle(group){
  const terms=group.carrier?[group.carrier]:[]
  for(const i of group.items){
    const name=nameOf(i)
    if(i.sku&&i.sku.toLowerCase()!=='default'&&i.sku!=='Bumbu '+name)terms.push(i.sku)
    if(i.seller&&i.seller.toLowerCase()!==name.toLowerCase())terms.push(i.seller)
  }
  return [...new Set(terms)].join(' · ')
}
export function filterGroups(groups,search='',filter='all',state='all'){
  const words=search.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const filtered=[]
  for(const g of groups){
    if(filter==='mixed'?!g.mixed:filter!=='all'&&filter!==g.amount+' '+g.unit)continue
    const label=g.items.map(i=>[i.name,nameOf(i),variant(i),'qty '+i.qty].join(' ')).join(' ')+' '+g.amount+' '+g.unit
    const eligible=printStates(g.rows,state)
    const rows=words.length?eligible.filter(r=>{
      const txt=[label,r.awb,r.order,r.pickup,carrierLabel(r)].join(' ').toLowerCase()
      return words.every(w=>txt.includes(w))
    }):eligible
    if(rows.length)filtered.push({...g,rows})
  }
  return filtered
}
export function chooseOrders(groups,selection){
  const chosen=[],orders=[]
  for(const g of groups){
    const rows=g.rows.filter(r=>selection.has(r.page))
    if(!rows.length)continue
    chosen.push({...g,rows})
    orders.push(...rows)
  }
  const pages=orders.flatMap(pagesOf)
  if(orders.length!==selection.size||new Set(pages).size!==pages.length)
    throw Error('Pilihan tidak cocok dengan PDF ini.')
  return {chosen,orders,pages,amount:orders.reduce((a,r)=>a+pieces(r),0),unit:unitOf(orders.flatMap(r=>r.items))}
}
export async function printPdf(bytes,selection,numPages){
  const {pages}=selection
  if(!pages.length||new Set(pages).size!==pages.length||pages.some(p=>!Number.isInteger(p)||p<1||p>numPages))
    throw Error('Halaman terpilih tidak valid.')
  if(pages.length===numPages)return reorderPdf(bytes,pages)
  const {PDFDocument}=(await import('./vendor/print.mjs')).default
  const src=await PDFDocument.load(bytes,{updateMetadata:false})
  if(src.getPageCount()!==numPages)throw Error('Jumlah halaman sumber tidak sesuai.')
  // Copy only the selected page objects and resources. Never draw on a label.
  const dst=await PDFDocument.create({updateMetadata:false})
  const copies=await dst.copyPages(src,pages.map(n=>n-1))
  for(const p of copies)dst.addPage(p)
  if(dst.getPageCount()!==pages.length)throw Error('Jumlah halaman keluaran tidak sesuai.')
  return dst.save({addDefaultPage:false,updateFieldAppearances:false,useObjectStreams:false,objectsPerTick:120})
}

export const printedCount=rows=>rows.filter(r=>r.printed).length
export const printStates=(rows,state)=>rows.filter(r=>state==='all'||(state==='printed'?r.printed:!r.printed))
// Keep a checklist of page indexes under the exact file's fingerprint, with no file names or order identifiers.
export async function restorePrinted(batch){
  batch.printKey=null;batch.attachKey=null
  try{
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',batch.fingerprintBytes||batch.bytes))
    const key='pasresi:printed:v1:'+Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')
    const saved=JSON.parse(localStorage.getItem(key)||'[]')
    const pages=new Set(Array.isArray(saved)?saved:[])
    for(const r of batch.records)r.printed=pages.has(r.page)
    batch.printKey=key
    const attachKey=key.replace('printed:v1','attached:v1')
    const attached=JSON.parse(localStorage.getItem(attachKey)||'[]')
    const attachedPages=new Set(Array.isArray(attached)?attached:[])
    for(const r of batch.records)r.done=attachedPages.has(r.page)
    batch.attachKey=attachKey
  }catch{}
}
export function rememberPrinted(batch,rows,printed){
  for(const r of rows)r.printed=!!printed
  if(!batch.printKey)return false
  try{
    const marked=batch.records.filter(r=>r.printed).map(r=>r.page)
    if(marked.length)localStorage.setItem(batch.printKey,JSON.stringify(marked))
    else localStorage.removeItem(batch.printKey)
    return true
  }catch{batch.printKey=null;return false}
}

export function rememberAttached(batch){
  if(!batch.attachKey)return false
  try{
    const pages=batch.records.filter(r=>r.done).map(r=>r.page)
    if(pages.length)localStorage.setItem(batch.attachKey,JSON.stringify(pages))
    else localStorage.removeItem(batch.attachKey)
    return true
  }catch{batch.attachKey=null;return false}
}
export function clearChecklist(batch){
  try{if(batch.printKey)localStorage.removeItem(batch.printKey);if(batch.attachKey)localStorage.removeItem(batch.attachKey)}catch{}
  for(const r of batch.records){r.done=false;r.printed=false}
}
