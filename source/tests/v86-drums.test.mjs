import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compile,createPattern,portsInUse,studioRows,repatchChannel,playsAs,addEntry} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {keysOf,setPlays,targetOf,suggest} from '../dist/modules/drums.js';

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
  assert.deepEqual(targetOf(song,'B',14),{port:'A',channel:9});
  setPlays(song,'B',14,67,{port:'C',channel:9,pitch:36});
  assert.equal(heard(song),'C10:36 C10:36 B14:55 B15:43');assert.equal(JSON.stringify(bd.events),before);
  assert.equal(compile(song).notes[0].instrument,'percussion');
  assert.deepEqual(targetOf(song,'B',13),{port:'C',channel:9},'the other drums go the same way');
  assert.deepEqual(playsAs(song,'B',14,43),{port:'B',channel:14,pitch:43});
  setPlays(song,'B',13,55,{port:'D',channel:2,pitch:55});assert.match(heard(song),/D3:55/,'each drum may have its own instrument');
  const back=openRson(saveRson(song)).song;assert.equal(heard(back),heard(song));
  back.plays['B:14'][67].pitch=200;assert.throws(()=>saveRson(back),/DRUM SOUNDS/);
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
test('Track names tell which drum it is',()=>{
  const {song}=made();
  assert.deepEqual(keysOf(song,'B',14).map(k=>[k.pitch,k.count,k.names[0]]),[[67,2,'BDräpp'],[43,1,'BDräpp']]);
  assert.deepEqual([...suggest(keysOf(song,'B',14))],[[67,36],[43,35]]);
  const by=name=>[...suggest([{pitch:1,names:[name]}]).values()][0];
  assert.deepEqual(['open HH','HiHat','Knäpp','XSD','XBD 2','Rev Cymb','Strings'].map(by),[46,42,39,38,36,49,undefined]);
});
