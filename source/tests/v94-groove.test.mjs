import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDemo} from '../dist/modules/demo.js';
import {GROOVES,swapTracks,quantizeEvents,resolvedEvents,setLaneGroove,materialiseGhost,trackTimed} from '../dist/modules/model.js';
import {fixQuantize,fixSettings,settingsInUse} from '../dist/modules/notes.js';
import {mergeTrack} from '../dist/modules/copy.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {inspectSon} from '../dist/modules/son.js';

const note=(tick,pitch=60,velocity=100)=>({id:`n${tick}-${pitch}`,tick,pitch,length:10,velocity});
const by=(id,ticks)=>quantizeEvents(ticks.map(t=>note(t)),{step:GROOVES.find(g=>g.id===`adapt ${id}`)}).map(n=>n.tick);
function song(...notes){
  const s=createDemo(),p=s.patterns[0];
  p.tracks.forEach(t=>{t.events=[];t.controls=[];delete t.ghostOf;t.quantize=1;t.groove=null;t.delay=0;t.loop=0;});
  p.tracks[0].events=notes;return {s,p,t:p.tracks[0]};
}
// The same chance every time.
const chance=seed=>()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};

test('an adaptive groove hears sixteenths and triplets in the same track',()=>{
  assert.deepEqual(by('1624',[3,44,101,139, 190,228,253,290, 386,416,447,484]),[0,48,96,144, 192,224,256,288, 384,416,448,480]);
  assert.deepEqual(by('1632',[2,50,94,147, 193,215,242,262]),[0,48,96,144,192,216,240,264]);
  assert.deepEqual(by('1216',[4,60,131, 195,238,290,333]),[0,64,128,192,240,288,336]);
  assert.deepEqual(by('1224',[0,66,125, 194,222,258]),[0,64,128,192,224,256]);
});
test('a loose pair of sixteenths is not taken for a triplet, and a chord stays together',()=>{
  assert.deepEqual(by('1624',[5,38,101,133]),[0,48,96,144]);
  assert.deepEqual(by('1624',[20,28]),[0,0].map(()=>by('1624',[24])[0]));
});
test('16C+ swings the sixteenths and leaves the triplets, Joha leaves the off-beats as played',()=>{
  assert.deepEqual(by('16C+',[0,48,96,144,192,224,256]),[0,56,96,152,192,224,256]);
  assert.deepEqual(by('Joha',[2,55,97,40+96]),[0,55,96,144]);
});
test('played music with some looseness comes out as it was meant',()=>{
  const random=chance(7);let wrong=0,all=0;
  for(let turn=0;turn<200;turn++){
    const meant=[];for(let beat=0;beat<8;beat++)for(let half=0;half<2;half++){
      const at=beat*192+half*96;meant.push(...(random()<.3?[0,32,64]:[0,48]).map(x=>at+x));}
    const played=meant.map(t=>Math.max(0,Math.round(t+(random()+random()-1)*7)));
    by('1624',played).forEach((t,i)=>{all++;if(t!==meant[i])wrong++;});
  }
  assert.ok(wrong/all<.02,`${wrong} of ${all} notes landed wrong`);
});
test('one note of a track can swing alone',()=>{
  const {s,t}=song(note(0,36),note(50,36),note(50,42),note(146,42));
  t.quantize=48;setLaneGroove(t,42,'16 C');
  assert.deepEqual(resolvedEvents(s,t).map(n=>n.tick),[0,48,56,152]);
  t.quantize=1;assert.deepEqual(resolvedEvents(s,t).map(n=>n.tick),[0,50,56,152]);
  assert.ok(trackTimed(s,t));assert.deepEqual(settingsInUse(s,t),['GROOVE']);
  assert.deepEqual(openRson(saveRson(s)).song.patterns[0].tracks[0].laneGrooves,{42:'16 C'});
  fixQuantize(s,t);assert.deepEqual(t.events.map(n=>n.tick),[0,50,56,152]);assert.equal(t.laneGrooves,undefined);
});
test('a ghost and its copy have the lane grooves of the source',()=>{
  const {s,p,t}=song(note(50,42));setLaneGroove(t,42,'16 C');
  const g=p.tracks[1];g.ghostOf={patternId:p.id,trackId:1};
  assert.equal(resolvedEvents(s,g)[0].tick,56);
  materialiseGhost(s,p,2);assert.equal(resolvedEvents(s,g)[0].tick,56);
});
test('a merge keeps what each part had of lane grooves and accents',()=>{
  const {s,p,t}=song(note(50,42,100));setLaneGroove(t,42,'16 C');t.accents='beat';
  const b=p.tracks[1];b.events=[note(50,38,100)];mergeTrack(s,p,2,t);
  assert.deepEqual(b.events.map(n=>[n.pitch,n.tick,n.velocity]).sort(),[[38,50,100],[42,56,70]]);
  assert.ok(!b.accents&&!b.laneGrooves);
});
test('VEL without a track to follow accents the beat, and can be written in',()=>{
  const {s,t}=song(note(0),note(48),note(96),note(144),note(190));t.accents='beat';
  assert.deepEqual(resolvedEvents(s,t).map(n=>n.velocity),[100,70,85,70,100]);
  assert.deepEqual(settingsInUse(s,t),['VEL']);assert.equal(openRson(saveRson(s)).song.patterns[0].tracks[0].accents,'beat');
  fixQuantize(s,t);assert.deepEqual(resolvedEvents(s,t).map(n=>n.velocity),[100,70,85,70,100]);assert.equal(t.accents,'beat','VEL goes on by itself');
  fixSettings(s,t);assert.equal(t.accents,false);assert.deepEqual(t.events.map(n=>n.velocity),[100,70,85,70,100]);
});
test('QUANTIZE comes with an Atari song where it moves nothing',()=>{
  const {song:s}=inspectSon(new Uint8Array(readFileSync(new URL('./CYBER.SON',import.meta.url))),'CYBER.SON');
  const tracks=s.patterns.flatMap(p=>p.tracks);
  assert.equal(s.patterns.find(p=>p.number===3).tracks[0].quantize,48);
  assert.ok(tracks.filter(t=>t.quantize>1).length>=20);
  for(const t of tracks)resolvedEvents(s,t).forEach((n,i)=>assert.deepEqual([n.tick,n.length],[t.events[i].tick,t.events[i].length]));
});
test('VEL takes the velocities of any track, whatever GROOVE is',()=>{
  const {s,p,t}=song(note(0),note(50),note(100)),b=p.tracks[1];
  b.events=[note(0,36,120),note(48,36,40)];t.groove='16 C';t.accents='like 2';
  const heard=x=>resolvedEvents(s,x).map(n=>[n.tick,n.velocity]);
  assert.deepEqual(heard(t),[[0,120],[56,40],[96,100]]);
  t.groove=null;assert.deepEqual(heard(t),[[0,120],[50,40],[100,100]],'the timing stays its own');
  b.accents='like 1';assert.equal(heard(t).length,3,'two that take from each other come to an end');b.accents=false;
  assert.equal(openRson(saveRson(s)).song.patterns[0].tracks[0].accents,'like 2');
  swapTracks(s,p,2,3);assert.equal(t.accents,'like 3');swapTracks(s,p,1,3);
  assert.equal(p.tracks[2].accents,'like 1');assert.deepEqual(heard(p.tracks[2]),[[0,120],[50,40],[100,100]]);
  fixSettings(s,p.tracks[2]);assert.deepEqual(p.tracks[2].events.map(n=>n.velocity),[120,40,100]);
});
test('1/12 and swung sixteenths in the same bass line',()=>{
  assert.deepEqual(by('1216C',[3,50,101,150, 189,262,317, 388,436]),[0,56,96,152,192,256,320,384,440]);
});
test('a player who falls behind the beat is still understood',()=>{
  // A sloppy take of a bass line, up to 72 ms off. The last two bars drag.
  const played=[0,89,183,251,364,524,662,758,823,888,950,1154,1212,1275,1339,1407,1469,1535,1634,1735,1804,1927,2078,2216,2308,2383,2455,2516,2697,2757,2823,2892,2961,3016];
  const meant=[0,96,192,248,384,536,672,768,832,896,960,1152,1216,1280,1344,1408,1472,1536,1632,1728,1784,1920,2072,2208,2304,2368,2432,2496,2688,2752,2816,2880,2944,3008];
  const wrong=by('1216C',played).flatMap((t,i)=>t===meant[i]?[]:[`${played[i]}: ${t}`]);
  assert.ok(wrong.length<=1,wrong.join(', '));
});
test('three notes spread over a bar or half of it are triplets',()=>{
  // Played by hand: four quarters, then three notes over the next bar, twice.
  const played=[1,197,368,564,770,1037,1279,1527,1743,1915,2115,2295,2539,2827];
  const meant=[0,192,384,576,768,1024,1280,1536,1728,1920,2112,2304,2560,2816];
  for(const set of ['1216','1216C','1224','All','Joha'])assert.deepEqual(by(set,played),meant,set);
  assert.deepEqual(by('All',[0,128,256,384,512,640]),[0,128,256,384,512,640]);
  // 3 + 2 + 3 sixteenths, dotted quarters and plain quarters stay what they are.
  for(const at of [[0,144,240,384],[0,288,576],[0,192,384,576]])assert.deepEqual(by('1216',at),at);
  assert.ok(!by('1624',played).includes(1280),'a set without 1/12 does not look for them');
});
