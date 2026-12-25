import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-wheel'],{cwd:root});
const html=readFileSync(root+'.test-build-wheel/START-reCreator.html','utf8');
function app(run){
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const w=dom.window,$=id=>w.document.getElementById(id);
  const wheel=(el,deltaY,more={})=>{const e=new w.WheelEvent('wheel',{deltaY,bubbles:true,cancelable:true,...more});el.dispatchEvent(e);return e.defaultPrevented;};
  try{run({w,$,wheel});}finally{w.close();}
}
test('The wheel leaves a field alone until it has been clicked',()=>app(({$,wheel})=>{
  for(const id of ['patternNumber','trackNumber','transpose','velocityOffset','trackQuantize','trackDelay']){
    const before=$(id).value;
    assert.equal(wheel($(id),-100),false,id);
    assert.equal($(id).value,before,id);
  }
}));
test('Up raises, down lowers, limits hold, and one turn is one UNDO',()=>app(({$,wheel})=>{
  for(const [id,up3] of [['transpose','3'],['velocityOffset','3'],['trackDelay','1/256']]){
    const before=$(id).value;$(id).focus();
    for(let i=0;i<3;i++)assert.equal(wheel($(id),-100),true);
    assert.equal($(id).value,up3,id);
    $(id).blur();$('undo').click();
    assert.equal($(id).value,before,id);
  }
  $('transpose').focus();wheel($('transpose'),-90000);assert.equal($('transpose').value,'127');
  wheel($('transpose'),100);assert.equal($('transpose').value,'126');
  $('trackQuantize').focus();wheel($('trackQuantize'),-600);assert.equal($('trackQuantize').value,'48');
  wheel($('trackQuantize'),900000);assert.equal($('trackQuantize').value,'1');
}));
test('A touchpad adds up its small pieces',()=>app(({$,wheel})=>{
  $('transpose').focus();
  for(let i=0;i<8;i++)wheel($('transpose'),-10);
  assert.equal($('transpose').value,'2');
}));
test('PATTERN and TRACK step through what is there',()=>app(({w,$,wheel})=>{
  $('trackNumber').focus();wheel($('trackNumber'),-100);assert.equal($('trackNumber').value,'02');
  wheel($('trackNumber'),900);assert.equal($('trackNumber').value,'01');
  $('patternOpen').click();
  const all=[...w.document.querySelectorAll('#patternMenu [data-pattern] b')].map(b=>b.textContent);
  $('patternNumber').focus();
  wheel($('patternNumber'),90000);assert.equal($('patternNumber').value,all[0]);
  for(const number of all.slice(1)){wheel($('patternNumber'),-100);assert.equal($('patternNumber').value,number);}
  wheel($('patternNumber'),-100);assert.equal($('patternNumber').value,all.at(-1));
}));
test('CHANNEL of the selected track follows the wheel while it is open',()=>app(({w,$,wheel})=>{
  const cell=()=>w.document.querySelector('.track-row.selected [data-edit-channel]');
  const before=Number(cell().textContent);
  cell().click();
  for(let i=1;i<=3;i++){wheel(cell().querySelector('input'),-100);assert.equal(cell().querySelector('input').value,`A${before+i}`);}
  cell().querySelector('input').blur();
  assert.equal(Number(cell().textContent),before+3);
  $('undo').click();
  assert.equal(Number(cell().textContent),before);
  // On past 16 comes the next port, up to F16, and one UNDO takes the whole turn back.
  cell().click();const value=()=>cell().querySelector('input').value;
  for(let i=before;i<16;i++)wheel(cell().querySelector('input'),-100);
  assert.equal(value(),'A16');wheel(cell().querySelector('input'),-100);assert.equal(value(),'B1');
  wheel(cell().querySelector('input'),100);assert.equal(value(),'A16');
  wheel(cell().querySelector('input'),-90000);assert.equal(value(),'F16');
  cell().querySelector('input').blur();$('undo').click();
  assert.equal(Number(cell().textContent),before);assert.equal(w.document.querySelector('.track-row.selected [data-edit-port]').textContent,'A');
}));
