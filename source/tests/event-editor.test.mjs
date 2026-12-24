import test from 'node:test';
import assert from 'node:assert/strict';
import {eventBar,editEvent,justShort,resizeHeld} from '../dist/modules/event-editor.js';

test('upper bar encodes onset and duration, with explicit cross-bar continuation',()=>{
  const short=eventBar({tick:672,length:96},576);
  assert.ok(Math.abs(short.left-100/6)<1e-10);assert.ok(Math.abs(short.width-100/6)<1e-10);assert.equal(short.continues,false);
  const g=eventBar({tick:480,length:384},576);
  assert.equal(g.left,480/576*100);assert.equal(g.width,96/576*100);assert.equal(g.continues,true);
});
test('the first tick of any bar sits flush against the left edge',()=>{
  for(const bar of [0,1,2,7]){
    const b=eventBar({tick:bar*576,length:48},576);
    assert.equal(b.left,0,`bar ${bar+1} must start at 0%`);
  }
});
test('moving a note preserves duration and pitch, stays in its bar and fits pattern',()=>{
  const n={tick:672,length:288,pitch:76};
  assert.deepEqual(editEvent(n,144,'move',576,2304,48),{...n,tick:816});
  assert.equal(editEvent(n,-9999,'move',576,2304,48).tick,576);
  assert.equal(editEvent(n,9999,'move',576,2304,48).tick,1128);
  const tail={...n,tick:2016};
  assert.deepEqual(editEvent(tail,192,'move',576,2304,48),tail);
  assert.equal(n.tick,672);
});
test('resize preserves onset/pitch, supports continuation, clamps at pattern end',()=>{
  const n={tick:480,length:96,pitch:76};
  assert.deepEqual(editEvent(n,288,'resize',576,2304,48),{...n,length:383});
  assert.equal(editEvent(n,-9999,'resize',576,2304,48).length,24);
  assert.equal(editEvent(n,9999,'resize',576,2304,48).length,1823);
  assert.equal(n.length,96);
});
test('a length made by hand ends a tick before the step',()=>{
  assert.deepEqual([48,96,192,24,47,1].map(x=>justShort(x)),[47,95,191,24,47,1]);
  assert.equal(justShort(24,24),23);
  const held=[{id:'a',tick:0,length:47},{id:'b',tick:0,length:48},{id:'c',tick:0,length:30},{id:'d',tick:90,length:47},{id:'e',tick:0,type:'control'}];
  assert.deepEqual(resizeHeld(held,held[0],95,48,170).map(n=>n.length),[95,95,78,80]);
});
