import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-layout'],{cwd:root});
const html=readFileSync(root+'.test-build-layout/START-reCreator.html','utf8');
const open=()=>new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
  w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
  w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});

test('The top bar and the transport stand outside the panels that scroll',()=>{
  const dom=open(),d=dom.window.document;
  try{
    const stage=d.querySelector('.stage');
    for(const id of ['play','stop','cont','record','rewind','forward','leftLocator','rightLocator','cycle','drop','punch',
      'autodrop','undoTransport','keepPlayed','recordSetup','transportMessage']){
      assert.equal(d.querySelectorAll('#'+id).length,1,id);
      assert.ok(d.getElementById(id).closest('.transport-panel'),id);
    }
    assert.equal(stage.querySelector('.transport-panel,.topbar'),null);
    assert.ok(stage.querySelector('.workspace')&&stage.querySelector('#eventWindow'));
  }finally{dom.window.close();}
});
test('The pattern list shows every pattern in use, whatever number is in the field',()=>{
  const dom=open(),w=dom.window,d=w.document,$=id=>d.getElementById(id);
  const numbers=()=>[...d.querySelectorAll('#patternMenu [data-pattern] b')].map(b=>Number(b.textContent));
  try{
    $('patternOpen').click();
    const first=numbers();
    assert.ok(first.length>1);
    assert.deepEqual(first,[...first].sort((a,b)=>a-b));
    const target=[...d.querySelectorAll('#patternMenu [data-pattern]')].at(-1),number=target.querySelector('b').textContent;
    target.click();
    assert.equal($('patternMenu').hidden,true);
    assert.equal($('patternNumber').value,number);
    $('patternOpen').click();
    assert.deepEqual(numbers(),first);
  }finally{w.close();}
});
test('New pattern takes the first free number, and UNDO takes it back',()=>{
  const dom=open(),w=dom.window,d=w.document,$=id=>d.getElementById(id);
  try{
    const before=$('patternNumber').value;
    $('patternOpen').click();
    const used=[...d.querySelectorAll('#patternMenu [data-pattern] b')].map(b=>Number(b.textContent));
    const made=d.querySelector('[data-new-pattern]'),number=Number(made.dataset.newPattern);
    assert.ok(!used.includes(number));
    for(let n=1;n<number;n++)assert.ok(used.includes(n),String(n));
    made.click();
    assert.equal(Number($('patternNumber').value),number);
    $('undo').click();
    assert.equal($('patternNumber').value,before);
  }finally{w.close();}
});
