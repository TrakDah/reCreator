import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createPattern,repatchChannel} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {lanesOf,setLane,addLanes,setSplit,placeLane,removeLane,drumKit,groupOf,isLaneKey,laneTitle,inLane,paint,wipe,raise,shift,copyLane,convertLane,clearClashes,valueOf} from '../dist/modules/hyper.js';

const n=(id,tick,pitch=36,velocity=90,length=24)=>({id,tick,length,pitch,velocity});
const c=(id,tick,data1,data2,type='control')=>({id,tick,type,data1,data2});
const held=(events,controls=[])=>({events,controls});
const keys=list=>list.map(x=>x.key).join(' ');
function drums(events=[],controls=[]){
  const song=createDemo(),pattern=createPattern(9),track=pattern.tracks[0];
  song.patterns.push(pattern);Object.assign(track,{channel:9,events,controls});return {song,track};
}

test('A track gets a lane for everything in it, and drums one for each note',()=>{
  const {song,track}=drums([n('a',0),n('b',0,42),n('e',9,36)],[c('p',0,10,64),c('v',0,7,100),c('w',0,0,64,'bend')]);
  assert.equal(keys(lanesOf(song,track)),'note:42 note:36 control:7 control:10 bend');
  track.channel=3;assert.equal(keys(lanesOf(song,track)),'note control:7 control:10 bend');
  setSplit(song,track,true);assert.equal(keys(lanesOf(song,track)),'note:42 note:36 control:7 control:10 bend');
  assert.equal(laneTitle('note:36',true),'Kick');assert.equal(laneTitle('note:36'),'C1');
  for(const good of ['note','note:0','control:127','bend','program','keypressure:60'])assert.ok(isLaneKey(good),good);
  for(const bad of ['note:128','control','bend:1','x','note:1:2','note:'+1.5,'toString'])assert.ok(!isLaneKey(bad),bad);
});
test('Names, grids and order belong to the channel and are saved with the song',()=>{
  const {song,track}=drums([n('a',0),n('b',0,42)]);
  setLane(song,track,'note:36',{name:'Bastrumma',grid:96});placeLane(song,track,'note:36',0);
  assert.equal(keys(lanesOf(song,track)),'note:36 note:42');
  const other=song.patterns[0].tracks[5];Object.assign(other,{channel:9,port:track.port,events:[]});
  assert.equal(lanesOf(song,other)[0].name,'Bastrumma','the same sound in another pattern');
  const back=openRson(saveRson(song)).song;assert.deepEqual(back.lanes,song.lanes);
  back.lanes['A:9'].list.push({key:'note:200'});assert.throws(()=>saveRson(back),/HYPER EDIT/);
  setLane(song,track,'note:36',{name:''});assert.equal(lanesOf(song,track)[0].name,undefined);
  repatchChannel(song,'A',9,'B');assert.ok(song.lanes['B:9']&&!song.lanes['A:9']);
});
test('Lanes are added once, and only setups can be removed',()=>{
  const {song,track}=drums([n('a',0)]);
  addLanes(song,track,drumKit());assert.equal(lanesOf(song,track).length,10);
  assert.throws(()=>addLanes(song,track,[{key:'note:36'}]),/already/);
  removeLane(song,track,'note:49');assert.equal(lanesOf(song,track).length,9);
  assert.deepEqual(groupOf(lanesOf(song,track),'note:42'),['note:46']);
  assert.deepEqual(groupOf(lanesOf(song,track),'note:46'),['note:42']);
  assert.deepEqual(groupOf(lanesOf(song,track),'note:36'),[]);
});
test('A stroke fills the grid, changes what is there, and leaves its source alone',()=>{
  const start=held([n('a',50,42,10),n('k',0)]);
  const out=paint(start,'note:42',{tick:0,value:20},{tick:191,value:100},{draw:true,grid:48,end:768});
  assert.deepEqual(inLane(out,'note:42').map(e=>e.tick),[0,50,96,144]);
  assert.deepEqual(inLane(out,'note:42').map(valueOf),[20,41,60,80]);
  assert.equal(out.events.find(e=>e.id==='k').velocity,90);assert.equal(start.events[0].velocity,10);
  const again=paint(out,'note:42',{tick:100,value:64},{tick:100,value:64},{draw:true,grid:48});
  assert.equal(again.events.length,out.events.length);assert.equal(inLane(again,'note:42')[2].velocity,64);
  const only=paint(start,'note:42',{tick:0,value:0},{tick:700,value:0},{reach:10});
  assert.equal(only.events.length,2);assert.equal(only.events[0].velocity,1,'a velocity of 0 would end the note');
  assert.equal(paint(held([]),'note:42',{tick:760,value:9},{tick:900,value:9},{draw:true,grid:48,length:96,end:768}).events[0].length,48);
  assert.equal(paint(held([]),'note',{tick:0,value:9},{tick:90,value:9},{draw:true,grid:48}).events.length,0,'all notes has no pitch to add');
  assert.deepEqual(paint(held([]),'note:42',{tick:59,value:9},{tick:59,value:9},{draw:true,grid:48,phase:11}).events.map(e=>e.tick),[59],'without SNAP');
});
test('Controllers, bends and one-byte events keep their form',()=>{
  const draw=key=>paint(held([]),key,{tick:0,value:70},{tick:0,value:70},{draw:true,grid:48}).controls[0];
  const form=({type,data1,data2})=>[type,data1,data2];
  assert.deepEqual(form(draw('control:7')),['control',7,70]);assert.deepEqual(form(draw('bend')),['bend',0,70]);
  assert.deepEqual(form(draw('program')),['program',70,0]);assert.deepEqual(form(draw('keypressure:60')),['keypressure',60,70]);
  assert.deepEqual(form(raise(held([],[c('w',0,33,64,'bend')]),'bend',-4).controls[0]),['bend',0,60]);
});
test('An open hi-hat takes the closed one away, and nothing else',()=>{
  const start=held([n('a',0,42),n('b',48,42),n('k',0)]);
  const out=paint(start,'note:46',{tick:3,value:99},{tick:3,value:99},{draw:true,grid:48,silence:['note:42']});
  assert.deepEqual(out.events.map(e=>e.pitch+'/'+e.tick).sort(),['36/0','42/48','46/0']);
  const both=held([n('a',0,42),n('b',50,42),n('o',3,46),n('p',400,46)]);
  assert.deepEqual(clearClashes(both,'note:46',['note:42']).events.map(e=>e.id),['b','o','p']);
});
test('Wiping, raising, moving, copying and turning into something else',()=>{
  const start=held([n('a',0),n('b',24),n('d',48),n('x',24,42)]);
  assert.deepEqual(wipe(start,'note:36',10,30).events.map(e=>e.id),['a','d','x']);
  assert.deepEqual(wipe(start,'note:36',0,60,{only:48}).events.map(e=>e.id),['b','x']);
  assert.deepEqual(raise(start,'note:36',50).events.map(valueOf),[127,127,127,90]);
  assert.deepEqual(shift(start,'note:36',-24,768).events.map(e=>e.tick),[0,0,24,24]);
  const copied=copyLane(start,'note:36','note:42');
  assert.equal(inLane(copied,'note:42').length,3,'one at the same place is replaced');assert.equal(new Set(copied.events.map(e=>e.id)).size,copied.events.length);
  assert.deepEqual(convertLane(start,'note:36','note:38').events.filter(e=>e.pitch===38).map(e=>e.id),['a','b','d']);
  const volume=convertLane(start,'note:36','control:7');assert.equal(volume.events.length,1);assert.deepEqual(volume.controls.map(valueOf),[90,90,90]);
  assert.throws(()=>copyLane(start,'note:36','note'),/one note/);
});

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-hyper'],{cwd:root});
const html=readFileSync(root+'.test-build-hyper/START-reCreator.html','utf8');
const pages=[];
function open(store={}){
  const dom=new JSDOM(html,{runScripts:'dangerously',url:'https://test.local/',beforeParse(w){
    Object.assign(w,{TextEncoder,TextDecoder,structuredClone,requestAnimationFrame:()=>0});
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
    w.Element.prototype.scrollIntoView=()=>{};
    for(const [k,v] of Object.entries(store))w.localStorage.setItem(k,v);
  }});
  const w=dom.window,$=id=>w.document.getElementById(id);pages.push(w);$('midiOut').click();
  const mouse=(target,type,x,y,more={})=>{const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,...more});e.pointerId=1;target.dispatchEvent(e);};
  return {w,$,mouse,text:()=>$('transportMessage').textContent,names:()=>[...w.document.querySelectorAll('.lane-name')].map(x=>x.textContent),
    key:(k,at=w.document.body)=>at.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true})),
    row:t=>[...w.document.querySelectorAll('.ask-menu button')].find(b=>b.textContent.startsWith(t)),
    beams:()=>w.document.querySelectorAll('.beam').length};
}
test.after(()=>pages.forEach(w=>w.close()));

test('In the page: draw, wipe, cancel, undo, copy a lane',()=>{
  const p=open();p.$('newSong').click();p.$('viewHyper').click();
  assert.equal(p.$('matrixScroll').hidden,true);
  p.$('addLane').click();p.row('Whole drum kit').click();assert.equal(p.names().length,10);assert.equal(p.names()[9],'Kick');
  const lanes=p.$('hyperLanes'),y=9*30+13,step=48*.3;
  const stroke=(from,to,more={},end='pointerup')=>{p.mouse(lanes,'pointerdown',from,y,more);p.mouse(lanes,'pointermove',to,y,more);if(end)p.mouse(p.w,end,to,y,more);};
  stroke(1,step*3+2);assert.equal(p.beams(),4);assert.match(p.text(),/Kick: 4 added/);
  stroke(step+3,step+3,{button:2});assert.equal(p.beams(),3);
  stroke(1,step*3,{button:2},null);assert.equal(p.beams(),0);p.key('Escape');assert.equal(p.beams(),3,'Escape leaves the notes');
  p.mouse(p.w,'pointerup',1,y);assert.equal(p.beams(),3);
  p.$('undo').click();assert.equal(p.beams(),4);
  const kick=[...p.w.document.querySelectorAll('.lane-name')][9];
  p.mouse(kick,'pointerdown',5,y);p.mouse(p.w,'pointermove',5,8*30+15);p.mouse(p.w,'pointerup',5,8*30+15);
  assert.match(p.text(),/4 copied from Kick to Snare/);assert.equal(p.beams(),8);
});
test('The lanes change height by their edge and by the wheel, and keep it',()=>{
  const p=open();p.$('newSong').click();p.$('viewHyper').click();p.$('addLane').click();p.row('Whole drum kit').click();
  const all=s=>[...p.w.document.querySelectorAll(s)],high=()=>parseInt(all('.lane-head')[0].style.height);assert.equal(high(),30);
  const edge=all('.lane-size')[1];p.mouse(edge,'pointerdown',5,60);p.mouse(p.w,'pointermove',5,100);p.mouse(p.w,'pointerup',5,100);
  assert.equal(high(),50);assert.equal(p.w.localStorage.getItem('recreator.laneHeight'),'50');
  const wheel=(target,deltaY,more={})=>target.dispatchEvent(new p.w.WheelEvent('wheel',{bubbles:true,cancelable:true,deltaY,ctrlKey:true,...more}));
  wheel(all('.lane-name')[0],100);assert.equal(high(),43);wheel(p.$('hyperLanes'),-100,{shiftKey:true});assert.equal(high(),49);
  const zoom=p.$('hyperRuler').getAttribute('width');wheel(p.$('hyperLanes'),-100);assert.equal(high(),49);assert.notEqual(p.$('hyperRuler').getAttribute('width'),zoom);
  for(let i=0;i<20;i++)wheel(all('.lane-name')[0],100);assert.equal(high(),24);
  assert.equal(open({'recreator.laneHeight':'50'}).$('viewHyper').click(),undefined);
});
test('A click selects an event without changing it, and J switches',()=>{
  const p=open();const editor=p.$('eventWindow');
  p.key('j',editor);assert.equal(p.$('hyper').hidden,false);
  const before=p.$('eventRows').textContent;p.mouse(p.$('hyperLanes'),'pointerdown',2,45);p.mouse(p.w,'pointerup',2,45);
  assert.equal(p.$('eventRows').textContent,before);assert.ok(p.w.document.querySelector('.beam.selected'));
  p.key('j',editor);assert.equal(p.$('matrixScroll').hidden,false);
});
test('New and the next start use the kept setup, without the music, or the whole song',()=>{
  const p=open(),menu=()=>p.mouse(p.$('newSong'),'contextmenu',5,5);
  p.$('viewHyper').click();p.$('addLane').click();p.row('Pitch bend').click();
  menu();assert.equal(p.row('The demo again'),undefined);p.row('This setup, no music').click();assert.match(p.text(),/this setup/);
  const kept=p.w.localStorage.getItem('recreator.start'),song=openRson(kept).song;
  assert.ok(song.patterns.every(x=>x.tracks.every(t=>!t.events.length)));assert.equal(song.patterns[0].tracks[0].name,'Elise');assert.equal(song.beatsPerBar,3);
  const next=open({'recreator.start':kept});next.$('viewHyper').click();
  assert.deepEqual(next.names(),['All notes','Pitch bend']);assert.equal(next.$('sessionName').textContent,'NEW SONG');assert.equal(next.$('undo').disabled,true);
  next.mouse(next.$('newSong'),'contextmenu',5,5);next.row('Open the demo').click();next.$('newSong').click();assert.deepEqual(next.names(),['All notes','Pitch bend']);
  menu();p.row('This whole song').click();
  const whole=open({'recreator.start':p.w.localStorage.getItem('recreator.start')});assert.match(whole.$('eventRows').textContent,/NOTE/);
  menu();p.row('The demo again').click();assert.equal(p.w.localStorage.getItem('recreator.start'),null);
  const broken=open({'recreator.start':'{oops'});assert.match(broken.$('eventRows').textContent,/NOTE/,'a broken one never stops the program');
});
