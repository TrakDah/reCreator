import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createDemo} from '../dist/modules/demo.js';
import {inspectSon} from '../dist/modules/son.js';
import {effectiveEnd,entryPoint,entryFrom,songStop,songTicks,barTicks,clone,compile,addEntry,setOccurrenceLength} from '../dist/modules/model.js';
import {openRson,saveRson} from '../dist/modules/rson.js';
import {moveEntry,startsAt,insertTime,setEntryOffset} from '../dist/modules/arrange.js';
import {spans,layout,rulerStep,timelineHTML} from '../dist/modules/timeline.js';
const file=new URL('./TEST.SON',import.meta.url);

test('The timeline shows exactly what is heard',()=>{
  const songs=[createDemo(),...(existsSync(file)?[inspectSon(new Uint8Array(readFileSync(file)),'TEST.SON').song]:[])];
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
test('The last entry of a chain can end sooner or later, and gets an edge to drag',()=>{
  const song=createDemo(),bar=barTicks(song);
  const last=song.arrangement.filter(e=>e.chain==='B').sort((a,b)=>a.start-b.start).at(-1),plain=()=>effectiveEnd(song,last)-entryFrom(last);
  const natural=plain(),edges=()=>timelineHTML(song,layout(song,20)).match(/data-length/g).length;
  assert.equal(edges(),song.arrangement.length);
  setOccurrenceLength(song,last.id,2*bar);assert.equal(plain(),2*bar);assert.equal(spans(song).get(last.id).end,entryFrom(last)+2*bar);
  const heard=compile(song).notes.filter(n=>n.entryId===last.id);assert.ok(heard.length&&heard.every(n=>n.tick+n.length<=entryFrom(last)+2*bar));
  setOccurrenceLength(song,last.id,9*bar);assert.equal(plain(),9*bar);assert.equal(songTicks(song),Math.max(entryFrom(last)+9*bar,songTicks(song)));
  assert.deepEqual(openRson(saveRson(song)).song.arrangement,song.arrangement);
  setEntryOffset(last,bar);assert.equal(effectiveEnd(song,last),last.start+9*bar,'a cut moves the beginning, not the end');setEntryOffset(last,0);
  // A border inside it: both halves together play as long as before.
  const right=entryFrom(last)+3*bar,s=clone(song);insertTime(s,right,right+bar);
  assert.equal(Math.max(...s.arrangement.filter(e=>e.chain==='B').map(e=>effectiveEnd(s,e))),entryFrom(last)+10*bar);
  const added=addEntry(song,last.patternId,'B');assert.equal(added.start,entryFrom(last)+9*bar,'the next one follows on');
  setOccurrenceLength(song,last.id,3*bar);assert.equal(last.length,undefined);assert.equal(added.start,entryFrom(last)+3*bar);
  song.arrangement=song.arrangement.filter(e=>e!==added);
  setOccurrenceLength(song,last.id,natural);assert.equal(plain(),natural);
});
