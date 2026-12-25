import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {JSDOM} from 'jsdom';

const root=fileURLToPath(new URL('../',import.meta.url));
execFileSync('python3',['scripts/package-local.py',root+'.test-build-chord'],{cwd:root});
const source=readFileSync(root+'.test-build-chord/START-reCreator.html','utf8');
// Notes down what is sent to be heard, in place of playing it.
const html=source.replace('engine.audition({pitch:to.pitch','(window.heard||=[]).push(to.pitch);if(false)engine.audition({pitch:to.pitch')
  // The melody gets a voice under every third note, so that there are chords.
  .replace('song:createDemo()','song:(d=>{const t=d.patterns[0].tracks[0];t.events.push(...t.events.filter((_,i)=>i%3===0).map(n=>({...n,id:n.id+"low",pitch:n.pitch-4})));return d;})(createDemo())');

test('CHORD sounds the notes that begin together, and only them',()=>{
  assert.notEqual(html,source);
  const dom=new JSDOM(html,{runScripts:'dangerously',beforeParse(w){
    w.structuredClone=structuredClone;w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;
    w.requestAnimationFrame=()=>0;w.HTMLElement.prototype.scrollIntoView=()=>{};}});
  const w=dom.window,$=id=>w.document.getElementById(id);
  try{
    const click=(el,more={})=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true,...more}));
    // Every note of every track, alone and then with CHORD.
    const listen=()=>[...$('eventRows').querySelectorAll('[data-note]')].map(row=>row.dataset.note).map(id=>{
      w.heard=[];click($('eventRows').querySelector(`[data-note="${id}"]`));return w.heard;});
    const alone=listen();
    assert.ok(alone.length>1&&alone.every(h=>h.length===1),JSON.stringify(alone));
    click($('chord'));
    assert.equal($('chord').getAttribute('aria-pressed'),'true');
    const place=[...$('eventRows').querySelectorAll('[data-note]')].map(r=>[...r.children].slice(1,5).map(c=>c.textContent).join(' '));
    assert.ok(new Set(place).size<place.length,'the demo has notes that begin together');
    listen().forEach((h,i)=>{
      const together=alone.filter((_,j)=>place[j]===place[i]).map(x=>x[0]).sort();
      assert.deepEqual([...h].sort(),together);assert.equal(h[0],alone[i][0]);
    });
    click($('midiOut'));assert.ok(listen().every(h=>!h.length));
  }finally{w.close();}
});
