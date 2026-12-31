export function normalizeCode(value){
  return String(value??'').trim().toUpperCase()
}
export function expectedCode(record){
  // A pickup code is a different identifier from an AWB. Never silently
  // treat an order ID as a shipping barcode when a tracking code is known.
  return normalizeCode(record?.awb||record?.pickup||'');
}
export function matchCode(record,value,records=[]){
  const expected=expectedCode(record),scanned=normalizeCode(value);
  if(!expected)return {status:'unavailable'};
  if(!scanned)return {status:'empty'};
  if(scanned===expected)return {status:'match',scanned};
  const other=records.find(x=>x!==record&&expectedCode(x)===scanned);
  return {status:other?'other':'mismatch',scanned,other};
}
export function lookupCodes(records,values){
  const codes=new Set(values.map(normalizeCode).filter(Boolean));
  const matches=records.filter(r=>[r.awb,r.pickup].some(v=>v&&codes.has(normalizeCode(v))));
  return {status:matches.length===1?'found':matches.length>1?'ambiguous':'not_found',matches};
}
export function createBarcodeScanner({root,onResult,onError,continuous=false}){
  let stream=null,timer=0,generation=0,paused=false,tickCurrent=null;
  const stop=()=>{
    generation++;clearTimeout(timer);timer=0;paused=false;tickCurrent=null;
    if(stream){for(const track of stream.getTracks())track.stop();stream=null;}
    const v=root.querySelector('#scan-video');if(v){v.srcObject=null;v.hidden=true;}
  };
  const resume=()=>{if(stream&&paused&&tickCurrent){paused=false;tickCurrent();}};
  const pause=()=>{paused=true;clearTimeout(timer);timer=0;};
  const supported=()=>!!navigator.mediaDevices?.getUserMedia&&(typeof globalThis.BarcodeDetector==='function'||typeof document!=='undefined');
  async function start(){
    stop();const gen=generation;
    if(!supported()){onError('Kamera pemindai belum tersedia di perangkat ini. Gunakan pemindai USB/Bluetooth atau ketik nomor resi.');return;}
    try{
      let detector=null;
      if(typeof globalThis.BarcodeDetector==='function')try{
        const formats=await BarcodeDetector.getSupportedFormats();
        const wanted=['code_128','code_39','code_93','itf','ean_13','ean_8','qr_code','data_matrix','codabar','upc_a','upc_e'].filter(f=>formats.includes(f));
        if(wanted.length)detector=new BarcodeDetector({formats:wanted});
      }catch{}
      if(!detector){const {createFallbackDetector}=await import('./camera-decode.mjs');detector=await createFallbackDetector();}
      if(gen!==generation)return;
      const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(gen!==generation){s.getTracks().forEach(t=>t.stop());return;}
      stream=s;const v=root.querySelector('#scan-video');if(!v){stop();return;}
      v.hidden=false;v.srcObject=s;await v.play();
      const tick=async()=>{
        if(gen!==generation||!stream||paused)return;
        try{
          if(v.readyState>=2){
            const hits=(await detector.detect(v)).map(x=>x.rawValue).filter(Boolean);
            // Multiple barcodes may be printed on a label. Avoid picking an
            // arbitrary barcode unless one exactly matches the expected one.
            if(gen===generation&&!paused&&hits.length&&onResult(hits)){if(continuous)pause();else stop();return;}
          }
        }catch(e){if(gen===generation){stop();onError('Kamera tidak dapat membaca barcode. Coba pemindai lain atau masukkan kode secara manual.');}return}
        if(gen===generation&&!paused)timer=setTimeout(tick,220);
      };
      tickCurrent=tick;tick();
    }catch(e){if(gen===generation){stop();onError(e.name==='NotAllowedError'?'Izin kamera belum diberikan. Masukkan nomor resi secara manual.':'Kamera tidak dapat dibuka. Gunakan pemindai USB/Bluetooth atau masukkan nomor resi.');}}
  }
  return {start,stop,supported,resume,pause,active:()=>!!stream};
}
