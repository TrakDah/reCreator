import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,patternOf,trackOf,orderedChain,noteNumber,
        COMPRESS_STEPS,COMPRESS_MIDDLE,compressVelocity,compressLabel,trackCompress,
        inZone,trackLowest,trackHighest} from '../dist/modules/model.js';

const scale = label => COMPRESS_STEPS.find(s=>s.label===label).scale;

function solo(song){
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const track=trackOf(pattern,1);
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1);
  return {entry,pattern,track};
}
const heard=(song,entry)=>compile(song).notes.filter(n=>n.entryId===entry.id&&n.trackId===1);

test('Compression narrows the spread around 64, expansion widens it',()=>{
  assert.deepEqual(COMPRESS_STEPS.map(s=>s.label),['-1:4','-1:2','1:1','1:2','1:4','1:8','fix']);
  const spread = label => compressVelocity(110,scale(label)) - compressVelocity(20,scale(label));
  assert.equal(spread('1:1'),90,'untouched');
  assert.equal(spread('1:2'),45,'half the difference');
  assert.ok(spread('1:4')<spread('1:2'),'and less again');
  assert.ok(spread('1:8')<spread('1:4'));
  assert.equal(spread('fix'),0,'fix collapses everything onto one value');
  assert.equal(compressVelocity(20,scale('fix')),COMPRESS_MIDDLE,'which is 64, the halfway value');
  assert.ok(spread('-1:2')>=spread('1:1'),'expansion widens rather than narrows');
  assert.equal(compressVelocity(64,scale('-1:4')),64,'the middle never moves');
});

test('The manual\u2019s recipe for a uniform loud track',()=>{
  // "use COMPRESS to fix (this gives 64), then add 62 in VELOCITY: 64+62=126"
  for(const v of [12,64,127])
    assert.equal(compressVelocity(v,scale('fix'),62),126,'every note lands on 126');
  assert.equal(compressVelocity(20,scale('fix'),63),127,'and 63 peaks the meter');
});

test('VELOCITY is applied to the compressed value, not before it',()=>{
  const withOffset=compressVelocity(110,scale('1:2'),10);
  const compressedThenAdded=compressVelocity(110,scale('1:2'))+10;
  assert.equal(withOffset,compressedThenAdded,'compress first, then add');
  assert.notEqual(withOffset,compressVelocity(120,scale('1:2')),'not the other way round');
  assert.equal(compressVelocity(127,scale('1:1'),40),127,'and the result is clamped');
  assert.equal(compressVelocity(1,scale('1:1'),-40),1);
});

test('Compress reaches playback, combined with the velocity offset',()=>{
  const song=createDemo();
  const {entry,track}=solo(song);
  track.events=[{id:'a',pitch:60,tick:0,length:48,velocity:20},
                {id:'b',pitch:62,tick:96,length:48,velocity:110}];
  assert.deepEqual(heard(song,entry).map(n=>n.velocity),[20,110]);
  track.compress=scale('fix'); track.velocityOffset=62;
  assert.deepEqual(heard(song,entry).map(n=>n.velocity),[126,126]);
  track.compress=1;
  assert.deepEqual(heard(song,entry).map(n=>n.velocity),[82,127],'offset alone, clamped at the top');
  assert.equal(track.events[0].velocity,20,'the stored events never change');
  assert.equal(trackCompress({compress:0.5}),0.5);
  assert.equal(trackCompress({compress:'nonsense'}),1,'an unknown value reads as off');
  assert.equal(compressLabel(0.5),'1:2');
});

test('LOWEST and HIGHEST zone a track by pitch',()=>{
  const zone={lowest:noteNumber('C3'),highest:noteNumber('C4')};
  assert.equal(inZone(zone,noteNumber('C3')),true,'the bounds are included');
  assert.equal(inZone(zone,noteNumber('C4')),true);
  assert.equal(inZone(zone,noteNumber('B2')),false,'below is silent');
  assert.equal(inZone(zone,noteNumber('D4')),false,'above is silent');
  // the manual: leave LOWEST blank and it defaults to the lowest note anyway
  assert.equal(inZone({highest:noteNumber('C2')},0),true);
  assert.equal(inZone({lowest:noteNumber('C3')},127),true);
  assert.equal(inZone({},60),true,'no limits at all');
  assert.equal(trackLowest({}),null);
  assert.equal(trackHighest({highest:200}),127,'a wild value is clamped, not trusted');
});

test('Zoning a ghost is how the manual doubles only the bass notes',()=>{
  const song=createDemo();
  const {entry,pattern,track}=solo(song);
  track.events=[{id:'low',pitch:40,tick:0,length:48,velocity:90},
                {id:'high',pitch:80,tick:96,length:48,velocity:90}];
  const guitar=trackOf(pattern,7);
  guitar.ghostOf={patternId:pattern.id,trackId:1};
  guitar.channel=6;
  guitar.highest=60;                       // only the bass half is doubled
  entry.muted=pattern.tracks.map(t=>t.id).filter(id=>id!==1&&id!==7);
  const notes=compile(song).notes.filter(n=>n.entryId===entry.id);
  assert.equal(notes.filter(n=>n.trackId===1).length,2,'the piano plays both');
  const doubled=notes.filter(n=>n.trackId===7);
  assert.equal(doubled.length,1,'the guitar only the low one');
  assert.equal(doubled[0].pitch,40);
  assert.equal(doubled[0].channel,6);
});

test('The zone is judged before TRANSPOSE, so it zones what was played',()=>{
  const song=createDemo();
  const {entry,track}=solo(song);
  track.events=[{id:'a',pitch:60,tick:0,length:48,velocity:90}];
  track.highest=60;
  assert.equal(heard(song,entry).length,1,'inside the zone as recorded');
  track.transpose=12;
  const out=heard(song,entry);
  assert.equal(out.length,1,'still played, though it now sounds above the zone');
  assert.equal(out[0].pitch,72);
  track.highest=59;
  assert.equal(heard(song,entry).length,0,'and excluded on the recorded pitch, not the sounded one');
});
