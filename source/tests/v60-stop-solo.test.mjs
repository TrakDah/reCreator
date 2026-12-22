import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,ensurePattern,barTicks,songStop,soloSilences,orderedChain} from '../dist/modules/model.js';
import {MidiOut} from '../dist/modules/midiout.js';

test('Pattern 00 is reported to the transport so it can stop there',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  assert.equal(compile(song).stop,null,'no marker, so the transport runs on');

  const stop=ensurePattern(song,0);
  song.arrangement.push({id:'stopper',chain:'A',patternId:stop.id,start:9*bar,muted:[]});
  const built=compile(song);
  assert.equal(built.stop,9*bar,'the transport is told where to stop');
  assert.equal(songStop(song),9*bar);
  assert.ok(built.notes.every(n=>n.tick<9*bar),'and nothing sounds past it');

  // entries placed after the marker are silent but must not extend the song
  song.arrangement.push({id:'after',chain:'B',patternId:song.patterns[1].id,start:20*bar,muted:[]});
  const later=compile(song);
  assert.equal(later.stop,9*bar,'material beyond the marker does not move it');
  assert.ok(later.notes.every(n=>n.tick<9*bar));
});

test('A marker never applies to pattern playback',()=>{
  const song=createDemo();
  ensurePattern(song,0);
  song.arrangement.push({id:'stopper',chain:'A',patternId:'p0',start:0,muted:[]});
  assert.equal(compile(song,{scope:'pattern',patternId:song.patterns[1].id}).stop,null);
});

test('Solo works in pattern playback, where there is no chain',()=>{
  const song=createDemo();
  for(const e of song.arrangement)e.muted=[];
  const id=song.patterns[0].id;
  const all=compile(song,{scope:'pattern',patternId:id}).notes;
  assert.ok(new Set(all.map(n=>n.trackId)).size>1,'more than one track to start with');

  const solo=compile(song,{scope:'pattern',patternId:id,solo:{trackId:1}}).notes;
  assert.deepEqual([...new Set(solo.map(n=>n.trackId))],[1]);
  assert.ok(solo.length>0);

  // a chain may be carried over from the Arrange selection; it must not silence everything
  const withChain=compile(song,{scope:'pattern',patternId:id,solo:{trackId:1,chain:'A'}}).notes;
  assert.equal(withChain.length,solo.length,'the chain filter does not apply to a pattern');
});

test('The chain filter still applies in the Arrange',()=>{
  assert.equal(soloSilences({trackId:3,chain:'A'},{chain:'B'},{id:3}),true);
  assert.equal(soloSilences({trackId:3,chain:'A'},{chain:'A'},{id:3}),false);
  assert.equal(soloSilences({trackId:3,chain:'A'},{chain:null},{id:3}),false,'pattern rows are exempt');
});

test('Solo follows the cursor from one track to another',()=>{
  const song=createDemo();
  for(const e of song.arrangement)e.muted=[];
  const id=song.patterns[0].id;
  const first=compile(song,{scope:'pattern',patternId:id,solo:{trackId:1}}).notes;
  const second=compile(song,{scope:'pattern',patternId:id,solo:{trackId:2}}).notes;
  assert.deepEqual([...new Set(first.map(n=>n.trackId))],[1]);
  assert.deepEqual([...new Set(second.map(n=>n.trackId))],[2]);
  assert.notEqual(first.length,second.length,'a different track really is playing');
});

test('Stopping empties the MIDI queue before sending the stop messages',()=>{
  const order=[];
  const port={id:'1',name:'S',clear(){order.push('clear');},
    send(bytes){order.push(bytes[0]&0xf0);}};
  const out=new MidiOut();
  out.access={outputs:{values:()=>[port].values()},onstatechange:null};
  out.select('1');
  order.length=0;
  out.allNotesOff();
  assert.equal(order[0],'clear','queued notes are dropped first');
  assert.ok(order.slice(1).every(k=>k===0xb0),'then the all-notes-off controllers');
  assert.equal(order.length,33,'clear, then two on each of sixteen channels');
});

test('A port without clear() still stops cleanly',()=>{
  const port={id:'1',name:'old',sent:[],send(b){this.sent.push(b[0]&0xf0);}};
  const out=new MidiOut();
  out.access={outputs:{values:()=>[port].values()},onstatechange:null};
  out.select('1');port.sent.length=0;
  assert.doesNotThrow(()=>out.allNotesOff());
  assert.equal(port.sent.length,32);
});
