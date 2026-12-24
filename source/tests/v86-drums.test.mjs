import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile,createPattern,portsInUse,studioRows,repatchChannel,playsAs,addEntry,setChannelFixed} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {setPlays,drumsOf,drumKind,matches,giveInstrument,instrumentsOf,usersOf,moveInstrument,freePlace,cleanInstruments} from '../dist/modules/drums.js';

function made(){
  const song=createDemo();song.patterns=[createPattern(1)];song.arrangement=[];addEntry(song,'p1','A',0);
  const [bd,sd]=song.patterns[0].tracks,n=(id,tick,pitch,length=24)=>({id,tick,length,pitch,velocity:90});
  Object.assign(bd,{name:'BDräpp',port:'B',channel:14,transpose:12,events:[n('a',0,55),n('b',96,55),n('c',192,31)]});
  Object.assign(sd,{name:'808 SD',port:'B',channel:13,events:[n('d',96,55)]});
  return {song,bd,sd};
}
const heard=song=>compile(song).notes.map(n=>`${n.port}${n.channel+1}:${n.pitch}`).join(' ');

test('Old drum keys play elsewhere, by the key that goes out, and the notes stay',()=>{
  const {song,bd}=made(),before=JSON.stringify(bd.events);
  assert.equal(heard(song),'B15:67 B15:67 B14:55 B15:43');
  setPlays(song,'B',14,67,{port:'C',channel:9,pitch:36});
  assert.equal(heard(song),'C10:36 C10:36 B14:55 B15:43');assert.equal(JSON.stringify(bd.events),before);
  assert.equal(compile(song).notes[0].instrument,'percussion');
  assert.deepEqual(playsAs(song,'B',14,43),{port:'B',channel:14,pitch:43});
  setPlays(song,'B',13,55,{port:'D',channel:2,pitch:55});assert.match(heard(song),/D3:55/,'each drum may have its own instrument');
  const back=openRson(saveRson(song)).song;assert.equal(heard(back),heard(song));
  back.plays['B:14'][67].pitch=200;assert.throws(()=>saveRson(back),/DRUM MAPPER/);
  setPlays(song,'B',14,67,null);setPlays(song,'B',13,55,{port:'B',channel:13,pitch:55});assert.equal(song.plays,undefined);
});
test('Two old keys on one new key do not cut into each other',()=>{
  const {song,bd}=made();bd.events[0].length=400;
  for(const pitch of [67,43])setPlays(song,'B',14,pitch,{port:'C',channel:9,pitch:36});
  const mine=compile(song).notes.filter(n=>n.port==='C');assert.deepEqual(mine.map(n=>n.length),[96,24,24]);
});
test('MIDI STUDIO knows the new place, and lets go of a port nothing plays on',()=>{
  const {song}=made(),used=()=>portsInUse(song).filter(p=>p.used).map(p=>p.port).join('');
  assert.equal(used(),'B');
  for(const [channel,pitch] of [[14,67],[14,43]])setPlays(song,'B',channel,pitch,{port:'C',channel:9,pitch:36});
  assert.equal(used(),'BC');setPlays(song,'B',13,55,{port:'C',channel:9,pitch:38});assert.equal(used(),'C');
  assert.ok(studioRows(song).some(r=>r.key==='C:9'&&r.tracks===0));
  repatchChannel(song,'C',9,'E');assert.equal(used(),'E');repatchChannel(song,'B',14,'D');assert.ok(song.plays['D:14']);
});
const names=list=>list.map(x=>`${x.drum.name} > ${x.instrument.name}`);
test('The list has every drum by its own name, and leaves basses out',()=>{
  const {song}=made(),bass=song.patterns[0].tracks[2];
  Object.assign(bass,{name:'Bas  1',port:'B',channel:1,events:[{id:'x',tick:0,length:24,pitch:36,velocity:90}]});
  assert.deepEqual(drumsOf(song).map(d=>`${d.name} ${d.pitch} ${d.count} ${d.kind}`),['808 SD 55 1 snare','BDräpp 67 2 kick','BDräpp 43 1 kick']);
  setChannelFixed(song,'B',1,true);assert.equal(drumsOf(song).length,4);
  song.studio.fixed['B:13']=false;assert.equal(drumsOf(song).some(d=>d.channel===13),false,'the user has the last word');
  const by=name=>drumKind([name]);
  assert.deepEqual(['open HH','HiHat','Knäpp','XSD','XBD 2','Rev Cymb','Strings','Bottom','Override'].map(by),['hat','hat','clap','snare','kick','cymbal',null,null,null]);
});
test('Matching by name: the right instrument first, then a whole kit',()=>{
  const {song}=made(),kick={name:'Kick Sculptor',port:'C',channel:0},kit={name:'My drums',port:'C',channel:9,kit:true};
  assert.deepEqual(names(matches(song,[kick])),['BDräpp > Kick Sculptor','BDräpp > Kick Sculptor']);
  const found=matches(song,[kit,kick]);assert.deepEqual(names(found).sort(),['808 SD > My drums','BDräpp > Kick Sculptor','BDräpp > Kick Sculptor']);
  for(const {drum,instrument} of found)giveInstrument(song,drum,instrument);
  assert.equal(heard(song),'C1:36 C1:36 C10:38 C1:36');assert.equal(matches(song,[kit,kick]).length,0);
  assert.deepEqual(instrumentsOf(song,[]).map(x=>x.name).sort(),['Kick Sculptor','My drums'],'the song knows them on another computer');
  assert.equal(usersOf(song,kick).length,2);moveInstrument(song,kick,{port:'D',channel:4});assert.match(heard(song),/^D5:36/);
});
test('A whole kit gives the second kick its own key; a new instrument gets a free channel',()=>{
  const {song}=made(),kit={name:'Kit',port:'C',channel:9,kit:true};
  for(const {drum,instrument} of matches(song,[kit]))giveInstrument(song,drum,instrument);
  assert.equal(heard(song),'C10:36 C10:36 C10:38 C10:35');
  const fresh=made().song;assert.deepEqual(freePlace(fresh,[]),{port:'A',channel:0});
  assert.deepEqual(freePlace(fresh,[{port:'C',channel:0},{port:'C',channel:1}]),{port:'C',channel:2});
  assert.deepEqual(cleanInstruments([null,{port:'X',channel:1},{port:'C',channel:1,name:'a'},{port:'C',channel:1,name:'b'}]),[{name:'a',port:'C',channel:1}]);
});
