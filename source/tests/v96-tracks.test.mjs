import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {moveTracks,placeTracks,fitOffset} from '../dist/modules/copy.js';
import {ensurePattern,trackOf} from '../dist/modules/model.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
function song(){
  const s=createDemo(),p=ensurePattern(s,50);
  p.tracks.forEach(t=>{t.name=t.id<=8?`T${t.id}`:'';t.port='A';if(t.id<=8)t.events=[{id:`x${t.id}`,tick:0,pitch:60,length:10,velocity:90}];});
  s.arrangement.push({id:'e50',patternId:p.id,chain:'D',start:0,muted:[2,5]});
  return {s,p,names:()=>p.tracks.map(t=>t.name||'.').join(' ')};
}
test('several tracks move together, and what was in the way takes their places',()=>{
  const {s,p,names}=song();trackOf(p,2).groove='like 1';trackOf(p,7).accents='like 2';
  const ghost=ensurePattern(s,51).tracks[0];ghost.ghostOf={patternId:p.id,trackId:2};
  assert.deepEqual(moveTracks(s,p,[1,2,4],2),[3,4,6]);
  assert.equal(names(),'T3 T6 T1 T2 T5 T4 T7 T8 . . . . . . . .');
  assert.equal(trackOf(p,4).groove,'like 3');assert.equal(trackOf(p,7).accents,'like 4');assert.equal(ghost.ghostOf.trackId,4);
  assert.deepEqual(s.arrangement.at(-1).muted,[4,5]);openRson(saveRson(s));
  moveTracks(s,p,[3,4,6],-2);assert.equal(names(),'T1 T2 T3 T4 T5 T6 T7 T8 . . . . . . . .','and back again');
});
test('a block that overlaps where it goes, and the edge of the pattern',()=>{
  const {s,p,names}=song();moveTracks(s,p,[1,2,3],1);assert.equal(names(),'T4 T1 T2 T3 T5 T6 T7 T8 . . . . . . . .');
  assert.equal(fitOffset([2,5],99),11);assert.equal(fitOffset([2,5],-9),-1);
  assert.deepEqual(moveTracks(s,p,[7,8],50),[15,16]);assert.equal(names().slice(-5),'T7 T8');
});
test('copies follow the copies among them, also in another pattern',()=>{
  const {s,p}=song();trackOf(p,2).groove='like 1';trackOf(p,2).accents='like 5';
  const target=ensurePattern(s,52);
  assert.deepEqual(placeTracks(s,target,[trackOf(p,1),trackOf(p,2)],3),[4,5]);
  assert.equal(trackOf(target,5).groove,'like 4');assert.equal(trackOf(target,5).accents,false,'not itself');
  assert.equal(trackOf(p,2).groove,'like 1');placeTracks(s,p,[trackOf(p,1),trackOf(p,2)],1);
  assert.deepEqual([2,3].map(n=>trackOf(p,n).name),['T1','T2'],'over itself');openRson(saveRson(s));
});
