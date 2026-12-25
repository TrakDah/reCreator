import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-step'],{cwd:root});
const html=readFileSync(root+'.test-build-step/START-reCreator.html','utf8');
async function app(run){
  const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,$=id=>w.document.getElementById(id);
  const key=(type,code,more={})=>w.document.body.dispatchEvent(new w.KeyboardEvent(type,{code,key:code,bubbles:true,cancelable:true,...more}));
  const down=code=>key('keydown',code),up=code=>key('keyup',code),hit=code=>{down(code);up(code);};
  // Place, pitch and length of every row in the list.
  const rows=()=>[...$('eventRows').querySelectorAll('tr[data-note]')].map(r=>[...r.cells].slice(1).filter((_,i)=>[0,1,2,6,8].includes(i)).map(c=>c.textContent.trim()).join(' '));
  try{
    w.document.querySelector('[data-track="9"]').click();
    $('keysPiano').click();key('keydown','KeyK',{shiftKey:true});
    assert.equal($('stepInput').getAttribute('aria-pressed'),'true');
    await run({w,$,down,up,hit,rows});
  }finally{await new Promise(done=>setTimeout(done,40));w.close();}
}

test('Notes, a chord, a rest and a long note go in step by step',()=>app(({hit,down,up,rows,$})=>{
  hit('KeyA');
  down('KeyA');down('KeyD');up('KeyA');down('KeyG');up('KeyD');up('KeyG');
  hit('Tab');
  down('KeyS');hit('Tab');hit('Tab');up('KeyS');
  hit('KeyF');
  assert.deepEqual(rows(),['1 1 1 C3 0 47','1 1 2 C3 0 47','1 1 2 E3 0 47','1 1 2 G3 0 47','1 1 4 D3 2 47','1 2 3 F3 0 47']);
  $('stepInput').click();hit('KeyA');
  assert.equal(rows().length,6,'off again');
}));

test('The place follows Backspace, UNDO and REDO',()=>app(({hit,down,up,rows,$})=>{
  hit('KeyA');hit('Tab');down('KeyS');down('KeyD');up('KeyS');up('KeyD');
  assert.equal(rows().length,3);
  $('undo').click();assert.deepEqual(rows(),['1 1 1 C3 0 47'],'a chord is one UNDO');
  $('redo').click();assert.equal(rows().length,3);
  hit('KeyF');assert.equal(rows().at(-1),'1 1 4 F3 0 47','after the chord that came back');
  hit('Backspace');hit('Backspace');hit('Backspace');hit('KeyG');
  assert.deepEqual(rows(),['1 1 1 C3 0 47','1 1 2 G3 0 47'],'over the rest as well');
}));

test('A clicked note is the place, the grid is the step, and a new track begins at its start',()=>app(({w,$,hit,rows})=>{
  hit('KeyA');hit('KeyA');hit('KeyA');
  $('eventRows').querySelectorAll('tr')[1].cells[5].click();
  hit('KeyA');assert.equal(rows().length,3,'the same note is not doubled');
  $('grid').value='96';$('grid').dispatchEvent(new w.Event('change',{bubbles:true}));
  hit('KeyD');hit('KeyD');
  assert.deepEqual(rows().filter(r=>/E3/.test(r)),['1 1 3 E3 1 47','1 2 1 E3 1 47']);
  w.document.querySelector('[data-track="10"]').click();hit('KeyA');
  assert.deepEqual(rows(),['1 1 1 C3 1 47']);
}));
