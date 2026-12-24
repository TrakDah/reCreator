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
  const asked=[],out={id:'1',name:'Cable',send(){}},access={outputs:new Map([['1',out]]),inputs:new Map()};
  const dom=new JSDOM(html,{url:'https://recreator.test/',runScripts:'dangerously',beforeParse(w){
    Object.assign(w,{TextEncoder,TextDecoder,structuredClone,requestAnimationFrame:()=>0});
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};w.Element.prototype.scrollIntoView=()=>{};
    Object.defineProperty(w.navigator,'requestMIDIAccess',{value:async()=>{asked.push(1);if(answer==='no')throw Error('no');return access;}});
    Object.defineProperty(w.navigator,'permissions',{value:{query:async()=>({state:permission})}});
    for(const [k,v] of Object.entries(store))w.localStorage.setItem(k,v);
  }});
  const w=dom.window,$=id=>w.document.getElementById(id),wait=()=>new Promise(done=>setTimeout(done,30));pages.push(w);
  return {asked,wait,$,summary:()=>$('studioSummary').textContent,text:()=>$('transportMessage').textContent,
    load:async text=>{Object.defineProperty($('rsonFile'),'files',{configurable:true,value:[{name:'x.rson',text:async()=>text}]});await $('rsonFile').onchange({target:$('rsonFile')});await wait();}};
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
