import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {setPortOutput} from '../dist/modules/model.js';
import {saveRson} from '../dist/modules/rson.js';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-cables'],{cwd:root});
const html=readFileSync(root+'.test-build-cables/START-reCreator.html','utf8'),pages=[];
test.after(()=>pages.forEach(w=>w.close()));
const wired=(()=>{const song=createDemo();for(const p of ['A','B','C'])setPortOutput(song,p,'Cable');return saveRson(song);})();
function open({answer='yes',permission='prompt',store={}}={}){
  const asked=[],sent=[],out={id:'1',name:'Cable',send:d=>sent.push([...d])},access={outputs:new Map([['1',out]]),inputs:new Map()};
  const dom=new JSDOM(html,{url:'https://recreator.test/',runScripts:'dangerously',beforeParse(w){
    Object.assign(w,{TextEncoder,TextDecoder,structuredClone,requestAnimationFrame:()=>0});
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.Element.prototype.scrollIntoView=()=>{};
    Object.defineProperty(w.navigator,'requestMIDIAccess',{value:async()=>{asked.push(1);if(answer==='no')throw Error('no');return access;}});
    Object.defineProperty(w.navigator,'permissions',{value:{query:async()=>({state:permission})}});
    for(const [k,v] of Object.entries(store))w.localStorage.setItem(k,v);
  }});
  const w=dom.window,$=id=>w.document.getElementById(id),wait=()=>new Promise(done=>setTimeout(done,30));pages.push(w);
  return {w,sent,asked,wait,$,summary:()=>$('studioSummary').textContent,text:()=>$('transportMessage').textContent,
    load:async text=>{Object.defineProperty($('songFile'),'files',{configurable:true,value:[{name:'x.rson',text:async()=>text}]});await $('songFile').onchange({target:$('songFile')});await wait();}};
}

test('Opening a saved song connects its cables, without a visit to MIDI STUDIO',async()=>{
  const p=open();await p.wait();assert.equal(p.asked.length,0,'the demo needs no cables, so nothing is asked');
  await p.load(wired);assert.match(p.summary(),/BOUND/);assert.equal(p.asked.length,1);
  await p.load(wired);assert.equal(p.asked.length,1);
});
test('A song without cables does not ask, and a no is asked once and said',async()=>{
  const p=open({answer:'no'});await p.load(saveRson(createDemo()));assert.equal(p.asked.length,0);
  await p.load(wired);assert.match(p.text(),/built-in synth plays until MIDI STUDIO/);assert.equal(p.summary(),'BUILT-IN SYNTH');
  await p.load(wired);assert.equal(p.asked.length,1);
});
test('A start song with cables connects them at once',async()=>{
  const p=open({store:{'recreator.start':wired}});await p.wait();assert.match(p.summary(),/BOUND/);
});
test('A remembered yes connects, once',async()=>{
  const p=open({permission:'granted'});await p.wait();assert.equal(p.asked.length,1);await p.load(wired);assert.match(p.summary(),/BOUND/);assert.equal(p.asked.length,1);
});
test('DRUM MAPPER: typed, turned and played out on the new channel and note',async()=>{
  const p=open(),song=createDemo(),track=song.patterns[0].tracks[0];
  Object.assign(track,{name:'BDrum',port:'B',channel:14,transpose:0,events:Array.from({length:12},(_,i)=>({id:'z'+(9000+i),tick:i*96,length:24,pitch:55,velocity:90}))});setPortOutput(song,'C','Cable');
  await p.load(saveRson(song));p.$('openStudio').click();await p.wait();p.$('studioDrums').click();
  const row=p.w.document.querySelector('[data-drum="B:14:55"]'),[place,note]=row.querySelectorAll('input');
  assert.match(row.textContent,/BDrum.*B15.*G2/);assert.deepEqual([place.value,note.value],['B15','G2']);
  const type=(field,text)=>{field.value=text;field.dispatchEvent(new p.w.Event('change',{bubbles:true}));};
  type(place,'c3');assert.equal(place.value,'C3');p.sent.length=0;type(note,'36');await p.wait();
  assert.equal(note.value,'C1');assert.ok(p.sent.some(d=>d[0]===0x92&&d[1]===36&&d[2]>0),'heard at once');
  note.dispatchEvent(new p.w.WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true}));assert.equal(note.value,'C♯1');
  place.dispatchEvent(new p.w.WheelEvent('wheel',{deltaY:100,bubbles:true,cancelable:true}));assert.equal(place.value,'C2');
  const later=ms=>new Promise(done=>setTimeout(done,ms));
  p.sent.length=0;p.$('drumsDialog').dispatchEvent(new p.w.KeyboardEvent('keydown',{code:'Space',key:' ',bubbles:true,cancelable:true}));await later(150);
  assert.ok(p.sent.some(d=>d[0]===0x91&&d[1]===37),'and so when the song plays');
  p.sent.length=0;type(note,'50');await later(60);assert.deepEqual(p.sent.filter(d=>d[0]>>4===0xb),[],'a change while it plays cuts nothing off');
  await later(500);assert.ok(p.sent.some(d=>d[0]===0x91&&d[1]===50),'the next hit has the new note');assert.ok(!p.sent.some(d=>(d[0]&0xf0)===0x90&&d[2]&&d[1]===37));
  p.$('stop').click();
  type(place,'x');assert.equal(place.value,'C2');assert.match(p.$('drumsNote').textContent,/such as C1/);
  type(place,'');type(note,'');assert.deepEqual([place.value,note.value],['B15','G2']);assert.equal(p.w.document.querySelector('.changed'),null);
});
