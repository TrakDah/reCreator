import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-steady'],{cwd:root});
const html=readFileSync(root+'.test-build-steady/START-reCreator.html','utf8');
const settle=()=>new Promise(r=>setTimeout(r,5));

test('Counters and position fields keep one width whatever they show',async()=>{
  let clock=0,frame=()=>{},now=0;
  const param=()=>({value:0,setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){}});
  const node=()=>new Proxy({},{get:(t,k)=>k in t?t[k]:['connect','disconnect','start','stop'].includes(k)?()=>{}:(t[k]=param()),set:(t,k,v)=>(t[k]=v,true)});
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=f=>{frame=f;return 0;};w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.AudioContext=class{state='running';sampleRate=100;get currentTime(){return clock;}
      createGain(){return node();}createOscillator(){return node();}createBiquadFilter(){return node();}
      createDynamicsCompressor(){return node();}createBufferSource(){return node();}
      createBuffer(){return {getChannelData:()=>new Float32Array(100)};}};
  }});
  const w=dom.window,$=s=>w.document.querySelector(s);
  try{
    // The running clock, from before bar 1 onwards.
    $('.arr-row').click();
    const entry=$('#patPosition');
    entry.value='-1 1 1 1';entry.dispatchEvent(new w.Event('change',{bubbles:true}));
    $('.arr-row').click();$('#play').click();await settle();
    const clocks=new Set(),times=new Set();
    for(let i=0;i<120;i++){clock+=.0937;frame(now+=100);clocks.add($('#position').value);times.add($('#smpte').value);}
    assert.ok(clocks.size>60&&times.size>60,'the counters are running');
    assert.ok([...times].some(t=>t.startsWith('-'))&&[...times].some(t=>!t.startsWith('-')),'across bar 1');
    assert.deepEqual([...new Set([...clocks].map(t=>t.length))].length,1,'the bar counter');
    assert.deepEqual([...new Set([...times].map(t=>t.length))].length,1,'the time');
    for(const t of times)assert.match(t,/^[-\u00a0]\d\d\u00a0\d\d\.\d{3}\u00a0$/);
    $('#stop').click();
    // The Arrange position box keeps its width and still reads as typed.
    const widths=new Set();
    for(const at of ['0 1 1 1','2 1 1 1','9 3 4 48','12 2 1 7','120 1 3 40']){
      entry.value=at;entry.dispatchEvent(new w.Event('change',{bubbles:true}));
      widths.add(entry.value.length);
      assert.equal(entry.value.trim().split(/\s+/).join(' '),at);
    }
    assert.equal(widths.size,1);
  }finally{$('#stop').click();w.close();}
});
