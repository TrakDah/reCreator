import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {compile,createPattern,addEntry,trackOf,ensurePattern,PPQ} from '../dist/modules/model.js';
import {placeTrack,mergeTrack,dropTrack,copyPattern,copySegment,cutInside,cutOutside,reverseInside,cutAndMove,insertAndMove,extractLine,extractAllLines,slotIsFree,clipSpan} from '../dist/modules/copy.js';

const BAR=PPQ*4;
let n=0;
const note=(tick,pitch=60,length=48,velocity=100)=>({id:`t-${++n}`,tick,pitch,length,velocity});
function blank(){const p=createPattern(1);return {song:{bpm:120,beatsPerBar:4,patterns:[p],arrangement:[]},p};}
const heard=(song,p)=>compile(song,{scope:'pattern',patternId:p.id}).notes.map(x=>`${x.tick}/${x.pitch}/${x.velocity}/${x.length}`).sort();

test('A copied track is independent and keeps its settings',()=>{
  const {song,p}=blank(),a=trackOf(p,1);
  Object.assign(a,{name:'Bass',channel:4,port:'C',transpose:12,delay:7,events:[note(0)],controls:[{id:'c-1',tick:5,type:'control',data1:7,data2:90}]});
  dropTrack(song,p,1,5,'copy');
  const b=trackOf(p,5);
  assert.deepEqual([b.id,b.name,b.channel,b.port,b.transpose,b.delay],[5,'Bass',4,'C',12,7]);
  assert.notEqual(b.events[0].id,a.events[0].id);assert.notEqual(b.controls[0].id,a.controls[0].id);
  b.events[0].pitch=1;assert.equal(a.events[0].pitch,60);
});
test('Merging tracks with different settings sounds as both did',()=>{
  const {song,p}=blank(),a=trackOf(p,1),b=trackOf(p,2);
  Object.assign(a,{name:'A',transpose:12,velocityOffset:-20,delay:10,lowest:50,events:[note(0,60),note(100,40),note(BAR,64)]});
  Object.assign(b,{name:'B',quantize:48,compress:.5,loop:2,events:[note(50,70),note(200,72)]});
  p.tracks[2].name='length';p.tracks[2].events=[note(2*BAR-48,30)];
  // A loop is written out as far as the pattern goes, so compare inside it.
  addEntry(song,p.id,'A',0);addEntry(song,ensurePattern(song,0).id,'A',2*BAR);
  const sounds=()=>compile(song).notes.map(x=>`${x.tick}/${x.pitch}/${x.velocity}/${x.length}`).sort();
  const before=sounds();assert.ok(before.length>8);
  dropTrack(song,p,1,2,'merge');
  assert.deepEqual(sounds(),before);
  assert.ok(slotIsFree(a));
});
test('Settings both tracks share stay as they are',()=>{
  const {song,p}=blank(),a=trackOf(p,1),b=trackOf(p,2);
  Object.assign(a,{transpose:5,quantize:48,events:[note(3)]});Object.assign(b,{transpose:5,quantize:48,events:[note(100)]});
  mergeTrack(song,p,2,a);
  assert.deepEqual([b.transpose,b.quantize,b.events.map(x=>x.tick)],[5,48,[100,3]]);
});
test('A track that a ghost plays is kept when merged, and followed when it replaces',()=>{
  const {song,p}=blank();
  trackOf(p,1).events=[note(0)];trackOf(p,2).events=[note(9)];trackOf(p,3).ghostOf={patternId:p.id,trackId:1};
  assert.equal(dropTrack(song,p,1,2,'merge').kept,true);
  assert.equal(trackOf(p,1).events.length,1);
  dropTrack(song,p,1,2,'replace');
  assert.deepEqual(trackOf(p,3).ghostOf,{patternId:p.id,trackId:2});
  assert.deepEqual(trackOf(p,2).events.map(x=>x.tick),[0]);
});
test('Copying a pattern copies all of it',()=>{
  const {song,p}=blank();p.name='Verse';trackOf(p,1).events=[note(0)];trackOf(p,16).events=[note(9)];
  const q=copyPattern(song,p,7);
  assert.equal(q.number,7);assert.equal(q.name,'Verse');assert.deepEqual(heard(song,q),heard(song,p));
});
test('The three examples of the manual for Segment Copy (18-5, 18-6)',()=>{
  let {song,p}=blank(),t=trackOf(p,1);
  t.events=[note(0,40),note(3*BAR,41),note(4*BAR,42),note(20*BAR,60),note(23*BAR+7,61),note(24*BAR,62)];
  copySegment(song,t,t,{left:20*BAR,right:24*BAR,to:0,copies:1,replace:true});
  assert.deepEqual(t.events.map(x=>[x.tick,x.pitch]).sort((a,b)=>a[0]-b[0]).slice(0,3),[[0,60],[3*BAR+7,61],[4*BAR,42]]);
  t.events=[note(0),note(BAR+96)];
  assert.equal(copySegment(song,t,t,{left:0,right:2*BAR,to:2*BAR,copies:7}),14);
  assert.equal(t.events.length,16);assert.equal(Math.max(...t.events.map(x=>x.tick)),15*BAR+96);
  t.events=[note(0)];copySegment(song,t,t,{left:0,right:48,to:48,copies:31});
  assert.deepEqual(t.events.map(x=>x.tick),Array.from({length:32},(_,i)=>i*48));
});
test('A segment takes its settings into an empty track and says what is wrong',()=>{
  const {song,p}=blank(),t=trackOf(p,1),u=trackOf(ensurePattern(song,2),3);
  Object.assign(t,{name:'Lead',channel:6,events:[note(0)]});
  copySegment(song,t,u,{left:0,right:BAR,to:BAR});
  assert.deepEqual([u.id,u.channel,u.events[0].tick],[3,6,BAR]);
  for(const bad of [{left:5,right:5,to:0},{left:0,right:9,to:0,copies:0},{left:0,right:9,to:-1}])assert.throws(()=>copySegment(song,t,u,bad));
});
test('Cutting, reversing and inserting between two points',()=>{
  const {p}=blank(),t=trackOf(p,1),u=trackOf(p,2);
  const fill=()=>{t.events=[note(0),note(100),note(200),note(300)];u.events=[note(250)];u.controls=[{id:'c',tick:350,type:'control',data1:7,data2:1}];};
  fill();assert.equal(cutInside(t,100,300),2);assert.deepEqual(t.events.map(x=>x.tick),[0,300]);
  fill();assert.equal(cutOutside(t,100,300),2);assert.deepEqual(t.events.map(x=>x.tick),[100,200]);
  fill();reverseInside(t,100,300);assert.deepEqual(t.events.map(x=>x.tick),[0,252,152,300]);
  fill();cutAndMove(p,100,300);assert.deepEqual([t.events.map(x=>x.tick),u.events.length,u.controls[0].tick],[[0,100],0,150]);
  fill();insertAndMove(p,100,300);assert.deepEqual([t.events.map(x=>x.tick),u.events[0].tick,u.controls[0].tick],[[0,300,400,500],450,550]);
});
test('Chords come apart into voices',()=>{
  const {song,p}=blank(),t=trackOf(p,1);t.name='Keys';
  const fill=()=>{t.events=[note(0,60),note(0,64),note(0,67),note(96,62),note(192,59),note(195,65)];};
  fill();assert.deepEqual(extractAllLines(song,p,1),[2,3]);
  assert.deepEqual(p.tracks.slice(0,3).map(x=>x.events.map(e=>e.pitch)),[[67,62,59,65],[64],[60]]);
  const q=blank(),s=trackOf(q.p,1);s.quantize=48;s.name='Keys';s.events=[note(0,60),note(0,64),note(192,59),note(195,65)];
  assert.deepEqual(extractLine(q.song,q.p,1,'lowest'),{track:2,count:2});
  assert.deepEqual(trackOf(q.p,2).events.map(e=>e.pitch),[60,59]);
  assert.equal(clipSpan(song,[{tick:BAR-1},{tick:BAR}]),2*BAR);
});

// ---- in the app -------------------------------------------------------------
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-copy'],{cwd:root});
const html=readFileSync(root+'.test-build-copy/START-reCreator.html','utf8');
function app(run){
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);
  const h={w,d,$,row:i=>d.querySelector(`[data-track="${i}"]`),notes:()=>d.querySelectorAll('#eventRows [data-note]').length,
    press:key=>d.body.dispatchEvent(new w.KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true})),
    said:()=>$('transportMessage').textContent,
    choose:text=>{[...d.querySelectorAll('.ask-menu button')].find(b=>b.textContent.startsWith(text)).click();},
    run:text=>{d.querySelector('.track-row.selected').dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:50,clientY:50}));const find=()=>[...d.querySelectorAll('.ask-menu button')].find(x=>x.textContent.startsWith(text));let b=find();if(!b){[...d.querySelectorAll('.ask-menu button')].filter(b=>b.textContent.includes('\u25b8')).at(-1).click();b=find();}assert.ok(b,text);b.click();},
    drop:(from,to,ctrlKey=false)=>{const e=new w.Event('drop',{bubbles:true,cancelable:true});
      Object.assign(e,{ctrlKey,clientX:5,clientY:5,dataTransfer:{getData:()=>JSON.stringify({kind:'track',id:from})}});h.row(to).dispatchEvent(e);}};
  try{run(h);}finally{w.close();}
}
test('Ctrl C and V copy a track to another pattern, and offer a choice when it is in use',()=>app(h=>{
  const count=h.notes();h.press('c');
  h.row(9).click();h.press('v');assert.equal(h.notes(),count);
  h.press('v');h.choose('Merge');assert.equal(h.notes(),2*count);
  h.press('v');h.choose('Replace');assert.equal(h.notes(),count);
  h.press('v');h.choose('Cancel');assert.equal(h.d.querySelector('.ask-menu'),null);
  h.press('x');assert.equal(h.notes(),0);h.$('undo').click();assert.equal(h.notes(),count);
}));
test('In the editor they copy the selected notes: after themselves, or to the same place elsewhere',()=>app(h=>{
  const count=h.notes();
  h.$('eventWindow').dispatchEvent(new h.w.Event('pointerdown',{bubbles:true}));
  h.$('selectAll').click();h.press('c');h.press('v');assert.equal(h.notes(),2*count);
  assert.match(h.said(),/^Pasted at 5 1/);
  h.press('v');assert.match(h.said(),/^Pasted at 9 1/);
  h.$('undo').click();h.press('v');assert.match(h.said(),/^Pasted at 9 1/);
  h.row(10).click();h.press('v');assert.equal(h.notes(),count);assert.match(h.said(),/^Pasted at 1 1/);
}));
test('Dragging a track: move, Ctrl to copy, a choice on a track in use',()=>app(h=>{
  const count=h.notes();
  h.drop(1,8,true);assert.equal(h.notes(),count);h.row(1).click();assert.equal(h.notes(),count);
  h.drop(1,7);h.row(1).click();assert.equal(h.notes(),0);
  h.drop(7,8);assert.equal(h.d.querySelectorAll('.ask-menu button').length,4);h.choose('Merge');
  assert.equal(h.notes(),2*count);h.row(7).click();assert.equal(h.notes(),0);
}));
test('Segment Copy, pattern functions and New song work, each with one UNDO',()=>app(h=>{
  const count=h.notes(),set=(id,v)=>{h.$(id).value=v;};
  h.run('Segment Copy');assert.ok(h.$('segmentDialog').open);
  assert.equal(h.$('segmentTo').value,h.$('segmentRight').value);
  set('segmentCopies','3');h.$('segmentGo').click();
  assert.equal(h.$('segmentDialog').open,false);assert.equal(h.notes(),4*count);
  h.$('undo').click();assert.equal(h.notes(),count);
  h.run('Segment Copy');set('segmentRight',h.$('segmentLeft').value);h.$('segmentGo').click();
  assert.ok(h.$('segmentDialog').open);assert.match(h.$('segmentNote').textContent,/right limit/);h.$('segmentCancel').click();
  h.run('Duplicate as pattern 05');assert.equal(h.$('patternNumber').value,'05');assert.equal(h.notes(),count);
  h.$('undo').click();
  h.run('Cut Inside Locators');assert.equal(h.notes(),0);h.$('undo').click();
  h.$('newSong').click();assert.equal(h.notes(),0);assert.equal(h.$('patternNumber').value,'01');
  h.$('undo').click();assert.equal(h.notes(),count);
}));
