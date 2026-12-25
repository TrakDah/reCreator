import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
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
  const song=createDemo();song.patterns[0].tracks[1].events[0].tick=-4.5;
  assert.throws(()=>saveRson(song),/pattern 1, track 2/);
});
test('A .SON can be opened and saved straight away',{skip:!existsSync(new URL('./TEST.SON',import.meta.url))},async()=>{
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
    const bytes=new Uint8Array(readFileSync(new URL('./TEST.SON',import.meta.url))),input=$('songFile');
    Object.defineProperty(input,'files',{value:[{name:'TEST.SON',size:bytes.length,arrayBuffer:async()=>w.Uint8Array.from(bytes).buffer}]});
    input.dispatchEvent(new w.Event('change',{bubbles:true}));
    for(let i=0;i<40&&!$('sonDialog').open;i++)await new Promise(r=>setTimeout(r,50));
    $('sonOpen').click();$('saveRson').click();
    const said=()=>$('transportMessage').textContent,wait=()=>new Promise(r=>setTimeout(r,20));
    await wait();assert.equal(said(),'Saved as TEST.rson among your downloads.');
    // With file dialogs: ask once, then go on writing to the same file.
    const written=[],asked=[];
    const file=name=>({name,createWritable:async()=>({write:async t=>written.push([name,t.length]),close:async()=>{}})});
    let answer=()=>file('Mine.rson');
    w.showSaveFilePicker=async o=>{asked.push(o.suggestedName);return answer();};
    $('saveRson').click();await wait();assert.match(said(),/^Saved in Mine\.rson at \d\d:\d\d:\d\d\.$/);
    $('saveRson').click();await wait();assert.deepEqual([asked.length,written.length],[1,2]);
    const key=more=>w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true,...more}));
    key();await wait();assert.equal(asked.length,1);
    $('saveAs').click();await wait();assert.deepEqual(asked,['TEST.rson','Mine.rson']);
    answer=()=>{throw Object.assign(Error('x'),{name:'AbortError'});};
    key({shiftKey:true});await wait();assert.equal(said(),'Not saved.');
    // UNDO of an edit made before saving keeps the file.
    $('selectAll').click();$('eventRows').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));key();await wait();$('undo').click();key();await wait();assert.equal(asked.length,3);
    // Another song never lands in that file, also by way of UNDO.
    $('undo').click();key();await wait();assert.equal(said(),'Not saved.');assert.equal(asked.length,4);
    const count=written.length;$('newSong').dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.startsWith('Open the demo')).click();key();await wait();assert.equal(written.length,count);
    delete w.showSaveFilePicker;
  }finally{await new Promise(r=>setTimeout(r,30));w.close();}
});
