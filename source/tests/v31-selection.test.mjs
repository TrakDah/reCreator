import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.selection-check'],{cwd:root});
test('v31 note click contract: toggle, add, single delete, group delete and undo',()=>{
 const errors=[],vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
 const dom=new JSDOM(readFileSync(root+'.selection-check/START-reCreator.html','utf8'),{runScripts:'dangerously',virtualConsole:vc,beforeParse(w){
  w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.requestAnimationFrame=()=>0;
  w.HTMLElement.prototype.scrollIntoView=()=>{};w.Element.prototype.setPointerCapture=()=>{};w.Element.prototype.releasePointerCapture=()=>{};
 }});
 const w=dom.window,d=w.document,$=s=>d.querySelector(s);
 const send=(el,type,options={})=>{const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:100,clientY:20,...options});Object.defineProperty(e,'pointerId',{value:1});el.dispatchEvent(e);return e;};
 const notes=()=>[...d.querySelectorAll('[data-matrix-note]')];
 const picked=()=>notes().filter(n=>n.dataset.picked==='1');
 const hit=id=>$(`[data-matrix-note="${id}"]`);
 try{
  $('#midiOut').click();
  const matrix=$('#matrix');matrix.getBoundingClientRect=()=>({left:0,top:0,width:640,height:528});
  const [a,b]=notes().map(n=>n.dataset.matrixNote),count=notes().length;
  send(hit(a),'pointerdown');send(matrix,'pointerup');assert.equal(picked().length,1);
  send(hit(b),'pointerdown',{ctrlKey:true});assert.equal(picked().length,2);
  send(hit(b),'pointerdown',{ctrlKey:true});assert.equal(picked().length,1);assert.equal(picked()[0].dataset.matrixNote,a);
  send(hit(a),'pointerdown',{metaKey:true});assert.equal(picked().length,0);assert.equal($('#deleteNote').disabled,true);
  send(hit(a),'pointerdown',{ctrlKey:true});send(hit(b),'pointerdown',{ctrlKey:true});
  const menu=(id,label)=>{send(hit(id),'contextmenu',{button:2,clientX:9,clientY:9});[...d.querySelectorAll('.ask-menu button')].find(x=>x.textContent.startsWith(label)).click();};
  menu(a,'Delete');assert.equal(notes().length,count-2,'a right-click inside the selection acts on all of it');$('#undo').click();
  send(hit(a),'pointerdown');send(matrix,'pointerup');menu(b,'Delete');assert.equal(notes().length,count-1,'outside it, on that note alone');assert.ok(hit(a));
  assert.equal(send(matrix,'contextmenu',{button:2}).defaultPrevented,true);
  $('#undo').click();assert.equal(notes().length,count);
  send(hit(a),'pointerdown');send(matrix,'pointerup');send(hit(b),'pointerdown',{ctrlKey:true});assert.equal(picked().length,2);
  $('#deleteNote').click();assert.equal(notes().length,count-2);
  $('#undo').click();assert.equal(notes().length,count);
  send(matrix,'pointerdown',{shiftKey:true,clientX:300,clientY:220});assert.equal(notes().length,count+1);assert.equal(picked().length,1);
  send(matrix,'pointerdown',{clientX:400,clientY:400});send(matrix,'pointerup',{clientX:400,clientY:400});
  assert.equal(picked().length,0);assert.equal($('#deleteNote').disabled,true);
  assert.equal($('#deleteNote').textContent,'DELETE SELECTED');assert.deepEqual(errors,[]);
 }finally{w.close();}
});
