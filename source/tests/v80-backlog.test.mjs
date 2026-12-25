import {MidiOut} from '../dist/modules/midiout.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-backlog'],{cwd:root});
const html=readFileSync(root+'.test-build-backlog/START-reCreator.html','utf8');
const wait=ms=>new Promise(done=>setTimeout(done,ms));

// Tabs that are open at the same time, with cables that are both out and in.
class Channel{
  static all=new Set();
  constructor(){Channel.all.add(this);}
  postMessage(data){for(const c of Channel.all)if(c!==this)setTimeout(()=>Channel.all.has(c)&&c.onmessage?.({data:structuredClone(data)}));}
}
function cables(...names){
  const inputs=new Map(),outputs=new Map();
  for(const name of names){
    const heard=new Set();
    inputs.set(name,{id:'in'+name,name,state:'connected',heard,addEventListener:(t,f)=>heard.add(f),removeEventListener:(t,f)=>heard.delete(f)});
    outputs.set(name,{id:name,name,sent:[],send(b){this.sent.push([...b]);}});
  }
  return {inputs,outputs};
}
async function app(access,run){
  let channel;
  const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.BroadcastChannel=class extends Channel{constructor(){super();channel=this;}};
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
    if(access)w.navigator.requestMIDIAccess=async()=>access;}});
  const w=dom.window,$=id=>w.document.getElementById(id);
  const wheel=(id,deltaY,more={})=>{$(id).focus();$(id).dispatchEvent(new w.WheelEvent('wheel',{deltaY,bubbles:true,cancelable:true,...more}));return $(id).value;};
  const connect=(port,name)=>{const s=w.document.querySelector(`[data-port-out="${port}"]`);s.value=name;s.dispatchEvent(new w.Event('change',{bubbles:true}));};
  try{await run({w,$,wheel,connect,openStudio:async()=>{$('openStudio').click();await wait(20);}});}finally{await wait(30);w.close();Channel.all.delete(channel);}
}

test('The top bar follows the ports through connecting, UNDO, REDO and Reset demo',()=>app(cables('one','two'),async({w,$,connect,openStudio})=>{
  const summary=()=>$('studioSummary').textContent;
  await openStudio();
  assert.equal(summary(),'BUILT-IN SYNTH','devices exist, but no port is connected');
  connect('B','two');
  assert.equal(summary(),'A SILENT');
  assert.ok($('studioSummary').classList.contains('warning'));
  assert.match($('studioPorts').textContent,/silent/);
  connect('A','one');
  assert.match(summary(),/PORTS? BOUND/);
  assert.ok(!$('studioSummary').classList.contains('warning'));
  $('undo').click();assert.equal(summary(),'A SILENT');
  $('redo').click();assert.match(summary(),/BOUND/);
  $('newSong').dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.startsWith('Open the demo')).click();assert.equal(summary(),'BUILT-IN SYNTH');
  $('undo').click();assert.match(summary(),/BOUND/);
}));

test('A cable that another tab plays into is not heard as a keyboard',async()=>{
  const access=cables('one','two'),heard=name=>access.inputs.get(name).heard.size;
  await app(access,first=>app(access,async second=>{
    await second.openStudio();
    assert.equal(heard('one'),1,'free, so the second tab listens');
    await first.openStudio();first.connect('A','one');await wait(20);
    // The first tab itself measures the timing of what comes back: one listener.
    assert.equal(heard('one'),1);
    assert.equal(heard('two'),2,'the other cable is still an input in both');
    assert.match(second.$('recInput').textContent,/another reCreator tab/);
    first.connect('A','');await wait(20);
    assert.equal(heard('one'),2,'free again');
  }));
});

test('RECORD starts with only the keys on the screen, and asks for an input when they are hidden',()=>app(null,async({$})=>{
  $('closeEditor').click();
  $('record').click();await wait(20);
  assert.ok($('studioDialog').open,'no piano on the screen');
}));

test('The wheel turns LOOP, HIGHEST and LOWEST',()=>app(null,async({$,wheel})=>{
  $('midiOut').click();
  assert.equal(wheel('trackLoop',-300),'3');assert.equal(wheel('trackLoop',900),'0');
  assert.equal(wheel('trackHighest',-100),'','no limit is as high as it goes');
  const top=wheel('trackHighest',100);assert.notEqual(top,'');
  assert.notEqual(wheel('trackHighest',100),top);
  assert.equal(wheel('trackHighest',-20000),'','past the last note there is no limit');
  assert.equal(wheel('trackLowest',100),'');
  assert.notEqual(wheel('trackLowest',-100),'');
  assert.equal(wheel('trackLowest',20000),'');
}));

test('The wheel moves the locators by bars, or beats with Alt, and they never meet',()=>app(null,async({$,wheel})=>{
  const plain=v=>v.trim().split(/\s+/).map(Number);
  assert.deepEqual(plain(wheel('leftLocator',-200)),[3,1]);
  assert.deepEqual(plain(wheel('leftLocator',-100,{altKey:true})),[3,2]);
  assert.deepEqual(plain(wheel('leftLocator',100,{altKey:true})),[3,1]);
  assert.deepEqual(plain(wheel('rightLocator',90000)),[4,1]);
  assert.deepEqual(plain(wheel('leftLocator',-100)),[3,1]);
  assert.deepEqual(plain(wheel('leftLocator',900)),[1,1]);
}));

test('Arrange and Pattern have locators of their own, and in Pattern they follow the longest track',()=>app(null,async({$,wheel})=>{
  const at=()=>[$('leftLocator').value,$('rightLocator').value].map(v=>Number(v.trim().split(/\s+/)[0])).join('-');
  $('midiOut').click();const whole=at();
  wheel('leftLocator',-200);const song=at();assert.notEqual(song,whole);
  $('scopePattern').click();assert.equal(at(),'1-5','the four bars of the pattern');
  assert.equal($('scopePattern').getAttribute('aria-pressed'),'true');
  wheel('leftLocator',-100);assert.equal(at(),'2-5');
  $('scopeArrange').click();assert.equal(at(),song,'as they were');
  $('scopePattern').click();assert.equal(at(),'2-5','set by hand, they stay');
  const left=$('leftLocator'),view=left.ownerDocument.defaultView;left.value='';left.dispatchEvent(new view.Event('change'));
  assert.equal(at(),'1-5','emptied, they follow again');
  $('scopeArrange').click();assert.equal(at(),song);
}));
test('Notes are kept with the song when their window closes, in one UNDO',()=>app(null,async({w,$})=>{
  const close=()=>{$('notesClose').click();$('notesDialog').dispatchEvent(new w.Event('close'));},written=()=>$('notesButton').classList.contains('written');
  const undo=$('undo').disabled;
  $('notesButton').click();close();assert.equal($('undo').disabled,undo,'only looking is no change');assert.ok(!written());
  $('notesButton').click();$('notesText').value='HardHat: B 14\n';close();assert.ok(written());
  $('notesButton').click();assert.equal($('notesText').value,'HardHat: B 14');close();
  $('undo').click();assert.ok(!written());$('notesButton').click();assert.equal($('notesText').value,'');
}));
test('STOP at rest puts bend, modulation, sustain and pressure back, and leaves the volume',async()=>{
  const access=cables('one');
  await app(access,async({$,connect,openStudio})=>{
    await openStudio();connect('A','one');const sent=access.outputs.get('one').sent;sent.length=0;
    $('stop').click();const has=b=>sent.some(m=>String(m)===String(b));
    assert.ok(has([0xb0,64,0])&&has([0xb0,1,0])&&has([0xe0,0,64])&&has([0xd0,0])&&has([0xef,0,64]));
    assert.ok(!sent.some(m=>(m[0]&0xf0)===0xb0&&[7,10,11].includes(m[1])));
  });
});
test('STOP ends every key that was played, and so does leaving the page, after the queue has run out',async()=>{
  const access=cables('one');
  await app(access,async({w,$,connect,openStudio})=>{
    await openStudio();connect('A','one');const sent=access.outputs.get('one').sent;
    const has=b=>sent.some(m=>String(m)===String(b)),run=async()=>{sent.length=0;$('play').click();await new Promise(r=>setTimeout(r,150));
      const on=sent.filter(m=>(m[0]&0xf0)===0x90);assert.ok(on.length);sent.length=0;return on;};
    const quiet=on=>{for(const [status,pitch] of on)assert.ok(has([0x80|status&15,pitch,0]));
      assert.ok(has([0xb0,123,0])&&has([0xbf,120,0])&&has([0xb0,64,0])&&has([0xe0,0,64]));assert.equal($('play').getAttribute('aria-label'),'Play');};
    let on=await run();$('stop').click();quiet(on);
    on=await run();w.dispatchEvent(new w.Event('beforeunload'));quiet(on);
  });
});
test('Leaving waits for the last note handed over before it is ended',()=>{
  const out=new MidiOut(),log=[];out.port={send:(b,at)=>log.push(b[0]&0xf0)};
  const at=performance.now()+200;out.play({pitch:60,velocity:90,channel:0,sendProgram:false},at,1000);log.length=0;
  const held=[];out.leave(ms=>{held.push(ms);log.push('hold');});
  assert.ok(held[0]>150&&held[0]<=205);assert.ok(log.indexOf('hold')<log.lastIndexOf(0x80));assert.equal(log.at(-1),'hold');
  assert.equal(new MidiOut().leave(()=>assert.fail()),undefined,'without a cable nothing is held');
});
test('MIXER: a fader is heard at once, kept with one UNDO, and a snapshot brings it back',async()=>{
  const access=cables('one');
  await app(access,async({w,$,connect,openStudio})=>{
    await openStudio();connect('A','one');const sent=access.outputs.get('one').sent;
    w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'m',bubbles:true}));assert.equal($('mixer').hidden,false);
    const strip=i=>w.document.querySelectorAll('.strip')[i],value=i=>strip(i).querySelector('.strip-value').value;
    const drag=(i,...values)=>{const f=strip(i).querySelector('[type=range]');for(const v of values){f.value=v;f.dispatchEvent(new w.Event('input',{bubbles:true}));}f.dispatchEvent(new w.Event('change',{bubbles:true}));};
    assert.equal(value(0),'\u2013','nothing is sent for a channel nobody has set');
    sent.length=0;drag(0,90,80);assert.deepEqual(sent,[[0xb0,7,90],[0xb0,7,80]]);assert.equal(value(0),'80');
    $('addSnap').click();drag(0,20);assert.equal(value(0),'20');
    w.document.querySelector('[data-snap="0"]').click();assert.equal(value(0),'80');
    sent.length=0;$('undo').click();assert.equal(value(0),'20');assert.ok(sent.some(m=>String(m)==='176,7,20'),'the synth goes back too');
    for(const i of [0,1])strip(i).querySelector('.strip-group').click();drag(0,30);assert.deepEqual([value(0),value(1)],['30','110']);
    $('mixerControl').value='10';$('mixerControl').onchange({target:$('mixerControl')});assert.equal(value(0),'\u2013');
  });
});
test('Ghosts of the selected track sound along as you play, with their own channel, transposition and delay',async()=>{
  const access=cables('one','piano');access.outputs.delete('piano');
  const port=access.outputs.get('one'),sent=port.sent;port.send=function(b,at){this.sent.push([...b,at===undefined?0:Math.round((at-this.now())/10)*10]);};
  await app(access,async({w,$,connect,openStudio})=>{
    port.now=()=>w.performance.now();await openStudio();connect('A','one');
    const menu=(id,text)=>{$(id).dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));};void menu;
    const row=i=>w.document.querySelector(`[data-track="${i}"]`),pick=(el,text)=>{el.dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.startsWith(text)).click();};
    pick(row(1),'Layer on a new track');assert.match($('transportMessage').textContent,/plays along with track 01/);
    const ghost=[...w.document.querySelectorAll('.track-row.ghost')][0];assert.ok(ghost);const id=Number(ghost.dataset.track);
    const set=(field,value)=>{$(field).value=value;$(field).dispatchEvent(new w.Event('change',{bubbles:true}));};
    row(id).click();set('transpose','12');row(1).click();
    const play=(...bytes)=>{sent.length=0;for(const f of access.inputs.get('piano').heard)f({data:bytes,timeStamp:w.performance.now()});return sent.map(m=>m.slice(0,3).join(' '));};
    assert.deepEqual(play(0x90,60,100),['144 60 100','144 72 100']);assert.deepEqual(play(0x80,60,0),['128 60 0','128 72 0']);
    // What you play goes through a rule set first, and some of it can be left out.
    const choose=(el,value)=>{if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('change',{bubbles:true}));};
    choose($('recTransform'),'ready:Double in octaves');
    assert.deepEqual(play(0x90,60,100),['144 60 100','144 72 100','144 48 100','144 60 100']);assert.equal(play(0x80,60,0).length,4);
    choose($('recTransform'),'ready:Modulation wheel to volume');assert.deepEqual(play(0xb0,1,50),['176 7 50'],'once on a channel, however many layers');
    choose($('recTransform'),'');choose(w.document.querySelector('[data-skip="bend"]'),true);assert.deepEqual(play(0xe0,0,90),[]);assert.deepEqual(play(0xb0,1,50),['176 1 50']);
  });
});

test('What is held down lights up on the piano and in the matrix, and goes out again',()=>app(null,async({w,$})=>{
  const lit=()=>[...$('keyboard').querySelectorAll('.down')].map(k=>k.dataset.key).join(' ');
  const key=(type,code)=>w.document.body.dispatchEvent(new w.KeyboardEvent(type,{code,bubbles:true,cancelable:true}));
  $('keysPiano').click();key('keydown','KeyA');key('keydown','KeyD');
  assert.equal(lit(),'60 64');assert.equal($('matrixHeld').children.length,2);
  key('keyup','KeyA');assert.equal(lit(),'64');key('keyup','KeyD');assert.equal(lit(),'');
  // The keys on the screen: letting go of the mouse button ends the note too.
  $('keyboard').getBoundingClientRect=()=>({left:0,top:0,width:640,height:30});
  const mouse=type=>$('keyboard').dispatchEvent(new w.MouseEvent(type,{button:0,clientX:300,clientY:5,bubbles:true,cancelable:true}));
  mouse('pointerdown');assert.notEqual(lit(),'');mouse('pointerup');assert.equal(lit(),'');
}));

test('Delete after a click in the matrix takes the note, whatever had the focus',()=>app(null,async({w,$})=>{
  const notes=()=>$('matrix').querySelectorAll('[data-matrix-note]').length,all=notes();
  const press=target=>target.dispatchEvent(new w.MouseEvent('pointerdown',{button:0,bubbles:true,cancelable:true}));
  const del=()=>w.document.activeElement.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));
  $('matrix').setPointerCapture=()=>{};
  const row=()=>$('trackList').querySelector('[data-track="1"]');
  row().focus();press($('matrix').querySelector('[data-matrix-note]'));del();assert.equal(notes(),all-1);
  $('undo').click();
  press($('matrix').querySelector('[data-matrix-note]'));$('keysPiano').focus();press($('keysPiano'));del();
  assert.equal(notes(),all-1,'KEYS in between changes nothing');$('undo').click();
  press(row());row().focus();del();assert.equal(notes(),0,'on the track it still clears the track');
}));

test('FORMAT and Grid have the triplets, and the beats keep their lines',()=>app(null,async({w,$})=>{
  const pick=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  assert.deepEqual([...$('format').options].map(o=>o.textContent),['1/32','1/24','1/16','1/12','1/8','1/6','1/4']);
  assert.deepEqual([...$('grid').options].map(o=>o.textContent),['1/96 (64T)','1/64','1/48 (32T)','1/32','1/24 (16T)','1/16','1/12 (8T)','1/8','1/6 (4T)','1/4']);
  const marks=()=>[...$('eventTimeRuler').children].map(m=>m.className.replace('tick ','')).join(' ');
  pick('format','64');assert.equal($('grid').value,'48','Grid is its own');
  assert.equal(marks(),'bar div div beat div div beat div div','3/4 in 1/12');
  pick('grid','8');assert.equal($('format').value,'64');pick('format','128');
  assert.equal(marks(),'bar div beat div beat div'.replace('beat div beat div','beat div beat div'),'1/6 goes across the beats');
}));

test('The editor shows notes where QUANTIZE and GROOVE put them, and a ghost what it plays',()=>app(null,async({w,$})=>{
  const cells=n=>[...$('eventRows').querySelectorAll('[data-note]')][n].querySelectorAll('td');
  const place=n=>[1,2,3,4].map(i=>cells(n)[i].textContent).join(' ');
  const pick=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  const type=(n,i,text)=>{const click=()=>cells(n)[i].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));if(!cells(n)[i].closest('.selected'))click();click();const cell=cells(n)[i],input=cell.querySelector('input');input.value=text;input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));};
  type(1,4,'31');const raw=place(1);assert.match(raw,/ 31$/);
  pick('trackGroove','16 F');const heard=place(1);assert.notEqual(heard,raw);
  assert.match(cells(1)[0].closest('tr').title,/Played at/);
  assert.ok(cells(1)[0].closest('.elsewhere'));assert.ok(!cells(0)[0].closest('.elsewhere'),'one that stays keeps its colour');
  // A new pitch leaves the time alone, so without the groove the note is where it was.
  type(1,7,'C4');assert.equal(place(1),heard);pick('trackGroove','');assert.equal(place(1),raw);
  // A new place is a new place.
  pick('trackGroove','16 F');type(1,1,'2');pick('trackGroove','');assert.ok(![...$('eventRows').querySelectorAll('[data-note]')].some((r,i)=>place(i)===raw));
  // The ghost.
  const all=$('eventRows').querySelectorAll('[data-note]').length;
  $('trackList').querySelector('[data-track="9"]').click();$('ghostOf').click();
  [...$('ghostGrid').querySelectorAll('[data-ghost]')].find(b=>b.dataset.ghost==='p1:1').click();
  assert.equal($('eventRows').querySelectorAll('[data-note]').length,all);assert.ok($('eventWindow').classList.contains('of-ghost'));
  cells(0)[7].dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true,cancelable:true}));
  assert.ok(!$('eventRows').querySelector('input'));assert.match($('transportMessage').textContent,/EDIT makes it a real track/);
  $('trackList').querySelector('[data-track="1"]').click();assert.ok(!$('eventWindow').classList.contains('of-ghost'));
}));

test('What the settings of a track make of its notes stands beside them',()=>app(null,async({w,$})=>{
  const row=()=>$('eventRows').querySelector('[data-note]'),heard=()=>[6,7,8].map(i=>row().cells[i].dataset.heard||'').join('/');
  const set=(id,value)=>{$(id).value=value;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  assert.equal(heard(),'//');const name=row().cells[7].textContent,loud=row().cells[8].textContent;
  set('transpose','12');set('velocityOffset','-20');
  assert.equal(heard(),`/${name.replace(/\d/,d=>+d+1)}/${loud-20}`);
  assert.equal(row().cells[7].textContent,name,'what is stored is still there to edit');
  set('trackLowest','G8');assert.match(heard(),/silent/);
}));

test('A note that QUANTIZE has moved has the colour of a moved note',()=>app(null,async({w,$})=>{
  const moved=()=>$('eventRows').querySelectorAll('.elsewhere').length;
  const value=$('trackQuantize');value.value='192';
  const before=moved();value.dispatchEvent(new w.Event('change',{bubbles:true}));
  assert.equal(before,0);assert.ok(moved()>0);
  assert.equal(moved(),[...$('eventRows').querySelectorAll('[data-note]')].filter(x=>/Played at/.test(x.title)).length);
}));

test('The strip beside the matrix shows velocity or a controller, or nothing',()=>app(null,async({w,$})=>{
  const choose=(id,text)=>{$(id).click();[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.includes(text)).click();};
  const beams=()=>$('levels').querySelectorAll('.beam').length,shown=()=>$('levels').closest('.matrix-panel').classList.contains('with-levels');
  assert.equal(beams(),$('eventRows').querySelectorAll('[data-note]').length);assert.ok(shown());
  $('addControl').value='control:1:0';$('addControl').dispatchEvent(new w.Event('change',{bubbles:true}));
  choose('levelsPick','Modulation');assert.equal(beams(),1);assert.equal($('levelsHeading').textContent,'MODULATION');
  // Drawing: 126 of 132 wide is the whole range, a quarter note is 44 high.
  $('levels').getBoundingClientRect=()=>({left:0,top:0,width:132,height:Number($('levels').getAttribute('height'))});
  const point=(type,x,y,button=0)=>{const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button});Object.defineProperty(e,'pointerId',{value:1});$('levels').dispatchEvent(e);};
  const values=()=>[...$('levels').querySelectorAll('.beam title')].map(t=>Number(t.textContent.split(' ').at(-1)));
  point('pointerdown',63,23);point('pointermove',126,43);point('pointerup',126,43);
  assert.equal(beams(),3);assert.ok(values()[1]>60&&values()[2]>values()[1],'a rising line');
  point('pointerdown',63,23,2);point('pointermove',63,43,2);point('pointerup',63,43,2);
  assert.equal(beams(),1,'the right button wipes');
  choose('levelsPick','OFF');assert.ok(!shown());assert.equal(beams(),0);
}));

test('FILTER hides kinds of event from the list, and nothing unseen is deleted',()=>app(null,async({w,$})=>{
  const row=text=>[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.includes(text));
  const count=()=>[$('eventRows').querySelectorAll('[data-note]:not([data-control])').length,$('eventRows').querySelectorAll('[data-control]').length];
  const add=value=>{$('addControl').value=value;$('addControl').dispatchEvent(new w.Event('change',{bubbles:true}));};
  const [notes]=count();add('control:1:0');add('bend:0:64');assert.deepEqual(count(),[notes,2]);
  $('eventFilter').click();assert.ok(!row('Volume'),'only what is in the track');
  row('Pitch bend').click();assert.deepEqual(count(),[notes,1]);assert.ok($('eventFilter').classList.contains('on'));
  assert.ok(!w.document.querySelector('#eventRows tr.selected'),'the hidden bend is not selected any more');
  row('Notes').click();assert.deepEqual(count(),[0,1],'the menu stays for the next choice');
  $('selectAll').click();$('eventRows').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));assert.deepEqual(count(),[0,0]);
  if(!w.document.querySelector('.ask-menu'))$('eventFilter').click();
  row('Show all').click();assert.deepEqual(count(),[notes,1]);assert.ok(!$('eventFilter').classList.contains('on'));
}));

test('A chord shares one bar in the strip, and a selected note is alone in it',()=>app(null,async({w,$})=>{
  const song=()=>[...$('levels').querySelectorAll('.beam')].map(b=>({id:b.dataset.beam,y:Number(b.getAttribute('y')),tall:Number(b.getAttribute('height')),value:Number(b.textContent.split(' ').at(-1))}));
  const row=()=>[...$('eventRows').querySelectorAll('[data-note]')];
  // The second note goes where the first is.
  const place=[1,2,3,4].map(i=>row()[0].cells[i].textContent);
  for(const i of [1,2,3,4]){
    const id=row()[1].dataset.note,cell=()=>row().find(r=>r.dataset.note===id).cells[i];
    if(cell().textContent===place[i-1])continue;
    const click=()=>cell().dispatchEvent(new w.MouseEvent('click',{bubbles:true}));if(!cell().closest('.selected'))click();click();
    const input=cell().querySelector('input');input.value=place[i-1];input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  }
  const ids=row().slice(0,2).map(r=>r.dataset.note),y=5;
  $('levels').getBoundingClientRect=()=>({left:0,top:0,width:132,height:Number($('levels').getAttribute('height'))});
  const pick=i=>$('eventRows').querySelectorAll('[data-note]')[i].cells[5].dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  const point=(type,x)=>{const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y});Object.defineProperty(e,'pointerId',{value:1});$('levels').dispatchEvent(e);};
  const drag=(from,to)=>{point('pointerdown',from);point('pointermove',to);point('pointerup',to);};
  const chord=()=>song().filter(n=>ids.includes(n.id)),value=id=>Number(row().find(r=>r.dataset.note===id).cells[8].textContent);
  pick(1);assert.deepEqual(chord().map(n=>n.id),[ids[1]],'the selected note is alone');
  const other=value(ids[0]);drag(20,50);assert.equal(value(ids[1]),50);assert.equal(value(ids[0]),other);
  pick(2);const [loud,soft]=chord();assert.equal(loud.y,soft.y);assert.equal(soft.value,50,'the softest lies on top');
  assert.equal($('levels').querySelectorAll('.shaded').length,2);
  // Dragged by its shade, a note goes without the other. Equal notes go together.
  drag(20,other/127*126);assert.equal(value(ids[1]),other);assert.equal(value(ids[0]),other);
  drag(20,30);assert.equal(value(ids[0]),30);assert.equal(value(ids[1]),30);
  $('levelsSplit').dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
  assert.match($('levels').getAttribute('viewBox'),/^0 0 152 /);
}));
