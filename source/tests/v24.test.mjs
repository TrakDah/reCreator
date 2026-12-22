import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {setSignature,addEntry,relocateEntry,formatLength,parseLength,compile} from '../dist/modules/model.js';
import {exportMidi} from '../dist/modules/midi.js';
import {AudioEngine} from '../dist/modules/audio.js';

test('Signature changes preserve off-grid and negative entry starts and raw notes',()=>{
  const s=createDemo();s.arrangement=[];
  for(const tick of [-575,576,625])addEntry(s,'p1',tick===625?'B':'A',tick);
  const starts=s.arrangement.map(e=>e.start),events=structuredClone(s.patterns.map(p=>p.tracks.map(t=>t.events)));
  for(const [beats,unit] of [[4,4],[6,8],[5,16],[3,4]]){
    setSignature(s,beats,unit);
    assert.deepEqual(s.arrangement.map(e=>e.start),starts);
    assert.deepEqual(s.patterns.map(p=>p.tracks.map(t=>t.events)),events);
  }
});

test('MIDI time signature encodes every supported denominator',()=>{
  for(const denominator of [1,2,4,8,16]){
    const song=createDemo();setSignature(song,6,denominator);
    const bytes=exportMidi(song);
    // Read events from the conductor track, independently of the writer.
    const view=new DataView(bytes.buffer),end=22+view.getUint32(18);let i=22,signature;
    const vlq=()=>{let n=0,b;do{b=bytes[i++];n=n*128+(b&127);}while(b&128);return n;};
    while(i<end){vlq();assert.equal(bytes[i++],255);const type=bytes[i++],size=vlq();
      if(type===88)signature=[...bytes.slice(i,i+size)];i+=size;}
    assert.equal(signature[0],6);assert.equal(2**signature[1],denominator);
  }
});

test('Length/Info stays sixteenths plus ticks when the edit grid changes',()=>{
  for(const grid of [24,48,96,192]){
    assert.equal(formatLength(84,grid),'1 36');assert.equal(formatLength(47,grid),'0 47');
    assert.equal(parseLength('1 36',grid),84);assert.equal(parseLength('84',grid),84);
  }
  assert.equal(parseLength('1 48'),null);assert.equal(parseLength('-1 4'),null);
});

test('Moving chains preserves exact ticks and mutes, including an occupied target',()=>{
  const s=createDemo();s.arrangement=[];
  const a=addEntry(s,'p1','A',625),b=addEntry(s,'p2','D',625);a.muted=[2,7];b.muted=[3];
  relocateEntry(s,a.id,'D',a.start);
  assert.deepEqual([a.chain,a.start,a.muted],['D',625,[2,7]]);
  assert.deepEqual([b.chain,b.start,b.muted],['D',625,[3]],'the entry already there is left alone');
});

function audioHarness(){
  const engine=new AudioEngine(),calls=[];
  engine.context={currentTime:10};engine.silence=()=>{};
  engine.voice=(note,at,duration)=>calls.push({note,at,duration});
  return {engine,calls};
}
test('CYCLE clips notes at both locators and schedules repeats at LEFT',()=>{
  const {engine:e,calls}=audioHarness();
  try{
    e.timeline={start:0,end:1000,notes:[
      {id:'before',tick:0,length:30}, {id:'held',tick:50,length:200},
      {id:'inside',tick:150,length:20}, {id:'after',tick:200,length:50}]};
    e.bpm=60;e.setCycleRange(100,200);e.setLoop(true);e.begin();clearInterval(e.timer);
    assert.deepEqual(e.sequence.notes.map(n=>[n.id,n.tick,n.length]),[['held',100,100],['inside',150,20]]);
    assert.equal(e.getPosition(),100,'starts at LEFT instead of wrapping into the final cycle');
    e.context.currentTime=e.baseTime+190*e.secondsPerTick;e.schedule();
    const held=calls.filter(c=>c.note.id==='held');assert.equal(held.length,2);
    assert.ok(Math.abs(held[1].at-held[0].at-100*e.secondsPerTick)<1e-8);
    assert.ok(calls.every(c=>!['before','after'].includes(c.note.id)));
    e.context.currentTime=e.baseTime+205*e.secondsPerTick;assert.ok(Math.abs(e.getPosition()-105)<1e-8);
    e.setLoop(false);assert.equal(e.sequence.end,1000);assert.equal(e.sequence.notes.length,4);
  }finally{e.pause();}
});
test('Empty locator ranges remain silent and wrap, and seek respects a changed range',()=>{
  const {engine:e,calls}=audioHarness();
  try{
    e.timeline={start:0,end:1000,notes:[]};e.setCycleRange(200,400);e.setLoop(true);e.begin();clearInterval(e.timer);
    e.context.currentTime=e.baseTime+410*e.secondsPerTick;e.schedule();
    assert.ok(Math.abs(e.getPosition()-210)<1e-8);assert.equal(calls.length,0);
    e.setCycleRange(500,600);clearInterval(e.timer);assert.equal(e.getPosition(),500);
    e.seek(900);clearInterval(e.timer);assert.equal(e.getPosition(),500);
  }finally{e.pause();}
});
test('Song rebuilds retain locator range and arrange compilation remains complete',()=>{
  const e=new AudioEngine(),s=createDemo();
  e.setSong(s,{cycleStart:576,cycleEnd:1152});e.setLoop(true);
  assert.equal(e.sequence.start,576);assert.equal(e.sequence.end,1152);
  s.bpm=120;e.setSong(s,{cycleStart:576,cycleEnd:1152});
  assert.equal(e.sequence.end,1152);assert.equal(e.timeline.notes.length,compile(s).notes.length);
});
