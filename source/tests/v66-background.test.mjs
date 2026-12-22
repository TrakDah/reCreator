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
