import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,barTicks,beatTicks,patternOf,trackOf,orderedChain,relocateEntry,
        trackLoopBeats,trackLoopTicks,effectiveEnd,songTicks,loopHorizon} from '../dist/modules/model.js';

// LOOP per the Notator manual: a number of quarter-note beats, counted from the
// pattern downbeat. Events past that point stay stored but are not heard, and the
// loop repeats until the next Arrange entry takes over.

function soloTrack(song){
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const track=trackOf(pattern,1);
  track.events=[];
  for(let beat=0;beat<8;beat+=1)
    track.events.push({id:`n${beat}`,pitch:60+beat,tick:beat*beatTicks(song),length:24,velocity:96});
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1);
  return {entry,pattern,track};
}
const heard=(song,entry)=>compile(song).notes.filter(n=>n.entryId===entry.id&&n.trackId===1);

test('LOOP is a beat count, not a switch',()=>{
  const song=createDemo();
  const {track}=soloTrack(song);
  assert.equal(trackLoopBeats(track),0,'no loop by default');
  track.loop=4;
  assert.equal(trackLoopBeats(track),4);
  assert.equal(trackLoopTicks(song,track),4*beatTicks(song));
  track.loop=0;
  assert.equal(trackLoopTicks(song,track),0,'zero means no loop');
});

test('Only the events inside the loop are heard; the rest stay stored',()=>{
  const song=createDemo();
  const {entry,track}=soloTrack(song);
  const all=heard(song,entry).length;
  assert.equal(all,8,'all eight beats sound when not looping');

  track.loop=4;
  const notes=heard(song,entry);
  const pitches=new Set(notes.map(n=>n.pitch));
  assert.deepEqual([...pitches].sort((a,b)=>a-b),[60,61,62,63],
    'only the first four beats are heard');
  assert.equal(track.events.length,8,'the other four are still stored');
  track.loop=0;
  assert.equal(heard(song,entry).length,8,'and come back when the loop is removed');
});

test('A loop repeats from the downbeat until the next Arrange entry',()=>{
  const song=createDemo();
  const {entry,track}=soloTrack(song);
  const beat=beatTicks(song);
  track.loop=4;
  const next=orderedChain(song,'A')[1];
  const span=next.start-entry.start;
  assert.ok(span>4*beat,'the slot is longer than one loop');
  const notes=heard(song,entry);
  assert.equal(notes.length,span/(4*beat)*4,'the loop fills the slot exactly');
  assert.ok(notes.every(n=>n.tick<next.start),'and stops when the next entry starts');
  assert.equal(Math.min(...notes.map(n=>n.tick)),entry.start,'first repeat is at the downbeat');
  const starts=[...new Set(notes.filter(n=>n.pitch===60).map(n=>n.tick))].sort((a,b)=>a-b);
  assert.deepEqual(starts,starts.map((_,i)=>entry.start+i*4*beat),'repeats land a loop apart');
});

test('A looping entry sounds past its own material, up to the next entry',()=>{
  const song=createDemo();
  const {entry,track}=soloTrack(song);
  track.loop=2;
  const next=orderedChain(song,'A')[1];
  assert.equal(effectiveEnd(song,entry),next.start,'it runs to the next entry');
  const last=orderedChain(song,'A').at(-1);
  const lastPattern=patternOf(song,last.patternId);
  trackOf(lastPattern,1).loop=2;
  assert.ok(effectiveEnd(song,last)>songTicks(song),
    'the final entry keeps looping past the end of the material');
  assert.equal(effectiveEnd(song,last),last.start+loopHorizon(song));
});

test('A loop is not bounded by the material it repeats',()=>{
  const song=createDemo();
  const {entry,pattern,track}=soloTrack(song);
  const beat=beatTicks(song);
  // one bar of material only
  track.events=[{id:'a',pitch:36,tick:0,length:24,velocity:96},
                {id:'b',pitch:48,tick:beat,length:24,velocity:96}];
  const once=compile(song,{scope:'pattern',patternId:pattern.id,muted:entry.muted}).notes
    .filter(n=>n.trackId===1);
  assert.equal(once.length,2,'without a loop it plays once');

  track.loop=4;
  const looped=compile(song,{scope:'pattern',patternId:pattern.id,muted:entry.muted}).notes
    .filter(n=>n.trackId===1);
  assert.ok(looped.length>2,'a one-bar loop keeps going past its own bar');
  assert.ok(Math.max(...looped.map(n=>n.tick))>10*barTicks(song),
    'well past the material it repeats');
  const firsts=[...new Set(looped.filter(n=>n.pitch===36).map(n=>n.tick))].sort((a,b)=>a-b);
  assert.deepEqual(firsts.slice(0,3),[0,4*beat,8*beat],'repeats stay a loop apart');
});

test('A ghost obeys the loop of the track it ghosts',()=>{
  const song=createDemo();
  const {entry,pattern,track}=soloTrack(song);
  const beat=beatTicks(song);
  track.events=[{id:'a',pitch:36,tick:0,length:24,velocity:96},
                {id:'b',pitch:48,tick:6*beat,length:24,velocity:96}];
  track.loop=2;

  const ghost=trackOf(pattern,7);
  ghost.ghostOf={patternId:pattern.id,trackId:track.id};
  ghost.channel=4;
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1&&id!==7);

  assert.equal(trackLoopTicks(song,ghost),2*beat,'the loop comes from the source');
  assert.equal(trackLoopBeats(ghost),0,'though the ghost stores none of its own');

  const notes=compile(song).notes.filter(n=>n.entryId===entry.id);
  const source=notes.filter(n=>n.trackId===track.id).map(n=>n.tick).sort((a,b)=>a-b);
  const copy=notes.filter(n=>n.trackId===ghost.id).map(n=>n.tick).sort((a,b)=>a-b);
  assert.ok(source.length>2,'the source is repeating');
  assert.deepEqual(copy,source,'and the ghost repeats with it, note for note');
  assert.ok(notes.filter(n=>n.trackId===ghost.id).every(n=>n.channel===4),
    'while keeping its own channel');

  // events past the loop point stay silent through the ghost too
  assert.ok(!notes.some(n=>n.pitch===48),'the event outside the loop is heard on neither');

  track.loop=0;
  assert.equal(trackLoopTicks(song,ghost),0,'clearing the source clears the ghost');
});
