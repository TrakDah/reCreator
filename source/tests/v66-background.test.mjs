import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Ticker} from '../dist/modules/audio.js';

test('The scheduler is driven by a worker, which a covered window does not slow down',()=>{
  const sent=[];let worker;
  globalThis.document={};
  globalThis.Worker=class{constructor(){worker=this;}postMessage(m){sent.push(m);}};
  try{
    let runs=0;const ticker=new Ticker();
    ticker.start(()=>runs++,25);
    worker.onmessage();worker.onmessage();
    assert.equal(runs,2);
    ticker.stop();worker.onmessage();
    assert.equal(runs,2,'a tick already on its way after STOP is ignored');
    assert.deepEqual(sent,[25,0]);
  }finally{delete globalThis.document;delete globalThis.Worker;}
});

test('Without a worker the page timer takes over',async()=>{
  const ticker=new Ticker();
  await new Promise(done=>ticker.start(done,1));
  ticker.stop();
  assert.equal(ticker.timer,null);
});

test('MIDI keeps time without any sound device, and switching clocks keeps the place',async()=>{
  const {AudioEngine}=await import('../dist/modules/audio.js');
  const {createDemo}=await import('../dist/modules/demo.js');
  const song=createDemo(),sent=[];
  const e=new AudioEngine(),sink={play:(n,at)=>sent.push([n.tick,at]),allNotesOff(){}};
  e.setSink(sink);
  await e.play(song,{scope:'arrange'});             // no AudioContext exists here
  e.ticker.stop();
  assert.equal(e.playing,true);
  assert.ok(sent.length>0);
  for(const [tick,at] of sent)
    assert.ok(Math.abs(at/1000-(e.baseTime+tick*e.secondsPerTick))<1e-6,'every note sits exactly on the grid');
  const real=performance.now;let shift=0;
  performance.now=()=>real.call(performance)+shift;
  try{
    shift=1000;const before=e.getPosition();
    e.context={currentTime:5,state:'running'};e.voice=()=>{};
    e.setSink(null);await new Promise(r=>setTimeout(r));e.ticker.stop();
    assert.equal(e.playing,true,'the built-in synth takes over');
    assert.ok(Math.abs(e.position-before)<20,'from the same place');
  }finally{performance.now=real;e.playing=false;e.ticker.stop();}
});
