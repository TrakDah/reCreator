import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createPattern} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {blank,cleanSpec,READY,pick,results,transform,placesFor,readValue,opsFor} from '../dist/modules/transform.js';

const n=(id,tick,length,pitch=60,velocity=90)=>({id,tick,length,pitch,velocity});
const c=(id,tick,data1,data2,type='control')=>({id,tick,type,data1,data2});
function made(events,controls=[]){
  const song=createDemo(),pattern=createPattern(9),track=pattern.tracks[0];
  song.patterns.push(pattern);track.events=events;track.controls=controls;
  return {song,pattern,track,places:[{pattern,track}]};
}
const spec=more=>({kind:'note',rules:[],action:'change',changes:[],into:'',...more});
const run=(m,more,options)=>transform(m.song,spec(more),m.places,options);

test('Rules pick by pitch, velocity, length, and place in the bar',()=>{
  const m=made([n('a',0,48,36,20),n('b',192,96,38,64),n('c',572,48,60,100),n('d',576,48,36,127)]); // the demo is in 3/4
  const ids=(...rules)=>pick(m.song,spec({rules}),m.places).matched.map(x=>x.event.id).join('');
  assert.equal(ids(),'abcd');
  assert.equal(ids({field:'pitch',is:'is',a:'C1, D1'}),'abd');
  assert.equal(ids({field:'pitch',is:'not',a:'C1'}),'bc');
  assert.equal(ids({field:'velocity',is:'from',a:'100',b:'64'}),'bc','either order, both ends count');
  assert.equal(ids({field:'velocity',is:'outside',a:'64',b:'100'}),'ad');
  assert.equal(ids({field:'length',is:'is',a:'2 0'}),'b');
  assert.equal(ids({field:'beat',is:'is',a:'1'}),'acd','a little early still counts as the beat');
  assert.equal(ids({field:'beat',is:'is',a:'1'},{field:'velocity',is:'from',a:'1',b:'50'}),'a','all rules must fit');
  assert.throws(()=>ids({field:'pitch',is:'is',a:'H1'}),/Pitch/);
});
test('Changes run in order, stay in range, and leave the rest alone',()=>{
  const velocities=(changes,...v)=>{const m=made(v.map((x,i)=>n('n'+i,i*96,48,60,x)));run(m,{changes});return m.track.events.map(e=>e.velocity);};
  assert.deepEqual(velocities([{field:'velocity',op:'multiply',a:'1,5'},{field:'velocity',op:'add',a:'-20'}],10,60,120),[1,70,107]);
  assert.deepEqual(velocities([{field:'velocity',op:'fade',a:'0',b:'100'}],9,9,9),[1,50,100]);
  assert.deepEqual(velocities([{field:'velocity',op:'swell',a:'100',b:'50'}],80,80,80),[80,60,40]);
  assert.deepEqual(velocities([{field:'velocity',op:'mirror',a:'64'}],20,64),[108,64]);
  assert.deepEqual(velocities([{field:'velocity',op:'take',a:'pitch'}],20),[60]);
  const m=made([n('a',0,48,36),n('b',96,48,38)]);
  assert.equal(run(m,{changes:[{field:'pitch',op:'map',map:{36:'C3',38:''}}]}),1);
  assert.deepEqual(m.track.events.map(e=>[e.id,e.pitch]).sort(),[['a',60],['b',38]]);
});
test('Swapping pitch and velocity reads both before writing',()=>{
  const m=made([n('a',0,48,36,99)]);
  run(m,{changes:[{field:'pitch',op:'take',a:'velocity'},{field:'velocity',op:'take',a:'pitch'}]});
  assert.deepEqual([m.track.events[0].pitch,m.track.events[0].velocity],[99,36]);
});
test('Positions are scaled from the start of the range',()=>{
  const m=made([n('a',576,48),n('b',672,48)]);
  run(m,{changes:[{field:'position',op:'multiply',a:'2'}]},{range:{left:576,right:1152}});
  assert.deepEqual(m.track.events.map(e=>e.tick),[576,768]);
});
test('Copies are added, deletes and keep take away only the chosen kind',()=>{
  const m=made([n('a',0,48,60),n('b',96,48,72)],[c('x',0,1,50)]);
  assert.equal(run(m,{action:'copy',rules:[{field:'pitch',is:'is',a:'C3'}],changes:[{field:'pitch',op:'add',a:'-12'}]}),1);
  assert.deepEqual(m.track.events.map(e=>e.pitch).sort((a,b)=>a-b),[48,60,72]);
  assert.equal(new Set(m.track.events.map(e=>e.id)).size,3);
  assert.equal(run(m,{action:'keep',rules:[{field:'pitch',is:'is',a:'C4'}]}),2);
  assert.deepEqual([m.track.events.length,m.track.controls.length],[1,1],'the controller is another kind');
  assert.equal(run(m,{action:'delete'},{ids:new Set(['zzz'])}),0);
  assert.equal(run(m,{action:'delete'}),1);
});
test('Events turn into another kind and keep their value',()=>{
  const m=made([n('a',0,48,60,77)],[c('x',10,1,50),c('y',20,7,9)]);
  assert.equal(run(m,{kind:'control:1',into:'control:7'}),1);
  assert.deepEqual(m.track.controls.map(e=>[e.data1,e.data2]).sort(),[[7,50],[7,9]]);
  run(m,{into:'control:11'});
  assert.equal(m.track.events.length,0);assert.equal(m.track.controls.find(e=>e.data1===11).data2,77);
  run(m,{kind:'control:11',into:'bend'});assert.deepEqual(m.track.controls.filter(e=>e.type==='bend').map(e=>[e.data1,e.data2]),[[0,77]]);
  run(m,{kind:'bend',into:'pressure'});assert.deepEqual(m.track.controls.filter(e=>e.type==='pressure').map(e=>[e.data1,e.data2]),[[77,0]]);
});
test('Where: ghosts are left out, and a channel or hidden tracks can be',()=>{
  const m=made([n('a',0,48)]),[one,two,three]=m.pattern.tracks;
  two.events=[n('b',0,48)];two.channel=one.channel;two.port=one.port;two.hidden=true;
  three.events=[n('d',0,48)];three.channel=(one.channel+1)%16;
  const at=options=>placesFor(m.song,'pattern',m.pattern,one,options).map(p=>p.track.id);
  assert.deepEqual(at(),[one.id,two.id,three.id]);
  assert.deepEqual(at({sameChannel:true}),[one.id,two.id]);
  assert.deepEqual(at({sameChannel:true,skipHidden:true}),[one.id]);
  assert.ok(placesFor(m.song,'song',m.pattern,one).every(p=>p.pattern.number!==0));
});
test('Ready-made sets are valid, and stored ones are checked',()=>{
  for(const {name,spec} of READY)assert.deepEqual(cleanSpec(spec),spec,name);
  for(const kind of ['note','any','bend','control:7','control','keypressure','program'])assert.deepEqual(cleanSpec(blank(kind)),blank(kind),kind);
  assert.equal(cleanSpec({kind:'control:999'}),null);assert.equal(cleanSpec(null),null);assert.equal(cleanSpec({kind:'toString'}),null);
  assert.deepEqual(cleanSpec({kind:'note',action:'x',rules:[{field:'__proto__',is:'is'}],changes:[{field:'pitch',op:'constructor'}],into:'any'}),spec({}));
  assert.ok(!opsFor('pitch','note').includes('fade'));
  assert.equal(readValue('velocity','note','add','-12'),-12);assert.equal(readValue('velocity','note','set','200'),null);
  assert.throws(()=>results(spec({}),[]),/Add a change/);
});
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-transform'],{cwd:root});
const html=readFileSync(root+'.test-build-transform/START-reCreator.html','utf8');
test('The window counts first, APPLY is one UNDO, and a rule set can be saved',()=>{
  const dom=new JSDOM(html,{url:'https://recreator.test/',runScripts:'dangerously',beforeParse(w){w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);$('midiOut').click();
  const rows=()=>[...d.querySelectorAll('#eventRows [data-note]')].map(r=>r.textContent);
  const set=(el,value,type)=>{el.value=value;el.dispatchEvent(new w.Event(type,{bubbles:true}));};
  const key=()=>d.body.dispatchEvent(new w.KeyboardEvent('keydown',{code:'KeyT',key:'t',altKey:true,bubbles:true,cancelable:true}));
  try{
    const before=rows();key();assert.ok($('transformDialog').open);assert.ok($('transformGo').disabled,'no value yet');
    set(d.querySelector('[data-tf="changes.0.a"]'),'12','input');assert.match($('tfNote').textContent,/24 events\. All will change/);
    assert.ok($('tfSamples').children.length);
    $('tfSave').click();$('tfName').value='<b>Up</b>';$('tfNameGo').click();assert.equal($('tfReady').value,'own:<b>Up</b>');
    $('transformGo').click();assert.ok(!$('transformDialog').open);assert.notDeepEqual(rows(),before);
    $('undo').click();assert.deepEqual(rows(),before);
    key();set($('tfReady'),'ready:8','change');assert.equal($('tfWork').hidden,true);
    set($('tfReady'),'own:<b>Up</b>','change');assert.equal(d.querySelector('[data-tf="changes.0.a"]').value,'12');
    set($('tfScope'),'song','change');assert.match($('tfNote').textContent,/236 events/);
  }finally{w.close();}
});
