import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';
import {compile} from '../dist/modules/model.js';
import {createDemo} from '../dist/modules/demo.js';
import {openRson,saveRson} from '../dist/modules/rson.js';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-transpose'],{cwd:root});
const html=readFileSync(root+'.test-build-transpose/START-reCreator.html','utf8');

test('TRANSPOSE takes the whole MIDI range, both ways',()=>{
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const w=dom.window,field=w.document.querySelector('#transpose');
  try{
    for(const [typed,want] of [['36','36'],['-48','-48'],['127','127'],['-127','-127'],['200','127'],['-200','-127']]){
      field.value=typed;field.dispatchEvent(new w.Event('change',{bubbles:true}));
      assert.equal(field.value,want,typed);
    }
  }finally{w.close();}
});
test('A wide transpose plays, stays inside MIDI and survives saving',()=>{
  const song=createDemo(),track=song.patterns.find(p=>p.id==='p1').tracks[0];
  track.events=track.events.slice(0,1);track.events[0].pitch=20;
  const pitch=s=>compile(s).notes.find(n=>n.patternId==='p1'&&n.trackId===track.id).pitch;
  track.transpose=60;assert.equal(pitch(song),80);
  assert.equal(pitch(openRson(saveRson(song,{leftLocator:0,rightLocator:3072})).song),80);
  track.transpose=127;assert.equal(pitch(song),127);
  track.transpose=-127;assert.equal(pitch(song),0);
});
