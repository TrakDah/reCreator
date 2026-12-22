import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarise,phaseLocked,expectedControlSd,PUMP,TimingRun} from '../dist/modules/timing.js';

const grid=(n,interval)=>Array.from({length:n},(_,i)=>i*interval);

test('Latency is reported apart from jitter',()=>{
  // every note 11.8 ms late by exactly the same amount: high offset, no jitter
  const expected=grid(200,137);
  const arrivals=expected.map(t=>t+11.8);
  const s=summarise(expected,arrivals,{interval:137});
  assert.ok(Math.abs(s.mean-11.8)<1e-9,'the offset is reported');
  assert.ok(s.sd<1e-9,'and does not appear as jitter');
  assert.equal(s.verdict.rank,'good');
});

test('A uniform pump lateness measures as the pump interval predicts',()=>{
  // what "sent immediately" does: 0..PUMP ms late, uniformly
  const expected=grid(400,137);
  const arrivals=expected.map((t,i)=>t+((i*7919)%1000)/1000*PUMP);
  const s=summarise(expected,arrivals,{interval:137,scheduled:false});
  assert.ok(Math.abs(s.sd-expectedControlSd())<0.6,
    `control spread ${s.sd.toFixed(2)} should sit near ${expectedControlSd().toFixed(2)}`);
  assert.equal(s.verdict.rank,'control','a control run is not judged as a result');
});

test('A control on a grid that divides into the pump is flagged as invalid',()=>{
  assert.equal(phaseLocked(125,false),true,'125 is five pump ticks');
  assert.equal(phaseLocked(137,false),false);
  assert.equal(phaseLocked(125,true),false,'scheduled runs are unaffected');
  const expected=grid(100,125);
  const arrivals=expected.map(t=>t+12);          // constant lateness, as it would be
  assert.equal(summarise(expected,arrivals,{interval:125,scheduled:false}).locked,true);
});

test('Lost notes are counted and block a tight verdict',()=>{
  const expected=grid(100,137);
  const arrivals=expected.slice(0,96).map(t=>t+0.2);
  const s=summarise(expected,arrivals,{interval:137});
  assert.equal(s.lost,4);
  assert.equal(s.verdict.rank,'bad','missing notes are not a tight result');
});

test('The histogram buckets absolute error by millisecond',()=>{
  const expected=grid(30,137);
  const arrivals=expected.map((t,i)=>t+(i<20?0.4:3.5));
  const s=summarise(expected,arrivals,{interval:137});
  const total=s.buckets.reduce((a,b)=>a+b,0);
  assert.equal(total,30,'every measurement lands in a bucket');
  const used=s.buckets.map((n,i)=>[i,n]).filter(([,n])=>n>0);
  assert.equal(used.length,2,'two clusters');
  assert.deepEqual(used.map(([,n])=>n),[20,10],'twenty near, ten far');
  assert.equal(used[1][0]-used[0][0],1,'and they sit in adjacent buckets');
});

test('Too few arrivals is reported rather than summarised',()=>{
  const s=summarise(grid(50,137),[1,2,3],{interval:137});
  assert.equal(s.ok,false);
  assert.equal(s.received,3);
});

test('A run schedules every note once and cleans up after itself',()=>{
  const sent=[];
  const output={send:(bytes,at)=>sent.push({bytes:[...bytes],at})};
  const input={onmidimessage:null};
  const run=new TimingRun({output,input,clock:()=>1000});
  run.start({seconds:1,interval:200,scheduled:true});
  assert.ok(typeof input.onmidimessage==='function','listening on the input');
  run.stop();
  assert.equal(input.onmidimessage,null,'listener removed');
  assert.ok(sent.some(m=>m.bytes[0]===0xb0),'all notes off on the way out');
  const ons=sent.filter(m=>(m.bytes[0]&0xf0)===0x90);
  assert.deepEqual([...new Set(ons.map(m=>m.at))].length,ons.length,'no note scheduled twice');
});
