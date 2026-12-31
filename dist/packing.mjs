// All order data lives in the current tab. Never infer a customer's address.
export const clean=s=>String(s??'').normalize('NFC').replace(/\s+/gu,' ').trim()
export const identity=it=>JSON.stringify([clean(it.name),clean(it.sku),clean(it.seller)])
const countWords={satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,delapan:8,sembilan:9,sepuluh:10}
function unitsPerQty(it){
  const label=(it.name+' '+it.sku+' '+it.seller).toLowerCase()
  const sizes=new Set([...label.matchAll(/\b([1-9]\d?|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\s*(?:pouch(?:es)?)\b/g)].map(x=>countWords[x[1]]||Number(x[1])))
  if(!sizes.size&&/\bbeli dua lebih hemat\b/.test(label))sizes.add(2)
  return sizes.size===1?[...sizes][0]:1
}
export function item(name,sku,qty,seller='',factor=0){
  const it={name:clean(name),sku:clean(sku),seller:clean(seller),qty:Number(qty)}
  it.factor=factor||unitsPerQty(it)
  // A bag marked "isi 10" has ten pieces inside. Never multiply the shipping Qty by that number.
  const label=[it.name,it.sku,it.seller].join(' ')
  const counts=new Set([...label.matchAll(/\bisi\s*:?\s*(\d{1,4})\b(?!\s*(?:gram|gr|kg|g|ml|liter|l|pouch|bungkus|pack)\b)/gi)].map(m=>Number(m[1])))
  if(counts.size===1&&[...counts][0]>0)it.inside=[...counts][0]
  it.unit=it.inside||/\b(?:bakso|bungkus)\b/i.test(label)?'bungkus':'pouch'
  return it
}
const sum=(a,fn)=>a.reduce((v,p)=>v+fn(p),0)
export const qty=r=>sum(r.items,i=>i.qty)
export const pieces=r=>sum(r.items,i=>i.qty*i.factor)
export const variant=i=>[i.sku,i.seller].filter(Boolean).join(' · ')||'Tanpa varian'
export const key=r=>JSON.stringify(r.items.map(i=>[identity(i),i.qty,i.factor]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]-b[1]||a[2]-b[2]))
export function condensed(s){
  s=clean(s)
  if(/\bbumbu rendang\b/i.test(s)){
    if(/\bdua pouch\b/i.test(s))return 'Rendang Dua Pouch'
    if(/\b250 gram\b/i.test(s))return 'Rendang 250 g'
    if(/rempah khas padang/i.test(s))return 'Rendang Rempah Khas Padang'
  }
  return s
}
export function nameOf(i){
  if(/^bumbu masak\b/i.test(i.name)&&/^bumbu \S/i.test(i.sku))return i.sku.replace(/^bumbu /i,'')
  if(/^bumbu gulai\b/i.test(i.name)&&/225\s*(?:g|gram)\b/i.test(i.name))return 'Gulai 225 g'
  if(/^tahu bakso\b/i.test(i.name)&&i.inside)return 'Tahu bakso isi '+i.inside
  return condensed(i.name)
}
export const lineTitle=i=>nameOf(i)+' × '+i.qty
export const unitOf=items=>{
  const types=new Set(items.map(i=>i.unit||'pouch'))
  return types.size===1?[...types][0]:'kemasan'
}
export const pagesOf=r=>r.pages||[r.page]
export const span=(first,last)=>first===last?String(first):first+'–'+last
export function originalSpan(r){
  const pages=pagesOf(r)
  return pages.every((p,i)=>p===pages[0]+i)?span(pages[0],pages.at(-1)):pages.join(', ')
}
export const printedSpan=r=>span(r.print,r.print+pagesOf(r).length-1)
function rowsOf(parts,tol=.36){
  const rows=[]
  for(const p of [...parts].sort((a,b)=>a.y-b.y||a.x-b.x)){
    let last=rows.at(-1)
    if(!last||p.y-last.y>Math.max(1.2,Math.min(last.h,p.h)*tol)){
      last={y:p.y,h:p.h,a:[]};rows.push(last)
    }
    last.a.push(p)
  }
  for(const r of rows){r.a.sort((a,b)=>a.x-b.x); r.str=clean(r.a.map(a=>a.str).join(' '))}
  return rows
}
// Shopee packing tables use row numbers, SKU, Variasi, Qty and a Pesan footer,
// rather than TikTok's Qty Total. Preserve distinct SKU and variation values.
export function parseShopeePage(parts,page,ocr=false){
  const rows=rowsOf(parts,ocr?.67:.36),all=rows.map(r=>r.str).join('\n'),issue=[];
  const rec={page,platform:'Shopee',ocr,items:[],awb:'',order:'',issue,done:false,skip:false,hasLabel:true};
  const heads=rows.filter(r=>/\bnama produk\b/i.test(r.str)&&/\bsku\b/i.test(r.str)&&/\bvariasi\b/i.test(r.str)&&/\b(?:qty|oty)\b/i.test(r.str));
  if(heads.length!==1){issue.push('Tabel Shopee tidak terbaca atau lebih dari satu pesanan.');return rec;}
  const header=heads[0];
  const end=rows.find(r=>r.y>header.y&&/\b(?:pesan(?:an)?|no\.? pesanan|order id)\s*[:：]/i.test(r.str));
  const footer=end?.str||'';
  const ids=Array.from(footer.matchAll(/\(([A-Z0-9-]{8,32})\)/gi),x=>x[1].toUpperCase());
  rec.order=ids[0]||all.match(/(?:no\.?|nomor|id)\s*pesanan\s*[:：]?\s*([A-Z0-9-]{8,32})/i)?.[1]||'';
  const candidates=new Map();
  // The same tracking number is printed more than once on Shopee labels.
  for(const p of parts){
    const code=clean(p.str).toUpperCase().replace(/^[([]|[)\]]$/g,'');
    if(code===rec.order||!(/^[A-Z]{1,8}\d{7,22}[A-Z0-9]{0,5}$/.test(code)||/^\d{10,20}$/.test(code)))continue;
    const old=candidates.get(code)||{count:0,conf:0};old.count++;old.conf=Math.max(old.conf,p.conf??100);candidates.set(code,old);
  }
  const repeat=[...candidates].sort((a,b)=>b[1].count-a[1].count||b[1].conf-a[1].conf);
  const fromFooter=ids[1]&&(/^[A-Z]{1,8}\d{7,22}[A-Z0-9]{0,5}$/.test(ids[1])||/^\d{10,20}$/.test(ids[1]))?ids[1]:'';
  rec.awb=fromFooter|| (repeat[0]?.[1].count>=2?repeat[0][0]:'') || all.match(/(?:no\.?\s*resi|awb|tracking (?:no\.?|number))\s*[:#-]?\s*([A-Z0-9-]{8,30})/i)?.[1]||'';
  const pickup=all.match(/kode\s*pengambilan\s*[:：]?\s*([A-Z\d-]{4,15})\b/i)?.[1];
  if(pickup&&/\d/.test(pickup))rec.pickup=pickup.toUpperCase();
  if(!rec.awb&&!rec.pickup)issue.push('Nomor resi atau kode pengambilan Shopee belum terbaca dengan pasti.');
  if(!rec.order)issue.push('Nomor pesanan Shopee belum terbaca.');
  if(fromFooter&&repeat[0]?.[1].count>=2&&repeat[0][0]!==fromFooter)issue.push('Nomor resi di dua bagian label berbeda. Periksa sebelum mencetak.');
  if(repeat.length>1&&repeat[0][1].count>=2&&repeat[0][1].count===repeat[1][1].count&&repeat[0][0]!==repeat[1][0])issue.push('Lebih dari satu nomor resi terdeteksi.');
  if(!end){issue.push('Bagian akhir tabel Shopee belum terbaca.');return rec;}
  const nameHead=header.a.find(p=>/^nama(?: produk)?$/i.test(p.str));
  const skuHead=header.a.find(p=>/^sku$/i.test(p.str));
  const varHead=header.a.find(p=>/^variasi$/i.test(p.str));
  const qtyHead=header.a.find(p=>/^(?:qty|oty)$/i.test(p.str));
  if(!nameHead||!skuHead||!varHead||!qtyHead||!(nameHead.x<skuHead.x&&skuHead.x<varHead.x&&varHead.x<qtyHead.x)){issue.push('Kolom Shopee belum dikenali.');return rec;}
  const pad=header.h*.60,entries=[];let current=null;
  for(const row of rows.filter(r=>r.y>header.y&&r.y<end.y)){
    const a=row.a,number=a.find(t=>t.x<nameHead.x-pad&&/^\d{1,3}$/.test(t.str)&&(t.conf??100)>=85);
    const quant=a.filter(t=>t.x>=qtyHead.x-pad*1.4&&t.x<=qtyHead.x+header.h*4&&/^\d{1,4}$/.test(t.str));
    const namePresent=a.some(t=>t.x>=nameHead.x-pad&&t.x<skuHead.x-pad&&/[A-Z]/i.test(t.str));
    if(number||(quant.length===1&&namePresent)){
      if(number&&Number(number.str)!==entries.length+1)issue.push('Urutan produk Shopee perlu diperiksa.');
      if(quant.length!==1||Number(quant[0].str)<1||(quant[0].conf??100)<72)issue.push('Qty Shopee belum terbaca dengan pasti.');
      current={name:[],sku:[],vari:[],qty:quant.length===1?Number(quant[0].str):0};entries.push(current);
    }
    if(!current)continue;
    // Text before the product name is the row index; text beyond Qty is a label artifact.
    for(const t of a){
      if(t.x<nameHead.x-pad||t.x>=qtyHead.x-pad*1.4)continue;
      if(t.x>=varHead.x-pad)current.vari.push(t.str);
      else if(t.x>=skuHead.x-pad)current.sku.push(t.str);
      else current.name.push(t.str);
    }
  }
  for(const e of entries){
    if(!e.name.length||!e.qty){issue.push('Nama produk atau Qty kurang lengkap.');continue;}
    rec.items.push(item(e.name.join(' '),e.vari.join(' '),e.qty,e.sku.join(' ')));
  }
  if(!rec.items.length)issue.push('Produk Shopee belum ditemukan.');
  rec.issue=[...new Set(issue)];return rec;
}
export const CARRIERS=['SPX Express','J&T Express','J&T Cargo','AnterAja','JNE','SiCepat','ID Express','Ninja Xpress','Pos Indonesia','GoSend','GrabExpress','Lion Parcel','TIKI','SAP Express','Paxel','Wahana','Lalamove','Lainnya'];
export function detectCarrier(parts,record={}){
  const rows=rowsOf(parts,parts.some(p=>p.conf!==undefined)?.67:.36);
  const first=rows[0]?.y||0,recipient=rows.find(r=>/\b(?:penerima|pengirim|recipient|sender)\b/i.test(r.str))?.y||Infinity;
  const top=rows.filter(r=>r.y<=first+120&&r.y<recipient).map(r=>r.str).join(' ');
  const all=rows.map(r=>r.str).join('\n');
  const explicit=all.match(/(?:ekspedisi|jasa kirim|shipping provider|logistics provider|kurir)\s*[:：]\s*([^\n]{2,40})/i)?.[1]||'';
  const head=top+' '+explicit, awb=String(record.awb||'').toUpperCase();
  let carrier='',carrierSource='text';
  const rules=[
    ['J&T Cargo',/\bJ\s*[&+]?\s*T\s*CARGO\b/i],
    ['J&T Express',/\bJ\s*[&+]\s*T(?:\s*EXPRESS)?\b|\bJNT\s*EXPRESS\b|\bJ\s*T\s*EXPRESS\b/i],
    ['SPX Express',/\bSPX(?:\s*EXPRESS)?\b|\bSHOPEE\s*EXPRESS\b/i],
    ['AnterAja',/\bANTER\s*A[J I]A\b|\bPAK\s*EKO\s*AJA\b/i],
    ['JNE',/\bJNE\b/i],['SiCepat',/\bSI\s*CEPAT\b/i],['ID Express',/\bID\s*EXPRESS\b/i],
    ['Ninja Xpress',/\bNINJA\s*(?:X|EX)PRESS\b/i],['Pos Indonesia',/\bPOS\s*INDONESIA\b/i],
    ['GoSend',/\bGO\s*SEND\b/i],['GrabExpress',/\bGRAB\s*EXPRESS\b/i],['Lion Parcel',/\bLION\s*PARCEL\b/i],
    ['TIKI',/\bTIKI\b/i],['SAP Express',/\bSAP\s*EXPRESS\b/i],['Paxel',/\bPAXEL\b/i],['Wahana',/\bWAHANA\b/i],['Lalamove',/\bLALAMOVE\b/i]
  ];
  for(const [name,re] of rules)if(re.test(head)){carrier=name;break;}
  let service='';
  const svc=top.match(/\b(INSTANT\s*\/\s*SAME\s*DAY|SAME\s*DAY|INSTANT|NDD|ECO|EZ|REGULER|REG|HEMAT)\b/i);
  if(svc)service=svc[1].toUpperCase().replace(/\s+/g,' ');
  // Prefix + service combos were validated against the actual label examples.
  // Mark any pattern-only carrier as inferred so it can be checked or corrected.
  if(!carrier){
    carrierSource='pattern';
    if(/^SPXID\d+[A-Z0-9]*$/.test(awb))carrier='SPX Express';
    else if(record.platform==='Shopee'&&/^1100\d{10}$/.test(awb)&&/^(REG|REGULER|ECO)$/.test(service))carrier='AnterAja';
    else if(record.platform!=='Shopee'&&/^JY\d{8,22}[A-Z0-9]*$/.test(awb)&&/^(EZ|ECO|NDD)$/.test(service))carrier='J&T Express';
  }
  if(!carrier)carrierSource='unknown';
  return {carrier,carrierSource,service};
}
export const carrierOf=r=>r.carrier||'Belum diketahui';
export const carrierLabel=r=>carrierOf(r)+(r.service?' · '+r.service:'');
export function parsePage(parts,page){
  const r=parsePageCore(parts,page);return {...r,...detectCarrier(parts,r)};
}
function parsePageCore(parts,page){
  const issue=[]
  const rows=rowsOf(parts,parts.some(p=>p.conf!==undefined)?.67:.36)
  const all=rows.map(r=>r.str).join('\n')
  if(/(?:\bShopee\b|\bPesan(?:an)?\s*[:：]\s*\()/i.test(all)&&/\bnama produk\b/i.test(all)&&/\bvariasi\b/i.test(all))return parseShopeePage(parts,page,parts.some(p=>p.conf!==undefined))
  const rec={page,platform:'TikTok/Tokopedia',items:[],awb:'',order:'',issue,done:false,skip:false}
  if(!all){issue.push('Halaman tidak berisi teks yang bisa dibaca.');return rec}
  const heads=rows.filter(r=>/\b(?:product name|nama produk)\b/i.test(r.str)&&/\b(?:qty|jumlah|jml)\b/i.test(r.str))
  const totals=rows.filter(r=>/\b(?:qty total|total qty|total jumlah|jumlah total)\s*:?\s*\d+/i.test(r.str))
  const tracking=parts.filter(p=>p.y<(heads[0]?.y??Infinity)).filter(p=>/^[A-Z]{1,8}\d{7,22}[A-Z\d]{0,5}$/i.test(p.str)).sort((a,b)=>b.h-a.h)
  const explicit=all.match(/(?:no\.?\s*resi|awb|tracking (?:no\.?|number))\s*[:#-]?\s*([A-Z0-9-]{8,30})/i)
  const orderIds=[...all.matchAll(/\b(?:order\s*id|nomor\s*order|id\s*pesanan|no\.?\s*pesanan)(?:\s*\(\s*\d+\s*\))?\s*[:#]?\s*([A-Z\d-]{8,32})\b/gi)].map(m=>m[1])
  rec.order=orderIds.at(-1)||''
  const pickup=all.match(/kode pengambilan\s*[:：]?\s*([a-z\d-]{4,15})\b/i)?.[1]
  if(pickup&&/\d/.test(pickup))rec.pickup=pickup.toUpperCase()
  const note=all.match(/(?:customer message|catatan pembeli|pesan pembeli)[ \t]*[:：][ \t]*([^\n]*)/i)?.[1]
  if(note)rec.note=clean(note)
  rec.awb=explicit?.[1]||tracking[0]?.str||parts.find(p=>/^\d{10,16}$/.test(p.str)&&p.str!==rec.order&&p.h>18)?.str||''
  if(!rec.awb&&!rec.order)issue.push('Nomor resi dan ID pesanan tidak terbaca.')
  if(new Set(orderIds).size>1||heads.length>1||totals.length>1){
    issue.push('Ditemukan lebih dari satu pesanan di halaman ini.');return rec
  }
  const header=heads[0], total=totals[0]
  if(!header||(total&&header.y>=total.y)){issue.push('Tabel produk atau Qty Total tidak terbaca.');return rec}
  const end=total||rows.find(r=>r.y>header.y&&/^(?:order\s*id|id pesanan|no\.? pesanan)\s*[:：]/i.test(r.str))
  if(!end){issue.push('Bagian akhir tabel tidak terbaca.');return rec}
  rec.sourceQty=total?Number(total.str.match(/(?:qty total|total qty|total jumlah|jumlah total)\s*:?\s*(\d+)/i)[1]):null
  rec.labelQty=Number(all.match(/\bJumlah\s*:\s*(\d+)\s*pcs/i)?.[1]||0)
  rec.hasLabel=Boolean(rec.awb||rec.pickup||rec.labelQty||/\b(?:Penerima|Nomor Order)\s*:/i.test(all))
  rec.detailOnly=!rec.hasLabel&&header.y<Math.max(110,header.h*8)
  const sku=header.a.find(p=>/^sku(?: produk)?$/i.test(p.str))
  const seller=header.a.find(p=>/^(?:seller|sku penjual|merchant)/i.test(p.str))
  const q=header.a.find(p=>/^(qty|jumlah|jml)\b/i.test(p.str))
  if(!sku||!q||q.x<=sku.x){issue.push('Kolom SKU atau Qty belum dikenali.');return rec}
  const dx=header.h*0.38
  let entry=null
  const entries=[]
  for(const row of rows.filter(r=>r.y>header.y&&r.y<end.y)){
    const cols=[[],[],[],[]]
    for(const p of row.a){
      const col=p.x>=q.x-dx*2.5?3:seller&&p.x>=seller.x-dx?2:p.x>=sku.x-dx?1:0
      cols[col].push(p.str)
    }
    const [name,s,ss,n]=cols.map(a=>clean(a.join(' ')))
    if(n){
      if(!/^\d{1,5}$/.test(n)||Number(n)<1)issue.push('Qty produk tidak terbaca sebagai angka.')
      entry={names:[],skus:[],sellers:[],n:Number(n)||0}
      entries.push(entry)
    }
    if(!entry){issue.push('Posisi nama produk dan Qty perlu dicek.');continue}
    if(name)entry.names.push(name)
    if(s)entry.skus.push(s)
    if(ss)entry.sellers.push(ss)
  }
  for(const t of entries){
    const it=item(t.names.join(' '),t.skus.join(' '),t.n,t.sellers.join(' '))
    if(!it.name||!it.qty)issue.push('Ada nama produk atau Qty yang kosong.')
    if(/\b\d+\s*(?:pcs|bungkus|sachet|buah)\b/i.test(it.sku)&&it.factor===1) issue.push('Cek isi per Qty untuk varian ini.')
    rec.items.push(it)
  }
  rec.issue=Array.from(new Set(issue))
  if(!rec.items.length)rec.issue.push('Tidak ditemukan produk.')
  if(rec.sourceQty&&!rec.detailOnly&&(qty(rec)!==rec.sourceQty||(rec.labelQty&&rec.labelQty!==rec.sourceQty))){
    rec.issue.push('Jumlah produk berbeda dari total pada resi.')
  }else if(!rec.sourceQty||rec.detailOnly){
    rec.incomplete=true
  }
  const noteQty=Number(rec.note?.match(/(\d+)\s*bungkus\b/i)?.[1]||0)
  if(noteQty&&rec.sourceQty&&rec.items.length===1&&noteQty!==pieces(rec))
    rec.issue.push('Jumlah bungkus di catatan pembeli berbeda dari Qty. Periksa sebelum mencetak.')
  return rec
}
// Coalesce only one label and its order-matched continuation pages.
// A second full waybill never qualifies, even when its order ID is identical.
export function linkPages(raw){
  const byId=new Map(),joined=new Map(),used=new Set()
  for(const r of raw){
    if(!r.order)continue
    if(!byId.has(r.order))byId.set(r.order,[])
    byId.get(r.order).push(r)
  }
  for(const group of byId.values()){
    if(group.length<2||group.some(r=>r.issue.length||!r.items.length))continue
    const labels=group.filter(r=>r.hasLabel),ends=group.filter(r=>r.sourceQty)
    if(labels.length!==1||ends.length!==1)continue
    const head=labels[0],end=ends[0]
    if(head===end||!end.detailOnly||group.some(r=>r!==head&&!r.detailOnly))continue
    const parts=[head,...group.filter(r=>r!==head&&r!==end),end]
    const items=parts.flatMap(r=>r.items)
    if(qty({items})!==end.sourceQty||(head.labelQty&&head.labelQty!==end.sourceQty))continue
    const merged={...head,items,sourceQty:end.sourceQty,pages:parts.map(r=>r.page),incomplete:false,
      note:parts.map(r=>r.note).filter(Boolean).join(' · ')}
    joined.set(head,merged)
    parts.slice(1).forEach(r=>used.add(r))
  }
  return raw.filter(r=>!used.has(r)).map(r=>{
    if(joined.has(r))return joined.get(r)
    if(!r.incomplete)return r
    const problem=!r.sourceQty?'Halaman lanjutan dengan Qty Total belum ditemukan.':r.detailOnly?'Halaman rincian belum cocok dengan halaman resi.':'Jumlah produk berbeda dari total pada resi.'
    return {...r,incomplete:false,issue:[...r.issue,problem]}
  })
}
export function duplicates(records){
  const seen=new Map()
  for(const r of records){
    if(r.skip)continue
    const ids=[r.awb&&'awb'+r.awb.toUpperCase(),r.order&&'order'+r.order.toUpperCase()].filter(Boolean)
    const prev=ids.map(k=>seen.get(k)).find(Boolean)
    if(prev&&!r.allowDuplicate)r.duplicate=prev
    else r.duplicate=0
    for(const k of ids)if(!seen.has(k))seen.set(k,r.page)
  }
}
export const warning=r=>[...r.issue,...(r.incomplete?['Rincian halaman belum lengkap.']:[]),...(r.duplicate?['Nomor resi atau ID pesanan sama dengan halaman '+r.duplicate+'.']:[])].join(' ')
export function groupRecords(records,mode='product'){
  duplicates(records)
  const map=new Map(), review=[], skipped=[]
  for(const r of records){
    if(r.skip){skipped.push(r);continue}
    if(warning(r)){review.push(r);continue}
    const count=pieces(r)
    const id=mode==='carrier'?JSON.stringify([carrierOf(r),r.service||'',key(r)]):mode==='product'?key(r):unitOf(r.items)+':'+String(count)
    if(!map.has(id))map.set(id,{id,rows:[],count,items:r.items,carrier:mode==='carrier'?carrierLabel(r):''})
    map.get(id).rows.push(r)
  }
  const groups=[...map.values()].sort((a,b)=>(mode==='carrier'?a.carrier.localeCompare(b.carrier,'id'):0)||a.count-b.count||b.rows.length-a.rows.length||a.rows[0].page-b.rows[0].page)
  const sorted=[];let nPages=0
  for(const [idx,g] of groups.entries()){
    g.no=idx+1;g.first=nPages+1;g.unit=unitOf(g.items)
    g.identical=g.rows.every(r=>key(r)===key(g.rows[0]))
    for(const r of g.rows){sorted.push(r);r.print=nPages+1;r.group=g.no;nPages+=pagesOf(r).length}
    g.last=nPages;g.span=span(g.first,g.last)
    g.done=g.rows.filter(r=>r.done).length
    g.total=g.rows.length*g.count
  }
  return {groups,sorted,review,skipped,mode,nPages,unit:unitOf(sorted.flatMap(r=>r.items)),qty:sum(sorted,qty),pieces:sum(sorted,pieces),done:sorted.filter(r=>r.done).length}
}
export async function openPdf(bytes,progress=()=>{},env={}){
  const pdf=env.pdf||await import('./vendor/pdf.min.mjs')
  if(!env.pdf)pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href
  const doc=await pdf.getDocument({data:bytes.slice(),isEvalSupported:false,stopAtErrors:false,useSystemFonts:true,...(!env.pdf?{standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href}:{})}).promise
  const records=[];let ocr=null,ocrUnavailable=false
  try{
    for(let n=1;n<=doc.numPages;n++){
      progress(n,doc.numPages)
      const p=await doc.getPage(n), v=p.getViewport({scale:1})
      const text=await p.getTextContent()
      let tokens=text.items.filter(i=>clean(i.str)).map(i=>{
        const [x,y]=v.convertToViewportPoint(i.transform[4],i.transform[5])
        return {str:clean(i.str),x,y,h:i.height||10}
      })
      let failed=false
      // Native text PDFs retain fast extraction. Only image-only/near-empty pages use OCR.
      if(!env.pdf&&tokens.map(t=>t.str).join('').length<30){
        if(!ocrUnavailable){
          try{
            ocr ||= await import('./ocr.mjs')
            progress(n,doc.numPages,'OCR: membaca foto resi secara lokal')
            tokens=await ocr.ocrPage(p,(stage,value)=>progress(n,doc.numPages,'OCR: '+(stage==='recognizing text'?'membaca teks':'menyiapkan mesin')+' '+Math.round(value*100)+'%'))
          }catch(e){failed=true;ocrUnavailable=true;await ocr?.stopOcr?.();}
        }else failed=true
      }
      const row=parsePage(tokens,n);if(failed)row.issue.push('OCR belum dapat dijalankan pada perangkat ini. Periksa halaman secara manual.')
      records.push(row)
      p.cleanup()
      if(n%4===0)await new Promise(ok=>setTimeout(ok,0))
    }
    return {records:env.sourceRanges?.length?env.sourceRanges.flatMap(range=>linkPages(records.filter(r=>r.page>=range.first&&r.page<=range.last))):linkPages(records),doc}
  }catch(e){await doc.destroy();throw e}
  finally{await ocr?.stopOcr?.()}
}

export async function openDocument(bytes){
 const pdf=await import('./vendor/pdf.min.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
 return pdf.getDocument({data:bytes.slice(),isEvalSupported:false,stopAtErrors:false,useSystemFonts:true,standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href}).promise;
}
