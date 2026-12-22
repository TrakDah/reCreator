import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,orderedChain,patternOf,trackOf,
        trackHidden,toggleHidden,soloSilences} from '../dist/modules/model.js';

function open(song){
  for(const entry of song.arrangement)entry.muted=[];
  return song;
}
// the pattern the demo places most often, so "everywhere it appears" means something
function repeated(song){
  const counts=new Map();
  for(const e of song.arrangement)counts.set(e.patternId,(counts.get(e.patternId)||0)+1);
  const id=[...counts.entries()].sort((a,b)=>b[1]-a[1])[0][0];
  return {pattern:patternOf(song,id),entries:song.arrangement.filter(e=>e.patternId===id)};
}
const busiest=pattern=>pattern.tracks.filter(t=>t.events.length)[0].id;
const tracksHeard=song=>[...new Set(compile(song).notes.map(n=>n.trackId))].sort((a,b)=>a-b);

test('A hidden track is not transmitted anywhere it appears',()=>{
  const song=open(createDemo());
  const {pattern,entries}=repeated(song);
  const id=busiest(pattern);
  const track=trackOf(pattern,id);
  assert.ok(entries.length>1,'the pattern is used more than once');
  const played=()=>compile(song).notes.filter(n=>n.patternId===pattern.id&&n.trackId===id);
  assert.ok(played().length>0);

  assert.equal(toggleHidden(track),true);
  assert.equal(trackHidden(track),true);
  assert.equal(played().length,0,'silent in every occurrence, not just one');

  assert.equal(toggleHidden(track),false,'and you un-hide it by hand');
  assert.ok(played().length>0);
});

test('Hiding is not muting: it belongs to the track, not the occurrence',()=>{
  const song=open(createDemo());
  const {pattern,entries}=repeated(song);
  const id=busiest(pattern);
  // a mute silences one occurrence
  entries[0].muted=[id];
  const muted=compile(song).notes;
  assert.equal(muted.filter(n=>n.entryId===entries[0].id&&n.trackId===id).length,0);
  assert.ok(muted.filter(n=>n.entryId===entries[1].id&&n.trackId===id).length>0,
    'the other occurrence still plays it');
  // hiding silences all of them
  trackOf(pattern,id).hidden=true;
  assert.equal(compile(song).notes.filter(n=>n.patternId===pattern.id&&n.trackId===id).length,0,
    'every occurrence of this pattern, though the same slot in other patterns is untouched');
});

test('Solo follows the track number within one Arrange chain',()=>{
  const song=open(createDemo());
  const solo={trackId:1,chain:'A'};
  const notes=compile(song,{solo}).notes;
  assert.ok(notes.length>0);
  assert.deepEqual([...new Set(notes.map(n=>n.trackId))],[1],'only that track number');
  assert.deepEqual([...new Set(notes.map(n=>n.chain))],['A'],'and only that chain');
  const patterns=new Set(notes.map(n=>n.patternId));
  assert.ok(patterns.size>1,'the same track is soloed in each pattern along the chain');
});

test('Solo without a chain soloes the track everywhere',()=>{
  const song=open(createDemo());
  const notes=compile(song,{solo:{trackId:2}}).notes;
  assert.deepEqual([...new Set(notes.map(n=>n.trackId))],[2]);
  assert.ok([...new Set(notes.map(n=>n.chain))].length>=1);
});

test('The rule itself, in isolation',()=>{
  const entry={chain:'B'};
  assert.equal(soloSilences(null,entry,{id:3}),false,'no solo, nothing silenced');
  assert.equal(soloSilences({trackId:3,chain:'B'},entry,{id:3}),false);
  assert.equal(soloSilences({trackId:3,chain:'B'},entry,{id:4}),true,'another track');
  assert.equal(soloSilences({trackId:3,chain:'A'},entry,{id:3}),true,'right track, wrong chain');
  assert.equal(soloSilences({trackId:3},entry,{id:3}),false,'no chain given, so any chain');
});

test('A hidden track stays silent even when soloed',()=>{
  const song=open(createDemo());
  for(const pattern of song.patterns)if(trackOf(pattern,1))trackOf(pattern,1).hidden=true;
  const notes=compile(song,{solo:{trackId:1,chain:'A'}}).notes;
  assert.equal(notes.length,0,'hide is the stronger statement, and needs undoing by hand');
});
