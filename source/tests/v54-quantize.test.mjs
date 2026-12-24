import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,patternOf,trackOf,orderedChain,beatTicks,
        QUANTIZE_STEPS,QUANTIZE_MODES,CAPTURE_MAX,quantizeLabel,trackQuantize,trackGroove,
        quantizeTick,quantizeEvents,captureSettings,resolvedEvents,followable,swapTracks,ensurePattern,materialiseGhost} from '../dist/modules/model.js';
import {dropTrack,mergeTrack} from '../dist/modules/copy.js';

const step = label => QUANTIZE_STEPS.find(s=>s.label===label).ticks;

test('The manual\u2019s values map onto ticks, and 1/768 means off',()=>{
  assert.deepEqual(QUANTIZE_STEPS.map(s=>s.label),
    ['1/768','1/96','1/64','1/48','1/32','1/24','1/16','1/12','1/8','1/6','1/4']);
  assert.deepEqual([step('1/4'),step('1/8'),step('1/16'),step('1/32')],[192,96,48,24]);
  assert.deepEqual([step('1/6'),step('1/12'),step('1/24')],[128,64,32],'the triplet divisions');
  assert.equal(step('1/768'),1,'one tick is the identity, so the track is unquantized');
  assert.equal(quantizeTick(37,1),37,'a step of one moves nothing');
  assert.equal(quantizeLabel(48),'1/16');
  assert.equal(trackQuantize({quantize:999}),1,'a value that is not a step reads as off');
});

test('Capture Range decides whether a note moves at all',()=>{
  // Range 24 on a 1/16 grid covers everything, as the manual points out
  assert.equal(quantizeTick(10,48,{range:24}),0,'inside the range, it moves');
  assert.equal(quantizeTick(38,48,{range:24}),48);
  // A tighter range leaves a gap in the middle untouched
  assert.equal(quantizeTick(20,48,{range:10}),20,'outside the range, it stays');
  assert.equal(quantizeTick(6,48,{range:10}),0,'but near the step it still moves');
});

test('Capture Strength decides how far it moves',()=>{
  assert.equal(quantizeTick(24,48,{strength:100}),48,'all the way');
  assert.equal(quantizeTick(24,48,{strength:50}),36,'half the distance');
  assert.equal(quantizeTick(24,48,{strength:0}),24,'not at all');
  assert.equal(quantizeTick(40,48,{strength:50}),44);
});

test('Musical Quantize II is full range at full strength',()=>{
  assert.deepEqual(captureSettings({},'musical2'),{range:CAPTURE_MAX,strength:100});
  assert.deepEqual(captureSettings({},'musical1'),{range:CAPTURE_MAX,strength:100});
  const custom={capture:{range:24,strength:75}};
  assert.deepEqual(captureSettings(custom,'capture'),{range:24,strength:75});
  assert.deepEqual(captureSettings(custom,'musical2'),{range:CAPTURE_MAX,strength:100},
    'only Capture Quantize reads the capture settings');
});

test('The modes differ in what happens to note length',()=>{
  const events=[{id:'a',pitch:60,tick:10,length:48,velocity:90}];
  const at = mode => quantizeEvents(events,{step:48,mode})[0];
  assert.equal(at('musical1').tick,0,'every mode moves the note on');
  assert.equal(at('musical1').length,48,'Musical Quantize I keeps the length');
  assert.equal(at('musical2').length,48);
  assert.equal(at('on').length,58,'Note On only: the off stays, so the note grows');
  assert.equal(at('onoff').length,48,'On and Off independently: 58 quantizes back to 48');
  const late=[{id:'b',pitch:60,tick:10,length:10,velocity:90}];
  assert.equal(quantizeEvents(late,{step:48,mode:'onoff'})[0].length,1,
    'a note shorter than half a step collapses, which is the slap-bass effect');
  assert.equal(events[0].tick,10,'the stored events are never touched');
});

test('Notes of one pitch are not allowed to overlap after quantizing',()=>{
  const events=[{id:'a',pitch:60,tick:0,length:96,velocity:90},
                {id:'b',pitch:60,tick:50,length:48,velocity:90}];
  const out=quantizeEvents(events,{step:48,mode:'musical1'});
  const first=out.find(n=>n.id==='a'),second=out.find(n=>n.id==='b');
  assert.equal(second.tick,48);
  assert.equal(first.length,48,'the first is shortened rather than running through the second');
  assert.equal(events[0].length,96,'again, the originals are intact');
});

test('Quantizing is reversible and starts from the original timings',()=>{
  const song=createDemo();
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const track=trackOf(pattern,1);
  track.events=[{id:'a',pitch:60,tick:10,length:48,velocity:90},
                {id:'b',pitch:62,tick:100,length:48,velocity:90}];
  const raw=resolvedEvents(song,track).map(n=>n.tick);
  assert.deepEqual(raw,[10,100],'no quantize, no change');
  track.quantize=48;
  assert.deepEqual(resolvedEvents(song,track).map(n=>n.tick),[0,96]);
  track.quantize=192;
  assert.deepEqual(resolvedEvents(song,track).map(n=>n.tick),[0,192],
    'switching value starts again from the original, not from the last result');
  track.quantize=1;
  assert.deepEqual(resolvedEvents(song,track).map(n=>n.tick),[10,100],'and it is reversible');
});

test('A ghost takes QUANTIZE from the track it ghosts',()=>{
  const song=createDemo();
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const source=trackOf(pattern,1),ghost=trackOf(pattern,7);
  source.events=[{id:'a',pitch:60,tick:10,length:48,velocity:90}];
  source.quantize=48;
  ghost.ghostOf={patternId:pattern.id,trackId:1};
  ghost.quantize=192;                      // its own value must be ignored
  assert.equal(resolvedEvents(song,ghost)[0].tick,0,'quantized on the source\u2019s 1/16, not its own 1/4');
  source.quantize=1;
  assert.equal(resolvedEvents(song,ghost)[0].tick,10);
});

test('GROOVE swings the off-beats, goes before QUANTIZE, and leaves what was played',()=>{
  const song=createDemo(),track=song.patterns[0].tracks[0];
  assert.equal(trackGroove(track),null,'nothing by default');
  const at=(groove,...ticks)=>{track.groove=groove;track.events=ticks.map((tick,i)=>({id:'n'+i,pitch:60+i,tick,length:20,velocity:90}));return resolvedEvents(song,track).map(n=>n.tick);};
  assert.deepEqual(at('16 C',0,48,96,144,190),[0,56,96,152,192],'58 % of a pair of sixteenths');
  assert.deepEqual(at('8 C',0,96,192,300),[0,112,192,304],'and of a pair of eighths');
  assert.deepEqual(at('16 A',10,50),[0,48],'50 % is straight');
  assert.deepEqual(at('8-12',5,60,100,130,190),[0,64,96,128,192],'eighths and triplets at once');
  assert.deepEqual(at('five',36,80,190),[38,77,192]);
  assert.deepEqual(at('Free',5,50,60,64,70,90),[0,50,60,64,64,96],'played between straight and triplet, it stays');
  assert.deepEqual(at('Us 3',10,50),[10,50],'one it does not know changes nothing');
  track.quantize=192;assert.deepEqual(at('16 C',48),[56]);assert.equal(track.events[0].tick,48);
  song.quantizeMode='capture';song.capture={range:24,strength:50};assert.deepEqual(at('16 C',48),[52],'half of the way');
  assert.ok(QUANTIZE_MODES.some(m=>m.id==='musical2'));
});

test('a track can follow the timing of another track, live',()=>{
  const song=createDemo(),pattern=song.patterns[0],[a,b,c]=pattern.tracks;
  const put=(track,...ticks)=>{Object.assign(track,{groove:null,quantize:1,loop:0,delay:0});track.events=ticks.map((tick,i)=>({id:`${track.id}n${i}`,pitch:60+i,tick,length:10,velocity:90}));};
  const heard=track=>resolvedEvents(song,track).map(n=>n.tick);
  for(const track of pattern.tracks)put(track);
  put(a,3,55,99,150);a.loop=1;put(b,0,48,78,96,240,383);b.groove='like 1';
  assert.deepEqual(heard(b),[3,55,78,99,247,387],'the loop goes on, and a thirty-second is left alone');
  assert.deepEqual(b.events.map(n=>n.tick),[0,48,78,96,240,383]);
  a.events[1].tick=60;assert.equal(heard(b)[1],60,'it follows what is changed');
  a.groove='16 C';assert.equal(heard(b)[1],56,'and the groove of the other track');
  a.groove='like 2';assert.equal(heard(b)[1],60,'a circle does not hang');a.groove=null;
  assert.ok(!followable(song,a).some(g=>g.id==='like 2'),'nor is it offered');
  assert.ok(!followable(song,b).some(g=>g.id==='like 2'));assert.ok(followable(song,c).some(g=>g.id==='like 1'));
  swapTracks(song,pattern,1,5);assert.equal(b.groove,'like 5');assert.equal(heard(b)[1],60);
  dropTrack(song,pattern,5,6,'replace');assert.equal(b.groove,'like 6');assert.equal(heard(b)[1],60);
  trackOf(pattern,6).events=[];assert.deepEqual(heard(b),b.events.map(n=>n.tick),'nothing to follow');
});
test('a ghost and a merge take the followed timing with them to another pattern',()=>{
  const song=createDemo(),pattern=song.patterns[0],other=ensurePattern(song,77),[a,b]=pattern.tracks;
  for(const track of pattern.tracks)Object.assign(track,{events:[],groove:null,quantize:1,loop:0,delay:0,ghostOf:undefined});
  const note=(id,tick)=>({id,pitch:60,tick,length:10,velocity:90});
  a.events=[note('x',55)];b.events=[note('y',48)];b.groove='like 1';
  const ghost=other.tracks[0];ghost.ghostOf={patternId:pattern.id,trackId:2};
  assert.equal(resolvedEvents(song,ghost)[0].tick,55);
  materialiseGhost(song,other,1);assert.equal(resolvedEvents(song,ghost)[0].tick,55);assert.equal(ghost.groove,null);
  other.tracks[1].events=[note('z',100)];mergeTrack(song,other,2,b);
  assert.deepEqual(resolvedEvents(song,other.tracks[1]).map(n=>n.tick).sort((p,q)=>p-q),[55,100]);
});
test('a track that follows another can take its accents too',()=>{
  const song=createDemo(),pattern=song.patterns[0],[a,b]=pattern.tracks;
  for(const track of pattern.tracks)Object.assign(track,{events:[],groove:null,quantize:1,loop:0,delay:0});
  const notes=(...list)=>list.map(([tick,velocity,pitch=60],i)=>({id:`n${tick}-${i}`,pitch,tick,length:10,velocity}));
  a.events=notes([2,120],[2,60,64],[50,40]);a.loop=1;b.events=notes([0,90],[48,90],[96,90],[192,90],[230,90]);b.groove='like 1';
  const heard=()=>resolvedEvents(song,b).map(n=>n.velocity);
  assert.deepEqual(heard(),[90,90,90,90,90],'only the timing, unless asked');
  b.accents=true;assert.deepEqual(heard(),[120,40,90,120,40],'the loudest of a chord; a note with nothing near it keeps its own');
  a.events[2].velocity=55;assert.equal(heard()[1],55,'live');
  assert.ok(b.events.every(n=>n.velocity===90));
  const other=ensurePattern(song,77);other.tracks[1].events=notes([0,80]);mergeTrack(song,other,2,b);
  assert.deepEqual(resolvedEvents(song,other.tracks[1]).map(n=>n.velocity).sort((x,y)=>x-y),[55,55,80,90,120,120]);
  b.groove='16 C';assert.deepEqual(heard(),[90,90,90,90,90],'a preset has no accents');
});
