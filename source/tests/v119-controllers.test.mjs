import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {readController,setControllerName,controllerName,repatchChannel} from '../dist/modules/model.js';
import {saveRson,openRson} from '../dist/modules/rson.js';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-controllers'],{cwd:root});
const html=readFileSync(root+'.test-build-controllers/START-reCreator.html','utf8');

test('A number and a name are read together, and the name goes with the channel',()=>{
  assert.deepEqual(readController('113 Arnefilter'),{number:113,name:'Arnefilter'});
  assert.deepEqual(readController('74'),{number:74,name:''});
  for(const bad of ['128 x','Arnefilter','','1134'])assert.equal(readController(bad),null,bad);
  const song=createDemo();
  setControllerName(song,'A',0,113,'Arnefilter');
  assert.equal(controllerName(song,'A',0,113),'Arnefilter');assert.equal(controllerName(song,'A',1,113),'');
  const back=openRson(saveRson(song)).song;assert.equal(controllerName(back,'A',0,113),'Arnefilter');
  repatchChannel(song,'A',0,'C');assert.equal(controllerName(song,'C',0,113),'Arnefilter');assert.equal(controllerName(song,'A',0,113),'');
  setControllerName(song,'C',0,113,'');assert.equal(song.controllers,undefined);
  song.controllers={'A:0':{200:'x'}};assert.throws(()=>openRson(saveRson(song)));
});
test('Other controller takes 113 Arnefilter, and every list calls it that',()=>{
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);
  try{
    const pick=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
    const options=id=>[...$(id).options].map(o=>o.textContent),row=()=>d.querySelector('[data-control]');
    pick('addControl','other');$('lineValue').value='113 Arne<b>';$('lineGo').click();
    assert.deepEqual([...row().cells].slice(5).map(c=>c.textContent),['CONTROL','1','113','64','Arne<b>']);
    assert.equal(options('addControl')[1],'Arne<b>');
    $('undo').click();assert.equal(row(),null);assert.ok(!options('addControl').includes('Arne<b>'),'one UNDO for both');
    pick('addControl','other');$('lineValue').value='113 Arnefilter';$('lineGo').click();
    pick('addControl','control:113:64');assert.equal(d.querySelectorAll('[data-control]').length,2);
    $('menuMixer')?.click();
    // Typed over in the list. The one who empties it gets the usual name back.
    const type=text=>{row().cells[9].click();if(!row().cells[9].querySelector('input'))row().cells[9].click();
      const input=row().cells[9].querySelector('input');input.value=text;input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));};
    type('Resonans');assert.deepEqual([...d.querySelectorAll('[data-control]')].map(r=>r.cells[9].textContent),['Resonans','Resonans']);
    $('eventFilter').click();assert.match(d.querySelector('.ask-menu').textContent,/Resonans/);$('eventFilter').click();
    d.querySelector('[data-track="2"]').click();assert.ok(!options('addControl').includes('Resonans'),'another channel is another synth');
    d.querySelector('[data-track="1"]').click();assert.ok(options('addControl').includes('Resonans'));
    type('');assert.equal(row().cells[9].textContent,'Controller 113');
  }finally{w.close();}
});
