import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {songTicks} from '../dist/modules/model.js';
import {AudioEngine} from '../dist/modules/audio.js';
import {exportMidi} from '../dist/modules/midi.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {insertTime,cutTime,repeatTime} from '../dist/modules/arrange.js';
import {tempoMap,bpmAt,setTempo,tempoSteps,fitTime,readTime,timeText,cleanBpm,moveTempo} from '../dist/modules/tempo.js';

const BAR=576;   // the demo is in 3/4
const near=(a,b,by=1e-6,what='')=>assert.ok(Math.abs(a-b)<by,`${what} ${a} is not ${b}`);
const made=(...tempos)=>{const song=createDemo();song.bpm=120;for(const [bar,bpm,glide] of tempos)setTempo(song,(bar-1)*BAR,bpm,glide);return song;};
const list=song=>(song.tempos||[]).map(t=>[t.tick/BAR+1,t.bpm,...(t.glide?['glide']:[])]);

test('Time and place follow each other through steps and glides',()=>{
  const plain=tempoMap(made());assert.ok(plain.fixed);near(plain.seconds(192),.5);
  const steps=tempoMap(made([2,60]));near(steps.seconds(BAR),1.5);near(steps.seconds(2*BAR),4.5);near(steps.seconds(-192),-.5);
  const song=made([2,60,true],[4,200],[5,90,true],[6,90]),map=tempoMap(song);
  // The glide itself, against a sum of very small steps.
  let sum=0;for(let t=0;t<BAR;t+=.01)sum+=.01*60/192/(120-60*(t+.005)/BAR);
  near(map.seconds(BAR),sum,1e-4,'glide');near(bpmAt(song,BAR/2),90);
  for(let t=-300;t<7*BAR;t+=37)near(map.tick(map.seconds(t)),t,1e-6,'there and back');
});
test('Every note is sent where the tempo puts it, through a cycle and a change while playing',async()=>{
  const song=made([2,60,true],[3,240]),sent=[];song.chainMute={};
  const real=performance.now;let clock=1000;performance.now=()=>clock;
  const e=new AudioEngine();e.setSink({play:(n,at)=>sent.push([n.tick,at/1000]),allNotesOff(){}});e.keepAwake=()=>{};
  try{
    const options={scope:'arrange',cycleStart:0,cycleEnd:3*BAR};e.loop=true;
    await e.play(song,options);e.ticker.stop();
    const start=e.baseTime,map=tempoMap(song),pass=map.seconds(3*BAR);
    const notes=e.sequence.notes.length;
    while(sent.length<notes*2+5){clock+=20;e.schedule();e.ticker.stop();
      near(e.getPosition(),map.tick(((clock/1000-start)%pass+pass)%pass),clock/1000<start?1e9:1e-5,'position');}
    sent.forEach(([tick,at],i)=>near(at,start+Math.floor(i/notes)*pass+map.seconds(tick),1e-6,`note ${i}`));
    const at=e.getPosition();setTempo(song,2*BAR,100);e.refresh(song,options);near(e.getPosition(),at,1e-5,'the place is kept');
    await e.play(song,{scope:'pattern',patternId:song.patterns[0].id,bpm:77});e.ticker.stop();assert.ok(e.map.fixed);near(e.secondsPerTick,60/77/192,1e-12);
  }finally{performance.now=real;e.playing=false;e.ticker.stop();}
});
test('A MIDI file lasts as long as the song',()=>{
  const song=made([2,60,true],[3,240],[5,90]);let sum=0;const steps=tempoSteps(song),map=tempoMap(song);
  steps.forEach((s,i)=>{const to=steps[i+1]?.tick??8*BAR;sum+=(to-s.tick)*60/192/s.bpm;});
  near(sum,map.seconds(8*BAR));
  assert.equal(new Set(steps.map(s=>s.tick)).size,steps.length);
  const bytes=exportMidi(song);let count=0;for(let i=0;i<bytes.length-2;i++)if(bytes[i]===255&&bytes[i+1]===81&&bytes[i+2]===3)count++;
  assert.equal(count,steps.length);
  assert.equal(tempoSteps(song,-BAR)[0].tick,-BAR);
});
test('Tempo changes move with the bars that are inserted, cut out and repeated',()=>{
  let s=made([3,60],[5,90]);insertTime(s,BAR*2,BAR*4);assert.deepEqual(list(s),[[5,60],[7,90]]);
  s=made([3,60],[5,90]);cutTime(s,BAR,BAR*3);assert.deepEqual(list(s),[[2,60],[3,90]],'the tempo after the cut stays what it was');
  s=made([3,60],[5,90]);cutTime(s,BAR*2,BAR*4);assert.deepEqual(list(s),[[3,90]]);
  s=made([3,60],[5,90]);repeatTime(s,BAR,BAR*3);assert.deepEqual(list(s),[[3,60],[4,120],[5,60],[7,90]]);
  s=made();insertTime(s,0,BAR);assert.equal(s.tempos,undefined);
});
test('A part can be made to last a given time, and the rest keeps its tempo',()=>{
  const part=(s,l,r)=>tempoMap(s).seconds(r)-tempoMap(s).seconds(l);
  let s=made([3,60]);const after=part(s,4*BAR,6*BAR);fitTime(s,BAR,4*BAR,10);near(part(s,BAR,4*BAR),10,1e-3);near(part(s,4*BAR,6*BAR),after);near(part(s,0,BAR),1.5);
  s=made();fitTime(s,0,songTicks(s),60);assert.equal(s.tempos,undefined,'the whole song needs no change');near(part(s,0,songTicks(s)),60,1e-3);
  assert.throws(()=>fitTime(made(),0,BAR,.01),/needs a tempo of/);
  assert.throws(()=>fitTime(made([3,60,true]),BAR,4*BAR,9),/crosses a locator/);assert.throws(()=>fitTime(made(),0,BAR,null),/Write a time/);
  assert.equal(readTime('1:02,5'),62.5);assert.equal(readTime('32'),32);assert.equal(readTime('x'),null);assert.equal(timeText(62.5),'1:02.500');
});
test('Tempo is read, limited and saved with the song',()=>{
  assert.equal(cleanBpm('98,55'),98.55);assert.equal(cleanBpm('9'),20);assert.equal(cleanBpm(''),null);assert.equal(cleanBpm('fast'),null);
  const song=made([2,60,true],[3,240]),back=openRson(saveRson(song)).song;assert.deepEqual(back.tempos,song.tempos);
  for(const tempos of [{},[{tick:1.5,bpm:60}],[{tick:5,bpm:60},{tick:5,bpm:70}],[{tick:5,bpm:0}]])assert.throws(()=>saveRson({...song,tempos}));
  assert.throws(()=>moveTempo(song,BAR,2*BAR),/already/);
});

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-tempo'],{cwd:root});
const html=readFileSync(root+'.test-build-tempo/START-reCreator.html','utf8');
test('The TEMPO window adds, moves, glides, fits and removes, each with UNDO',()=>{
  const dom=new JSDOM(html,{url:'https://recreator.test/',runScripts:'dangerously',beforeParse(w){w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);$('midiOut').click();
  try{
    const put=(el,v)=>{el.value=v;el.dispatchEvent(new w.Event('change',{bubbles:true}));},field=n=>d.querySelector(`[data-tempo="${n}"]`),rows=()=>d.querySelectorAll('#tempoRows .tempo-row').length;
    put($('tempo'),'98,5');assert.equal($('tempo').value,'98.5');$('undo').click();assert.equal($('tempo').value,'104');
    $('tempoOpen').click();assert.ok($('tempoDialog').open);const whole=$('tempoWhole').textContent;
    $('tempoAdd').click();assert.equal(rows(),2);assert.equal(d.activeElement.dataset.tempo,'0.bpm');assert.match($('tempoSummary').textContent,/2 TEMPOS$/);
    put(field('0.bpm'),'52');assert.notEqual($('tempoWhole').textContent,whole);put(field('0.bpm'),'x');assert.match($('tempoNote').textContent,/Write a tempo/);
    put(field('0.at'),'5 1');put(field('0.how'),'glide');assert.equal(field('0.how').value,'glide');assert.equal(field('0.bpm').value,'52');
    put($('tempoFit'),'1:00');assert.match($('tempoFit').value,/^(1:00\.000|0:59\.999|1:00\.001)$/);
    d.querySelector('[data-tempo-off="0"]').click();assert.equal(rows(),1);assert.equal($('tempoSummary').textContent,'TEMPO');
    $('undo').click();assert.match($('tempoSummary').textContent,/2 TEMPOS$/);
    assert.ok([...d.querySelectorAll('.mute-cell[aria-pressed=false]')].every(c=>c.textContent==='\u00b7'),'every unmuted track has its dot');
  }finally{w.close();}
});
