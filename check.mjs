// Self-contained checks use fictional waybills only. Run with node check.mjs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {parsePage,groupRecords,item,qty} from './dist/packing.mjs'
import {sampleRows,sampleFile} from './tests/fixture.mjs'
import {reorderPdf,pageOrder} from './dist/export.mjs'
for(const file of fs.readdirSync('./dist').filter(f=>f.endsWith('.html')))assert.equal(file,'index.html')
const rows=sampleRows(), p=groupRecords(rows)
assert.deepEqual([p.sorted.length,p.groups.length,p.qty,p.pieces],[15,5,20,23])
assert.deepEqual(p.groups.map(g=>g.rows.length),[6,2,3,3,1])
assert.deepEqual(groupRecords(sampleRows(),'pieces').groups.map(g=>g.rows.length),[8,6,1])
const token=(str,x,y)=>({str,x,y,h:14})
const tokens=[token('JY1234567890',220,450),token('Product Name',12,610),token('SKU',259,610),token('Seller SKU',358,610),token('Qty',529,610),
  token('Sambal',12,650),token('Merah',259,650),token('F03',350+8,650),token('2',537,650),
  token('Bumbu',12,710),token('Dua Pouch',12,726),token('PROMO',259,710),token('1',537,710),token('Qty Total:',501,760),token('3',566,760),token('Order ID: 999000111222',390,794)]
const a=parsePage(tokens,1),b=parsePage(tokens,2)
assert.equal(a.items.length,2);assert.equal(qty(a),3);assert.equal(a.items[1].factor,2);assert.equal(a.items[0].seller,'F03')
const second={...b,awb:'JY2222222222',order:'999000111223',items:[...b.items].reverse()}
const v=groupRecords([a,second])
assert.equal(v.groups.length,1);assert.equal(v.pieces,8)
const dup=groupRecords([a,b]);assert.equal(dup.review.length,1);assert.equal(dup.sorted.length,1);assert.equal(dup.pieces,4)
assert.ok(parsePage([],1).issue.length)
assert.ok(parsePage(tokens.map(t=>t.str==='3'?{...t,str:'4'}:t),1).issue.length)
assert.equal(item('Untuk 1 Kg Daging 250 gram','Default',3).factor,1)
const alt=sampleRows().slice(0,1)[0],alt2=structuredClone(alt)
alt2.page=2;alt2.awb='XXXX22223333';alt2.order='ORD00001234';alt2.items[0].sku='Berbeda'
assert.equal(groupRecords([alt,alt2]).groups.length,2)
const s=await sampleFile()
const ordered=pageOrder(p)
const sorted=await reorderPdf(s,ordered)
assert.ok(sorted.byteLength>200)
assert.deepEqual(await reorderPdf(s,rows.map(r=>r.page)),s)
await assert.rejects(()=>reorderPdf(s,ordered.slice(1)))
await assert.rejects(()=>reorderPdf(s,ordered.map(()=>1)))
console.log('OK · products, variants, duplicate and Qty checks, original page permutations')

// A printed page count can differ from the order count, even in a shuffled export.
const {linkPages,pagesOf,printedSpan}=await import('./dist/packing.mjs')
const head=[token('ZZ888777666',220,440),token('Jumlah : 3pcs',25,475),...tokens.slice(1,5),token('Gulai',15,653),token('Asli',259,653),token('1',537,653),token('Rawon',15,683),token('Paket',259,683),token('1',537,683),token('Order ID: 777777777771',380,755)]
const tail=[...tokens.slice(1,5).map(o=>({...o,y:42})),token('Rendang',14,67),token('Original',259,67),token('1',537,67),token('Qty Total: 3',465,110),token('Order ID: 777777777771',390,134)]
const start=parsePage(head,2),end=parsePage(tail,3)
const linked=linkPages([end,start])
assert.equal(linked.length,1)
assert.deepEqual(pagesOf(linked[0]),[2,3])
assert.equal(linked[0].items.length,3)
const results=groupRecords([linked[0],{...rows[4],page:4}])
assert.equal(results.groups.length,2)
assert.equal(results.nPages,3)
assert.equal(printedSpan(linked[0]),'1–2')
assert.equal(results.sorted.at(-1).print,3)
assert.deepEqual(pageOrder(results),[2,3,4])
for(const bad of [[start],[end],[start,{...end,order:'00000000000'}],[start,{...end,sourceQty:8}],[start,end,{...start,page:5}]]){
  const plan=groupRecords(linkPages(bad))
  assert.equal(plan.sorted.length,0)
  assert.equal(plan.review.length,bad.length)
}
const sameDay=parsePage([token('Sameday',120,14),token('Kode Pengambilan',12,40),token('XY0000',155,58),token('Nomor Order: 888888888889',95,120),...tokens.slice(1,5),token('Tahu bakso isi 10',13,632),token('Default',259,632),token('Tahu Bakso isi 10',358,632),token('2',537,632),token('Qty Total: 2',459,670),token('Customer Message：2 BUNGKUS',22,700),token('Order ID: 888888888889',420,755)],1)
assert.equal(sameDay.pickup,'XY0000')
assert.equal(sameDay.note,'2 BUNGKUS')
assert.equal(sameDay.order,'888888888889')
assert.equal(sameDay.items[0].inside,10)
assert.equal(groupRecords(linkPages([sameDay])).pieces,2)
assert.equal(groupRecords([sameDay]).unit,'bungkus')
assert.equal(item('Serbuk isi 10 gram','Plain',1).inside,undefined)
console.log('OK · continuations, missing page, total mismatch, duplicate heads, pickup code and package size')

const {printGroups,filterGroups,chooseOrders,printPdf,printedCount,rememberPrinted,restorePrinted}=await import('./dist/selection.mjs')
const groups=printGroups(p)
assert.deepEqual(groups.map(g=>g.rows.length),[6,2,3,3,1])
assert.equal(filterGroups(groups,'','2 pouch').length,2)
assert.equal(filterGroups(groups,'paket hemat','2 pouch').length,1)
assert.equal(filterGroups(groups,rows[0].awb).flatMap(g=>g.rows).length,1)
const group3=new Set(groups[2].rows.map(r=>r.page))
const sel=chooseOrders(groups,group3)
assert.equal(sel.orders.length,3);assert.equal(sel.amount,6)
const {PDFDocument}=(await import('./dist/vendor/print.mjs')).default
const subset=await PDFDocument.load(await printPdf(s,sel,15))
assert.equal(subset.getPageCount(),3)
const linkedSel=chooseOrders(printGroups(results),new Set([2]))
assert.deepEqual(linkedSel.pages,[2,3])
assert.equal((await PDFDocument.load(await printPdf(s,linkedSel,15))).getPageCount(),2)
assert.equal(filterGroups(printGroups(results),'','mixed').length,1)
assert.equal(filterGroups(printGroups(groupRecords([sameDay])),'XY0000','2 bungkus').length,1)
await assert.rejects(()=>printPdf(s,{pages:[]},15))
await assert.rejects(()=>printPdf(s,{pages:[1,1]},15))
await assert.rejects(()=>printPdf(s,{pages:[-1]},15))
assert.throws(()=>chooseOrders(groups,new Set([9999])))
const storage=new Map()
globalThis.localStorage={getItem:key=>storage.get(key),setItem:(key,v)=>storage.set(key,v),removeItem:key=>storage.delete(key)}
const batch={bytes:s,records:rows}
await restorePrinted(batch)
assert.ok(rememberPrinted(batch,sel.orders,true))
assert.equal(printedCount(rows),3)
assert.ok(rows.every(r=>!r.done))
assert.equal(filterGroups(groups,'','all','unprinted').flatMap(g=>g.rows).length,12)
assert.equal(filterGroups(groups,'','all','printed').flatMap(g=>g.rows).length,3)
assert.ok(!JSON.stringify([...storage]).includes('DEMO'))
const reopened={bytes:s,records:sampleRows()}
await restorePrinted(reopened)
assert.equal(printedCount(reopened.records),3)
const other={bytes:sorted,records:sampleRows()}
await restorePrinted(other)
assert.equal(printedCount(other.records),0)
rememberPrinted(batch,sel.orders,false)
assert.equal(printedCount(rows),0)
assert.equal(storage.size,0)
console.log('OK · print filters, exact selections, linked pages, independent checkboxes and local restoration')
