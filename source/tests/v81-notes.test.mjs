import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createPattern,compile,resolvedEvents} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {changeLengths,forceLegato,removeOverlaps,deleteShort,deleteDuplicates,fixQuantize,normalize,normalizable,humanize} from '../dist/modules/notes.js';

const n=(id,tick,length,pitch=60,velocity=90)=>({id,tick,length,pitch,velocity});
function made(...events){
  const song=createDemo(),pattern=createPattern(9),track=pattern.tracks[0];
  song.patterns.push(pattern);track.events=events;
  return {song,pattern,track,lengths:()=>track.events.map(e=>e.length),
    heard:()=>compile(song,{scope:'pattern',patternId:pattern.id}).notes.map(e=>[e.tick,e.length,e.pitch,e.velocity])};
}

test('Lengths: fixed, rounded, limited, added and taken off',()=>{
  const run=(how,value,ids)=>{const m=made(n('a',0,10),n('b',100,70),n('c',200,200));const count=changeLengths(m.track,ids,how,value);return [count,...m.lengths()];};
  assert.deepEqual(run('fixed',48),[3,48,48,48]);
  assert.deepEqual(run('round',48),[3,48,48,192],'never to nothing');
  assert.deepEqual(run('shortest',48),[1,48,70,200]);
  assert.deepEqual(run('longest',48),[2,10,48,48]);
  assert.deepEqual(run('longer',5),[3,15,75,205]);
  assert.deepEqual(run('shorter',48),[3,1,22,152]);
  assert.deepEqual(run('fixed',48,new Set(['b'])),[1,10,48,200],'only the chosen note');
});
test('Legato and overlaps go by what is heard, and keep chords together',()=>{
  const legato=made(n('a',0,10),n('b',0,300,64),n('c',96,10,65));
  assert.equal(forceLegato(legato.song,legato.track,null),2);
  assert.deepEqual(legato.lengths(),[96,96,10],'the last note has nothing to reach');
  const over=made(n('a',0,10),n('b',0,300,64),n('c',96,10,65));
  assert.equal(removeOverlaps(over.song,over.track,null),1);assert.deepEqual(over.lengths(),[10,96,10]);
  assert.equal(removeOverlaps(over.song,over.track,null,true),1);assert.deepEqual(over.track.events.map(e=>e.id),['b','c']);
  for(const mode of ['musical2','on','onoff','all']){
    const q=made(n('a',3,10),n('b',45,20,62),n('c',99,10,64));q.track.quantize=48;q.song.quantizeMode=mode;
    forceLegato(q.song,q.track,null);
    const heard=resolvedEvents(q.song,q.track);
    assert.deepEqual(heard.slice(0,2).map(e=>[e.tick,e.length]),[[0,48],[48,48]],mode);
  }
});
test('Short notes and duplicates are deleted, the loudest one stays',()=>{
  const m=made(n('a',0,5),n('b',0,50,60,99),n('c',0,50,62),n('d',50,4));
  m.track.controls=[{id:'x',tick:0,type:'control',data1:7,data2:9},{id:'y',tick:0,type:'control',data1:7,data2:9},{id:'z',tick:0,type:'control',data1:7,data2:8}];
  assert.equal(deleteDuplicates(m.song,m.track,null),2);
  assert.deepEqual(m.track.events.map(e=>e.id),['b','c','d']);assert.deepEqual(m.track.controls.map(e=>e.id),['x','z']);
  assert.equal(deleteShort(m.track,null,5),1);assert.deepEqual(m.track.events.map(e=>e.id),['b','c']);
});
test('Humanize stays within its limit and the pattern, and fixes QUANTIZE first',()=>{
  const m=made(n('a',3,10),n('b',45,10));m.track.quantize=48;
  humanize(m.song,m.track,null,4,768,()=>0);
  assert.equal(m.track.quantize,1);assert.deepEqual(m.track.events.map(e=>e.tick),[0,44]);
  humanize(m.song,m.track,null,4,768,()=>1);assert.deepEqual(m.track.events.map(e=>e.tick),[4,48]);
});
test('Settings written into the notes leave the sound as it was',()=>{
  const m=made(n('a',3,10),n('b',45,10,40),n('c',99,10,72));
  Object.assign(m.track,{quantize:48,transpose:5,velocityOffset:-10,delay:7,lowest:50,compress:.5});
  const before=m.heard();fixQuantize(m.song,m.track);assert.equal(normalizable(m.song,m.track).length,5);
  assert.equal(normalize(m.song,m.track),1,'one note was outside LOWEST');
  assert.deepEqual(m.heard(),before);assert.deepEqual(normalizable(m.song,m.track),[]);
  const loop=made(n('a',0,10),n('b',300,10));Object.assign(loop.track,{loop:2,delay:100,transpose:2});
  const looped=loop.heard();normalize(loop.song,loop.track);assert.deepEqual(loop.heard(),looped);assert.equal(loop.track.delay,100);
  const early=made(n('a',0,10));early.track.delay=-5;assert.throws(()=>normalize(early.song,early.track),/DELAY/);
  const q=made(n('a',3,10));q.track.quantize=48;const was=q.heard();assert.equal(fixQuantize(q.song,q.track),1);assert.deepEqual(q.heard(),was);
});
test('A note ends where the next one of its pitch begins, without changing what is stored',()=>{
  const m=made(n('a',0,300),n('b',100,50),n('c',0,300,64));
  assert.deepEqual(m.heard().map(e=>e.slice(0,3)),[[0,100,60],[0,300,64],[100,50,60]]);
  assert.deepEqual(m.lengths(),[300,50,300]);
});

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-notes'],{cwd:root});
const html=readFileSync(root+'.test-build-notes/START-reCreator.html','utf8');
test('A note function asks for a value, counts first, and makes one UNDO',()=>{
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);$('midiOut').click();
  const lengths=()=>[...d.querySelectorAll('#eventRows [data-note]')].map(r=>r.cells[9].textContent.trim());
  const open=()=>{d.querySelector('#eventRows [data-note]').dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:50,clientY:50}));return [...d.querySelectorAll('.ask-menu button')];};
  const pick=text=>open().find(b=>b.textContent.startsWith(text)).click();
  try{
    const before=lengths();
    pick('Fixed Length');assert.ok($('noteDialog').open);
    $('noteValue').value='x';$('noteValue').oninput();assert.ok($('noteGo').disabled);
    d.querySelector('[data-ticks="96"]').click();assert.match($('noteCount').textContent,/of 24 notes will change/);
    $('noteGo').click();assert.ok(!$('noteDialog').open);assert.deepEqual([...new Set(lengths())],['2 0']);
    $('undo').click();assert.deepEqual(lengths(),before);
    $('undoTransport').click();
    pick('Delete duplicates');assert.match($('transportMessage').textContent,/no duplicates/);
    assert.ok(!open().some(b=>b.textContent.startsWith('Fix QUANTIZE')),'nothing to fix');
  }finally{w.close();}
});
