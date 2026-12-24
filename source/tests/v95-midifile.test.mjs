import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {exportMidi} from '../dist/modules/midi.js';
import {readMidiFile,placeMidi} from '../dist/modules/midifile.js';
import {compile} from '../dist/modules/model.js';
import {saveRson,openRson} from '../dist/modules/rson.js';

const chars=s=>[...s].map(c=>c.charCodeAt(0));
const n4=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255];
const smf=(format,division,...tracks)=>new Uint8Array([...chars('MThd'),0,0,0,6,0,format,0,tracks.length,division>>8,division&255,
  ...tracks.flatMap(t=>[...chars('MTrk'),...n4(t.length+4),...t,0,255,47,0])]);
const named=name=>[0,255,3,name.length,...chars(name)];
function blank(){
  const s=createDemo();
  for(const p of s.patterns)for(const t of p.tracks){t.events=[];t.controls=[];t.name='';delete t.ghostOf;}
  return s;
}

test('a single take: running status, velocity 0 as Note Off, and another resolution',()=>{
  const file=readMidiFile(smf(0,480,[...named('Bass'),0,255,81,3,0x09,0x89,0x68,0,0x91,40,100,0x81,0x70,40,0,0,43,90,0x81,0x70,43,0]));
  assert.equal(file.tracks.length,1);const [t]=file.tracks;
  assert.equal(t.name,'Bass');assert.equal(t.channel,1);
  assert.deepEqual(t.events.map(n=>[n.pitch,n.tick,n.length,n.velocity]),[[40,0,96,100],[43,96,96,90]]);
  assert.equal(file.tempos[0].bpm,96);
});
test('what is exported comes back the same',()=>{
  const song=createDemo(),file=readMidiFile(exportMidi(song)),built=compile(song);
  const heard=list=>list.map(n=>[n.tick-Math.min(0,built.start||0),n.pitch,n.length,n.velocity,n.channel].join()).sort();
  assert.deepEqual(file.tracks.flatMap(t=>t.events.map(n=>[n.tick,n.pitch,n.length,n.velocity,t.channel].join())).sort(),heard(built.notes));
});
test('one track goes to the chosen slot and plays on its channel; a blank song takes the tempo',()=>{
  const s=blank(),p=s.patterns.find(x=>x.number===1),t=p.tracks[4];t.channel=6;t.port='B';t.name='Surge';
  const bytes=smf(0,96,[0,255,81,3,0x09,0x89,0x68,0,255,88,4,3,2,24,8,0,0xc0,33,0,0x90,40,100,48,0x80,40,0,48,255,81,3,0x07,0xa1,0x20]);
  const placed=placeMidi(s,p.id,5,readMidiFile(bytes),'take');
  assert.deepEqual(placed.tracks,[5]);assert.equal(t.name,'Surge');assert.equal(t.channel,6);assert.equal(t.port,'B');
  assert.equal(t.events[0].length,96);assert.deepEqual(t.controls,[],'the program is a choice of sound, not music');
  assert.equal(s.bpm,96);assert.equal(s.beatsPerBar,3);assert.deepEqual(s.tempos,[{tick:192,bpm:120}]);
  openRson(saveRson(s));
  const again=(p.tracks[5].channel=9,placeMidi(s,p.id,5,readMidiFile(bytes),'take'));
  assert.equal(again.blank,false);assert.deepEqual(again.tracks,[7],'the next free one that is not for drums');assert.equal(p.tracks[6].name,'take');
});
test('several channels become several tracks, and what does not fit gets an empty pattern',()=>{
  const s=createDemo(),p=s.patterns.find(x=>x.number===1),before=s.bpm;
  p.tracks.slice(0,15).forEach((t,i)=>{t.name=`T${i}`;});
  const file=readMidiFile(smf(0,192,[...named('All'),0,0x90,60,90,0,0x99,36,90,48,0x80,60,0,0,0x89,36,0]));
  const placed=placeMidi(s,p.id,1,file,'x');
  assert.notEqual(placed.pattern,p);assert.deepEqual(placed.pattern.tracks.slice(0,2).map(t=>[t.name,t.channel]),[['All 1',0],['All 10',9]]);
  assert.equal(s.bpm,before);assert.ok(!s.arrangement.some(e=>e.patternId===placed.pattern.id));
  openRson(saveRson(s));
});
test('a note that is never let go ends with its track, and bad files say why',()=>{
  const file=readMidiFile(smf(1,192,[0,0x90,60,90,96,0xb0,7,100]));
  assert.equal(file.tracks[0].events[0].length,96);assert.equal(file.tracks[0].controls[0].data1,7);
  assert.throws(()=>readMidiFile(new Uint8Array(50)),/not a MIDI file/);
  assert.throws(()=>readMidiFile(smf(0,0xe728,[0,0x90,60,90])),/film frames/);
  assert.throws(()=>readMidiFile(smf(0,96,named('x'))),/no notes/);
  assert.throws(()=>readMidiFile(smf(0,96,[0,60,60])),/damaged/);
});
