import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-drag'],{cwd:root});
const html=readFileSync(root+'.test-build-drag/START-reCreator.html','utf8');
// The matrix is given its own drawing size, so one pixel is one unit.
async function app(run){
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.Element.prototype.setPointerCapture=w.Element.prototype.releasePointerCapture=()=>{};
    w.Element.prototype.getBoundingClientRect=function(){
      if(this.id==='matrix'){const [,,width,height]=this.getAttribute('viewBox').split(' ').map(Number);return {left:0,top:0,width,height,right:width,bottom:height};}
      return {left:0,top:0,width:576,height:20,right:576,bottom:20};};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);
  const fire=(el,type,x,y,more={})=>el.dispatchEvent(Object.assign(new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,...more}),{pointerId:1}));
  const note=i=>d.querySelectorAll('#matrix [data-matrix-note]')[i];
  const h={w,d,$,fire,note,num:(el,a)=>Number(el.getAttribute(a)),
    row:i=>[...d.querySelectorAll('#eventRows [data-note]')[i].cells].slice(1).map(c=>c.textContent.trim()).join(' '),
    drag:(el,dx,dy,more={})=>{const x=h.num(el,'x')+2,y=h.num(el,'y')+1;
      fire(el,'pointerdown',x,y,more);fire($('matrix'),'pointermove',x+dx,y+dy,more);fire($('matrix'),'pointerup',x+dx,y+dy,more);},
    undoKey:(el=d.body)=>el.dispatchEvent(new w.KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}))};
  $('midiOut').click();   // no sound here
  try{await run(h);}finally{w.close();}
}
test('A short note is moved by its body; its length handle hangs below it',()=>app(h=>{
  const {d,note,num}=h;
  d.querySelector('#eventRows [data-note] td:nth-child(7)').click();
  d.querySelector('#eventRows [data-note] [data-edit=len]').click();
  const input=d.querySelector('.cell-edit');input.value='0 12';input.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  const grip=d.querySelector('#matrix [data-matrix-resize]');
  assert.ok(num(grip,'y')>=num(note(0),'y')+num(note(0),'height'));
  assert.ok(num(d.querySelector('#matrix [data-matrix-room]'),'height')>=11);
  h.drag(note(0),num(note(0),'width')+2,0);
  assert.match(h.row(0),/^1 1 1 1 NOTE 1 F4 \d+ 0 12$/);
}));
test('A drag shows in the list and the matrix at once, and Escape takes it back',()=>app(h=>{
  const {note,num,fire,$,d}=h,before=h.row(0),y0=num(note(0),'y'),x=num(note(0),'x')+2;
  fire(note(0),'pointerdown',x,1);fire($('matrix'),'pointermove',x,1+88);
  assert.match(h.row(0),/^1 3 1 1/);assert.equal(num(note(0),'y'),y0+88);
  d.body.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(h.row(0),before);assert.equal($('undo').disabled,true);
  const body=d.querySelector('#eventRows [data-time-body]');
  fire(body,'pointerdown',0,0);fire(h.w,'pointermove',192,0);
  assert.match(h.row(0),/^1 2 1 1/);assert.equal(num(note(0),'y'),y0+44);
  fire(h.w,'pointerup',192,0);
}));
test('Changing only the pitch of a note off the grid leaves its time alone',()=>app(h=>{
  const {d,note,num}=h;
  d.querySelector('#eventRows [data-note] [data-edit=tick]').click();
  const input=d.querySelector('.cell-edit');input.value='8';input.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  h.drag(note(0),num(note(0),'width')+2,1);
  assert.match(h.row(0),/^1 1 1 8 NOTE 1 F4/);
}));
test('A drag that ends where it began leaves no UNDO step',()=>app(h=>{
  h.drag(h.note(0),4,3);assert.equal(h.$('undo').disabled,true);assert.equal(h.$('undoTransport').disabled,true);
  h.drag(h.note(0),0,44);h.$('undoTransport').click();assert.equal(h.$('transportMessage').textContent,'Undone: Note moved.');
  h.$('redo').click();assert.equal(h.$('transportMessage').textContent,'Redone: Note moved.');
}));
test('Ctrl Z works after a drag whatever field was used before',()=>app(h=>{
  const before=h.row(0);
  for(const id of ['transpose','grid','addControl']){
    h.$(id).focus();h.drag(h.note(0),0,44);assert.notEqual(h.row(0),before);
    h.undoKey(h.d.activeElement);assert.equal(h.row(0),before,id);
    h.drag(h.note(0),0,44);h.$(id).focus();h.undoKey(h.$(id));assert.equal(h.row(0),before,id+' in use');
  }
  h.$('transpose').focus();h.$('transpose').value='5';h.$('transpose').dispatchEvent(new h.w.Event('input',{bubbles:true}));
  h.drag(h.note(0),0,0);
}));
test('The selection is the same in the list and in the matrix, and the matrix comes to it',()=>app(h=>{
  const {d,w}=h;
  const picked=()=>[[...d.querySelectorAll('#eventRows .selected')].map(r=>r.dataset.note),[...d.querySelectorAll('#matrix .matrix-note.selected')].map(r=>r.dataset.matrixNote)];
  const rows=()=>[...d.querySelectorAll('#eventRows [data-note]')],click=(r,more)=>r.cells[5].dispatchEvent(new w.MouseEvent('click',{bubbles:true,...more}));
  click(rows()[2]);assert.deepEqual(picked(),[[rows()[2].dataset.note],[rows()[2].dataset.note]]);
  click(rows()[4],{ctrlKey:true});assert.equal(picked()[0].length,2);assert.deepEqual(picked()[0].sort(),picked()[1].sort());
  click(rows()[2]);click(rows()[6],{shiftKey:true});assert.equal(picked()[0].length,5);assert.equal(picked()[1].length,5);
  for(let i=0;i<20;i++)h.$('keyboard').dispatchEvent(new w.WheelEvent('wheel',{deltaY:100,cancelable:true}));
  assert.equal(d.querySelectorAll('#matrix [data-matrix-note]').length,0);
  click(rows()[0]);assert.equal(picked()[1].length,1);
}));
test('Recording settings are in MIDI STUDIO, and there is no REC SETUP',()=>app(async h=>{
  const {d,$}=h;
  assert.doesNotMatch(d.body.textContent.replace(/<script[\s\S]*/,'').split('(()=>{')[0],/REC SETUP/);
  $('openStudio').click();
  assert.ok($('studioDialog').open);assert.equal($('recCountIn').value,'1');
  assert.ok($('recInput').closest('#studioDialog'));
  await new Promise(done=>setTimeout(done,30));
}));
test('What is typed or dragged on one of several selected events goes to them all',()=>app(h=>{
  const {d,w,num}=h,rows=()=>[...d.querySelectorAll('#eventRows [data-note]')];
  const cells=key=>rows().slice(0,4).map(r=>r.querySelector(`[data-edit=${key}]`).textContent.trim());
  const click=(el,more={})=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,...more}));
  const pick=()=>{click(rows()[0].cells[5]);click(rows()[2].cells[5],{shiftKey:true});};
  const type=(row,key,value)=>{click(rows()[row].querySelector(`[data-edit=${key}]`));const input=d.querySelector('.cell-edit');input.value=value;input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));};
  pick();const [vel,len,bar]=['d2','len','bar'].map(cells);
  type(1,'d2','77');assert.deepEqual(cells('d2'),['77','77','77',vel[3]]);
  type(2,'len','1 12');assert.deepEqual(cells('len'),['1 12','1 12','1 12',len[3]],'the selection stays');
  const names=cells('d1'),up=n=>n.replace(/(\d)$/,x=>Number(x)+1);
  type(0,'d1',up(names[0]));assert.deepEqual(cells('d1'),[...names.slice(0,3).map(up),names[3]],'the intervals stay');
  h.undoKey();assert.deepEqual(cells('d1'),names,'in one undo');
  // Grown by its end with SNAP on: a tick short of the step, and the others with it.
  pick();const id=rows()[0].dataset.note;h.drag(d.querySelector(`#matrix [data-matrix-resize="${id}"]`),0,num(d.querySelector(`#matrix [data-matrix-note="${id}"]`),'height'));
  const grown=cells('len');assert.equal(new Set(grown.slice(0,3)).size,1);assert.match(grown[0],/ 47$/);assert.equal(grown[3],len[3]);
  pick();type(0,'bar',String(Number(bar[0])+1));
  assert.ok(rows().filter(r=>r.classList.contains('selected')).every(r=>Number(r.querySelector('[data-edit=bar]').textContent)>=2));
}));
