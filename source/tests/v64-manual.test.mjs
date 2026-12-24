import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {clearTrack,createPattern,trackOf,setPortOutput,portRouting,compile} from '../dist/modules/model.js';
import {MidiOut} from '../dist/modules/midiout.js';

test('A cleared track keeps nothing of its old settings',()=>{
  const song=createDemo(),pattern=song.patterns[0],track=trackOf(pattern,3);
  Object.assign(track,{hidden:true,quantize:48,delay:96,compress:0,lowest:60,highest:61,port:'C',loop:4});
  clearTrack(song,pattern,3);
  track.events=[{id:'new',pitch:40,tick:0,length:48,velocity:100}];
  for(const e of song.arrangement)e.muted=[];
  const heard=compile(song,{scope:'pattern',patternId:pattern.id}).notes.filter(n=>n.trackId===3);
  assert.deepEqual(heard.map(n=>[n.pitch,n.velocity,n.tick,n.port]),[[40,100,0,'A']]);
  assert.equal(createPattern(5).tracks[0].channel,track.channel);
});

test('Each port keeps its own device; the rest have none',()=>{
  const song=createDemo();
  assert.equal(portRouting(song,['X','Y']),null,'nothing connected: the built-in synth');
  setPortOutput(song,'B','Y');
  assert.equal(portRouting(song,['X']),null,'the wanted device is not there');
  assert.deepEqual(portRouting(song,['X','Y']),{B:'Y'});
});

test('Notes reach the device of their port, and programs are remembered per device',()=>{
  const make=id=>({id,name:id,sent:[],send(b){this.sent.push([...b]);}});
  const x=make('x'),y=make('y'),out=new MidiOut();
  out.access={outputs:{values:()=>[x,y].values()}};
  assert.equal(out.route({A:'x',B:'y'}),true);
  assert.ok(x.sent.length&&y.sent.length,'what an earlier page left sounding is ended');x.sent.length=y.sent.length=0;
  const note={channel:0,pitch:60,velocity:100,program:5};
  out.play({...note,port:'A'},0,100);
  out.play({...note,port:'B'},0,100);
  assert.deepEqual(x.sent.map(b=>b[0]),[0xc0,0x90,0x80]);
  assert.deepEqual(y.sent.map(b=>b[0]),[0xc0,0x90,0x80],'the second synth is told its program too');
  x.sent.length=y.sent.length=0;
  out.allNotesOff();
  assert.deepEqual([x.sent.length,y.sent.length],[33,33],'STOP reaches both');
  assert.equal(out.route(null),false);
});

// The transport, driven through the page with a stand-in audio clock.
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-transport'],{cwd:root});
const html=readFileSync(root+'.test-build-transport/START-reCreator.html','utf8');
function app(){
  let clock=0,tickFrame=()=>{};
  const param=()=>({value:0,setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}});
  const node=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:['connect','disconnect','start','stop'].includes(k)?()=>{}:(t[k]=param()),set:(t,k,v)=>(t[k]=v,true)});
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=f=>{tickFrame=f;return 0;};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.AudioContext=class{state='running';sampleRate=100;get currentTime(){return clock;}
      createGain(){return node();}createOscillator(){return node();}createBiquadFilter(){return node();}
      createDynamicsCompressor(){return node();}createBufferSource(){return node();}
      createBuffer(){return {getChannelData:()=>new Float32Array(100)};}};
  }});
  const $=s=>dom.window.document.querySelector(s);let now=0;
  const bar=()=>{tickFrame(now+=1000);return parseInt($('#position').value);};
  return {$,d:dom.window.document,bar,wait:s=>{clock+=s;},settle:()=>new Promise(r=>setTimeout(r,5)),close:()=>{$('#stop').click();dom.window.close();}};
}
test('One key plays and pauses, STOP goes back to where play began, and then to 1 1 1 1',async()=>{
  const a=app();
  try{
    a.$('#play').click();await a.settle();a.wait(5);
    const at=a.bar();assert.ok(at>1,'it is playing');
    assert.equal(a.$('#play').getAttribute('aria-label'),'Pause','it shows what comes next');
    a.$('#play').click();a.wait(5);assert.equal(a.bar(),at,'a pause stays');
    assert.equal(a.$('#play').getAttribute('aria-label'),'Play');
    a.$('#play').click();await a.settle();a.wait(.1);assert.ok(a.bar()>=at,'and goes on from there');
    a.$('#stop').click();assert.equal(a.bar(),1,'STOP while stopped returns to bar 1');
  }finally{a.close();}
});
test('Play begins at the selected Arrange entry, and STOP goes back to it',async()=>{
  const a=app();
  try{
    a.$('#arrangeCatch').click();                 // keep the selection still
    const row=[...a.d.querySelectorAll('.arr-row')].find(r=>Number(r.querySelector('.arr-bar').textContent)>1);
    const want=Number(row.querySelector('.arr-bar').textContent);
    row.click();
    a.$('#play').click();await a.settle();assert.equal(a.bar(),want);
    a.wait(6);assert.ok(a.bar()>want);
    a.$('#stop').click();assert.equal(a.bar(),want,'STOP goes back there');
    a.$('#play').click();await a.settle();assert.equal(a.bar(),want);
  }finally{a.close();}
});
