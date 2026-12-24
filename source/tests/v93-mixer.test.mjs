import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile,repatchChannel} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {setMix,mixEvents,moveTogether,movementsOf,movementAt,movesFader,cleanMix} from '../dist/modules/mixer.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {exportMidi} from '../dist/modules/midi.js';
import {Recorder} from '../dist/modules/recorder.js';
import {AudioEngine} from '../dist/modules/audio.js';

test('The mix is kept with the song, moves with its port, and goes into a MIDI file',()=>{
  const song=createDemo();setMix(song,[{key:'A:0',number:7,value:90},{key:'A:1',number:10,value:20}]);
  song.mixes=[{name:'Soft',mix:{'A:0':{7:40}}}];
  const back=openRson(saveRson(song)).song;assert.deepEqual(back.mix,{'A:0':{7:90},'A:1':{10:20}});assert.deepEqual(back.mixes,song.mixes);
  const file=[...exportMidi(song)].join(',');assert.ok(file.includes('176,7,90'));
  repatchChannel(song,'A',0,'C');assert.deepEqual(song.mix['C:0'],{7:90});assert.deepEqual(song.mixes[0].mix,{'C:0':{7:40}});
  setMix(song,[{key:'C:0',number:7,value:null},{key:'A:1',number:10,value:null}]);assert.equal(song.mix,undefined);
  for(const bad of [[],{'G:0':{7:1}},{'A:16':{7:1}},{'A:0':{7:128}},{'A:0':{200:1}}])assert.ok(!cleanMix(bad));
  back.mix={'A:0':{7:200}};assert.throws(()=>openRson(saveRson(back)),/MIXER/);
});
test('A group keeps its distances, also past the end and back',()=>{
  const start=new Map([['a',100],['b',60]]);
  assert.deepEqual(moveTogether(start,'b',100).map(x=>x.value),[127,100]);
  assert.deepEqual(moveTogether(start,'b',50).map(x=>x.value),[90,50]);
});
test('A movement can belong to a channel other than that of its track',()=>{
  const song=createDemo(),track=song.patterns.flatMap(p=>p.tracks).find(t=>t.events.length);
  track.controls=[{id:'m1',tick:0,type:'control',data1:7,data2:10,port:'B',channel:4},{id:'m2',tick:96,type:'control',data1:7,data2:20}];
  const pattern=song.patterns.find(p=>p.tracks.includes(track)),built=compile(song,{scope:'pattern',patternId:pattern.id});
  const moves=movementsOf(built,7),mine=moves.get('B:4');assert.equal(mine.length,1);
  assert.equal(movementAt(mine,-1),undefined);assert.equal(movementAt(mine,500).data2,10);assert.equal(movementAt(undefined,5),undefined);
  assert.equal(track.controls.filter(movesFader(track,'B:4',7)).length,1);
  assert.equal(openRson(saveRson(song)).song.patterns.find(p=>p.id===pattern.id).tracks.find(t=>t.id===track.id).controls[0].port,'B');
});
test('A recorded stroke replaces what that fader did there, and nothing else',()=>{
  const own={port:'B',channel:4},old=(id,tick,x={})=>({id,tick,type:'control',data1:7,data2:1,...x});
  const r=new Recorder({controls:[old('a',10,own),old('b',50,own),old('c',50),old('d',90,own)]});
  r.dropIn(0);for(const at of [40,60])r.control(at,{type:'control',data1:7,data2:99,touch:true,own});
  const {controls}=r.contents(100);assert.deepEqual(controls.map(c=>c.tick),[10,40,50,60,90]);assert.equal(controls[2].id,'c');
  assert.deepEqual([controls[1].port,controls[1].channel],['B',4]);
  // The next time round, the same fader wins over the pass before.
  const cycle=new Recorder({cycle:{start:0,end:100}});cycle.dropIn(0);
  for(const [at,v] of [[10,1],[50,2],[140,3],[160,4]])cycle.control(at,{type:'control',data1:7,data2:v,touch:true,own});
  assert.deepEqual(cycle.contents(180).controls.map(c=>c.data2),[1,3,4]);
});
test('Play sends the mix first, and what the song set before that place goes over it',()=>{
  const song=createDemo(),track=song.patterns.flatMap(p=>p.tracks).find(t=>t.events.length),pattern=song.patterns.find(p=>p.tracks.includes(track));
  setMix(song,[{key:'A:0',number:7,value:90},{key:'A:3',number:7,value:80}]);
  track.controls=[{id:'m',tick:96,type:'control',data1:7,data2:20,port:'A',channel:0}];
  const sent=[],engine=new AudioEngine();engine.sink={control:c=>sent.push([c.channel,c.data2]),allNotesOff(){},play(){}};
  engine.loadTimeline(song,{scope:'pattern',patternId:pattern.id});
  engine.position=0;engine.chase();assert.deepEqual(sent.sort(),[[0,90],[3,80]]);
  sent.length=0;engine.position=200;engine.chase();assert.deepEqual(sent.sort(),[[0,20],[3,80]]);
});
test('Rules that need to know the future are not offered for what is played',async()=>{
  const {READY,blank,liveTransform}=await import('../dist/modules/transform.js'),usable=READY.filter(r=>liveTransform(r.spec)).map(r=>r.name);
  assert.deepEqual(usable,['Drums to another drum kit','More dynamics','Double in octaves','Modulation wheel to volume','Delete the softest notes']);
  assert.equal(liveTransform(blank()),null,'not filled in yet');
  const soft=liveTransform(READY.find(r=>r.name==='Delete the softest notes').spec),note=velocity=>({id:'',tick:0,length:1,pitch:60,velocity});
  assert.equal(soft(note(10)).length,0);assert.equal(soft(note(90)).length,1);assert.equal(soft({id:'',tick:0,type:'bend',data1:0,data2:3}).length,1);
  const keep=liveTransform({...READY.find(r=>r.name==='Delete the softest notes').spec,action:'keep'});assert.equal(keep(note(90)).length,0);assert.equal(keep(note(10)).length,1);
});
