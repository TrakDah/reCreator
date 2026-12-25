import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {editEvent} from '../dist/modules/event-editor.js';
import {inspectSon} from '../dist/modules/son.js';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-editor'],{cwd:root});
const html=readFileSync(root+'.test-build-editor/START-reCreator.html','utf8');
function app(){
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
  }});
  const w=dom.window,d=w.document,$=s=>d.querySelector(s);
  $('#midiOut').click();
  return {w,d,$,
    press:el=>el.dispatchEvent(new w.Event('pointerdown',{bubbles:true})),
    key:(key,el=d.body)=>el.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true})),
    notes:()=>d.querySelectorAll('#eventRows [data-note]').length};
}

test('Delete removes the selected note in the editor, and clears the track only from the track list',()=>{
  const a=app(),before=a.notes();
  a.press(a.$('#eventRows [data-note]'));a.$('#eventRows [data-note] td:nth-child(6)').click();
  a.key('Delete');
  assert.equal(a.notes(),before-1);
  a.key('o');
  assert.equal(a.$('#soloTrack').getAttribute('aria-pressed'),'true','O solos from the editor too');
  a.press(a.$('.track-row'));a.key('Delete');
  assert.equal(a.notes(),0);
  a.w.close();
});

test('Without a selected note, Delete in the editor leaves the track alone',()=>{
  const a=app(),before=a.notes();
  a.press(a.$('#eventRows [data-note]'));a.$('#eventRows [data-note] td:nth-child(6)').click();
  a.key('Delete');a.key('Delete');
  assert.ok(a.notes()>=before-2);assert.ok(a.notes()>0);
  a.w.close();
});

test('Notes can be shorter than 1/32, down to one tick with SNAP off',()=>{
  const n={tick:100,length:10};
  assert.equal(editEvent(n,-9999,'resize',768,3072,1).length,1);
  assert.equal(editEvent(n,0,'resize',768,3072,1).length,10);
  const a=app();
  const row=()=>a.$('#eventRows [data-note]');
  row().querySelector('td:nth-child(6)').click();
  row().querySelector('[data-edit]:nth-child(10)').click();
  const input=a.$('.cell-edit');input.value='20';a.key('Enter',input);
  assert.equal(row().cells[9].textContent.trim(),'0 20');
  a.w.close();
});

test('The .SON report counts the events that are left out',{skip:!existsSync(new URL('./TEST.SON',import.meta.url))},()=>{
  const {report}=inspectSon(new Uint8Array(readFileSync(new URL('./TEST.SON',import.meta.url))),'TEST.SON');
  assert.deepEqual(report.otherEvents,[{name:'pan',count:538},{name:'volume',count:11}]);
  assert.equal(report.otherTotal,549);
});
