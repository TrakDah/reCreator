import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile,patternOf,trackOf,orderedChain,beatTicks,
        QUANTIZE_STEPS,QUANTIZE_MODES,CAPTURE_MAX,quantizeLabel,trackQuantize,trackGroove,
        quantizeTick,quantizeEvents,captureSettings,resolvedEvents} from '../dist/modules/model.js';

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

test('GROOVE is stored but never applied',()=>{
  const song=createDemo();
  const track=song.patterns[0].tracks[0];
  assert.equal(trackGroove(track),null,'nothing by default');
  track.groove='16 C';
  assert.equal(trackGroove(track),'16 C','an imported value is kept');
  track.events=[{id:'a',pitch:60,tick:10,length:48,velocity:90}];
  assert.equal(resolvedEvents(song,track)[0].tick,10,'and changes no timing');
  assert.ok(QUANTIZE_MODES.some(m=>m.id==='musical2'));
});
