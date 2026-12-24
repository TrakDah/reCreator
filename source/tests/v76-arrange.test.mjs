import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {compile,createPattern,addEntry,trackOf,ensurePattern,PPQ,entryFrom,entryPoint,effectiveEnd,songStart,songTicks,setOccurrenceLength,duplicateEntry,setChannelFixed,repatchChannel} from '../dist/modules/model.js';
import {insertTime,cutTime,repeatTime,chainToPattern,copySetting,copyBeside,removeAndClose,setEntryName} from '../dist/modules/arrange.js';
import {inspectSon} from '../dist/modules/son.js';
import {saveRson,openRson} from '../dist/modules/rson.js';

const BAR=PPQ*4;
let n=0;
const note=(tick,pitch=60,length=48)=>({id:`e-${++n}`,tick,pitch,length,velocity:100});
// Pattern `number` with one note a beat; the pitch says which pattern and bar it is.
function pattern(song,number,bars,id=1){
  const p=ensurePattern(song,number),t=trackOf(p,id);t.name=`T${number}`;
  t.events=Array.from({length:bars*4},(_,i)=>note(i*PPQ,number*12+Math.floor(i/4)));return p;
}
function make(){
  const song={title:'x',bpm:120,beatsPerBar:4,patterns:[createPattern(1)],arrangement:[]};
  pattern(song,1,8);pattern(song,2,4);pattern(song,3,2);
  return song;
}
const at=(song,p,chain,bar,more={})=>Object.assign(addEntry(song,`p${p}`,chain,(bar-1)*BAR),more);
const heard=song=>compile(song).notes.map(x=>`${x.chain}${x.tick}/${x.pitch}`);
const between=(song,from,to,move=0)=>compile(song).notes.filter(x=>x.tick>=from&&x.tick<to).map(x=>`${x.chain}${x.tick+move}/${x.pitch}`).sort();

test('A cut starts later in the pattern and lets the one before play on',()=>{
  const song=make(),id=song.patterns[1].id;assert.equal(id,'p2');
  at(song,1,'A',1);const b=at(song,2,'A',5,{offset:2*BAR});
  const got=compile(song).notes;
  assert.equal(entryFrom(b),6*BAR);
  assert.deepEqual([...new Set(got.filter(x=>x.tick<6*BAR).map(x=>x.pitch))],[12,13,14,15,16,17]);
  assert.deepEqual([...new Set(got.filter(x=>x.tick>=6*BAR).map(x=>x.pitch))],[26,27]);
});
test('An upbeat ends the one before early, and advanced notes come through',()=>{
  const song=make();at(song,1,'A',1);const b=at(song,2,'A',5,{offset:-2*PPQ});
  trackOf(song.patterns[1],1).delay=-100;
  const ticks=compile(song).notes.map(x=>x.tick);
  assert.ok(!ticks.includes(4*BAR-2*PPQ)&&!ticks.includes(4*BAR-PPQ));
  assert.ok(ticks.includes(4*BAR-100));
  assert.equal(entryFrom(b),4*BAR);assert.equal(entryPoint(b),4*BAR-2*PPQ);
  const early=make();at(early,1,'A',1,{offset:-9});assert.equal(songStart(early),-BAR);
});
test('LENGTH counts from the cut and is unmoved by an upbeat',()=>{
  const song=make(),a=at(song,1,'A',1,{offset:2*BAR}),b=at(song,2,'A',9,{offset:-96});
  assert.equal(setOccurrenceLength(song,a.id,6*BAR),0);
  setOccurrenceLength(song,a.id,2*BAR);assert.equal(b.start,4*BAR);
});
test('TRANSPOSE adds to the track and leaves drum channels alone',()=>{
  const song=make(),a=at(song,1,'A',1,{transpose:5}),t=trackOf(song.patterns[0],1);t.transpose=2;
  assert.equal(compile(song).notes[0].pitch,19);
  t.channel=9;assert.equal(compile(song).notes[0].pitch,14);
  setChannelFixed(song,'A',9,false);assert.equal(compile(song).notes[0].pitch,19);
  setChannelFixed(song,'A',9,true);t.channel=3;setChannelFixed(song,'A',3,true);
  assert.equal(compile(song).notes[0].pitch,14);
  repatchChannel(song,'A',3,'C');assert.equal(compile(song).notes[0].pitch,14);
  assert.equal(a.transpose,5);
});
test('The new settings survive saving, and bad ones are refused',()=>{
  const song=make();at(song,1,'A',1,{transpose:-3,offset:-96,name:'Intro'});setChannelFixed(song,'B',2,true);
  song.patterns.forEach(p=>p.tracks.forEach(t=>{t.instrument||='piano';}));
  const text=saveRson(song,{}),back=openRson(text).song;
  assert.deepEqual([back.arrangement[0].transpose,back.arrangement[0].offset,back.arrangement[0].name,back.studio.fixed['B:2']],[-3,-96,'Intro',true]);
  for(const bad of ['"transpose": 200','"transpose": "x"'])assert.throws(()=>openRson(text.replace(/"transpose":\s*-3/,bad)));
});
// Two chains, patterns crossing every border, one cut short, one gap.
function crossing(stop=true){
  const song=make();
  at(song,1,'A',1);at(song,2,'A',7);at(song,1,'A',11);at(song,3,'B',2);at(song,1,'B',6);at(song,2,'C',9,{offset:BAR});at(song,1,'D',3);
  if(stop){ensurePattern(song,0);addEntry(song,song.patterns.find(p=>p.number===0).id,'A',20*BAR);}
  return song;
}
test('Insert, cut and repeat move the music exactly, wherever the locators are',()=>{
  for(const [l,r] of [[0,4],[2,5],[4,8],[5,9],[9,14],[1,2],[7,20]]){
    const before=crossing(),L=l*BAR,R=r*BAR,S=R-L,END=99*BAR;
    let song=crossing();insertTime(song,L,R);
    assert.deepEqual(between(song,0,L),between(before,0,L),`insert ${l}-${r} head`);
    assert.deepEqual(between(song,L,R),[],`insert ${l}-${r} gap`);
    assert.deepEqual(between(song,R,END,-S),between(before,L,END),`insert ${l}-${r} tail`);
    song=crossing();cutTime(song,L,R);
    assert.deepEqual(between(song,0,L),between(before,0,L),`cut ${l}-${r} head`);
    assert.deepEqual(between(song,L,END,S),between(before,R,END),`cut ${l}-${r} tail`);
    assert.equal(songTicks(song),20*BAR-S);
    song=crossing();repeatTime(song,L,R);
    assert.deepEqual(between(song,0,R),between(before,0,R),`repeat ${l}-${r} head`);
    assert.deepEqual(between(song,R,R+S,-S),between(before,L,R),`repeat ${l}-${r} copy`);
    assert.deepEqual(between(song,R+S,END,-S),between(before,R,END),`repeat ${l}-${r} tail`);
  }
  assert.throws(()=>repeatTime(crossing(),19*BAR,22*BAR),/after the end/);
});
test('A chain written as one pattern plays the same',()=>{
  const song=crossing();
  song.arrangement[1].transpose=4;song.arrangement[2].muted=[2];
  const t=trackOf(song.patterns[2],1);t.channel=5;t.loop=2;
  at(song,3,'A',17);
  const before=compile(song).notes.filter(x=>x.chain==='A').map(x=>`${x.tick}/${x.pitch}/${x.channel}/${x.length}`).sort();
  const made=chainToPattern(song,'A',9);assert.equal(made.base,0);assert.equal(made.moved,1);
  song.arrangement=song.arrangement.filter(e=>e.patternId===song.patterns.find(p=>p.number===0).id);
  addEntry(song,made.pattern.id,'B',0);
  assert.deepEqual(compile(song).notes.map(x=>`${x.tick}/${x.pitch}/${x.channel}/${x.length}`).sort(),before);
  assert.throws(()=>chainToPattern(song,'D',10),/empty/);
});
test('Copying settings, copying beside, duplicating and closing the gap',()=>{
  const song=make(),a=at(song,1,'A',1,{transpose:3,muted:[4]}),b=at(song,2,'B',5),c=at(song,1,'A',9);
  assert.equal(copySetting(song,a,'transpose',false),1);assert.deepEqual([b.transpose,c.transpose],[3,undefined]);
  assert.equal(copySetting(song,a,'mutes',true),1);assert.deepEqual([b.muted,c.muted],[[],[4]]);
  assert.equal(copyBeside(song,a).chain,'B');assert.equal(copyBeside(song,a).chain,'C');
  const d=duplicateEntry(song,a.id);assert.equal(d.start,8*BAR);assert.equal(c.start,16*BAR);
  removeAndClose(song,d);assert.equal(c.start,8*BAR);
  setEntryName(song,a,' Verse ');assert.equal(a.name,'Verse');setEntryName(song,a,'');assert.equal('name' in a,false);
});
const FILE=new URL('./CYBER.SON',import.meta.url);
test('Cuts come across from a .SON, with every downbeat on a bar line',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(new Uint8Array(readFileSync(FILE)),'CYBER.SON');
  const cut=song.arrangement.filter(e=>e.offset);
  assert.deepEqual(cut.map(e=>[e.start/BAR+1,e.offset/BAR]),[[58,.875],[58,.875],[111,.5],[119,.5]]);
  for(const e of cut)assert.ok(effectiveEnd(song,e)>entryPoint(e));
  assert.ok(song.arrangement.every(e=>!e.name));
});

const output=fileURLToPath(new URL('./.test-build-v76',import.meta.url));
execFileSync('python3',[fileURLToPath(new URL('../scripts/package-local.py',import.meta.url)),output]);
const HTML=readFileSync(output+'/START-reCreator.html','utf8');
async function app(run){
  const dom=new JSDOM(HTML,{runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.structuredClone=structuredClone;w.HTMLDialogElement.prototype.showModal??=function(){this.open=true;};w.HTMLDialogElement.prototype.close??=function(){this.open=false;};w.HTMLElement.prototype.scrollIntoView??=function(){};}}),{window:w}=dom,d=w.document,$=id=>d.getElementById(id);
  $('midiOut').click();
  const set=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  const run_=(el,text)=>{el.dispatchEvent(new w.MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:50,clientY:50}));const find=()=>[...d.querySelectorAll('.ask-menu button')].find(x=>x.textContent.startsWith(text));let b=find();if(!b){[...d.querySelectorAll('.ask-menu button')].find(x=>x.textContent.includes('\u25b8'))?.click();b=find();}assert.ok(b,text);b.click();};
  try{run({w,d,$,set,said:()=>$('transportMessage').textContent,rows:()=>[...d.querySelectorAll('#arrangeGrid [data-entry]')],
    fn:t=>run_(d.querySelector('.arr-row.selected')||d.querySelector('#arrangeGrid [data-entry]')||$('arrangeGrid'),t),mute:t=>run_($('muteFunctionsOpen'),t),
    muted:()=>d.querySelectorAll('#muteStrip [aria-pressed=true]').length});}
  finally{await new Promise(r=>setTimeout(r,30));w.close();}
}
test('The Arrange fields set a cut, an upbeat and a transposition',()=>app(h=>{
  h.rows()[0].click();const cell=()=>h.d.querySelector('.arr-row.selected .arr-bar');
  const first=cell().textContent;
  h.set('entryOffset','2 1 1 1');assert.equal(cell().dataset.offset,'+');assert.equal(Number(cell().textContent),Number(first)+1);
  h.set('patPosition','6 1 1 1');assert.equal(cell().textContent,'6');assert.match(h.$('entryOffset').value.replace(/\s+/g,' ').trim(),/^0*2 1 1 1$/);
  h.set('entryOffset','0 3 1 1');assert.equal(cell().dataset.offset,'\u2212');
  h.set('entryOffset','99 1 1 1');assert.match(h.said(),/after the end/);
  h.set('entryOffset','1');assert.equal(cell().dataset.offset,'');
  h.set('entryTranspose','-5');assert.equal(h.d.querySelector('.arr-row.selected .arr-name i').textContent,'-5');
  h.$('undo').click();assert.equal(h.d.querySelector('.arr-row.selected .arr-name i'),null);
}));
test('An entry gets its own name, and Insert and Delete work in the list',()=>app(h=>{
  const count=h.rows().length;h.rows()[0].click();
  h.d.querySelector('.arr-row.selected [data-name-edit]').dispatchEvent(new h.w.MouseEvent('click',{bubbles:true}));
  const input=h.d.querySelector('.arr-name-edit');input.value='Opening';
  input.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(h.d.querySelector('.arr-row.selected .arr-name').textContent,'Opening');
  const key=k=>h.d.querySelector('.arr-row.selected').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
  key('Insert');assert.equal(h.rows().length,count+1);key('Delete');assert.equal(h.rows().length,count);
  assert.match(h.said(),/^Arrange entry removed/);
}));
test('The menus act on the arrangement, each with one UNDO',()=>app(h=>{
  const count=h.rows().length;h.rows()[0].click();
  h.mute('Mute all');assert.equal(h.muted(),16);h.mute('Only track 01');assert.equal(h.muted(),15);h.mute('Invert');assert.equal(h.muted(),1);h.mute('Unmute all');assert.equal(h.muted(),0);
  h.fn('Duplicate');assert.equal(h.rows().length,count+1);h.$('undo').click();assert.equal(h.rows().length,count);
  h.rows()[0].click();h.fn('Repeat');assert.ok(h.rows().length>count,h.said());h.$('undo').click();
  h.rows()[0].click();h.fn('Remove part, close');h.$('undo').click();assert.equal(h.rows().length,count);
  h.rows()[0].click();h.fn('Write as one pattern');assert.match(h.said(),/written as pattern/);
  h.fn('Clear the whole list');assert.equal(h.rows().length,0);h.$('undo').click();assert.equal(h.rows().length,count);
}));
