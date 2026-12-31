// Short, non-musical scan signals; no audio files and no network access.
const patterns={
 match:{tones:[[1080,0,.085]],vibrate:[55]},
 reject:{tones:[[480,0,.15],[330,.15,.20]],vibrate:[180,90,180],wave:'square'},
 repeat:{tones:[[620,0,.075],[620,.13,.075],[620,.26,.075]],vibrate:[70,65,70,65,70]},
};
export function feedbackKind(result,ready){
 if(result.status!=='found')return 'reject';
 if(result.matches[0]?.done)return 'repeat';
 return ready?'match':'reject';
}
export function createFeedback(env=globalThis){
 let prefs={sound:true,vibration:true},ctx=null,active=[];
 try{const saved=JSON.parse(env.localStorage?.getItem('pasresi-scan-feedback')||'{}');for(const k of Object.keys(prefs))if(typeof saved?.[k]==='boolean')prefs[k]=saved[k]}catch{}
 function set(k,value){if(k in prefs){prefs[k]=!!value;try{env.localStorage?.setItem('pasresi-scan-feedback',JSON.stringify(prefs))}catch{}if(!value&&k==='sound')stopSound();if(!value&&k==='vibration')try{env.navigator?.vibrate?.(0)}catch{}}}
 function unlock(){if(!prefs.sound)return;try{const C=env.AudioContext||env.webkitAudioContext;if(!ctx&&C)ctx=new C();if(ctx?.state==='suspended')ctx.resume().catch(()=>{})}catch{}}
 function stopSound(){for(const o of active)try{o.stop()}catch{}active=[]}
 function signal(kind){
  const p=patterns[kind];if(!p)return;
  if(prefs.vibration)try{env.navigator?.vibrate?.(p.vibrate)}catch{}
  if(!prefs.sound||!ctx||ctx.state!=='running')return;
  stopSound();
  try{const start=ctx.currentTime+.015;for(const [freq,delay,length] of p.tones){const o=ctx.createOscillator(),g=ctx.createGain(),t=start+delay;o.type=p.wave||'triangle';o.frequency.value=freq;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(kind==='reject'?.42:.65,t+.012);g.gain.exponentialRampToValueAtTime(.001,t+length);o.connect(g);g.connect(ctx.destination);active.push(o);o.onended=()=>{active=active.filter(x=>x!==o);o.disconnect();g.disconnect()};o.start(t);o.stop(t+length+.01)}}catch{}
 }
 return {get:()=>({...prefs}),set,unlock,signal,stop:()=>{stopSound();try{env.navigator?.vibrate?.(0)}catch{}}};
}
