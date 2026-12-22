import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {inspectSon} from '../dist/modules/son.js';
import {compile,songTicks,songStop,barTicks,validateSong,patternOf} from '../dist/modules/model.js';

const FILE=new URL('./CYBER.SON',import.meta.url);
const bytes=()=>new Uint8Array(readFileSync(FILE));

test('A real song reads into a valid project',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON');
  assert.doesNotThrow(()=>validateSong(song),'the result is a project the app can hold');
  assert.equal(report.confidence,'high','the file matches the format profile');
  assert.equal(report.warnings.length,0);
  assert.equal(report.notes,1472,'every note-on in the file becomes a note');
  assert.equal(report.entries,96);
  assert.deepEqual(report.chains,['A','B','C','D']);
  assert.deepEqual(report.ports,['A','B','D'],'three of the six ports were in use');
  assert.equal(report.preRollBars,1,'the SysEx bar before bar 1 is kept');
  assert.equal(report.stopMarker,true,'pattern 00 ends the song');
});

test('It plays back as the decoder said it should',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(bytes(),'CYBER.SON');
  const built=compile(song);
  assert.equal(songTicks(song),89088,'the song ends where the stop marker is');
  assert.equal(songStop(song),89088);
  assert.equal(1+songTicks(song)/barTicks(song),117,'bar 117');
  // the decoder's own render of this file produced 6728 notes
  assert.ok(Math.abs(built.notes.length-6728)<40,
    `within a few notes of the reference, got ${built.notes.length}`);
  const chains=new Set(built.notes.map(n=>n.chain));
  assert.equal(chains.size,4,'all four chains sound');
  // the pre-roll bar carried setup data, not notes, so it is an entry with nothing to sound
  assert.ok(song.arrangement.some(e=>e.start<0),'the pre-roll entry is kept');
  assert.equal(built.start,-barTicks(song),'and the timeline begins a bar early');
});

test('Per-occurrence mutes come across, which is the whole point',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON');
  assert.equal(report.mutes.verdict,'corroborated');
  assert.equal(report.mutes.all_on,0,
    'not one entry plays every track, which is the bug this format has always had');
  // the bass pattern lights exactly one variant at each of its placements
  const selector=report.mutes.variant_selectors[0];
  assert.ok(selector,'a variant-selector pattern was recognised');
  assert.ok(selector.of>=10&&selector.occurrences>=10);
  const combos=new Set(song.arrangement.map(e=>e.muted.join(',')));
  assert.ok(combos.size>10,'the arrangement carries many different mute combinations');
});

test('It reports what it could not read, rather than inventing it',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON');
  assert.deepEqual(report.unmapped,['DELAY','LOWEST','HIGHEST','GHOST OF']);
  assert.deepEqual(report.unread,['QUANTIZE','COMPRESS']);
  for(const pattern of song.patterns)for(const track of pattern.tracks){
    assert.equal(track.delay,0,'unmapped parameters arrive neutral');
    assert.equal(track.lowest,null);
    assert.equal(track.highest,null);
    assert.equal(track.ghostOf,undefined);
    assert.equal(track.quantize,1,'and unread ones are left off rather than guessed');
    assert.equal(track.compress,1);
  }
});

test('A file that is not a Notator song is refused or flagged',()=>{
  assert.throws(()=>inspectSon(new Uint8Array(100),'tiny.bin'),/too small/i);
  const noise=new Uint8Array(52026);
  for(let i=0;i<noise.length;i+=1)noise[i]=(i*37)&255;
  let flagged=false;
  try{ flagged=inspectSon(noise,'noise.bin').report.confidence==='doubtful'; }
  catch{ flagged=true; }
  assert.equal(flagged,true,'either refused, or read as doubtful rather than silently wrong');
});

test('Each port and channel keeps a channel of its own',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON');
  const plan=report.portPlan;
  assert.equal(plan.fits,true);
  assert.equal(plan.pairs,16,'three ports, sixteen pairs, and sixteen channels to hold them');
  const to=new Set(plan.legend.map(l=>l.to));
  assert.equal(to.size,16,'no two pairs share a channel');
  // three ports all used channel 1; folding them together would have merged them
  const ones=plan.legend.filter(l=>/^[A-F]1$/.test(l.fromLabel));
  assert.ok(ones.length>1,'more than one port used channel 1');
  assert.equal(new Set(ones.map(l=>l.to)).size,ones.length,'and they stay apart');
  const drums=plan.legend.find(l=>l.to===10);
  assert.ok(drums,'something sits on the General MIDI drum channel');
  const sounding=new Set(compile(song).notes.map(n=>n.channel));
  assert.equal(sounding.size,16,'and all sixteen sound separately');
  for(const p of song.patterns)for(const t of p.tracks)
    if(t.events.length)assert.equal(t.port,'A','everything now speaks to one output');
});
