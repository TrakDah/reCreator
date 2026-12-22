import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,barTicks,beatTicks,patternOf,trackOf,orderedChain,
        trackLoopTicks,delayAllowed,materialiseGhost,ghostSource,eventsOf} from '../dist/modules/model.js';

function rig(song){
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const source=trackOf(pattern,1),ghost=trackOf(pattern,7);
  source.events=[{id:'a',pitch:60,tick:0,length:24,velocity:90},
                 {id:'b',pitch:64,tick:3*beatTicks(song),length:24,velocity:90}];
  ghost.ghostOf={patternId:pattern.id,trackId:1};
  ghost.name='*GHOST 01/01*';
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1&&id!==7);
  return {entry,pattern,source,ghost};
}
const from=(song,entry,id)=>compile(song).notes
  .filter(n=>n.entryId===entry.id&&n.trackId===id).sort((a,b)=>a.tick-b.tick);

test('The source dictates LOOP; a ghost ignores its own value',()=>{
  const song=createDemo();
  const {entry,source,ghost}=rig(song);
  source.loop=2;
  ghost.loop=16;                       // should have no effect at all
  assert.equal(trackLoopTicks(song,ghost),trackLoopTicks(song,source));
  const heardSource=from(song,entry,1),heardGhost=from(song,entry,7);
  assert.equal(heardGhost.length,heardSource.length,'the ghost repeats with the source');
  assert.deepEqual(heardGhost.map(n=>n.tick),heardSource.map(n=>n.tick));
  ghost.loop=0;
  assert.equal(from(song,entry,7).length,heardGhost.length,'clearing its own loop changes nothing');
});

test('Both the source and its ghost are heard, through separate parameters',()=>{
  const song=createDemo();
  const {entry,source,ghost}=rig(song);
  ghost.channel=5; ghost.transpose=12; ghost.velocityOffset=-20;
  const a=from(song,entry,1),b=from(song,entry,7);
  assert.equal(b.length,a.length,'the events are transmitted twice over');
  assert.equal(b[0].pitch,a[0].pitch+12,'the ghost uses its own transpose');
  assert.equal(b[0].channel,5,'and its own channel');
  assert.equal(b[0].velocity,a[0].velocity-20,'and its own velocity offset');
  assert.equal(b[0].tick,a[0].tick,'but the same timing');
  assert.equal(ghost.events.length,0,'having copied nothing');
});

test('A ghost cannot be advanced before its source',()=>{
  const song=createDemo();
  const {source,ghost}=rig(song);
  assert.equal(delayAllowed(song,ghost,-1),false);
  assert.equal(delayAllowed(song,ghost,0),true);
  assert.equal(delayAllowed(song,ghost,48),true,'delaying it is the point of an echo');
  assert.equal(delayAllowed(song,source,-48),true,'a real track may still be advanced');
});

test('MIDI echo: three ghosts of one track, delayed and quieter',()=>{
  const song=createDemo();
  const {entry,pattern,source}=rig(song);
  source.events=[{id:'hit',pitch:60,tick:0,length:24,velocity:100}];
  for(const [id,delay,drop] of [[2,48,-20],[3,96,-40],[4,144,-60]]){
    const ghost=trackOf(pattern,id);
    ghost.ghostOf={patternId:pattern.id,trackId:1};
    ghost.delay=delay; ghost.velocityOffset=drop;
  }
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id>4);
  const ticks=[1,2,3,4].map(id=>from(song,entry,id)[0]);
  assert.deepEqual(ticks.map(n=>n.tick),[0,48,96,144],'a subsiding sixteenth echo');
  assert.deepEqual(ticks.map(n=>n.velocity),[100,80,60,40]);
});

test('Making a real copy bakes the ghost parameters into the notes',()=>{
  const song=createDemo();
  const {pattern,source,ghost}=rig(song);
  source.loop=4;
  ghost.channel=5; ghost.delay=96; ghost.transpose=12; ghost.velocityOffset=-30;
  const before=source.events.map(e=>({...e}));

  const made=materialiseGhost(song,pattern,7);
  assert.equal(made.events.length,before.length,'the notes were copied in');
  assert.notEqual(made.events[0].id,before[0].id,'with their own ids');
  assert.equal(made.events[0].tick,before[0].tick+96,'the delay is written into the timing');
  assert.equal(made.events[0].pitch,before[0].pitch+12,'the transpose into the pitch');
  assert.equal(made.events[0].velocity,before[0].velocity-30,'the offset into the velocity');

  assert.equal(made.delay,0,'and the parameters are cleared');
  assert.equal(made.transpose,0);
  assert.equal(made.velocityOffset,0);
  assert.equal(made.channel,5,'routing is not a note property, so it stays');
  assert.equal(made.loop,4,'LOOP cannot be baked in, so it comes across from the source');

  assert.equal(made.ghostOf,undefined,'it is no longer a ghost');
  assert.equal(ghostSource(song,made),null);
  assert.notEqual(made.name,'*GHOST 01/01*','and stops calling itself one');
  source.events[0].pitch=99;
  assert.notEqual(eventsOf(song,made)[0].pitch,99,'the source no longer reaches it');
  assert.equal(materialiseGhost(song,pattern,8),null,'a real track is left alone');
});

test('A baked copy sounds the same as the ghost did',()=>{
  const song=createDemo();
  const {entry,pattern,ghost}=rig(song);
  ghost.delay=96; ghost.transpose=12; ghost.velocityOffset=-30;
  const asGhost=from(song,entry,7).map(n=>`${n.tick}/${n.pitch}/${n.velocity}`);
  materialiseGhost(song,pattern,7);
  const asCopy=from(song,entry,7).map(n=>`${n.tick}/${n.pitch}/${n.velocity}`);
  assert.deepEqual(asCopy,asGhost,'identical timing, pitch and velocity');
});

