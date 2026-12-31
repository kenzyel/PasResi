// Lazy barcode fallback for Android WebView and browsers without BarcodeDetector.
let loaded;
export function loadZXing(){
 if(globalThis.ZXing)return Promise.resolve(globalThis.ZXing);
 if(!loaded)loaded=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL('./vendor/barcode/zxing.min.js',import.meta.url).href;
  script.onload=()=>globalThis.ZXing?resolve(globalThis.ZXing):reject(Error('Pemindai belum tersedia.'));
  script.onerror=()=>{loaded=null;reject(Error('Pemindai belum dapat dimuat.'))};document.head.append(script);
 });
 return loaded;
}
export function decodeGray(Z,gray,w,h){
 const reader=new Z.MultiFormatReader();
 try{
  const hints=new Map();hints.set(Z.DecodeHintType.TRY_HARDER,true);
  return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(gray,w,h))),hints).getText();
 }catch{return ''}finally{reader.reset()}
}
export async function createFallbackDetector(){
 const Z=await loadZXing(),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
 return {async detect(v){
  const w=v.videoWidth,h=v.videoHeight;if(!w||!h)return [];
  const values=new Set();
  for(const [x,y,ww,hh] of [[0,.18,1,.64],[0,0,1,1]]){
   const a=w*ww,b=h*hh,scale=Math.min(1,1000/Math.max(a,b));
   canvas.width=Math.max(1,Math.round(a*scale));canvas.height=Math.max(1,Math.round(b*scale));
   ctx.drawImage(v,x*w,y*h,a,b,0,0,canvas.width,canvas.height);
   const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data,gray=new Uint8ClampedArray(canvas.width*canvas.height);
   for(let i=0,j=0;i<rgba.length;i+=4,j++)gray[j]=(rgba[i]+2*rgba[i+1]+rgba[i+2])>>2;
   const value=decodeGray(Z,gray,canvas.width,canvas.height);if(value)values.add(value);
  }
  return [...values].map(rawValue=>({rawValue}));
 }};
}
