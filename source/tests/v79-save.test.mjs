import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson} from '../dist/modules/rson.js';

test('Locators never stop a song from being saved',()=>{
  const song=createDemo();
  for(const [l,r,want] of [[0,null,[0,undefined]],[undefined,undefined,[undefined,undefined]],[768,768,[undefined,undefined]],[0,768,[0,768]],[1.5,768,[undefined,768]]]){
    const {session}=openRson(saveRson(song,{localMutes:{},leftLocator:l,rightLocator:r}));
    assert.deepEqual([session.leftLocator,session.rightLocator],want);
  }
});
test('A refusal says where the fault is',()=>{
  const song=createDemo();song.patterns[0].tracks[1].events[0].tick=-4;
  assert.throws(()=>saveRson(song),/pattern 1, track 2/);
});
test('A .SON can be opened and saved straight away',async()=>{
  const output=fileURLToPath(new URL('./.test-build-v79',import.meta.url));
  execFileSync('python3',[fileURLToPath(new URL('../scripts/package-local.py',import.meta.url)),output]);
  const dom=new JSDOM(readFileSync(output+'/START-reCreator.html','utf8'),{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.requestAnimationFrame=()=>0;
    w.HTMLElement.prototype.scrollIntoView=()=>{};w.URL.createObjectURL=()=>'blob:x';w.URL.revokeObjectURL=()=>{};
    w.HTMLAnchorElement.prototype.click=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const {window:w}=dom,$=id=>w.document.getElementById(id);
  try{
    $('midiOut').click();
    const bytes=new Uint8Array(readFileSync(new URL('./CYBER.SON',import.meta.url))),input=$('sonFile');
    Object.defineProperty(input,'files',{value:[{name:'CYBER.SON',size:bytes.length,arrayBuffer:async()=>w.Uint8Array.from(bytes).buffer}]});
    input.dispatchEvent(new w.Event('change',{bubbles:true}));
    for(let i=0;i<40&&!$('sonDialog').open;i++)await new Promise(r=>setTimeout(r,50));
    $('sonOpen').click();$('saveRson').click();
    assert.equal($('transportMessage').textContent,'RSON project saved.');
  }finally{await new Promise(r=>setTimeout(r,30));w.close();}
});
