import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM,VirtualConsole} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build'],{cwd:root});
const html=readFileSync(root+'.test-build/START-reCreator.html','utf8');
function app(){
  const errors=[],console=new VirtualConsole();console.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM(html,{runScripts:'dangerously',virtualConsole:console,beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLElement.prototype.setPointerCapture=()=>{};w.HTMLElement.prototype.releasePointerCapture=()=>{};
  }});
  const w=dom.window,d=w.document,$=s=>d.querySelector(s);
  $('#midiOut').click(); // DOM tests edit silently; audio is covered by scheduler tests.
  const change=(id,value)=>{const el=$('#'+id);el.value=String(value);el.dispatchEvent(new w.Event('change',{bubbles:true}));};
  const pointer=(el,type,x,y=90)=>{const ev=new w.MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y});
    Object.defineProperty(ev,'pointerId',{value:1});el.dispatchEvent(ev);};
  const bounds=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
  $('.arrange-head').getBoundingClientRect=()=>bounds(0,50,330,28);
  $('.arrange-body').getBoundingClientRect=()=>bounds(0,78,330,400);
  for(const [i,button] of [...d.querySelectorAll('[data-chain-mute]')].entries())button.getBoundingClientRect=()=>bounds(200+26*i,50,26,28);
  const drag=(row,toX,finish=true)=>{pointer(row,'pointerdown',210);pointer(w,'pointermove',toX);if(finish)pointer(w,'pointerup',toX);};
  return {w,d,$,change,drag,errors,close:()=>{assert.deepEqual(errors,[]);w.close();}};
}

test('Offline app boots in English with separate Pattern routing columns',()=>{
  const a=app();try{
    assert.equal(a.d.documentElement.lang,'en');assert.equal(a.$('#duplicateEntry'),null);
    assert.equal(a.d.querySelectorAll('.track-row').length,16);
    const row=a.$('.track-row');assert.equal(row.querySelector('.track-port').textContent,'A');
    assert.equal(row.querySelector('.track-channel').textContent,'1');assert.equal(row.querySelector('.track-route').textContent,'Acoustic Grand Piano');
    const labels=[...a.d.querySelectorAll('[title],[aria-label]')].map(el=>(el.title||'')+' '+(el.getAttribute('aria-label')||'')).join(' ');
    assert.doesNotMatch([...a.d.querySelectorAll('script')].reduce((text,x)=>text.replace(x.textContent,()=>''),a.d.body.textContent),/[åäöÅÄÖ]/);
    assert.doesNotMatch(labels,/[åäöÅÄÖ]/);
  }finally{a.close();}
});
test('+ ENTRY adds after selection with matching mutes, is undoable and works in an empty Arrange',()=>{
  const a=app();try{
    a.$('#appendPattern').click();assert.equal(a.d.querySelectorAll('.arr-row').length,7);
    assert.equal(a.$('.arr-row.selected .arr-bar').textContent,'5');
    assert.equal(a.$('.arr-row.selected .arr-cell.on').textContent,'01');
    assert.equal(a.$('[data-mute="2"]').getAttribute('aria-pressed'),'true');
    a.$('#undo').click();assert.equal(a.d.querySelectorAll('.arr-row').length,6);
    while(a.$('.arr-row')){a.$('.arr-row').click();a.$('.arr-row.selected').dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Delete',bubbles:true}));}
    a.$('#appendPattern').click();assert.equal(a.d.querySelectorAll('.arr-row').length,1);
    assert.equal(a.$('.arr-row.selected .arr-bar').textContent,'1');
  }finally{a.close();}
});
test('Pointer dragging changes A–D without changing time and Escape cancels a second drag',()=>{
  const a=app();try{
    a.change('patPosition','2 1 2 2');const original=a.$('#patPosition').value;
    a.drag(a.$('.arr-row.selected'),288);
    assert.equal(a.$('.arr-row.selected .arr-cell.on').dataset.chainCell,'D');
    assert.equal(a.$('#patPosition').value,original);
    assert.equal(a.$('[data-mute="2"]').getAttribute('aria-pressed'),'true');
    a.$('#undo').click();assert.equal(a.$('.arr-row.selected .arr-cell.on').dataset.chainCell,'A');
    a.drag(a.$('.arr-row.selected'),260,false);
    a.d.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(a.$('.arr-row.selected .arr-cell.on').dataset.chainCell,'A');
    assert.equal(a.d.querySelectorAll('.drop-target').length,0);
  }finally{a.close();}
});
test('Grid changes preserve Length/Info and editable velocity/length values commit',()=>{
  const a=app();try{
    a.change('grid',96);assert.equal(a.$('#format').value,'48');
    assert.equal(a.$('#eventRows tr.selected [data-edit="len"]').textContent,'1 36');
    a.$('#eventRows tr.selected [data-edit="len"]').click();let input=a.$('.cell-edit');input.value='2 12';
    input.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(a.$('#eventRows tr.selected [data-edit="len"]').textContent,'2 12');
    a.change('grid',24);assert.equal(a.$('#eventRows tr.selected [data-edit="len"]').textContent,'2 12');
    a.$('#eventRows tr.selected [data-edit="d2"]').click();input=a.$('.cell-edit');input.value='110';
    input.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    assert.equal(a.$('#eventRows tr.selected [data-edit="d2"]').textContent,'110');
  }finally{a.close();}
});
test('Locator controls reject inverted ranges and CYCLE updates its pressed state',()=>{
  const a=app();try{
    a.change('leftLocator','5 1');a.change('rightLocator','7 1');a.$('#cycle').click();
    assert.equal(a.$('#cycle').getAttribute('aria-pressed'),'true');
    a.change('leftLocator','8 1');assert.equal(a.$('#leftLocator').value,'005 1');
    a.change('rightLocator','4 1');assert.equal(a.$('#rightLocator').value,'007 1');
  }finally{a.close();}
});
