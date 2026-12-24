import {test} from 'node:test';
import assert from 'node:assert/strict';
import {quantizeEvents,GROOVES,createPattern,resolvedEvents,compile} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {normalize,normalizable,fixTracks,quantizeInside} from '../dist/modules/notes.js';
import {mergeTracks} from '../dist/modules/copy.js';

let id=0;
const note=(tick,pitch=60,velocity=90)=>({id:`q${id+=1}`,tick,length:20,pitch,velocity});
const put=(ticks,mode='musical2',step=48,more={})=>quantizeEvents(ticks.map(t=>note(t)),{step,mode,...more}).map(n=>n.tick);
const song=(...events)=>{const s=createDemo(),p=createPattern(9),t=p.tracks[0];s.patterns.push(p);t.events=events;return {s,p,t,heard:()=>compile(s,{scope:'pattern',patternId:p.id}).notes.map(n=>[n.tick,n.pitch,n.velocity]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])};};

test('Musical II hears a player who is behind the beat, Musical I does not',()=>{
  const late=[18,68,115,171,210,262,316,356];
  assert.deepEqual(put(late),[0,48,96,144,192,240,288,336]);
  assert.deepEqual(put(late,'musical1'),[0,48,96,192,192,240,336,336]);
  assert.deepEqual(put([-16,30,79,119,174,223]),[0,48,96,144,192,240],'and one who is ahead of it');
});
test('What lies near a place goes there in both, and music on the grid stays',()=>{
  const near=[4,45,100,141,195,236,290,333];assert.deepEqual(put(near),put(near,'musical1'));
  const exact=[0,48,72,96,240];assert.deepEqual(put(exact,'musical2',24),exact);
  assert.deepEqual(put([]),[]);assert.deepEqual(put([25]),[48],'one note alone is the nearest place');
});
test('A chord moves as one, also when it is spread around the middle',()=>{
  assert.deepEqual(put([20,24,27]),[0,0,0]);assert.deepEqual(put([20,24,27],'musical1'),[0,48,48]);
});
test('Two notes in a row do not fall together when the place beside is free',()=>{
  assert.deepEqual(put([0,96,167,190,288]),[0,96,144,192,288]);
});
test('Swing and Capture build on Musical II',()=>{
  const swing=GROOVES.find(g=>g.id==='16 C');
  assert.deepEqual(put([14,72,112,168],'musical2',swing),[0,56,96,152]);
  assert.deepEqual(put([18,68,115,171,210],'capture',48,{range:24,strength:50}),[9,58,106,171,201],'what lies outside the Range stays');
});
test('Normalize writes in everything but LOOP, QUANTIZE and GROOVE',()=>{
  const a=song(note(3),note(50,48),note(99,72));Object.assign(a.t,{transpose:5,velocityOffset:-10,delay:7,lowest:50,compress:.5});
  const was=a.heard();assert.equal(normalize(a.s,a.t),1);assert.deepEqual(a.heard(),was);
  assert.deepEqual([a.t.transpose,a.t.velocityOffset,a.t.delay,a.t.lowest,a.t.compress],[0,0,0,null,1]);
  const q=song(note(3),note(50));Object.assign(q.t,{quantize:48,transpose:2,delay:7});const before=q.heard();
  assert.deepEqual(normalizable(q.s,q.t),['TRANSPOSE'],'QUANTIZE would pull a written DELAY back');
  normalize(q.s,q.t);assert.deepEqual(q.heard(),before);assert.deepEqual([q.t.quantize,q.t.delay],[48,7]);
  fixTracks(q.s,q.p,[1]);assert.deepEqual(q.heard(),before);assert.deepEqual(normalizable(q.s,q.t),['DELAY']);
  normalize(q.s,q.t);assert.deepEqual(q.heard(),before);assert.equal(q.t.delay,0);
  const vel=song(note(0),note(50));Object.assign(vel.t,{accents:'beat',velocityOffset:9,transpose:1});assert.deepEqual(normalizable(vel.s,vel.t),['TRANSPOSE']);
  const lane=song(note(0),note(50));Object.assign(lane.t,{laneGrooves:{60:'16 C'},transpose:3});const swung=lane.heard();normalize(lane.s,lane.t);assert.deepEqual(lane.heard(),swung);
});
test('QUANTIZE for a part leaves the rest as it was heard',()=>{
  const a=song(note(5),note(53),note(101),note(151),note(200));a.t.quantize=48;
  quantizeInside(a.s,a.t,96,192,GROOVES.find(g=>g.id==='16 E'));
  assert.deepEqual(a.t.events.map(n=>n.tick),[0,48,96,160,192]);assert.equal(a.t.quantize,1);
});
test('Several tracks merge into the first and are heard as before',()=>{
  const a=song(note(0,36)),[t1,t2,t3]=a.p.tracks;t2.events=[note(10,38)];t2.transpose=2;t3.events=[note(20,42)];t3.delay=4;
  for(const t of [t2,t3])t.channel=t1.channel;const before=a.heard(),r=mergeTracks(a.s,a.p,[3,1,2]);
  assert.deepEqual(a.heard(),before);assert.equal(t1.events.length,3);assert.ok(!r.rerouted&&!t2.events.length&&!t3.events.length);
  t2.events=[note(40)];t2.channel=(t1.channel+1)%16;assert.ok(mergeTracks(a.s,a.p,[1,2]).rerouted);
});
