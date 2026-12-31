import assert from 'node:assert/strict';
import {detectDocument,validQuad,fullFrame,homography,rectifyPixels} from '../dist/photo-crop.mjs';
const w=240,h=280,quad=[[.17,.11],[.81,.18],[.74,.89],[.08,.76]];
function inside(x,y,q){let ok=true;for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4];ok&&=((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))>=0;}return ok}
const src=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;let v=inside(x/(w-1),y/(h-1),quad)?245:37;if(v===245&&x>70&&x<150&&y>100&&y<140&&x%8<3)v=18;src.set([v,v,v,255],i);}
const detected=detectDocument(src,w,h);
assert.ok(detected&&validQuad(detected),'Tilted bright paper detected');
for(let i=0;i<4;i++){assert.ok(Math.hypot(detected[i][0]-quad[i][0],detected[i][1]-quad[i][1])<.04,JSON.stringify(detected));}
const warped=rectifyPixels(src,w,h,detected);assert.ok(warped.width<w&&warped.height<h);assert.ok(warped.width>100&&warped.height>150);
const white=new Uint8ClampedArray(w*h*4).fill(255);assert.equal(detectDocument(white,w,h),null,'Plain image should not auto-crop');
const dark=new Uint8ClampedArray(w*h*4).fill(30);assert.equal(detectDocument(dark,w,h),null);
assert.equal(validQuad([[0,0],[1,1],[1,0],[0,1]]),false);
const original=rectifyPixels(src,w,h,fullFrame());assert.equal(original.width,w);assert.equal(original.height,h);assert.deepEqual(original.data,src);
const q=[[12,14],[166,20],[160,230],[3,201]],m=homography(q);
for(let i=0;i<4;i++){const [u,v]=fullFrame()[i],z=m.g*u+m.h*v+1;assert.ok(Math.abs((m.a*u+m.b*v+m.c)/z-q[i][0])<1e-7&&Math.abs((m.d*u+m.e*v+m.f)/z-q[i][1])<1e-7);}
console.log('OK · tilted paper detected with safe margin, perspective rectification, full-image identity, uncertain images left unchanged.');
