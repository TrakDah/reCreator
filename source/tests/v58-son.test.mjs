import {addSet,setIsThere,lanesOf} from '../dist/modules/hyper.js';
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
  assert.deepEqual(report.unmapped,['GROOVE']);
  // Eight bass tracks have COMPRESS 1:2, and the track they were taken from is hidden.
  const all=song.patterns.flatMap(p=>p.tracks);
  assert.equal(all.filter(t=>t.compress===.5).length,8);assert.ok(all.every(t=>t.compress===1||t.compress===.5));
  assert.deepEqual(all.filter(t=>t.hidden).map(t=>t.name),['Bas"#80"']);
  for(const track of all){assert.equal(track.delay,0);assert.equal(track.lowest,null);assert.equal(track.highest,null);assert.equal(track.ghostOf,undefined);}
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
test('Hyper Sets come along, and drum channels get their lanes from them',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(bytes(),'CYBER.SON'),sets=song.hyperSets,list=key=>song.lanes[key].list;
  assert.deepEqual(sets.map(s=>s.lanes.length),[15,16,16,15,3]);
  assert.deepEqual(sets[2].lanes[0],{key:'note:42',name:'Lo O-Hat',grid:48,length:20,tied:true});
  assert.ok(sets.every(s=>!s.lanes.at(-1).tied),'joined to the one below, so never the last');
  assert.deepEqual(sets[4].lanes.map(l=>l.key),['control:7','control:10','control:8']);
  assert.deepEqual(list('A:14').map(l=>[l.key,l.name,Boolean(l.tied)]),[['note:42','Lo O-Hat',true],['note:44','Sh O-Hat',false],['note:35','HH-1',false],['note:37','HH-2',false]]);
  assert.deepEqual(list('B:12').map(l=>l.name),['G1','G2','G3','G4'],'not LoConga, from another set');
  assert.equal(song.lanes['B:1'],undefined,'a bass has no drum lanes');
  const back=openRson(saveRson(song)).song;assert.deepEqual(back.hyperSets,sets);assert.deepEqual(back.lanes,song.lanes);
  const track=song.patterns.flatMap(p=>p.tracks).find(t=>t.port==='A'&&t.channel===14&&t.events.length);
  addSet(song,track,sets[0]);const after=lanesOf(song,track);assert.equal(after.length,19);assert.equal(after[2].name,'HH-1');assert.ok(setIsThere(song,track,sets[0]));
  const odd=new Uint8Array(bytes());odd[0x3f0e+9]=0;assert.equal(inspectSon(odd,'x.SON').song.hyperSets,undefined);
  const one=inspectSon(bytes(),'CYBER.SON');applyPortPlan(one.song,one.report.portPlan);
  assert.ok(Object.keys(one.song.lanes).every(k=>k.startsWith('A:')));assert.equal(Object.keys(one.song.lanes).length,5);
});

test('TRANSPOSE and VELOCITY stay settings of the track, and a ghost has its own',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(bytes(),'CYBER.SON'),p=song.patterns.find(x=>x.number===1),drill=p.tracks[1];
  assert.equal(drill.transpose,24);assert.equal(p.tracks[3].velocityOffset,38);
  const ghost=p.tracks[12];ghost.ghostOf={patternId:p.id,trackId:2};
  const heard=id=>compile(song,{scope:'pattern',patternId:p.id}).notes.filter(n=>n.trackId===id).map(n=>n.pitch);
  assert.deepEqual(heard(13).map(n=>n+24),heard(2));
});

test('Ghosts, DELAY, LOWEST and HIGHEST come over from the track header',{skip:!existsSync(FILE)},()=>{
  // As in a song with an echo: a ghost of the track before, softer and a sixteenth later.
  const data=bytes(),at=0x440+3*64+4,header=((data[at]<<24)|(data[at+1]<<16)|(data[at+2]<<8)|data[at+3])>>>0;
  data.set([0xec,0xff,0,30,48],header+6);data.set([0,48],header+16);data.set([0,(3+1)*16+0],header+20);
  data.set([0x7f,0xff,0xff,0xff],header+44);                  // no events of its own
  const {song,report}=inspectSon(data,'ECHO.SON'),track=patternOf(song,'p3').tracks[1];
  assert.deepEqual(track.ghostOf,{patternId:'p3',trackId:1});
  assert.equal(track.velocityOffset,-20);assert.equal(track.compress,2);assert.equal(track.delay,48);
  assert.equal(track.lowest,30);assert.equal(track.highest,48);assert.equal(report.ghosts,1);
  assert.doesNotThrow(()=>validateSong(song));assert.deepEqual(openRson(saveRson(song)).song.patterns.find(p=>p.id==='p3').tracks[1].ghostOf,track.ghostOf);
  data.set([0,(90+1)*16+0],header+20);
  assert.equal(patternOf(inspectSon(data,'X.SON').song,'p3').tracks[1].ghostOf,undefined,'a ghost of nothing is dropped');
});

test('The tempo is the one the song was saved with',{skip:!existsSync(FILE)},()=>{
  assert.equal(inspectSon(bytes(),'CYBER.SON').song.bpm,110,'not the 120 that stands in every file');
  const data=bytes();data.set([0,0x13,0xda,0x08],0x3f0);
  assert.equal(inspectSon(data,'X.SON').song.bpm,130.1);
});

test('Notes from the count-in open, and sound once when the entry has an UPBEAT',{skip:!existsSync(FILE)},()=>{
  const {song}=inspectSon(bytes(),'CYBER.SON'),pattern=song.patterns.find(p=>p.tracks[0].events.length),track=pattern.tracks[0];
  Object.assign(track,{events:[{id:'early',tick:-90,length:20,pitch:36,velocity:100},{id:'one',tick:0,length:20,pitch:40,velocity:100}],controls:[],loop:4,quantize:16,delay:0,hidden:false,groove:null});
  song.arrangement=[{id:'x',chain:'A',patternId:pattern.id,start:1536,muted:pattern.tracks.slice(1).map(t=>t.id)}];
  const played=()=>compile(song).notes.map(n=>n.tick-1536);
  assert.ok(!played().some(t=>t<0),'without one it is not heard');
  song.arrangement[0].offset=-192;
  assert.equal(played().filter(t=>t===-96).length,1,'on its grid');
  assert.equal(compile(song).notes.filter(n=>n.eventId==='early').length,1,'and not again when the track loops');
  assert.equal(openRson(saveRson(song)).song.patterns.find(p=>p.id===pattern.id).tracks[0].events[0].tick,-90);
});
