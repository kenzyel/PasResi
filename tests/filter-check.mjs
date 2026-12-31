import assert from 'node:assert/strict'
import {visibleGroups,statusCounts} from '../dist/status-filter.mjs'
import {groupRecords} from '../dist/packing.mjs'
import {sampleRows} from './fixture.mjs'
const rows=sampleRows();rows[0].printed=true;rows[1].done=true;rows[2].printed=rows[2].done=true;
const plan=groupRecords(rows),order=plan.sorted.map(r=>[r.page,r.print,r.printed,r.done]);
assert.deepEqual(statusCounts(plan.sorted),{all:15,unprinted:13,printed:2,unattached:13,attached:2});
for(const [id,n] of Object.entries(statusCounts(plan.sorted)))assert.equal(visibleGroups(plan.groups,id).flatMap(g=>g.matches).length,n);
assert.deepEqual(visibleGroups(plan.groups,'attached',rows[1].awb).flatMap(g=>g.matches),[rows[1]]);
assert.equal(visibleGroups(plan.groups,'printed',rows[1].awb).length,0);
assert.equal(visibleGroups(plan.groups,'all','nonexistent').length,0);
assert.deepEqual(plan.sorted.map(r=>[r.page,r.print,r.printed,r.done]),order);
rows[0].done=true;
assert.equal(visibleGroups(plan.groups,'attached').flatMap(g=>g.matches).length,3);
console.log('OK · status filtering, combined search, independent print/attach, no page order mutation');
