import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {ensurePattern,trackOf,patternOf,compile} from '../dist/modules/model.js';
import {WORK,BEFORE,keptSongs,keepSong,keepBefore,takeSetup,onTheirOwn,bringPattern,patternAlone} from '../dist/modules/keep.js';
import {exportMidi} from '../dist/modules/midi.js';
import {readMidiFile} from '../dist/modules/midifile.js';
import {openRson,saveRson} from '../dist/modules/rson.js';
function storage(room=Infinity){
  const all=new Map();
  return {get length(){return all.size;},key:i=>[...all.keys()][i],getItem:k=>all.get(k)??null,removeItem:k=>all.delete(k),
    setItem(k,v){const used=[...all].reduce((n,[a,b])=>n+(a===k?0:b.length),0);if(used+v.length>room)throw Error('full');all.set(k,v);}};
}
test('unsaved work goes before earlier versions when there is little room',()=>{
  const s=storage(700),text='x'.repeat(250);
  assert.ok(keepBefore(s,{name:'Old',at:1,text}));assert.ok(keepBefore(s,{name:'Newer',at:2,text}));
  assert.ok(keepSong(s,WORK+'a',{name:'Work',at:3,text}));
  assert.deepEqual(keptSongs(s,BEFORE).map(x=>x.name),['Newer']);assert.equal(keptSongs(s,WORK)[0].text,text);
  assert.equal(keepSong(s,WORK+'a',{name:'Work',at:4,text:'x'.repeat(900)}),false,'says so when it cannot');
  s.setItem(BEFORE+'junk','{');assert.ok(Array.isArray(keptSongs(s,BEFORE)));
});
test('eight earlier versions are enough, one of each name',()=>{
  const s=storage();for(let i=0;i<12;i++)keepBefore(s,{name:`S${i}`,at:i,text:'t'});keepBefore(s,{name:'S11',at:20,text:'u'});
  const kept=keptSongs(s,BEFORE);assert.equal(kept.length,8);assert.equal(kept[0].text,'u');assert.equal(kept.at(-1).name,'S4');
});
test('the setup of another song comes without its music, and cables stay',()=>{
  const here=createDemo(),there=createDemo();
  here.studio={labels:{'A:0':'Mine'},outputs:{A:'my cable'}};
  there.studio={labels:{'A:0':'D-110','B:3':'TX'},outputs:{A:'other',B:'second'}};there.plays={'A:9':{36:{port:'B',channel:2,pitch:40}}};there.bpm=77;
  const music=JSON.stringify([here.patterns,here.arrangement,here.bpm]);
  const taken=takeSetup(here,there);
  assert.ok(taken.includes('channel names')&&taken.includes('DRUM MAPPER'));
  assert.deepEqual(here.studio.outputs,{A:'my cable',B:'second'});assert.equal(here.studio.labels['B:3'],'TX');
  assert.equal(JSON.stringify([here.patterns,here.arrangement,here.bpm]),music);openRson(saveRson(here));
});
test('a pattern goes into another song with its ghosts as real notes',()=>{
  const from=createDemo(),here=createDemo(),p=ensurePattern(from,1),ghost=trackOf(p,9);
  ghost.name='Ghost';ghost.ghostOf={patternId:p.id,trackId:1};ghost.transpose=12;
  const count=trackOf(p,1).events.length,old=JSON.stringify(ensurePattern(here,1));
  const made=bringPattern(here,from,p);
  assert.notEqual(made.number,1,'01 is taken');assert.equal(JSON.stringify(ensurePattern(here,1)),old);
  assert.equal(trackOf(made,9).ghostOf,undefined);assert.equal(trackOf(made,9).events.length,count);assert.equal(trackOf(made,9).transpose,12);
  assert.equal(onTheirOwn(from,[ghost])[0].events.length,count);assert.ok(ghost.ghostOf,'the original stays');
  openRson(saveRson(here));
});
test('a MIDI file of one pattern has just that pattern',()=>{
  const s=createDemo(),p=patternOf(s,'p1'),before=JSON.stringify(s);s.arrangement[0].muted=[1];const muted=JSON.stringify(s);
  const notes=p.tracks.reduce((n,t)=>n+(p.defaultMuted.includes(t.id)?t.events.length:t.events.length),0);
  const alone=patternAlone(s,p);assert.equal(compile(alone).notes.length,notes);
  const read=readMidiFile(exportMidi(alone));assert.equal(read.tracks.reduce((n,t)=>n+(t.events||t.notes).length,0),notes);
  assert.equal(JSON.stringify(s),muted);assert.notEqual(before,muted);
});
