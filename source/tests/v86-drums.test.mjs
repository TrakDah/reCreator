import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile,createPattern,portsInUse,studioRows,repatchChannel,playsAs,addEntry,setChannelFixed} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {setPlays,tradePlays,drumsOf,isDrumChannel,placeName,readPlace,stepPlace} from '../dist/modules/drums.js';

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
test('The list has every drum by its own name, and leaves basses out',()=>{
  const {song}=made(),bass=song.patterns[0].tracks[2],put=name=>Object.assign(bass,{name,port:'B',channel:1,events:[{id:'x',tick:0,length:24,pitch:36,velocity:90}]});
  put('Bas  1');assert.deepEqual(drumsOf(song).map(d=>`${d.name} ${placeName(d)} ${d.pitch} ${d.count}`),['808 SD B14 55 1','BDräpp B15 67 2','BDräpp B15 43 1']);
  setChannelFixed(song,'B',1,true);assert.equal(drumsOf(song).length,4);delete song.studio.fixed;
  song.studio.fixed={'B:13':false};assert.equal(drumsOf(song).some(d=>d.channel===13),false,'the user has the last word');
  for(const [name,is] of [['open HH',1],['Knäpp',1],['Rev Cymb',1],['Strings',0],['Bottom',0],['Override',0]]){put(name);assert.equal(isDrumChannel(song,'B',1),Boolean(is),name);}
});
test('Port and channel are one value: typed, and stepped on into the next port',()=>{
  assert.deepEqual(readPlace(' c 1 '),{port:'C',channel:0});assert.equal(placeName(readPlace('B15')),'B15');
  for(const bad of ['G1','B0','B17','15','B'])assert.equal(readPlace(bad),null,bad);
  const step=(text,n)=>placeName(stepPlace(readPlace(text),n));
  assert.deepEqual([step('B16',1),step('C1',-1),step('A1',-1),step('F16',5)],['C1','B16','A1','F16']);
});

test('Another note in can be chosen for a place, and only that one goes there',()=>{
  const {song}=made(),to={port:'C',channel:0,pitch:60};setPlays(song,'B',14,67,to);
  tradePlays(song,'B',14,67,43);assert.equal(heard(song),'B15:67 B15:67 B14:55 C1:60');
  setPlays(song,'B',14,67,{port:'C',channel:1,pitch:62});tradePlays(song,'B',14,67,43);
  assert.equal(heard(song),'C1:60 C1:60 B14:55 C2:62');
  tradePlays(song,'B',14,67,67);assert.equal(heard(song),'C1:60 C1:60 B14:55 C2:62','the same note changes nothing');
});
