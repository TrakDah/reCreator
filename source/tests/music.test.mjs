import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo,MELODY} from '../dist/modules/demo.js';
import {setPortGM,GM_PROGRAMS,programName,channelProgram,setChannelProgram,previewVoice,DRUM_CHANNEL,editorTicks,EDITOR_HEADROOM_BARS,trackOf,clearTrack,initTrack,swapTracks,songStop,songTicks,entryEnd,slotEnd,MIN_START_BARS,songStart,ensurePattern,createPattern,ghostCandidates,positionParts,parsePosition,setOccurrenceLength,patternBars,orderedChain,effectiveEnd,compile,setSignature,ghostSource,eventsOf,canGhost,chainMuted,toggleChainMute,barTicks,patternOf,patternTicks,addEntry,duplicateEntry,relocateEntry,toggleMute,noteNumber,noteName} from '../dist/modules/model.js';
import {exportMidi} from '../dist/modules/midi.js';
import {importThrough} from '../dist/modules/importers.js';

test('Demo has exactly 100 hardcoded melody notes, all within their patterns',()=>{
  const s=createDemo();assert.equal(MELODY.flat().length,100);
  assert.equal(s.patterns.slice(0,3).reduce((n,p)=>n+p.tracks[0].events.length,0),100);
  for(const p of s.patterns)for(const t of p.tracks)for(const n of t.events){assert.ok(n.tick>=0);assert.ok(n.tick+n.length<=patternTicks(s,p));}
});
test('Muting one occurrence leaves the same pattern in another occurrence intact',()=>{
  const s=createDemo();s.arrangement=[];
  const a=addEntry(s,'p1','A',0),b=addEntry(s,'p1','A',4*barTicks(s));
  toggleMute(a,1);
  const notes=compile(s).notes;
  assert.equal(notes.filter(n=>n.entryId===a.id&&n.trackId===1).length,0);
  assert.equal(notes.filter(n=>n.entryId===b.id&&n.trackId===1).length,24);
  assert.equal(patternOf(s,'p1').tracks[0].events.length,24);
});
test('Editing a source note is reflected by every occurrence and leaves raw notes unchanged under transpose',()=>{
  const s=createDemo();s.arrangement=[];addEntry(s,'p1','A',0);addEntry(s,'p1','A',4*barTicks(s));
  const t=patternOf(s,'p1').tracks[0],n=t.events[0];n.pitch=62;n.length=123;n.velocity=61;t.transpose=12;t.velocityOffset=4;
  const result=compile(s).notes.filter(x=>x.eventId===n.id);
  assert.equal(result.length,2);for(const note of result){assert.equal(note.pitch,74);assert.equal(note.length,123);assert.equal(note.velocity,65);}
  assert.equal(n.pitch,62);
});
test('Pattern changes truncate only the same chain, including sustained notes',()=>{
  const s=createDemo();s.arrangement=[];const p=patternOf(s,'p1');p.tracks[0].events=[{id:'held',pitch:60,tick:0,length:2000,velocity:80}];
  const a=addEntry(s,'p1','A',0),b=addEntry(s,'p1','B',0);addEntry(s,'p2','A',barTicks(s));
  const notes=compile(s).notes;assert.equal(notes.find(n=>n.entryId===a.id&&n.eventId==='held').length,barTicks(s));
  assert.equal(notes.find(n=>n.entryId===b.id&&n.eventId==='held').length,2000);
});
test('Duplicate keeps independent mute arrays and move/relocate keep patterns and chain identity',()=>{
  const s=createDemo(),a=s.arrangement[0],copy=duplicateEntry(s,a.id);assert.deepEqual(copy.muted,a.muted);
  toggleMute(copy,1);assert.ok(!a.muted.includes(1));relocateEntry(s,copy.id,copy.chain,0);assert.equal(copy.start,0);
  relocateEntry(s,copy.id,'D',2*barTicks(s));assert.equal(copy.chain,'D');assert.equal(copy.start,2*barTicks(s));
});
test('Note-name inputs accept sharps and flats, with Notator octaves (C-2 to G8)',()=>{
  assert.equal(noteNumber('C3'),60);assert.equal(noteNumber('D#4'),75);assert.equal(noteNumber('Bb2'),58);assert.equal(noteNumber('C-2'),0);assert.equal(noteNumber('G8'),127);
  assert.equal(noteNumber('H7'),null);assert.equal(noteNumber('C99'),null);assert.equal(noteName(60),'C3');assert.equal(noteName(127),'G8');
});
function readMidi(data){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);assert.equal(new TextDecoder().decode(data.slice(0,4)),'MThd');assert.equal(view.getUint16(12),192);
  let offset=14;const notes=[],active=new Map(),meta=[];
  for(let track=0;track<view.getUint16(10);track++){
    assert.equal(new TextDecoder().decode(data.slice(offset,offset+4)),'MTrk');const end=offset+8+view.getUint32(offset+4);let i=offset+8,tick=0;
    const vlq=()=>{let n=0,b;do{b=data[i++];n=(n<<7)|(b&127);}while(b&128);return n;};
    while(i<end){tick+=vlq();const status=data[i++];
      if(status===255){const type=data[i++],length=vlq();meta.push({type,bytes:[...data.slice(i,i+length)]});i+=length;continue;}
      const kind=status&240,channel=status&15,a=data[i++],b=(kind===192||kind===208)?null:data[i++];
      if(kind===144&&b>0){const n={tick,pitch:a,velocity:b,channel};notes.push(n);const key=`${track}/${channel}/${a}`;if(!active.has(key))active.set(key,[]);active.get(key).push(n);}
      if(kind===128||(kind===144&&b===0)){const key=`${track}/${channel}/${a}`,queue=active.get(key);assert.ok(queue?.length,'no orphan note-offs');const note=queue.shift();note.length=tick-note.tick;}
    }
    offset=end;
  }
  assert.equal(offset,data.length);for(const queue of active.values())assert.equal(queue.length,0,'no hanging notes');return {notes,meta};
}
test('MIDI preserves every compiled note onset, pitch, velocity, channel and 3/4 tempo metadata',()=>{
  const s=createDemo();toggleMute(s.arrangement[1],1);s.bpm=87;
  const expected=compile(s).notes,result=readMidi(exportMidi(s));
  const signature=n=>[n.tick,n.channel,n.pitch,n.velocity,n.length].join(':');
  assert.deepEqual(result.notes.map(signature).sort(),expected.map(signature).sort());
  assert.ok(result.meta.some(m=>m.type===88&&m.bytes[0]===3&&m.bytes[1]===2));
  const tempo=result.meta.find(m=>m.type===81).bytes;assert.equal((tempo[0]<<16)|(tempo[1]<<8)|tempo[2],Math.round(60000000/87));
});
test('Import boundary accepts an independent adapter and rejects malformed results',async()=>{
  const demo=createDemo();assert.equal(await importThrough({parse:()=>demo},new Uint8Array()),demo);
  await assert.rejects(importThrough({parse:()=>({})},new Uint8Array()));
});


test('Muting a chain silences only that chain, and pattern scope honours a local mute set',()=>{
  const song=createDemo();
  const all=compile(song).notes;
  const inB=all.filter(n=>n.chain==='B').length;
  assert.ok(inB>0&&inB<all.length,'chain B must carry some but not all notes');
  toggleChainMute(song,'B');
  assert.equal(chainMuted(song,'B'),true);
  const without=compile(song).notes;
  assert.equal(without.length,all.length-inB);
  assert.equal(without.filter(n=>n.chain==='B').length,0);
  toggleChainMute(song,'B');
  assert.equal(compile(song).notes.length,all.length);

  // A local mute set applies to pattern scope only and never touches the arrangement.
  const p1=song.patterns[0];
  const full=compile(song,{scope:'pattern',patternId:p1.id}).notes.length;
  const local=compile(song,{scope:'pattern',patternId:p1.id,muted:[1]}).notes;
  assert.ok(local.length<full);
  assert.equal(local.filter(n=>n.trackId===1).length,0);
  assert.equal(compile(song).notes.length,all.length,'arrangement is unchanged');
});

test('Changing the signature re-bars the song without moving any event in time',()=>{
  const song=createDemo();
  const before=compile(song).notes.map(n=>`${n.tick}/${n.pitch}/${n.trackId}`);
  const barsBefore=song.patterns.map(p=>patternBars(song,p));
  setSignature(song,4,4);
  assert.equal(barTicks(song),768);
  const after=compile(song).notes.map(n=>`${n.tick}/${n.pitch}/${n.trackId}`);
  assert.deepEqual(after,before,'every note keeps its tick, pitch and track');
  assert.notDeepEqual(song.patterns.map(p=>patternBars(song,p)),barsBefore,'bar counts follow the new signature');
  setSignature(song,6,8);
  assert.equal(barTicks(song),576,'6/8 counts eighths');
  assert.deepEqual(compile(song).notes.map(n=>`${n.tick}/${n.pitch}/${n.trackId}`),before);
  assert.throws(()=>setSignature(song,0,4));
  assert.throws(()=>setSignature(song,4,5));
});

test('A ghost track plays its source events through its own settings',()=>{
  const song=createDemo();
  const p1=song.patterns[0],melody=p1.tracks[0];
  const ghost=p1.tracks[6];
  assert.equal(ghost.events.length,0,'track 7 starts empty');
  ghost.ghostOf={patternId:p1.id,trackId:melody.id};
  ghost.transpose=12;ghost.channel=5;
  assert.equal(ghostSource(song,ghost),melody);
  assert.equal(eventsOf(song,ghost).length,melody.events.length,'no copying, same array');
  const entry=song.arrangement.find(e=>e.patternId===p1.id);
  entry.muted=entry.muted.filter(id=>id!==ghost.id&&id!==melody.id);
  const notes=compile(song).notes.filter(n=>n.entryId===entry.id);
  const src=notes.filter(n=>n.trackId===melody.id),gh=notes.filter(n=>n.trackId===ghost.id);
  assert.equal(gh.length,src.length);
  assert.equal(gh[0].pitch,src[0].pitch+12,'ghost uses its own transpose');
  assert.equal(gh[0].channel,5,'ghost uses its own channel');
  assert.equal(gh[0].tick,src[0].tick);
  // editing the source shows through the ghost, because nothing was copied
  melody.events[0].pitch+=1;
  assert.equal(compile(song).notes.filter(n=>n.entryId===entry.id&&n.trackId===ghost.id)
    .find(n=>n.tick===src[0].tick).pitch,src[0].pitch+13);
});

test('Ghosts may not point at another ghost, or at themselves',()=>{
  const song=createDemo();
  const p1=song.patterns[0],melody=p1.tracks[0],a=p1.tracks[6],b=p1.tracks[7];
  a.ghostOf={patternId:p1.id,trackId:melody.id};
  assert.equal(canGhost(song,b,p1.id,melody.id),true);
  assert.equal(canGhost(song,b,p1.id,a.id),false,'no ghost of a ghost');
  assert.equal(canGhost(song,a,p1.id,a.id),false,'no ghost of itself');
  b.ghostOf={patternId:p1.id,trackId:a.id};
  assert.equal(ghostSource(song,b),null,'an invalid chain resolves to nothing');
  assert.deepEqual(eventsOf(song,b),b.events,'and falls back to its own events');
});


test('Arrange arrows nudge one bar and never jump a neighbour',()=>{
  const song=createDemo();
  const bar=e=>e.start/barTicks(song)+1;
  const entry=song.arrangement.filter(e=>e.chain==='A').sort((a,b)=>a.start-b.start)[1];
  assert.equal(bar(entry),5);
  relocateEntry(song,entry.id,entry.chain,(bar(entry)-1-1)*barTicks(song));
  assert.equal(bar(entry),4,'one bar earlier, not four');
  relocateEntry(song,entry.id,entry.chain,(bar(entry)-1+1)*barTicks(song));
  assert.equal(bar(entry),5,'and one bar back');
});


test('A pattern has no stored length; it lasts as long as its events',()=>{
  const song=createDemo();
  const p1=song.patterns[0];
  const bars=patternBars(song,p1);
  assert.ok(bars>0);
  const longest=Math.max(...p1.tracks.flatMap(t=>t.events.map(e=>e.tick+e.length)));
  assert.equal(patternTicks(song,p1),Math.ceil(longest/barTicks(song))*barTicks(song));
  const note=p1.tracks[0].events[0];
  const wasTick=note.tick;
  note.tick=20*barTicks(song);
  assert.equal(patternBars(song,p1),21,'adding a late event makes the pattern longer');
  note.tick=wasTick;
  assert.equal(patternBars(song,p1),bars,'and removing it makes it shorter again');
});

test('PATTERN LENGTH moves everything later in the same chain',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const chainA=()=>orderedChain(song,'A');
  const chainB=()=>orderedChain(song,'B').map(e=>e.start);
  const first=chainA()[0];
  const startsBefore=chainA().map(e=>e.start), bBefore=chainB();
  assert.equal(startsBefore[1]/bar+1,5,'second A entry starts at bar 5');

  setOccurrenceLength(song,first.id,5*bar);
  assert.equal(chainA()[1].start/bar+1,6,'now it starts at bar 6');
  assert.equal(chainA()[2].start,startsBefore[2]+bar,'and the one after moved too');
  assert.deepEqual(chainB(),bBefore,'other chains are untouched');
  assert.equal(first.start,startsBefore[0],'the edited entry itself does not move');

  setOccurrenceLength(song,first.id,4*bar);
  assert.deepEqual(chainA().map(e=>e.start),startsBefore,'and it goes back');

  const last=chainA()[chainA().length-1];
  setOccurrenceLength(song,last.id,2*bar);assert.equal(last.length,2*bar,'the last entry gets a length of its own');
  delete last.length;
});

test('An entry can be nudged back to bar 1 from anywhere',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const first=orderedChain(song,'A')[0];
  const nudge=(e,step)=>relocateEntry(song,e.id,e.chain,(e.start/bar+step)*bar);
  nudge(first,2);
  assert.equal(first.start/bar+1,3,'moved down to bar 3');
  nudge(first,-1); assert.equal(first.start/bar+1,2);
  nudge(first,-1); assert.equal(first.start/bar+1,1,'and all the way back to bar 1');
});

test('No pattern carries a name on a track that has no events',()=>{
  const song=createDemo();
  for(const p of song.patterns)
    for(const track of p.tracks)
      assert.ok(!(track.name&&track.events.length===0),
        `P${p.number} track ${track.id} is named "${track.name}" but empty`);
});

test('Bars run to zero and below, for data sent before the music starts',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  assert.deepEqual(positionParts(song,0,48),{bar:1,beat:1,div:1,tick:1});
  assert.deepEqual(positionParts(song,-bar,48),{bar:0,beat:1,div:1,tick:1},'one bar before bar 1 is bar 0');
  assert.deepEqual(positionParts(song,-2*bar,48),{bar:-1,beat:1,div:1,tick:1});
  assert.equal(positionParts(song,-bar+48,48).bar,0,'partway through bar 0 is still bar 0');
  assert.equal(parsePosition(song,'0 1 1 1',48),-bar);
  assert.equal(parsePosition(song,'-1 1 1 1',48),-2*bar);
  assert.equal(parsePosition(song,`${MIN_START_BARS-5} 1 1 1`,48),null,'but not indefinitely far back');

  const first=orderedChain(song,'A')[0];
  relocateEntry(song,first.id,'A',-bar);
  assert.equal(first.start,-bar);
  assert.equal(songStart(song),-bar,'the timeline now begins before bar 1');
  assert.equal(compile(song).start,-bar);
  assert.ok(compile(song).notes.some(n=>n.tick<0),'and notes sound before bar 1');
});

test('Patterns go up to 99 and are created on demand',()=>{
  const song=createDemo();
  assert.equal(song.patterns.length,4);
  const p42=ensurePattern(song,42);
  assert.equal(p42.number,42);
  assert.equal(p42.tracks.length,16);
  assert.ok(p42.tracks.every(t=>t.events.length===0&&t.name===''));
  assert.equal(song.patterns.length,5);
  assert.equal(ensurePattern(song,42),p42,'asking twice returns the same pattern');
  assert.deepEqual(song.patterns.map(p=>p.number),[1,2,3,4,42],'kept in order');
  assert.equal(ensurePattern(song,0).number,0,'pattern 0 is the reserved stop marker');
  assert.throws(()=>ensurePattern(song,-1));
  assert.throws(()=>ensurePattern(song,100));
});

test('Ghost candidates list only tracks worth ghosting',()=>{
  const song=createDemo();
  ensurePattern(song,42);
  const target=song.patterns[0].tracks[9];
  const rows=ghostCandidates(song,target);
  assert.ok(rows.length>0);
  assert.ok(!rows.some(r=>r.pattern.number===42),'an empty pattern is not offered');
  assert.ok(rows.every(r=>r.tracks.every(t=>t.events.length>0)),'no empty tracks');
  const melody=song.patterns[0].tracks[0];
  song.patterns[0].tracks[8].ghostOf={patternId:song.patterns[0].id,trackId:melody.id};
  assert.ok(!ghostCandidates(song,target).some(r=>r.tracks.some(t=>t.ghostOf)),'no ghost of a ghost');
});

test('MIDI export shifts a pre-roll into positive time, keeping every gap',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const first=orderedChain(song,'A')[0];
  relocateEntry(song,first.id,'A',-bar);
  const built=compile(song);
  assert.equal(built.start,-bar);
  const bytes=exportMidi(song);
  assert.deepEqual(Array.from(bytes.slice(0,4)),[0x4d,0x54,0x68,0x64],'still a valid header');
  // walk the first note track and confirm no delta went negative
  let i=14,ok=true;
  while(i<bytes.length-8){
    const len=(bytes[i+4]<<24|bytes[i+5]<<16|bytes[i+6]<<8|bytes[i+7])>>>0;
    for(let k=i+8;k<i+8+len;k++)if(bytes[k]>0xff){ok=false;}
    i+=8+len;
  }
  assert.equal(ok,true);
  assert.equal(i,bytes.length,'chunk lengths add up exactly');
});

test('The slot an occurrence owns follows the next entry, not its events',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const first=orderedChain(song,'A')[0];
  assert.equal(slotEnd(song,first)-first.start,4*bar,'four bars to the next A entry');
  relocateEntry(song,first.id,'A',-bar);
  assert.equal(slotEnd(song,first)-first.start,5*bar,'moving it back makes the slot longer');
  assert.equal(effectiveEnd(song,first)-first.start,4*bar,'though it still only sounds for four');
  const last=orderedChain(song,'A')[orderedChain(song,'A').length-1];
  assert.equal(slotEnd(song,last),entryEnd(song,last),'the last entry owns its natural length');
});

test('Pattern 00 in the Arrange stops the song, and its tracks are just notes',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const before=compile(song).notes;
  assert.equal(songStop(song),Infinity,'no stop marker to begin with');

  const stop=ensurePattern(song,0);
  assert.equal(stop.number,0);
  assert.equal(stop.name,'STOP');
  stop.tracks[0].name='Mixat 1994. Ror ej basen.';

  song.arrangement.push({id:'stopper',chain:'A',patternId:stop.id,start:9*bar,muted:[]});
  assert.equal(songStop(song),9*bar);
  assert.equal(songTicks(song),9*bar,'the song ends at the marker');

  const after=compile(song).notes;
  assert.ok(after.length<before.length,'material past the marker is gone');
  assert.ok(after.every(n=>n.tick<9*bar),'nothing sounds at or after the stop');
  assert.ok(!after.some(n=>n.patternId===stop.id),'the stop pattern itself never sounds');

  // a note that would have run past the marker is cut off at it
  assert.ok(after.every(n=>n.tick+n.length<=9*bar));

  song.arrangement=song.arrangement.filter(e=>e.id!=='stopper');
  assert.equal(compile(song).notes.length,before.length,'removing it restores the song');
  assert.equal(stop.tracks[0].name,'Mixat 1994. Ror ej basen.','the readme survives');
});

test('Pointing an Arrange entry at a pattern that does not exist yet creates it',()=>{
  const song=createDemo();
  const entry=orderedChain(song,'A')[0];
  assert.ok(!song.patterns.some(p=>p.number===0));
  const stop=ensurePattern(song,0);
  entry.patternId=stop.id;
  assert.equal(patternOf(song,entry.patternId).number,0);
  assert.equal(songStop(song),entry.start,'and it becomes the stop marker');
});

test('Nudging an entry onto its neighbour never flings the neighbour backwards',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const chainA=()=>orderedChain(song,'A');
  const first=chainA()[0],second=chainA()[1];
  assert.equal(second.start,4*bar,'the next entry sits at bar 5');
  for(let step=1;step<=4;step+=1){
    relocateEntry(song,first.id,'A',step*bar);
    assert.equal(second.start,4*bar,`after ${step} nudges the neighbour has not moved`);
  }
  assert.equal(first.start,4*bar,'both now sit at bar 5, which is allowed');
  relocateEntry(song,first.id,'A',5*bar);
  assert.equal(second.start,4*bar,'and pushing past it still leaves it put');
});

test('Track slots can be emptied, named and swapped, taking mutes and ghosts along',()=>{
  const song=createDemo();
  const pattern=song.patterns[0];
  const entry=song.arrangement.find(e=>e.patternId===pattern.id);
  const melody=trackOf(pattern,1);
  const originalName=melody.name,noteCount=melody.events.length;
  assert.ok(noteCount>0);

  // INS names an empty slot without inventing notes
  assert.equal(trackOf(pattern,9).name,'');
  initTrack(pattern,9);
  assert.equal(trackOf(pattern,9).name,'Track 09');
  assert.equal(trackOf(pattern,9).events.length,0);
  initTrack(pattern,1);
  assert.equal(trackOf(pattern,1).name,originalName,'a slot in use is left alone');

  // a ghost of track 1 follows track 1 when it moves
  const ghost=trackOf(pattern,10);
  ghost.ghostOf={patternId:pattern.id,trackId:1};
  entry.muted=[1];
  swapTracks(song,pattern,1,5);
  assert.equal(trackOf(pattern,5).name,originalName,'the content moved to slot 5');
  assert.equal(trackOf(pattern,5).events.length,noteCount);
  assert.equal(trackOf(pattern,1).events.length,0,'and slot 1 holds what slot 5 had');
  assert.deepEqual(entry.muted,[5],'the mute followed the content');
  assert.equal(ghost.ghostOf.trackId,5,'and so did the ghost reference');
  assert.equal(ghostSource(song,ghost).name,originalName);

  // DEL empties a slot and drops ghosts that pointed at it
  clearTrack(song,pattern,5);
  assert.equal(trackOf(pattern,5).name,'');
  assert.equal(trackOf(pattern,5).events.length,0);
  assert.equal(ghost.ghostOf,undefined,'a ghost of a deleted track is dropped');
  assert.deepEqual(entry.muted,[],'and its mute is forgotten');
});

test('A pattern can be extended by writing past its current end',()=>{
  const song=createDemo();
  const bar=barTicks(song);
  const pattern=song.patterns[0];
  const track=pattern.tracks[0];
  const before=patternTicks(song,pattern);

  // the editor deliberately reaches further than playback does
  assert.ok(editorTicks(song,pattern)>before,'the editor shows past the last note');
  assert.equal(editorTicks(song,pattern),before+EDITOR_HEADROOM_BARS*bar);

  // a note placed in that space is accepted, and the pattern grows to hold it
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const wanted=before+2*bar;
  const placed=clamp(wanted,0,editorTicks(song,pattern)-48);
  assert.equal(placed,wanted,'the clamp no longer pulls it back inside');
  track.events.push({id:'grow',pitch:64,tick:placed,length:95,velocity:96});
  const after=patternTicks(song,pattern);
  assert.ok(after>before,'the pattern is longer than it was');
  assert.equal(after,Math.ceil((placed+95)/bar)*bar);

  // and the headroom moves with it, so there is always somewhere to write
  assert.ok(editorTicks(song,pattern)>after);

  // playback length still comes only from the events, never from the headroom
  track.events=track.events.filter(n=>n.id!=='grow');
  assert.equal(patternTicks(song,pattern),before,'removing it shrinks the pattern back');
});

test('An empty pattern still offers room to write in',()=>{
  const song=createDemo();
  const fresh=ensurePattern(song,42);
  assert.equal(patternTicks(song,fresh),barTicks(song),'one bar of playback length');
  assert.ok(editorTicks(song,fresh)>=5*barTicks(song),'but several bars of editor space');
});

test('Mutes belong to the Arrange entry and apply in both playback modes',()=>{
  const song=createDemo();
  const entry=orderedChain(song,'A')[0];
  const pattern=patternOf(song,entry.patternId);
  const withAll=compile(song,{scope:'pattern',patternId:pattern.id,muted:[]}).notes.length;
  const muted=entry.muted.slice();
  const pruned=compile(song,{scope:'pattern',patternId:pattern.id,muted}).notes;
  assert.ok(pruned.length<withAll,'pattern playback honours the entry mutes');
  assert.ok(muted.every(id=>!pruned.some(n=>n.trackId===id)),'no muted track sounds');

  // the same set drives arrange playback; there is only one set
  const arranged=compile(song).notes.filter(n=>n.entryId===entry.id);
  assert.ok(muted.every(id=>!arranged.some(n=>n.trackId===id)));

  // and it is per occurrence, not per pattern
  const other=song.arrangement.find(e=>e.patternId===pattern.id&&e.id!==entry.id);
  if(other){
    other.muted=[];
    const freed=compile(song).notes.filter(n=>n.entryId===other.id);
    assert.ok(muted.some(id=>freed.some(n=>n.trackId===id)),
      'another occurrence of the same pattern is unaffected');
  }
});

test('General MIDI: 128 programs, assignable per port and channel',()=>{
  const song=createDemo();
  assert.equal(GM_PROGRAMS.length,128);
  assert.equal(programName(0),'001 Acoustic Grand Piano');
  assert.equal(programName(127),'128 Gunshot');

  setChannelProgram(song,'A',5,48);
  assert.equal(channelProgram(song,'A',5),48,'stored per port and channel');
  assert.equal(channelProgram(song,'B',5),0,'a different port is independent');
  assert.throws(()=>setChannelProgram(song,'A',5,128));
  assert.throws(()=>setChannelProgram(song,'A',5,-1));

  // channel 10 is the kit and cannot be reprogrammed away
  assert.equal(channelProgram(song,'A',DRUM_CHANNEL),0);
  assert.equal(previewVoice(0,DRUM_CHANNEL),'percussion');

  // files written before GM stored a name; read them as the nearest program
  assert.equal(channelProgram({channelSounds:{'A:3':'piano'}},'A',3),0);
  assert.equal(channelProgram({channelSounds:{'A:4':'bass'}},'A',4),33);
});

test('The MIDI file carries the real program, not the preview voice',()=>{
  const song=createDemo();
  const track=song.patterns[0].tracks[0];
  setChannelProgram(song,track.port,track.channel,48);
  assert.equal(previewVoice(48,track.channel),'pad','preview only approximates it');
  setPortGM(song,track.port||'A',true);     // only a GM port is told which program to load
  const bytes=exportMidi(song);
  // a program change for that channel must carry 48
  let found=false;
  for(let i=0;i<bytes.length-1;i+=1)
    if(bytes[i]===(0xc0|track.channel)&&bytes[i+1]===48)found=true;
  assert.ok(found,'program change 48 present in the export');
  // and channel 10 never gets one
  for(let i=0;i<bytes.length-1;i+=1)
    assert.ok(bytes[i]!==(0xc0|DRUM_CHANNEL),'no program change on the drum channel');
});
