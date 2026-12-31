export const STATUSES=[
 ['all','Semua'],['unprinted','Belum dicetak'],['printed','Sudah dicetak'],
 ['unattached','Belum ditempel'],['attached','Sudah ditempel']
];
export function matchesStatus(r,status){
 switch(status){
  case 'unprinted':return !r.printed;
  case 'printed':return !!r.printed;
  case 'unattached':return !r.done;
  case 'attached':return !!r.done;
  default:return true;
 }
}
export function statusCounts(rows){
 return Object.fromEntries(STATUSES.map(([id])=>[id,rows.filter(r=>matchesStatus(r,id)).length]));
}
export function visibleGroups(groups,status='all',query='',carrierLabel=r=>r.carrier||''){
 const q=query.trim().toLowerCase();
 return groups.map(g=>{
  const matches=g.rows.filter(r=>matchesStatus(r,status)&&(!q||[r.awb,r.order,r.pickup,carrierLabel(r),...r.items.flatMap(i=>[i.name,i.sku,i.seller])].some(t=>String(t??'').toLowerCase().includes(q))));
  return {...g,matches};
 }).filter(g=>g.matches.length);
}
