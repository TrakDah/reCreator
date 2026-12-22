import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {setChannelLabel,setPortOutput,channelLabel,portOutput,compile,reserveSongIds,uid} from '../dist/modules/model.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
test('RSON restores the complete editable project and identical playback',()=>{
 const song=createDemo(),track=song.patterns[0].tracks[0];
 song.title='My saved song';song.beatUnit=8;song.beatsPerBar=6;song.chainMute={B:true};
 track.transpose=7;track.velocityOffset=-5;track.loop=true;track.events[0].id='note-999000';
 song.patterns[0].tracks[7].ghostOf={patternId:song.patterns[1].id,trackId:1};
 song.arrangement[0].start=-123;song.arrangement[0].muted=[2,3,8];
 const session={localMutes:{p1:[1,2]},leftLocator:576,rightLocator:1728};
 const loaded=openRson(saveRson(song,session));
 assert.deepEqual(loaded,{song,session});assert.deepEqual(compile(loaded.song),compile(song));
 loaded.song.title='Edited after open';assert.equal(song.title,'My saved song');
 reserveSongIds(loaded.song);assert.equal(uid('note'),'note-999001');
});
test('RSON rejects malformed files, newer formats, dangling references and invalid notes',()=>{
 const data=JSON.parse(saveRson(createDemo()));
 assert.throws(()=>openRson('not json'),/valid JSON/);
 for(const mutate of [x=>x.version=2,x=>x.ppq=96,x=>x.song.arrangement[0].patternId='missing',
   x=>x.song.patterns[0].tracks[0].events[0].length=-1,x=>x.song.patterns[0].tracks.pop()]){
  const bad=structuredClone(data);mutate(bad);assert.throws(()=>openRson(JSON.stringify(bad)));
 }
});

test('A project saved with the newer track parameters loads again',()=>{
  const song=createDemo();
  const track=song.patterns[0].tracks[0];
  track.loop=4;            // a beat count since the LOOP rewrite, not a switch
  track.delay=-48;
  const back=openRson(saveRson(song,{leftLocator:0,rightLocator:3072}));
  assert.equal(back.song.patterns[0].tracks[0].loop,4,'the loop length survives');
  assert.equal(back.song.patterns[0].tracks[0].delay,-48,'and the delay');
});

test('A project written before LOOP became a number still opens',()=>{
  const song=createDemo();
  const text=saveRson(song,{leftLocator:0,rightLocator:3072});
  const older=JSON.parse(text);
  older.song.patterns[0].tracks[0].loop=true;     // the old on/off form
  const back=openRson(JSON.stringify(older));
  assert.equal(back.song.patterns[0].tracks[0].loop,0,
    'it loads with the loop off rather than guessing a length that was never stored');
});

test('Quantize and an imported Groove survive a save and load',()=>{
  const song=createDemo();
  const track=song.patterns[0].tracks[0];
  track.quantize=48;
  track.groove='16 C';                 // stored for an imported song, never applied
  song.quantizeMode='capture';
  song.capture={range:24,strength:75};
  const back=openRson(saveRson(song,{leftLocator:0,rightLocator:3072})).song;
  assert.equal(back.patterns[0].tracks[0].quantize,48);
  assert.equal(back.patterns[0].tracks[0].groove,'16 C','the groove value is not lost');
  assert.equal(back.quantizeMode,'capture');
  assert.deepEqual(back.capture,{range:24,strength:75});
});

test('Compression and zoning survive a save and load',()=>{
  const song=createDemo();
  const track=song.patterns[0].tracks[0];
  track.compress=0.5; track.lowest=36; track.highest=84;
  const back=openRson(saveRson(song,{leftLocator:0,rightLocator:3072})).song.patterns[0].tracks[0];
  assert.equal(back.compress,0.5);
  assert.equal(back.lowest,36);
  assert.equal(back.highest,84);
});

test('The studio travels with the song',()=>{
  const song=createDemo();
  setChannelLabel(song,'A',0,'D-110');
  setChannelLabel(song,'B',1,'Emax');
  setPortOutput(song,'A','loopMIDI Port');
  setPortOutput(song,'D','loopMIDI Port 2');
  const back=openRson(saveRson(song,{leftLocator:0,rightLocator:3072})).song;
  assert.equal(channelLabel(back,'A',0),'D-110','the names are song data, as Notator had them');
  assert.equal(channelLabel(back,'B',1),'Emax');
  assert.equal(portOutput(back,'A'),'loopMIDI Port');
  assert.equal(portOutput(back,'D'),'loopMIDI Port 2');
});

test('A song without a studio section loads unchanged',()=>{
  const song=createDemo();
  const text=saveRson(song,{leftLocator:0,rightLocator:3072});
  assert.ok(!JSON.parse(text).song.studio,'nothing is written when nothing is set');
  const back=openRson(text).song;
  assert.equal(channelLabel(back,'A',0),'');
  assert.equal(portOutput(back,'A'),null);
});

test('A damaged studio section is refused rather than half-read',()=>{
  const song=createDemo();
  setChannelLabel(song,'A',0,'D-110');
  const good=JSON.parse(saveRson(song,{leftLocator:0,rightLocator:3072}));
  const broken=structuredClone(good);
  broken.song.studio.labels['Z:1']='nope';
  assert.throws(()=>openRson(JSON.stringify(broken)),/Invalid RSON/);
  const broken2=structuredClone(good);
  broken2.song.studio.outputs={A:''};
  assert.throws(()=>openRson(JSON.stringify(broken2)),/Invalid RSON/);
});
