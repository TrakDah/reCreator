import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const output=fileURLToPath(new URL('./.test-build-v77',import.meta.url));
execFileSync('python3',[fileURLToPath(new URL('../scripts/package-local.py',import.meta.url)),output]);
const HTML=readFileSync(output+'/START-reCreator.html','utf8');
async function app(run){
  const dom=new JSDOM(HTML,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.requestAnimationFrame=()=>0;
    w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};}});
  const {window:w}=dom,d=w.document,$=id=>d.getElementById(id);$('midiOut').click();
  const h={w,d,$,said:()=>$('transportMessage').textContent,
    rows:()=>[...d.querySelectorAll('#arrangeGrid [data-entry]')],track:n=>d.querySelector(`[data-track="${n}"]`),
    notes:()=>d.querySelectorAll('[data-matrix-note]').length,
    down:el=>el.dispatchEvent(new w.MouseEvent('pointerdown',{bubbles:true})),
    click(el){h.down(el);el.click();},
    right(el){const e=new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:50,clientY:50});el.dispatchEvent(e);return e.defaultPrevented;},
    menu:()=>[...d.querySelectorAll('.ask-menu button')].map(b=>b.querySelector('span').textContent),
    pick(t){const b=[...d.querySelectorAll('.ask-menu button')].find(x=>x.textContent.startsWith(t));assert.ok(b,`${t} in ${h.menu()}`);b.click();},
    key:(key,more={})=>d.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...more}))};
  try{run(h);}finally{await new Promise(r=>setTimeout(r,30));w.close();}
}
test('Right-click on an entry selects it and offers only what can be done',()=>app(h=>{
  const count=h.rows().length;
  assert.ok(h.right(h.rows()[1]));assert.ok(h.rows()[1].classList.contains('selected'));
  assert.ok(h.menu().includes('Duplicate'));for(const row of ['Cut','Copy','Paste after it'])assert.ok(!h.menu().includes(row),'Ctrl X, C and V do that');assert.ok(!h.menu().includes('Repeat this part'));h.pick('Arrange list');assert.ok(h.menu().includes('Repeat this part'));h.right(h.rows()[1]);
  h.pick('Duplicate');assert.equal(h.rows().length,count+1);h.$('undo').click();
  h.right(h.rows()[0]);for(const row of ['Rename','Remove'])assert.ok(!h.menu().includes(row),'a click on the name, and Delete');h.key('Escape');
  h.click(h.rows()[0]);h.click(h.rows()[0].querySelector('[data-name-edit]'));assert.ok(h.d.querySelector('.arr-name-edit'));
  assert.equal(h.right(h.d.querySelector('.arr-name-edit')),false,'a text field keeps the browser menu');
}));
test('Delete, Insert and the clipboard follow the panel that was used last',()=>app(h=>{
  const count=h.rows().length,notes=h.notes();assert.ok(notes);
  h.click(h.rows()[0]);h.key('Delete');
  assert.equal(h.rows().length,count-1,'the entry goes');h.$('undo').click();assert.equal(h.notes(),notes,'and the track is untouched');
  h.click(h.rows()[0]);h.key('c',{ctrlKey:true});h.key('v',{ctrlKey:true});assert.equal(h.rows().length,count+1);assert.match(h.said(),/^Entry pasted/);
  h.$('undo').click();h.click(h.rows()[0]);h.key('Insert');assert.equal(h.rows().length,count+1);h.$('undo').click();
  h.click(h.track(1));h.key('Delete');assert.equal(h.notes(),0);assert.equal(h.rows().length,count);
}));
test('Right-click on a track and on the mutes',()=>app(h=>{
  h.right(h.track(1));assert.ok(h.track(1).classList.contains('selected'));for(const row of ['Rename','Solo','Hide','Clear track'])assert.ok(!h.menu().includes(row),row+' has its own place');
  h.pick('Cut Inside Locators');assert.equal(h.notes(),0);h.$('undo').click();
  h.right(h.track(9));assert.ok(!h.menu().includes('Segment Copy\u2026'),'an empty track has nothing to copy');h.pick('Pattern 01');assert.ok(h.menu().includes('Clear pattern'));
  h.key('Escape');h.right(h.$('patternNumber').parentElement);assert.ok(!h.menu().includes('Rename'),'beside the tracks: the pattern alone');assert.ok(h.menu().includes('Clear pattern'));
  h.click(h.rows()[0]);h.right(h.d.querySelector('[data-mute="3"]'));h.pick('Only track 03');
  assert.deepEqual([...h.d.querySelectorAll('#muteStrip [aria-pressed=false]')].map(x=>x.dataset.mute),['3']);
}));
test('A menu is about one thing: no row stands twice, and the pattern is not in that of a track',()=>app(h=>{
  for(const at of [()=>h.track(1),()=>h.$('patternNumber').parentElement,()=>h.rows()[1]]){
    h.right(at());assert.equal(new Set(h.menu()).size,h.menu().length);
    const verbs=h.menu().map(t=>t.split(' ')[0]).filter(t=>['Copy','Clear','Transform\u2026'].includes(t));
    assert.equal(new Set(verbs).size,verbs.length,verbs.join());
  }
}));
test('Pointing at a pressed button does not take away its dark face',()=>{
  const css=readFileSync(new URL('../dist/styles.css',import.meta.url),'utf8');
  assert.match(css,/button:hover:not\(:disabled\)\{background-image:/);
});
test('Right-click on notes in the list; Escape closes the menu',()=>app(h=>{
  const count=h.notes(),row=()=>h.d.querySelector('#eventRows [data-note]');
  h.right(row());h.pick('Delete');assert.equal(h.notes(),count-1);h.$('undo').click();
  h.$('selectAll').click();h.right(row());h.pick('Softer');assert.match(h.said(),/Velocity -10/);
  h.right(row());h.d.activeElement.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(h.d.querySelector('.ask-menu'),null);
}));
test('The buttons the menus replace are gone',()=>app(h=>{
  for(const id of ['addTrack','removeTrack','moveUp','moveDown','deleteEntry','functionsOpen','entryFunctionsOpen'])assert.equal(h.$(id),null);
}));
test('FUNCTIONS in the Event Editor drops the same menu, and a second click closes it',()=>app(h=>{
  h.click(h.$('noteFunctionsOpen'));assert.ok(h.menu().includes('Force Legato'));
  h.click(h.$('noteFunctionsOpen'));assert.equal(h.d.querySelector('.ask-menu'),null);
}));
