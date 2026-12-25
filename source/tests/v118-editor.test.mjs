import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-editor'],{cwd:root});
const html=readFileSync(root+'.test-build-editor/START-reCreator.html','utf8');
function app(run){
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.Element.prototype.setPointerCapture=()=>{};w.Element.prototype.releasePointerCapture=()=>{};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);
  const rows=()=>[...$('eventRows').querySelectorAll('[data-note]')];
  const places=()=>rows().map(r=>[...r.cells].slice(1,5).map(c=>c.textContent).join(' '));
  const pitches=()=>rows().map(r=>r.cells[7].textContent);
  const click=el=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  const press=(key,more={})=>rows()[0].dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...more}));
  const type=(i,cell,text)=>{click(rows()[i].cells[cell]);if(!rows()[i].cells[cell].querySelector('input'))click(rows()[i].cells[cell]);
    const input=rows()[i].cells[cell].querySelector('input');input.value=text;input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));};
  try{$('midiOut').click();run({w,d,$,rows,places,pitches,press,type});}finally{w.close();}
}
test('INSERT takes along what comes after, and only in time',()=>app(({$,places,pitches,press,type})=>{
  const before=places(),notes=pitches();
  press('I',{shiftKey:true});assert.equal($('insertMode').getAttribute('aria-pressed'),'true');
  type(1,1,'2');   // the second note, one bar later
  const later=p=>p.replace(/^\d+/,bar=>Number(bar)+1);
  assert.deepEqual(places(),[before[0],...before.slice(1).map(later)]);assert.deepEqual(pitches(),notes);
  type(1,1,'1');assert.deepEqual(places(),before,'and back');
  $('undo').click();$('undo').click();assert.deepEqual(places(),before);
  press('I',{shiftKey:true});type(1,1,'9');
  assert.equal(places().filter(p=>!before.includes(p)).length,1,'without it, one note moves');
}));
test('In the matrix, INSERT moves the rest in time but not in pitch, and Alt copies one note',()=>app(({w,d,$,places,pitches,press})=>{
  const before=places(),notes=pitches(),matrix=$('matrix');
  const [,,width,height]=matrix.getAttribute('viewBox').split(' ').map(Number);
  matrix.getBoundingClientRect=()=>({left:0,top:0,width,height});
  const drag=(more={})=>{const el=d.querySelectorAll('[data-matrix-note]')[0],x=Number(el.getAttribute('x'))+2,y=Number(el.getAttribute('y'))+2;
    const send=(target,name,dx,dy)=>{const e=new w.MouseEvent(name,{bubbles:true,cancelable:true,button:0,clientX:x+dx,clientY:y+dy,...more});Object.defineProperty(e,'pointerId',{value:1});target.dispatchEvent(e);};
    send(el,'pointerdown',0,0);send(matrix,'pointermove',10.2*2,44);send(matrix,'pointerup',10.2*2,44);};
  press('I',{shiftKey:true});drag();
  assert.notEqual(pitches()[0],notes[0]);assert.deepEqual(pitches().slice(1),notes.slice(1));
  assert.equal(places()[0],'1 2 1 1');assert.equal(places()[1],'1 2 3 1');
  $('undo').click();drag({altKey:true});
  assert.equal(places().length,before.length+1);assert.ok(before.every(p=>places().includes(p)));
}));
test('The wheel over the keys walks the keyboard, and stops at its ends',()=>app(({w,$})=>{
  const wheel=(id,more)=>$(id).dispatchEvent(new w.WheelEvent('wheel',{bubbles:true,cancelable:true,...more}));
  const range=()=>$('matrixRange').textContent;
  assert.equal(range(),'C2\u2013B6');
  wheel('keyboard',{deltaY:-100});assert.equal(range(),'E2\u2013D\u266f7');
  wheel('keyboard',{deltaY:100});assert.equal(range(),'C2\u2013B6');
  wheel('matrixScroll',{deltaY:100});assert.equal(range(),'C2\u2013B6','alone it goes through time');
  wheel('matrixScroll',{deltaY:-300,shiftKey:true});assert.equal(range(),'C3\u2013B7');
  for(let i=0;i<40;i++)wheel('keyboard',{deltaY:-100});assert.match(range(),/G8$/);
  for(let i=0;i<40;i++)wheel('keyboard',{deltaY:100});assert.match(range(),/^C-2/);
}));
test('Ctrl A selects the notes, and a grid of 1/96 leaves the places written as before',()=>app(({w,d,$,rows,places,press})=>{
  press('a',{ctrlKey:true});assert.ok(rows().every(r=>r.classList.contains('selected')));
  const before=places();$('grid').value='8';$('grid').dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.deepEqual(places(),before);assert.equal($('format').value,'48');
  assert.ok(!d.querySelector('.event-toolbar,#deleteNote,#zoomIn,#lowestC'));
}));
