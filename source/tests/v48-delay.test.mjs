import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,barTicks,beatTicks,patternOf,trackOf,orderedChain,relocateEntry,
        trackDelay,formatDelay,parseDelay,WHOLE_NOTE,PPQ} from '../dist/modules/model.js';

function solo(song){
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const track=trackOf(pattern,1);
  track.events=[{id:'a',pitch:60,tick:beatTicks(song),length:48,velocity:90},
                {id:'b',pitch:62,tick:2*beatTicks(song),length:48,velocity:90}];
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1);
  return {entry,pattern,track};
}
const heard=(song,entry)=>compile(song).notes
  .filter(n=>n.entryId===entry.id&&n.trackId===1).sort((a,b)=>a.tick-b.tick);

test('Values that are musical fractions display as fractions',()=>{
  assert.equal(WHOLE_NOTE,PPQ*4,'a 1/768th is one tick at this resolution');
  assert.equal(formatDelay(96),'1/8');
  assert.equal(formatDelay(48),'1/16');
  assert.equal(formatDelay(-96),'-1/8');
  assert.equal(formatDelay(768),'1/1');
  assert.equal(formatDelay(7),'7','anything else stays a tick count');
  assert.equal(formatDelay(0),'0');
});

test('Delay can be read and written in milliseconds at the current tempo',()=>{
  assert.equal(formatDelay(96,{ms:true,bpm:120}),'250','an eighth at 120 is 250 ms');
  assert.equal(formatDelay(96,{ms:true,bpm:60}),'500','and 500 ms at half the tempo');
  assert.equal(formatDelay(40000,{ms:true,bpm:120}),'+','beyond the display');
  assert.equal(formatDelay(-4000,{ms:true,bpm:120}),'-');
  assert.equal(parseDelay('250',{ms:true,bpm:120}),96,'and back again');
  assert.equal(parseDelay('1/8'),96);
  assert.equal(parseDelay('1/5'),null,'not a musical fraction');
});

test('A positive value moves every event later, a negative one earlier',()=>{
  const song=createDemo();
  const {entry,track}=solo(song);
  const before=heard(song,entry).map(n=>n.tick);
  track.delay=96;
  assert.deepEqual(heard(song,entry).map(n=>n.tick),before.map(t=>t+96));
  track.delay=-48;
  assert.deepEqual(heard(song,entry).map(n=>n.tick),before.map(t=>t-48));
  assert.equal(track.events[0].tick,beatTicks(song),'the stored events never move');
});

test('Advancing past the start silences the note, as the manual warns',()=>{
  const song=createDemo();
  const {entry,track}=solo(song);
  relocateEntry(song,entry.id,'A',0);
  track.events=[{id:'downbeat',pitch:60,tick:0,length:48,velocity:90},
                {id:'later',pitch:62,tick:beatTicks(song),length:48,velocity:90}];
  assert.equal(heard(song,entry).length,2);
  track.delay=-24;
  const left=heard(song,entry);
  assert.equal(left.length,1,'the downbeat note is pushed before playback and lost');
  assert.equal(left[0].eventId,'later','the later one survives, moved earlier');
  assert.equal(left[0].tick,beatTicks(song)-24);
});

test('Delay does not decide what falls inside a loop',()=>{
  const song=createDemo();
  const {entry,track}=solo(song);
  const beat=beatTicks(song);
  track.events=[{id:'in',pitch:60,tick:0,length:24,velocity:90},
                {id:'out',pitch:62,tick:3*beat,length:24,velocity:90}];
  track.loop=2;                       // only the first two beats are heard
  const plain=heard(song,entry);
  assert.ok(plain.every(n=>n.eventId==='in'),'the later event is outside the loop');
  track.delay=-96;
  const shifted=heard(song,entry);
  assert.ok(shifted.every(n=>n.eventId==='in'),
    'advancing does not pull the excluded event into the loop');
  assert.equal(trackDelay(track),-96);
});
