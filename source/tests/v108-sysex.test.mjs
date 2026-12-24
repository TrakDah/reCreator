import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {inspectSon} from '../dist/modules/son.js';
import {readSysex,sysexInfo,sysexBytes,isHousekeeping} from '../dist/modules/sysex.js';
import {createDemo} from '../dist/modules/demo.js';
import {compile,trackOf,patternTicks} from '../dist/modules/model.js';
import {exportMidi} from '../dist/modules/midi.js';
import {readMidiFile} from '../dist/modules/midifile.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {MidiIn} from '../dist/modules/midiin.js';
import {MidiOut} from '../dist/modules/midiout.js';
import {Recorder} from '../dist/modules/recorder.js';
import {lanesOf} from '../dist/modules/hyper.js';

const FILE=new URL('./CYBER.SON',import.meta.url),RESET='4110421240007f0041';
const songWith=(data=RESET,loop=0)=>{const song=createDemo(),track=trackOf(song.patterns[0],1);
  track.loop=loop;track.controls=[{id:'sx',tick:0,type:'sysex',data}];return song;};

test('SysEx in a .SON is put together from its rows',{skip:!existsSync(FILE)},()=>{
  // As a D-110 dump is stored: a header, full rows, and a last row that says how much of it counts.
  const pack=(row,n,last)=>[row[0]|128,row[1]|(n&4?128:0),row[2],row[3]|(last?128:0),row[4]|(n&2?128:0),row[5]|(n&1?128:0)];
  for(const size of [1,2,3,4,5,6]){
    const data=new Uint8Array(readFileSync(FILE)),at=0x440+3*64+4,body=Array.from({length:6+size},(_,i)=>(i*29+5)&127);
    const header=((data[at]<<24)|(data[at+1]<<16)|(data[at+2]<<8)|data[at+3])>>>0;
    data.set([0x41,0xf0,0x1e,0x00,0x3f,0,...pack(body.slice(0,6),6,false),...pack([...body.slice(6),0,0,0,0,0,0].slice(0,6),size,true),0x7f,0xff,0xff,0xff],header+44);
    const {song,report}=inspectSon(data,'DUMP.SON'),track=trackOf(song.patterns.find(p=>p.id==='p3'),2);
    assert.deepEqual(sysexBytes(track.controls[0]),[0xf0,0x41,0x1f,...body,0xf7],`${size} bytes in the last row`);
    assert.ok(report.otherEvents.some(o=>o.name==='SysEx'));
  }
});

test('It is saved, sent once however often the track loops, and has no lane',()=>{
  const song=songWith(RESET,1);
  assert.equal(openRson(saveRson(song)).song.patterns[0].tracks[0].controls[0].data,RESET);
  const placed=song.arrangement.filter(e=>e.patternId===song.patterns[0].id&&!e.muted.includes(1)).length;
  assert.equal(compile(song).controls.filter(c=>c.type==='sysex').length,placed);
  song.patterns[0].tracks[0].controls[0].tick=5000;
  assert.ok(patternTicks(song,song.patterns[0])>5000,'a pattern is as long as its dumps');
  assert.ok(!lanesOf(song,song.patterns[0].tracks[0]).some(l=>l.key==='sysex'));
  assert.throws(()=>saveRson(songWith('41ff')),/track 1/);
});

test('A MIDI file carries it there and back, but not a General MIDI reset',()=>{
  const back=text=>readMidiFile(exportMidi(songWith(text))).tracks.flatMap(t=>t.controls).filter(c=>c.type==='sysex');
  assert.equal(back(RESET)[0].data,RESET);
  assert.equal(back('41'+'05'.repeat(5000))[0].data.length,10002,'a long one too');
  assert.equal(back('7e7f0901').length,0);
});

test('Pasted text is read in the usual ways',()=>{
  assert.equal(readSysex('F0 41 10 42 12 40 00 7F 00 41 F7'),RESET);
  assert.equal(readSysex('0x41,0x10 , 0x42 12 40 0 7f 0 41'),RESET);
  for(const bad of ['','hello','41 80 01','F0 F7'])assert.equal(readSysex(bad),null,bad);
  assert.equal(sysexInfo(RESET),'Roland \u00b7 11 bytes');
  assert.match(sysexInfo('411f1612080000'+Buffer.from('2.Horn Lead').toString('hex')),/2\.Horn Lead/);
  assert.ok(isHousekeeping('7f7f0101')&&!isHousekeeping(RESET));
});

test('It is heard, recorded, and sent only when the browser allows it',async()=>{
  const heard=[],midi=new MidiIn();midi.onsysex=e=>heard.push(e);
  midi.receive({data:new Uint8Array(sysexBytes({data:RESET})),timeStamp:5},'in');
  assert.deepEqual(heard,[{data:RESET,at:5}]);
  const recorder=new Recorder({});recorder.dropIn(0);recorder.control(96,{type:'sysex',data:RESET});
  const kept=recorder.contents(200).controls[0];assert.equal(kept.data,RESET);assert.equal(kept.tick,96);
  const sent=[],port={id:'1',name:'x',send:b=>sent.push([...b])},asked=[];
  let allow=true;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{requestMIDIAccess:async o=>{asked.push(o.sysex);if(o.sysex&&!allow)throw Error('no');return {outputs:new Map([['1',port]]),inputs:new Map()};}}});
  const out=new MidiOut();
  await out.request();out.route({A:'1'});sent.length=0;
  out.control({type:'sysex',data:RESET,port:'A'},0);
  assert.equal(sent.length,0,'not without a yes');
  allow=false;out.wantsSysex=true;
  assert.equal((await out.request()).length,1,'a no leaves MIDI as it was');assert.equal(out.sysex,false);
  allow=true;out.wantsSysex=true;await out.request();out.route({A:'1'});sent.length=0;
  out.control({type:'sysex',data:RESET,port:'A'},0);
  assert.deepEqual(sent,[sysexBytes({data:RESET})]);assert.deepEqual(asked,[false,true,true]);
});
