import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MidiOut} from '../dist/modules/midiout.js';
import {AudioEngine} from '../dist/modules/audio.js';

test('A loopback cable reports how many notes came through, and how evenly',()=>{
  const out=new MidiOut(),target=()=>new EventTarget();
  const inputs=[Object.assign(target(),{id:'i',name:'loop B'})];
  const mk=name=>({id:name,name,sent:[],send(b,at){this.sent.push([b,at]);}});
  const a=mk('synth'),b=mk('loop B');
  out.access={outputs:{values:()=>[a,b].values()},inputs:{values:()=>inputs.values()}};
  out.route({A:'synth',B:'loop B'});
  const start=performance.now()+100;
  for(let i=0;i<5;i++)out.play({port:'B',channel:14,pitch:40+i,velocity:90,sendProgram:false},start+i*100,50);
  out.play({port:'A',channel:0,pitch:60,velocity:90,sendProgram:false},start,50);
  [2,2,2,2,12].forEach((late,i)=>{
    const e=new Event('midimessage');Object.defineProperty(e,'timeStamp',{value:start+i*100+late});
    e.data=[0x9e,40+i,90];inputs[0].dispatchEvent(e);
  });
  const f=out.flow('B');
  assert.deepEqual([f.sent,f.back],[5,5]);
  assert.ok(Math.abs(f.delay-2)<1e-6&&Math.abs(f.uneven-10)<1e-6);
  assert.deepEqual([out.flow('A').sent,out.flow('A').measured],[1,false],'a synth is not measured');
  assert.equal(out.flow('C').sent,0);
});

test('Playing MIDI goes on when there is no sound device to stay awake with',async()=>{
  const e=new AudioEngine();e.setSink({play(){},allNotesOff(){}});
  await e.keepAwake();
  assert.equal(e.hum.stop,undefined);
  e.letSleep();assert.equal(e.hum,null);
});
