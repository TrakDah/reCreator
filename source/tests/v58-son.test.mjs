import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {inspectSon,applyPortPlan} from '../dist/modules/son.js';
import {saveRson,openRson} from '../dist/modules/rson.js';
import {channelLabel,setChannelLabel,channelUnmapped,setPortOutput,repatchChannel,compile,songTicks,songStop,barTicks,validateSong,patternOf} from '../dist/modules/model.js';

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

test('Ports and channels arrive as they were, with their names',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(bytes(),'CYBER.SON');
  const heard=new Set(compile(song).notes.map(n=>`${n.port}${n.channel+1}`));
  for(const at of ['A1','B1','D1','B14'])assert.ok(heard.has(at),`${at} is still ${at}`);
  assert.equal(channelLabel(song,'B',13),'E-Snare');
  assert.equal(channelLabel(song,'A',0),'D-110 1');
  assert.equal(channelLabel(song,'D',1),'','a factory placeholder is not a name');
  assert.doesNotThrow(()=>openRson(saveRson(song)));
});

test('An imported name is marked until its channel is mapped',{skip:!existsSync(FILE)},()=>{
  const fresh=()=>inspectSon(bytes(),'CYBER.SON').song;
  let song=fresh();
  assert.equal(channelUnmapped(song,'B',13),true);
  assert.equal(channelUnmapped(openRson(saveRson(song)).song,'B',13),true,'the mark is saved');
  setPortOutput(song,'B','loopMIDI Port');
  assert.equal(channelUnmapped(song,'B',13),true,'a cable says nothing about the sound on each channel');
  setChannelLabel(song,'B',13,'My snare');
  assert.equal(channelUnmapped(song,'B',13),false,'renaming settles it');
  setChannelLabel(song,'B',12,channelLabel(song,'B',12));
  assert.equal(channelUnmapped(song,'B',12),false,'so does keeping the name');
  assert.equal(channelLabel(song,'B',12),'E-Perc');
  assert.equal(channelUnmapped(song,'B',14),true,'one channel at a time');
  song=fresh();repatchChannel(song,'B',13,'E');
  assert.equal(channelLabel(song,'E',13),'E-Snare','the name follows a re-patch');
  assert.equal(channelUnmapped(song,'E',13),false);
});

test('On one synth, each port and channel gets a channel of its own',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON');
  const plan=report.portPlan;
  assert.equal(plan.fits,true);
  assert.equal(plan.pairs,16);
  assert.equal(new Set(plan.legend.map(l=>l.to)).size,16,'no two pairs share a channel');
  assert.ok(plan.legend.find(l=>l.to===10),'something sits on the General MIDI drum channel');
  applyPortPlan(song,plan);
  assert.equal(new Set(compile(song).notes.map(n=>n.channel)).size,16,'and all sixteen sound separately');
  for(const p of song.patterns)for(const t of p.tracks)
    if(t.events.length)assert.equal(t.port,'A');
  const snare=plan.legend.find(l=>l.fromLabel==='B14').to-1;
  assert.equal(channelLabel(song,'A',snare),'E-Snare','the names follow');
});

// The tables move when the block before them has grown, as in one of the songs
// this was checked against. Rebuild that situation from the reference file.
test('Names are found when the block before them has grown',{skip:!existsSync(FILE)},()=>{
  const old=bytes(),by=0x28a,at=0x21be,data=new Uint8Array(old);
  data.set(old.subarray(at,at+0x508),at+by);
  data.fill(0,at,at+by);
  const view=new DataView(data.buffer);view.setUint32(0x41c,view.getUint32(0x41c)+by);
  const {song}=inspectSon(data,'moved.SON');
  assert.equal(song.patterns.find(p=>p.number===2).name,'Drums');
});
test('The notepad comes along, in its lines of 64, and a block that is no notepad does not',{skip:!existsSync(FILE)},()=>{
  const {song,report}=inspectSon(bytes(),'CYBER.SON'),lines=song.notes.split('\n');
  assert.match(lines[0],/^"Cyber" +1993-12-01$/);assert.equal(lines[0].length,64);
  assert.match(lines[1],/^Musik: .*\u00f6/);assert.equal(lines.length,2);assert.equal(report.notepad,true);
  const odd=new Uint8Array(bytes());odd[0x2f20]=0;
  assert.equal(inspectSon(odd,'x.SON').song.notes,undefined);
});
