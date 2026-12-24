import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MidiOut,DRUM_CHANNEL} from '../dist/modules/midiout.js';

// A stand-in for a browser MIDI port, recording what would go down the wire.
function fakePort(id,name){
  return {id,name,sent:[],send(bytes,at){this.sent.push({bytes:[...bytes],at});}};
}
function fakeAccess(...ports){
  return {outputs:{values:()=>ports.values()},onstatechange:null};
}
function attach(out,...ports){
  out.access=fakeAccess(...ports);
  return out;
}

test('Ports are listed and selected by id',()=>{
  const out=attach(new MidiOut(),fakePort('1','Microsoft GS Wavetable Synth'),fakePort('2','loopMIDI Port'));
  assert.deepEqual(out.list().map(p=>p.name),['Microsoft GS Wavetable Synth','loopMIDI Port']);
  assert.equal(out.active,false,'nothing selected yet');
  assert.equal(out.select('2').name,'loopMIDI Port');
  assert.equal(out.active,true);
  assert.equal(out.select(''),null,'empty selection returns to the built-in synth');
  assert.equal(out.active,false);
});

test('A note becomes a program change, a note on and a note off',()=>{
  const port=fakePort('1','Synth');
  const out=attach(new MidiOut(),port);
  out.select('1');
  port.sent.length=0;
  out.play({channel:2,pitch:64,velocity:90,program:48},performance.now()+500,250);
  const kinds=port.sent.map(m=>m.bytes[0]);
  assert.deepEqual(kinds,[0xc2,0x92,0x82],'program, on, off on channel 3');
  assert.equal(port.sent[0].bytes[1],48,'the assigned GM program');
  assert.deepEqual(port.sent[1].bytes,[0x92,64,90]);
  assert.deepEqual(port.sent[2].bytes,[0x82,64,0]);
  assert.ok(port.sent[2].at>port.sent[1].at,'the note off is scheduled later');
  assert.ok(port.sent[1].at>=performance.now(),'and both are in the future');

  // the program is not resent while it is unchanged
  port.sent.length=0;
  out.play({channel:2,pitch:67,velocity:90,program:48},performance.now(),250);
  assert.deepEqual(port.sent.map(m=>m.bytes[0]),[0x92,0x82],'no repeated program change');
  out.play({channel:2,pitch:67,velocity:90,program:11},performance.now(),250);
  assert.equal(port.sent.find(m=>m.bytes[0]===0xc2).bytes[1],11,'a new program is sent');
});

test('Channel 10 never receives a program change',()=>{
  const port=fakePort('1','Synth');
  const out=attach(new MidiOut(),port);
  out.select('1');port.sent.length=0;
  out.play({channel:DRUM_CHANNEL,pitch:38,velocity:100,program:0},performance.now(),100);
  assert.ok(!port.sent.some(m=>(m.bytes[0]&0xf0)===0xc0),'no program change on the kit');
  assert.deepEqual(port.sent[0].bytes,[0x99,38,100]);
});

test('Values are clamped and all notes off covers every channel',()=>{
  const port=fakePort('1','Synth');
  const out=attach(new MidiOut(),port);
  out.select('1');port.sent.length=0;
  out.play({channel:1,pitch:999,velocity:0,program:5},performance.now(),100);
  assert.deepEqual(port.sent[1].bytes,[0x91,127,1],'pitch and velocity clamped');
  port.sent.length=0;
  out.allNotesOff();
  assert.deepEqual(port.sent[0].bytes,[0x81,127,0],'the key that was played');
  assert.equal(port.sent.length,33,'and two resets on each of sixteen channels');
  assert.ok(port.sent.slice(1).every(m=>(m.bytes[0]&0xf0)===0xb0));
});

test('Without a selected port nothing is sent',()=>{
  const port=fakePort('1','Synth');
  const out=attach(new MidiOut(),port);
  out.play({channel:1,pitch:60,velocity:90,program:0},performance.now(),100);
  assert.equal(port.sent.length,0,'the built-in synth stays in charge');
});

test('The program change is scheduled before the note it applies to',()=>{
  const port={id:'1',name:'S',sent:[],send(b,at){this.sent.push({bytes:[...b],at});}};
  const out=new MidiOut();
  out.access={outputs:{values:()=>[port].values()},onstatechange:null};
  out.select('1');port.sent.length=0;
  out.play({channel:0,pitch:60,velocity:90,program:126},performance.now()+2000,500);
  const program=port.sent.find(m=>(m.bytes[0]&0xf0)===0xc0);
  const noteOn=port.sent.find(m=>(m.bytes[0]&0xf0)===0x90);
  assert.ok(program.at<noteOn.at,'program arrives first');
  assert.equal(program.bytes[1],126,'and carries Applause');
});

test('A key struck again and again is always let go before the next stroke',()=>{
  const port=fakePort('1','Synth'),out=attach(new MidiOut(),port);out.select('1');port.sent.length=0;
  // Sixteenths at 104 BPM, end to end: the sums round differently for each.
  const step=60/104/4,start=performance.now()/1000+1;
  for(let i=0;i<256;i++)out.play({channel:0,pitch:48,velocity:90,sendProgram:false},(start+i*step)*1000,((i+1)*step-i*step)*1000);
  const on=port.sent.filter(m=>m.bytes[0]===0x90),off=port.sent.filter(m=>m.bytes[0]===0x80);
  for(let i=1;i<on.length;i++){const gap=on[i].at-off[i-1].at;assert.ok(gap>2&&gap<4,`stroke ${i}: ${gap}`);}
});
