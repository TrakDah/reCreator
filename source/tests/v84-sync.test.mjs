import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {createDemo} from '../dist/modules/demo.js';
import {AudioEngine} from '../dist/modules/audio.js';
import {tempoMap,setTempo} from '../dist/modules/tempo.js';
import {SyncOut,SyncIn} from '../dist/modules/sync.js';

const BAR=576,near=(a,b,by,what='')=>assert.ok(Math.abs(a-b)<by,`${what} ${a} is not ${b}`);
async function room(run){
  const real=performance.now,t={ms:5000};performance.now=()=>t.ms;
  const log=[],notes=[],device={send:(data,at)=>log.push([data,at??t.ms])};
  const e=new AudioEngine();e.keepAwake=()=>{};e.setSink({play:(n,at)=>notes.push([n.tick,at]),allNotesOff(){},devices:()=>new Set()});
  t.pass=ms=>{const end=t.ms+ms;while(t.ms<end){t.ms+=20;e.ticker.stop();e.schedule();}e.ticker.stop();};
  try{await run({t,e,log,notes,device,kinds:s=>log.filter(([d])=>d[0]===s)});}finally{performance.now=real;e.playing=false;e.ticker.stop();}
}
test('START sends Start and 24 pulses a quarter note, on the beat, through tempo changes',()=>room(async({t,e,log,device,kinds})=>{
  const song=createDemo();song.bpm=120;setTempo(song,BAR,60,true);setTempo(song,2*BAR,200);
  e.sync=new SyncOut();e.sync.connect(device);
  await e.play(song,{scope:'arrange'});const base=e.baseTime,map=tempoMap(song);t.pass(9000);
  assert.deepEqual(log[0][0],[0xfa]);assert.ok(log[0][1]<log[1][1],'Start comes before its first pulse');
  const pulses=kinds(0xf8);assert.ok(pulses.length>150);
  pulses.forEach(([,at],i)=>near(at,(base+map.seconds(i*8))*1000,1e-6,`pulse ${i}`));
  e.pause();assert.deepEqual(log.at(-1)[0],[0xfc]);
  const n=log.length;t.pass(500);assert.equal(log.length,n,'silent after STOP');
}));
test('From inside the song it sends the place; a count-in before bar 1 is waited out; the delay moves the pulses',()=>room(async({t,e,log,device,kinds})=>{
  const song=createDemo();song.bpm=120;e.sync=new SyncOut();e.sync.connect(device);e.sync.delay=-30;
  e.position=8*BAR+10;await e.play(song,{scope:'arrange'});const base=e.baseTime;t.pass(300);
  assert.deepEqual(log[0][0],[0xf2,97,0],'bar 9 and one sixteenth');assert.deepEqual(log[1][0],[0xfb]);
  near(kinds(0xf8)[0][1],(base+(8*BAR+48)/384)*1000-30,1e-6);
  e.pause();log.length=0;e.preroll=-BAR;e.position=-BAR;await e.play(song,{scope:'arrange'});const zero=e.baseTime;t.pass(2000);
  assert.deepEqual(log[0][0],[0xfa]);near(kinds(0xf8)[0][1],zero*1000-30,1e-6);
}));
test('A CYCLE, an edit or new locators do not stop what follows, and no pulse is lost or sent twice',()=>room(async({t,e,log,device,kinds})=>{
  const song=createDemo();song.bpm=120;e.sync=new SyncOut();e.sync.connect(device);
  const options={scope:'arrange',cycleStart:0,cycleEnd:2*BAR};e.loop=true;
  await e.play(song,options);t.pass(4000);e.setSong(song,options);t.pass(1500);e.setCycleRange(0,BAR);t.pass(1000);e.refresh(song,options);t.pass(700);e.setLoop(false);t.pass(500);
  assert.equal(kinds(0xfa).length,1);assert.equal(kinds(0xfc).length,0);assert.equal(kinds(0xfb).length,0);
  const at=kinds(0xf8).map(x=>x[1]);for(let i=1;i<at.length;i++)near(at[i]-at[i-1],60000/120/24,1e-6,`gap ${i}`);
  e.seek(4*BAR);assert.equal(kinds(0xfc).length,1);assert.deepEqual(kinds(0xf2)[0][0],[0xf2,48,0]);
}));
test('A cable shared with the notes gets its pulses back when the queue is emptied',()=>room(async({t})=>{
  const out=new SyncOut(),sent=[];out.connect({send:(d,at)=>sent.push([d[0],at]),clear(){}});
  out.start(0);out.run(t.ms+130,tick=>t.ms+tick*2.6);const before=sent.length;assert.ok(before>5);
  t.ms+=50;out.emptied();out.run(t.ms+80,tick=>5000+tick*2.6);
  const again=sent.slice(before).map(x=>x[1]);assert.ok(again.every(at=>at>=t.ms)&&again.length===sent.slice(0,before).filter(x=>x[0]===0xf8&&x[1]>t.ms).length);
}));
function master(t,s,bpm,shake=0){let seed=3;const next=()=>(seed=seed*16807%2147483647)/2147483647*2-1;
  return {at:t.ms,pulse(){const step=60000/bpm/24;this.at+=step;s.receive([0xf8],this.at+next()*shake);}};}
test('Following a clock: the place and the tempo are right, also when the pulses shake',()=>room(async({t,e,notes})=>{
  const song=createDemo(),s=new SyncIn();let started;
  s.connect({name:'x',addEventListener(){},removeEventListener(){}});
  s.ontime=(...a)=>e.follow(...a);
  s.onstart=(tick,ms,bpm)=>{started=[tick,bpm];e.outside=bpm||100;e.startAt=ms;e.position=tick;e.loadTimeline(song,{scope:'arrange'});e.prepareSequence();e.begin();};
  s.onstop=()=>e.pause();
  const m=master(t,s,140,1);
  for(let i=0;i<30;i++){m.pulse();t.ms=Math.max(t.ms,m.at);}                 // running free before Start
  s.receive([0xf2,24,0],t.ms);s.receive([0xfb],t.ms);
  const first=m.at+60000/140/24;
  for(let i=0;i<24*14;i++){m.pulse();t.ms=Math.max(t.ms,m.at);if(i%2)e.schedule();e.ticker.stop();
    if(i>30)near(e.getPosition(),24*48+i*8,1.2,`place at pulse ${i}`);}
  assert.equal(started[0],24*48);near(started[1],140,3);near(e.bpm,140,1.5);
  const late=notes.filter(([tick])=>tick>24*48+200).map(([tick,at])=>at-(first+(tick-24*48)*60000/140/192));
  assert.ok(late.length>10);late.forEach(x=>near(x,0,2.5,'note'));
  s.receive([0xfc],t.ms);assert.equal(e.playing,false);assert.equal(s.running,false);
}));
test('Following goes on right after a jump at either end, inside a CYCLE',()=>room(async({t,e,notes})=>{
  const song=createDemo(),s=new SyncIn();s.connect({name:'x',addEventListener(){},removeEventListener(){}});
  s.ontime=(...a)=>e.follow(...a);const options={scope:'arrange',cycleStart:0,cycleEnd:2*BAR};
  s.onstart=(tick,ms,bpm)=>{e.outside=bpm||120;e.startAt=ms;if(e.playing)return e.seek(tick);e.position=tick;e.loop=true;e.loadTimeline(song,options);e.prepareSequence();e.begin();};
  const m=master(t,s,120);s.receive([0xfa],t.ms);
  const go=n=>{for(let i=0;i<n;i++){m.pulse();t.ms=Math.max(t.ms,m.at);e.schedule();e.ticker.stop();}};
  go(1+200);near(e.getPosition(),1600%(2*BAR),.5,'second time round');
  e.seek(50);go(3);near(e.getPosition(),(1600+24)%(2*BAR),.5,'moved here: back to the clock');
  notes.length=0;go(80);assert.ok(notes.length>4);
  s.receive([0xf2,12,0],t.ms);go(1);near(e.getPosition(),576,.5,'moved there');
  e.follow(null);assert.equal(e.outside,null);assert.equal(e.playing,false);s.connect(null);
}));
const heard={},sent={};
const port=(name,kind)=>kind==='in'?{id:'i'+name,name,state:'connected',addEventListener:(_,f)=>(heard[name]??=new Set()).add(f),removeEventListener:(_,f)=>heard[name]?.delete(f)}
  :{id:'o'+name,name,state:'connected',send:d=>(sent[name]??=[]).push(d[0])};
const access={inputs:new Map(['one','two','three'].map(n=>[n,port(n,'in')])),outputs:new Map(['one','two','three'].map(n=>[n,port(n,'out')]))};
const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-sync'],{cwd:root});
const html=readFileSync(root+'.test-build-sync/START-reCreator.html','utf8');
test('MIDI STUDIO chooses the clock, START sends it, and a clock from outside starts reCreator',async()=>{
  const dom=new JSDOM(html,{url:'https://recreator.test/',runScripts:'dangerously',beforeParse(w){Object.defineProperty(w.navigator,'requestMIDIAccess',{value:async()=>access});Object.defineProperty(w.navigator,'permissions',{value:{query:async()=>({state:'granted'})}});w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};}});
  const w=dom.window,d=w.document,$=id=>d.getElementById(id);$('midiOut').click();
  const wait=ms=>new Promise(r=>setTimeout(r,ms)),put=(id,v)=>{$(id).value=v;$(id).dispatchEvent(new w.Event('change',{bubbles:true}));};
  const tell=(name,...bytes)=>{for(const f of heard[name])f({data:bytes,timeStamp:w.performance.now()});};
  try{
    await wait(20);assert.equal($('syncMode').textContent,'INTERNAL');$('openStudio').click();await wait(20);
    const portA=d.querySelector('[data-port-out="A"]');portA.value='one';portA.dispatchEvent(new w.Event('change',{bubbles:true}));
    assert.ok([...$('clockIn').options].find(o=>o.value==='one').disabled,'a cable played into cannot be followed');
    put('clockOut','two');assert.match($('clockNote').textContent,/go to two/);$('closeStudio').click();
    sent.two=[];$('play').click();await wait(120);assert.ok(sent.two.includes(0xfa)&&sent.two.includes(0xf8));assert.ok(!sent.one.includes(0xf8));
    $('stop').click();assert.equal(sent.two.at(-1),0xfc);
    put('clockIn','three');assert.equal($('syncMode').textContent,'MIDI');
    // What the clock uses is seen where the ports get their cables.
    const cables=()=>[...d.querySelector('[data-port-out="B"]').options].slice(1).map(o=>`${o.textContent}${o.disabled?' -':''}`);
    assert.deepEqual(cables(),['one','two (SYNC goes out here) -','three (SYNC comes in here) -']);
    assert.deepEqual([...$('clockOut').options].slice(1).map(o=>`${o.textContent}${o.disabled?' -':''}`),['one (port A)','two','three (followed) -']);
    $('play').click();await wait(20);assert.match($('transportMessage').textContent,/Following the clock from three/);
    const go=async n=>{for(let i=0;i<n;i++){tell('three',0xf8);await wait(20);}};
    tell('three',0xfa);await go(8);assert.match($('transportMessage').textContent,/Started by three/);
    tell('three',0xfc);assert.match($('transportMessage').textContent,/Stopped by three/);
    $('record').click();await wait(10);assert.match($('transportMessage').textContent,/Ready to record/);
    tell('three',0xfa);await go(5);assert.match($('transportMessage').textContent,/Recording track/);tell('three',0xfc);await wait(10);
    put('clockIn','');assert.equal($('syncMode').textContent,'INTERNAL');assert.deepEqual(cables(),['one','two (SYNC goes out here) -','three']);
  }finally{w.close();}
});
