import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Recorder} from '../dist/modules/recorder.js';
import {MidiIn,ALL_INPUTS,pianoStep} from '../dist/modules/midiin.js';
import {AudioEngine} from '../dist/modules/audio.js';
import {createDemo} from '../dist/modules/demo.js';
import {barTicks} from '../dist/modules/model.js';

const old=(...ticks)=>ticks.map((tick,i)=>({id:`old-${i}`,tick,length:20,pitch:40+i,velocity:90}));
const play=(r,at,pitch=60,length=30)=>{r.noteOn(pitch,at,pitch,100);r.noteOff(pitch,at+length);};
const shape=(r,at=1e6)=>r.contents(at).events.map(e=>[e.tick,e.pitch]);

test('RECORD replaces the track, Record-Merge adds to it',()=>{
  for(const [clear,want] of [[true,[[100,60]]],[false,[[0,40],[100,60],[500,41]]]]){
    const r=new Recorder({events:old(0,500),clear});r.dropIn(0);
    play(r,100.4);r.finish(900);
    assert.deepEqual(shape(r),want);
  }
});
test('A first note just ahead of the beat is moved onto it, and earlier ones are counted',()=>{
  const r=new Recorder({});r.dropIn(0);
  play(r,-60,50);play(r,-9,60,40);r.finish(100);
  assert.deepEqual(r.contents(100).events.map(e=>[e.tick,e.length,e.pitch]),[[0,40,60]]);
  assert.equal(r.early,1);
  const off=new Recorder({push:false});off.dropIn(0);play(off,-9);assert.equal(off.count,0);
});
test('Keys still down when the recording ends finish with it',()=>{
  const r=new Recorder({});r.dropIn(0);r.noteOn(1,50,60,99);r.finish(150);
  assert.equal(r.contents(150).events[0].length,100);
});
test('DROP with PUNCH clears only the stretch it covers, and cuts a note ringing into it',()=>{
  const events=[...old(0,100,300),{id:'long',tick:80,length:200,pitch:70,velocity:80}];
  const r=new Recorder({events,punch:true});
  r.dropIn(90);assert.deepEqual(shape(r,95),[[0,40],[80,70]],'silent from the drop-in onwards');
  play(r,120);r.dropOut(200);
  assert.deepEqual(shape(r),[[0,40],[80,70],[120,60],[300,42]]);
  assert.equal(r.contents(1000).events[1].length,10);
  play(r,250);assert.equal(r.count,1,'out of record again');
});
test('DROP without PUNCH adds and erases nothing',()=>{
  const r=new Recorder({events:old(0,100,300)});r.dropIn(50);play(r,120);r.dropOut(200);
  assert.deepEqual(shape(r),[[0,40],[100,41],[120,60],[300,42]]);
});
test('AUTODROP records only between the locators, and an early STOP spares the rest',()=>{
  const at=stop=>{const r=new Recorder({events:old(0,200,350,500),punch:true,window:{from:192,to:384}});
    r.dropIn(-192);play(r,100,50);play(r,185,60);play(r,300,61,200);play(r,390,62);r.finish(stop);return r;};
  const full=at(450);
  assert.deepEqual(shape(full),[[0,40],[192,60],[300,61],[500,43]]);
  assert.equal(full.contents(450).events[2].length,84,'a held note ends at the right locator');
  const early=new Recorder({events:old(0,200,350),punch:true,window:{from:192,to:384}});
  early.dropIn(0);early.finish(250);assert.deepEqual(shape(early),[[0,40],[350,42]]);
  const never=new Recorder({events:old(0,200,350),punch:true,window:{from:192,to:384}});
  never.dropIn(0);never.finish(100);assert.deepEqual(shape(never),[[0,40],[200,41],[350,42]]);
});
test('Cycle overdub layers each time round, and UNDO peels off the latest',()=>{
  const r=new Recorder({clear:true,cycle:{start:0,end:400}});r.dropIn(0);
  play(r,100,60);play(r,500,61);play(r,950,62);
  assert.deepEqual(shape(r,1000),[[100,60],[100,61],[150,62]]);
  r.undoLayer();assert.deepEqual(shape(r,1000),[[100,60],[100,61]]);
  r.undoLayer();assert.deepEqual(shape(r,1000),[[100,60]]);
  play(r,1190,63);
  assert.deepEqual(shape(r,1250),[[0,63],[100,60]],'just before the turn belongs to the next first beat');
});
test('Cycle replace: playing takes over from the first note, silence keeps the last take',()=>{
  const r=new Recorder({events:old(10),overdub:false,cycle:{start:0,end:400}});r.dropIn(0);
  play(r,50,60);play(r,300,61);
  assert.deepEqual(shape(r,900),[[10,40],[50,60],[300,61]],'a silent pass changes nothing');
  play(r,1000,62);
  assert.deepEqual(shape(r,1100),[[10,40],[50,60],[200,62]]);
  r.undoLayer();assert.deepEqual(shape(r,1100),[[10,40],[50,60],[300,61]]);
  const stop=new Recorder({overdub:false,cycle:{start:0,end:400}});stop.dropIn(0);
  play(stop,50,60);play(stop,300,61);play(stop,500,62);stop.finish(600);
  assert.deepEqual(shape(stop),[[50,60],[100,62],[300,61]],'STOP spares what the new take had not reached');
});
test('PUNCH in a cycle erases the old notes once, also across the turn',()=>{
  const r=new Recorder({events:old(10,150,350),punch:true,cycle:{start:0,end:400}});
  r.dropIn(300);assert.deepEqual(shape(r,310),[[10,40],[150,41]]);
  assert.deepEqual(shape(r,450),[],'silent until DROP says where it ends');
  play(r,320);r.dropOut(500);assert.deepEqual(shape(r,500),[[150,41],[320,60]]);
  r.dropIn(710);play(r,730,64);r.dropOut(760);
  assert.deepEqual(shape(r,800),[[150,41],[320,60],[330,64]],'the second pass adds');
});
test('Controllers are recorded beside the notes',()=>{
  const r=new Recorder({});r.dropIn(0);r.control(40,{type:'control',data1:1,data2:99});r.control(-10,{type:'bend',data1:0,data2:70});
  const {controls}=r.contents(100);
  assert.deepEqual(controls.map(({id,...c})=>c),[{tick:40,type:'control',data1:1,data2:99}]);
});

test('MIDI input leaves out the cables reCreator plays into, and drops clock',()=>{
  const input=name=>{const t=new EventTarget();return Object.assign(t,{id:name,name});};
  const a=input('Keys'),b=input('loopMIDI Port'),access={inputs:new Map([['a',a],['b',b]])};
  const m=new MidiIn(),notes=[],others=[];m.onnote=n=>notes.push([n.on,n.pitch,n.at]);m.oncontrol=c=>others.push([c.type,c.data1,c.data2]);
  assert.deepEqual(m.listen(access,ALL_INPUTS,new Set(['loopMIDI Port'])),['Keys']);
  const send=(to,...data)=>{const e=new Event('midimessage');Object.defineProperty(e,'timeStamp',{value:123});e.data=data;to.dispatchEvent(e);};
  send(b,0x90,60,1);send(a,0x90,60,99);send(a,0x90,60,0);send(a,0x82,61,5);send(a,0xf8);send(a,0xb0,123,0);send(a,0xb3,1,7);send(a,0xc0,5);
  assert.deepEqual(notes,[[true,60,123],[false,60,123],[false,61,123]]);
  assert.deepEqual(others,[['control',1,7],['program',5,0]]);
  assert.deepEqual(m.listen(access,'loopMIDI Port',new Set(['loopMIDI Port'])),[]);
  send(a,0x90,60,99);assert.equal(notes.length,3,'no longer listening');
  assert.deepEqual([pianoStep('KeyA'),pianoStep('KeyW'),pianoStep('KeyQ')],[0,1,null]);
});

// The engine side, on a clock the test moves by hand.
function rig(){
  const sent=[],clicks=[],song=createDemo();let clock=100;
  const e=new AudioEngine();e.setSink({play:(n,at)=>sent.push([n.tick,n.pitch,at]),allNotesOff(){}});
  e.now=()=>clock;e.keepAwake=()=>{};e.ticker={start(){},stop(){}};e.metronome=(accent,at)=>clicks.push([accent,Math.round((at-100)*1000)]);
  song.bpm=120;
  return {e,song,sent,clicks,to(s){while(clock<100+s-1e-9){clock+=.025;e.schedule();}}};
}
test('A count-in clicks from before the song, and the song follows on time',async()=>{
  const {e,song,sent,clicks,to}=rig(),bar=barTicks(song);
  e.preroll=-bar;e.position=-bar;await e.play(song);to(2);
  const beat=500;
  assert.deepEqual(clicks.slice(0,4),[[true,200],[false,200+beat],[false,200+2*beat],[true,200+3*beat]]);
  assert.equal(Math.round((sent[0][2]-100000)-sent[0][0]*60000/120/192),200+3*beat);
  assert.equal(Math.round(e.tickAt(100200)),-bar);
});
test('A refresh during a cycle neither repeats nor drops a note',async()=>{
  const run=async busy=>{
    const {e,song,sent,to}=rig();e.loop=true;
    const options={cycleStart:0,cycleEnd:barTicks(song)*2};
    await e.play(song,options);
    for(let s=.05;s<9;s+=.05){to(s);if(busy)e.refresh(song,options);}
    return sent.map(([t,p,at])=>[t,p,Math.round(at)]);
  };
  const quiet=await run(false),busy=await run(true);
  assert.ok(quiet.length>20);assert.deepEqual(busy,quiet);
});
