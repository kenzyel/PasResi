import {item} from '../dist/packing.mjs'
// The demonstration contains fictional products, references and no addresses.
export function sampleRows(){
  const sizes=[1,2,1,1,3,1,1,1,2,1,1,1,1,1,2]
  return sizes.map((q,i)=>{
    let product=item('Bumbu Rendang 250 g','Original',q)
    if([3,7,13].includes(i))product=item('Bumbu Rendang Dua Pouch','Paket hemat',1)
    if([9,11].includes(i))product=item('Bumbu Rendang Khas Padang','Pedas',1)
    return {page:i+1,awb:'DEMO'+(10000031+i*2459),order:'DEMO'+(80000012+i*561),items:[product],done:false,issue:[],skip:false}
  })
}
export async function sampleFile(){
  const {PDFDocument,StandardFonts,rgb}=(await import('../dist/vendor/print.mjs')).default
  const pdf=await PDFDocument.create()
  const normal=await pdf.embedFont(StandardFonts.Helvetica)
  const bold=await pdf.embedFont(StandardFonts.HelveticaBold)
  const color=rgb(.08,.16,.35)
  for(const r of sampleRows()){
    const p=pdf.addPage([595.276,841.89])
    const put=(text,x,t,size=13,font=normal)=>p.drawText(String(text),{x,y:841-t,size,font,color})
    const line=t=>p.drawLine({start:{x:30,y:841-t},end:{x:565,y:841-t},thickness:1,color})
    const i=r.items[0]
    put('PasResi  /  SIMULASI',32,57,17,bold);put('CONTOH '+r.page,458,57,13,bold)
    line(76);put('Resi contoh',32,150,34,bold)
    put('Data simulasi. Tidak berlaku untuk pengiriman.',32,182,15)
    put('Nomor resi',32,287,13);put(r.awb,32,330,30,bold)
    put('Jumlah : '+i.qty+'pcs, Barang : '+i.sku,32,388)
    line(420);put('Product Name',32,453,14,bold);put('SKU',298,453,14,bold)
    put('Seller SKU',385,453,14,bold);put('Qty',514,453,14,bold)
    line(469);put(i.name,32,500,13);put(i.sku,298,500,12);put(i.qty,519,500,13,bold)
    line(530);put('Qty Total: '+i.qty,463,558,14,bold);put('Order ID: '+r.order,32,605,13)
    put('DOKUMEN CONTOH',32,780,15,bold)
  }
  return pdf.save()
}
