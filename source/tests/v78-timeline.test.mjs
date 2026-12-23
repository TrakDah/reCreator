import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDemo} from '../dist/modules/demo.js';
import {inspectSon} from '../dist/modules/son.js';
import {effectiveEnd,entryPoint,entryFrom,songStop,barTicks,clone} from '../dist/modules/model.js';
import {moveEntry,startsAt} from '../dist/modules/arrange.js';
import {spans,layout,rulerStep,timelineHTML} from '../dist/modules/timeline.js';
const file=new URL('./CYBER.SON',import.meta.url);

test('The timeline shows exactly what is heard',()=>{
  const songs=[createDemo(),inspectSon(new Uint8Array(readFileSync(file)),'CYBER.SON').song];
  for(const song of songs){
    const where=spans(song);assert.equal(where.size,song.arrangement.length);
    for(const e of song.arrangement){
      const s=where.get(e.id),stop=songStop(song);
      assert.equal(s.point,entryPoint(e));assert.equal(s.from,entryFrom(e));
      if(entryPoint(e)<stop)assert.equal(s.end,Math.max(s.point,Math.min(effectiveEnd(song,e),stop)));
    }
    const html=timelineHTML(song,layout(song,12));
    assert.equal(html.match(/data-beam=/g).length,song.arrangement.length);
  }
});
test('Position and time agree in both directions, and the ruler stays readable',()=>{
  const song=createDemo(),view=layout(song,20),bar=barTicks(song);
  assert.equal(view.y(3*bar)-view.y(2*bar),20);assert.equal(view.tick(view.y(5*bar)),5*bar);
  assert.deepEqual([40,12,4].map(z=>rulerStep(z)),[1,2,4]);
});
test('Moving leaves the others alone; a clash replaces or pushes',()=>{
  const base=createDemo(),bar=barTicks(base),chainA=base.arrangement.filter(e=>e.chain==='A').sort((a,b)=>a.start-b.start);
  const [first,second]=chainA,at=entryFrom(second),others=s=>s.arrangement.filter(e=>e.id!==first.id).map(e=>[e.id,e.start]);
  let s=clone(base);moveEntry(s,first.id,'D',40*bar);
  assert.deepEqual(others(s),others(base));assert.deepEqual([s.arrangement.at(-1).chain,s.arrangement.at(-1).start],['D',40*bar]);
  s=clone(base);const copy=moveEntry(s,first.id,'D',40*bar,{copy:true});assert.notEqual(copy.id,first.id);assert.equal(s.arrangement.length,base.arrangement.length+1);
  s=clone(base);assert.equal(startsAt(s,'A',at,first.id)[0].id,second.id);
  moveEntry(s,first.id,'A',at,{clash:'replace'});assert.equal(s.arrangement.some(e=>e.id===second.id),false);
  s=clone(base);assert.equal(moveEntry(s,first.id,'A',at,{clash:'push',length:2*bar}).id,first.id);
  assert.equal(s.arrangement.find(e=>e.id===second.id).start,second.start+2*bar);
});
