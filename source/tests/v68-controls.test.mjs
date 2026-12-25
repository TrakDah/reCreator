import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {inspectSon,applyPortPlan} from '../dist/modules/son.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {exportMidi} from '../dist/modules/midi.js';
import {compile,swapTracks,clearTrack,studioRows,trackOf} from '../dist/modules/model.js';
import {MidiOut} from '../dist/modules/midiout.js';
import {AudioEngine} from '../dist/modules/audio.js';

const real=()=>inspectSon(new Uint8Array(readFileSync(new URL('./TEST.SON',import.meta.url))),'TEST.SON');
const at=(song,number,id)=>song.patterns.find(p=>p.number===number).tracks[id-1];
const cc=(id,tick,data1,data2,more={})=>({id,tick,type:'control',data1,data2,...more});

test('A .SON brings its controllers, each on the channel it was meant for',{skip:!existsSync(new URL('./TEST.SON',import.meta.url))},()=>{
  const {song}=real();
  assert.deepEqual(at(song,1,5).controls.slice(0,2).map(c=>[c.tick,c.type,c.data1,c.data2]),
    [[48,'control',10,127],[144,'control',10,0]]);
  const setup=at(song,6,9);                       // no notes at all, four channels in one track
  assert.equal(setup.events.length,0);
  assert.ok(setup.name,'a track with only controllers keeps its name');
  assert.deepEqual(setup.controls.map(c=>[(c.channel??setup.channel)+1,c.data1,c.data2]),
    [[1,7,110],[2,7,110],[13,7,127],[14,7,127]]);
  const reopened=openRson(saveRson(song)).song;
  assert.deepEqual(at(reopened,6,9).controls,setup.controls);
});

test('Folding to one synth takes the controllers along',{skip:!existsSync(new URL('./TEST.SON',import.meta.url))},()=>{
  const {song,report}=real(),plan=report.portPlan;
  applyPortPlan(song,plan);
  const setup=at(song,6,9);
  assert.equal(setup.port,'A');
  assert.deepEqual(setup.controls.map(c=>c.channel??setup.channel),['B:0','B:1','B:12','B:13'].map(k=>plan.map.get(k)));
});

test('Controllers are played, looped and muted like the track they are in',()=>{
  const song=createDemo(),p=song.patterns[0],t=p.tracks[0];
  t.controls=[cc('c1',0,7,90),cc('c2',500,10,0,{channel:4})];
  const play=()=>compile(song,{scope:'pattern',patternId:p.id}).controls.map(c=>[c.tick,c.channel,c.data1,c.data2]);
  assert.deepEqual(play(),[[0,t.channel,7,90],[500,4,10,0]]);
  assert.equal(compile(song,{scope:'pattern',patternId:p.id,muted:[1]}).controls.length,0);
  t.loop=2;                                       // the second event is past the loop
  assert.deepEqual([...new Set(play().map(c=>c[2]))],[7]);
  assert.ok(play().length>1);
});

test('Starting in the middle first sets what the song would have set by then',()=>{
  const e=new AudioEngine(),sent=[];
  e.setSink({play:n=>sent.push(['note',n.tick]),control:c=>sent.push([c.type,c.data1,c.data2]),allNotesOff(){}});
  const on={port:'A',channel:0};
  e.timeline={start:0,end:2000,notes:[{tick:1000,length:50,port:'A',channel:0,pitch:60,velocity:90}],
    controls:[{...on,type:'control',data1:7,data2:20,tick:0},{...on,type:'control',data1:7,data2:80,tick:500},
      {...on,type:'program',data1:36,data2:0,tick:10},{...on,type:'control',data1:10,data2:5,tick:1000},
      {...on,type:'bend',data1:0,data2:10,tick:1500}]};
  e.position=1000;e.begin();e.ticker.stop();e.playing=false;
  assert.deepEqual(sent,[['control',7,80],['program',36,0],['bend',0,64],['control',10,5],['note',1000]]);
});

test('The bytes go out just ahead of the note',()=>{
  const out=new MidiOut(),sent=[];
  const device={id:'x',name:'x',send:(b,when)=>sent.push([b,when])};
  out.access={outputs:{values:()=>[device].values()},inputs:{values:()=>[].values()}};
  out.route({A:'x'});sent.length=0;
  const when=performance.now()+1000;
  out.control({port:'A',channel:2,type:'bend',data1:3,data2:64},when);
  out.control({port:'A',channel:2,type:'program',data1:36,data2:0},when);
  assert.deepEqual(sent[0],[[0xe2,3,64],when-1]);
  assert.deepEqual(sent[1],[[0xc2,36],when-8]);
});

test('MIDI export carries them, also from tracks without notes',()=>{
  const song=createDemo();
  song.patterns[0].tracks[9].controls=[cc('c1',0,7,99,{channel:11})];
  song.arrangement=[{...song.arrangement[0],start:0,muted:[],patternId:song.patterns[0].id}];
  const bytes=Buffer.from(exportMidi(song));
  assert.ok(bytes.includes(Buffer.from([0xbb,7,99])));
});

test('Swapping and clearing tracks leaves nothing behind',()=>{
  const song=createDemo(),p=song.patterns[0],a=trackOf(p,1),b=trackOf(p,2);
  Object.assign(a,{port:'C',quantize:48,controls:[cc('c1',0,7,1)]});
  swapTracks(song,p,1,2);
  assert.deepEqual([b.port,b.quantize,b.controls.length,b.id],['C',48,1,2]);
  assert.equal(a.controls,undefined);
  clearTrack(song,p,2);
  assert.deepEqual(b.controls,[]);
  b.controls=[cc('c2',0,7,1)];b.port='D';
  assert.ok(studioRows(song).some(r=>r.port==='D'),'a channel with only controllers is in use');
});

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-controls'],{cwd:root});
const html=readFileSync(root+'.test-build-controls/START-reCreator.html','utf8');
test('Events can be added, edited, hidden and deleted in the list',()=>{
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const w=dom.window,$=s=>w.document.querySelector(s),rows=()=>w.document.querySelectorAll('[data-control]').length;
  const notes=w.document.querySelectorAll('[data-note]').length;
  const add=$('#addControl');add.value='control:10:64';add.dispatchEvent(new w.Event('change'));
  assert.equal(rows(),1);
  const edit=(kind,value)=>{$(`[data-control] [data-edit="${kind}"]`).click();
    const input=$('.cell-edit');input.value=value;input.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));};
  edit('d2','20');edit('chan','5');edit('bar','2');
  assert.deepEqual([...$('[data-control]').cells].slice(1).map(c=>c.textContent),
    ['2','1','1','1','CONTROL','5','10','20','Pan']);
  edit('d2','200');
  assert.equal($('[data-control] [data-edit="d2"]').textContent,'20','out of range is refused');
  const kind=text=>[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.includes(text)).click();
  $('#eventFilter').click();kind('Pan');assert.equal(rows(),0);kind('Show all');
  assert.ok(!$('#eventRows tr.selected'),'what was hidden is not selected any more');
  $('[data-control] td:nth-child(6)').dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
  $('#eventRows tr').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));
  assert.equal(rows(),0);
  assert.equal(w.document.querySelectorAll('[data-note]').length,notes,'the notes are untouched');
  $('#undo').click();assert.equal(rows(),1);
  w.close();
});
