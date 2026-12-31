// Local photo-boundary estimation and four-corner perspective correction.
// The imported original remains untouched; uncertain detection never auto-crops.
export const fullFrame=()=>[[0,0],[1,0],[1,1],[0,1]];
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const area=q=>Math.abs(q.reduce((s,p,i)=>s+p[0]*q[(i+1)%4][1]-p[1]*q[(i+1)%4][0],0))/2;
export function validQuad(q){
 if(!Array.isArray(q)||q.length!==4||q.some(p=>p.length!==2||p.some(v=>!Number.isFinite(v)||v<0||v>1)))return false;
 if(area(q)<.035||q.some((p,i)=>dist(p,q[(i+1)%4])<.08))return false;
 const cross=q.map((p,i)=>{const b=q[(i+1)%4],c=q[(i+2)%4];return (b[0]-p[0])*(c[1]-b[1])-(b[1]-p[1])*(c[0]-b[0]);});
 return cross.every(x=>x>0.0001);
}
export function detectDocument(data,w,h){
 if(w<30||h<30||data.length!==w*h*4)return null;
 const n=w*h,gray=new Uint8Array(n),hist=new Uint32Array(256);
 for(let i=0;i<n;i++){const p=i*4;const v=Math.round(.299*data[p]+.587*data[p+1]+.114*data[p+2]);gray[i]=v;hist[v]++;}
 let acc=0,q85=255;for(let i=0;i<256;i++){acc+=hist[i];if(acc>=n*.85){q85=i;break}}
 if(q85<145)return null;
 const threshold=clamp(q85-38,145,225),mask=new Uint8Array(n),grown=new Uint8Array(n);
 for(let i=0;i<n;i++)if(gray[i]>=threshold)mask[i]=1;
 // Small dilation joins bright edges interrupted by ink or thumbnail sampling.
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let on=0;for(let dy=-1;dy<=1&&!on;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h&&mask[Y*w+X]){on=1;break}}grown[y*w+x]=on;}
 const seen=new Uint8Array(n),queue=new Int32Array(n);let best=null;
 for(let seed=0;seed<n;seed++){
  if(seen[seed]||!grown[seed])continue;
  let head=0,tail=0,count=0;queue[tail++]=seed;seen[seed]=1;
  let minSum=Infinity,maxSum=-Infinity,minDiff=Infinity,maxDiff=-Infinity,tl,tr,br,bl;
  while(head<tail){
   const i=queue[head++],x=i%w,y=(i/w)|0;
   if(mask[i]){
    count++;const sum=x+y,diff=x-y;
    if(sum<minSum){minSum=sum;tl=[x,y]}
    if(sum>maxSum){maxSum=sum;br=[x,y]}
    if(diff>maxDiff){maxDiff=diff;tr=[x,y]}
    if(diff<minDiff){minDiff=diff;bl=[x,y]}
   }
   for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1]){
    if(j>=0&&grown[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}
   }
  }
  if(count>0&&(!best||count>best.count))best={count,p:[tl,tr,br,bl]};
 }
 if(!best||best.count<n*.10||best.count>n*.94)return null;
 const q=best.p.map(p=>[p[0]/(w-1),p[1]/(h-1)]);
 if(!validQuad(q)||area(q)<.13||area(q)>.94||best.count/(n*area(q))<.42)return null;
 const edge=[...q].map((p,i)=>dist(p,q[(i+1)%4]));if(Math.min(...edge)<.15)return null;
 // Expand toward original margins a little to avoid cutting the label edge.
 const c=[q.reduce((s,p)=>s+p[0],0)/4,q.reduce((s,p)=>s+p[1],0)/4];
 const padded=q.map(p=>[clamp(c[0]+(p[0]-c[0])*1.035,0,1),clamp(c[1]+(p[1]-c[1])*1.035,0,1)]);
 return validQuad(padded)?padded:q;
}
export function homography(q){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q;
 const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3;
 const det=dx1*dy2-dx2*dy1;
 let g=0,h=0;if(Math.abs(dx3)+Math.abs(dy3)>1e-8){if(Math.abs(det)<1e-8)throw Error('Sudut tidak valid.');g=(dx3*dy2-dx2*dy3)/det;h=(dx1*dy3-dx3*dy1)/det;}
 return {a:x1-x0+g*x1,b:x3-x0+h*x3,c:x0,d:y1-y0+g*y1,e:y3-y0+h*y3,f:y0,g,h};
}
export function rectifyPixels(data,w,h,quad){
 if(!validQuad(quad)||data.length!==w*h*4)throw Error('Sudut foto tidak valid.');
 const p=quad.map(q=>[q[0]*(w-1),q[1]*(h-1)]);
 const width=Math.max(1,Math.round(Math.max(dist(p[0],p[1]),dist(p[3],p[2])))+1);
 const height=Math.max(1,Math.round(Math.max(dist(p[0],p[3]),dist(p[1],p[2])))+1);
 if(width*height>18000000)throw Error('Foto terlalu besar untuk dirapikan di perangkat ini.');
 const m=homography(p),out=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++){const v=y/Math.max(1,height-1);for(let x=0;x<width;x++){
  const u=x/Math.max(1,width-1),z=m.g*u+m.h*v+1;
  const X=clamp((m.a*u+m.b*v+m.c)/z,0,w-1),Y=clamp((m.d*u+m.e*v+m.f)/z,0,h-1);
  const x0=Math.floor(X),y0=Math.floor(Y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),a=X-x0,b=Y-y0;
  const i=(y*width+x)*4,A=(y0*w+x0)*4,B=(y0*w+x1)*4,C=(y1*w+x0)*4,D=(y1*w+x1)*4;
  for(let c=0;c<3;c++)out[i+c]=Math.round((1-b)*((1-a)*data[A+c]+a*data[B+c])+b*((1-a)*data[C+c]+a*data[D+c]));
  out[i+3]=255;
 }}
 return {data:out,width,height};
}
async function decode(url){const img=new Image();img.src=url;await img.decode();return img;}
function pixels(img,max=Infinity){
 const scale=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));
 if(w*h>24000000)throw Error('Foto terlalu besar. Gunakan foto asli atau ukuran lebih kecil.');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(img,0,0,w,h);
 const imgData=ctx.getImageData(0,0,w,h);canvas.width=canvas.height=1;return {data:imgData.data,w,h};
}
export async function detectPhoto(photo){
 const im=await decode(photo.url),{data,w,h}=pixels(im,420);return detectDocument(data,w,h);
}
export async function warpPhoto(photo,quad){
 const img=await decode(photo.url),p=pixels(img),result=rectifyPixels(p.data,p.w,p.h,quad);
 const canvas=document.createElement('canvas');canvas.width=result.width;canvas.height=result.height;const ctx=canvas.getContext('2d');ctx.putImageData(new ImageData(result.data,result.width,result.height),0,0);
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Hasil foto belum dapat dibuat.')),'image/png'));
 const bytes=new Uint8Array(await blob.arrayBuffer());canvas.width=canvas.height=1;
 return {bytes,kind:'png',url:URL.createObjectURL(blob),width:result.width,height:result.height};
}
