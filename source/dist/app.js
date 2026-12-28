import {saveRson,openRson,isAutoload,wrapAutoload,plainRson} from './modules/rson.js';
import {MidiOut} from './modules/midiout.js';
import {inspectSon,applyPortPlan} from './modules/son.js';
import {TimingRun,expectedControlSd} from './modules/timing.js';
import {GROOVES,laneGroove,setLaneGroove,hasLaneGrooves,trackAccents,accentSources,grooveOffered,followable,followedTrack,grooveOf,trackTimed,resolvedEvents,inZone,songStart,compressVelocity,CONTROL_TYPES,isMute,muteName,mutesAt,controlName,controllerName,setControllerName,readController,controlsOf,trackHasEvents,channelUnmapped,orderedChain,loopOwner,channelLabel,setChannelLabel,PORTS,PORT_NOTES,repatchChannel,portIsGM,setPortGM,portOutput,setPortOutput,studioRows,portsInUse,resolveOutputs,portRouting,sendsProgram,QUANTIZE_STEPS,trackHidden,toggleHidden,COMPRESS_STEPS,trackCompress,compressLabel,trackLowest,trackHighest,QUANTIZE_MODES,quantizeLabel,trackQuantize,trackGroove,captureSettings,delayAllowed,materialiseGhost,trackDelay,formatDelay,parseDelay,trackLoopBeats,editorTicks,editorBars,GM_PROGRAMS,GM_FAMILIES,DRUM_CHANNEL,programName,channelProgram,setChannelProgram,channelSound,reserveSongIds,clearTrack,initTrack,swapTracks,positionParts,PPQ,CHAINS,INSTRUMENTS,uid,clone,barTicks,patternOf,entryOf,trackOf,patternTicks,entryEnd,entryFrom,entryPoint,entryOffset,entryName,nextInChain,duplicateEntry,setChannelFixed,effectiveEnd,songTicks,noteName,noteNumber,position,positionLegend,playsAs,channelKey,CONTROLLER_NAMES,formatPosition,parsePosition,formatLength,parseLength,divisionsPerBar,chainMuted,toggleChainMute,songStop,MIN_START_BARS,ensurePattern,ghostCandidates,setSignature,setOccurrenceLength,patternBars,ghostSource,eventsOf,canGhost,beatTicks,addEntry,relocateEntry,toggleMute} from './modules/model.js';
import {DRUM_NAMES,DRUM_KIT,isNoteLane,lanePitch,laneHas,laneTitle,laneNote,hasUsualDrums,addSet,setIsThere,valueOf,isDrums,splitsNotes,lanesOf,setSplit,setLane,addLanes,drumKit,removeLane,placeLane,groupOf,contents,inLane,paint,wipe,raise,shift,copyLane,convertLane,clearClashes,howMany,isLaneKey} from './modules/hyper.js';
import {setPlays,tradePlays,isDrumChannel,drumsOf,drumKey,placeName,readPlace,stepPlace} from './modules/drums.js';
import {createDemo} from './modules/demo.js';
import {AudioEngine} from './modules/audio.js';
import {MIX_CONTROLS,mixStrips,mixName,mixEvent,usualValue,setMix,moveTogether,movementsOf,movementAt,movesFader} from './modules/mixer.js';
import {MidiIn,ALL_INPUTS,pianoStep} from './modules/midiin.js';
import {Recorder,PUSH} from './modules/recorder.js';
import {tempoMap,bpmAt,bpmText,cleanBpm,tempoRuling,setTempo,moveTempo,removeTempo,fitTime,timeText,readTime} from './modules/tempo.js';
import {SyncOut,SyncIn} from './modules/sync.js';
import {FIELD_NAMES,TESTS,READY,liveTransform,blank,cleanSpec,kindName,kindOf,ruleFields,changeFields,opsFor,opName,opBoxes,takeFrom,intoKinds,readValue,writeValue,valueStep,pick,results,transform,placesFor} from './modules/transform.js';
import {changeLengths,forceLegato,removeOverlaps,deleteShort,deleteDuplicates,fixTracks,quantizeInside,normalize,normalizable,playedByGhost,humanize,noteValues} from './modules/notes.js';
import {moveTracks,placeTracks,fitOffset,slotIsFree,placeTrack,mergeTrack,mergeTracks,dropTrack,copyPattern,copySegment,cutInside,cutOutside,reverseInside,cutAndMove,insertAndMove,splitLayers,extractLine,extractAllLines,clipSpan,pasteEvents} from './modules/copy.js';
import {setEntryTranspose,setEntryOffset,setEntryName,copySetting,followers,chainBeside,copyBeside,placeEntry,moveEntry,startsAt,removeAndClose,insertTime,cutTime,repeatTime,chainToPattern} from './modules/arrange.js';
import {layout,timelineHTML} from './modules/timeline.js';
import {exportMidi} from './modules/midi.js';
import {isSysex,isHousekeeping,readSysex,showSysex,sysexInfo} from './modules/sysex.js';
import {WORK,BEFORE,keptSongs,keepSong,keepBefore,takeSetup,onTheirOwn,bringPattern,patternAlone} from './modules/keep.js';
import {readMidiFile,placeMidi} from './modules/midifile.js';
import {OLD_SCREEN} from './modules/oldscreen.js';
import {justShort,resizeHeld,eventBar,editEvent} from './modules/event-editor.js';

const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const signed=n=>n>0?`+${n}`:String(n);
const pad=(n,k=2)=>String(n).padStart(k,'0');
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// The strapline shows the demo until a project is saved or opened, then the file.
function setSessionName(name){
  const label=$('sessionName');
  if(label)label.textContent=name?String(name).replace(/\.rson$/i,''):'ELISE SESSIONS / DEMO';
}
const engine=new AudioEngine();
const midiOut=new MidiOut();
midiOut.onports=list=>{studioDevices=list;bindPorts();if($('studioDialog').open)drawStudio();else studySummary();};
// AUTOLOAD.rson, if it lies beside this page, has run already and left its song here.
// Its room settings are taken once, so that what is changed here afterwards stays.
const ROOM_STORES=['recreator.recording','recreator.transforms','recreator.laneHeight','recreator.levels'],SEEN_STORE='recreator.autoload';
let autoload=window.reCreatorStart?.format==='RSON'?window.reCreatorStart:null;
try{
  const {saved,room}=autoload?.autoload||{};
  if(saved&&room&&localStorage.getItem(SEEN_STORE)!==String(saved)){
    for(const key of ROOM_STORES)if(typeof room[key]==='string')localStorage.setItem(key,room[key]);
    localStorage.setItem(SEEN_STORE,String(saved));
  }
}catch{/* no storage: the song is there all the same */}
const state={file:{},song:createDemo(),patternId:'p1',trackId:1,entryId:null,noteId:null,scope:'arrange',follow:true,grid:48,format:48,insert:false,editor:true,starting:false,lowestC:48,lowerView:'matrix',snap:true,midiOut:true,levels:'note',hidden:new Set(),arrangeCatch:true,zoom:1,expanded:false,solo:false,delayMs:false};
state.entryId=state.song.arrangement[0].id;
const past=[],future=[];
let caughtEntry=null;
let selection=new Set(),matrixSpec=null,dragNote=null,lenDrag=null,marquee=null,lastFrame=0,levelSpec=null;
const currentPattern=()=>patternOf(state.song,state.patternId);
const currentTrack=()=>trackOf(currentPattern(),state.trackId);
const currentEntry=()=>entryOf(state.song,state.entryId);
const currentControl=(id=state.noteId)=>currentTrack()?.controls?.find(c=>c.id===id);
const currentNote=()=>currentTrack()?.events.find(n=>n.id===state.noteId);
let rec=null;   // the recording that is going on, see RECORD below
const activeMutes=()=>currentEntry()?currentEntry().muted:[];
// Arrange and Pattern each have locators of their own; state.leftLocator and
// rightLocator are those of the mode that is on. In Pattern they stand round the
// longest track of the pattern and follow it, until they are set by hand.
const songLocators=()=>state.scope==='pattern'?state.songLocators||{}:{left:state.leftLocator,right:state.rightLocator};
function setSongLocators(left,right){
  if(state.scope==='pattern'){state.songLocators={left,right};return;}
  state.leftLocator=left;state.rightLocator=right;
  // The engine only needs them when CYCLE is on: setCycleRange restarts playback,
  // and a click should not stutter what is playing.
  if(engine.loop)engine.setCycleRange(left,right);
}
const freshLocators={leftLocator:undefined,rightLocator:undefined,songLocators:undefined,patternLocators:undefined};
function followPattern(){
  if(state.scope!=='pattern'||rec)return;
  const own=state.patternLocators?.[state.patternId];
  state.leftLocator=own?.left??0;state.rightLocator=own?.right??patternTicks(state.song,currentPattern());
}
const keepPatternLocators=()=>{if(state.scope==='pattern')state.patternLocators={...state.patternLocators,[state.patternId]:{left:state.leftLocator??0,right:state.rightLocator}};};
const playbackOptions=()=>(followPattern(),{scope:state.scope,...(state.scope==='pattern'?{bpm:patternTempo()}:{}),patternId:state.patternId,muted:activeMutes(),solo:state.solo?{trackId:state.trackId,chain:currentEntry()?.chain}:null,cycleStart:rec?.cycleStart??state.leftLocator??0,cycleEnd:state.rightLocator});
function normalizeSelection(){
  if(!currentPattern())state.patternId=state.song.patterns[0].id;
  if(!currentTrack())state.trackId=1;
  if(state.entryId&&!currentEntry())state.entryId=null;
  selection=new Set([...selection].filter(id=>currentTrack().events.some(n=>n.id===id)||currentControl(id)));
  if(!currentNote()&&!currentControl())state.noteId=currentTrack().events.slice().sort((a,b)=>a.tick-b.tick)[0]?.id||null;
}
normalizeSelection();
selection=new Set(state.noteId?[state.noteId]:[]);
engine.setSong(state.song,playbackOptions());

function snapshot(){return {file:state.file,scope:state.scope,songLocators:state.songLocators,patternLocators:state.patternLocators,leftLocator:state.leftLocator,rightLocator:state.rightLocator,song:clone(state.song),patternId:state.patternId,trackId:state.trackId,entryId:state.entryId,noteId:state.noteId};}
// Every number keeps the room of its largest value, so nothing moves sideways
// as the numbers change.
const room=(value,width)=>String(value).padStart(width,'\u00a0');
const barText=bar=>bar<0?`-${pad(-bar)}`:pad(bar,3);
function steadyPosition(tick,bar=null){
  const p=positionParts(state.song,tick,state.format);
  return [bar??room(p.bar,3),room(p.beat,String(state.song.beatsPerBar).length),
    room(p.div,String(Math.ceil(beatTicks(state.song)/state.format)).length),
    room(p.tick,String(state.format).length)].join('\u00a0');
}
function message(text){$('transportMessage').textContent=text;}
// `joined` continues the previous change, so that one UNDO takes back both.
// `gently` lets what is sounding ring on, for a change made to hear it in the music.
function change(label,fn,joined=false,gently=false){
  const before=snapshot();
  try{fn();normalizeSelection();}catch(e){Object.assign(state,before);message(e.message);return;}
  // While recording, one UNDO covers the whole take, and the music goes on.
  if(rec){
    syncPorts();
    if(rec){followEdit();engine.refresh(state.song,playbackOptions());}
    render();message(label);return;
  }
  if(!joined){past.push({before,label});if(past.length>80)past.shift();}
  future.length=0;
  syncPorts();engine[gently?'refresh':'setSong'](state.song,playbackOptions());render();message(label);
}
function history(back=true){
  if(rec)return undoTake(back);
  const from=back?past:future,to=back?future:past;if(!from.length)return;
  const mix=JSON.stringify(state.song.mix);
  const step=from.pop();to.push({before:snapshot(),label:step.label});Object.assign(state,step.before);normalizeSelection();
  syncPorts();engine.setSong(state.song,playbackOptions());
  // The synths hear of it at once when the faders go back.
  if(mix!==JSON.stringify(state.song.mix)){faderHeld.clear();if(!engine.playing)engine.chase();}
  render();message(`${back?'Undone':'Redone'}: ${step.label.replace(/\s*[^.]*\bundo\b[^.]*\./gi,'')}`);
}
function selectEntry(id){
  const e=entryOf(state.song,id);if(!e)return;
  const old=state.patternId;state.entryId=id;state.patternId=e.patternId;
  normalizeSelection();if(old!==state.patternId){selection=new Set();state.noteId=null;normalizeSelection();resetEditorScroll();}
  if(state.scope==='pattern')engine.setSong(state.song,playbackOptions());render();
}
function selectPattern(id){
  selection=new Set();
  
  if(!patternOf(state.song,id))return;
  state.patternId=id;state.noteId=null;normalizeSelection();resetEditorScroll();
  if(state.scope==='pattern')engine.setSong(state.song,playbackOptions());render();
}
// Several tracks can be picked, with Ctrl or Shift, to be moved, copied, hidden or
// cleared together. The one with the cursor is always among them; without it, or in
// another pattern, the picks no longer count.
let trackPicks={pattern:null,ids:[]};
const pickedTracks=()=>trackPicks.pattern===state.patternId&&trackPicks.ids.includes(state.trackId)?trackPicks.ids:[state.trackId];
const pickTracks=ids=>{trackPicks={pattern:state.patternId,ids:[...new Set(ids)].sort((a,b)=>a-b)};};
const tracksText=ids=>ids.length===1?`Track ${pad(ids[0])}`:`${ids.length} tracks`;
const slotsText=ids=>ids.length>2&&ids.at(-1)-ids[0]===ids.length-1?`${pad(ids[0])}\u2013${pad(ids.at(-1))}`:ids.map(n=>pad(n)).join(', ');
function selectTrack(id,picks=[id]){
  pickTracks(picks);
  selection=new Set();
  // Solo follows the cursored track, so moving it rebuilds what is playing.
  if(state.solo&&!rec)queueMicrotask(()=>engine.setSong(state.song,playbackOptions()));state.trackId=id;state.noteId=null;normalizeSelection();resetEditorScroll();if(rec)moveRecording();render();}
// An old drum key may play in another place. Otherwise the track itself decides.
function soundPlace(track,pitch){
  const port=track.port||'A',to=playsAs(state.song,port,track.channel,pitch);
  return to.port===port&&to.channel===track.channel?{...track,port,pitch:to.pitch}:to;
}
function sound(pitch,velocity,length,instrument){
  if(!state.midiOut)return;
  const track=currentTrack();
  const to=soundPlace(track,clamp(Math.round(pitch),0,127));
  engine.audition({pitch:to.pitch,velocity:clamp(Math.round(velocity),1,127),length,
    port:to.port,channel:to.channel,sendProgram:sendsProgram(state.song,to),
    program:channelProgram(state.song,to.port,to.channel)},channelSound(state.song,to))
    .then(()=>soundReady()).catch(e=>message(e.message));
}
// CHORD, the manual 9-31: a note is heard together with all that begin where it does.
// `now` is how the notes stand at the moment, also in the middle of a drag.
function soundNote(note,now=heardNotes(),velocity=note.velocity){
  const track=currentTrack(),chord=prefs.chord?now.filter(n=>n.id!==note.id&&!n.type&&n.tick===note.tick):[];
  sound(note.pitch+track.transpose,velocity+track.velocityOffset,note.length,track.instrument);
  for(const n of chord)sound(n.pitch+track.transpose,n.velocity+track.velocityOffset,note.length,track.instrument);
}
function revealSelectedRow(){
  const row=$('eventRows').querySelector(`[data-note="${state.noteId}"].selected`)||$('eventRows').querySelector('tr.selected'),area=$('eventListScroll');
  if(!row)return;
  const r=row.getBoundingClientRect(),a=area.getBoundingClientRect();
  if(r.top<a.top+34)area.scrollTop+=r.top-a.top-35;
  else if(r.bottom>a.bottom)area.scrollTop+=r.bottom-a.bottom+18;
}
function selectNote(id,audition=false,preserveSelection=false,inMatrix=false){
  state.noteId=id;if(!preserveSelection)selection=new Set([id]);
  // What was clicked stays under the pointer; the other view comes to it.
  if(!inMatrix)revealInMatrix(id);
  renderEvents();revealSelectedRow();if(!inMatrix)revealInMatrix(id);
  if(stepping&&currentNote())stepTo(currentNote().tick);
  if(audition&&!engine.playing){const n=heardNotes().find(x=>x.id===id);if(n)soundNote(n);}
}
const HIGHEST_LEFT=68;   // sixty keys are on show, up to 127
// Bring a note into the matrix: other octaves if need be, then its place in time.
function revealInMatrix(id){
  if(state.lowerView==='hyper')return revealInHyper(id);
  const n=heardNotes().find(x=>x.id===id);if(!n||!matrixSpec)return;
  if(n.pitch<state.lowestC||n.pitch>state.lowestC+59){
    state.lowestC=clamp(Math.round((n.pitch-30)/12)*12,0,HIGHEST_LEFT);renderMatrix();
  }
  const area=$('matrixScroll'),y=n.tick*matrixSpec.scale;
  if(y<area.scrollTop||y>area.scrollTop+area.clientHeight-20)area.scrollTop=Math.max(0,y-area.clientHeight/3);
}
// Show the selection in both views without drawing them again.
function markSelection(){
  for(const row of $('eventRows').querySelectorAll('[data-note]')){
    const on=selection.has(row.dataset.note);row.classList.toggle('selected',on);row.setAttribute('aria-selected',String(on));}
  for(const el of $('matrix').querySelectorAll('.matrix-note')){
    const on=selection.has(el.dataset.matrixNote);el.classList.toggle('selected',on);
    if(el.dataset.picked!==undefined)el.dataset.picked=on?'1':'0';}
  for(const el of $('levels').querySelectorAll('[data-beam]'))el.classList.toggle('selected',selection.has(el.dataset.beam));
}
function resetEditorScroll(){$('hyper').scrollLeft=$('hyper').scrollTop=0;$('eventListScroll').scrollTop=0;$('matrixScroll').scrollTop=0;}
function soundReady(){}
function render(){
  normalizeSelection();showTempo();$('notesButton').classList.toggle('written',Boolean(state.song.notes));
  renderArrange();renderTracks();renderSettings();renderEvents();renderTransport();renderMixer();noteWork();
}
function renderArrange(){
  const song=state.song,p=currentPattern(),selected=currentEntry();
  $('arrangeCount').textContent=`${song.arrangement.length} ENTRIES`;
  const rows=song.arrangement.slice().sort((a,b)=>entryFrom(a)-entryFrom(b)||CHAINS.indexOf(a.chain)-CHAINS.indexOf(b.chain));
  $('arrangeGrid').innerHTML=rows.length?rows.map(e=>{
    const pat=patternOf(song,e.patternId),bar=entryFrom(e)/barTicks(song)+1;
    const silenced=e.muted.filter(id=>trackOf(pat,id)?.events.length).length;
    void silenced;
    const stopper=pat.number===0;
    const plays=stopper?0:Math.round(Math.max(0,effectiveEnd(song,e)-entryFrom(e))/barTicks(song)*10)/10;
    const cutShort=!stopper&&plays<patternBars(song,pat)-Math.max(0,entryOffset(e))/barTicks(song);
    const offset=entryOffset(e),name=entryName(song,e);
    const cells=CHAINS.map(c=>c===e.chain
      ? `<span class="arr-cell on" data-chain-cell="${c}" data-pattern-edit>${pad(pat.number)}</span>`
      : `<span class="arr-cell" data-chain-cell="${c}"></span>`).join('');
    return `<div class="arr-row ${stopper?'stopper':''} ${selected?.id===e.id?'selected':''}" data-entry="${e.id}" tabindex="0" role="option" aria-selected="${selected?.id===e.id}" title="${esc(name)} in chain ${e.chain}, bar ${Number(bar.toFixed(3))}, ${silenced} muted tracks${offset?`, ${offset>0?'cut: starts':'upbeat: starts'} at ${formatPosition(song,offset,state.format)} of the pattern`:''}${e.transpose?`, transposed ${signed(e.transpose)}`:''}">`+
      `<span class="arr-bar" data-bar-edit data-offset="${offset?(offset>0?'+':'\u2212'):bar%1?'\u00b7':''}">${Math.floor(bar)}</span>`+
      `<span class="arr-name" data-name-edit>${esc(name)}${e.transpose?`<i>${signed(e.transpose)}</i>`:''}</span>`+
      `<span class="arr-len ${cutShort?'cut':''}">${stopper?'\u25a0':plays}</span>${cells}</div>`;
  }).join(''):'<div class="arr-empty">No entries yet.<br>Press + ENTRY to add one.</div>';
  for(const b of $('arrangeGrid').closest('section').querySelectorAll('[data-chain-mute]'))
    b.setAttribute('aria-pressed',String(chainMuted(song,b.dataset.chainMute)));
  renderMuteStrip();renderTimeline();
  // The last entry of a chain plays its pattern to the end unless it has a length.
  const next=selected&&nextInChain(song,selected),stopper=selected&&patternOf(song,selected.patternId).number===0;
  if(document.activeElement!==$('patLength'))
    $('patLength').value=!selected?''
      :stopper?'\u2014'
      :lengthText((next?entryFrom(next):effectiveEnd(song,selected))-entryFrom(selected));
  $('patLength').disabled=!selected||stopper;
  if(document.activeElement!==$('patPosition'))
    $('patPosition').value=selected?steadyPosition(entryFrom(selected)):'';
  $('patPosition').disabled=!selected;
  if(document.activeElement!==$('entryOffset'))$('entryOffset').value=selected?steadyPosition(entryOffset(selected)):'';
  if(document.activeElement!==$('entryTranspose'))$('entryTranspose').value=selected?signed(selected.transpose||0):'';
  $('entryOffset').disabled=$('entryTranspose').disabled=!selected||patternOf(song,selected.patternId).number===0;
}
function lengthText(ticks){
  const p=positionParts(state.song,ticks,state.format);
  return `${room(p.bar-1,3)} ${p.beat-1} ${p.div-1} ${p.tick-1}`;
}
const muteMark=(on,has)=>on?'\u00d7':`<i class="${has?'has':''}">\u00b7</i>`;
// The mutes as they are where the song is: those of the entry, and what MUTE events have
// made of them on the way.
function heardMutes(){
  const own=activeMutes(),pattern=currentPattern(),entry=currentEntry(),tick=engine.getPosition();
  if(!engine.playing||!pattern.tracks.some(t=>controlsOf(state.song,t).some(isMute)))return own;
  if(state.scope==='pattern')return mutesAt(state.song,pattern,{start:0,muted:own},tick);
  if(!entry||entry.patternId!==pattern.id||tick<entryPoint(entry)||tick>=effectiveEnd(state.song,entry))return own;
  return mutesAt(state.song,pattern,entry,tick);
}
let mutesShown='';
// Changed in place, so that a click that has begun is not lost.
function showMutes(){
  const now=heardMutes(),text=now.join();
  if(text===mutesShown)return;
  mutesShown=text;
  for(const cell of $('muteStrip').children){
    const id=Number(cell.dataset.mute),on=now.includes(id);
    if(cell.getAttribute('aria-pressed')!==String(on)){cell.setAttribute('aria-pressed',String(on));cell.innerHTML=muteMark(on,cell.dataset.has);}
    $('trackList').querySelector(`[data-track="${id}"]`)?.classList.toggle('muted',on);
  }
}
function renderMuteStrip(){
  const pattern=currentPattern(),entry=currentEntry();
  const local=!entry;
  const set=heardMutes();mutesShown=set.join();
  const cells=[];
  for(let id=1;id<=16;id++){
    const track=trackOf(pattern,id),has=trackHasEvents(track),on=set.includes(id);
    cells.push(`<button class="mute-cell" data-mute="${id}" data-has="${has?'has':''}" aria-pressed="${on}" `+
      `aria-label="Mute track ${id}" title="${local?'Local mute; Arrange is unchanged':'Mute in '+entry.chain+', bar '+(entryFrom(entry)/barTicks(state.song)+1)}">`+
      `${muteMark(on,has)}</button>`);
  }
  $('muteStrip').innerHTML=cells.join('');
  $('muteStrip').classList.toggle('local',local);
}
// What is on the channel. The name is that of the channel, so every track on it shows it.
function labelCell(t){
  const name=channelLabel(state.song,t.port||'A',t.channel),loose=channelUnmapped(state.song,t.port,t.channel);
  // Without a name, the sound has the room.
  if(!name)return '';
  return `<span class="track-label${loose?' unmapped':''}" data-edit-label title="${esc(name)}${loose?'. Name from the .SON, not mapped yet':''}">${esc(name)}</span>`;
}
function renderTracks(){
  const p=currentPattern(),entry=currentEntry();
  $('tracksHeading').textContent='PATTERN';
  if(document.activeElement!==$('patternNumber'))$('patternNumber').value=pad(p.number);
  if(!$('patternMenu').hidden)drawPatternMenu();
  if(!$('patternName').querySelector('input'))$('patternName').textContent=p.name||'\u2014';
  const picks=pickedTracks(),mutes=heardMutes();
  $('trackList').innerHTML=p.tracks.map(t=>{
    const muted=mutes.includes(t.id),exists=eventsOf(state.song,t).length>0||controlsOf(state.song,t).length>0;
    return `<div class="track-row ${state.trackId===t.id?'selected':picks.includes(t.id)?'picked':''} ${muted?'muted':''} ${exists?'':'empty'} ${t.ghostOf?'ghost':''}" data-track="${t.id}" draggable="true" tabindex="0" role="button" aria-label="Select track ${t.id}, ${esc(t.name||'empty')}"><span class="track-status" data-hide="${t.id}" title="${trackHidden(t)?`Hidden`:`Click to hide`}">${trackHidden(t)?`<b class=hide-mark>●</b>`:``}<span class="track-meter ${exists?'exists':''}" title="${t.ghostOf?'Ghost track':exists?'Track contains events':'Empty track'}"><i data-meter="${t.id}"></i></span></span><span class="track-num">${t.id}</span><span class="track-title" data-edit-name title="${esc(t.name||'')}">${esc(t.name||'')}</span><span class="track-route" data-edit-sound>${esc(t.channel===DRUM_CHANNEL?'Drum Kit':GM_PROGRAMS[channelProgram(state.song,t.port,t.channel)])}</span>${labelCell(t)}<span class="track-port" data-edit-port title="${esc(`Port ${t.port||'A'} \u2014 ${PORT_NOTES[t.port||'A']}`)}">${t.port||'A'}</span><span class="track-channel" data-edit-channel title="Port and channel. Click on the selected track, then type or turn the wheel, from A1 to F16">${t.channel+1}</span></div>`;
  }).join('');
}
function renderSettings(){
  const t=currentTrack();$('settingsHeading').textContent='TRACK';
  const source=ghostSource(state.song,t);
  $('ghostOf').textContent=source
    ? `P${pad(patternOf(state.song,t.ghostOf.patternId).number)} / ${pad(source.id)}`
    : '\u2014';
  if(document.activeElement!==$('trackNumber'))$('trackNumber').value=pad(t.id);
  $('transpose').value=t.transpose;$('velocityOffset').value=t.velocityOffset;
  const loopFrom=loopOwner(state.song,t),ghosting=loopFrom!==t;
  $('soloTrack').setAttribute('aria-pressed',String(state.solo));
  if(!$('trackCompress').options.length)
    $('trackCompress').innerHTML=COMPRESS_STEPS.map(s=>
      `<option value="${s.scale}">${esc(s.label)}</option>`).join('');
  $('trackCompress').value=String(trackCompress(t));
  const zone=n=>n===null?'':noteName(n);
  if(document.activeElement!==$('trackLowest'))$('trackLowest').value=zone(trackLowest(t));
  if(document.activeElement!==$('trackHighest'))$('trackHighest').value=zone(trackHighest(t));
  if(!$('trackQuantize').options.length)
    $('trackQuantize').innerHTML=QUANTIZE_STEPS.map(s=>
      `<option value="${s.ticks}">${esc(s.label)}</option>`).join('');
  const quantiseFrom=loopOwner(state.song,t);
  $('trackQuantize').value=String(trackQuantize(quantiseFrom));
  $('trackQuantize').disabled=quantiseFrom!==t;
  $('trackQuantize').title=quantiseFrom!==t
    ?'The source track dictates QUANTIZE for a ghost.':'1/768 leaves the track unquantized';
  drawGroove(quantiseFrom,quantiseFrom!==t);
  if(document.activeElement!==$('trackLoop'))$('trackLoop').value=trackLoopBeats(loopFrom);
  $('trackLoop').disabled=ghosting;
  $('trackLoop').title=ghosting?'Inherited from the ghosted track, along with its events.':'Loop length in beats, 0 for none';
  $('delayUnit').disabled=false;
  $('trackDelay').title=ghosting?'A ghost can be delayed but not advanced.':'Delay in 1/768ths, or a fraction such as 1/8';
  if(document.activeElement!==$('trackDelay'))
    $('trackDelay').value=formatDelay(trackDelay(t),{ms:state.delayMs,bpm:state.song.bpm});
  showEditor();
}
// Where the lines of a grid go, up to and including the end. The beats are always there,
// also when the grid goes across them, as 1/6 does.
const gridTicks=(step,beat,end)=>{
  const at=new Set([end]);
  for(let t=0;t<end;t+=step)at.add(t);
  for(let t=0;t<end;t+=beat)at.add(t);
  return [...at].sort((a,b)=>a-b);
};
// A line for every step of the grid, or for every second or fourth where they would only be a grey haze.
function lineStep(scale){let step=Math.max(1,state.grid);while(step*scale<5&&step<beatTicks(state.song))step*=2;return step;}
function gridMarks(){
  const song=state.song;
  const bar=barTicks(song),beat=beatTicks(song);
  return {marks:gridTicks(state.format,beat,bar).slice(0,-1).map(tick=>({left:tick/bar*100,
    kind:tick===0?'bar':tick%beat===0?'beat':'div',beat:tick%beat===0?tick/beat+1:null}))};
}
function timeBarHTML(note){
  const g=eventBar(note,barTicks(state.song));
  return `<span class="event-time-bar ${g.continues?'continues':''}" data-time-body style="left:${g.left}%;width:${g.width}%" title="${noteName(note.pitch)} · ${Number((note.length/PPQ).toFixed(3))} quarter notes${g.continues?' · continues into the next bar':''}. Drag the body to move in time."><span class="event-resize" data-time-resize title="Drag the right edge to change length" aria-hidden="true"></span>${g.continues?'<span class="event-continuation" aria-hidden="true">›</span>':''}</span>`;
}
// A controller goes by what it was called for its channel, or else by its usual name.
const controllerOf=(event,track)=>controllerName(state.song,event.port||track.port||'A',event.channel??track.channel,event.data1);
const calledOn=track=>Object.entries(state.song.controllers?.[channelKey(track.port||'A',track.channel)]||{}).map(([n,name])=>[Number(n),name]);
function laneTitled(key,drums=false){
  const track=currentTrack(),[type,number]=key.split(':');
  return type==='control'&&controllerName(state.song,track.port||'A',track.channel,Number(number))||laneTitle(key,drums);
}
function nameController(track,number,name){
  setControllerName(state.song,track.port||'A',track.channel,number,name);
}
const CONTROLLER_HELP='The number of the controller, 0 to 127, and a name if you like: 113 Filter.';
const askController=(run,value='')=>askLine({title:'Controller',text:`${CONTROLLER_HELP} The name goes with channel ${placeName({port:currentTrack().port||'A',channel:currentTrack().channel})}.`,
  label:'NUMBER, NAME',value,read:readController,hint:'Write a number from 0 to 127, and then the name.',run,max:28});
function controlRow(c,pos,track){
  const sys=isSysex(c),mute=isMute(c),type=sys?{label:'SYSEX'}:mute?{label:c.data2?'MUTE':'DEMUTE'}:CONTROL_TYPES[c.type],chosen=selection.has(c.id),name=sys?sysexInfo(c.data):c.type==='control'&&controllerOf(c,track)||controlName(c);
  const at=c.tick%barTicks(state.song)/barTicks(state.song)*100;
  return `<tr data-note="${c.id}" data-control tabindex="0" class="control-row ${chosen?'selected':''}" aria-selected="${chosen}" aria-label="${esc(name)}, bar ${pos.bar}, beat ${pos.beat}">`+
    `<td class="event-time-cell"><div class="event-time-lane" data-time-note="${c.id}"><span class="event-blip" data-time-body style="left:${at}%"></span></div></td>`+
    ['bar','beat','div','tick'].map(k=>`<td data-edit="${k}">${pos[k]}</td>`).join('')+
    (sys?`<td>SYSEX</td><td></td><td>${parseInt(c.data.slice(0,2),16)}</td><td>${parseInt(c.data.slice(2,4),16)}</td><td data-edit="sysex" title="${esc(name)}. Click to see the message.">${esc(name)}</td></tr>`:
    mute?`<td data-edit="mute" title="Click to change between MUTE and DEMUTE">${type.label}</td><td></td><td data-edit="d1">${c.data1}</td><td></td><td>${esc(trackOf(currentPattern(),c.data1)?.name||name)}</td></tr>`:
    `<td>${type.label}</td><td data-edit="chan"${c.port&&c.port!==(track.port||'A')?` title="On port ${c.port}"><small>${c.port} </small>`:'>'}${(c.channel??track.channel)+1}</td>`+
    `<td data-edit="d1">${c.type==='keypressure'?noteName(c.data1):c.data1}</td>`+
    `${type.bytes===2?`<td data-edit="d2">${c.data2}</td>`:'<td></td>'}${c.type==='control'?`<td data-edit="name" title="Click to name CC ${c.data1} on this channel">`:'<td>'}${esc(name)}</td></tr>`);
}
// The manual, 17-3: what QUANTIZE and GROOVE do to the time of a note is seen in the editor.
// So the list, the matrix and the lanes show every note where it sounds. The place it was
// played at stays in the song, until the note is moved by hand.
function heardTimes(track){
  return trackTimed(state.song,track)?new Map(resolvedEvents(state.song,track).map(n=>[n.id,n.tick])):null;
}
function heardNotes(track=currentTrack()){
  // A ghost shows what it plays, greyed. The notes belong to its source.
  const source=ghostSource(state.song,track);
  if(source){
    const loud=new Map(source.events.map(n=>[n.id,n.velocity]));
    return resolvedEvents(state.song,track).map(n=>({...n,velocity:loud.get(n.id)??n.velocity}));
  }
  const times=heardTimes(track);
  return times?track.events.map(n=>times.get(n.id)===n.tick||!times.has(n.id)?n:{...n,tick:times.get(n.id),playedAt:n.tick}):track.events;
}
const heardNote=note=>note.type?note:heardNotes().find(n=>n.id===note.id)||note;
const grooveName=track=>grooveOf(state.song,track)||hasLaneGrooves(track)?'GROOVE':'QUANTIZE';
// A note that QUANTIZE or GROOVE has moved has a colour of its own.
const elsewhere=n=>n.playedAt===undefined?'':' elsewhere';
const playedText=n=>n.playedAt===undefined?'':` \u00b7 played at ${formatPosition(state.song,n.playedAt,state.format)}`;
// What the settings of the track make of a note, beside what is stored: TRANSPOSE, VELOCITY,
// COMPRESS, VEL, LOWEST and HIGHEST, and the DRUM MAPPER. Only what differs is there.
function soundsAs(track){
  const loud=new Map(resolvedEvents(state.song,track).map(n=>[n.id,n.velocity]));
  return note=>{
    const to=liveNote(track,note.pitch,loud.get(note.id)??note.velocity);
    if(!to)return {pitch:'silent',why:'outside LOWEST and HIGHEST'};
    const moved=to.channel!==track.channel||to.port!==(track.port||'A');
    return {...(to.pitch!==note.pitch?{pitch:noteName(to.pitch)}:{}),...(to.velocity!==note.velocity?{velocity:String(to.velocity)}:{}),...(moved?{channel:placeName(to)}:{})};
  };
}
const heardCell=(value,why='What sounds, with the settings of the track')=>value===undefined?'':` data-heard="${esc(value)}" title="${esc(why)}"`;
function renderEvents(){
  const p=currentPattern(),t=currentTrack(),note=currentNote(),song=state.song;
  const source=ghostSource(song,t);
  $('eventSubtitle').textContent=`P${pad(p.number)} / ${t.name||'Track '+t.id}${source?` \u00b7 plays P${pad(patternOf(song,t.ghostOf.patternId).number)} / ${pad(source.id)}`:''}`;
  $('eventWindow').classList.toggle('of-ghost',Boolean(source));
  const scroll=$('eventListScroll').scrollTop;
  const sorted=(state.hidden.has('note')?[]:heardNotes(t).slice()).sort((a,b)=>a.tick-b.tick||a.pitch-b.pitch);
  offerEvents();
  const divs=divisionsPerBar(song,state.format);
  $('legendBeats').textContent=song.beatsPerBar;$('legendDivs').textContent=divs;$('legendTicks').textContent=barTicks(song);
  const grid=gridMarks();
  $('eventTimeRuler').innerHTML=grid.marks.map(m=>
    `<span class="tick ${m.kind}" style="left:${m.left}%"></span>`).join('');
  $('eventListScroll').style.setProperty('--barlines',1);
  $('eventListScroll').style.setProperty('--beatlines',song.beatsPerBar);
  $('eventListScroll').style.setProperty('--divlines',barTicks(song)/state.format);
  $('eventListScroll').style.setProperty('--beats',song.beatsPerBar);
  $('eventListScroll').style.setProperty('--divs',divs);
  const controls=source?controlsOf(song,t):t.controls||[],others=controls.filter(isListed);
  const without=[...kindsIn(t).keys()].filter(kind=>state.hidden.has(kind));
  $('eventFilter').classList.toggle('on',without.length>0);
  $('eventFilter').title=without.length?`Not shown: ${without.map(listKindName).join(', ')}. It still plays.`:'Choose what the list shows';
  // At the same place, what sets up a sound comes before the notes it is for.
  const rows=others.length?[...others,...sorted].sort((a,b)=>a.tick-b.tick||(a.type?0:1)-(b.type?0:1)):sorted;
  const sounds=soundsAs(t);
  $('eventRows').innerHTML=rows.length?rows.map(n=>{
    const pos=positionParts(song,n.tick,state.format);
    if(n.type)return controlRow(n,pos,t);
    const as=sounds(n);
    return `<tr data-note="${n.id}" tabindex="0" class="${selection.has(n.id)?'selected':''}${elsewhere(n)}" aria-selected="${selection.has(n.id)}" aria-label="${noteName(n.pitch)}, bar ${pos.bar}, beat ${pos.beat}"${n.playedAt===undefined?'':` title="${playedText(n).slice(3).replace('p','P')}"`}><td class="event-time-cell"><div class="event-time-lane" data-time-note="${n.id}">${timeBarHTML(n)}</div></td><td data-edit="bar">${pos.bar}</td><td data-edit="beat">${pos.beat}</td><td data-edit="div">${pos.div}</td><td data-edit="tick">${pos.tick}</td><td>NOTE</td><td${heardCell(as.channel)}>${t.channel+1}</td><td data-edit="d1"${heardCell(as.pitch,as.why)}><b>${noteName(n.pitch)}</b></td><td data-edit="d2"${heardCell(as.velocity)}>${n.velocity}</td><td data-edit="len">${formatLength(n.length,state.format)}</td></tr>`;
  }).join(''):`<tr class="empty-events"><td colspan="10">${without.length?'FILTER hides everything in this track.':'Nothing in this track.<br>Shift-click the matrix to add a note.'}</td></tr>`;
  $('eventListScroll').scrollTop=scroll;
  renderMatrix();
}
// Where a note stands in the matrix: the note, the grip that changes its length,
// and the room around it that also counts as the note. On a long note the grip is
// its last few pixels. A short one keeps its whole body for moving, and has the
// grip hanging below it.
function noteBoxes(n){
  const {min,label,cell,scale,tickEnd}=matrixSpec;
  const x=label+(n.pitch-min)*cell+1,y=n.tick*scale,width=Math.max(2,cell-2);
  const height=Math.max(3,Math.min(n.length,tickEnd-n.tick)*scale),long=height>=15;
  const spare=Math.max(0,(11-height)/2);
  return {note:{x,y,width,height},room:{x,y:y-spare,width,height:height+2*spare},
    grip:{x,y:long?y+height-5:y+height,width,height:long?5:4}};
}
function renderMatrix(){
  const hyper=state.lowerView==='hyper';
  $('levelsHeading').textContent=hyper||!state.levels?'':(state.levels==='note'?'Velocity':laneTitled(state.levels)).toUpperCase();
  $('levelsPick').textContent=`${!state.levels?'OFF':state.levels==='note'?'Velocity':laneTitled(state.levels)} \u25bc`;
  $('levelsPick').disabled=hyper;$('levels').closest('.matrix-panel').classList.toggle('with-levels',!hyper&&Boolean(state.levels));
  for(const [id,shown] of [['matrixScroll',!hyper],['hyper',hyper],['hyperTools',hyper]])$(id).hidden=!shown;
  if(hyper){
    $('lowerHeading').textContent='HYPER EDIT';$('keyboard').style.display='none';
    return renderHyper();
  }
  const p=currentPattern(),track=currentTrack(),tickEnd=editorTicks(state.song,p);
  const min=state.lowestC,max=Math.min(127,min+59);
  const width=640,label=28,height=editorBars(state.song,p)*state.song.beatsPerBar*44*state.zoom,count=max-min+1,cell=(width-label)/count,scale=height/tickEnd;
  matrixSpec={min,max,width,label,height,cell,scale,tickEnd};
  const content=[`<rect width="${width}" height="${height}" fill="#f5f6ef"/>`];
  for(let pitch=min;pitch<=max;pitch++){
    const x=label+(pitch-min)*cell,black=[1,3,6,8,10].includes(pitch%12);
    if(black)content.push(`<rect x="${x}" width="${cell}" height="${height}" fill="#e3e8dc"/>`);
    content.push(`<path d="M${x} 0 V${height}" stroke="#c4cdbb" stroke-width=".5"/>`);
  }
  const step=lineStep(scale),bar=barTicks(state.song),beat=beatTicks(state.song);
  for(const tick of gridTicks(step,beat,tickEnd)){
    const y=tick*scale,onBar=tick%bar===0,onBeat=tick%beat===0;
    const stroke=onBar?'#4a5647':onBeat?'#8b9c84':'#c4cdbb';
    const wide=onBar?2:onBeat?1:.6;
    const dash=onBar||onBeat?'':' stroke-dasharray="2 4"';
    content.push(`<path d="M${label} ${y} H${width}" stroke="${stroke}" stroke-width="${wide}"${dash}/>`);
    if(onBar&&tick<tickEnd)content.push(`<text class="matrix-beat-label" x="4" y="${y+13}">${Math.floor(tick/bar)+1}</text>`);
  }
  const heard=heardNotes(track),shown=heard.filter(n=>n.pitch>=min&&n.pitch<=max);
  const box=b=>`x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}"`;
  content.push('<g id="matrixHeld" class="matrix-held"></g>');
  // Short notes get some room around them to take hold of. It lies under all the
  // notes, so it never hides a neighbour.
  for(const n of shown)content.push(`<rect class="matrix-room" data-matrix-room="${n.id}" ${box(noteBoxes(n).room)}/>`);
  for(const n of shown){
    const b=noteBoxes(n),picked=selection.has(n.id);
    content.push(`<rect class="matrix-note ${picked?'selected':''}${elsewhere(n)}" data-matrix-note="${n.id}" data-picked="${picked?1:0}" ${box(b.note)}><title>${noteName(n.pitch)} · vel ${n.velocity} · ${(n.length/PPQ).toFixed(2)} quarter notes${playedText(n)}</title></rect>`);
    content.push(`<rect class="matrix-grip" data-matrix-resize="${n.id}" ${box(b.grip)}/>`);
  }
  content.push('<rect id="matrixMarquee" class="matrix-marquee" x="0" y="0" width="0" height="0" visibility="hidden"/>');
  content.push(`<line id="matrixPlayhead" class="matrix-playhead" x1="${label}" x2="${width}" y1="0" y2="0" visibility="hidden"/>`);
  content.push(`<line id="matrixStep" class="matrix-step" x1="${label}" x2="${width}" visibility="hidden"/>`);
  $('lowerHeading').textContent='MATRIX';$('keyboard').style.display='block';
  const scroll=$('matrixScroll').scrollTop,svg=$('matrix');svg.setAttribute('viewBox',`0 0 ${width} ${height}`);svg.setAttribute('height',String(height));svg.setAttribute('preserveAspectRatio','none');svg.innerHTML=content.join('');renderLevels(heard);$('matrixScroll').scrollTop=scroll;
  const keys=[`<rect width="${width}" height="30" fill="#d0d8c8"/>`];
  for(let pitch=min;pitch<=max;pitch++){
    const x=label+(pitch-min)*cell,black=[1,3,6,8,10].includes(pitch%12);
    keys.push(`<rect data-key="${pitch}" x="${x}" width="${cell}" height="${black?20:29}" fill="${black?'#303d33':'#fafbf4'}" stroke="#85927d" stroke-width=".5"><title>${noteName(pitch)}</title></rect>`);
    if(pitch%12===0)keys.push(`<text x="${x+1}" y="27" font-family="monospace" font-size="10" fill="#435a40">C${Math.floor(pitch/12)-2}</text>`);
  }
  $('keyboard').setAttribute('viewBox',`0 0 ${width} 30`);$('keyboard').setAttribute('preserveAspectRatio','none');$('keyboard').innerHTML=keys.join('');markKey();drawStep();$('matrixRange').textContent=`${noteName(min)}–${noteName(max)}`;
}
const locatorText=tick=>{const p=position(state.song,tick);return `${barText(p.bar)} ${room(p.beat,String(state.song.beatsPerBar).length)}`;};
function renderTransport(){
  $('scopeArrange').classList.toggle('active',state.scope==='arrange');$('scopePattern').classList.toggle('active',state.scope==='pattern');
  $('scopeArrange').setAttribute('aria-pressed',String(state.scope==='arrange'));$('scopePattern').setAttribute('aria-pressed',String(state.scope==='pattern'));
  $('cycle').setAttribute('aria-pressed',String(engine.loop));$('follow').setAttribute('aria-pressed',String(state.follow));
  $('play').classList.toggle('playing',engine.playing);$('play').setAttribute('aria-label',engine.playing?'Pause':'Play');
  $('play').title=engine.playing?'Pause here (Space)':'Play from here (Space)';
  $('play').disabled=state.starting;
  $('undo').disabled=$('undoTransport').disabled=!rec&&!past.length;$('redo').disabled=Boolean(rec)||!future.length;
  renderRecord();
  const right=state.rightLocator??engine.timeline.end,left=state.leftLocator??0;
  if(document.activeElement!==$('rightLocator')){
    $('rightLocator').value=locatorText(right);}
  if(document.activeElement!==$('leftLocator')){
    $('leftLocator').value=locatorText(left);}
}
engine.onstate=()=>{if(rec&&!engine.playing&&!state.starting)finishRecording();renderTransport();};
// The transport is that of a tape recorder: play and pause are one key, which shows
// what it does next, then stop and record. Where Notator's START begins, STOP goes: the
// left locator in CYCLE, otherwise the selected Arrange entry, otherwise bar 1.
function startPosition(){
  if(engine.loop)return state.leftLocator??engine.timeline.start??0;
  const entry=state.scope==='arrange'?currentEntry():null;
  if(!entry)return state.scope==='arrange'?engine.timeline.start||0:0;
  const bar=barTicks(state.song);
  // An upbeat is heard; anything else starts on its bar line.
  if(entryOffset(entry)<0)return entryPoint(entry);
  return Math.floor(entryFrom(entry)/bar)*bar;
}
// The first STOP goes back to where play begins; to stay where it is there is pause.
// STOP again returns to 1 1 1 1, and with CATCH on the list goes with it.
let paused=false;
function stopPlayback(){
  paused=false;
  const playing=engine.playing;if(playing)engine.pause();
  midiOut.panic();   // the way out of a note, a bend or a pedal that hangs
  if(playing){engine.seek(startPosition());return message('Stopped. Stop again returns to 1 1 1 1.');}
  engine.seek(0);
  if(state.arrangeCatch&&state.scope==='arrange'){
    const first=state.song.arrangement.filter(e=>entryPoint(e)<=0&&effectiveEnd(state.song,e)>0)
      .sort((a,b)=>entryFrom(a)-entryFrom(b)||CHAINS.indexOf(a.chain)-CHAINS.indexOf(b.chain)).pop();
    if(first&&first.id!==state.entryId)selectEntry(first.id);
  }
  renderTransport();message('Back at 1 1 1 1.');
}
// The play key and the space bar: pause, or play from the current position.
async function togglePlay(){
  if(state.starting)return;
  if(engine.playing){engine.pause();paused=true;message('Paused.');return;}
  if(following()&&!syncIn.running)return message(clockText());
  if(state.armed||state.autodrop)return record({clear:false,countIn:Boolean(state.autodrop&&engine.loop),from:engine.getPosition()});
  // After a pause the MIDI figures go on; otherwise this is a new run.
  if(!paused||engine.getPosition()<=(engine.timeline.start||0))midiOut.startOver();
  paused=false;
  played.length=0;
  if(prefs.clickPlay)engine.unlock().catch(()=>{});
  state.starting=true;renderTransport();
  await connectSong();
  try{await engine.play(state.song,playbackOptions());soundReady();message(playingText());}
  catch(e){message(e.message);}finally{state.starting=false;renderTransport();}
}
function setScope(scope){if(state.scope===scope)return;
  if(rec)return message('Stop recording first.');
  $('leftLocator').blur();$('rightLocator').blur();
  engine.stop();
  if(scope==='pattern'){state.songLocators=songLocators();state.scope=scope;}
  else{const {left,right}=songLocators();state.scope=scope;state.leftLocator=left;state.rightLocator=right;}
  engine.setSong(state.song,playbackOptions());engine.seek(startPosition());render();
  message(scope==='pattern'?'Pattern playback selected.':'Arrange playback selected.');
}
// Nothing of a ghost can be changed here, only looked at.
const isGhost=()=>Boolean(ghostSource(state.song,currentTrack()));
const ghostText='These notes belong to the track it is a ghost of. EDIT makes it a real track.';
for(const [id,...kinds] of [['eventRows','pointerdown','click','dblclick','keydown'],['matrix','pointerdown'],['hyperLanes','pointerdown']])
  for(const kind of kinds)$(id).addEventListener(kind,e=>{
    if(!isGhost()||kind==='keydown'&&e.key!=='Enter'&&e.key!=='F2'||e.button>0)return;
    e.stopImmediatePropagation();e.preventDefault();if(kind!=='click')message(ghostText);
  },true);
function createNote(pitch=null,tick=null){
  if(isGhost())return message(ghostText);
  change('Note added to pattern.',()=>{
    const track=currentTrack(),p=currentPattern(),last=track.events.slice().sort((a,b)=>a.tick-b.tick).at(-1),end=editorTicks(state.song,p);
    const start=tick??(last?Math.ceil((last.tick+last.length)/state.grid)*state.grid:0);
    // A new note is as long and as loud as the note clicked last.
    const like=currentNote();
    const note={id:uid('note'),pitch:pitch??like?.pitch??69,tick:clamp(start,0,end-state.grid),length:justShort(like?.length??95),velocity:like?.velocity??96};
    note.length=Math.min(note.length,end-note.tick);track.events.push(note);if(!track.name)track.name=`Track ${track.id}`;state.noteId=note.id;selection=new Set([note.id]);
  });
}
function deleteSelectedNote(){const n=currentNote();if(!n)return;change('Note deleted.',()=>{currentTrack().events=currentTrack().events.filter(e=>e.id!==n.id);state.noteId=null;});}

// Positions are where an entry is first heard; its 1 1 1 1 may be earlier.
const downbeatFor=(entry,at)=>at-(entryFrom(entry)-entry.start);
// Where the next entry of the chain comes in, or this pattern ends.
const followOn=entry=>{const next=nextInChain(state.song,entry);return next?entryFrom(next):Math.max(entryEnd(state.song,entry),entryFrom(entry)+barTicks(state.song));};
function editArrangeBar(cell,id){
  if(cell.querySelector('input'))return;
  const original=cell.textContent.trim();
  cell.innerHTML=`<input class="arr-bar-edit" value="${esc(original)}" aria-label="Start bar">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{
    if(settled)return;settled=true;
    const bar=Number(input.value);
    if(!save||!Number.isFinite(bar)||bar<1||String(bar)===original)return render();
    const entry=entryOf(state.song,id);if(!entry)return render();
    change('Arrange entry moved.',()=>{
      relocateEntry(state.song,id,entry.chain,downbeatFor(entry,Math.round(bar-1)*barTicks(state.song)));state.entryId=id;});
  };
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}
// An entry can have a name of its own. Left empty it shows the pattern's again.
function editEntryName(cell,id){
  if(cell.querySelector('input'))return;
  const entry=entryOf(state.song,id),original=entryName(state.song,entry);
  cell.innerHTML=`<input class="arr-bar-edit arr-name-edit" value="${esc(original)}" maxlength="24" aria-label="Entry name; empty shows the pattern name">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{
    if(settled)return;settled=true;
    const name=input.value.trim();
    if(!save||name===original)return render();
    change(name?`Entry named ${name}.`:'Entry shows the pattern name.',()=>setEntryName(state.song,entryOf(state.song,id),name));
  };
  input.addEventListener('keydown',ev=>{
    ev.stopPropagation();
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}
function editArrangePattern(cell,id){
  if(cell.querySelector('input'))return;
  const original=cell.textContent.trim();
  cell.innerHTML=`<input class="arr-bar-edit" value="${esc(original)}" aria-label="Pattern number">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{
    if(settled)return;settled=true;
    const number=Number(input.value);
    if(!save||!Number.isFinite(number))return render();
    const wanted=Math.round(number);
    if(!(wanted>=0&&wanted<=99)){message('Pattern 0-99.');return render();}
    change(`Entry now plays pattern ${pad(wanted)}.`,()=>{
      const pattern=ensurePattern(state.song,wanted);
      const entry=entryOf(state.song,id);
      if(entry){entry.patternId=pattern.id;entry.muted=[...pattern.defaultMuted];}
      state.patternId=pattern.id;});
  };
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}
$('arrangeGrid').addEventListener('click',e=>{
  if(suppressArrangeClick){suppressArrangeClick=false;e.preventDefault();return;}
  if(e.target.closest('.arr-bar-edit'))return;
  const row=e.target.closest('[data-entry]');if(!row)return;
  const id=row.dataset.entry;
  if(id===state.entryId){
    const barCell=e.target.closest('[data-bar-edit]');
    if(barCell){editArrangeBar(barCell,id);return;}
    const nameCell=e.target.closest('[data-name-edit]');
    if(nameCell){editEntryName(nameCell,id);return;}
    const patCell=e.target.closest('[data-pattern-edit]');
    if(patCell){editArrangePattern(patCell,id);return;}
  }
  pickEntry(id);
});
function pickEntry(id){
  selectEntry(id);
  const entry=entryOf(state.song,id);
  if(entry){
    // The locators follow the selection, so CYCLE loops the occurrence you clicked.
    setSongLocators(entryFrom(entry),followOn(entry));
  }
  if(entry&&state.scope==='arrange'){engine.seek(entryFrom(entry));
    message(`Playback position: bar ${entryFrom(entry)/barTicks(state.song)+1}.`);}
}
$('arrangeGrid').addEventListener('keydown',e=>{
  const row=e.target.closest('[data-entry]');if(!row||e.target.closest('input'))return;
  if(e.key==='Enter'){e.preventDefault();selectEntry(row.dataset.entry);}
});
// Pointer dragging keeps the occurrence's exact time. The A–D columns, including
// their headers and empty row space, are full-height drop targets.
let arrangeDrag=null,suppressArrangeClick=false;
const arrangePanel=$('arrangeGrid').closest('section');
function chainAtPoint(x,y){
  const head=arrangePanel.querySelector('.arrange-head').getBoundingClientRect();
  const body=arrangePanel.querySelector('.arrange-body').getBoundingClientRect();
  if(y<head.top||y>body.bottom)return null;
  for(const button of arrangePanel.querySelectorAll('[data-chain-mute]')){
    const r=button.getBoundingClientRect();
    if(x>=r.left&&x<=r.right)return button.dataset.chainMute;
  }
  return null;
}
function showArrangeTarget(chain){
  for(const el of arrangePanel.querySelectorAll('[data-chain-cell],[data-chain-mute]'))
    el.classList.toggle('drop-target',!!chain&&(el.dataset.chainCell||el.dataset.chainMute)===chain);
}
$('arrangeGrid').addEventListener('pointerdown',e=>{
  suppressArrangeClick=false;
  if(e.button!==0||e.target.closest('input,select,button')||arrangeDrag)return;
  const row=e.target.closest('[data-entry]');if(!row)return;
  arrangeDrag={id:row.dataset.entry,pointer:e.pointerId,x:e.clientX,y:e.clientY,row,moved:false,chain:null};
});
window.addEventListener('pointermove',e=>{
  const d=arrangeDrag;if(!d||d.pointer!==e.pointerId)return;
  if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
  if(!d.moved){
    d.moved=true;d.row.setPointerCapture(e.pointerId);
    d.row.classList.add('arr-dragging');arrangePanel.classList.add('arr-drag-active');
  }
  e.preventDefault();d.chain=chainAtPoint(e.clientX,e.clientY);showArrangeTarget(d.chain);
},{passive:false});
function finishArrangeDrag(cancel=false,event=null){
  const d=arrangeDrag;if(!d)return;arrangeDrag=null;
  if(event)d.chain=chainAtPoint(event.clientX,event.clientY);
  suppressArrangeClick=d.moved;
  try{d.row.releasePointerCapture(d.pointer);}catch{}
  d.row.classList.remove('arr-dragging');arrangePanel.classList.remove('arr-drag-active');showArrangeTarget(null);
  const entry=entryOf(state.song,d.id);
  if(!cancel&&d.moved&&d.chain&&entry&&d.chain!==entry.chain){
    change(`Entry moved to chain ${d.chain}.`,()=>{
      relocateEntry(state.song,entry.id,d.chain,entry.start);
      state.entryId=entry.id;state.patternId=entry.patternId;
    });
  }
}
window.addEventListener('pointerup',e=>{if(arrangeDrag?.pointer===e.pointerId)finishArrangeDrag(false,e);});
window.addEventListener('pointercancel',e=>{if(arrangeDrag?.pointer===e.pointerId)finishArrangeDrag(true);});
window.addEventListener('blur',()=>finishArrangeDrag(true));
$('arrangeGrid').addEventListener('lostpointercapture',e=>{if(arrangeDrag?.pointer===e.pointerId)finishArrangeDrag(true);});
$('arrangeGrid').addEventListener('dragstart',e=>e.preventDefault());
// THE TIMELINE: the same arrangement as bars, in the place of the list. A bar is
// dragged to move it, with Ctrl to copy it. Its lower edge sets the length, and
// the later ones on its chain follow; its upper edge sets UPBEAT / CUT.
const showsTimeline=()=>prefs.timeline;
let beamClick={},beamDrag=null,timelineView=null;
function renderTimeline(){
  arrangePanel.classList.toggle('as-timeline',Boolean(showsTimeline()));
  $('timeline').hidden=$('timelineZoom').hidden=!showsTimeline();$('arrangeGrid').hidden=Boolean(showsTimeline());
  $('timelineOn').setAttribute('aria-pressed',String(Boolean(showsTimeline())));
  if(showsTimeline()&&!beamDrag)drawTimeline(state.song,state.entryId);
}
function drawTimeline(song,selected){
  // While dragging, the scale holds still under the pointer.
  timelineView=beamDrag?beamDrag.view:layout(song,prefs.timelineZoom);
  $('timeline').innerHTML=timelineHTML(song,timelineView,{selected,left:songLocators().left??null,right:songLocators().right??null});
  drawNow(engine.getPosition());
}
function drawNow(tick,active=null){
  if(!showsTimeline()||!timelineView)return;
  const line=$('timelineNow');if(!line)return;
  line.hidden=state.scope!=='arrange'||tick<timelineView.origin;line.style.top=`${timelineView.y(tick)}px`;
  if(active)for(const el of $('timeline').querySelectorAll('[data-beam]'))el.classList.toggle('playing',active.has(el.dataset.beam));
}
const timelineArea=$('timeline').parentElement;
function catchTimeline(tick){
  // It turns the page rather than creeping, so the bars can be read.
  const y=timelineView.y(tick),tall=timelineArea.clientHeight;
  if(y<timelineArea.scrollTop||y>timelineArea.scrollTop+tall-24)timelineArea.scrollTop=Math.max(0,y-tall*.15);
}
function showSelectedBeam(){
  const el=$('timeline').querySelector('.tl-beam.selected');if(!el||!showsTimeline())return;
  if(el.offsetTop<timelineArea.scrollTop||el.offsetTop>timelineArea.scrollTop+timelineArea.clientHeight-30)
    timelineArea.scrollTop=Math.max(0,el.offsetTop-timelineArea.clientHeight*.3);
}
$('timelineOn').onclick=()=>{
  prefs.timeline=!prefs.timeline;savePrefs();renderArrange();
  if(prefs.timeline)showSelectedBeam();else $('arrangeGrid').querySelector('.selected')?.scrollIntoView({block:'nearest'});
};
// The buttons zoom around the selected bar while it is in view.
function zoomTimeline(factor,at=null){
  if(beamDrag||!timelineView)return;
  const own=$('timeline').querySelector('.tl-beam.selected'),y=own?own.offsetTop-timelineArea.scrollTop:-1;
  at??=y>=0&&y<timelineArea.clientHeight?y:timelineArea.clientHeight/2;
  const tick=timelineView.tick(timelineArea.scrollTop+at);
  prefs.timelineZoom=clamp(Math.round(prefs.timelineZoom*factor*10)/10,2,96);savePrefs();
  drawTimeline(state.song,state.entryId);timelineArea.scrollTop=timelineView.y(tick)-at;
}
$('timelineIn').onclick=()=>zoomTimeline(1.4);
$('timelineOut').onclick=()=>zoomTimeline(1/1.4);
timelineArea.addEventListener('wheel',e=>{
  if(!showsTimeline()||!(e.ctrlKey||e.metaKey))return;
  e.preventDefault();zoomTimeline(e.deltaY<0?1.2:1/1.2,e.clientY-timelineArea.getBoundingClientRect().top);
},{passive:false});
// The place under the pointer: a chain (null over the ruler) and a time.
function timelineAt(e){
  const box=$('timeline').getBoundingClientRect();
  const lane=[...$('timeline').querySelectorAll('[data-lane]')].find(el=>{const r=el.getBoundingClientRect();return e.clientX>=r.left&&e.clientX<r.right;});
  return {chain:lane?.dataset.lane||null,tick:timelineView.tick(e.clientY-box.top)};
}
const beatOf=()=>barTicks(state.song)/state.song.beatsPerBar;
const snapTo=(tick,step)=>Math.round(tick/step)*step;
const barAt=tick=>Math.max(timelineView.origin,Math.floor(tick/timelineView.bar)*timelineView.bar);
$('timeline').addEventListener('pointerdown',e=>{
  if(e.button!==0||beamDrag||!showsTimeline()||e.target.closest('input'))return;
  const at=timelineAt(e),beam=e.target.closest('[data-beam]'),length=e.target.closest('[data-length]');
  const base={pointer:e.pointerId,x:e.clientX,y:e.clientY,at,view:timelineView,last:e,moved:false,op:null};
  if(e.target.closest('.tl-ruler'))beamDrag={...base,kind:'range'};
  else if(beam||length){
    if(rec)return message('Stop recording first.');
    const id=beam?.dataset.beam||length.dataset.length,entry=entryOf(state.song,id);
    beamDrag={...base,kind:length?'length':e.target.closest('[data-trim]')?'trim':'move',id,entry:clone(entry),grab:at.tick-entryFrom(entry),
      length:followOn(entry)-entryFrom(entry),span:(nextInChain(state.song,entry)?followOn(entry):effectiveEnd(state.song,entry))-entryFrom(entry)};
  }else{
    if(e.shiftKey&&at.chain)addAt(at.chain,barAt(at.tick));
    return;
  }
  e.preventDefault();$('timeline').setPointerCapture?.(e.pointerId);
});
function dragBeam(e){
  const d=beamDrag;d.last=e;
  if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;
  d.moved=true;
  const at=timelineAt(e),bar=timelineView.bar,step=e.altKey?beatOf():bar,first=MIN_START_BARS*bar;
  if(d.kind==='range'){
    const a=snapTo(d.at.tick,bar),b=snapTo(at.tick,bar);
    d.range=a===b?null:[Math.max(0,Math.min(a,b)),Math.max(a,b)];
    const band=$('timeline').querySelector('.tl-band')||$('timeline').querySelector('.tl-ruler').appendChild(Object.assign(document.createElement('i'),{className:'tl-band'}));
    if(d.range){band.style.top=`${timelineView.y(d.range[0])}px`;band.style.height=`${timelineView.y(d.range[1])-timelineView.y(d.range[0])}px`;}
    return;
  }
  const entry=d.entry;d.op=null;
  if(d.kind==='move'){
    const chain=(d.chain=at.chain||d.chain||entry.chain),to=Math.max(first,snapTo(at.tick-d.grab,step));
    d.copy=e.ctrlKey||e.metaKey;
    if(chain!==entry.chain||to!==entryFrom(entry))
      d.op={chain,at:to,run:(song,more={})=>moveEntry(song,d.id,chain,to,{copy:d.copy,length:d.length,...more}),
        label:`Entry ${d.copy?'copied':'moved'} to bar ${Number((to/bar+1).toFixed(3))}, chain ${chain.toLowerCase()}.`};
  }else if(d.kind==='length'){
    const wanted=Math.max(bar,snapTo(at.tick-entryFrom(entry),bar));
    if(wanted!==d.span)d.op={run:song=>{setOccurrenceLength(song,d.id,wanted);return entryOf(song,d.id);},
      label:spanLabel(entry,wanted/bar)};
  }else{
    const offset=snapTo(at.tick,step)-entry.start;
    if(offset!==entryOffset(entry)&&!offsetError(entry,offset))d.op={run:song=>{const own=entryOf(song,d.id);setEntryOffset(own,offset);return own;},label:offsetLabel(offset)};
  }
  const song=d.op?{...state.song,arrangement:clone(state.song.arrangement)}:state.song;
  let shown=null;
  if(d.op)try{shown=d.op.run(song);}catch(error){d.op=null;return message(error.message);}
  drawTimeline(song,shown?.id||d.id);
  $('timeline').querySelector('.tl-beam.selected')?.classList.add('dragging');
  $('timeline').dataset.drag=d.copy?'copy':d.kind;
  message(d.op?.label.replace(/\.$/,'')||(d.kind==='move'?'Release here to leave it where it was':'Unchanged'));
}
function finishBeamDrag(cancel=false){
  const d=beamDrag;if(!d)return;beamDrag=null;
  try{$('timeline').releasePointerCapture?.(d.pointer);}catch{}
  delete $('timeline').dataset.drag;
  if(d.kind==='range'){
    if(cancel){renderArrange();return;}
    if(!d.moved){
      const tick=barAt(d.at.tick);
      if(state.scope==='arrange'){engine.seek(tick);message(`Playback position: bar ${tick/barTicks(state.song)+1}.`);}
      return drawTimeline(state.song,state.entryId);
    }
    if(d.range)setLocators(...d.range);
    return render();
  }
  if(cancel){renderArrange();return message('Nothing was changed.');}
  if(!d.moved){
    // A click redraws the bars, so the browser sees no double-click on one.
    const now=performance.now(),again=beamClick.id===d.id&&now-beamClick.time<450;
    beamClick=again?{}:{id:d.id,time:now};
    if(again)return editEntryName(entryNameCell(),d.id);
    return pickEntry(d.id);
  }
  if(!d.op){renderArrange();return;}
  const commit=more=>change(d.op.label,()=>{const made=d.op.run(state.song,more);state.entryId=made.id;state.patternId=made.patternId;});
  const taken=d.kind==='move'&&startsAt(state.song,d.op.chain,d.op.at,d.copy?null:d.id)[0];
  if(!taken)return commit();
  renderArrange();
  const name=entryPlace(taken);
  popup(d.last.clientX,d.last.clientY,'Something starts here',[[name],
    ['Put it before','','',()=>commit({clash:'push'})],['Replace it','','',()=>commit({clash:'replace'})],['Cancel','','',()=>{}]]);
}
function setLocators(left,right){
  setSongLocators(left,right);
  message(`Locators at bars ${left/barTicks(state.song)+1} and ${right/barTicks(state.song)+1}.`);
}
$('timeline').addEventListener('pointermove',e=>{if(beamDrag?.pointer===e.pointerId)dragBeam(e);});
$('timeline').addEventListener('pointerup',e=>{if(beamDrag?.pointer===e.pointerId){if(beamDrag.moved)dragBeam(e);finishBeamDrag();}});
$('timeline').addEventListener('pointercancel',e=>{if(beamDrag?.pointer===e.pointerId)finishBeamDrag(true);});
window.addEventListener('blur',()=>finishBeamDrag(true));
$('timeline').addEventListener('keydown',e=>{
  const beam=e.target.closest('[data-beam]');if(e.key==='Enter'&&beam&&!e.target.closest('input')){e.preventDefault();pickEntry(beam.dataset.beam);}
});
$('timeline').addEventListener('dblclick',e=>{
  if(!showsTimeline()||e.target.closest('input'))return;
  if(document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-beam],.tl-ruler'))return;
  const at=timelineAt(e);if(at.chain)addAt(at.chain,barAt(at.tick));
});
function scrollTimelineDrag(){
  const d=beamDrag;if(!d?.moved)return;
  const r=timelineArea.getBoundingClientRect(),before=timelineArea.scrollTop;
  const over=Math.min(0,d.last.clientY-r.top-20)+Math.max(0,d.last.clientY-r.bottom+20);if(!over)return;
  timelineArea.scrollTop+=clamp(over/3,-16,16);
  if(timelineArea.scrollTop!==before)dragBeam(d.last);
}
function addAt(chain,tick){
  if(rec)return message('Stop recording first.');
  if(startsAt(state.song,chain,tick).length)return message('An entry already starts there.');
  change(`Pattern ${pad(currentPattern().number)} added at bar ${tick/barTicks(state.song)+1}, chain ${chain.toLowerCase()}.`,()=>{
    state.entryId=addEntry(state.song,state.patternId,chain,tick).id;});
}
$('trackList').addEventListener('click',e=>{
  if(e.target.closest('.cell-edit'))return;
  const row=e.target.closest('[data-track]');if(!row)return;
  const id=Number(row.dataset.track),picks=pickedTracks();
  if(e.shiftKey){
    const [low,high]=[Math.min(id,state.trackId),Math.max(id,state.trackId)];
    return pickTracks(currentPattern().tracks.map(t=>t.id).filter(n=>n>=low&&n<=high)),renderTracks();
  }
  if(e.ctrlKey||e.metaKey){
    if(!picks.includes(id))return selectTrack(id,[...picks,id]);
    const rest=picks.filter(n=>n!==id);
    return rest.length?selectTrack(id===state.trackId?rest[0]:state.trackId,rest):undefined;
  }
  if(id===state.trackId&&picks.length===1){
    const nameCell=e.target.closest('[data-edit-name]');
    if(nameCell)return editTrackName(nameCell);
    const soundCell=e.target.closest('[data-edit-sound]');
    if(soundCell)return editTrackSound(soundCell);
    const labelAt=e.target.closest('[data-edit-label]');
    if(labelAt)return editChannelLabel(labelAt);
    if(e.target.closest('[data-edit-port],[data-edit-channel]'))return editTrackPlace(row);
  }
  selectTrack(id);
});
function editChannelLabel(cell){
  if(cell.querySelector('input'))return;
  const track=currentTrack(),port=track.port||'A';
  const original=channelLabel(state.song,port,track.channel);
  cell.innerHTML=`<input class="cell-edit" value="${esc(original)}" maxlength="24" aria-label="What is on ${port}${track.channel+1}">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{
    if(settled)return;settled=true;
    const value=input.value.trim().slice(0,24);
    if(!save||value===original)return render();
    change(value?`${port}${track.channel+1} is ${value}.`:`${port}${track.channel+1} unnamed.`,
      ()=>setChannelLabel(state.song,port,track.channel,value));
  };
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}
function editTrackName(cell){
  if(cell.querySelector('input'))return;
  const track=currentTrack(),original=track.name;
  cell.innerHTML=`<input class="cell-edit" value="${esc(original)}" maxlength="64" aria-label="Track name">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{if(settled)return;settled=true;
    const value=input.value.trim().slice(0,64);
    if(!save||value===original)return render();
    change('Track name changed.',()=>{currentTrack().name=value;});};
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}
function editTrackSound(cell){
  if(cell.querySelector('select'))return;
  const track=currentTrack();
  if(track.channel===DRUM_CHANNEL)
    return message('Channel 10 is the drum kit; the note number picks the drum.');
  openSoundPicker(track);
}
let soundTarget=null;
function openSoundPicker(track){
  soundTarget=track;
  const current=channelProgram(state.song,track.port,track.channel);
  const rows=GM_FAMILIES.map((family,i)=>{
    const to=GM_FAMILIES[i+1]?GM_FAMILIES[i+1].from:128;
    const cells=[];
    for(let p=family.from;p<to;p+=1)
      cells.push(`<button data-program="${p}" aria-pressed="${p===current}">${esc(programName(p))}</button>`);
    return `<div class="ghost-row"><b>${esc(family.name)}</b><div class="ghost-cells">${cells.join('')}</div></div>`;
  }).join('');
  $('soundTitle').textContent=`CHANNEL SOUND \u2014 ${track.port||'A'}${track.channel+1}`;
  $('soundGrid').innerHTML=rows;
  $('soundDialog').showModal();
}

// Port and channel are one place, from A1 to F16, as in the DRUM MAPPER. Only this track moves.
function editTrackPlace(row){
  const cell=row.querySelector('[data-edit-channel]');if(cell.querySelector('input'))return;
  const track=currentTrack(),here=()=>({port:track.port||'A',channel:track.channel}),original=placeName(here());
  row.classList.add('placing');
  cell.innerHTML=`<input class="cell-edit" value="${original}" maxlength="4" aria-label="MIDI port and channel">`;
  const input=cell.firstChild;input.focus();input.select();let settled=false;
  // A number alone keeps the port, and a letter alone keeps the channel.
  const read=()=>{const t=input.value.trim(),now=here();return readPlace(/^\d+$/.test(t)?now.port+t:/^[a-f]$/i.test(t)?t+(now.channel+1):t);};
  const put=to=>()=>{track.port=to.port;track.channel=to.channel;};
  const finish=save=>{if(settled)return;settled=true;const to=read();
    if(!save||input.value.trim()===original)return render();
    if(!to){render();message('Write a port and a channel, from A1 to F16.');return;}
    if(placeName(to)===original)return render();
    change(`Track ${pad(track.id)} plays on ${placeName(to)}.`,put(to));};
  // Each step is applied at once, which redraws the list, so the field is reopened.
  onWheel(input,steps=>{
    const to=stepPlace(read()||here(),steps);if(placeName(to)===original)return;
    settled=true;
    wheelChange('channel',`Track ${pad(track.id)} plays on ${placeName(to)}.`,put(to));
    editTrackPlace($('trackList').querySelector('.track-row.selected'));
  });
  input.addEventListener('blur',()=>finish(true));input.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();e.stopPropagation();finish(true);}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finish(false);}});
}
// A synth that has moved to another port: its name, its sound and every track go with it.
function portRows(){
  const {port='A',channel}=currentTrack();
  return PORTS.filter(p=>p!==port).map(p=>[`Port ${p}`,'','',()=>{
    let moved=0;change('Port changed.',()=>{moved=repatchChannel(state.song,port,channel,p);});
    message(`${port}${channel+1} is now ${p}${channel+1}: ${moved} track${moved===1?'':'s'} followed.`);}]);
}
$('muteStrip').addEventListener('click',e=>{
  const cell=e.target.closest('[data-mute]');if(!cell)return;
  const id=Number(cell.dataset.mute),entry=currentEntry(),on=!heardMutes().includes(id);
  if(rec?.recorder.capturing&&recordMute(id,on))return;
  if(on===activeMutes().includes(id))return message(`A MUTE event decides for track ${pad(id)} here. It is in the Event list.`);
  if(!entry)return message('Select an Arrange entry to change its mutes.');
  change(`Mute changed for track ${id} in ${entry.chain}, bar ${entryFrom(entry)/barTicks(state.song)+1}.`,
    ()=>toggleMute(entry,id));
});
for(const button of document.querySelectorAll('[data-chain-mute]'))button.onclick=()=>{
  const chain=button.dataset.chainMute;
  change(`Chain ${chain} ${chainMuted(state.song,chain)?'unmuted':'muted'}.`,
    ()=>toggleChainMute(state.song,chain));
};
$('patPosition').onchange=e=>{
  const entry=currentEntry();if(!entry)return render();
  const tick=parsePosition(state.song,e.target.value,state.format);
  if(tick===null){message('Enter bar beat division tick, for example 5 1 1 1.');return render();}
  change(`Entry moved to ${formatPosition(state.song,tick,state.format)}.`,()=>{
    relocateEntry(state.song,entry.id,entry.chain,downbeatFor(entry,tick));state.entryId=entry.id;});
};
function offsetError(entry,offset){
  const bar=barTicks(state.song),most=Math.max(patternTicks(state.song,patternOf(state.song,entry.patternId)),effectiveEnd(state.song,entry)-entry.start);
  if(offset>=most)return 'That is after the end of the pattern.';
  if(entry.start+offset<MIN_START_BARS*bar)return 'The earliest allowed position has been reached.';
  return null;
}
const offsetLabel=offset=>offset>0?`Cut: this entry begins at ${formatPosition(state.song,offset,state.format)} of its pattern.`
  :offset?`Upbeat: this entry takes over at ${formatPosition(state.song,offset,state.format)}.`:'No upbeat or cut.';
$('entryOffset').onchange=e=>{
  const entry=currentEntry();if(!entry)return render();
  const value=parsePosition(state.song,e.target.value,state.format),why=value===null?'Enter bar beat division tick, for example 5 1 1 1.':offsetError(entry,value);
  if(why){message(why);return render();}
  if(value!==entryOffset(entry))change(offsetLabel(value),()=>setEntryOffset(currentEntry(),value));else render();
};
$('entryTranspose').onchange=e=>{
  const entry=currentEntry(),value=Math.round(Number(e.target.value));if(!entry)return render();
  if(!(e.target.value.trim()&&Math.abs(value)<=127)){message('TRANSPOSE is -127 to +127.');return render();}
  if(value!==(entry.transpose||0))change(`Entry transposed ${signed(value)}.`,()=>setEntryTranspose(currentEntry(),value));else render();
};
function openGhostPicker(){
  const track=currentTrack();
  const rows=ghostCandidates(state.song,track);
  $('ghostGrid').innerHTML=(rows.length?rows.map(r=>
    `<div class="ghost-row"><b>P${pad(r.pattern.number)} ${esc(r.pattern.name||'')}</b><div class="ghost-cells">`+
    r.tracks.map(tr=>{
      const on=track.ghostOf&&track.ghostOf.patternId===r.pattern.id&&track.ghostOf.trackId===tr.id;
      return `<button data-ghost="${r.pattern.id}:${tr.id}" aria-pressed="${!!on}">${pad(tr.id)} ${esc(tr.name||'')}</button>`;
    }).join('')+'</div></div>').join('')
    :'<div class="ghost-row"><b>\u2014</b><div class="ghost-cells">No source tracks with notes.</div></div>')
    +'<div class="ghost-row"><b></b><div class="ghost-cells"><button data-ghost="">No ghost</button></div></div>';
  $('ghostDialog').showModal();
}
$('ghostOf').onclick=openGhostPicker;
$('patternName').onclick=()=>{
  const cell=$('patternName');
  if(cell.querySelector('input'))return;
  const pattern=currentPattern(),original=pattern.name;
  cell.innerHTML=`<input class="cell-edit" value="${esc(original)}" maxlength="24" aria-label="Pattern name">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{
    if(settled)return;settled=true;
    const value=input.value.trim().slice(0,24);
    cell.textContent=save?value||'\u2014':original||'\u2014';
    if(!save||value===original)return render();
    change('Pattern name changed.',()=>{currentPattern().name=value;});};
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
};
$('closeGhost').onclick=()=>$('ghostDialog').close();
$('closeSound').onclick=()=>$('soundDialog').close();

// ---- MIDI studio ---------------------------------------------------------
let studioDevices=[],boundPorts='null';
function bindPorts(){
  // One output per port. A port with nothing assigned, or whose device is gone,
  // is silent once another port is connected, and the top bar says which.
  const routing=portRouting(state.song,studioDevices.map(d=>d.name));
  const ids=routing?Object.fromEntries(Object.entries(routing)
    .map(([port,name])=>[port,studioDevices.find(d=>d.name===name).id])):null;
  const key=JSON.stringify(ids);
  studySummary();
  if(key===boundPorts)return bindInput();
  boundPorts=key;
  const active=midiOut.route(ids);   // releases whatever still sounds on the old route
  engine.setSink(active?midiOut:null);
  bindInput();
}
// Opening a project or undoing can change the wiring as well as the music.
function syncPorts(){if(studioDevices.length)bindPorts();else studySummary();}
function studySummary(){
  const ports=resolveOutputs(state.song,studioDevices.map(d=>d.name)),routed=ports.some(p=>portConnected(p.port));
  const bound=ports.filter(p=>p.state==='bound').length,silent=silentPorts(ports);
  const gm=PORTS.filter(p=>portIsGM(state.song,p)).length;
  $('studioSummary').classList.toggle('warning',silent.length>0);
  $('studioSummary').title=silent.length?silentText(silent):'';
  $('studioSummary').textContent=!routed?'BUILT-IN SYNTH'
    :silent.length?`${silent.length>3?`${silent.length} PORTS`:silent.join(' ')} SILENT`
    :`${bound} PORT${bound===1?'':'S'} BOUND${gm?` \u00b7 ${gm} GM`:''}`;
}
const portConnected=port=>studioDevices.some(d=>d.name===portOutput(state.song,port));
const silentPorts=(ports=resolveOutputs(state.song,studioDevices.map(d=>d.name)))=>ports.filter(p=>p.silent).map(p=>p.port);
const silentText=ports=>ports.length===1?`Port ${ports[0]} has no device and is silent. MIDI STUDIO connects it.`
  :`Ports ${ports.slice(0,-1).join(', ')} and ${ports.at(-1)} have no device and are silent. MIDI STUDIO connects them.`;
const playingText=()=>{const silent=silentPorts();
  const kept=engine.sink&&!midiOut.sysex&&engine.timeline.controls.some(isSysex);
  return `${state.scope==='arrange'?'Arrange':'Pattern'} is playing.${silent.length?` ${silentText(silent)}`:''}${kept?' Its SysEx is not sent. MIDI STUDIO turns that on.':''}`;};
// What each port is really doing, so a silent or uneven cable shows itself.
function flowText(port){
  if(!midiOut.active)return '';
  const f=midiOut.flow(port);
  if(!f.sent)return '';
  if(!f.measured||f.uneven===null)return `${room(f.sent,5)} notes sent`;
  return `${room(f.sent,5)} notes sent \u00b7 delay ${room(f.delay.toFixed(1),5)} ms \u00b7 uneven by up to ${room(f.uneven.toFixed(1),5)} ms`;
}
setInterval(()=>{
  if($('studioDialog').open)
    for(const el of $('studioPorts').querySelectorAll('[data-flow]'))el.textContent=flowText(el.dataset.flow);
},500);
function drawStudio(){
  const resolved=resolveOutputs(state.song,studioDevices.map(d=>d.name));
  $('studioPorts').innerHTML=resolved.map(p=>{
    const options=['<option value="">\u2014 not connected</option>'].concat(
      // The cables of SYNC are not for notes. A drum machine that wants both on one cable
      // gets it the other way round: the port first, and then START ALSO STARTS.
      studioDevices.map(({name})=>`<option value="${esc(name)}"${name===p.output?' selected':''}${[prefs.clockIn,prefs.clockOut].includes(name)?' disabled':''}>${esc(name)}${name===prefs.clockIn?' (SYNC comes in here)':name===prefs.clockOut?' (SYNC goes out here)':''}</option>`));
    const state_=p.state==='unused'?'':p.state==='bound'?'<span class="port-state">bound</span>'
      :`<span class="port-state${p.silent||p.state==='missing'?' missing':''}">${p.state==='missing'?'not found, ':''}${p.silent?'silent':'built-in synth'}</span>`;
    return `<div class="port-row ${p.used?'':'unused'}"><b>${p.port}</b>`+
      `<span><small>${esc(p.note)}</small> ${state_}<small class="port-flow" data-flow="${p.port}">${esc(flowText(p.port))}</small></span>`+
      `<label class="gm-tick"><input type="checkbox" data-gm="${p.port}"${portIsGM(state.song,p.port)?' checked':''}>GM</label>`+
      `<select data-port-out="${p.port}">${options.join('')}</select></div>`;
  }).join('');
  const rows=studioRows(state.song);
  $('studioChannels').innerHTML=rows.length?rows.map(r=>{
    const gm=portIsGM(state.song,r.port);
    return `<div class="chan-row"><b>${r.port}${r.channel+1}</b>`+
      `<input data-label="${r.key}" ${r.unmapped?'class="unmapped" title="Name from the .SON, not mapped yet" ':''}value="${esc(r.label)}" maxlength="24" placeholder="what is on this channel">`+
      `<label class="fixed-tick" title="TRANSPOSE in Arrange leaves this channel alone. For drums."><input type="checkbox" data-fixed="${r.key}"${r.fixed?' checked':''}>DRUMS</label>`+
      (gm?`<button data-prog="${r.key}">${esc(r.channel===9?'Drum Kit':GM_PROGRAMS[r.program])}</button>`
         :`<small>${r.tracks?`${r.tracks} track${r.tracks===1?'':'s'}`:'drum sounds'}</small>`)+
      (r.unmapped?`<button data-keep="${r.key}" title="The right sound is on ${r.port}${r.channel+1}, so keep this name">KEEP</button>`:'<span></span>')+
      '</div>';
  }).join(''):'<p class="small-note">No channels in use yet.</p>';
  studySummary();
}
async function openStudio(){
  $('studioSysex').checked=prefs.sysex;
  if(!$('studioDialog').open)$('studioDialog').showModal();
  drawStudio();drawRecordSetup();drawSync();
  try{ await midiOut.request(); studioDevices=midiOut.list(); }
  catch(error){ studioDevices=[]; message(error.message); }
  bindPorts();bindInput();drawStudio();drawSync();
}
$('openStudio').onclick=openStudio;
$('studioSysex').onchange=async e=>{
  const on=e.target.checked;
  if(!on){prefs.sysex=midiOut.wantsSysex=midiOut.sysex=false;savePrefs();return message('SysEx is not sent, and not recorded.');}
  midiOut.wantsSysex=true;
  try{studioDevices=await midiOut.request();}catch(error){message(error.message);}
  prefs.sysex=e.target.checked=midiOut.sysex;savePrefs();boundPorts='null';bindPorts();drawStudio();
  message(midiOut.sysex?'SysEx is sent and recorded. A sound dump in a song replaces the sounds in the synth.':'The browser did not allow SysEx.');
};
$('closeStudio').onclick=()=>$('studioDialog').close();
$('studioPorts').addEventListener('change',e=>{
  const fixed=e.target.closest('[data-fixed]');
  if(fixed){
    const [port,channel]=fixed.dataset.fixed.split(':');
    return change(`${port}${Number(channel)+1} ${fixed.checked?'keeps its keys':'follows TRANSPOSE'} in Arrange.`,
      ()=>{setChannelFixed(state.song,port,Number(channel),fixed.checked);drawStudio();});
  }
  const gm=e.target.closest('[data-gm]');
  if(gm)return change(`Port ${gm.dataset.gm} ${gm.checked?'is a General MIDI device':'is not General MIDI'}.`,
    ()=>{setPortGM(state.song,gm.dataset.gm,gm.checked);drawStudio();});
  const out=e.target.closest('[data-port-out]');
  if(out)return change(`Port ${out.dataset.portOut} ${out.value?`\u2192 ${out.value}`:'unassigned'}.`,
    ()=>{setPortOutput(state.song,out.dataset.portOut,out.value);bindPorts();drawStudio();drawSync();});
});
$('studioChannels').addEventListener('change',e=>{
  const field=e.target.closest('[data-label]');
  if(!field)return;
  const [port,channel]=field.dataset.label.split(':');
  change(`${port}${Number(channel)+1} named.`,
    ()=>{setChannelLabel(state.song,port,Number(channel),field.value);});
  drawStudio();
});
$('studioChannels').addEventListener('click',e=>{
  const keep=e.target.closest('[data-keep]');
  if(keep){
    const [port,channel]=keep.dataset.keep.split(':');
    change(`${port}${Number(channel)+1} is mapped.`,
      ()=>{setChannelLabel(state.song,port,Number(channel),channelLabel(state.song,port,Number(channel)));});
    return drawStudio();
  }
  const button=e.target.closest('[data-prog]');
  if(!button)return;
  const [port,channel]=button.dataset.prog.split(':');
  openSoundPicker({port,channel:Number(channel)});
});
function askGhostCopy(track){
  const source=ghostSource(state.song,track);
  if(!source)return;
  const from=patternOf(state.song,track.ghostOf.patternId);
  $('ghostCopyText').textContent=
    `Track ${pad(track.id)} is a ghost of P${pad(from.number)} / ${pad(source.id)} and holds no events of its own.`;
  $('ghostCopyDetail').innerHTML=[
    `${source.events.length} notes${source.controls?.length?` and ${source.controls.length} other events`:''} are copied in, and the link to the source is dropped.`,
    'The track keeps its own settings, and takes LOOP and QUANTIZE from the source.',
    'Later edits to the source will no longer reach this track.',
  ].map(line=>`<li>${esc(line)}</li>`).join('');
  $('ghostCopyDialog').showModal();
}
const closeGhostCopy=()=>$('ghostCopyDialog').close();
$('ghostCopyCancel').onclick=closeGhostCopy;
$('ghostCopyNo').onclick=closeGhostCopy;
$('ghostCopyYes').onclick=()=>{
  closeGhostCopy();
  change('Ghost made into a real track.',
    ()=>{materialiseGhost(state.song,currentPattern(),currentTrack().id);});
};

// ---- MIDI in, thru and recording ------------------------------------------
// These belong to the room rather than to the song, so the browser keeps them.
const prefs={editorSplit:null,levelsWide:null,timeline:false,timelineZoom:12,input:ALL_INPUTS,thru:true,countIn:1,clickRec:true,clickPlay:false,click:'speaker',clickPort:'A',
  clickChannel:9,clickNote:76,overdub:true,punchOverdub:false,push:true,clockOut:'',clockIn:'',clockDelay:0,skip:[],liveRules:'',sysex:false,chord:false};
try{Object.assign(prefs,JSON.parse(localStorage.getItem('recreator.recording')||'{}'));}catch{/* no storage: defaults */}
function savePrefs(){try{localStorage.setItem('recreator.recording',JSON.stringify(prefs));}catch{/* kept until the page closes */}}

const midiIn=new MidiIn();
let hearing=[];                 // names of the inputs that are open
const busyCables=()=>new Set([...midiOut.devices(),...(syncOut.device?[syncOut.device]:[])].map(d=>d.name));
// Another reCreator tab may be playing into a cable. Heard as a keyboard, that
// music would sound a second time here, so ALL INPUTS leaves such a cable out.
// Every tab tells the others which cables it plays into.
const tabs=typeof BroadcastChannel==='function'?new BroadcastChannel('recreator.cables'):null;
const tabId=Math.random().toString(36).slice(2),otherTabs=new Map();
let toldCables='[]';
const tellCables=()=>tabs?.postMessage({id:tabId,cables:[...busyCables()]});
const otherCables=()=>new Set([...otherTabs.values()].flat());
if(tabs){
  tabs.onmessage=({data})=>{
    if(!data||data.id===tabId)return;
    if(data.ask)return tellCables();
    otherTabs.set(data.id,data.cables);
    bindInput();
  };
  tabs.postMessage({id:tabId,ask:true});
  window.addEventListener('pagehide',()=>tabs.postMessage({id:tabId,cables:[]}));
  window.addEventListener('pageshow',e=>{if(e.persisted){tellCables();tabs.postMessage({id:tabId,ask:true});}});
}
function bindInput(){
  bindSync();
  const cables=JSON.stringify([...busyCables()]);
  if(cables!==toldCables){toldCables=cables;tellCables();}
  const busy=busyCables();
  if(prefs.input===ALL_INPUTS)for(const name of otherCables())busy.add(name);
  hearing=midiIn.listen(midiOut.access,prefs.input,busy);
  if($('studioDialog').open)drawRecordSetup();
}
// ---- SYNC, chapter 26 of the manual ---------------------------------------
// Which cable is the clock's belongs to the room, like the other MIDI choices.
midiOut.wantsSysex=prefs.sysex;
const syncOut=new SyncOut(),syncIn=new SyncIn();
engine.sync=syncOut;
const following=()=>Boolean(syncIn.input);
const clockText=()=>`Following the clock from ${syncIn.input.name}. Press start there.`;
function bindSync(){
  const by=(kind,name)=>name?Array.from(midiOut.access?.[kind]?.values()||[]).find(p=>p.name===name&&p.state!=='disconnected')||null:null;
  // A clock sent into the cable that is listened to would come straight back.
  const busy=busyCables();if(prefs.clockOut)busy.add(prefs.clockOut);
  syncOut.delay=prefs.clockDelay;syncOut.connect(by('outputs',prefs.clockOut));
  syncIn.connect(busy.has(prefs.clockIn)?null:by('inputs',prefs.clockIn));
  if(!following())engine.follow(null);
  $('syncMode').textContent=following()?'MIDI':'INTERNAL';
  $('syncMode').title=following()?clockText():syncOut.device?`START and STOP also go to ${syncOut.device.name}`:'';
}
const playedInto=name=>{const ports=PORTS.filter(p=>portOutput(state.song,p)===name);return ports.length?` (port ${ports.join(', ')})`:'';};
function drawSync(){
  const busy=busyCables(),names=(kind,chosen)=>[...new Set([...midiOut[kind]().map(d=>d.name),...(chosen?[chosen]:[])])];
  if(prefs.clockOut)busy.add(prefs.clockOut);
  $('clockOut').innerHTML='<option value="">\u2014 nothing</option>'+names('list',prefs.clockOut).map(n=>`<option value="${esc(n)}"${n===prefs.clockIn?' disabled':''}>${esc(n)}${n===prefs.clockIn?' (followed)':playedInto(n)}</option>`).join('');
  $('clockIn').innerHTML='<option value="">\u2014 nothing, INTERNAL</option>'+names('inputs',prefs.clockIn).map(n=>
    `<option value="${esc(n)}"${busy.has(n)?' disabled':''}>${esc(n)}${busy.has(n)?' (used for output)':''}</option>`).join('');
  $('clockOut').value=prefs.clockOut;$('clockIn').value=prefs.clockIn;$('clockDelay').value=prefs.clockDelay;
  $('clockNote').textContent=[
    prefs.clockOut&&(syncOut.device?`START, STOP, the position and the tempo go to ${prefs.clockOut}.`:`${prefs.clockOut} is not connected.`),
    prefs.clockIn&&(following()?clockText():busy.has(prefs.clockIn)?`${prefs.clockIn} is used for output, so its clock is not followed.`:`${prefs.clockIn} is not connected.`),
  ].filter(Boolean).join(' ');
}
$('studioSync').addEventListener('change',e=>{
  if(e.target.id==='clockOut')prefs.clockOut=e.target.value;
  else if(e.target.id==='clockIn'){prefs.clockIn=e.target.value;if(engine.playing)engine.pause();}
  else if(e.target.id==='clockDelay')prefs.clockDelay=clamp(Math.round(Number(e.target.value.replace('\u2212','-')))||0,-100,500);
  savePrefs();bindSync();drawSync();drawStudio();
});
syncIn.onplace=tick=>{if(!rec&&!engine.playing)engine.seek(tick);};
syncIn.onstop=()=>{if(!engine.playing)return;engine.pause();message(`Stopped by ${syncIn.input?.name||'the clock'}.`);};
syncIn.ontime=(zero,perTick,bpm)=>engine.follow(zero,perTick,bpm);
syncIn.onstart=async(tick,ms,bpm)=>{
  if(state.starting||$('timingDialog').open)return;
  const again=state.armed||state.autodrop;
  if(engine.playing&&!rec){engine.startAt=ms;engine.seek(tick);return;}
  if(rec)return;
  engine.follow(null);engine.outside=bpm||engine.outside||bpmAt(state.song,tick);
  engine.startAt=ms;engine.position=tick;
  if(again){const clear=state.armed==='clear';return record({clear,countIn:false,from:tick});}
  played.length=0;midiOut.startOver();state.starting=true;
  try{await engine.play(state.song,playbackOptions());message(`Started by ${syncIn.input?.name}.`);}
  catch(e){message(e.message);}finally{state.starting=false;renderTransport();}
};
// The browser remembers a yes to MIDI, and then the cables are there from the start.
navigator.permissions?.query?.({name:'midi'}).then(p=>p.state==='granted'?connectCables():null).catch(()=>{/* asked for below */});
// A song that names its cables needs them. Some browsers forget the yes for a page
// opened from a file, so opening such a song, or starting it, asks again. Once only:
// after a no it is MIDI STUDIO that asks.
let cablesAsked=null;
function connectCables(){
  return cablesAsked||=midiOut.request().then(list=>{studioDevices=list;bindPorts();if($('studioDialog').open)drawStudio();});
}
async function connectSong(){
  if(midiOut.access||cablesAsked||!MidiOut.supported()||!PORTS.some(p=>portOutput(state.song,p)))return;
  try{await connectCables();}catch(error){message(`${error.message} The built-in synth plays until MIDI STUDIO connects the ports.`);}
}

// Thru follows the selected track, with everything the track does on playback.
// A key keeps the ending it began with, so changing track never leaves it hanging.
const ringing=new Map();
function liveNote(track,pitch,velocity){
  if(!track||!inZone(track,pitch))return null;
  const to=soundPlace(track,clamp(pitch+(track.transpose||0),0,127));
  return {pitch:to.pitch,
    velocity:compressVelocity(velocity,trackCompress(track),track.velocityOffset||0),
    port:to.port,channel:to.channel,instrument:channelSound(state.song,to),
    program:channelProgram(state.song,to.port,to.channel),sendProgram:sendsProgram(state.song,to)};
}
// The selected track, and the ghosts of it in this pattern: layers, splits and echoes
// that sound as you play, just as they will when it plays back.
function liveTracks(){
  const track=currentTrack();if(!track)return [];
  const muted=activeMutes(),ghosts=currentPattern().tracks.filter(t=>t!==track&&ghostSource(state.song,t)===track&&!muted.includes(t.id)&&!trackHidden(t));
  return [{track,delay:0},...ghosts.map(t=>({track:t,delay:Math.max(0,trackDelay(t))*60000/engine.bpm/PPQ}))];
}
// MIDI STUDIO can leave out kinds of event, and send the rest through a rule set.
const SKIP_KINDS=[['note','Notes'],['control','Controllers'],['bend','Pitch bend'],['pressure','Channel pressure'],['keypressure','Key pressure'],['program','Program changes']];
const liveSets=()=>[...READY.map(r=>({id:`ready:${r.name}`,...r})),...savedTransforms().map(r=>({id:`own:${r.name}`,...r}))].map(r=>({...r,through:liveTransform(r.spec)})).filter(r=>r.through);
let liveRules=null;
const useLiveRules=()=>{liveRules=prefs.liveRules?liveSets().find(r=>r.id===prefs.liveRules)?.through||null:null;};
const changedKeys=new Map();   // key down -> the pitches it became
midiIn.onnote=e=>{
  if($('timingDialog').open)return;
  // The piano on the screen shows what is where, so it plays just that.
  if(e.screen)return playedNote(e);
  if(!e.on){
    const became=changedKeys.get(e.key);changedKeys.delete(e.key);
    became?.forEach((pitch,i)=>playedNote({...e,key:`${e.key}#${i}`,pitch}));return;}
  if(prefs.skip.includes('note'))return;
  const notes=[];
  for(const x of liveRules?liveRules({id:'',tick:0,length:1,pitch:e.pitch,velocity:e.velocity}):[e]){
    if(x.type)playedControl({...x,at:e.at});else{playedNote({...e,key:`${e.key}#${notes.length}`,pitch:x.pitch,velocity:x.velocity});notes.push(x.pitch);}
  }
  changedKeys.set(e.key,notes);
};
midiIn.oncontrol=e=>{
  if($('timingDialog').open||prefs.skip.includes(e.type))return;
  for(const x of liveRules?liveRules({id:'',tick:0,type:e.type,data1:e.data1,data2:e.data2}):[e])if(x.type)playedControl({type:x.type,data1:x.data1,data2:x.data2,at:e.at});
};
midiIn.onsysex=e=>{
  if(!rec||$('timingDialog').open||isHousekeeping(e.data))return;
  rec.recorder.control(engine.tickAt(e.at)-rec.offset,{type:'sysex',data:e.data});
  message(`SysEx received: ${sysexInfo(e.data)}.`);
};
function endRinging(key){const end=ringing.get(key);ringing.delete(key);if(end)end();}
function endAllRinging(){for(const key of [...ringing.keys()])endRinging(key);heldKeys.clear();markKey();}
// What is held down now lights up on the piano and as a column in the matrix, whether it
// comes from a MIDI keyboard, KEYS or the mouse.
const heldKeys=new Map();
function playedNote(e){
  endRinging(e.key);
  if(stepping&&!engine.playing)stepNote(e);
  if(e.on)heldKeys.set(e.key,e.pitch);else heldKeys.delete(e.key);
  markKey();
  const notes=e.on&&(prefs.thru||e.screen)?liveTracks().map(({track,delay})=>({note:liveNote(track,e.pitch,e.velocity),delay})).filter(x=>x.note):[];
  if(notes.length){
    const ends=notes.map(({note,delay})=>engine.live(note,delay)),silent=engine.sink?[...new Set(notes.map(x=>x.note.port))].filter(p=>!portConnected(p)):[];
    ringing.set(e.key,()=>{for(const end of ends)end();});
    if(silent.length)message(silentText(silent));
  }
  if(!engine.playing)return;
  const at=engine.tickAt(e.at);
  if(rec){
    if(e.on)rec.recorder.noteOn(e.key,at-rec.offset,e.pitch,e.velocity);
    else rec.recorder.noteOff(e.key,at-rec.offset);
  }else rememberNote(e,at);
}
function playedControl(e){
  // Each channel hears it once, however many layers it has.
  if(prefs.thru)for(const [,{track,delay}] of new Map(liveTracks().reverse().map(x=>[channelKey(x.track.port,x.track.channel),x])))
    engine.control({...e,port:track.port||'A',channel:track.channel},engine.now()+delay/1000);
  if(!engine.playing)return;
  const at=engine.tickAt(e.at);
  if(rec)rec.recorder.control(at-rec.offset,e);
  else if(at>=0)played.push({tick:Math.round(engine.fold(at)),type:e.type,data1:e.data1,data2:e.data2});
}

// Whatever is played while the song runs is remembered until the next START, so
// that a good idea is not lost because RECORD was off.
const played=[],playing=new Map();
function rememberNote(e,at){
  const begun=playing.get(e.key);
  if(begun){playing.delete(e.key);begun.note.length=Math.max(1,Math.round(at-begun.at));}
  if(!e.on)return;
  const note={tick:Math.round(engine.fold(at)),length:PPQ/4,pitch:e.pitch,velocity:e.velocity};
  played.push(note);playing.set(e.key,{note,at});
}
function keepPlayed(){
  if(rec)return message('This is being recorded already.');
  const place=recordPlace();if(place.error)return message(place.error);
  const mine=played.map(p=>{const tick=p.tick-place.offset;return {...p,tick:tick<0&&tick>=-PUSH?0:tick};}).filter(p=>p.tick>=0);
  if(!mine.length)return message('Nothing played since the song started to keep.');
  const notes=mine.filter(p=>!p.type),others=mine.filter(p=>p.type);
  change(`${counted(notes.length)} kept in track ${pad(state.trackId)}.`,()=>{
    const track=currentTrack();
    track.events=[...track.events,...notes.map(n=>({...n,id:uid('note')}))].sort((a,b)=>a.tick-b.tick);
    track.controls=[...(track.controls||[]),...others.map(c=>({...c,id:uid('event')}))].sort((a,b)=>a.tick-b.tick);
    if(!track.name)initName(track);
  });
  played.length=0;playing.clear();
}
const counted=n=>`${n} note${n===1?'':'s'}`;
const initName=track=>{track.name=`Track ${pad(track.id)}`;};

// Where a recording into the selected track would go: the pattern's place in what
// is playing, or the reason there is none.
function recordPlace(){
  const track=currentTrack(),pattern=currentPattern();
  if(pattern.number===0)return {error:'Pattern 00 is the stop marker and holds no music.'};
  if(ghostSource(state.song,track))return {error:`Track ${pad(track.id)} is a ghost. EDIT makes it a real track you can record into.`};
  if(state.scope==='pattern')return {offset:0};
  const entry=currentEntry();
  if(entry?.patternId!==state.patternId)
    return {error:`Pattern ${pad(pattern.number)} is not the selected Arrange entry. Select an entry that uses it, or switch to PATTERN above the locators.`};
  return {offset:entry.start};
}
const recTrack=()=>trackOf(patternOf(state.song,rec.patternId),rec.trackId);
const recNow=()=>engine.tickAt(performance.now())-rec.offset;
function openRecording({clear=false,window=null,offset}){
  const track=currentTrack();
  if(engine.loop&&state.rightLocator===undefined)state.rightLocator=engine.cycleEnd;
  const left=state.leftLocator??0;
  const begin=window&&engine.loop?left-window.lead:left;
  const punch=state.punch&&!clear;
  rec={patternId:state.patternId,trackId:track.id,offset,before:snapshot(),window,total:0,early:0,
    cycleStart:engine.loop?begin:undefined,last:0,draw:false,drawn:0,
    options:{punch,push:prefs.push,overdub:punch?prefs.punchOverdub:prefs.overdub,
      cycle:engine.loop?{start:begin-offset,end:state.rightLocator-offset}:null,
      window:window?{from:window.from-offset,to:window.to-offset}:null}};
  rec.recorder=new Recorder({...rec.options,clear,events:track.events,controls:track.controls||[]});
}
// Write the take into the track, as far as it has come.
function commitTake(at=recNow()){
  const track=recTrack();if(!track)return;
  const {events,controls}=rec.recorder.contents(at);
  track.events=events;track.controls=controls;
  rec.recorder.changed=false;rec.signature=trackSignature(track);rec.draw=true;
}
const trackSignature=track=>JSON.stringify([track.events,track.controls||[]]);
// The manual, 7-2: a click on MUTE while recording becomes an event in the track that is
// recorded. Outside the stretch that is recorded, it is a mute like any other.
function recordMute(id,on){
  const at=recNow();
  if(!rec.recorder.control(at,{type:'mute',data1:id,data2:on?1:0}))return false;
  commitTake(at);engine.refresh(state.song,playbackOptions());renderMuteStrip();
  message(`${on?'MUTE':'DEMUTE'} track ${id} recorded in track ${pad(rec.trackId)}.`);return true;
}
// A new BPM while recording is a tempo change where the song is. Turning on goes on: what
// the same turn wrote a moment ago stays, and what stood in its way goes.
function recordTempo(bpm){
  const tick=Math.round(engine.getPosition()),now=performance.now(),turn=rec.tempo,window=rec.options.window;
  if(state.scope!=='arrange'||engine.outside!==null||tick<Math.max(0,songStart(state.song))||tick<(engine.loop?engine.cycleStart:rec.recorder.origin+rec.offset)||
    window&&(tick-rec.offset<window.from||tick-rec.offset>=window.to))return false;
  const from=turn&&now-turn.time<1000&&tick>=turn.tick?turn.tick:null;
  rec.tempos=(rec.tempos||0)+1;rec.tempo={tick,time:now};
  change(`Tempo ${bpmText(bpm)} recorded at ${barName(tick)}.`,()=>{
    if(from!==null)for(const t of [...(state.song.tempos||[])])if(t.tick>from&&t.tick<tick)removeTempo(state.song,t.tick);
    setTempo(state.song,tick,bpm,false);
  });
  return true;
}
// The layers of what was recorded last in each track, for as long as they are in it.
const layersMade=new Map();
const trackKey=(patternId,trackId)=>`${patternId}/${trackId}`;
function layersIn(track=currentTrack()){
  const there=new Set([...track.events,...(track.controls||[])].map(e=>e.id));
  return (layersMade.get(trackKey(state.patternId,track.id))||[]).map(l=>({...l,ids:l.ids.filter(id=>there.has(id))})).filter(l=>l.ids.length);
}
// Right-click on a track while going round: any layer can go, not only the latest.
function layerRows(){
  if(!engine.loop)return [];
  return [[`RECORDING TRACK ${pad(rec.trackId)}`],...rec.recorder.layers().map(({pass,ids})=>
    [`Take away layer ${pass+1}`,`${ids.length} event${ids.length===1?'':'s'}`,'',()=>{
      if(!rec)return;
      rec.recorder.removeLayer(pass);commitTake();engine.refresh(state.song,playbackOptions());render();
      message(`Layer ${pass+1} is gone.`);
    }])];
}
function layersToTracks(){
  const layers=layersIn(),from=state.trackId;let made;
  change('Layers on their own tracks.',()=>{made=splitLayers(state.song,currentPattern(),from,layers);});
  if(made)message(`Layer ${layers[0].pass+1} stays in track ${pad(from)}. The others are in ${made.map(n=>pad(n)).join(', ')}.`);
}
// An edit made by hand while recording becomes what the recording builds on.
function followEdit(){
  const track=recTrack();
  if(!track)return finishRecording();
  if(trackSignature(track)===rec.signature)return;
  rec.total+=rec.recorder.count;rec.recorder.rebase({events:track.events,controls:track.controls||[]});
  rec.signature=trackSignature(track);
}
async function record({clear=true,countIn=true,from=null}={}){
  if(state.starting)return;
  const place=recordPlace();if(place.error)return message(place.error);
  if(engine.playing)engine.pause();
  const bar=barTicks(state.song),lead=countIn?prefs.countIn*bar:0;
  const left=state.leftLocator??0,right=state.rightLocator??engine.timeline.end;
  const start=engine.loop?left:from??startPosition();
  if(state.autodrop&&!engine.loop&&start>=right)return message('AUTODROP: the right locator is before this position.');
  // RECORD goes in at once and AUTODROP takes it out; START waits for LEFT.
  const window=state.autodrop?{from:clear?start:left,to:right,lead}:null;
  state.starting=true;state.armed=false;played.length=0;midiOut.startOver();playing.clear();renderTransport();
  try{
    await engine.unlock().catch(error=>{if(!engine.sink)throw error;});
    openRecording({clear,window,offset:place.offset});
    rec.recorder.dropIn(start-place.offset);
    commitTake(start-place.offset);
    engine.preroll=lead?start-lead:null;engine.position=start-lead;
    await engine.play(state.song,playbackOptions());
    rec.draw=true;
    message(window&&!clear?'AUTODROP is waiting for the left locator.':`Recording track ${pad(state.trackId)}.${lead?' Counting in.':''}${state.keys||hearing.length?'':' Play on the keys under the matrix, or turn on KEYS.'}`);
  }catch(error){
    if(rec){Object.assign(state,rec.before);rec=null;}
    engine.preroll=null;message(error.message);
  }finally{state.starting=false;render();}
}
function dropIn(){
  const place=recordPlace();if(place.error)return message(place.error);
  if(!rec)openRecording({offset:place.offset});
  const at=recNow();rec.recorder.dropIn(at);
  commitTake(at);engine.refresh(state.song,playbackOptions());
  renderTransport();message(state.punch?`PUNCH: replacing track ${pad(state.trackId)}.`:`Recording into track ${pad(state.trackId)}.`);
}
function dropOut(){
  // Going round, the recording stays open for the next DROP.
  if(!engine.loop){finishRecording();return;}
  const at=recNow();rec.recorder.dropOut(at);
  commitTake(at);engine.refresh(state.song,playbackOptions());
  renderTransport();message('Out of record. DROP goes in again.');
}
function takeResult(){
  const r=rec.recorder,track=recTrack();
  if(!track)return;
  // RECORD on a track and nothing played: the track is given back.
  if(!r.count&&r.clear){r.clear=false;r.changed=true;}
  commitTake();
  if(r.count||r.erased.length||rec.tempos)rec.touched=true;
  if(engine.loop)layersMade.set(trackKey(rec.patternId,rec.trackId),r.layers());
  if(r.count&&!track.name)initName(track);
  rec.total+=r.count;rec.early+=r.early;
}
function finishRecording(){
  if(!rec)return;
  rec.recorder.finish(recNow());takeResult();
  const done=rec,wasPreroll=done.cycleStart!==undefined&&done.window;
  rec=null;engine.preroll=null;
  if(done.touched||done.total){past.push({before:done.before,label:`Recording in track ${pad(done.trackId)}.`});if(past.length>80)past.shift();future.length=0;}
  if(engine.playing&&wasPreroll)engine.setSong(state.song,playbackOptions());
  else engine.refresh(state.song,playbackOptions());
  const early=done.early?` ${counted(done.early)} played before the start ${done.early===1?'was':'were'} left out.`:'';
  const parts=[[done.total,'event'],[done.tempos,'tempo change']].filter(([n])=>n).map(([n,what])=>`${n} ${what}${n===1?'':'s'}`);
  const text=parts.length?`${parts.join(' and ')} recorded. UNDO takes ${done.total+(done.tempos||0)===1?'it':'them'} back.`
    :done.touched?'The stretch was cleared. UNDO brings it back.':'Nothing was played, so the track is as it was.';
  // This can run in the middle of a stop or an edit, so the page is drawn after it.
  queueMicrotask(()=>{render();message(text+early);});
}
// Choosing another track while recording goes on recording there.
function moveRecording(){
  if(rec.trackId===state.trackId&&rec.patternId===state.patternId)return;
  if(!rec.recorder.capturing||recordPlace().error)return finishRecording();
  const at=recNow();
  rec.recorder.finish(at);takeResult();
  rec.trackId=state.trackId;
  const track=currentTrack();
  rec.recorder=new Recorder({...rec.options,events:track.events,controls:track.controls||[]});
  rec.recorder.dropIn(at);commitTake(at);
  engine.refresh(state.song,playbackOptions());
  message(`Now recording track ${pad(state.trackId)}, added to what is there.`);
}
function undoTake(back){
  if(!back)return message('REDO is not available while recording.');
  if(!rec.recorder.undoLayer())return message('Nothing recorded yet to undo.');
  commitTake();engine.refresh(state.song,playbackOptions());render();
  message(engine.loop?'The latest layer is gone.':'What you recorded is gone. Still recording.');
}
// Runs with every look-ahead, also while the window is covered.
engine.onpass=()=>{
  if(!rec||state.starting)return;
  const at=recNow();
  if(rec.window&&!engine.loop&&at>=rec.options.window.to+PUSH){finishRecording();return;}
  // Which time round this is, so it is clear what UNDO would take away.
  const r=rec.recorder,layer=r.passOf(at)+1;
  if(r.capturing&&!rec.window&&at>=r.origin&&rec.layer!==layer){
    rec.layer=layer;message(`Recording track ${pad(rec.trackId)}${engine.loop?`, layer ${layer}`:''}.`);
  }
  const now=performance.now();
  if(!rec.recorder.changed||now-rec.last<150)return;
  rec.last=now;commitTake(at);
  // Going round, what was just played has to be there the next time.
  if(engine.loop)engine.refresh(state.song,playbackOptions());
};
engine.metronome=(accent,at)=>{
  if(!(rec?(rec.recorder.capturing?prefs.clickRec:prefs.clickPlay):prefs.clickPlay))return;
  if(prefs.click==='midi'&&engine.sink)
    engine.sink.play({port:prefs.clickPort,channel:prefs.clickChannel,pitch:prefs.clickNote,velocity:accent?115:80,sendProgram:false},at*1000,40);
  else engine.tock(accent,at);
};
// The keys under the matrix are always there to play on while the matrix shows.
const pianoShown=()=>state.editor&&Boolean(matrixSpec)&&!$('keyboard').closest('[hidden]');
async function recordKey(clear){
  if(rec?.recorder.capturing)return dropOut();
  if(!midiOut.access&&!state.keys&&MidiOut.supported()){
    try{await midiOut.request();studioDevices=midiOut.list();bindPorts();bindInput();}catch{/* said below */}
  }
  if(!state.keys&&!hearing.length&&!pianoShown()&&$('mixer').hidden){
    openStudio().then(()=>$('recInput').focus());
    return message('No MIDI input. Choose one here, or turn on KEYS in the Event Editor to play on the computer keyboard.');
  }
  if(!state.keys&&!hearing.length&&$('mixer').hidden)$('keyboard').scrollIntoView({block:'nearest'});
  // Following a clock, the recording begins when that clock does.
  if(following()&&!engine.playing){
    state.armed=state.armed?false:clear?'clear':true;renderTransport();
    return message(state.armed?`Ready to record track ${pad(state.trackId)}. It begins with the clock from ${syncIn.input.name}.`:'Out of record.');
  }
  return record({clear});
}
$('record').onclick=()=>recordKey(true);
$('record').oncontextmenu=e=>{e.preventDefault();recordKey(false);};
$('drop').onclick=()=>{
  if(rec?.recorder.capturing)return dropOut();
  if(engine.playing)return dropIn();
  state.armed=!state.armed;renderTransport();
  message(state.armed?'Ready to record. Play begins, without a count-in.':'Out of record.');
};
$('punch').onclick=()=>{
  if(rec)return message('Stop first, then change PUNCH.');
  state.punch=!state.punch;renderTransport();
  // An empty track has nothing to protect, so PUNCH goes straight in.
  if(state.punch&&engine.playing&&!trackHasEvents(currentTrack()))return dropIn();
  message(state.punch?'PUNCH: DROP and AUTODROP now replace what is there.':'PUNCH is off. DROP and AUTODROP add to what is there.');
};
// What going round does to what was played the time before, for RECORD and for PUNCH.
for(const [id,key,name] of [['cycle','overdub','RECORD'],['punch','punchOverdub','PUNCH']])rightClick($(id),()=>{
  const row=(value,text,note)=>[`${prefs[key]===value?'\u2713':'\u2007'} ${text}`,note,'',()=>{
    prefs[key]=value;savePrefs();message(`${name} in CYCLE: ${value?'each time round is added':'each time round replaces the one before'}.`);}];
  return [[`${name} IN CYCLE`],row(true,'Add each time round','layers'),row(false,'Replace','the last time round stays')];
});
$('autodrop').onclick=()=>{
  if(rec)return message('Stop first, then change AUTODROP.');
  state.autodrop=!state.autodrop;renderTransport();
  message(state.autodrop?'AUTODROP: play records between the locators.':'AUTODROP is off.');
};
$('keepPlayed').onclick=keepPlayed;
$('midiThru').onclick=()=>{prefs.thru=!prefs.thru;savePrefs();if(!prefs.thru)endAllRinging();renderTransport();
  message(prefs.thru?'MIDI THRU: what you play sounds on the selected track.':'MIDI THRU is off.');};
function renderRecord(){
  const on=Boolean(rec?.recorder.capturing);
  const show=(id,pressed)=>$(id).setAttribute('aria-pressed',String(Boolean(pressed)));
  show('record',on);$('record').classList.toggle('recording',on);$('record').classList.toggle('armed',Boolean(state.armed));
  show('drop',on||state.armed);show('punch',state.punch);show('autodrop',state.autodrop);
  show('midiThru',prefs.thru);show('keysPiano',state.keys);show('stepInput',stepping);
}
function drawRecordSetup(){
  const busy=busyCables(),others=otherCables(),names=[...new Set(midiOut.inputs().map(i=>i.name))];
  if(prefs.input!==ALL_INPUTS&&!names.includes(prefs.input))names.push(prefs.input);
  $('recInput').innerHTML=`<option value="${ALL_INPUTS}">All inputs</option>`+names.map(name=>
    `<option value="${esc(name)}"${busy.has(name)?' disabled':''}>${esc(name)}${busy.has(name)?' (used for output)':others.has(name)?' (another reCreator tab plays into it)':''}</option>`).join('');
  $('recInput').value=prefs.input;
  $('recInputNote').textContent=hearing.length?`Listening to ${hearing.join(', ')}. What you play goes to the selected track\u2019s port and channel.`
    :!midiOut.access?'MIDI is not connected yet.'
    :'No free MIDI input. A cable that reCreator plays into cannot also be an input. KEYS plays from the computer keyboard instead.';
  const sets=liveSets(),option=r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`,own=sets.filter(r=>r.id.startsWith('own:'));
  $('recTransform').innerHTML='<option value="">Nothing</option>'+sets.filter(r=>!own.includes(r)).map(option).join('')+(own.length?`<optgroup label="Saved">${own.map(option).join('')}</optgroup>`:'');
  $('recTransform').value=sets.some(r=>r.id===prefs.liveRules)?prefs.liveRules:'';
  $('recSkip').innerHTML='<span>LEAVE OUT</span>'+SKIP_KINDS.map(([kind,name])=>`<label><input type="checkbox" data-skip="${kind}"${prefs.skip.includes(kind)?' checked':''}> ${name}</label>`).join('');
  $('recCountIn').value=prefs.countIn;$('recClick').value=prefs.click;
  $('recClickPort').innerHTML=PORTS.map(p=>`<option>${p}</option>`).join('');$('recClickPort').value=prefs.clickPort;
  $('recClickChannel').value=prefs.clickChannel+1;$('recClickNote').value=noteName(prefs.clickNote);
  for(const id of ['recClickPort','recClickChannel','recClickNote'])$(id).disabled=prefs.click!=='midi';
  for(const [id,key] of REC_TICKS)$(id).checked=prefs[key];
}
const REC_TICKS=[['recClickRec','clickRec'],['recClickPlay','clickPlay'],['recPush','push']];
$('studioRecording').addEventListener('change',e=>{
  const value=e.target.value,tick=REC_TICKS.find(([id])=>id===e.target.id);
  if(tick)prefs[tick[1]]=e.target.checked;
  else if(e.target.dataset.skip)prefs.skip=SKIP_KINDS.map(([kind])=>kind).filter(kind=>kind===e.target.dataset.skip?e.target.checked:prefs.skip.includes(kind));
  else if(e.target.id==='recTransform'){prefs.liveRules=value;endAllRinging();changedKeys.clear();useLiveRules();}
  else if(e.target.id==='recInput')prefs.input=value;
  else if(e.target.id==='recCountIn')prefs.countIn=clamp(Math.round(Number(value))||0,0,8);
  else if(e.target.id==='recClick')prefs.click=value;
  else if(e.target.id==='recClickPort')prefs.clickPort=value;
  else if(e.target.id==='recClickChannel')prefs.clickChannel=clamp(Math.round(Number(value))||1,1,16)-1;
  else if(e.target.id==='recClickNote')prefs.clickNote=noteNumber(value)??prefs.clickNote;
  savePrefs();bindInput();drawRecordSetup();
});
// STEP, the manual 9-14: with the music stopped, what is played goes in one step at a
// time. A step is one line of the grid, and a chord is one step: it is left when its last
// key comes up. `done` holds the steps taken, so that they can be taken back.
let stepping=null;
const stepText=()=>`Next at ${formatPosition(state.song,stepping.at,state.format)}.`;
const stepOn=(tick,steps=1)=>(Math.floor(tick/state.grid)+steps)*state.grid;
const freshSteps=at=>({track:state.trackId,pattern:state.patternId,at,held:new Set(),done:[],undone:[]});
function toggleStep(){
  if(stepping){stepping=null;render();return message('STEP is off.');}
  if(rec)return message('Stop recording first.');
  if(isGhost())return message(ghostText);
  if(engine.playing)engine.pause();
  if(!state.editor){state.editor=true;showEditor();}
  const from=[currentNote(),...currentTrack().events].find(n=>n&&selection.has(n.id));
  stepping=freshSteps(from?.tick??0);render();showStep();
  message(`STEP: play a note or a chord${state.keys||hearing.length?'':' on the keys under the matrix, or turn on KEYS'}. Tab is a rest, or makes held notes longer. Backspace takes back.`);
}
$('stepInput').onclick=toggleStep;
// Another track begins from its start. UNDO and DELETE take the place back with the notes.
function followSteps(){
  if(stepping.track!==state.trackId||stepping.pattern!==state.patternId)stepping=freshSteps(0);
  const there=step=>step.ids.some(id=>currentTrack().events.some(n=>n.id===id)),{done,undone}=stepping;
  while(done.length&&done.at(-1).ids.length&&!there(done.at(-1))){undone.push(done.pop());stepping.at=undone.at(-1).at;stepping.held.clear();}
  while(undone.length&&there(undone.at(-1))){done.push(undone.pop());stepping.at=done.at(-1).to;}
}
function stepTo(at){if(stepping){stepping=freshSteps(Math.max(0,at));drawStep();}}
function takeStep(ids,to){
  stepping.done.push({at:stepping.at,to,ids});stepping.undone=[];stepping.at=to;
}
function stepNote(e){
  followSteps();
  const {held,at}=stepping;
  if(!e.on){
    // The place moves on when the hand is off the keys.
    if(!held.delete(e.key)||held.size)return;
    const {ids,steps}=stepping.chord;takeStep(ids,stepOn(at,steps));drawStep();showStep();return;
  }
  if(isGhost())return message(ghostText);
  if(!held.size)stepping.chord={ids:[],steps:1};
  const chord=stepping.chord,joined=chord.ids.length>0,note={id:uid('note'),pitch:e.pitch,tick:at,length:justShort(stepOn(at,chord.steps)-at),velocity:e.velocity};
  held.add(e.key);
  change(`${noteName(e.pitch)} at ${formatPosition(state.song,at,state.format)}.`,()=>{
    const track=currentTrack();
    // The same key at the same place is played anew rather than doubled.
    track.events=[...track.events.filter(n=>n.tick!==at||n.pitch!==e.pitch),note].sort((a,b)=>a.tick-b.tick);
    chord.ids.push(note.id);if(!track.name)initName(track);
    state.noteId=note.id;selection=new Set(chord.ids);
  },joined,true);
  revealInMatrix(note.id);revealSelectedRow();
}
function stepRest(){
  followSteps();
  if(!stepping.held.size){takeStep([],stepOn(stepping.at));drawStep();showStep();return message(`Rest. ${stepText()}`);}
  const {chord,at}=stepping,length=justShort(stepOn(at,chord.steps+=1)-at);
  change(`Held for ${chord.steps} steps.`,()=>{for(const n of currentTrack().events)if(chord.ids.includes(n.id))n.length=length;},true,true);
}
function stepBack(){
  followSteps();
  if(stepping.held.size)return;
  const last=stepping.done.at(-1);
  if(!last)return message('No step to take back.');
  if(last.ids.length)change('Step taken back.',()=>{
    currentTrack().events=currentTrack().events.filter(n=>!last.ids.includes(n.id));selection=new Set();state.noteId=null;},false,true);
  else{stepping.done.pop();stepping.at=last.at;drawStep();message('Rest taken back.');}
  showStep();
}
// Where the next step goes, as a line across the matrix.
function drawStep(){
  const line=$('matrixStep');if(!line||!matrixSpec)return;
  if(stepping)followSteps();
  line.setAttribute('visibility',stepping?'visible':'hidden');
  if(stepping)for(const y of ['y1','y2'])line.setAttribute(y,String(stepping.at*matrixSpec.scale));
}
function showStep(){
  if(!stepping||!matrixSpec||state.lowerView==='hyper')return;
  const area=$('matrixScroll'),y=stepping.at*matrixSpec.scale;
  if(y<area.scrollTop||y>area.scrollTop+area.clientHeight-45)area.scrollTop=Math.max(0,y-area.clientHeight/2);
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,select,textarea,.ask-menu')||document.querySelector('dialog[open]'))return;
  const run=e.code==='KeyK'&&e.shiftKey?toggleStep:!stepping||engine.playing||e.shiftKey?null:e.key==='Tab'?stepRest:e.key==='Backspace'?stepBack:null;
  if(!run)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!e.repeat||run!==toggleStep)run();
},true);
// KEYS turns the letters into a piano. While it is on they are not shortcuts.
let keysBase=60;
$('keysPiano').onclick=()=>{
  state.keys=!state.keys;if(!state.keys)releaseKeys();renderTransport();
  message(state.keys?`KEYS: A is ${noteName(keysBase)}. The row above has the black keys, Z and X change octave.`:'KEYS is off. Letters are shortcuts again.');
};
const pressed=new Set();
const releaseKeys=()=>{for(const code of [...pressed])pianoKey(code,false,performance.now());};
function pianoKey(code,on,at){
  if(on)pressed.add(code);else pressed.delete(code);
  midiIn.onnote({on,key:`keys/${code}`,pitch:clamp(keysBase+pianoStep(code),0,127),velocity:100,at});
}
window.addEventListener('keydown',e=>{
  if(!state.keys||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,select,textarea')||document.querySelector('dialog[open]'))return;
  const octave=e.code==='KeyZ'?-12:e.code==='KeyX'?12:0;
  if(pianoStep(e.code)===null&&!octave)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.repeat)return;
  if(octave){keysBase=clamp(keysBase+octave,0,108);return message(`KEYS: A is ${noteName(keysBase)}.`);}
  pianoKey(e.code,true,e.timeStamp||performance.now());
},true);
window.addEventListener('keyup',e=>{if(pressed.has(e.code))pianoKey(e.code,false,e.timeStamp||performance.now());},true);
window.addEventListener('blur',releaseKeys);

let timingRun=null;
function fillTimingPorts(){
  const out=midiOut.list(),ins=midiOut.inputs();
  const fill=(select,ports)=>{select.innerHTML=ports.map(p=>
    `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')||'<option value="">none found</option>';};
  fill($('timingOut'),out);fill($('timingIn'),ins);
  // A loopback needs the same port on both sides, so pair by name rather than
  // guessing. A synth is output-only and echoes nothing back.
  const paired=out.find(o=>ins.some(i=>i.name===o.name));
  if(paired){
    $('timingOut').value=paired.id;
    $('timingIn').value=ins.find(i=>i.name===paired.name).id;
  }
  return {out:out.length,ins:ins.length,paired:paired?paired.name:null};
}
$('timingButton').onclick=async()=>{
  $('timingDialog').showModal();
  $('timingStatus').textContent='Requesting MIDI access\u2026';
  try{
    await midiOut.request();
    const found=fillTimingPorts();
    $('timingStatus').textContent=
      !found.out||!found.ins ? 'No MIDI ports found. A loopback driver such as loopMIDI provides one.'
      : found.paired ? `Using ${found.paired} on both sides. Press RUN.`
      : 'No port appears as both an output and an input. Pick a loopback port such as loopMIDI in both dropdowns; a synth is output-only and echoes nothing back.';
  }catch(error){$('timingStatus').textContent=error.message;}
};
$('closeTiming').onclick=()=>{if(timingRun)timingRun.stop();timingRun=null;$('timingDialog').close();};
$('timingStop').onclick=()=>{if(timingRun)timingRun.stop();timingRun=null;
  $('timingRun').disabled=false;$('timingStop').disabled=true;$('timingStatus').textContent='Stopped.';};
$('timingRun').onclick=async()=>{
  const output=midiOut.portFor($('timingOut').value,'outputs');
  const input=midiOut.portFor($('timingIn').value,'inputs');
  if(!output||!input){$('timingStatus').textContent='Pick an output and an input.';return;}
  if(output.name!==input.name){
    $('timingStatus').textContent=`Output is "${output.name}" and input is "${input.name}". `+
      'They must be the same loopback port, or nothing comes back to measure.';
    return;
  }
  $('timingRows').innerHTML='';$('timingHist').textContent='';
  $('timingRun').disabled=true;$('timingStop').disabled=false;
  timingRun=new TimingRun({
    output,input,
    clock:()=>performance.now(),   // the clock MIDI playback runs on
    onProgress:(sent,total,got)=>{$('timingStatus').textContent=`Running\u2026 ${room(sent,String(total).length)}/${total} sent, ${room(got,String(total).length)} received.`;},
    onDone:report,
  });
  timingRun.start({seconds:Number($('timingSecs').value)||30,
    interval:Number($('timingMs').value)||137,
    scheduled:$('timingMode').value==='scheduled'});
};
function report(s){
  timingRun=null;$('timingRun').disabled=false;$('timingStop').disabled=true;
  if(!s.ok){$('timingStatus').textContent=`Only ${s.received} of ${s.sent} notes came back. Is the input the same port as the output?`;return;}
  $('timingStatus').textContent=s.verdict.text;
  const rows=[['Notes sent',s.sent,''],
    ['Notes received',s.received,s.lost?`${s.lost} missing`:'none lost'],
    ['Mean offset',s.mean.toFixed(2)+' ms','loopback latency, not jitter'],
    ['Jitter, std dev',s.sd.toFixed(3)+' ms','the number that matters'],
    ['Jitter, 95th pct',s.p95.toFixed(3)+' ms',''],
    ['Jitter, worst',s.worst.toFixed(3)+' ms',''],
    ['Method',s.scheduled?'scheduled ahead':'sent immediately',`every ${s.interval} ms`]];
  if(!s.scheduled)rows.push(['Control should read',expectedControlSd().toFixed(2)+' ms','spread of a uniform pump delay']);
  if(s.locked)rows.push(['WARNING','invalid control',`${s.interval} ms divides into the pump, so the lateness is constant and cancels out. Use 137.`]);
  $('timingRows').innerHTML=rows.map(([a,b,c],i)=>
    `<tr class="${i===rows.length-1&&s.locked?'flag':''}"><td>${esc(a)}</td><td>${esc(String(b))}</td><td>${esc(c)}</td></tr>`).join('');
  const total=s.buckets.reduce((a,b)=>a+b,0)||1;
  $('timingHist').textContent=s.buckets.map((n,i)=>
    `${String(i).padStart(2)}\u2013${i+1} ms  ${'\u2588'.repeat(Math.round(n/total*46))} ${n}`).join('\n');
}
// The permission prompt must come from a gesture, so ask when the list is opened.
window.addEventListener('beforeunload',()=>{if(engine.playing)engine.pause();midiOut.leave();});
window.addEventListener('pagehide',()=>midiOut.allNotesOff());
$('soundGrid').addEventListener('click',e=>{
  const cell=e.target.closest('[data-program]');if(!cell)return;
  const program=Number(cell.dataset.program),target=soundTarget||currentTrack();
  soundTarget=null;
  $('soundDialog').close();
  change(`${target.port||'A'}${target.channel+1} set to ${programName(program)}.`,
    ()=>{setChannelProgram(state.song,target.port,target.channel,program);
      if($('studioDialog').open)drawStudio();});
});
$('ghostGrid').addEventListener('click',e=>{
  const cell=e.target.closest('[data-ghost]');if(!cell)return;
  const value=cell.dataset.ghost;
  $('ghostDialog').close();
  if(!value)return change('Ghost removed.',()=>{
    const track=currentTrack();delete track.ghostOf;
    if(/^\*GHOST /.test(track.name))track.name='';});
  const cut=value.lastIndexOf(':');
  const patternId=value.slice(0,cut),trackId=Number(value.slice(cut+1));
  if(!canGhost(state.song,currentTrack(),patternId,trackId))
    return message('A ghost cannot reference another ghost or itself.');
  change('Ghost source selected.',()=>{
    const track=currentTrack();
    track.ghostOf={patternId,trackId};
    const number=patternOf(state.song,patternId).number;
    if(!track.name||/^\*GHOST /.test(track.name))track.name=`*GHOST ${pad(number)}/${pad(trackId)}*`;
  });
});
const spanLabel=(entry,bars)=>nextInChain(state.song,entry)?`Entry spans ${counting(bars)}; later entries in this chain moved.`:`Entry ends after ${counting(bars)}.`;
const counting=bars=>`${bars} bar${bars===1?'':'s'}`;
$('patLength').onchange=e=>{
  const entry=currentEntry();if(!entry)return render();
  const bars=Math.round(Number(String(e.target.value).split(/[^0-9]+/).filter(Boolean)[0]));
  if(!(bars>=1&&bars<=256)){message('Length must be 1–256 bars.');return render();}
  change(spanLabel(entry,bars),
    ()=>setOccurrenceLength(state.song,entry.id,bars*barTicks(state.song)));
};
// Shift+scroll nudges the selected entry a bar at a time. Ctrl is left alone
// because browsers zoom with it.
$('arrangeGrid').addEventListener('wheel',e=>{
  const entry=currentEntry();if(!e.shiftKey||!entry)return;
  e.preventDefault();
  const step=(e.deltaY||e.deltaX)>0?1:-1;
  const bar=entryFrom(entry)/barTicks(state.song)+1+step;
  if(bar-1<MIN_START_BARS)return;
  change(`Entry moved to bar ${bar}.`,()=>{
    relocateEntry(state.song,entry.id,entry.chain,downbeatFor(entry,(bar-1)*barTicks(state.song)));state.entryId=entry.id;});
},{passive:false});
function applySignature(){
  const beats=Math.round(Number($('sigBeats').value)),unit=Math.round(Number($('sigUnit').value));
  try{
    change(`Time signature ${beats}/${unit}.`,()=>setSignature(state.song,beats,unit));
  }catch(err){message(err.message);render();}
}
$('sigBeats').onchange=applySignature;
$('sigUnit').onchange=applySignature;
$('format').onchange=e=>{state.format=Number(e.target.value);renderEvents();render();};
function parseLocator(text){
  const n=String(text).split(/[^0-9]+/).filter(Boolean).map(Number);
  if(!n.length)return null;
  return (n[0]-1)*barTicks(state.song)+((n[1]||1)-1)*beatTicks(state.song);
}
// Emptied, a locator in Pattern goes back to following the longest track.
function followAgain(field){
  if(state.scope!=='pattern'||field.value.trim()||rec)return false;
  const {[state.patternId]:gone,...kept}=state.patternLocators||{};state.patternLocators=kept;followPattern();
  engine.setCycleRange(state.leftLocator,state.rightLocator);field.blur();render();
  message('The locators follow the longest track of the pattern.');return true;
}
$('leftLocator').onchange=e=>{
  if(followAgain(e.target))return;
  const tick=parseLocator(e.target.value);
  if(tick===null||tick<0){message('Enter bar and beat, for example 5 1.');return render();}
  if(tick>=(state.rightLocator??engine.timeline.end)){message('LEFT must be before RIGHT.');return render();}
  state.leftLocator=tick;keepPatternLocators();engine.setCycleRange(tick,state.rightLocator);engine.seek(tick);render();
};
$('rightLocator').onchange=e=>{
  if(followAgain(e.target))return;
  const tick=parseLocator(e.target.value);
  if(tick===null||tick<=(state.leftLocator||0)){message('RIGHT must be after LEFT.');return render();}
  state.rightLocator=tick;keepPatternLocators();engine.setCycleRange(state.leftLocator??0,tick);render();
};
$('forward').onclick=()=>engine.seek(engine.getPosition()+barTicks(state.song));
$('undoTransport').onclick=()=>$('undo').click();
$('patternNumber').onchange=e=>{
  const number=Math.round(Number(e.target.value));
  if(!(number>=0&&number<=99)){message('Pattern 0-99.');return render();}
  const existing=state.song.patterns.find(p=>p.number===number);
  if(existing){selectPattern(existing.id);message(`Pattern ${pad(number)} selected.`);return;}
  change(`Pattern ${pad(number)} created.`,()=>{
    const made=ensurePattern(state.song,number);state.patternId=made.id;});
};
// Every pattern that holds something or stands in the arrangement, and the way to
// a new one. The number can still be typed, which also creates it.
function patternsInUse(){
  const placed=new Map();
  for(const e of state.song.arrangement)placed.set(e.patternId,(placed.get(e.patternId)||0)+1);
  return state.song.patterns
    .map(p=>({p,times:placed.get(p.id)||0,tracks:p.tracks.filter(t=>trackHasEvents(t)||t.ghostOf).length}))
    .filter(({p,times,tracks})=>times||tracks||p.name||p.id===state.patternId)
    .sort((a,b)=>a.p.number-b.p.number);
}
function freePatternNumber(){
  const used=new Set(patternsInUse().map(({p})=>p.number));
  for(let n=1;n<=99;n++)if(!used.has(n))return n;
  return null;
}
function drawPatternMenu(){
  const free=freePatternNumber();
  $('patternMenu').innerHTML=(free===null?'':`<button data-new-pattern="${free}"><b>+</b><span>New pattern ${pad(free)}</span></button>`)+
    patternsInUse().map(({p,times,tracks})=>
      `<button data-pattern="${p.id}" class="${p.id===state.patternId?'current':''}" aria-current="${p.id===state.patternId}"><b>${pad(p.number)}</b>`+
      `<span>${esc(p.name||(tracks?'\u2014':'empty'))}</span><small>${p.number===0?'stop':`${tracks} trk`}${times?` \u00b7 ${times}\u00d7`:''}</small></button>`).join('');
}
function showPatternMenu(open){
  $('patternMenu').hidden=!open;$('patternOpen').setAttribute('aria-expanded',String(open));
  if(!open)return;
  drawPatternMenu();
  const now=$('patternMenu').querySelector('.current');
  if(now){now.focus();now.scrollIntoView({block:'nearest'});}
}
$('patternOpen').onclick=()=>showPatternMenu($('patternMenu').hidden);
$('patternMenu').onclick=e=>{
  const made=e.target.closest('[data-new-pattern]'),row=e.target.closest('[data-pattern]');
  if(!made&&!row)return;
  showPatternMenu(false);$('patternOpen').focus();
  if(row){selectPattern(row.dataset.pattern);return message(`Pattern ${pad(currentPattern().number)} selected.`);}
  const number=Number(made.dataset.newPattern);
  change(`Pattern ${pad(number)} is new and empty.`,()=>{state.patternId=ensurePattern(state.song,number).id;});
};
$('patternMenu').addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();showPatternMenu(false);return $('patternOpen').focus();}
  const step={ArrowDown:1,ArrowUp:-1}[e.key];if(!step)return;
  e.preventDefault();
  const rows=[...$('patternMenu').querySelectorAll('button')];
  rows[clamp(rows.indexOf(document.activeElement)+step,0,rows.length-1)]?.focus();
});
document.addEventListener('pointerdown',e=>{
  if(!$('patternMenu').hidden&&!e.target.closest('#patternMenu,#patternOpen'))showPatternMenu(false);
},true);
$('trackNumber').onchange=e=>{
  const id=Math.round(Number(e.target.value));
  if(!(id>=1&&id<=16)){message('Track number must be 1–16.');return render();}
  selectTrack(id);
};
// Delete, Insert and the clipboard work on what was used last: the notes in the editor, an
// Arrange entry or a track. A button anywhere else, such as KEYS or START, changes nothing
// about that. A click in the matrix does not move the focus by itself, so a track that had
// it would still get the keys, and Delete on a note would clear the track.
const keyAreas=[$('eventWindow'),arrangePanel,$('trackList')];
const areaOf=target=>keyAreas.find(area=>area.contains(target));
let keysBelong=null;
document.addEventListener('pointerdown',e=>{
  const area=areaOf(e.target);if(!area)return;
  keysBelong=area;
  if(!area.contains(document.activeElement))document.activeElement?.blur?.();
},true);
document.addEventListener('focusin',e=>{keysBelong=areaOf(e.target)||keysBelong;},true);
const inArea=(area,target)=>(areaOf(target)||keysBelong)===area;
const inArrange=target=>inArea(arrangePanel,target);
const inEditor=target=>!$('eventWindow').hidden&&inArea($('eventWindow'),target);
document.addEventListener('keydown',e=>{
  if(e.target.closest?.('input,select,textarea')||e.target.isContentEditable)return;
  if(document.querySelector('dialog[open]'))return;
  if(inEditor(e.target)){
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='a'){e.preventDefault();return $('selectAll').click();}
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSelected();}
    else if(e.shiftKey&&e.key.toLowerCase()==='i'){e.preventDefault();$('insertMode').click();}
    else if(e.key==='o'||e.key==='O'){e.preventDefault();$('soloTrack').click();}
    else if(e.key==='h'||e.key==='H'){e.preventDefault();toggleHide();}
    else if(e.key==='j'||e.key==='J'){e.preventDefault();setLowerView(state.lowerView==='hyper'?'matrix':'hyper');}
    return;
  }
  if((e.key==='Delete'||e.key==='Insert')&&inArrange(e.target)){
    e.preventDefault();
    if(rec)return message('Stop recording first.');
    if(!currentEntry())return message('Select an Arrange entry first.');
    // As on the Atari, Insert puts the same entry on the next chain.
    return e.key==='Insert'?entryBeside():removeEntry();
  }
  const row=e.target.closest?.('[data-track]');
  if(e.key==='Enter'&&!e.shiftKey&&row&&!e.target.closest('button')){e.preventDefault();selectTrack(Number(row.dataset.track));return;}
  if(e.key==='h'||e.key==='H'){e.preventDefault();return toggleHide(row?Number(row.dataset.track):undefined);}
  if(e.key==='o'||e.key==='O'){e.preventDefault();return $('soloTrack').click();}
  if(e.key!=='Delete'&&e.key!=='Insert')return;
  const id=row?Number(row.dataset.track):state.trackId;
  if(e.key==='Delete'){
    e.preventDefault();
    if(pickedTracks().length>1&&pickedTracks().includes(id))return clearPicked();
    const track=trackOf(currentPattern(),id);
    if(!track||(!track.name&&!trackHasEvents(track)))return message(`Track ${pad(id)} is already empty.`);
    change(`Track ${pad(id)} cleared.`,()=>clearTrack(state.song,currentPattern(),id));
  }else if(e.key==='Insert'){
    e.preventDefault();
    const track=trackOf(currentPattern(),id);
    if(track&&(track.name||trackHasEvents(track)))return message(`Track ${pad(id)} is in use.`);
    change(`Track ${pad(id)} created.`,()=>{initTrack(currentPattern(),id);state.trackId=id;});
  }
});
function clearPicked(done='cleared.'){
  const ids=pickedTracks().filter(n=>!slotIsFree(trackOf(currentPattern(),n)));
  if(!ids.length)return message('They are already empty.');
  change(`${tracksText(ids)} ${done}`,()=>{for(const n of ids)clearTrack(state.song,currentPattern(),n);});
}
function clearSelectedTrack(){
  const id=state.trackId,track=trackOf(currentPattern(),id);
  if(!track||(!track.name&&!trackHasEvents(track)))return message(`Track ${pad(id)} is already empty.`);
  change(`Track ${pad(id)} cleared.`,()=>clearTrack(state.song,currentPattern(),id));
}
let dragged=null;
$('trackList').addEventListener('dragend',()=>{dragged=null;unmarkRows();});
$('trackList').addEventListener('dragstart',e=>{
  const row=e.target.closest('[data-track]');if(!row)return;
  const id=Number(row.dataset.track),picks=pickedTracks();
  dragged={id,ids:picks.includes(id)?picks:[id]};
  e.dataTransfer.setData('text/plain',JSON.stringify({kind:'track',id}));
  e.dataTransfer.effectAllowed='copyMove';
});
$('trackList').addEventListener('dragover',e=>{
  const row=e.target.closest('[data-track]');if(!row)return;
  e.preventDefault();e.dataTransfer.dropEffect=e.ctrlKey||e.metaKey?'copy':'move';
  unmarkRows();
  const to=Number(row.dataset.track),ids=dragged?.ids||[],offset=ids.length>1?fitOffset(ids,to-dragged.id):0;
  for(const n of ids.length>1?ids.map(x=>x+offset):[to])$('trackList').querySelector(`[data-track="${n}"]`)?.classList.add('drop-track');
});
$('trackList').addEventListener('dragleave',e=>{
  if(e.target===$('trackList'))for(const el of $('trackList').querySelectorAll('.drop-track'))el.classList.remove('drop-track');
});
$('trackList').addEventListener('drop',e=>{
  e.preventDefault();
  for(const el of $('trackList').querySelectorAll('.drop-track'))el.classList.remove('drop-track');
  const row=e.target.closest('[data-track]');if(!row)return;
  let data;try{data=JSON.parse(e.dataTransfer.getData('text/plain'));}catch{return;}
  if(data.kind!=='track')return;
  const to=Number(row.dataset.track);
  if(data.id===to)return;
  if(dragged?.ids.length>1)return dropPicked(dragged.ids,to-data.id,e.ctrlKey||e.metaKey,e.clientX,e.clientY);
  const from=data.id,keep=e.ctrlKey||e.metaKey,target=trackOf(currentPattern(),to);
  if(slotIsFree(target)){
    if(keep)change(`Track ${pad(from)} copied to ${pad(to)}.`,()=>{dropTrack(state.song,currentPattern(),from,to,'copy');state.trackId=to;});
    else change(`Track ${pad(from)} moved to slot ${pad(to)}.`,()=>{swapTracks(state.song,currentPattern(),from,to);state.trackId=to;});
    return;
  }
  const drop=(how,done)=>()=>{
    let result;
    change(done,()=>{result=dropTrack(state.song,currentPattern(),from,to,how,keep);state.trackId=to;});
    if(result)message(done+mergeNotes(result,to));
  };
  askAt(e.clientX,e.clientY,[
    [`Merge ${pad(from)} into ${pad(to)}`,drop('merge',`Track ${pad(from)} merged into ${pad(to)}.`)],
    [`Replace ${pad(to)} with ${pad(from)}`,drop('replace',`Track ${pad(to)} replaced by ${pad(from)}.`)],
    ...(keep?[]:[[`Swap ${pad(from)} and ${pad(to)}`,()=>change(`Tracks ${pad(from)} and ${pad(to)} swapped.`,
      ()=>{swapTracks(state.song,currentPattern(),from,to);state.trackId=to;})]]),
  ]);
});
// Several tracks: moved among the others, or copied. Only a copy can cover something.
function dropPicked(ids,by,copy,x,y){
  const offset=fitOffset(ids,by);if(!offset)return;
  const cursor=state.trackId+offset;
  if(copy)return placePicked(ids.map(n=>clone(trackOf(currentPattern(),n))),offset,cursor,x,y);
  const to=ids.map(n=>n+offset);
  change(`${ids.length} tracks moved to ${slotsText(to)}.`,()=>{moveTracks(state.song,currentPattern(),ids,offset);state.trackId=cursor;pickTracks(to);});
}
function placePicked(tracks,offset,cursor,x,y){
  const to=tracks.map(t=>t.id+offset),taken=to.filter(n=>!slotIsFree(trackOf(currentPattern(),n)));
  const place=()=>change(`${tracks.length} tracks copied to ${slotsText(to)}.`,()=>{placeTracks(state.song,currentPattern(),tracks,offset);state.trackId=cursor;pickTracks(to);});
  if(!taken.length)return place();
  askAt(x,y,[[`Replace ${slotsText(taken)} with the cop${taken.length===1?'y':'ies'}`,place]]);
}
const mergeNotes=({rerouted,kept,unrolled},id)=>{
  const t=trackOf(currentPattern(),id);
  return (rerouted?` All its notes now play on ${t.port||'A'}${t.channel+1}.`:'')+(unrolled?' LOOP is written out to the end of the pattern.':'')+(kept?' The original stays, because a ghost plays it.':'');
};
// A small choice at the pointer. Escape or a click elsewhere changes nothing.
let asking=null,askedAt={x:0,y:0};
function popup(x,y,label,rows,tallest=null){
  asking?.remove();
  const box=asking=document.createElement('div'),back=document.activeElement;
  box.className='pattern-menu ask-menu';box.setAttribute('role','group');box.setAttribute('aria-label',label);
  const close=()=>{box.remove();if(asking===box)asking=null;if(back?.isConnected)back.focus({preventScroll:true});};
  for(const [text,note='',,run] of rows){
    const row=document.createElement(run?'button':'div');if(!run)row.className='menu-heading';
    row.innerHTML=`<span>${esc(text)}</span><small>${esc(note)}</small>`;
    if(run)row.onclick=()=>{close();run();};box.append(row);
  }
  const buttons=[...box.querySelectorAll('button')];
  box.addEventListener('contextmenu',e=>e.preventDefault());
  box.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();return close();}
    const step={ArrowDown:1,ArrowUp:-1}[e.key];if(!step)return;
    e.preventDefault();
    buttons[(buttons.indexOf(document.activeElement)+step+buttons.length)%buttons.length].focus();
  });
  // An open window lies above all else on the page, so its menus belong inside it.
  ([...document.querySelectorAll('dialog[open]')].at(-1)||document.body).append(box);
  if(tallest)box.style.maxHeight=`${tallest}px`;
  box.style.left=`${Math.max(4,Math.min(x,innerWidth-box.offsetWidth-8))}px`;
  box.style.top=`${Math.max(4,Math.min(y,innerHeight-box.offsetHeight-8))}px`;
  askedAt={x:parseFloat(box.style.left),y:parseFloat(box.style.top)};
  buttons[0]?.focus({preventScroll:true});
}
// A row that opens the menu of the bigger thing around this one, in the same place.
const more=(text,note,rowsFor)=>[`${text} \u25b8`,note,'',()=>popup(askedAt.x,askedAt.y,text,doable(rowsFor()))];
const askAt=(x,y,choices)=>popup(x,y,'What to do',[...choices,['Cancel',()=>{}]].map(([label,run])=>[label,'','',run]));

// RIGHT-CLICK. The menu of whatever is under the pointer, which it selects first.
// All functions live here. A menu is about one thing only, so that no word in it
// stands twice: the pattern has its own menu, and so has the arrange list. What has a
// button or a click of its own, such as SOLO, HIDE or a name, is not here. It leaves out what cannot be done just now, and also
// cut, copy and paste, which everybody has in the fingers as Ctrl X, C and V. In a
// text field the browser keeps its own menu.
// The rows that can be done, and the headings that still have something under them.
const doable=rows=>rows.filter(([,,why,run])=>!run||!why).filter((row,i,all)=>row[3]||all[i+1]?.[3]);
function rightClick(area,rowsFor,during=()=>[]){
  area.addEventListener('contextmenu',e=>{
    if(e.target.closest('input:not([type=range]),textarea,select'))return;
    e.preventDefault();
    const busy=rec&&doable(during(e)).length;
    if(rec&&!busy)return message('Stop recording first.');
    if(isDragging())return;
    const rows=busy?during(e):rowsFor(e);if(!doable(rows).length)return;
    // From the keyboard there is no pointer: open beside the row instead.
    const box=e.target.getBoundingClientRect?.(),keyed=!e.clientX&&!e.clientY&&box;
    popup(keyed?box.left+40:e.clientX,keyed?box.bottom:e.clientY,'Menu',doable(rows));
  });
}
rightClick($('arrangeGrid').parentElement,e=>{
  const own=e.target.closest('[data-entry],[data-beam]'),id=own?.dataset.entry||own?.dataset.beam;
  if(id)selectEntry(id);
  else if(showsTimeline()){
    const {chain,tick}=timelineAt(e),bar=barAt(tick),place=`bar ${bar/barTicks(state.song)+1}, chain ${chain?.toLowerCase()}`;
    return [...(chain?[[place],[`Add pattern ${pad(currentPattern().number)} here`,'double-click','',()=>addAt(chain,bar)],
      [`Tempo change at bar ${bar/barTicks(state.song)+1}\u2026`,'','',()=>openTempo(bar)],
      ['Paste entry here','',canPasteEntry()?'':'nothing copied',()=>change(`Entry pasted at ${place}.`,()=>putEntry(chain,bar))]]:[]),...arrangeParts(),...chainParts()];
  }
  return id?entryFunctionList():arrangeListRows();
});
// On a track: that track. Anywhere else in the panel: the pattern.
rightClick($('trackList').closest('.tracks-panel'),e=>{
  const id=Number(e.target.closest('[data-track]')?.dataset.track);
  if(id&&!pickedTracks().includes(id))selectTrack(id);
  return id?trackMenu():patternMenuRows();
},layerRows);
// The same menu from a button drops down under it, and a second click closes it.
function dropDown(button,rowsFor){
  button.onclick=()=>{
    if(asking?.opener===button){asking.remove();asking=null;return;}
    if(rec)return message('Stop recording first.');
    const at=button.getBoundingClientRect(),room=innerHeight-at.bottom-8;
    // A long menu scrolls, or opens upwards, instead of covering its button.
    popup(at.left,at.bottom,button.textContent,doable(rowsFor()),room>=220?room:at.top-8);
    if(room<220)asking.style.top=`${at.top-asking.offsetHeight}px`;
    asking.opener=button;
  };
}
dropDown($('muteFunctionsOpen'),()=>muteFunctionList());
dropDown($('noteFunctionsOpen'),()=>noteFunctionList());
for(const id of ['muteStrip','muteFunctionsOpen'])rightClick($(id),e=>muteFunctionList(Number(e.target.closest('[data-mute]')?.dataset.mute)||undefined));
rightClick($('eventRows'),e=>{
  const id=e.target.closest('[data-note]')?.dataset.note;
  if(id&&!selection.has(id))selectNote(id);
  return noteMenu(id);
});
rightClick($('matrix'),e=>{
  const hit=e.target.closest('[data-matrix-note],[data-matrix-resize],[data-matrix-room]');
  const id=hit&&(hit.dataset.matrixNote||hit.dataset.matrixRoom||hit.dataset.matrixResize);
  if(id&&!selection.has(id))selectNote(id,false,false,true);
  let place=null;
  if(!id&&matrixSpec){
    const at=matrixPoint(e),step=state.snap?state.grid:1;
    if(at.x>=matrixSpec.label)place=[clamp(matrixSpec.min+Math.floor((at.x-matrixSpec.label)/matrixSpec.cell),0,127),
      clamp(Math.floor(at.y/matrixSpec.scale/step)*step,0,matrixSpec.tickEnd-state.grid)];
  }
  return noteMenu(id,place);
});
// A ghost of the selected track in the next empty slot. The track stays selected, so
// that both sound at once on the keys; then the ghost gets its own channel or zone.
const layerSlot=()=>{const {tracks}=currentPattern(),at=tracks.indexOf(currentTrack());return [...tracks.slice(at+1),...tracks.slice(0,at)].find(t=>slotIsFree(t)&&!t.name);};
function layerTrack(){
  const slot=layerSlot()?.id,own=currentTrack().id;
  change(`Track ${pad(slot)} plays along with track ${pad(own)}. Give it a channel, TRANSPOSE, DELAY or a zone of its own.`,()=>{
    const from=trackOf(currentPattern(),own),to=trackOf(currentPattern(),slot);
    Object.assign(to,{ghostOf:{patternId:currentPattern().id,trackId:own},port:from.port,channel:from.channel,name:`*GHOST ${pad(currentPattern().number)}/${pad(own)}*`});
  });
}
// Settings into the notes, for all the picked tracks. A ghost has no notes of its own.
const realTracks=()=>pickedTracks().map(n=>trackOf(currentPattern(),n)).filter(t=>!ghostSource(state.song,t));
const fixable=()=>realTracks().filter(t=>trackTimed(state.song,t)||trackAccents(t));
const NO_NOTES='A ghost has no notes of its own. Make it a real track first.';
const onTracks=list=>list.length>1?` in ${list.length} tracks`:` in track ${pad(list[0].id)}`;
function fixPicked(){
  if(!realTracks().length)return message(NO_NOTES);
  const list=fixable(),ids=list.map(t=>t.id);if(!ids.length)return message('QUANTIZE and GROOVE are not in use here.');
  const heard=list.some(t=>playedByGhost(state.song,t)),name=fixName(list);
  change(`${name} written into the notes${onTracks(list)}.${heard?' Its ghosts play the new notes.':''}`,()=>fixTracks(state.song,currentPattern(),ids));
}
const fixName=list=>list.some(t=>grooveOf(state.song,t)||hasLaneGrooves(t))?'GROOVE':list.some(t=>trackTimed(state.song,t))?'QUANTIZE':list.length?'VEL':'QUANTIZE';
function normalizePicked(){
  if(!realTracks().length)return message(NO_NOTES);
  const list=realTracks().filter(t=>normalizable(state.song,t).length),names=[...new Set(list.flatMap(t=>normalizable(state.song,t)))];
  if(!list.length)return message(realTracks().some(t=>trackDelay(t)&&trackHasEvents(t))?'DELAY stays while LOOP, QUANTIZE or GROOVE is on. Nothing else is set.':'No settings to write into the notes.');
  const ids=list.map(t=>t.id),heard=list.some(t=>playedByGhost(state.song,t));
  let gone=0;const done=`${names.join(', ')} written into the notes${onTracks(list)}.`;
  change(done,()=>{gone=ids.reduce((sum,id)=>sum+normalize(state.song,trackOf(currentPattern(),id)),0);});
  if(ids.every(id=>!normalizable(state.song,trackOf(currentPattern(),id)).length))message(done+(gone?` ${notesHeard(gone)} outside LOWEST and HIGHEST went.`:'')+(heard?' Its ghosts play the new notes.':''));
}
function mergePicked(x,y){
  const ids=[...pickedTracks()].sort((a,b)=>a-b).filter(n=>!slotIsFree(trackOf(currentPattern(),n))),to=ids[0],tracks=ids.map(n=>trackOf(currentPattern(),n));
  const place=t=>`${t.port||'A'}${t.channel+1}`,run=()=>{
    let result;const done=`${ids.length} tracks merged into track ${pad(to)}.`;
    change(done,()=>{result=mergeTracks(state.song,currentPattern(),ids);state.trackId=to;pickTracks([to]);});
    if(result)message(done+mergeNotes(result,to));
  };
  if(new Set(tracks.map(place)).size<2)return run();
  askAt(x,y,[[`Merge them. Every note plays on ${place(tracks[0])}`,run]]);
}
function freezeRows(){
  const song=state.song,ids=pickedTracks(),tracks=ids.map(n=>trackOf(currentPattern(),n)),several=ids.length>1;
  const ghosts=tracks.filter(t=>ghostSource(song,t)),real=realTracks(),none=real.length?'':'a ghost',fix=fixable(),only=real[0];
  const names=[...new Set(real.flatMap(t=>normalizable(song,t)))],filled=ids.filter(n=>!slotIsFree(trackOf(currentPattern(),n))).length;
  const value=several||!fix.length?'':grooveOf(song,only)?.label||(hasLaneGrooves(only)?'of its lanes':trackTimed(song,only)?quantizeLabel(trackQuantize(only)):'');
  return [
    several?[`${ids.length} TRACKS`,slotsText(ids)]:['SETTINGS INTO THE NOTES'],
    ...(several?[[`Merge into track ${pad(ids[0])}`,'',filled>1?'':'only one has anything in it',()=>mergePicked(askedAt.x,askedAt.y)]]:[]),
    [`Fix ${fixName(fix)}`,['F',value].filter(Boolean).join(', '),none||(fix.length?'':'not in use'),fixPicked],
    ['Normalize',['N',names.length>2?`${names.length} settings`:names.join(', ')].filter(Boolean).join(', '),none||(names.length?'':'nothing to write in'),normalizePicked],
    [several?'Make the ghosts real tracks':'Make it a real track','settings stay as they are',ghosts.length?'':'no ghost',()=>
      change(ghosts.length>1?`${ghosts.length} ghosts made into real tracks.`:'Ghost made into a real track.',()=>{for(const t of ghosts)materialiseGhost(state.song,currentPattern(),t.id);})],
  ];
}
// QUANTIZE or GROOVE between the locators only.
function partTimings(range){
  const run=(name,step)=>()=>{
    const settled=trackTimed(state.song,currentTrack());let count=0;
    change(`${name} between the locators.`,()=>{count=quantizeInside(state.song,currentTrack(),range.left,range.right,step);});
    message(`${name}: ${notesHeard(count)} moved between the locators.${settled?' What the rest had is written into its notes.':''}`);
  };
  const groups=new Map();
  for(const g of GROOVES)if(grooveOffered(g))groups.set(g.group,[...(groups.get(g.group)||[]),g]);
  return [[`QUANTIZE THIS PART`,rangeText(range)],...QUANTIZE_STEPS.filter(s=>s.ticks>1).map(s=>[s.label,'','',run(s.label,s.ticks)]),['GROOVE'],
    ...[...groups].map(([name,list])=>more(name[0]+name.slice(1).toLowerCase(),'',()=>list.map(g=>[g.label,'','',run(g.label.replace(/\s+/g,' '),g)])))];
}
function trackMenu(){
  if(pickedTracks().length>1)return freezeRows();
  const t=currentTrack(),free=slotIsFree(t),empty=free?'empty':'',ghost=ghostSource(state.song,t);
  const range=locatorRange(),none=trackHasEvents(t)?'':'This track has no events of its own.';
  const own=()=>currentTrack();
  return [
    [`TRACK ${pad(t.id)}`,t.name||(free?'empty':'')],
    ['Segment Copy\u2026','one or more tracks',empty,openSegment],
    ['Transform\u2026','Alt T, by rules',empty,()=>openTransform('track')],
    ['Layer on a new track','a ghost, also as you play',ghost?'a ghost':layerSlot()?'':'no empty track',layerTrack],
    [ghost?'Change ghost\u2026':'Make it a ghost of\u2026','',trackHasEvents(t)?'has events':'',openGhostPicker],
    ...freezeRows(),
    ...(layersIn(t).length>1?[['RECORDED IN CYCLE'],['Each layer to its own track',`${layersIn(t).length} layers`,'',layersToTracks]]:[]),
    ['BETWEEN LOCATORS',rangeText(range)],
    ...(range.error||none?[]:[more('Quantize this part','',()=>partTimings(range))]),
    ['Cut Inside Locators','',range.error||none,()=>tally(n=>`${eventsText(n)} deleted.`,()=>cutInside(own(),range.left,range.right))],
    ['Cut Outside Locators','',range.error||none,()=>tally(n=>`${eventsText(n)} deleted.`,()=>cutOutside(own(),range.left,range.right))],
    ['Reverse Inside Locators','',range.error||none,()=>tally(n=>`${eventsText(n)} reversed.`,()=>reverseInside(own(),range.left,range.right))],
    ['SPLIT CHORDS'],
    ['Highest notes to a new track','',none,()=>splitLine('highest')],
    ['Lowest notes to a new track','',none,()=>splitLine('lowest')],
    ['Extract All Lines','each voice to its own track',none,()=>{
      let made;change('Chords split.',()=>{made=extractAllLines(state.song,currentPattern(),state.trackId);});
      if(made)message(`Chords split. The highest voice stays, the others are in ${made.map(n=>pad(n)).join(', ')}.`);}],
    ['WHOLE SONG'],
    more(`Everything on ${t.port||'A'}${t.channel+1} to`,'another port',portRows),
    ['WHOLE PATTERN'],
    more(`Pattern ${pad(currentPattern().number)}`,'all 16 tracks',patternMenuRows),
  ];
}
function noteMenu(id,place=null){
  const n=selection.size,none=n?'':'nothing selected',ghost=ghostSource(state.song,currentTrack())?'a ghost':'';
  const notes=currentTrack().events.filter(x=>selection.has(x.id)),loud=ghost||(notes.length?'':'no notes');
  const velocity=step=>()=>change(`Velocity ${signed(step)}.`,()=>{
    for(const x of currentTrack().events)if(selection.has(x.id))x.velocity=clamp(x.velocity+step,1,127);});
  return [
    [n?`${n} EVENT${n===1?'':'S'}`:'EVENT EDITOR',notes.length===1&&n===1?noteName(notes[0].pitch):''],
    ...(place?[[`Add ${noteName(place[0])} here`,'Shift-click',ghost,()=>createNote(...place)]]:[]),
    ['Delete','Delete',place||!id?'nothing under the pointer':ghost||none,deleteSelected],
    ['Louder','velocity +10',loud,velocity(10)],
    ['Softer','velocity \u221210',loud,velocity(-10)],
    ...noteFunctionList(),
  ];
}
document.addEventListener('pointerdown',e=>{if(asking&&!asking.contains(e.target)&&!asking.opener?.contains(e.target)){asking.remove();asking=null;}},true);

// CLIPBOARD. It works on the selected track, or on the selected events while the
// Event Editor has the keys.
let clip=null;
function copyToClip(events){
  if(events){
    const track=currentTrack(),real=ghostSource(state.song,track)||track;
    const picked=[...real.events,...(real.controls||[])].filter(n=>selection.has(n.id));
    if(!picked.length){message('Select the notes to copy first.');return false;}
    clip={kind:'events',file:state.file,events:clone(picked),home:`${state.patternId}/${state.trackId}`,span:clipSpan(state.song,picked),pasted:[]};
    message(`${picked.length} event${picked.length===1?'':'s'} copied. Ctrl V puts them in the bars that follow, or at the same place in another track.`);
  }else{
    const track=currentTrack(),ids=pickedTracks().filter(n=>!slotIsFree(trackOf(currentPattern(),n)));
    if(pickedTracks().length>1&&ids.length>1){
      clip={kind:'tracks',file:state.file,song:state.song,tracks:ids.map(n=>clone(trackOf(currentPattern(),n)))};
      message(`${ids.length} tracks copied. Select where the first one goes, in any pattern, and press Ctrl V.`);return true;
    }
    if(slotIsFree(track)){message(`Track ${pad(track.id)} is empty.`);return false;}
    clip={kind:'track',file:state.file,song:state.song,track:clone(track),from:`${pad(currentPattern().number)} / ${pad(track.id)}`};
    message(`Track ${pad(track.id)} copied. Select a track, in any pattern, and press Ctrl V.`);
  }
  return true;
}
function copyEntry(){
  const entry=currentEntry();
  clip={kind:'entry',file:state.file,song:state.song,pattern:clone(patternOf(state.song,entry.patternId)),entry:clone(entry),length:Math.max(barTicks(state.song),Math.min(followOn(entry),entryEnd(state.song,entry))-entryFrom(entry))};
  message(`${entryPlace(entry)}, copied. Ctrl V puts it after the selected entry.`);
}
function pasteEntry(){
  if(!canPasteEntry())return message('Its pattern is no longer in this song.');
  const target=currentEntry(),chain=target?.chain||clip.entry.chain;
  const at=target?followOn(target):Math.max(0,...orderedChain(state.song,chain).map(followOn));
  change(`Entry pasted at bar ${Number((at/barTicks(state.song)+1).toFixed(3))}, chain ${chain.toLowerCase()}.`,()=>putEntry(chain,at));
}
const canPasteEntry=()=>clip?.kind==='entry'&&(clip.file!==state.file||Boolean(patternOf(state.song,clip.entry.patternId)));
// Copied in another song, an entry brings its pattern along, once.
function putEntry(chain,at){
  const foreign=clip.file!==state.file;
  if(foreign&&clip.brought?.file!==state.file)clip.brought=null;
  const pattern=patternOf(state.song,foreign?clip.brought?.id:clip.entry.patternId)||bringPattern(state.song,clip.song,clip.pattern);
  if(foreign)clip.brought={file:state.file,id:pattern.id};
  state.entryId=placeEntry(state.song,{...clip.entry,patternId:pattern.id},chain,at,clip.length).id;state.patternId=pattern.id;
}

function cutToClip(events){
  if(events&&ghostSource(state.song,currentTrack()))return message('A ghost has no events of its own. EDIT makes it a real track.');
  if(!copyToClip(events))return;
  if(events)return deleteSelected();
  if(clip.kind==='tracks')return clearPicked('cut. Ctrl V puts them back anywhere.');
  change(`Track ${pad(state.trackId)} cut. Ctrl V puts it back anywhere.`,()=>clearTrack(state.song,currentPattern(),state.trackId));
}
function pasteClip(x,y){
  if(!clip)return message('Nothing has been copied yet.');
  if(currentPattern().number===0)return message('Pattern 00 is the stop marker and holds no music.');
  const id=state.trackId,track=currentTrack();
  if(clip.kind==='events'){
    if(track.ghostOf)return message('A ghost has no events of its own. EDIT makes it a real track.');
    const home=clip.file===state.file&&clip.home===`${state.patternId}/${id}`;
    // Each paste goes after the last one that is still there, so UNDO steps back.
    while(clip.pasted.length&&!track.events.some(n=>n.id===clip.pasted.at(-1))&&!track.controls?.some(n=>n.id===clip.pasted.at(-1)))clip.pasted.pop();
    const shift=home?(clip.pasted.length+1)*clip.span:0,first=Math.min(...clip.events.map(n=>n.tick))+shift;
    change(`Pasted at ${formatPosition(state.song,first,state.format)}.`,()=>{
      const ids=pasteEvents(currentTrack(),clip.events,shift);
      selection=new Set(ids);state.noteId=ids[0];if(home)clip.pasted.push(ids[0]);
    });
    return revealSelectedRow();
  }
  // A ghost is a pointer into its own song. In another it goes in as real notes.
  const settled=tracks=>clip.file===state.file?tracks:onTheirOwn(clip.song,tracks);
  if(clip.kind==='tracks'){
    const ids=clip.tracks.map(t=>t.id),offset=fitOffset(ids,id-ids[0]),row=$('trackList').querySelector('.track-row.selected')?.getBoundingClientRect();
    return placePicked(settled(clip.tracks),offset,ids[0]+offset,x??(row?row.left+60:80),y??(row?row.bottom:80));
  }
  const from=clip.from,[copy]=settled([clip.track]);
  const place=()=>change(`Track ${from} copied to ${pad(id)}.`,()=>placeTrack(state.song,currentPattern(),id,copy));
  if(slotIsFree(track))return place();
  const row=$('trackList').querySelector('.track-row.selected')?.getBoundingClientRect();
  askAt(x??(row?row.left+60:80),y??(row?row.bottom:80),[
    [`Merge ${from} into ${pad(id)}`,()=>{
      let result;const done=`Track ${from} merged into ${pad(id)}.`;
      change(done,()=>{result=mergeTrack(state.song,currentPattern(),id,copy);});
      if(result)message(done+mergeNotes(result,id));
    }],
    [`Replace ${pad(id)} with ${from}`,place],
  ]);
}
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey)return;
  const key=e.key.toLowerCase();if(!'cxv'.includes(key)||key.length!==1)return;
  if(e.target.closest?.('input,select,textarea,[contenteditable]')||document.querySelector('dialog[open]'))return;
  if(key==='c'&&String(getSelection?.()||''))return;   // text the reader has marked
  e.preventDefault();
  // Notes on the clipboard always go into the track on show; tracks go to the list.
  if(rec&&inArrange(e.target))return message('Stop recording first.');
  if(key==='v')return clip?.kind==='entry'?pasteEntry():pasteClip();
  if(inArrange(e.target)&&currentEntry()){copyEntry();if(key==='x')removeEntry();return;}
  const events=inEditor(e.target);
  if(key==='c')copyToClip(events);else cutToClip(events);
});

// TRACK AND PATTERN FUNCTIONS. The cutting ones work between the locators, measured from the start
// of this pattern: in Arrange that is the selected entry.
function locatorRange(){
  let offset=0;
  if(state.scope==='arrange'){
    const entry=currentEntry();
    if(entry?.patternId!==state.patternId)return {error:'Select an Arrange entry that uses this pattern, or switch to PATTERN above the locators.'};
    offset=entry.start;
  }
  const end=patternTicks(state.song,currentPattern());
  const left=Math.max(0,(state.leftLocator??offset)-offset),right=(state.rightLocator??offset+end)-offset;
  if(right<=left)return {error:'The locators are not over this pattern.'};
  return {left,right};
}
const placeText=tick=>formatPosition(state.song,tick,state.format).split(' ').slice(0,2).join(' ');
const rangeText=range=>range.error?'':`${placeText(range.left)} to ${placeText(range.right)}`;
const eventsText=n=>`${n} event${n===1?'':'s'}`;
function patternMenuRows(){
  const p=currentPattern(),range=locatorRange(),free=freePatternNumber(),stop=p.number===0?'Pattern 00 is the stop marker.':'';
  return [
    [`PATTERN ${pad(p.number)}, ALL 16 TRACKS`],
    [`Duplicate as pattern ${free===null?'\u2014':pad(free)}`,'',stop||(free===null?'All 99 patterns are in use.':''),
      ()=>change(`Pattern ${pad(p.number)} copied to ${pad(free)}.`,()=>{state.patternId=copyPattern(state.song,currentPattern(),free).id;})],
    ['Cut and Move',range.error?'':`${rangeText(range)}, closes the gap`,stop||range.error,()=>tally(n=>`${eventsText(n)} deleted, and the rest moved up.`,()=>cutAndMove(currentPattern(),range.left,range.right))],
    ['Insert and Move',range.error?'':`${rangeText(range)}, empty bars`,stop||range.error,()=>change('Empty space inserted.',()=>insertAndMove(currentPattern(),range.left,range.right))],
    ['Transform\u2026','by rules',stop,()=>openTransform('pattern')],
    ['Clear pattern','',stop,()=>change(`Pattern ${pad(p.number)} is empty. UNDO brings it back.`,
      ()=>{for(const track of currentPattern().tracks)clearTrack(state.song,currentPattern(),track.id);currentPattern().name='';})],
  ];
}
function tally(text,run){
  let count;change('Done.',()=>{count=run();});
  if(count!==undefined)message(text(count));
}
function splitLine(which){
  let made;change('Line split off.',()=>{made=extractLine(state.song,currentPattern(),state.trackId,which);});
  if(made)message(`${made.count} notes moved to track ${pad(made.track)}.`);
}
function newSong(){
  engine.stop();
  const own=startSong();
  change('New song. UNDO brings the old one back.',()=>{
    if(own)return useStart(own);
    const song=createDemo();   // for the shape of a song; its music goes
    const blank={...song,title:'',bpm:120,beatsPerBar:4,beatUnit:4,patterns:[],arrangement:[]};
    if(state.song.studio){blank.studio=clone(state.song.studio);}
    const first=ensurePattern(blank,1),entry=addEntry(blank,first.id,'A',0);
    Object.assign(state,{file:{},song:blank,...freshLocators,scope:'arrange',patternId:first.id,trackId:1,entryId:entry.id,noteId:null});
  });
  setSessionName('NEW SONG');
}
$('newSong').onclick=()=>rec?message('Stop recording first.'):leaveSong(newSong);
// New and Open put another song in place of this one. UNDO brings it back, but only until
// the page closes, so a song with changes that are in no file is asked about first.
let leaveFor=null;
function leaveSong(run){
  if(rec)return message('Stop recording first.');
  if(!unsaved())return run();
  leaveFor=run;$('leaveText').textContent=`${$('sessionName').textContent} has changes that are not saved in a file.`;$('leaveDialog').showModal();
}
$('leaveClose').onclick=$('leaveCancel').onclick=()=>$('leaveDialog').close();
$('leaveDrop').onclick=()=>{$('leaveDialog').close();return leaveFor();};
$('leaveSave').onclick=async()=>{$('leaveDialog').close();await saveSong();if(!unsaved())return leaveFor();};

// NOTE FUNCTIONS, chapter 19 of the manual. They work on the selected notes. One
// selected note is just the cursor, so then they work on the whole track.
const pickedNotes=()=>{const ids=new Set(currentTrack().events.filter(n=>selection.has(n.id)).map(n=>n.id));return ids.size>1?ids:null;};
const LENGTH_HELP='Sixteenths and ticks: 2 0 is an eighth note, 0 24 a thirty-second.';
const lengthFunction=(how,title,text,done)=>[`${title}\u2026`,'',()=>askNotes({key:how,title,text,label:'LENGTH',
  run:(track,ids,value)=>changeLengths(track,ids,how,value),done})];
const notesHeard=n=>`${n} note${n===1?'':'s'}`;
function noteFunctionList(){
  const t=currentTrack(),ids=pickedNotes(),all=t.events.length;
  const none=ghostSource(state.song,t)?'A ghost has no notes of its own.':all?'':'This track has no notes.';
  const timing=grooveOf(state.song,t)||hasLaneGrooves(t)?'GROOVE':'QUANTIZE';
  const direct=(label,run,done,nothing)=>[label,'',none,()=>applyNotes(run,done,nothing)];
  const ask=([label,note,run])=>[label,note,none,run];
  return [
    [ids?`${ids.size} SELECTED NOTES`:`TRACK ${pad(t.id)}, ALL NOTES`,ids?'':'or select some first'],
    ask(lengthFunction('fixed','Fixed Length','Gives every note this length.',n=>`${notesHeard(n)} set to one length.`)),
    ask(lengthFunction('round','Length Quantize','Rounds every length to a multiple of this value, and never to nothing.',n=>`${notesHeard(n)} rounded.`)),
    ask(lengthFunction('shortest','Minimum Length','Shorter notes are made this long.',n=>`${notesHeard(n)} made longer.`)),
    ask(lengthFunction('longest','Maximum Length','Longer notes are cut to this length.',n=>`${notesHeard(n)} made shorter.`)),
    ask(lengthFunction('longer','Length Add','Added to every length.',n=>`${notesHeard(n)} made longer.`)),
    ask(lengthFunction('shorter','Length Subtract','Taken off every length.',n=>`${notesHeard(n)} made shorter.`)),
    ['CONNECT'],
    direct('Force Legato',(track,x)=>forceLegato(state.song,track,x),n=>`${notesHeard(n)} reach to the next one now.`,'These notes are legato already.'),
    direct('Remove overlaps, keep chords',(track,x)=>removeOverlaps(state.song,track,x),n=>`${notesHeard(n)} shortened.`,'No notes overlap.'),
    direct('One note at a time',(track,x)=>removeOverlaps(state.song,track,x,true),n=>`${notesHeard(n)} shortened or removed. Of a chord, the highest note stays.`,'There is one note at a time already.'),
    ['TIDY UP'],
    ask(['Delete short notes\u2026','',()=>askNotes({key:'delete',title:'Delete short notes',text:'Deletes notes that are shorter than this. Good for keys touched by mistake.',label:'SHORTER THAN',value:12,
      run:(track,x,value)=>deleteShort(track,x,value),done:n=>`${notesHeard(n)} deleted.`})]),
    direct('Delete duplicates',(track,x)=>deleteDuplicates(state.song,track,x),n=>`${n} duplicate${n===1?'':'s'} deleted.`,'There are no duplicates.'),
    ask(['Humanize\u2026',trackTimed(state.song,t)?`fixes ${timing} first`:'',()=>askNotes({key:'humanize',title:'Humanize',
      text:`Moves every note a little by chance, at most this many ticks earlier or later. A sixteenth is 48 ticks.${trackTimed(state.song,t)?` ${timing} is written into the notes first, or it would pull them back.`:''}`,
      label:'TICKS',value:4,ticks:true,run:(track,x,value)=>humanize(state.song,track,x,value,editorTicks(state.song,currentPattern())),done:()=>'Notes humanized.'})]),
    ['Transform\u2026','Alt T, by rules','',()=>openTransform()],
  ];
}
function applyNotes(run,done,nothing='Nothing to change.'){
  const ids=pickedNotes();
  // Tried on a copy first, so that a function that changes nothing leaves no UNDO.
  if(!run(clone(currentTrack()),ids))return message(nothing);
  let count=0;change('Notes changed.',()=>{count=run(currentTrack(),ids);});
  message(done(count));
}
let noteAsk=null;
const noteAnswers={};
function askNotes(ask){
  noteAsk=ask;
  const last=noteAnswers[ask.key]??ask.value??PPQ/4;
  $('noteTitle').textContent=ask.title.toUpperCase();$('noteLabel').textContent=ask.label;
  $('noteText').textContent=ask.ticks?ask.text:`${ask.text} ${LENGTH_HELP}`;
  $('noteValue').value=ask.ticks?last:formatLength(last);
  $('noteValues').hidden=Boolean(ask.ticks);
  $('noteValues').innerHTML=Object.entries(noteValues(state.song)).map(([label,ticks])=>`<button data-ticks="${ticks}">${label}</button>`).join('');
  noteCount();$('noteDialog').showModal();$('noteValue').focus();$('noteValue').select?.();
}
function noteAnswer(){
  const text=$('noteValue').value;
  if(!noteAsk.ticks)return parseLength(text);
  const ticks=Number(text);return text.trim()&&Number.isInteger(ticks)&&ticks>=1&&ticks<=96?ticks:null;
}
function noteCount(){
  const value=noteAnswer(),ids=pickedNotes(),of=ids?ids.size:currentTrack().events.length;
  $('noteGo').disabled=value===null;
  $('noteCount').textContent=value===null?(noteAsk.ticks?'1 to 96 ticks.':LENGTH_HELP)
    :noteAsk.ticks?`${notesHeard(of)}.`:`${noteAsk.run(clone(currentTrack()),ids,value)} of ${notesHeard(of)} will change.`;
}
$('noteValue').oninput=noteCount;
$('noteValue').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!$('noteGo').disabled)$('noteGo').click();}};
$('noteValues').onclick=e=>{const ticks=Number(e.target.closest('button')?.dataset.ticks);if(!ticks)return;
  $('noteValue').value=formatLength(ticks);noteCount();};
$('noteClose').onclick=$('noteCancel').onclick=()=>$('noteDialog').close();
$('noteGo').onclick=()=>{
  const value=noteAnswer(),ask=noteAsk;if(value===null)return;
  noteAnswers[ask.key]=value;$('noteDialog').close();
  applyNotes((track,ids)=>ask.run(track,ids,value),ask.done);
};

// TRANSFORM, chapter 24 of the manual. The window shows a rule set as sentences, and
// says all the time how many events it fits and what would become of the first few.
let tf=blank(),tfRandom=[];
const TF_STORE='recreator.transforms';
function savedTransforms(){
  try{
    return (JSON.parse(localStorage.getItem(TF_STORE))||[]).map(x=>({name:String(x?.name||'').slice(0,32),spec:cleanSpec(x?.spec)})).filter(x=>x.name&&x.spec);
  }catch{return [];}
}
function storeTransforms(list){
  try{localStorage.setItem(TF_STORE,JSON.stringify(list));return true;}catch{$('tfNote').textContent='This browser does not let the page store anything.';return false;}
}
function drawReady(chosen=''){
  const option=(value,name)=>`<option value="${esc(value)}"${value===chosen?' selected':''}>${esc(name)}</option>`,own=savedTransforms();
  $('tfReady').innerHTML=option('','Begin with\u2026')+option('blank','Empty')+
    `<optgroup label="Ready-made">${READY.map((r,i)=>option(`ready:${i}`,r.name)).join('')}</optgroup>`+
    (own.length?`<optgroup label="Saved">${own.map(r=>option(`own:${r.name}`,r.name)).join('')}</optgroup>`:'');
  $('tfForget').hidden=!chosen.startsWith('own:');
}
function openTransform(scope=null){
  if(rec)return message('Stop recording first.');
  const many=selection.size>1,first=currentControl()||currentNote();
  const options=[...(many?[['selected',`the ${selection.size} selected events`]]:[]),['track',`track ${pad(state.trackId)}`],['pattern',`pattern ${pad(currentPattern().number)}, all tracks`],['song','the whole song']];
  $('tfScope').innerHTML=options.map(([value,name])=>`<option value="${value}">${esc(name)}</option>`).join('');
  $('tfScope').value=scope||(many?'selected':'track');
  // It opens with what is there: controllers when only those are selected.
  const kinds=new Set([...selection].map(id=>currentControl(id)).filter(Boolean).map(kindOf));
  const picked=currentTrack().events.some(n=>selection.has(n.id));
  if(!scope&&kinds.size===1&&!picked&&first)tf=blank([...kinds][0]);
  $('tfRange').checked=false;$('tfNaming').hidden=true;
  $('tfSameText').textContent=`channel ${currentTrack().port||'A'}${currentTrack().channel+1}, as in track ${pad(state.trackId)}`;
  drawReady();drawTransform();$('transformDialog').showModal();
}
// What the window says at the moment, as places to look in and limits.
function transformPlace(song=state.song){
  const scope=$('tfScope').value,pattern=patternOf(song,state.patternId),track=trackOf(pattern,state.trackId),wide=scope==='pattern'||scope==='song';
  const range=$('tfRange').checked&&scope!=='song'?locatorRange():null;
  if(range?.error)throw Error(range.error);
  return {places:placesFor(song,scope,pattern,track,{sameChannel:wide&&$('tfSame').checked,skipHidden:wide&&$('tfHidden').checked}),
    options:{ids:scope==='selected'?selection:null,range}};
}
function drawTransform(){
  const wide=['pattern','song'].includes($('tfScope').value),range=locatorRange();
  for(const el of $('transformDialog').querySelectorAll('.tf-wide'))el.hidden=!wide;
  $('tfRangeLabel').hidden=$('tfScope').value==='song'||Boolean(range.error);
  if($('tfRangeLabel').hidden)$('tfRange').checked=false;
  $('tfRangeText').textContent=rangeText(range);
  // Controllers are offered by name when the song has them.
  const used=new Set(state.song.patterns.flatMap(p=>p.tracks.flatMap(t=>(t.controls||[]).map(kindOf))));
  const numbered=[...used].filter(k=>k.startsWith('control:')).sort((a,b)=>a.split(':')[1]-b.split(':')[1]);
  const kinds=[...new Set(['note',...numbered,...(numbered.length?['control']:[]),...[...used].filter(k=>!k.startsWith('control:')),tf.kind,'any'])];
  const list=(names,chosen)=>names.map(([value,name])=>`<option value="${value}"${value===chosen?' selected':''}>${esc(name)}</option>`).join('');
  $('tfKind').innerHTML=list(kinds.map(k=>[k,kindCalled(k)]),tf.kind);
  const box=(part,i,key,label,hintText='')=>`<input data-tf="${part}.${i}.${key}" value="${esc(tf[part][i][key]??'')}" aria-label="${esc(label)}" placeholder="${esc(hintText)}">`;
  const off=(part,i)=>`<button class="tf-off" data-tf-off="${part}.${i}" aria-label="Remove this line" title="Remove">\u00d7</button>`;
  $('tfRules').innerHTML=tf.rules.map((r,i)=>`<div class="tf-row"><span>${i?'and':'where'}</span>`+
    `<select data-tf="rules.${i}.field" aria-label="Value">${list(ruleFields(tf.kind).map(f=>[f,FIELD_NAMES[f].toLowerCase()]),r.field)}</select>`+
    `<select data-tf="rules.${i}.is" aria-label="Condition">${list(Object.entries(TESTS),r.is)}</select>`+
    box('rules',i,'a','Value',r.field==='pitch'&&(r.is==='is'||r.is==='not')?'C1, D1':'')+
    (r.is==='from'||r.is==='outside'?`<span>to</span>${box('rules',i,'b','Second value')}`:'')+off('rules',i)+'</div>').join('');
  $('tfAddRule').disabled=tf.rules.length>=8;
  for(const b of $('tfAction').children)b.setAttribute('aria-pressed',String(b.dataset.action===tf.action));
  $('tfWork').hidden=tf.action==='delete'||tf.action==='keep';
  $('tfChanges').innerHTML=tf.changes.map((c,i)=>`<div class="tf-row"><span>${i?'then':''}</span>`+
    `<select data-tf="changes.${i}.field" aria-label="Value to change">${list(changeFields(tf.kind).map(f=>[f,FIELD_NAMES[f].toLowerCase()]),c.field)}</select>`+
    `<select data-tf="changes.${i}.op" aria-label="How">${list(opsFor(c.field,tf.kind).map(op=>[op,opName(op)]),c.op)}</select>`+
    (c.op==='take'?`<select data-tf="changes.${i}.a" aria-label="Taken from">${list(takeFrom(c.field,tf.kind).map(f=>[f,FIELD_NAMES[f].toLowerCase()]),c.a)}</select>`:'')+
    opBoxes(c.op).map((label,n)=>(n?'<span>to</span>':'')+box('changes',i,n?'b':'a',label)).join('')+off('changes',i)+
    (c.op==='map'?`<div class="tf-map" data-tf-map="${i}"></div>`:'')+'</div>').join('');
  $('tfAddChange').disabled=tf.changes.length>=8;
  $('tfIntoLine').hidden=tf.kind==='any';
  const into=[...new Set([...intoKinds,...(tf.into?[tf.into]:[])])].filter(k=>k!==tf.kind);
  $('tfInto').innerHTML=list([['','nothing else, keep the kind'],...into.map(k=>[k,kindCalled(k)])],tf.into);
  for(const input of $('transformDialog').querySelectorAll('input[data-tf]'))onWheel(input,(steps,e)=>{
    const [part,i,key]=input.dataset.tf.split('.'),row=tf[part][i],op=part==='rules'?row.is:row.op;
    const now=readValue(row.field,tf.kind,op,input.value),size=valueStep(row.field,op)>40&&e.altKey?1:valueStep(row.field,op);
    if(now===null&&input.value.trim())return;
    const text=writeValue(row.field,tf.kind,op,(now??0)+steps*size);
    if(readValue(row.field,tf.kind,op,text)===null)return;
    input.value=row[key]=text;tellTransform();
  });
  tellTransform(true);
}
// The pitches there are to map, each with a field for its new one. Only drawn anew
// when the events differ, or it would take the field away from under the typing.
function drawMaps(matched,anew){
  for(const area of $('tfChanges').querySelectorAll('[data-tf-map]')){
    const i=Number(area.dataset.tfMap),change=tf.changes[i],counts=new Map();
    for(const {event} of matched){const n=change.field==='pitch'?event.pitch:event.data1;counts.set(n,(counts.get(n)||0)+1);}
    const from=[...counts].sort((a,b)=>a[0]-b[0]),key=JSON.stringify(from);
    if(!anew&&area.dataset.key===key)continue;
    area.dataset.key=key;
    area.innerHTML=from.map(([n,count])=>{const name=writeValue(change.field,tf.kind,'set',n);
      return `<label><b>${esc(name)}</b><small>\u00d7${count}</small>\u2192<input data-tf-to="${i}.${n}" value="${esc(change.map?.[n]??'')}" placeholder="${esc(name)}" aria-label="${esc(name)} becomes"></label>`;}).join('')||'<small>Nothing fits yet.</small>';
  }
}
const kindCalled=kind=>{const [type,n]=kind.split(':');return type==='control'&&n!==undefined&&calledOn(currentTrack()).some(([x])=>x===Number(n))?`${laneTitled(kind)} (${n})`:kindName(kind);};
const eventText=e=>isMute(e)?muteName(e):isSysex(e)?`SysEx ${sysexInfo(e.data)}`:e.pitch===undefined?`${kindCalled(kindOf(e))} ${e.type==='program'||e.type==='pressure'?e.data1:e.type==='keypressure'?`${noteName(e.data1)} ${e.data2}`:e.data2}`
  :`${noteName(e.pitch)}  velocity ${e.velocity}  length ${formatLength(e.length)}`;
const placeOf=e=>formatPosition(state.song,e.tick,state.format);
function tellTransform(anew=false){
  let note='',samples=[],able=false;
  try{
    const {places,options}=transformPlace(),{matched,others}=pick(state.song,tf,places,options);
    const all=matched.length+others.length,what=n=>`${n} event${n===1?'':'s'}`;
    drawMaps(matched,anew);
    const start=!all?`There ${tf.kind==='note'?'are no notes':'is nothing of this kind'} here.`:tf.rules.length?`${matched.length} of ${what(all)} fit.`:`${what(all)}.`;
    if(tf.action==='delete'||tf.action==='keep'){
      const gone=tf.action==='keep'?others:matched;
      note=`${start}${all?` ${gone.length} will be deleted.`:''}`;able=gone.length>0;
      samples=gone.slice(0,4).map(({event})=>`${placeOf(event)}   ${eventText(event)}`);
    }else{
      // The preview throws the dice once, and APPLY uses the same throw.
      let throws=0;
      const random=()=>tfRandom[throws++]??=Math.random();
      const made=results(tf,matched,{...options,random});
      const changed=made.map((m,i)=>[matched[i].event,m]).filter(([a,b])=>eventText(a)!==eventText(b)||a.tick!==b.tick);
      note=`${start}${matched.length?` ${changed.length===matched.length?'All':changed.length} will ${tf.action==='copy'?'be copied and changed':'change'}.`:''}`;able=changed.length>0;
      samples=changed.slice(0,4).map(([a,b])=>`${placeOf(a)}   ${eventText(a)}  \u2192  ${a.tick!==b.tick?`${placeOf(b)}   `:''}${eventText(b)}`);
    }
  }catch(error){note=error.message;}
  $('tfNote').textContent=note;$('transformGo').disabled=!able;
  $('tfSamples').innerHTML=samples.map(s=>`<li>${esc(s)}</li>`).join('');
}
$('transformDialog').addEventListener('input',e=>{
  const to=e.target.dataset?.tfTo;
  if(to){const [i,n]=to.split('.');(tf.changes[i].map??={})[n]=e.target.value;return tellTransform();}
  if(e.target.matches('input[data-tf]')){const [part,i,key]=e.target.dataset.tf.split('.');tf[part][i][key]=e.target.value;tellTransform();}
});
$('transformDialog').addEventListener('change',e=>{
  const el=e.target;
  if(el.matches('select[data-tf]')){
    const [part,i,key]=el.dataset.tf.split('.'),row=tf[part][i];
    row[key]=el.value;
    if(key==='field'){row.a=row.b='';if(part==='changes'&&!opsFor(row.field,tf.kind).includes(row.op))row.op=opsFor(row.field,tf.kind)[0];}
    if(key==='op'){row.a=row.b='';if(row.op==='take')row.a=takeFrom(row.field,tf.kind)[0];}
    if(key==='op'||key==='field')tfRandom=[];
  }else if(el===$('tfKind')){
    // Lines about a value that the new kind does not have go.
    const kept=cleanSpec({...tf,kind:el.value,into:tf.into===el.value?'':tf.into});
    tf=kept.changes.length||!tf.changes.length?kept:{...kept,changes:blank(el.value).changes};
  }else if(el===$('tfInto'))tf.into=el.value;
  else if(el===$('tfReady')){
    const [from,name]=[el.value.split(':')[0],el.value.slice(el.value.indexOf(':')+1)];
    const found=from==='ready'?READY[Number(name)]?.spec:from==='own'?savedTransforms().find(x=>x.name===name)?.spec:from==='blank'?blank():null;
    if(!found)return;
    tf=clone(found);tfRandom=[];$('tfForget').hidden=from!=='own';
  }else if(!['tfScope','tfRange','tfSame','tfHidden'].includes(el.id))return;
  const focus=el.dataset?.tf;drawTransform();
  if(focus)$('transformDialog').querySelector(`[data-tf="${focus}"]`)?.focus();
});
$('transformDialog').addEventListener('click',e=>{
  const off=e.target.closest('[data-tf-off]')?.dataset.tfOff,action=e.target.closest('[data-action]')?.dataset.action;
  if(off){const [part,i]=off.split('.');tf[part].splice(Number(i),1);drawTransform();}
  if(action){tf.action=action;drawTransform();}
});
$('tfAddRule').onclick=()=>{
  tf.rules.push({field:ruleFields(tf.kind)[0],is:'is',a:'',b:''});drawTransform();$('tfRules').lastElementChild.querySelector('input').focus();};
$('tfAddChange').onclick=()=>{const [field]=changeFields(tf.kind);
  tf.changes.push({field,op:opsFor(field,tf.kind)[0],a:'',b:''});drawTransform();$('tfChanges').lastElementChild.querySelector('input')?.focus();};
$('tfSave').onclick=()=>{$('tfNaming').hidden=false;const own=$('tfReady').value;$('tfName').value=own.startsWith('own:')?own.slice(4):'';$('tfName').focus();};
$('tfNameGo').onclick=()=>{
  const name=$('tfName').value.trim();if(!name)return $('tfName').focus();
  if(!storeTransforms([...savedTransforms().filter(x=>x.name!==name),{name,spec:tf}].sort((a,b)=>a.name.localeCompare(b.name))))return;
  $('tfNaming').hidden=true;drawReady(`own:${name}`);
};
$('tfName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('tfNameGo').click();}};
$('tfForget').onclick=()=>{const name=$('tfReady').value.slice(4);if(storeTransforms(savedTransforms().filter(x=>x.name!==name)))drawReady();};
$('transformClose').onclick=$('transformCancel').onclick=()=>$('transformDialog').close();
$('transformGo').onclick=()=>{
  let count=0;const done={change:'changed',copy:'copied and changed',delete:'deleted',keep:'deleted'}[tf.action];
  change('Transformed.',()=>{
    const {places,options}=transformPlace(state.song);let throws=0;
    count=transform(state.song,tf,places,{...options,random:()=>tfRandom[throws++]??Math.random()});
  });
  tfRandom=[];$('transformDialog').close();
  message(`${count} event${count===1?'':'s'} ${done}.`);
};
document.addEventListener('keydown',e=>{
  if(!e.altKey||e.ctrlKey||e.metaKey||e.code!=='KeyT'||document.querySelector('dialog[open]')||e.target.closest?.('input,select,textarea'))return;
  e.preventDefault();openTransform();
});

// NOTES about the song, the notepad of the manual (21-7). They are saved with it, and
// those of a .SON file come along. What is written counts when the window closes.
function openNotes(){
  $('notesText').value=state.song.notes||'';
  if(!$('notesDialog').open)$('notesDialog').showModal();
  $('notesText').focus();$('notesText').setSelectionRange(0,0);$('notesText').scrollTop=0;
}
function keepNotes(){
  const text=$('notesText').value.trimEnd();
  if(text!==(state.song.notes||''))change('Notes changed.',()=>{if(text)state.song.notes=text;else delete state.song.notes;},false,true);
}
// As on the Atari, notes that begin with ! open along with the song.
function showWantedNotes(){if(state.song.notes?.startsWith('!'))openNotes();}
$('notesButton').onclick=openNotes;
$('notesClose').onclick=()=>$('notesDialog').close();
$('notesDialog').addEventListener('close',keepNotes);
document.addEventListener('keydown',e=>{
  if(!e.altKey||e.ctrlKey||e.metaKey||e.code!=='KeyN'||document.querySelector('dialog[open]')||e.target.closest?.('input,select,textarea'))return;
  e.preventDefault();openNotes();
});

// ARRANGE FUNCTIONS, chapter 20 of the manual.
const entryPlace=e=>`P${pad(patternOf(state.song,e.patternId).number)} at bar ${Number((entryFrom(e)/barTicks(state.song)+1).toFixed(3))}, chain ${e.chain.toLowerCase()}`;
function entryBeside(){
  const entry=currentEntry(),chain=entry&&chainBeside(state.song,entry);
  if(!chain)return message(entry?'All four chains have an entry here.':'Select an Arrange entry first.');
  change(`Entry copied to chain ${chain.toLowerCase()}.`,()=>{state.entryId=copyBeside(state.song,currentEntry()).id;});
}
function spread(what,label,all){
  let n=0;
  change(label,()=>{n=copySetting(state.song,currentEntry(),what,all);});
  message(`${label.replace(/\.$/,'')} to ${n} ${n===1?'entry':'entries'}.`);
}
// What the ARRANGE menu and a right-click on an entry have in common.
const entryNameCell=()=>showsTimeline()?$('timeline').querySelector('.tl-beam.selected [data-name-edit]'):$('arrangeGrid').querySelector('.arr-row.selected [data-name-edit]');
function entryActions(){
  const song=state.song,e=currentEntry(),none=e?'':'Select an Arrange entry first.';
  const stop=none||(patternOf(song,e.patternId).number===0?'Pattern 00 is the stop marker.':'');
  const beside=e&&chainBeside(song,e),chain=e?.chain||'A',next=e&&nextInChain(song,e);
  return [
    ['Duplicate','after itself',stop,()=>change('Entry duplicated.',()=>{state.entryId=duplicateEntry(state.song,state.entryId).id;})],
    [`Copy to chain ${beside?beside.toLowerCase():'\u2014'}, same bar`,'Insert',stop||(beside?'':'All four chains have an entry here.'),entryBeside],
    ['Clear its set length','plays to its own end',none||(e.length?'':'It has none.'),()=>change('The entry plays to its own end.',()=>{delete currentEntry().length;})],
    ['Remove, close the gap','',none||(next?'':'Nothing follows on this chain.'),()=>change('Entry removed, and the gap closed.',()=>{
      const gone=currentEntry(),then=removeAndClose(state.song,gone);state.entryId=then?.id??null;})],
  ];
}
function arrangeParts(){
  const {left=0,right=songTicks(state.song)}=songLocators();
  const bars=right>left?'':'The right locator must be after the left one.';
  const timed=(label,fn)=>()=>change(label,()=>{
    fn();if(!entryOf(state.song,state.entryId))state.entryId=null;});
  return [
    ['BETWEEN LOCATORS, ALL CHAINS',bars?'':`${placeText(left)} to ${placeText(right)}`],
    ['Repeat this part','the rest moves back',bars,timed('Part repeated.',()=>repeatTime(state.song,left,right))],
    ['Insert and Move','empty bars, the rest moves back',bars,timed('Empty space inserted.',()=>insertTime(state.song,left,right))],
    ['Cut and Move','closes the gap',bars,timed('Part taken out, and the gap closed.',()=>cutTime(state.song,left,right))],
  ];
}
function chainParts(){
  const song=state.song,chain=currentEntry()?.chain||'A',free=freePatternNumber();
  return [
    [`CHAIN ${chain}`],
    [`Arrange to Pattern ${free===null?'\u2014':pad(free)}`,'',free===null?'All 99 patterns are in use.':'',()=>{
      let made=null;
      change(`Chain ${chain.toLowerCase()} written as pattern ${pad(free)}.`,()=>{
        made=chainToPattern(state.song,chain,free);state.patternId=made.pattern.id;state.entryId=null;});
      if(made)message(`Chain ${chain.toLowerCase()} written as pattern ${pad(free)}, starting at bar ${made.base/barTicks(state.song)+1}.${made.moved?` ${made.moved} part${made.moved===1?'':'s'} with another channel went to unused tracks.`:''}`);}],
    ['Clear the whole list','patterns stay',song.arrangement.length?'':'The list is empty.',()=>change('Arrange list cleared. UNDO brings it back.',()=>{state.song.arrangement=[];state.entryId=null;})],
  ];
}
function entryFunctionList(){
  const song=state.song,e=currentEntry(),none=e?'':'Select an Arrange entry first.';
  const stop=none||(patternOf(song,e.patternId).number===0?'Pattern 00 is the stop marker.':'');
  const next=e&&followers(song,e)[0],last=stop||(next?'':'There is no entry after this one.');
  // Nothing to copy when neither this entry nor a later one uses the setting.
  const later=e?followers(song,e):[],uses=read=>last||([e,...later].some(read)?'':'Not in use.');
  const shifted=uses(x=>x.transpose),moved=uses(x=>entryOffset(x));
  return [
    [e?entryPlace(e):'NO ENTRY',e?entryName(song,e):''],
    ...entryActions(),
    ['COPY ITS SETTINGS'],
    ['TRANSPOSE to the next entry',e?signed(e.transpose||0):'',shifted,()=>spread('transpose','TRANSPOSE copied.',false)],
    ['TRANSPOSE to all that follow','',shifted,()=>spread('transpose','TRANSPOSE copied.',true)],
    ['UPBEAT / CUT to the next entry',e?formatPosition(song,entryOffset(e),state.format):'',moved,()=>spread('offset','UPBEAT / CUT copied.',false)],
    ['UPBEAT / CUT to all that follow','',moved,()=>spread('offset','UPBEAT / CUT copied.',true)],
    ['WHOLE SONG'],
    more('Arrange list','all chains',arrangeListRows),
  ];
}
function arrangeListRows(){
  return [['ARRANGE LIST'],['Add pattern '+pad(currentPattern().number),'','',()=>$('appendPattern').click()],['Tempo changes\u2026','','',()=>openTempo()],...arrangeParts(),...chainParts()];
}
function muteFunctionList(only=state.trackId){
  const song=state.song,e=currentEntry(),none=e?'':'Select an Arrange entry first.';
  const ids=Array.from({length:16},(_,n)=>n+1),same=e?followers(song,e).filter(x=>x.patternId===e.patternId):[];
  const last=none||(same.length?'':'This pattern does not play again after this entry.');
  const set=(label,to)=>()=>change(label,()=>{const entry=currentEntry();entry.muted=ids.filter(id=>to(id,entry.muted.includes(id)));});
  return [
    ['MUTES',e?entryPlace(e):'none selected'],
    ['Unmute all','',none,set('All tracks unmuted.',()=>false)],
    ['Mute all','',none,set('All tracks muted.',()=>true)],
    ['Invert','',none,set('Mutes inverted.',(id,on)=>!on)],
    [`Only track ${pad(only)}`,'',none,set(`Only track ${pad(only)} plays in this entry.`,id=>id!==only)],
    ['COPY THESE MUTES',e?`pattern ${pad(patternOf(song,e.patternId).number)}`:''],
    ['To its next entry',same[0]?entryPlace(same[0]):'',last,()=>spread('mutes','Mutes copied.',false)],
    ['To all its following entries',same.length?`${same.length}`:'',last,()=>spread('mutes','Mutes copied.',true)],
  ];
}

// COPY BARS: the manual's Segment Copy and Multicopy in one. One track can go to
// any other; several keep their numbers.
let segmentPicked=new Set();
function openSegment(){
  const range=locatorRange(),end=patternTicks(state.song,currentPattern()),text=tick=>formatPosition(state.song,tick,state.format);
  const left=range.error?0:range.left,right=range.error?end:range.right;
  segmentPicked=new Set([state.trackId]);
  $('segmentTitle').textContent=`COPY BARS FROM PATTERN ${pad(currentPattern().number)}`;
  $('segmentLeft').value=text(left);$('segmentRight').value=text(right);$('segmentTo').value=text(right);
  $('segmentPattern').value=currentPattern().number;$('segmentTrack').value=state.trackId;
  $('segmentCopies').value=1;$('segmentReplace').checked=false;
  drawSegment();$('segmentDialog').showModal();
}
function drawSegment(){
  $('segmentTracks').innerHTML=currentPattern().tracks.map(t=>
    `<button data-segment-track="${t.id}" aria-pressed="${segmentPicked.has(t.id)}" class="${eventsOf(state.song,t).length||controlsOf(state.song,t).length?'':'bare'}" title="${esc(t.name||'empty')}">${t.id}</button>`).join('')+
    '<button data-segment-all>ALL</button>';
  const one=segmentPicked.size===1;
  $('segmentTrack').disabled=!one;
  $('segmentNote').textContent=one?'':'Several tracks keep their own track numbers.';
}
$('segmentTracks').onclick=e=>{
  const button=e.target.closest('button');if(!button)return;
  if('segmentAll' in button.dataset)segmentPicked=new Set(segmentPicked.size===16?[state.trackId]:currentPattern().tracks.map(t=>t.id));
  else{
    const id=Number(button.dataset.segmentTrack);
    if(!segmentPicked.delete(id))segmentPicked.add(id);
    if(!segmentPicked.size)segmentPicked.add(id);
    if(segmentPicked.size===1)$('segmentTrack').value=[...segmentPicked][0];
  }
  drawSegment();
};
$('segmentGo').onclick=()=>{
  const read=id=>parsePosition(state.song,$(id).value,state.format),whole=id=>Number($(id).value);
  const [left,right,to]=['segmentLeft','segmentRight','segmentTo'].map(read),copies=whole('segmentCopies');
  const number=whole('segmentPattern'),track=whole('segmentTrack'),picked=[...segmentPicked].sort((a,b)=>a-b);
  const wrong=left===null||right===null||to===null||left<0?'Positions are written as bar, beat, division and tick, such as 5 1 1 1.'
    :!(Number.isInteger(number)&&number>=1&&number<=99)?'Pattern is 1 to 99.'
    :picked.length===1&&!(Number.isInteger(track)&&track>=1&&track<=16)?'Track is 1 to 16.':'';
  if(wrong){$('segmentNote').textContent=wrong;return;}
  let count=0,failed='';
  change('Bars copied.',()=>{
    try{
      const source=currentPattern(),target=ensurePattern(state.song,number);
      for(const id of picked){
        const from=trackOf(source,id),into=trackOf(target,picked.length===1?track:id);
        // In several tracks at once, a ghost or an empty slot has nothing to copy.
        if(picked.length>1&&!trackHasEvents(from))continue;
        count+=copySegment(state.song,from,into,{left,right,to,copies,replace:$('segmentReplace').checked});
      }
      if(!count)throw Error('There is nothing between those limits.');
      state.patternId=target.id;if(picked.length===1)state.trackId=track;
    }catch(error){failed=error.message;throw error;}
  });
  if(failed){$('segmentNote').textContent=failed;return;}
  $('segmentDialog').close();
  message(`${count} event${count===1?'':'s'} copied to pattern ${pad(number)}, from ${placeText(to)} on.`);
};
$('segmentClose').onclick=$('segmentCancel').onclick=()=>$('segmentDialog').close();
for(const [id,key,min,max] of [['transpose','transpose',-127,127],['velocityOffset','velocityOffset',-64,64]])$(id).onchange=e=>{const value=Number(e.target.value);if(Number.isFinite(value))change('Track setting changed.',()=>{currentTrack()[key]=clamp(Math.round(value),min,max);});};
// THE WHEEL. It changes a field only once that field has been clicked, and only
// with the pointer over it, so scrolling the page never changes a value. One
// turn of the wheel is one UNDO, however many steps it took.
const WHEEL_PAUSE=700;
let wheelTurn={};
function onWheel(field,step){
  let rest=0,last=0;
  field.addEventListener('wheel',e=>{
    if(document.activeElement!==field||e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY)return;
    e.preventDefault();
    // A mouse wheel arrives in notches of about 100, a touchpad in small pieces.
    const up=-e.deltaY*(e.deltaMode?33:1),now=performance.now();
    if(now-last>WHEEL_PAUSE||up*rest<0)rest=0;
    last=now;
    let steps;
    if(Math.abs(up)>=50){steps=Math.trunc(up/100)||Math.sign(up);rest=0;}
    else{rest+=up;steps=Math.trunc(rest/40);rest-=steps*40;}
    if(steps)step(steps,e);
  },{passive:false});
}
function wheelChange(name,label,fn,gently=false){
  const now=performance.now(),key=`${name}/${state.patternId}/${state.trackId}`;
  const joined=wheelTurn.key===key&&now-wheelTurn.time<WHEEL_PAUSE&&past.length>0&&wheelTurn.mark===past.at(-1);
  change(label,()=>fn(joined),joined,gently);
  wheelTurn={key,time:now,mark:past.at(-1)};
}
for(const [id,key,label,limit] of [['transpose','transpose','TRANSPOSE',127],['velocityOffset','velocityOffset','VELOCITY',64]])
  onWheel($(id),steps=>{
    const typed=$(id).value.trim()===''?NaN:Number($(id).value),now=currentTrack()[key];
    const value=clamp(Math.round(Number.isFinite(typed)?typed:now)+steps,-limit,limit);
    if(value!==now)wheelChange(key,`${label} ${signed(value)}.`,()=>{currentTrack()[key]=value;});
  });
onWheel($('entryTranspose'),steps=>{
  const entry=currentEntry(),now=entry?.transpose||0,value=clamp(now+steps,-127,127);if(!entry||value===now)return;
  wheelChange(`entry-transpose/${entry.id}`,`Entry transposed ${signed(value)}.`,()=>setEntryTranspose(currentEntry(),value));
  $('entryTranspose').value=signed(value);
});
onWheel($('patPosition'),steps=>{
  const entry=currentEntry(),bar=barTicks(state.song);if(!entry)return;
  const at=entryFrom(entry)+steps*bar;
  if(at<MIN_START_BARS*bar)return message('The earliest allowed position has been reached.');
  wheelChange(`entry-position/${entry.id}`,`Entry moved to ${formatPosition(state.song,at,state.format)}.`,()=>{
    relocateEntry(state.song,entry.id,entry.chain,downbeatFor(entry,at));state.entryId=entry.id;});
  $('patPosition').value=steadyPosition(at);
});
// One beat a notch.
onWheel($('entryOffset'),steps=>{
  const entry=currentEntry();if(!entry)return;
  const value=entryOffset(entry)+steps*barTicks(state.song)/state.song.beatsPerBar,why=offsetError(entry,value);
  if(why)return message(why);
  wheelChange(`entry-offset/${entry.id}`,offsetLabel(value),()=>setEntryOffset(currentEntry(),value));
  $('entryOffset').value=steadyPosition(value);
});
onWheel($('trackQuantize'),steps=>{
  const now=QUANTIZE_STEPS.findIndex(s=>s.ticks===trackQuantize(currentTrack()));
  const to=QUANTIZE_STEPS[clamp(now+steps,0,QUANTIZE_STEPS.length-1)];
  if(to!==QUANTIZE_STEPS[now])wheelChange('quantize',timingLabel('quantize',to.ticks),()=>putTiming('quantize',to.ticks),true);
});
onWheel($('trackGroove'),steps=>{
  const list=[null,...groovesFor(currentTrack()).map(g=>g.id)],now=Math.max(0,list.indexOf(trackGroove(currentTrack())));
  const to=clamp(now+steps,0,list.length-1);
  if(to!==now)wheelChange('groove',timingLabel('groove',list[to]),()=>putTiming('groove',list[to]),true);
});
onWheel($('trackDelay'),steps=>{
  const unit={ms:state.delayMs,bpm:state.song.bpm},now=trackDelay(currentTrack());
  const typed=$('trackDelay').value===formatDelay(now,unit)?now:parseDelay($('trackDelay').value,unit);
  const value=(typed??now)+steps;
  if(!delayAllowed(state.song,currentTrack(),value))
    return message('A ghost cannot be advanced: that would place it before its source.');
  wheelChange('delay',value?`Track delayed by ${formatDelay(value,unit)}.`:'Track delay cleared.',()=>{currentTrack().delay=value;});
  $('trackDelay').value=formatDelay(trackDelay(currentTrack()),unit);
});
onWheel($('trackLoop'),steps=>{
  const now=trackLoopBeats(currentTrack()),value=clamp(now+steps,0,999);if(value===now)return;
  wheelChange('loop',value?`Track loops every ${value} beat${value===1?'':'s'}.`:'Track loop off.',()=>{currentTrack().loop=value;});
  $('trackLoop').value=value;
});
// With no limit set, the first notch inwards starts at the track's own outermost
// note, since nothing changes before that. One notch past the last note clears.
for(const [id,key,label,read,outwards] of [['trackLowest','lowest','Lowest',trackLowest,-1],['trackHighest','highest','Highest',trackHighest,1]])
  onWheel($(id),steps=>{
    const track=currentTrack(),now=read(track);
    let value=now===null?null:now+steps;
    if(now===null){
      if(Math.sign(steps)===outwards)return;
      const pitches=eventsOf(state.song,track).map(n=>n.pitch);
      value=pitches.length?(outwards>0?Math.max(...pitches):Math.min(...pitches)):outwards>0?127:0;
    }
    if(value<0||value>127)value=(value>127)===(outwards>0)?null:clamp(value,0,127);
    if(value===now)return;
    wheelChange(key,value===null?`${label} limit cleared.`:`${label} set to ${noteName(value)}.`,()=>{currentTrack()[key]=value;});
    $(id).value=value===null?'':noteName(value);
  });
// Locators go by bars, or by beats with Alt. They stop before they meet.
const placeStep=e=>e.altKey?beatTicks(state.song):barTicks(state.song);
function stepWithin(now,steps,size,allowed){
  let to=now;
  for(let i=0;i<Math.abs(steps)&&allowed(to+Math.sign(steps)*size);i++)to+=Math.sign(steps)*size;
  return to;
}
onWheel($('leftLocator'),(steps,e)=>{
  const now=state.leftLocator??0,right=state.rightLocator??engine.timeline.end;
  const tick=stepWithin(now,steps,placeStep(e),t=>t>=0&&t<right);if(tick===now)return;
  state.leftLocator=tick;keepPatternLocators();engine.setCycleRange(tick,state.rightLocator);
  if(!engine.playing)engine.seek(tick);
  render();$('leftLocator').value=locatorText(tick);
});
onWheel($('rightLocator'),(steps,e)=>{
  const now=state.rightLocator??engine.timeline.end,left=state.leftLocator??0;
  const tick=stepWithin(now,steps,placeStep(e),t=>t>left&&t<999*barTicks(state.song));if(tick===now)return;
  state.rightLocator=tick;keepPatternLocators();engine.setCycleRange(left,tick);
  render();$('rightLocator').value=locatorText(tick);
});
for(const id of ['segmentLeft','segmentRight','segmentTo'])onWheel($(id),(steps,e)=>{
  const now=parsePosition(state.song,$(id).value,state.format);if(now===null)return;
  $(id).value=formatPosition(state.song,stepWithin(now,steps,placeStep(e),t=>t>=0),state.format);
});
// Lengths go by sixteenths, or by ticks with Alt.
onWheel($('noteValue'),(steps,e)=>{
  const now=noteAnswer();if(now===null)return;
  if(noteAsk.ticks)$('noteValue').value=clamp(now+steps,1,96);
  else{
    const size=e.altKey?1:PPQ/4,to=now+steps*size;
    $('noteValue').value=formatLength(Math.max(1,to));
  }
  noteCount();
});
onWheel($('trackNumber'),steps=>{
  const id=clamp(state.trackId+steps,1,16);if(id===state.trackId)return;
  selectTrack(id);$('trackNumber').value=pad(id);
});
// The wheel goes through the patterns in use; it never makes a new one.
onWheel($('patternNumber'),steps=>{
  const all=patternsInUse().map(({p})=>p),now=all.findIndex(p=>p.id===state.patternId);
  const to=all[clamp(now+steps,0,all.length-1)];if(to.id===state.patternId)return;
  selectPattern(to.id);$('patternNumber').value=pad(to.number);
  message(`Pattern ${pad(to.number)} selected.`);
});
function toggleHide(id){
  const track=trackOf(currentPattern(),id??state.trackId);
  if(!track)return;
  const ids=pickedTracks();
  if(ids.length>1&&ids.includes(track.id)){
    const hide=!trackHidden(track);
    return change(`${ids.length} tracks ${hide?'hidden everywhere':'un-hidden'}.`,()=>{
      for(const n of ids){const t=trackOf(currentPattern(),n);if(trackHidden(t)!==hide)toggleHidden(t);}});
  }
  change(trackHidden(track)?`Track ${pad(track.id)} un-hidden.`:`Track ${pad(track.id)} hidden everywhere.`,
    ()=>toggleHidden(trackOf(currentPattern(),track.id)));
}
$('soloTrack').onclick=()=>{
  state.solo=!state.solo;
  engine.setSong(state.song,playbackOptions());render();
  message(state.solo?`Soloing track ${pad(state.trackId)} along chain ${currentEntry()?.chain||'\u2014'}.`
    :'Solo off.');
};
$('trackList').addEventListener('click',e=>{
  const cell=e.target.closest('[data-hide]');
  if(cell){e.stopPropagation();toggleHide(Number(cell.dataset.hide));}
},true);
$('trackCompress').onchange=e=>{
  const value=Number(e.target.value);
  change(`Velocity compression ${compressLabel(value)}.`,()=>{currentTrack().compress=value;});
};
function zoneHandler(field,key,label){
  $(field).onchange=e=>{
    const raw=String(e.target.value).trim();
    if(!raw)return change(`${label} limit cleared.`,()=>{currentTrack()[key]=null;});
    const note=/^\s*\d+\s*$/.test(raw)?Number(raw):noteNumber(raw);
    if(note===null||!(note>=0&&note<=127)){
      message('A note such as C3, or a number 0-127.');return render();}
    change(`${label} set to ${noteName(note)}.`,()=>{currentTrack()[key]=note;});
  };
}
zoneHandler('trackLowest','lowest','Lowest');
zoneHandler('trackHighest','highest','Highest');
// QUANTIZE and GROOVE both decide where the notes stand, so choosing one lets go of
// the other. Q and G put the value used last on this track, and take it off again.
let lastTiming={quantize:48,groove:'16 C',accents:'beat'};
function timingLabel(key,value){
  if(key==='quantize')return value>1?`Track quantized to ${quantizeLabel(value)}.`:'Track left unquantized.';
  if(!value)return 'No groove.';
  const own=GROOVES.find(g=>g.id===value);
  return own?`Groove ${own.label.replace(/\s+/g,' ')}.`:`The notes follow the timing of track ${value.slice(5)}.`;
}
function putTiming(key,value){
  const track=currentTrack(),on=key==='quantize'?value>1:Boolean(value);
  if(on)lastTiming[key]=value;
  if(key==='quantize'){track.quantize=value;if(on)track.groove=null;}
  else{track.groove=value;if(on)track.quantize=1;}
}
const setTiming=(key,value)=>change(timingLabel(key,value),()=>putTiming(key,value),false,true);
function timingKey(key){
  const track=currentTrack();
  if(key==='groove'&&!groovesFor(track).some(g=>g.id===lastTiming.groove))return message(`Track ${pad(track.id)} cannot follow track ${lastTiming.groove.slice(5)}.`);
  if(loopOwner(state.song,track)!==track)return message(`The source track dictates ${key.toUpperCase()} for a ghost.`);
  const on=key==='quantize'?trackQuantize(track)===lastTiming.quantize&&!trackGroove(track):track.groove===lastTiming.groove;
  setTiming(key,on?key==='quantize'?1:null:lastTiming[key]);
}
// A followed track without notes stays in the list: it can be recorded again.
function groovesFor(track){
  const like=followable(state.song,track),gone=followedTrack(track);
  if(gone&&!like.some(g=>g.id===trackGroove(track)))like.push({id:trackGroove(track),group:'LIKE TRACK',label:`${gone}  (no notes)`});
  return [...GROOVES.filter(g=>grooveOffered(g)||g.id===trackGroove(track)),...like];
}
function drawGroove(track,ghost){
  const groups=new Map(),field=$('trackGroove');
  for(const g of groovesFor(track))groups.set(g.group,[...(groups.get(g.group)||[]),g]);
  const html='<option value="">\u2014</option>'+[...groups].map(([name,list])=>
    `<optgroup label="${name}">${list.map(g=>`<option value="${g.id}">${esc(g.label)}</option>`).join('')}</optgroup>`).join('');
  // An open list would close if it were written anew.
  if(field.dataset.for!==html){field.innerHTML=html;field.dataset.for=html;}
  field.value=trackGroove(track)||'';field.disabled=ghost;
  const vel=$('trackAccents'),choices=accentsFor(track);
  const list='<option value="">\u2014</option><option value="beat">Beat</option>'+(choices.length>1?`<optgroup label="LIKE TRACK">${choices.slice(1).map(([id,label])=>`<option value="${id}">${esc(label)}</option>`).join('')}</optgroup>`:'');
  if(vel.dataset.for!==list){vel.innerHTML=list;vel.dataset.for=list;}
  vel.value=trackAccents(track)||'';vel.disabled=ghost;
  vel.title=ghost?'The source track dictates VEL for a ghost.':'The velocities of another track, or Beat: softer between the beats. V puts the last one on, and takes it off again';
  field.title=ghost?'The source track dictates GROOVE for a ghost.':'Swing and other feels, or the timing of another track. G puts the last one on, and takes it off again';
}
// What VEL can take: the beat, or any other track with notes. A chosen track without
// notes stays in the list.
function accentsFor(track){
  const from=accentSources(state.song,track).map(t=>[`like ${t.id}`,`${t.id}  ${t.name||''}`.trim()]),now=trackAccents(track);
  if(now&&now!=='beat'&&!from.some(([id])=>id===now))from.push([now,`${now.slice(5)}  (no notes)`]);
  return [['beat','Beat'],...from];
}
const accentsLabel=value=>!value?'The notes have their own velocities.':value==='beat'?'The notes between the beats play softer.':`The notes take the velocities of track ${value.slice(5)}.`;
function putAccents(value){if(value)lastTiming.accents=value;currentTrack().accents=value||false;}
const setAccents=value=>change(accentsLabel(value),()=>putAccents(value),false,true);
function accentsKey(){
  const track=currentTrack(),last=lastTiming.accents;
  if(loopOwner(state.song,track)!==track)return message('The source track dictates VEL for a ghost.');
  if(trackAccents(track)===last)return setAccents(null);
  if(!accentsFor(track).some(([id])=>id===last))return message(`Track ${pad(track.id)} cannot take velocities from track ${last.slice(5)}.`);
  setAccents(last);
}
$('trackAccents').onchange=e=>setAccents(e.target.value||null);
onWheel($('trackAccents'),steps=>{
  const list=[null,...accentsFor(currentTrack()).map(([id])=>id)],now=Math.max(0,list.indexOf(trackAccents(currentTrack())));
  const to=clamp(now+steps,0,list.length-1);
  if(to!==now)wheelChange('accents',accentsLabel(list[to]),()=>putAccents(list[to]),true);
});
$('trackGroove').onchange=e=>setTiming('groove',e.target.value||null);
$('trackQuantize').onchange=e=>setTiming('quantize',Number(e.target.value));
$('quantizeSetup').onclick=()=>{
  if(!$('quantizeMode').options.length)
    $('quantizeMode').innerHTML=QUANTIZE_MODES.map(m=>
      `<option value="${m.id}">${esc(m.label)}</option>`).join('');
  $('quantizeMode').value=state.song.quantizeMode||'musical2';
  const set=captureSettings(state.song,'capture');
  $('captureRange').value=set.range;$('captureStrength').value=set.strength;
  showQuantizeNote();
  $('quantizeDialog').showModal();
};
function showQuantizeNote(){
  const mode=$('quantizeMode').value;
  $('quantizeNote').textContent=mode==='musical2'
    ? 'Where a note lies between two places, the notes around it decide: someone who plays behind the beat gets the place that was meant. Chords move as one.'
    : mode==='capture'
      ? 'A Range of 24 on a 1/16 grid covers the whole distance between steps, so it behaves as ordinary quantization. Smaller values leave the middle untouched.'
      : mode==='onoff'
        ? 'Note On and Off move independently, so note lengths can change sharply. That is the effect the manual describes for slap bass and picked guitar.'
        : mode==='musical1'
          ? 'Each note goes to its nearest place, by itself.'
          : '';
}
$('quantizeMode').onchange=e=>{
  showQuantizeNote();
  change(`Quantize mode: ${QUANTIZE_MODES.find(m=>m.id===e.target.value).label}.`,
    ()=>{state.song.quantizeMode=e.target.value;});
};
const captureChanged=()=>change('Capture parameters changed.',()=>{
  state.song.capture={range:Number($('captureRange').value)||0,
    strength:Number($('captureStrength').value)||0};});
$('captureRange').onchange=captureChanged;
$('captureStrength').onchange=captureChanged;
$('closeQuantize').onclick=()=>$('quantizeDialog').close();
$('trackDelay').onchange=e=>{
  const ticks=parseDelay(e.target.value,{ms:state.delayMs,bpm:state.song.bpm});
  if(ticks===null){message('A tick count, or a musical fraction such as 1/8.');return render();}
  if(!delayAllowed(state.song,currentTrack(),ticks)){
    message('A ghost cannot be advanced: that would place it before its source.');return render();}
  change(ticks?`Track delayed by ${formatDelay(ticks,{ms:state.delayMs,bpm:state.song.bpm})}.`:'Track delay cleared.',
    ()=>{currentTrack().delay=ticks;});
};
$('delayUnit').onclick=()=>{
  state.delayMs=!state.delayMs;
  $('delayUnit').setAttribute('aria-pressed',String(state.delayMs));
  $('delayUnit').textContent=state.delayMs?'ms':'1/768';
  render();
};
$('trackLoop').onchange=e=>{
  const beats=Math.floor(Number(e.target.value));
  if(!Number.isFinite(beats)||beats<0||beats>999){message('Loop 0-999 beats.');return render();}
  change(beats?`Track loops every ${beats} beat${beats===1?'':'s'}.`:'Track loop off.',
    ()=>{currentTrack().loop=beats;});
};
// TEMPO, chapter 25 of the manual. The field shows the tempo where the song is, and
// changes the one that rules there. The window has all of them.
const patternTempo=()=>{const e=currentEntry();return e&&e.patternId===state.patternId?bpmAt(state.song,entryFrom(e)):state.song.bpm;};
const playedTempo=()=>engine.outside!==null?engine.outside:state.scope==='pattern'?patternTempo():bpmAt(state.song,engine.getPosition());
// The change behind the tempo on show, or null for the one the song starts with.
function rulingTempo(){
  if(state.scope==='arrange')return tempoRuling(state.song,engine.getPosition());
  const e=currentEntry();return e&&e.patternId===state.patternId?tempoRuling(state.song,entryFrom(e)):null;
}
const barName=tick=>`bar ${Number((tick/barTicks(state.song)+1).toFixed(3))}`;
function showTempo(){
  if(document.activeElement!==$('tempo')){const text=bpmText(playedTempo());if($('tempo').value!==text)$('tempo').value=text;}
  const count=state.song.tempos?.length||0,label=count?`${count+1} TEMPOS`:'TEMPO';
  if($('tempoSummary').textContent!==label)$('tempoSummary').textContent=label;
}
function writeTempo(bpm,wheel=false){
  if(rec?.recorder.capturing&&recordTempo(bpm))return;
  const t=rulingTempo(),run=()=>{if(t)setTempo(state.song,t.tick,bpm);else state.song.bpm=bpm;};
  const label=`Tempo ${bpmText(bpm)}${state.song.tempos?` from ${t?barName(t.tick):'the start'}`:''}.`;
  if(wheel)wheelChange('tempo',label,run);else change(label,run);
}
$('tempo').onchange=e=>{
  const bpm=cleanBpm(e.target.value);
  if(bpm!==null&&bpmText(bpm)!==bpmText(playedTempo()))writeTempo(bpm);
  else e.target.value=bpmText(playedTempo());
};
onWheel($('tempo'),(steps,e)=>{
  const t=rulingTempo(),bpm=cleanBpm((t?t.bpm:state.song.bpm)+steps*(e.altKey?.1:1));
  writeTempo(bpm,true);$('tempo').value=bpmText(playedTempo());
});
const tempoRange=()=>{const {left=0,right=songTicks(state.song)}=songLocators();return [left,right];};
function drawTempos(note=''){
  const song=state.song,focus=document.activeElement?.dataset?.tempo;
  const row=(t,i)=>`<div class="tempo-row"><input data-tempo="${i}.at" value="${esc(formatPosition(song,t.tick,state.format))}" aria-label="Position of change ${i+1}">`+
    `<input data-tempo="${i}.bpm" value="${t.bpm}" aria-label="Tempo of change ${i+1}">`+
    `<select data-tempo="${i}.how" aria-label="How change ${i+1} comes"><option value="">at once</option><option value="glide"${t.glide?' selected':''}>gradually</option></select>`+
    `<button data-tempo-off="${i}" class="tf-off" aria-label="Remove change ${i+1}" title="Remove">\u00d7</button></div>`;
  $('tempoRows').innerHTML=`<div class="tempo-row"><span>Start</span><input data-tempo="start.bpm" value="${song.bpm}" aria-label="Tempo at the start"></div>`+(song.tempos||[]).map(row).join('');
  const map=tempoMap(song),[left,right]=tempoRange(),ends=right>left;
  $('tempoWhole').textContent=timeText(map.seconds(songTicks(song))-map.seconds(songStart(song)));
  $('tempoFitText').textContent=ends?`${placeText(left)} to ${placeText(right)}`:'';
  $('tempoFit').disabled=!ends;$('tempoFit').value=ends?timeText(map.seconds(right)-map.seconds(left)):'';
  $('tempoNote').textContent=note;
  if(focus)$('tempoRows').querySelector(`[data-tempo="${focus}"]`)?.focus();
  for(const input of $('tempoRows').querySelectorAll('[data-tempo$=".bpm"]'))onWheel(input,(steps,e)=>{
    const bpm=cleanBpm((cleanBpm(input.value)??state.song.bpm)+steps*(e.altKey?.1:1)),i=input.dataset.tempo.split('.')[0];
    wheelChange(`tempo${i}`,'Tempo changed.',()=>{if(i==='start')state.song.bpm=bpm;else state.song.tempos[i].bpm=bpm;});
    drawTempos();
  });
}
function openTempo(at=null){
  if(rec)return message('Stop recording first.');
  drawTempos();if(!$('tempoDialog').open)$('tempoDialog').showModal();
  if(at!==null)addTempo(at);
}
function addTempo(at){
  const taken=tick=>(state.song.tempos||[]).some(t=>t.tick===tick),bar=barTicks(state.song);
  let tick=at;while(taken(tick))tick+=bar;
  change(`Tempo change at ${barName(tick)}.`,()=>setTempo(state.song,tick,bpmAt(state.song,tick)));
  drawTempos();
  const field=$('tempoRows').querySelector(`[data-tempo="${state.song.tempos.findIndex(t=>t.tick===tick)}.bpm"]`);
  field.focus();field.select();
}
$('tempoOpen').onclick=e=>{e.preventDefault();openTempo();};
// At the playhead, or from bar 2 on: bar 1 has the tempo of the start.
$('tempoAdd').onclick=()=>{const bar=barTicks(state.song);addTempo(Math.max(bar,Math.floor((state.scope==='arrange'?engine.getPosition():0)/bar)*bar));};
$('tempoRows').addEventListener('change',e=>{
  const [i,key]=(e.target.dataset.tempo||'').split('.'),t=state.song.tempos?.[i];
  if(!key)return;
  if(key==='bpm'){
    const bpm=cleanBpm(e.target.value);if(bpm===null)return drawTempos('Write a tempo such as 120 or 98.5.');
    change('Tempo changed.',()=>{if(i==='start')state.song.bpm=bpm;else state.song.tempos[i].bpm=bpm;});
  }else if(key==='at'){
    const tick=parsePosition(state.song,e.target.value,state.format);
    if(tick===null)return drawTempos('Write a position such as 9 1.');
    if(tick===t.tick)return drawTempos();
    if(state.song.tempos.some(x=>x.tick===tick))return drawTempos('There is already a tempo change there.');
    change(`Tempo change moved to ${barName(tick)}.`,()=>moveTempo(state.song,state.song.tempos[i].tick,tick));
  }else change('Tempo changed.',()=>{if(e.target.value)state.song.tempos[i].glide=true;else delete state.song.tempos[i].glide;});
  drawTempos();
});
$('tempoRows').addEventListener('click',e=>{
  const i=e.target.closest('[data-tempo-off]')?.dataset.tempoOff;if(i===undefined)return;
  change('Tempo change removed.',()=>removeTempo(state.song,state.song.tempos[i].tick));drawTempos();
});
$('tempoFit').onchange=e=>{
  const [left,right]=tempoRange(),seconds=readTime(e.target.value);
  try{fitTime(clone(state.song),left,right,seconds);}catch(error){return drawTempos(error.message);}
  change(`${placeText(left)} to ${placeText(right)} now lasts ${timeText(seconds)}.`,()=>fitTime(state.song,left,right,seconds));drawTempos();
};
$('tempoClose').onclick=$('tempoDone').onclick=()=>$('tempoDialog').close();
$('scopeArrange').onclick=()=>setScope('arrange');$('scopePattern').onclick=()=>setScope('pattern');
$('play').onclick=togglePlay;$('stop').onclick=stopPlayback;$('rewind').onclick=()=>{engine.seek(0);message('Return to start.');};
$('cycle').onclick=()=>{engine.setLoop(!engine.loop);renderTransport();message(engine.loop?'Cycle is on.':'Cycle is off.');};
$('follow').onclick=()=>{state.follow=!state.follow;renderTransport();};
$('undo').onclick=()=>history(true);$('redo').onclick=()=>history(false);
function openDemo(){engine.stop();change('Demo reset. Undo restores your changes.',()=>{state.file={};state.song=createDemo();Object.assign(state,freshLocators,{scope:'arrange'});state.patternId='p1';state.trackId=1;state.entryId=state.song.arrangement[0].id;state.noteId=null;});};
const showEditor=()=>{$('eventWindow').hidden=!state.editor;$('openEditor').setAttribute('aria-expanded',String(state.editor));$('menuEditor').setAttribute('aria-pressed',String(state.editor));if(!state.editor)editorPiano();};
// KEYS and STEP are switched in the editor, so they do not stay on where nobody sees it.
function editorPiano(){
  if(stepping)toggleStep();
  if(state.keys){state.keys=false;releaseKeys();renderTransport();}
}
function toggleEditor(){
  if(state.expanded)return $('closeEditor').click();
  state.editor=!state.editor;showEditor();if(state.editor)renderEvents();
}
$('menuEditor').onclick=()=>{toggleEditor();if(state.editor)$('eventWindow').scrollIntoView({behavior:'auto',block:'nearest'});};
// For those who were there. A click or Escape goes back to the present.
$('oldScreen').onclick=()=>$('oldScreen').close();
$('openEditor').onclick=e=>{
  if(e.shiftKey){$('oldScreenPicture').src=OLD_SCREEN;return $('oldScreen').showModal();}
  const track=currentTrack();
  if(ghostSource(state.song,track))return askGhostCopy(track);
  state.editor=true;showEditor();$('eventWindow').scrollIntoView({behavior:'auto',block:'nearest'});};
$('closeEditor').onclick=()=>{if(state.expanded)$('expandEditor').click();state.editor=false;showEditor();};
// The room for the track names, dragged between TRACK and SOUND. A port and channel never shrink.
const SPLIT_STORE='recreator.nameWidth';
let nameWidth=null;try{nameWidth=Number(localStorage.getItem(SPLIT_STORE))||null;}catch{/* the usual width */}
function placeSplit(){
  const list=$('trackList'),row=list.clientWidth,panel=list.closest('.tracks-panel');if(!row)return;
  const usual=row-220,width=clamp(nameWidth??usual,60,row-132);
  panel.style.setProperty('--names',`${width}px`);panel.classList.add('split');
  $('trackSplit').style.top=`${list.offsetTop-28}px`;$('trackSplit').style.bottom='0';
}
if(window.ResizeObserver)new ResizeObserver(placeSplit).observe($('trackList'));
$('trackSplit').addEventListener('pointerdown',e=>{
  if(e.button)return;
  e.preventDefault();$('trackSplit').setPointerCapture(e.pointerId);
  const from=e.clientX,was=parseFloat($('trackList').closest('.tracks-panel').style.getPropertyValue('--names'))||0;
  const move=ev=>{nameWidth=clamp(was+ev.clientX-from,60,$('trackList').clientWidth-132);placeSplit();};
  const end=()=>{$('trackSplit').removeEventListener('pointermove',move);try{localStorage.setItem(SPLIT_STORE,String(Math.round(nameWidth??0)));}catch{/* kept until the page closes */}};
  $('trackSplit').addEventListener('pointermove',move);
  $('trackSplit').addEventListener('pointerup',end,{once:true});$('trackSplit').addEventListener('pointercancel',end,{once:true});
});
$('trackSplit').ondblclick=()=>{nameWidth=null;placeSplit();try{localStorage.removeItem(SPLIT_STORE);}catch{/* no storage */}};
$('eventRows').addEventListener('click',e=>{
  if(suppressTimeClick){suppressTimeClick=false;return;}
  if(e.target.closest('.cell-edit'))return;
  const r=e.target.closest('[data-note]');if(!r)return;
  const id=r.dataset.note;
  if(e.ctrlKey||e.metaKey){
    if(!selection.delete(id))selection.add(id);
    state.noteId=selection.has(id)?id:[...selection][0]||state.noteId;
    if(selection.has(id))revealInMatrix(id);
    return markSelection();
  }
  if(e.shiftKey){
    const rows=[...$('eventRows').querySelectorAll('[data-note]')].map(x=>x.dataset.note);
    const [from,to]=[rows.indexOf(state.noteId),rows.indexOf(id)].sort((a,b)=>a-b);
    selection=new Set(rows.slice(Math.max(0,from),to+1));
    getSelection?.()?.removeAllRanges?.();
    return markSelection();
  }
  const cell=e.target.closest('[data-edit]');
  // Any row of a selection can be typed into, and the others follow.
  if(cell&&selection.has(id)&&(id===state.noteId||selection.size>1)){state.noteId=id;beginEdit(cell,id);}
  else selectNote(r.dataset.note,true);
});
$('eventRows').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.target.closest('.cell-edit')){const r=e.target.closest('[data-note]');if(r){e.preventDefault();selectNote(r.dataset.note,true);}}});
// The wheel over the keys goes up and down the keyboard. Over the matrix it does so with
// Shift, or sideways on a trackpad. One notch is four keys.
let keysWheel=0;
function wheelKeys(e){
  if(e.ctrlKey||e.metaKey||isDragging()||sliding)return;
  const sideways=!e.shiftKey&&Math.abs(e.deltaX)>Math.abs(e.deltaY);
  if(e.currentTarget===$('matrixScroll')&&!e.shiftKey&&!sideways)return;
  e.preventDefault();
  keysWheel+=(sideways?e.deltaX:-(e.deltaY||e.deltaX))*(e.deltaMode?33:1);
  const by=Math.trunc(keysWheel/25);keysWheel-=by*25;
  const next=clamp(state.lowestC+by,0,HIGHEST_LEFT);
  if(next!==state.lowestC){state.lowestC=next;renderMatrix();}
}
for(const id of ['keyboard','matrixScroll'])$(id).addEventListener('wheel',wheelKeys,{passive:false});
function setLowerView(view){state.lowerView=view;
  $('viewMatrix').setAttribute('aria-pressed',String(view==='matrix'));
  $('viewHyper').setAttribute('aria-pressed',String(view==='hyper'));renderMatrix();if(state.noteId)revealInMatrix(state.noteId);}
$('viewMatrix').onclick=()=>setLowerView('matrix');
$('viewHyper').onclick=()=>setLowerView('hyper');
$('appendPattern').onclick=()=>{
  const selected=currentEntry();
  const chain=selected?.chain||'A',start=selected?followOn(selected):null;
  change('Arrange entry added.',()=>{
    const added=addEntry(state.song,state.patternId,chain,start);
    if(selected?.patternId===state.patternId)added.muted=[...selected.muted];
    state.entryId=added.id;
  });
  $('arrangeGrid').querySelector('.selected')?.scrollIntoView({block:'nearest'});
};
function removeEntry(){const e=currentEntry();if(!e)return;
  change('Arrange entry removed. The others stay where they are.',()=>{
    state.song.arrangement=state.song.arrangement.filter(x=>x.id!==e.id);state.entryId=null;});}
$('arrangeCatch').onclick=()=>{caughtEntry=null;state.arrangeCatch=!state.arrangeCatch;
  $('arrangeCatch').setAttribute('aria-pressed',String(state.arrangeCatch));
  message(state.arrangeCatch?'Arrange follows playback.':'Arrange catch is off.');};
$('midiOut').onclick=()=>{state.midiOut=!state.midiOut;$('midiOut').setAttribute('aria-pressed',String(state.midiOut));
  message(state.midiOut?'MIDI OUT is on; editing auditions notes.':'MIDI OUT is off; editing is silent.');};
$('insertMode').onclick=()=>{state.insert=!state.insert;$('insertMode').setAttribute('aria-pressed',String(state.insert));
  message(state.insert?'INSERT: move an event in time, and all after it move along.':'INSERT is off; an event moves alone.');};
$('chord').onclick=()=>{prefs.chord=!prefs.chord;savePrefs();$('chord').setAttribute('aria-pressed',String(prefs.chord));
  message(!prefs.chord?'CHORD is off; a note is heard alone.':state.midiOut?'CHORD: a note is heard together with the others in its chord.':'CHORD is on, but MIDI OUT is off, so nothing is heard.');};
$('chord').setAttribute('aria-pressed',String(Boolean(prefs.chord)));
// The keys under the matrix play like a real keyboard: a note lasts while the
// button is down, and dragging runs over the keys. Along the bottom edge, below
// the black keys, only the white ones sound. It records like any other playing.
let sliding=null;
function keyUnder(e){
  const box=$('keyboard').getBoundingClientRect(),{min,max,label,cell,width}=matrixSpec;
  const pitch=clamp(min+Math.floor(((e.clientX-box.left)/box.width*width-label)/cell),min,max);
  const low=(e.clientY-box.top)/box.height*30>20;
  return low&&[1,3,6,8,10].includes(pitch%12)?null:pitch;
}
function slideTo(e){
  const pitch=keyUnder(e);
  if(pitch===null||pitch===sliding.pitch)return;
  sliding.pitch=pitch;
  midiIn.onnote({on:true,screen:true,key:'screen',pitch,velocity:96,at:e.timeStamp||performance.now()});
  markKey();
}
function markKey(){
  const pitches=new Set(heldKeys.values()),light=$('matrixHeld');
  for(const el of $('keyboard').querySelectorAll('[data-key]'))el.classList.toggle('down',pitches.has(Number(el.dataset.key)));
  if(!light||!matrixSpec)return;
  const {min,max,label,cell,height}=matrixSpec;
  light.innerHTML=[...pitches].filter(p=>p>=min&&p<=max).map(p=>`<rect x="${label+(p-min)*cell}" y="0" width="${cell}" height="${height}"/>`).join('');
}
function endSlide(e){
  if(!sliding||(e.pointerId!==undefined&&e.pointerId!==sliding.pointer))return;
  const pitch=sliding.pitch;sliding=null;
  if(pitch!==null)midiIn.onnote({on:false,screen:true,key:'screen',pitch,velocity:0,at:e.timeStamp||performance.now()});
  markKey();
}
$('keyboard').addEventListener('pointerdown',e=>{
  if(e.button!==0||sliding||!matrixSpec)return;
  e.preventDefault();sliding={pointer:e.pointerId,pitch:null};
  try{$('keyboard').setPointerCapture(e.pointerId);}catch{/* the pointer is gone already */}
  slideTo(e);
});
$('keyboard').addEventListener('pointermove',e=>{
  if(sliding?.pointer!==e.pointerId)return;
  const steps=e.getCoalescedEvents?.()||[];
  for(const step of steps.length?steps:[e])slideTo(step);
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])$('keyboard').addEventListener(type,endSlide);
window.addEventListener('blur',endSlide);
$('snap').onclick=()=>{state.snap=!state.snap;$('snap').setAttribute('aria-pressed',String(state.snap));message(state.snap?'Snap to grid is on.':'Snap is off; drag freely.');};

$('grid').onchange=e=>{state.grid=Number(e.target.value);renderEvents();};
$('selectAll').onclick=()=>{
  const track=currentTrack();
  // Notes, as always. With the notes hidden, whatever else the list shows.
  const all=state.hidden.has('note')?(track.controls||[]).filter(isListed):track.events;
  if(!all.length)return message(state.hidden.has('note')?'The list shows nothing to select.':'This track has no notes.');
  selection=new Set(all.map(n=>n.id));
  state.noteId=all.slice().sort((x,y)=>x.tick-y.tick)[0].id;
  renderEvents();
  message(`${selection.size} ${all[0].type?'event':'note'}${selection.size===1?'':'s'} selected in this track.`);
};
const ZOOM_MIN=0.5,ZOOM_MAX=8;
function setZoom(next){
  const value=Math.max(ZOOM_MIN,Math.min(ZOOM_MAX,Math.round(next*10)/10));
  if(value===state.zoom)return;
  state.zoom=value;
  renderEvents();
}
// Ctrl and the wheel over the matrix, rather than the browser's own zoom.
$('matrixScroll').addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();
  setZoom(state.zoom*(e.deltaY<0?1.2:1/1.2));
},{passive:false});
$('expandEditor').onclick=()=>{
  state.expanded=!state.expanded;
  document.body.classList.toggle('editor-expanded',state.expanded);
  $('expandEditor').setAttribute('aria-pressed',String(state.expanded));
  // □ fills the window, ❐ restores it; the X beside them closes the editor.
  $('expandEditor').textContent=state.expanded?'\u2750':'\u25a1';
  $('expandEditor').title=state.expanded?'Restore the editor to its place':'Fill the window with the editor';
  if(state.expanded){state.editor=true;showEditor();document.documentElement.scrollTop=0;}
  else $('eventWindow').scrollIntoView({behavior:'auto',block:'nearest'});
  renderEvents();
};
function deleteSelected(){
  const ids=new Set(selection);if(!ids.size)return;
  const what=[...ids].some(id=>currentControl(id))?'event':'note';
  change(`${ids.size} ${what}${ids.size===1?'':'s'} deleted.`,()=>{
    if(currentTrack().controls)currentTrack().controls=currentTrack().controls.filter(c=>!ids.has(c.id));
    currentTrack().events=currentTrack().events.filter(n=>!ids.has(n.id));
    selection=new Set();state.noteId=null;
  });
}
// Every value of a controller, bend, program or pressure event but its kind.
// With several selected, a typed value goes to all of its kind.
function applyControlEdit(event,kind,text){
  const all=(currentTrack().controls||[]).filter(c=>c===event||(selection.has(event.id)&&selection.has(c.id)));
  const alike=all.filter(c=>c.type===event.type);
  const number=Math.round(Number(text));
  if(kind==='name'){
    const track=currentTrack(),name=text.trim();
    return change(name?`CC ${event.data1} is called ${name.slice(0,24)}.`:`CC ${event.data1} has its usual name.`,
      ()=>setControllerName(state.song,event.port||track.port||'A',event.channel??track.channel,event.data1,name));
  }
  if(kind==='d1'&&event.type==='keypressure'){
    const pitch=/^\s*\d+\s*$/.test(text)?Number(text):noteNumber(text);
    if(pitch===null||!(pitch>=0&&pitch<=127))return renderEvents();
    return change('Key changed.',()=>{for(const c of alike)c.data1=pitch;});
  }
  if(!Number.isFinite(number)||String(text).trim()==='')return renderEvents();
  if(kind==='chan'){
    if(!(number>=1&&number<=16)){message('A channel is 1\u201316.');return renderEvents();}
    return change('Event channel changed.',()=>{
      for(const c of all)if(number-1===currentTrack().channel)delete c.channel;else c.channel=number-1;});
  }
  if(isMute(event)&&kind==='d1'){
    if(!(number>=1&&number<=16)){message('A track is 1\u201316.');return renderEvents();}
    return change('Event changed.',()=>{for(const c of alike)c.data1=number;});
  }
  if(kind==='d1'||kind==='d2'){
    if(!(number>=0&&number<=127)){message('Enter a value from 0 to 127.');return renderEvents();}
    return change('Event changed.',()=>{for(const c of alike)c[kind==='d1'?'data1':'data2']=number;});
  }
  if(number<1)return renderEvents();
  const q=positionParts(state.song,event.tick,state.format);q[kind]=number;
  const tick=parsePosition(state.song,`${q.bar} ${q.beat} ${q.div} ${q.tick}`,state.format);
  if(tick===null)return renderEvents();
  moveHeld(event,tick);
}
// A new event lands where the selected one is, or at the start of the pattern.
const usualEvents=$('addControl').innerHTML;
function offerEvents(){
  const named=calledOn(currentTrack()).map(([n,name])=>`<option value="control:${n}:64">${esc(name)}</option>`).join('');
  const html=usualEvents.replace('</option>',`</option>${named}`);
  if($('addControl').dataset.named!==named){$('addControl').innerHTML=html;$('addControl').dataset.named=named;}
}
$('addControl').onchange=e=>{
  const [type,data1,data2]=e.target.value.split(':');e.target.value='';
  if(!type)return;
  if(isGhost())return message(ghostText);
  if(type==='sysex')return editSysex(null);
  if(type==='other')return askController(({number,name})=>addControlEvent({type:'control',data1:number,data2:64},name));
  addControlEvent({type,data1:Number(data1),data2:Number(data2)});
};
function addControlEvent(what,name=''){
  const picked=currentNote()||currentControl(),at=picked?heardNote(picked).tick:0;
  state.hidden.delete(listKind(what));
  change(isSysex(what)?'SysEx added.':'Event added. Click its values to change them.',()=>{
    const track=currentTrack(),event={id:uid('event'),tick:at,...what};
    track.controls=[...(track.controls||[]),event];
    if(name)nameController(track,what.data1,name);
    if(!track.name)track.name=`Track ${pad(track.id)}`;
    state.noteId=event.id;selection=new Set([event.id]);
  });
  revealSelectedRow();
}
// Shows the bytes of a message, or takes a new one.
function editSysex(event){
  if(event&&isGhost())return message(ghostText);
  askLine({title:'SysEx',text:event?`${sysexInfo(event.data)}. A device refuses a message whose checksum no longer fits.`:'Paste a message, or write its bytes in hex.',
    label:'BYTES',value:event?`F0 ${showSysex(event.data)} F7`:'',max:200000,read:readSysex,hint:'Write it in hex, such as F0 41 10 42 12 40 00 7F 00 41 F7.',
    run:data=>{
      if(!event)return addControlEvent({type:'sysex',data});
      if(data!==event.data)change('SysEx changed.',()=>{currentControl(event.id).data=data;});
    }});
}
// FILTER. It offers the kinds of event that are in the track, so it stays short however
// many controllers there are. What it hides from the list still plays.
const listKind=event=>event.type==='control'?`control:${event.data1}`:event.type||'note';
const listKindName=kind=>kind==='note'?'Notes':({keypressure:'Key pressure',program:'Program change',sysex:'SysEx',mute:'Mutes'})[kind]||laneTitled(kind);
const isListed=event=>!state.hidden.has(listKind(event));
function kindsIn(track){
  const {events,controls}=heardContents(track),found=new Map(events.length?[['note',events.length]]:[]);
  for(const c of controls)found.set(listKind(c),(found.get(listKind(c))||0)+1);
  return found;
}
// Nothing stays selected that can be seen nowhere, or DELETE would take it unnoticed.
function dropUnseen(){
  const seen=c=>isListed(c)||state.lowerView==='hyper'||state.levels&&laneHas(state.levels,c);
  for(const c of currentTrack().controls||[])if(!seen(c))selection.delete(c.id);
  if(!selection.has(state.noteId))state.noteId=[...selection][0]||null;
}
function setHidden(kinds,row=0){
  state.hidden=new Set(kinds);dropUnseen();renderEvents();
  // The menu stays, since there is often more than one kind to choose.
  $('eventFilter').click();asking?.querySelectorAll('button')[row]?.focus({preventScroll:true});
}
dropDown($('eventFilter'),()=>{
  const found=[...kindsIn(currentTrack())],hidden=state.hidden,some=found.some(([kind])=>hidden.has(kind));
  if(!found.length)return [['Nothing in this track']];
  return [['SHOWN IN THE LIST'],
    ...found.map(([kind,count],i)=>[`${hidden.has(kind)?'\u2007':'\u2713'} ${listKindName(kind)}`,String(count),'',()=>{
      const next=new Set(hidden);if(!next.delete(kind))next.add(kind);setHidden(next,i);}]),
    ['ALL AT ONCE'],
    ['Show all','',some?'':'all are shown',()=>setHidden([])],
    ['Only notes','',found.some(([kind])=>kind!=='note'&&!hidden.has(kind))&&found[0][0]==='note'?'':'so it is',()=>setHidden([...hidden,...found.map(([kind])=>kind)].filter(kind=>kind!=='note'))]];
});
// A typed place moves the whole selection as far as this event goes.
function moveHeld(event,tick){
  const end=editorTicks(state.song,currentPattern()),held=movedEvents(event.id),ticks=held.map(n=>n.tick);
  const by=clamp(tick-held.find(n=>n.id===event.id).tick,-Math.max(0,Math.min(...ticks)),end-1-Math.max(...ticks));
  commitEvents(held.length>1?`${held.length} events moved.`:event.type?'Event moved.':'Note start changed.',held,
    held.map(n=>n.type?{...n,tick:n.tick+by}:{...n,tick:n.tick+by,length:Math.min(n.length,end-n.tick-by)}));
}
// With several selected, a typed velocity or length goes to all of them, while a
// typed pitch or place moves them all as far.
function applyEdit(id,kind,text){
  const control=currentControl(id);if(control)return applyControlEdit(control,kind,text);
  const note=currentTrack().events.find(n=>n.id===id);if(!note)return renderEvents();
  const all=currentTrack().events.filter(n=>n===note||(selection.has(id)&&selection.has(n.id)));
  const label=(one,many)=>all.length>1?`${all.length} ${many}`:one;
  const end=editorTicks(state.song,currentPattern());
  if(kind==='d1'){const pitch=/^\s*\d+\s*$/.test(text)?Number(text):noteNumber(text);
    if(pitch===null||!(pitch>=0&&pitch<=127))
      {message('Enter a note such as C3, D#4, or a MIDI number 0–127.');return renderEvents();}
    const pitches=all.map(n=>n.pitch),by=clamp(pitch-note.pitch,-Math.min(...pitches),127-Math.max(...pitches));
    return change(label('Pitch changed.','notes transposed.'),()=>{for(const n of all)n.pitch+=by;});}
  if(kind==='d2'){const v=Number(text);if(!Number.isFinite(v))return renderEvents();
    return change(label('Velocity changed.','velocities changed.'),()=>{for(const n of all)n.velocity=clamp(Math.round(v),1,127);});}
  if(kind==='bar'||kind==='beat'||kind==='div'||kind==='tick'){
    const v=Math.round(Number(text));if(!Number.isFinite(v)||v<1)return renderEvents();
    const q=positionParts(state.song,heardNote(note).tick,state.format);q[kind]=v;
    const tick=parsePosition(state.song,`${q.bar} ${q.beat} ${q.div} ${q.tick}`,state.format);
    if(tick===null)return renderEvents();
    return moveHeld(note,tick);}
  const len=parseLength(text,state.format);if(len===null)return renderEvents();
  change(label('Note length changed.','note lengths changed.'),()=>{for(const n of all)n.length=clamp(len,1,end-n.tick);});
}
function beginEdit(cell,id){
  if(cell.dataset.edit==='sysex')return editSysex(currentControl(id));
  if(cell.dataset.edit==='mute')return isGhost()?message(ghostText):change('Event changed.',()=>{const c=currentControl(id);c.data2=c.data2?0:1;});
  if(cell.querySelector('input'))return;
  const original=cell.textContent;
  cell.innerHTML=`<input class="cell-edit" value="${esc(original.trim())}" aria-label="Edit value">`;
  const input=cell.firstChild;input.focus();input.select();
  let settled=false;
  const finish=save=>{if(settled)return;settled=true;
    if(save&&input.value.trim()!==original.trim())applyEdit(id,cell.dataset.edit,input.value);else renderEvents();};
  input.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'){ev.preventDefault();finish(true);}
    else if(ev.key==='Escape'){ev.preventDefault();finish(false);}});
  input.addEventListener('blur',()=>finish(true));
}

// While something is dragged, the list and the matrix both show where it is going.
// `moved` holds the events as they would become.
function previewEvents(moved){
  for(const n of moved){
    const row=$('eventRows').querySelector(`[data-note="${n.id}"]`);
    if(row){
      const q=positionParts(state.song,n.tick,state.format);
      ['bar','beat','div','tick'].forEach((key,i)=>{row.cells[i+1].textContent=q[key];});
      if(n.type)row.querySelector('.event-blip').style.left=`${n.tick%barTicks(state.song)/barTicks(state.song)*100}%`;
      else{
        row.querySelector('.event-time-lane').innerHTML=timeBarHTML(n);
        if(row.cells[7].textContent!==noteName(n.pitch)){row.cells[7].innerHTML=`<b>${noteName(n.pitch)}</b>`;delete row.cells[7].dataset.heard;}
        row.cells[9].textContent=formatLength(n.length,state.format);
      }
    }
    if(n.type||state.lowerView!=='matrix'||!matrixSpec)continue;
    const boxes=noteBoxes(n);
    for(const [name,key] of [['note','note'],['grip','resize'],['room','room']]){
      const el=$('matrix').querySelector(`[data-matrix-${key}="${n.id}"]`);
      if(el)for(const [attribute,value] of Object.entries(boxes[name]))el.setAttribute(attribute,String(value));
    }
  }
}
const sameEvents=(a,b)=>a.every((n,i)=>n.tick===b[i].tick&&n.length===b[i].length&&n.pitch===b[i].pitch);
// Write a finished drag into the track. One that ends where it began is no change,
// and must not leave an UNDO step that seems to do nothing.
function commitEvents(label,before,after){
  if(sameEvents(before,after))return renderEvents();
  change(label,()=>{
    const track=currentTrack();
    for(const [i,n] of after.entries()){
      const own=n.type?track.controls.find(x=>x.id===n.id):track.events.find(x=>x.id===n.id);
      if(!own)continue;
      // One that did not move in time keeps the place it was played at.
      if(n.tick!==before[i].tick)own.tick=n.follows?own.tick+n.tick-before[i].tick:n.tick;
      if(!n.type){own.length=n.length;own.pitch=n.pitch;}
    }
  });
  // QUANTIZE or GROOVE may want it somewhere else than where it was put.
  const at=after.findIndex(n=>n.id===state.noteId&&!n.type),put=after[at],now=put&&currentNote()&&heardNote(currentNote());
  if(now&&put.tick!==before[at].tick&&now.tick!==put.tick)
    message(`${label} ${grooveName(currentTrack())} puts it at ${formatPosition(state.song,now.tick,state.format)}.`);
  revealSelectedRow();
}
function commitLengths(held,after){
  const notes=held.filter(n=>!n.type);
  commitEvents(notes.length>1?`${notes.length} note lengths changed.`:'Note length changed.',notes,after);
}
// The selected events, or only this one when it is not among them.
function heldEvents(id){
  const track=currentTrack(),all=[...heardNotes(track),...(track.controls||[])];
  const ids=selection.has(id)?selection:new Set([id]);
  return all.filter(n=>ids.has(n.id)).map(n=>({...n}));
}
// What a move takes along: the selected events and, with INSERT, all that begin where
// they do or later. Those only move in time.
function movedEvents(id){
  const held=heldEvents(id);if(!state.insert)return held;
  const track=currentTrack(),mine=new Set(held.map(n=>n.id)),from=Math.min(...held.map(n=>n.tick));
  return [...held,...[...heardNotes(track),...(track.controls||[])].filter(n=>n.tick>=from&&!mine.has(n.id)).map(n=>({...n,follows:true}))];
}
const isDragging=()=>Boolean(stroke||laneDrag?.moved||beamDrag||timeDrag||dragNote||lenDrag||marquee);
// Less than half a step is no movement, so changing only the pitch of a note that
// lies off the grid leaves its time alone.
const snapMove=(tick,delta,step)=>Math.abs(delta)<step/2?0:Math.round((tick+delta)/step)*step-tick;
let timeDrag=null,suppressTimeClick=false;
$('eventRows').addEventListener('pointerdown',e=>{
  suppressTimeClick=false;
  const body=e.target.closest('[data-time-body]'),lane=body?.closest('[data-time-note]');
  if(!lane||e.button!==0||timeDrag||e.ctrlKey||e.metaKey||e.shiftKey)return;
  const id=lane.dataset.timeNote,bounds=lane.getBoundingClientRect();
  const resize=Boolean(e.target.closest('[data-time-resize]'));
  if(!selection.has(id))selection=new Set([id]);
  const held=resize?heldEvents(id):movedEvents(id),original=held.find(n=>n.id===id);if(!original||!bounds.width)return;
  e.preventDefault();
  state.noteId=id;
  timeDrag={id,pointer:e.pointerId,x:e.clientX,width:bounds.width,original,held,pending:held,mode:resize?'resize':'move',lane,moved:false};
  lane.setPointerCapture(e.pointerId);
  lane.classList.add('time-dragging');
  markSelection();revealInMatrix(id);
});
window.addEventListener('pointermove',e=>{
  const d=timeDrag;if(!d||d.pointer!==e.pointerId)return;
  const dx=e.clientX-d.x;
  if(!d.moved&&Math.abs(dx)<3)return;
  d.moved=true;
  const step=state.snap?state.grid:1,delta=dx/d.width*barTicks(state.song);
  const still=Math.abs(delta)<step/2;
  const to=still?d.original:editEvent({length:1,...d.original},delta,d.mode,barTicks(state.song),editorTicks(state.song,currentPattern()),step);
  if(d.mode==='resize')d.pending=resizeHeld(d.held,d.original,to.length,step,editorTicks(state.song,currentPattern()));
  else{
    const ticks=d.held.map(n=>n.tick),room=editorTicks(state.song,currentPattern())-1-Math.max(...ticks);
    const dt=clamp(to.tick-d.original.tick,-Math.max(0,Math.min(...ticks)),Math.max(0,room));
    d.pending=d.held.map(n=>({...n,tick:n.tick+dt}));
  }
  previewEvents(d.pending);
});
function finishTimeDrag(cancel=false){
  if(!timeDrag)return;
  const d=timeDrag;timeDrag=null;suppressTimeClick=d.moved;
  try{d.lane.releasePointerCapture(d.pointer);}catch{}
  d.lane.classList.remove('time-dragging');
  if(cancel)return renderEvents();
  if(!d.moved)return selectNote(d.id,true);
  const what=d.held.length>1?`${d.held.length} events moved.`:d.original.type?'Event moved within its bar.':'Note moved within its bar.';
  if(d.mode==='resize')commitLengths(d.held,d.pending);else commitEvents(what,d.held,d.pending);
}
window.addEventListener('pointerup',e=>{if(timeDrag?.pointer===e.pointerId)finishTimeDrag();});
window.addEventListener('pointercancel',e=>{if(timeDrag?.pointer===e.pointerId)finishTimeDrag(true);});
window.addEventListener('blur',()=>finishTimeDrag(true));
$('eventRows').addEventListener('lostpointercapture',e=>{if(timeDrag?.pointer===e.pointerId)finishTimeDrag(true);});

function matrixPoint(e){const rect=$('matrix').getBoundingClientRect();return {x:(e.clientX-rect.left)/rect.width*matrixSpec.width,y:(e.clientY-rect.top)/rect.height*matrixSpec.height};}
$('matrix').addEventListener('pointerdown',e=>{
  const hit=e.target.closest('[data-matrix-note],[data-matrix-resize],[data-matrix-room]');
  const hitId=hit&&(hit.dataset.matrixNote||hit.dataset.matrixRoom||hit.dataset.matrixResize);
  if(e.button!==0)return;
  if(hitId&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();
    if(selection.has(hitId))selection.delete(hitId);else selection.add(hitId);
    state.noteId=selection.has(hitId)?hitId:([...selection][0]||null);
    renderEvents();return;
  }
  if(e.shiftKey&&!e.target.closest('[data-matrix-note],[data-matrix-resize]')&&matrixSpec){
    e.preventDefault();
    const point=matrixPoint(e),step=state.snap?state.grid:1;
    if(point.x<matrixSpec.label)return;
    return createNote(
      clamp(matrixSpec.min+Math.floor((point.x-matrixSpec.label)/matrixSpec.cell),0,127),
      clamp(Math.floor(point.y/matrixSpec.scale/step)*step,0,matrixSpec.tickEnd-state.grid));
  }
  const grip=e.target.closest('[data-matrix-resize]');
  // Alt copies, and on a short note the grip covers nearly all of it.
  if(grip&&matrixSpec&&!e.altKey){
    e.preventDefault();
    const gid=grip.dataset.matrixResize,note=currentTrack().events.find(x=>x.id===gid);
    if(!note)return;
    const start=matrixPoint(e);
    if(!selection.has(gid))selection=new Set([gid]);
    selectNote(gid,false,true,true);
    $('matrix').setPointerCapture(e.pointerId);
    const held=heldEvents(gid);
    lenDrag={pointer:e.pointerId,id:gid,start,original:{...note},held,pending:held.filter(n=>!n.type)};
    return;
  }
  const pitchEl=e.target.closest('[data-matrix-note],[data-matrix-room]')||grip;
  if(!pitchEl){
    if(!matrixSpec)return;
    const point=matrixPoint(e);
    if(point.x<matrixSpec.label)return;
    e.preventDefault();
    $('matrix').setPointerCapture(e.pointerId);
    marquee={pointer:e.pointerId,start:point,additive:e.ctrlKey||e.metaKey,moved:false};
    return;
  }
  e.preventDefault();
  const id=hitId;
  const start=matrixPoint(e);
  if(!selection.has(id))selection=new Set([id]);
  selectNote(id,true,true,true);
  const fresh=$('matrix').querySelector(`[data-matrix-note="${id}"]`);
  const n=currentNote();
  if(!fresh||!n)return;
  $('matrix').setPointerCapture(e.pointerId);
  const held=movedEvents(id);
  dragNote={pointer:e.pointerId,id,start,pitch:n.pitch,tick:held.find(x=>x.id===id).tick,moved:false,sounded:n.pitch,held,pending:held};
fresh.classList.add('dragging');
});
$('matrix').addEventListener('pointermove',e=>dragInMatrix(e));
function dragInMatrix(e){
  if(e.pointerId!==undefined&&[lenDrag,marquee,dragNote].some(d=>d?.pointer===e.pointerId))
    lastDrag={pointerId:e.pointerId,clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,altKey:e.altKey};
  if(lenDrag&&lenDrag.pointer===e.pointerId){
    const {original,start}=lenDrag,delta=(matrixPoint(e).y-start.y)/matrixSpec.scale,step=state.snap?state.grid:1;
    const length=Math.abs(delta)<step/2?original.length:justShort(Math.max(Math.min(24,step),Math.round((original.length+delta)/step)*step),step);
    lenDrag.pending=resizeHeld(lenDrag.held,original,length,step,matrixSpec.tickEnd);
    previewEvents(lenDrag.pending);
    return;
  }
  if(marquee&&marquee.pointer===e.pointerId){
    const point=matrixPoint(e),box=$('matrixMarquee');
    marquee.moved=true;marquee.end=point;
    if(box){
      box.setAttribute('x',String(Math.min(marquee.start.x,point.x)));
      box.setAttribute('y',String(Math.min(marquee.start.y,point.y)));
      box.setAttribute('width',String(Math.abs(point.x-marquee.start.x)));
      box.setAttribute('height',String(Math.abs(point.y-marquee.start.y)));
      box.setAttribute('visibility','visible');
    }
    return;
  }
  if(!dragNote||dragNote.pointer!==e.pointerId)return;
  const point=matrixPoint(e);
  let dx=point.x-dragNote.start.x,dy=point.y-dragNote.start.y;
  // Shift keeps to one direction, the one gone furthest in on the screen.
  if(e.shiftKey){
    const across=Math.abs(dx)*$('matrix').getBoundingClientRect().width/matrixSpec.width;
    if(across>Math.abs(dy))dy=0;else dx=0;
  }
  if(Math.abs(dx)+Math.abs(dy)>3)dragNote.moved=true;
  if(!dragNote.moved)return;
  const {held}=dragNote,notes=held.filter(n=>!n.type&&!n.follows);
  const pitches=notes.map(n=>n.pitch),ticks=(e.altKey?held.filter(n=>!n.follows):held).map(n=>n.tick);
  // The note under the pointer stays on show; the others only have to be notes.
  const dp=clamp(clamp(Math.round(dx/matrixSpec.cell),Math.min(0,matrixSpec.min-dragNote.pitch),Math.max(0,matrixSpec.max-dragNote.pitch)),
    -Math.min(...pitches),127-Math.max(...pitches));
  const dt=clamp(snapMove(dragNote.tick,dy/matrixSpec.scale,state.snap?state.grid:1),-Math.max(0,Math.min(...ticks)),matrixSpec.tickEnd-1-Math.max(...ticks));
  dragNote.pending=held.map(n=>n.follows&&e.altKey?n:n.type?{...n,tick:n.tick+dt}
    :{...n,pitch:n.follows?n.pitch:n.pitch+dp,tick:n.tick+dt,length:Math.min(n.length,matrixSpec.tickEnd-n.tick-dt)});
  if(dragNote.pitch+dp!==dragNote.sounded){dragNote.sounded=dragNote.pitch+dp;
    if(!engine.playing){
      const moving=new Map(dragNote.pending.map(n=>[n.id,n])),mine=moving.get(dragNote.id);
      if(prefs.chord)soundNote({...mine,length:Math.max(mine.length,PPQ/2)},heardNotes().map(n=>moving.get(n.id)||n));
      else sound(dragNote.sounded+currentTrack().transpose,90,PPQ/4,currentTrack().instrument);
    }}
  previewEvents(dragNote.pending);
}
// Near the top or bottom edge the matrix scrolls along, so that a note can be
// dragged further than what is on show.
let lastDrag=null;
function scrollWhileDragging(){
  if(!lastDrag)return;
  if(!lenDrag&&!dragNote?.moved&&!marquee?.moved){if(!lenDrag&&!dragNote&&!marquee)lastDrag=null;return;}
  const area=$('matrixScroll'),r=area.getBoundingClientRect(),before=area.scrollTop;
  const over=Math.min(0,lastDrag.clientY-r.top-24)+Math.max(0,lastDrag.clientY-r.bottom+24);
  if(!over)return;
  area.scrollTop+=clamp(over/2,-24,24);
  if(area.scrollTop!==before)dragInMatrix(lastDrag);
}
$('matrix').addEventListener('pointerup',e=>{
  if(lenDrag&&lenDrag.pointer===e.pointerId){
    const d=lenDrag;lenDrag=null;
    try{$('matrix').releasePointerCapture(e.pointerId);}catch{}
    return commitLengths(d.held,d.pending);
  }
  if(marquee&&marquee.pointer===e.pointerId){
    const m=marquee;marquee=null;
    try{$('matrix').releasePointerCapture(e.pointerId);}catch{}
    if(!m.moved||!m.end){selection=new Set();renderEvents();stepTo(stepOn(m.start.y/matrixSpec.scale,0));return;}
    const x0=Math.min(m.start.x,m.end.x),x1=Math.max(m.start.x,m.end.x);
    const y0=Math.min(m.start.y,m.end.y),y1=Math.max(m.start.y,m.end.y);
    const picked=m.additive?new Set(selection):new Set();
    for(const n of heardNotes()){
      if(n.pitch<matrixSpec.min||n.pitch>matrixSpec.max)continue;
      const nx=matrixSpec.label+(n.pitch-matrixSpec.min)*matrixSpec.cell;
      const ny=n.tick*matrixSpec.scale,nh=Math.max(3,n.length*matrixSpec.scale);
      if(nx+matrixSpec.cell>=x0&&nx<=x1&&ny+nh>=y0&&ny<=y1)picked.add(n.id);
    }
    selection=picked;
    if(picked.size)state.noteId=Array.from(picked)[0];
    renderEvents();
    message(picked.size?`${picked.size} note${picked.size===1?'':'s'} selected.`:'Selection cleared.');
    return;
  }
  if(!dragNote||dragNote.pointer!==e.pointerId)return;const drag=dragNote;dragNote=null;
  try{$('matrix').releasePointerCapture(e.pointerId);}catch{}
  if(!drag.moved){selection=new Set([drag.id]);renderEvents();return;}
  if(e.altKey)for(const key of ['held','pending'])drag[key]=drag[key].filter(n=>!n.follows);
  const many=drag.held.length>1?`${drag.held.length} events`:'';
  if(!e.altKey)return commitEvents(many?`${many} moved.`:'Note moved.',drag.held,drag.pending);
  if(sameEvents(drag.held,drag.pending))return renderEvents();
  change(many?`${many} copied.`:'Note copied.',()=>{
    const ids=pasteEvents(currentTrack(),drag.pending.map(({playedAt,by,...n})=>n),0);
    selection=new Set(ids);state.noteId=ids[0];
  });
  revealSelectedRow();
});
function cancelMatrixDrag(){
  if(!dragNote&&!lenDrag&&!marquee)return false;
  dragNote=null;lenDrag=null;marquee=null;renderEvents();return true;
}
$('matrix').addEventListener('pointercancel',cancelMatrixDrag);
window.addEventListener('blur',cancelMatrixDrag);
$('helpButton').onclick=()=>$('help').showModal();$('closeHelp').onclick=()=>$('help').close();
$('help').addEventListener('click',e=>{if(e.target===$('help')){const r=$('help').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('help').close();}});
// SAVING. `state.file.handle` is the file this song lives in. Every song opened or
// begun has a `file` of its own, which follows UNDO along with it, so that saving
// never writes one song over another. A browser without
// file dialogs (Brave, unless told otherwise) puts the file among the downloads.
const RSON_TYPE=[{description:'reCreator song',accept:{'application/json':['.rson']}}];
const songName=()=>(state.file.handle?.name||$('sessionName').textContent.replace(/^(ELISE SESSIONS \/ DEMO|NEW SONG)$/,'')||state.song.title||'reCreator')
  .replace(/\.(rson|son|json)$/i,'').replace(/[\\/:*?"<>|]+/g,'_').trim()||'reCreator';
function download(data,name,type){
  const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
// The place the user picks, null for Cancel, or undefined where there is no dialog.
async function askWhere(suggestedName,types){
  if(!window.showSaveFilePicker)return undefined;
  try{return await window.showSaveFilePicker({suggestedName,types});}
  catch(error){return error.name==='AbortError'?null:undefined;}
}
async function writeFile(handle,data){const out=await handle.createWritable();await out.write(data);await out.close();}
async function saveSong(elsewhere=false){
  let text;
  try{text=saveRson(state.song,{localMutes:{},leftLocator:songLocators().left,rightLocator:songLocators().right});}
  catch(error){return message('Save failed: '+error.message);}
  const file=state.file,name=`${songName()}.rson`,saved=workText();
  const handle=!elsewhere&&file.handle||await askWhere(name,RSON_TYPE);
  if(handle===null)return message('Not saved.');
  const starts=isAutoload(handle?.name||name);
  try{
    if(starts)text=autoloadText(text);
    if(handle){await keepWhatWas(handle,text);await writeFile(handle,text);file.handle=handle;}
    else download(text,name,'application/json');
  }catch(error){return message(`Save failed: ${error.message} Save As lets you choose another place.`);}
  file.saved=saved;keepWork();
  setSessionName(handle?.name||name);
  // The time shows that a save without a dialog did happen.
  if(starts)return message(autoloadSaved(handle));
  message(handle?`Saved in ${handle.name} at ${new Date().toTimeString().slice(0,8)}.`:`Saved as ${name} among your downloads.`);
}
// A song saved as AUTOLOAD.rson is what reCreator starts with, when it lies in the same
// folder. The settings of the browser go with it, to another computer for example.
const autoloadSaved=handle=>`AUTOLOAD.rson is saved${handle?'':' among your downloads'}. Keep it in the same folder as START-reCreator.html, and every start begins with it.${handle?'':' If the browser put a number in the name, delete the old one and take the number away.'}`;
function autoloadText(text){
  const room={},saved=Date.now();
  try{for(const key of ROOM_STORES){const value=localStorage.getItem(key);if(value!==null)room[key]=value;}localStorage.setItem(SEEN_STORE,String(saved));}catch{/* no storage */}
  const whole=wrapAutoload(text,room,saved);
  autoload=JSON.parse(plainRson(whole));
  return whole;
}
async function saveAutoload(){
  const name='AUTOLOAD.rson';
  try{
    const plain=saveRson(setupOnly(state.song,currentPattern()));
    const handle=await askWhere(name,RSON_TYPE);
    if(handle===null)return message('Not saved.');
    if(handle&&!isAutoload(handle.name))return message('Not saved. It has to be named AUTOLOAD.rson to be found.');
    const text=autoloadText(plain);
    if(handle){await keepWhatWas(handle,text);await writeFile(handle,text);}else download(text,name,'application/json');
    message(autoloadSaved(handle));
  }catch(error){message(`Save failed: ${error.message}`);}
}
// UNSAVED WORK. A tab can be closed by mistake, and a computer can stop. So the browser
// keeps what is not in a file yet, and it is back when reCreator opens again.
let workTimer=null,workKey=null,workKept=true;
const store=(()=>{try{return window.localStorage;}catch{return null;}})();
// Which cables are connected is not the user's work, so that does not count.
function workText(){
  const {song}=JSON.parse(saveRson(state.song));
  if(song.studio){delete song.studio.outputs;if(Object.values(song.studio).every(x=>!Object.keys(x||{}).length))delete song.studio;}
  return JSON.stringify(song);
}
const unsaved=()=>state.file.saved!==undefined&&workText()!==state.file.saved;
const wholeText=()=>JSON.stringify(JSON.parse(saveRson(state.song,{localMutes:{},leftLocator:songLocators().left,rightLocator:songLocators().right})));
function noteWork(){
  try{state.file.saved??=workText();}catch{return;}
  workTimer??=setTimeout(keepWork,1500);
}
function keepWork(){
  clearTimeout(workTimer);workTimer=null;
  try{
    const changed=workText()!==state.file.saved;
    $('sessionName').classList.toggle('unsaved',changed);$('sessionName').title=changed?'Changed since it was saved. The browser keeps it until then.':'';
    if(!changed){workKept=true;if(workKey)store?.removeItem(workKey);return;}
    workKept=Boolean(workKey&&store&&keepSong(store,workKey,{name:$('sessionName').textContent,text:wholeText()}));
  }catch{workKept=false;}
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')keepWork();});
window.addEventListener('beforeunload',e=>{keepWork();if(!workKept)e.preventDefault();});
// What a file held goes to the earlier versions before it is written over.
async function keepWhatWas(handle,text){
  try{
    const file=await handle.getFile(),was=await file.text();
    if(store&&was&&was!==text){openRson(was);keepBefore(store,{name:handle.name.replace(/\.rson$/i,''),at:file.lastModified,text:JSON.stringify(JSON.parse(plainRson(was)))});}
  }catch{/* a new file, or not a song */}
}
// Each tab has a place of its own and holds a lock on it, so another tab can tell what
// was left behind from what is being worked on.
async function findWork(){
  if(!store)return;
  const locks=navigator.locks,mine=()=>`tab${Date.now().toString(36)}${Math.random().toString(36).slice(2,8)}`;
  let id=null;try{id=sessionStorage.getItem('recreator.tab');}catch{/* no storage */}
  const known=id,hold=name=>new Promise(done=>{
    if(!locks)return done(true);
    const wait=new AbortController(),timer=setTimeout(()=>wait.abort(),1000);
    locks.request(WORK+name,{signal:wait.signal},()=>{clearTimeout(timer);done(true);return new Promise(()=>{});}).catch(()=>done(false));
  });
  // A duplicated tab begins with the name of the first.
  if(!id||!await hold(id)){id=mine();await hold(id);}
  try{sessionStorage.setItem('recreator.tab',id);}catch{/* no storage */}
  const held=locks?new Set((await locks.query()).held.map(l=>l.name)):null;
  const left=keptSongs(store,WORK).filter(x=>x.key===WORK+id||held&&!held.has(x.key));
  workKey=WORK+id;
  // Whoever has begun on something else already is not interrupted.
  const back=past.length?null:left[0];
  for(const item of left)if(item!==back){keepBefore(store,item);store.removeItem(item.key);}
  if(!back)return keepWork();
  try{showSong(openRson(back.text),{saved:''},back.name,'Your song is back as you left it.');}
  catch{store.removeItem(back.key);return;}
  keepWork();if(back.key!==workKey)store.removeItem(back.key);
  message(`Not saved last time, so here it is as you left it ${stamp(back.at)}. UNDO starts without it.`);
}
const stamp=at=>{const d=new Date(at);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;};
$('saveRson').onclick=()=>saveSong();
$('saveAs').onclick=()=>saveSong(true);
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.key.toLowerCase()!=='s')return;
  e.preventDefault();if(document.querySelector('dialog[open]'))return;
  if(document.activeElement?.matches('input,textarea'))document.activeElement.blur();   // take what was just typed
  saveSong(e.shiftKey);
});
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||e.shiftKey||e.key.toLowerCase()!=='o')return;
  e.preventDefault();if(!document.querySelector('dialog[open]')&&!rec)$('openSong').click();
});
let sonPending=null;
$('closeSon').onclick=()=>{sonPending=null;$('sonDialog').close();};
$('sonCancel').onclick=()=>{sonPending=null;$('sonDialog').close();};
// Where the events were, by pattern.
function whereLost(list){
  const patterns=[...new Set(list.map(x=>x.pattern))],shown=patterns.slice(0,6).map(p=>{const tracks=list.filter(x=>x.pattern===p).map(x=>pad(x.track));
    return `pattern ${pad(p)}, track${tracks.length===1?'':'s'} ${tracks.join(', ')}`;});
  return `They are in ${shown.join('; ')}${patterns.length>6?` and ${patterns.length-6} more pattern${patterns.length===7?'':'s'}`:''}`;
}
async function openSonFile(file){
  let found;
  try{found=inspectSon(new Uint8Array(await file.arrayBuffer()),file.name);}
  catch(error){message(error.message);return;}
  sonPending=found;
  const r=found.report;
  const line=(a,b,c)=>`<tr><td>${esc(a)}</td><td>${esc(String(b))}</td><td><small>${esc(c||'')}</small></td></tr>`;
  const rows=[
    line('Patterns',r.patterns,''),
    line('Tracks with notes',r.tracks,''),
    line('Notes',r.notes,''),
    line('Other events',r.otherTotal||'none',r.otherTotal?`${r.otherEvents.map(o=>`${o.count} ${o.name}`).join(', ')}`:''),
    line('Track settings',r.settings.length||r.ghosts||r.hidden?'yes':'none',[r.ghosts&&`${r.ghosts} ghost${r.ghosts===1?'':'s'}`,r.hidden&&`${r.hidden} hidden`,...r.settings.map(x=>`${x.name} on ${x.count}`)].filter(Boolean).join(', ')),
    line('Arrange entries',r.entries,`chains ${r.chains.join(', ')}`),
    line('MIDI ports used',r.ports.join(', '),
      `${r.portPlan.pairs} channels in use; connect the ports in MIDI STUDIO`),
    line('Channel names',r.channelNames||'none',r.channelNames?'amber until you keep or change them in MIDI STUDIO':''),
    line('Notes in the notepad',r.notepad?'yes':'none',r.notepad?'open them with Notes':''),
    line('Pre-roll',r.preRollBars?`${r.preRollBars} bar`:'none','a bar before 1, for setup data'),
    line('Stop marker',r.stopMarker?'yes':'no','pattern 00 ends the song'),
    line('Per-occurrence mutes',`${r.mutes.rows-r.mutes.all_on} of ${r.mutes.rows}`,
      r.mutes.verdict==='corroborated'
        ? 'the reading holds up on this file'
        : r.mutes.verdict==='suspect'
          ? 'every entry plays every track, which is what a failed reading looks like'
          : 'varied, but without strong corroboration'),
  ];
  const notes=[],lost=r.unread.reduce((n,x)=>n+x.count,0);
  if(r.confidence==='doubtful')
    notes.push('This file does not begin like other .SON files, so much of it may be wrong.');
  const warned=r.warnings.filter(w=>w.area!=='event types');
  if(warned.length)notes.push(warned.map(w=>w.count>1?`${w.message} (${w.count} times)`:w.message).join(' '));
  notes.push(`${r.unmapped.join(' and ')} is not read. Tracks that used it play as they were recorded.`,'Listen to the mutes in Arrange. They have not been checked against an Atari.');
  $('sonReport').innerHTML=`<p><b>${esc(r.name)}</b></p><table id="timingTable"><tbody>${rows.join('')}</tbody></table>`+
    (r.portPlan.fits&&r.ports.some(p=>p!=='A')
      ?'<label class="son-fold"><input type="checkbox" id="sonFold"> I only have one synth: move everything to port A and renumber the channels</label>':'')+
    (lost?`<p class="son-lost"><b>${lost} event${lost===1?'':'s'} could not be read and ${lost===1?'was':'were'} left out.</b> ${esc(whereLost(r.unread))}. Mutes, tempo changes or score symbols put in on the Atari can be among them. The rest of the song is not affected.</p>`:'')+
    notes.map(n=>`<p class="small-note">${esc(n)}</p>`).join('');
  $('sonDialog').showModal();
}
$('sonOpen').onclick=()=>{
  if(!sonPending)return;
  const loaded=sonPending;sonPending=null;
  if($('sonFold')?.checked)applyPortPlan(loaded.song,loaded.report.portPlan);
  $('sonDialog').close();
  engine.stop();engine.setLoop(false);
  change('SON file opened. Undo restores the previous project.',()=>{
    state.song=loaded.song;state.file={};
    Object.assign(state,freshLocators,{leftLocator:0});
    state.entryId=state.song.arrangement[0]?.id||null;
    state.patternId=currentEntry()?.patternId||state.song.patterns[0].id;
    state.trackId=1;state.noteId=null;selection=new Set();state.scope='arrange';
    reserveSongIds(state.song);
  });
  setSessionName(loaded.report.name);showWantedNotes();
};
// One Open for songs and MIDI files. The name says which it is.
// BON and BID are the backups that the Atari made of a song and a MIDI file.
const MIDI_NAME=/\.(mid|midi|bid|smf|rmi|kar)$/i,SON_NAME=/\.[sb]on$/i;
const SONG_TYPES=[{description:'Songs and MIDI files',accept:{'application/json':['.rson'],'application/octet-stream':['.son','.bon','.bid'],'audio/midi':['.mid','.midi']}}];
const openAny=(file,handle=null)=>MIDI_NAME.test(file.name)?openMidiFile(file):leaveSong(()=>SON_NAME.test(file.name)?openSonFile(file):openSong(file,handle));
// A MIDI file does not replace the song. It comes into the pattern, and UNDO takes it out.
async function openMidiFile(file){
  let found;
  try{found=readMidiFile(new Uint8Array(await file.arrayBuffer()));}
  catch(error){return message(error.message);}
  if(rec)return message('Stop recording first.');
  let placed=null;
  change('MIDI file brought in.',()=>{
    placed=null;
    const result=placeMidi(state.song,currentPattern().id,state.trackId,found,file.name.replace(/\.[^.]+$/,''));
    state.patternId=result.pattern.id;state.trackId=result.tracks[0];state.noteId=null;selection=new Set();
    placed=result;
  });
  if(!placed)return;
  // Nothing in the song plays a new pattern yet, so PATTERN is where it is heard.
  if(state.scope==='arrange'&&!state.song.arrangement.some(e=>e.patternId===placed.pattern.id)){$('scopePattern').click();selectPattern(placed.pattern.id);}
  resetEditorScroll();
  const {pattern,tracks,left,blank,bpm}=placed;
  message(`${file.name} is on ${tracks.length===1?`track ${pad(tracks[0])}`:`${tracks.length} tracks`} of pattern ${pad(pattern.number)}.`+
    (left>0?` ${left} more track${left===1?'':'s'} did not fit.`:'')+
    (!blank&&bpm&&Math.abs(bpm-state.song.bpm)>.01?` It was made at ${bpmText(bpm)} BPM; the song keeps ${bpmText(state.song.bpm)}.`:''));
}
// Files dropped on the window open as with Open. On a track, a MIDI file goes there.
const holdsFiles=e=>e.dataTransfer?.types?.includes('Files');
const fileRow=e=>e.target.closest?.('#trackList [data-track]');
const unmarkRows=()=>{for(const el of $('trackList').querySelectorAll('.drop-track'))el.classList.remove('drop-track');};
document.addEventListener('dragover',e=>{
  if(!holdsFiles(e))return;
  e.preventDefault();e.stopPropagation();unmarkRows();
  const open=document.querySelector('dialog[open]');
  e.dataTransfer.dropEffect=open||rec?'none':'copy';if(!open&&!rec)fileRow(e)?.classList.add('drop-track');
},true);
document.addEventListener('dragleave',e=>{if(holdsFiles(e)&&!e.relatedTarget)unmarkRows();},true);
document.addEventListener('drop',async e=>{
  if(!holdsFiles(e))return;
  e.preventDefault();e.stopPropagation();unmarkRows();
  if(document.querySelector('dialog[open]'))return;
  if(rec)return message('Stop recording first.');
  const files=[...e.dataTransfer.files],row=fileRow(e);
  // Save can write to the same file afterwards. This must be asked for before anything waits.
  const handled=[...e.dataTransfer.items].find(i=>i.kind==='file')?.getAsFileSystemHandle?.();
  if(row)selectTrack(Number(row.dataset.track));
  const midis=files.filter(f=>MIDI_NAME.test(f.name));
  if(midis.length){for(const file of midis)await openMidiFile(file);return;}
  if(!/\.(rson|[sb]on|json)$/i.test(files[0]?.name||''))return message('Drop a reCreator song, a .SON or a MIDI file.');
  openAny(files[0],await Promise.resolve(handled).catch(()=>null)||null);
},true);
$('openSong').onclick=async()=>{
  if(!window.showOpenFilePicker)return $('songFile').click();
  let handle;
  try{[handle]=await window.showOpenFilePicker({types:SONG_TYPES});}
  catch(error){if(error.name!=='AbortError')$('songFile').click();return;}
  openAny(await handle.getFile(),handle);
};
$('songFile').onchange=e=>{
  const file=e.target.files?.[0];if(!file)return;e.target.value='';
  return openAny(file);
};
async function openSong(file,handle=null){
  try{
    showSong(openRson(await file.text()),{handle},file.name); // Validated before anything is touched.
  }catch(err){message('Open failed: '+err.message);}
}
function showSong(loaded,file,name,label='RSON project opened. Undo restores the previous project.'){
  setSessionName(name);
  engine.stop();engine.setLoop(false);
  change(label,()=>{
    state.song=loaded.song;state.file=file;
    Object.assign(state,freshLocators);state.leftLocator=loaded.session.leftLocator;state.rightLocator=loaded.session.rightLocator;
    state.entryId=state.song.arrangement[0]?.id||null;
    state.patternId=currentEntry()?.patternId||state.song.patterns[0].id;
    state.trackId=1;state.noteId=null;selection=new Set();state.scope='arrange';
    reserveSongIds(state.song);
  });
  engine.seek(engine.timeline.start||0);resetEditorScroll();connectSong();showWantedNotes();
}
// The manual's Load System: another song's setup, without its music.
async function pickSong(run){
  if(window.showOpenFilePicker)try{const [handle]=await window.showOpenFilePicker({types:[{description:'Songs',accept:{'application/json':['.rson'],'application/octet-stream':['.son','.bon']}}]});return run(await handle.getFile());}
  catch(error){if(error.name==='AbortError')return;}
  const input=document.createElement('input');input.type='file';input.accept='.rson,.son,.bon';
  input.onchange=()=>{if(input.files[0])run(input.files[0]);};input.click();
}
async function setupFrom(file){
  try{
    const from=SON_NAME.test(file.name)?inspectSon(new Uint8Array(await file.arrayBuffer()),file.name).song:openRson(await file.text()).song;
    let taken=[];
    change('Setup taken from another song.',()=>{taken=takeSetup(state.song,from);});
    connectSong();
    message(taken.length?`From ${file.name}: ${taken.join(', ')}. The music is untouched.`:`${file.name} has no setup to take.`);
  }catch(error){message('Open failed: '+error.message);}
}
rightClick($('openSong'),()=>[
  ['BEFORE THE LAST SAVE'],
  ...(store?keptSongs(store,BEFORE):[]).map(x=>[x.name,stamp(x.at),rec?'stop recording first':'',()=>leaveSong(()=>{
    try{showSong(openRson(x.text),{saved:''},`${x.name} earlier`);message(`${x.name} as it was ${stamp(x.at)}. Save asks where to put it.`);}catch(error){message('Open failed: '+error.message);}})]),
  ['FROM ANOTHER SONG'],
  ['Take its setup\u2026','no music',rec?'stop recording first':'',()=>pickSong(setupFrom)],
]);
$('exportMidi').onclick=()=>saveMidi(state.song,songName(),'with the current Arrange mutes');
rightClick($('exportMidi'),()=>{
  const p=currentPattern();
  return [['MIDI FILE OF'],[`Pattern ${pad(p.number)}`,p.name||'',p.tracks.some(t=>trackHasEvents(t)||t.ghostOf)?'':'it is empty',()=>saveMidi(patternAlone(state.song,p),`${songName()} ${pad(p.number)}${p.name?` ${p.name}`:''}`.replace(/[\\/:*?"<>|]+/g,'_'),'with all the tracks of the pattern')]];
});
async function saveMidi(song,called,how){
  try{
    const bytes=exportMidi(song),name=`${called}.mid`;
    const handle=await askWhere(name,[{description:'MIDI file',accept:{'audio/midi':['.mid']}}]);
    if(handle===null)return message('Not exported.');
    if(handle)await writeFile(handle,bytes);else download(bytes,name,'audio/midi');
    message(`MIDI exported ${handle?`to ${handle.name}`:'to your downloads'}, ${how}.`);
  }catch(e){message('Export failed: '+e.message);}
}
let typedIn=null;
document.addEventListener('input',e=>{typedIn=e.target.matches?.('input:not([type=checkbox]),textarea')?e.target:null;},true);
document.addEventListener('change',()=>{typedIn=null;},true);
document.addEventListener('focusout',()=>{typedIn=null;},true);
// Working in the editor or a list takes the keys away from the field used last.
// Dragging suppresses the browser's own way of doing that.
document.addEventListener('pointerdown',e=>{
  const field=document.activeElement;
  if(field?.matches?.('input,select,textarea')&&!field.closest('dialog')&&!field.contains(e.target)&&e.target.closest?.('#matrix,#eventRows,#keyboard')&&!e.target.closest('input,select'))field.blur();
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&beamDrag){e.preventDefault();finishBeamDrag(true);return;}
  if(e.key==='Escape'&&arrangeDrag){e.preventDefault();finishArrangeDrag(true);return;}
  if(arrangeDrag?.moved)return;
  if(e.key==='Escape'&&(endStroke(true)||endLaneDrag(true)||cancelMatrixDrag())){e.preventDefault();return;}
  if(e.key==='Escape'&&timeDrag){e.preventDefault();finishTimeDrag(true);return;}
  if(timeDrag||stroke)return;
  if($('help').open)return;
  const input=e.target.closest('input,select,textarea,[contenteditable]');
  // In a field where something has been typed, Ctrl Z belongs to the typing.
  const undoing=(e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==='z',redoing=e.ctrlKey&&!e.altKey&&e.key.toLowerCase()==='y';
  if((undoing||redoing)&&!(input&&input===typedIn)&&!document.querySelector('dialog[open]')){
    e.preventDefault();cancelMatrixDrag();history(undoing&&!e.shiftKey);return;}
  if(input||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.shiftKey&&e.code==='Space'){e.preventDefault();return $('drop').click();}
  if(e.shiftKey&&e.key==='Enter'){e.preventDefault();return keepPlayed();}
  if(e.key==='*'){e.preventDefault();return $('record').click();}
  if(e.key==='/'){e.preventDefault();return $('punch').click();}
  if(!e.repeat&&e.key.toLowerCase()==='r'){e.preventDefault();return recordKey(false);}
  if(!e.repeat&&!e.shiftKey&&['q','g'].includes(e.key.toLowerCase())){e.preventDefault();return timingKey(e.key.toLowerCase()==='q'?'quantize':'groove');}
  if(!e.repeat&&!e.shiftKey&&e.key.toLowerCase()==='v'){e.preventDefault();return accentsKey();}
  if(!e.repeat&&!e.shiftKey&&e.key.toLowerCase()==='m'){e.preventDefault();return showMixer($('mixer').hidden);}
  if(!e.repeat&&e.key.toLowerCase()==='d'){e.preventDefault();return $('autodrop').click();}
  if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();togglePlay();}
  if(!e.repeat&&!e.shiftKey&&e.key.toLowerCase()==='n'){e.preventDefault();return normalizePicked();}
  if(!e.repeat&&!e.shiftKey&&e.key.toLowerCase()==='f'){e.preventDefault();return fixPicked();}
  if(e.key.toLowerCase()==='e')toggleEditor();
});
window.addEventListener('pagehide',()=>engine.stop());

// MIXER. A fader sends at once. Let go, it is where the channel begins from now on;
// while recording, its movements go into the track instead, and nothing else changes.
let mixControl=7,mixSpec=null,faderStroke=null;
const mixGroup=new Set(),mixOthers=new Set();
// Where a fader was left while the song has movements of its own for it: it stays there
// until the next of them. 'A:0/7' -> {value, after}
const faderHeld=new Map();
let mixRunning=false;
const mixMoves=number=>{
  if(mixSpec.timeline!==engine.timeline){mixSpec.timeline=engine.timeline;mixSpec.moves=new Map();}
  if(!mixSpec.moves.has(number))mixSpec.moves.set(number,movementsOf(engine.timeline,number));
  return mixSpec.moves.get(number);
};
// undefined where neither the mixer nor the song has set anything.
function faderValue(key,number,tick=engine.getPosition()){
  const last=movementAt(mixMoves(number).get(key),tick),held=faderHeld.get(`${key}/${number}`);
  if(held){if(held.after===last?.eventId)return held.value;faderHeld.delete(`${key}/${number}`);}
  return last?.data2??state.song.mix?.[key]?.[number];
}
const stripTitle=strip=>`${strip.port} ${strip.channel+1} ${channelLabel(state.song,strip.port,strip.channel)}`.trim();
function showMixer(open){
  $('mixer').hidden=!open;$('openMixer').setAttribute('aria-pressed',String(open));
  if(open){renderMixer();$('mixer').scrollIntoView({behavior:'auto',block:'nearest'});}
}
$('openMixer').onclick=()=>showMixer($('mixer').hidden);
$('closeMixer').onclick=()=>showMixer(false);
// The same number can be called different things on different channels. The first name is shown.
const everyName=()=>Object.values(state.song.controllers||{}).flatMap(Object.entries).map(([n,name])=>[Number(n),name]);
const faderName=n=>everyName().find(([x])=>x===n)?.[1]||mixName(n);
function renderMixer(){
  if($('mixer').hidden)return;
  const strips=mixStrips(state.song);
  for(const key of mixGroup)if(!strips.some(s=>s.key===key))mixGroup.delete(key);
  const choices=[...new Set([...MIX_CONTROLS,...everyName().map(([n])=>n),...mixOthers,mixControl])];
  $('mixerControl').innerHTML=choices.map(n=>`<option value="${n}"${n===mixControl?' selected':''}>${esc(faderName(n))}</option>`).join('')+'<option value="other">Other\u2026</option>';
  $('mixerSnaps').innerHTML=(state.song.mixes||[]).map((m,i)=>`<button data-snap="${i}" title="Right-click to rename, replace or delete">${esc(m.name)}</button>`).join('')+
    `<button id="addSnap" class="quiet-button" title="Keep where ${mixGroup.size?'the grouped faders stand':'all faders stand'}">+ SNAPSHOT</button>`;
  const shape=JSON.stringify([mixControl,strips.map(stripTitle)]);
  mixSpec={strips,shape,timeline:null,moves:null,drawn:mixSpec?.shape===shape};
  if(!mixSpec.drawn&&!faderStroke){
    $('mixerStrips').innerHTML=strips.map(s=>`<div class="strip" data-strip="${s.key}"><button class="strip-group" title="Click to move it together with others">${s.port} ${s.channel+1}</button><span class="strip-moves" title="The song moves this fader"></span>`+
      `<input type="range" min="0" max="127" aria-label="${esc(faderName(mixControl))}, ${esc(stripTitle(s))}"><input class="strip-value" inputmode="numeric" aria-label="${esc(faderName(mixControl))} of ${esc(stripTitle(s))}, 0 to 127">`+
      `<span class="strip-name" title="${esc(stripTitle(s))}">${esc(channelLabel(state.song,s.port,s.channel))||'&nbsp;'}</span></div>`).join('')||'<p class="mixer-none">A channel gets its fader when a track plays on it.</p>';
    for(const el of $('mixerStrips').querySelectorAll('.strip')){
      const key=el.dataset.strip,field=el.querySelector('.strip-value');
      onWheel(field,steps=>{const now=faderValue(key,mixControl)??usualValue(mixControl);strokeFader(key,clamp(now+steps,0,127));endFaderStroke(true);});
    }
  }
  for(const el of $('mixerStrips').querySelectorAll('.strip-group'))el.setAttribute('aria-pressed',String(mixGroup.has(el.parentNode.dataset.strip)));
  moveFaders(engine.getPosition());
}
function moveFaders(tick){
  if($('mixer').hidden||!mixSpec)return;
  // Each start and stop puts every channel where the song has it.
  if(engine.playing!==mixRunning){mixRunning=engine.playing;faderHeld.clear();}
  for(const el of $('mixerStrips').querySelectorAll('.strip')){
    const key=el.dataset.strip,[slider,field]=el.querySelectorAll('input');
    const value=faderValue(key,mixControl,tick),shown=String(value??usualValue(mixControl));
    el.classList.toggle('unset',value===undefined);
    el.querySelector('.strip-moves').classList.toggle('on',mixMoves(mixControl).has(key));
    if(faderStroke?.key!==key&&slider.value!==shown)slider.value=shown;
    const text=value===undefined?'\u2013':shown;
    if(document.activeElement!==field&&field.value!==text)field.value=text;
  }
}
// One value out to its channel, and into the recording if there is one.
function sendFader(key,number,value){
  const event=mixEvent(key,number,value);
  engine.control(event);
  faderHeld.set(`${key}/${number}`,{value,after:movementAt(mixMoves(number).get(key),engine.getPosition())?.eventId});
  if(!rec?.recorder.capturing)return;
  const track=recTrack(),{type,data1,data2,port,channel}=event,same=track&&(track.port||'A')===port&&track.channel===channel;
  rec.recorder.control(engine.tickAt(performance.now())-rec.offset,{type,data1,data2,touch:true,own:same?{}:{port,channel}});
}
function strokeFader(key,value,alone=false){
  if(!faderStroke||faderStroke.key!==key){
    const keys=mixGroup.has(key)&&!alone?[...mixGroup]:[key];
    faderStroke={key,number:mixControl,start:new Map(keys.map(k=>[k,faderValue(k,mixControl)??usualValue(mixControl)])),now:new Map()};
  }
  for(const moved of moveTogether(faderStroke.start,key,value)){
    if((faderStroke.now.get(moved.key)??faderStroke.start.get(moved.key))===moved.value&&faderStroke.now.has(moved.key))continue;
    faderStroke.now.set(moved.key,moved.value);sendFader(moved.key,mixControl,moved.value);
  }
}
function endFaderStroke(turned=false){
  const s=faderStroke;faderStroke=null;if(!s?.now.size)return;
  const strip=mixSpec.strips.find(x=>x.key===s.key),changes=[...s.now].map(([key,value])=>({key,number:s.number,value}));
  const label=`${faderName(s.number)} ${s.now.get(s.key)}: ${changes.length>1?`${changes.length} channels`:strip?stripTitle(strip):s.key}.`;
  settle(label,changes,turned&&`mix/${s.key}/${s.number}`);
  const silent=engine.sink?[...new Set(changes.map(c=>c.key.slice(0,1)))].filter(port=>!portConnected(port)):[];
  if(silent.length)message(`${label} ${silentText(silent)}`);
}
function settle(label,changes,turn=''){
  if(rec?.recorder.capturing)return message(`${label} Recorded in track ${pad(rec.trackId)}.`);
  // What the song does not move stands where the mixer has it, also after an UNDO.
  for(const {key,number} of changes)if(!mixMoves(number).has(key))faderHeld.delete(`${key}/${number}`);
  const fn=()=>setMix(state.song,changes);
  if(turn)wheelChange(turn,label,fn,true);else change(label,fn,false,true);
}
$('mixerStrips').addEventListener('input',e=>{
  if(e.target.type==='range')strokeFader(e.target.closest('.strip').dataset.strip,Number(e.target.value),faderAlone);});
let faderAlone=false;
$('mixerStrips').addEventListener('pointerdown',e=>{faderAlone=e.altKey;});
$('mixerStrips').addEventListener('change',e=>{
  const key=e.target.closest('.strip').dataset.strip;
  if(e.target.type==='range'){endFaderStroke();e.target.blur();return;}
  const value=readWhole(0,127)(e.target.value.trim());e.target.blur();
  if(value===null){message('Write a number from 0 to 127.');return moveFaders(engine.getPosition());}
  strokeFader(key,value);endFaderStroke();
});
$('mixerStrips').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.strip-value'))e.target.blur();});
$('mixerStrips').addEventListener('focusin',e=>{if(e.target.matches('.strip-value'))e.target.select();});
$('mixerStrips').addEventListener('dblclick',e=>{
  if(e.target.type!=='range')return;
  strokeFader(e.target.closest('.strip').dataset.strip,usualValue(mixControl),e.altKey);endFaderStroke();});
$('mixerStrips').addEventListener('click',e=>{
  const button=e.target.closest('.strip-group');if(!button)return;
  const key=button.parentNode.dataset.strip;if(!mixGroup.delete(key))mixGroup.add(key);renderMixer();});
$('mixerControl').onchange=e=>{
  const choose=n=>{mixControl=n;mixOthers.add(n);renderMixer();};
  if(e.target.value!=='other')return choose(Number(e.target.value));
  renderMixer();
  askLine({title:'Controller',text:'The number of the controller, 0 to 127.',label:'NUMBER',read:readWhole(0,127),hint:'Write a number from 0 to 127.',run:choose});
};
rightClick($('mixerStrips'),e=>{
  const key=e.target.closest('.strip')?.dataset.strip,strip=mixSpec.strips.find(s=>s.key===key);if(!strip)return [];
  const number=mixControl,value=faderValue(key,number),track=currentTrack(),moves=(track.controls||[]).filter(movesFader(track,key,number)).length;
  const everyone=mixSpec.strips.map(s=>({key:s.key,number,value}));
  return [[stripTitle(strip),faderName(number)],
    ['All faders like this one',String(value??''),value===undefined?'not set':'',()=>{for(const c of everyone)sendFader(c.key,number,value);settle(`${faderName(number)} ${value} on every channel.`,everyone);}],
    ['Do not set it','the synth decides',state.song.mix?.[key]?.[number]===undefined?'not set':'',()=>{faderHeld.delete(`${key}/${number}`);
      change(`${stripTitle(strip)}: ${faderName(number)} is not set.`,()=>setMix(state.song,[{key,number,value:null}]),false,true);}],
    ['Delete its movements',`${moves} in track ${pad(track.id)}`,moves?'':'none',()=>change(`${moves} movements deleted from track ${pad(track.id)}.`,()=>{
      const t=currentTrack(),mine=movesFader(t,key,number);t.controls=t.controls.filter(c=>!mine(c));},false,true)]];
});
// SNAPSHOTS: every controller the mixer or the song has set, as it stands now, on the
// grouped channels or on all.
function mixNow(){
  const numbers=new Set([mixControl,...Object.values(state.song.mix||{}).flatMap(x=>Object.keys(x).map(Number)),
    ...(engine.timeline.controls||[]).filter(c=>c.type==='control'&&MIX_CONTROLS.includes(c.data1)).map(c=>c.data1)]);
  const holder={};
  setMix(holder,mixSpec.strips.filter(s=>!mixGroup.size||mixGroup.has(s.key)).flatMap(s=>[...numbers].map(number=>({key:s.key,number,value:faderValue(s.key,number)??null}))));
  return holder.mix||{};
}
function recallMix({name,mix}){
  const changes=Object.entries(mix).flatMap(([key,values])=>Object.entries(values).map(([n,value])=>({key,number:Number(n),value})));
  for(const c of changes)sendFader(c.key,c.number,c.value);
  settle(`${name}.`,changes);moveFaders(engine.getPosition());
}
$('mixerSnaps').addEventListener('click',e=>{
  const at=e.target.closest('[data-snap]')?.dataset.snap;
  if(at!==undefined)return recallMix(state.song.mixes[at]);
  if(!e.target.closest('#addSnap'))return;
  const mix=mixNow();if(!Object.keys(mix).length)return message('Move a fader first. There is nothing to keep yet.');
  const used=new Set((state.song.mixes||[]).map(m=>m.name));let n=1;while(used.has(`Mix ${n}`))n++;
  change(`Mix ${n} is kept.`,()=>{state.song.mixes=[...(state.song.mixes||[]),{name:`Mix ${n}`,mix}];},false,true);
});
rightClick($('mixerSnaps'),e=>{
  const at=Number(e.target.closest('[data-snap]')?.dataset.snap??-1),snap=state.song.mixes?.[at];if(!snap)return [];
  const put=(label,next)=>change(label,()=>{state.song.mixes=state.song.mixes.flatMap((m,i)=>i===at?next:[m]);if(!state.song.mixes.length)delete state.song.mixes;},false,true);
  return [[snap.name,'snapshot'],
    ['Rename\u2026','','',()=>askLine({title:'Name of the snapshot',text:'At most 24 characters.',label:'NAME',value:snap.name,read:t=>t.slice(0,24)||null,hint:'Write a name.',run:name=>put(`${name}.`,[{...snap,name}])})],
    ['Replace','with the faders as they stand','',()=>put(`${snap.name} is replaced.`,[{...snap,mix:mixNow()}])],
    ['Delete','','',()=>put(`${snap.name} deleted.`,[])]];
});

function frame(now){
  requestAnimationFrame(frame);scrollWhileDragging();scrollTimelineDrag();if(now-lastFrame<45)return;lastFrame=now;
  const tick=engine.getPosition(),pos=position(state.song,tick);
  const parts=positionParts(state.song,tick,state.format);
  $('position').value=steadyPosition(tick,barText(parts.bar));
  $('positionLegend').textContent=positionLegend(state.song,state.format);
  showTempo();
  const seconds=tempoMap(state.song,state.scope==='pattern'?patternTempo():null).seconds(tick);
  const ms=Math.floor(Math.abs(seconds)*1000);
  $('smpte').value=`${seconds<0?'-':'\u00a0'}${pad(Math.floor(ms/60000))}\u00a0${pad(Math.floor(ms/1000)%60)}.${String(ms%1000).padStart(3,'0')}\u00a0`;
  if(document.activeElement!==$('sigBeats'))$('sigBeats').value=state.song.beatsPerBar;
  if(document.activeElement!==$('sigUnit'))$('sigUnit').value=state.song.beatUnit||4;
  const sounding=engine.playing?engine.timeline.notes.filter(n=>n.tick<=tick&&n.tick+n.length>tick):[];
  const meters=new Map();for(const n of sounding)if(n.patternId===state.patternId)meters.set(n.trackId,Math.max(meters.get(n.trackId)||0,n.velocity));
  for(const el of $('trackList').querySelectorAll('[data-meter]'))el.style.width=`${(meters.get(Number(el.dataset.meter))||0)/127*100}%`;
  const activeEntries=state.scope==='arrange'&&engine.playing?state.song.arrangement.filter(e=>tick>=entryPoint(e)&&tick<effectiveEnd(state.song,e)):[];
  const activeIds=new Set(activeEntries.map(e=>e.id));
  for(const el of $('arrangeGrid').querySelectorAll('[data-entry]'))el.classList.toggle('playing',activeIds.has(el.dataset.entry));
  drawNow(tick,activeIds);moveFaders(tick);showMutes();
  if(rec?.draw&&now-rec.drawn>400&&!isDragging()){rec.draw=false;rec.drawn=now;renderTracks();renderEvents();}
  // Recording stays in its own pattern while the arrangement goes by.
  if(isDragging()){/* nothing may change under the pointer */}
  else if(state.arrangeCatch&&engine.playing&&state.scope==='arrange'&&!rec){
    // Several chains can sound at once. CATCH follows the lowest of them in the
    // list, and selects it, so the Pattern and that occurrence's mutes are shown.
    const order=state.song.arrangement.slice()
      .sort((a,b)=>entryFrom(a)-entryFrom(b)||CHAINS.indexOf(a.chain)-CHAINS.indexOf(b.chain));
    const playing=order.filter(e=>activeIds.has(e.id));
    const follow=playing[playing.length-1];
    if(follow&&follow.id!==state.entryId&&follow.id!==caughtEntry){
      caughtEntry=follow.id;
      selectEntry(follow.id);
    }
    if(showsTimeline())catchTimeline(tick);
    const el=!showsTimeline()&&$('arrangeGrid').querySelector('.arr-row.playing'),area=$('arrangeGrid').parentElement;
    if(el){
      // Keep the caught entry around the middle, so what comes next is visible.
      // Near either end there is nothing to centre against, so it simply rests there.
      const middle=el.offsetTop-(area.clientHeight-el.offsetHeight)/2;
      const most=Math.max(0,area.scrollHeight-area.clientHeight);
      const want=Math.max(0,Math.min(most,middle));
      if(Math.abs(area.scrollTop-want)>1)area.scrollTop=want;
    }
  }else caughtEntry=null;
  if(!state.editor)return;
  const activeNotes=sounding.filter(n=>n.patternId===state.patternId&&n.trackId===state.trackId),noteIds=new Set(activeNotes.map(n=>n.eventId));
  for(const el of $('eventRows').querySelectorAll('[data-note]'))el.classList.toggle('note-playing',noteIds.has(el.dataset.note));
  const activePattern=activeEntries.find(e=>e.patternId===state.patternId);
  const local=state.scope==='pattern'?tick:activePattern?tick-activePattern.start:null;
  const line=$('matrixPlayhead');
  if(state.lowerView==='hyper'){moveHyperPlayhead(local);}
  else   if(line&&matrixSpec){const visible=engine.playing&&local!==null&&local<matrixSpec.tickEnd;line.setAttribute('visibility',visible?'visible':'hidden');if(visible){line.setAttribute('y1',String(local*matrixSpec.scale));line.setAttribute('y2',String(local*matrixSpec.scale));}moveLevelsPlayhead(visible?local*matrixSpec.scale:null);}
  if(state.follow&&engine.playing&&!isDragging()){
    const target=activeNotes[0];
    if(target){
      const row=$('eventRows').querySelector(`[data-note="${target.eventId}"]`),area=$('eventListScroll');
      if(row){const r=row.getBoundingClientRect(),a=area.getBoundingClientRect();
        if(r.top<a.top+34)area.scrollTop+=r.top-a.top-35;else if(r.bottom>a.bottom)area.scrollTop+=r.bottom-a.bottom+18;}
    }
    if(local!==null&&matrixSpec&&state.lowerView!=='hyper'){const y=local*matrixSpec.scale,area=$('matrixScroll');
      if(y<area.scrollTop||y>area.scrollTop+area.clientHeight-25)area.scrollTop=Math.max(0,y-35);}
  }
}
let split=null;
$('colSplitter').addEventListener('pointerdown',e=>{
  const table=$('eventRows').closest('table'),rect=table.getBoundingClientRect();
  split={pointer:e.pointerId,rect};e.preventDefault();
  $('colSplitter').setPointerCapture(e.pointerId);$('colSplitter').classList.add('dragging');
});
window.addEventListener('pointermove',e=>{
  if(!split||split.pointer!==e.pointerId)return;
  const pct=clamp((e.clientX-split.rect.left)/split.rect.width*100,15,70);
  $('eventRows').closest('table').style.setProperty('--timecol',pct.toFixed(1)+'%');
});
function endSplit(e){if(!split||split.pointer!==e.pointerId)return;
  try{$('colSplitter').releasePointerCapture(split.pointer);}catch{}
  $('colSplitter').classList.remove('dragging');split=null;}
window.addEventListener('pointerup',endSplit);window.addEventListener('pointercancel',endSplit);

// The bar between the event list and the matrix. What one gains the other loses.
const LIST_SHARE=.354;
function shareEditor(share){
  prefs.editorSplit=share;
  document.querySelector('.event-main').style.setProperty('--list',String(share??LIST_SHARE));
}
const listShare=share=>{const height=document.querySelector('.event-main').getBoundingClientRect().height||650;
  return clamp(share,Math.min(.4,56/height),Math.max(.5,1-130/height));};
shareEditor(Number.isFinite(prefs.editorSplit)?clamp(prefs.editorSplit,.05,.9):null);
{
  const bar=$('editorSplit');let held=null;
  bar.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();held=e.pointerId;bar.classList.add('dragging');
    try{bar.setPointerCapture(e.pointerId);}catch{/* the pointer is gone already */}
  });
  bar.addEventListener('pointermove',e=>{
    if(held!==e.pointerId)return;
    const box=document.querySelector('.event-main').getBoundingClientRect();
    shareEditor(listShare((e.clientY-box.top)/box.height));
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])bar.addEventListener(type,()=>{
    if(held===null)return;
    held=null;bar.classList.remove('dragging');savePrefs();
  });
  bar.addEventListener('dblclick',()=>{shareEditor(null);savePrefs();});
  bar.addEventListener('keydown',e=>{
    const step={ArrowUp:-.05,ArrowDown:.05}[e.key];if(!step)return;
    e.preventDefault();e.stopPropagation();shareEditor(listShare((prefs.editorSplit??LIST_SHARE)+step));savePrefs();
  });
}
// The pointer in the matrix shows on the keys, with its pitch and place by name.
$('matrix').addEventListener('pointermove',e=>{
  if(!matrixSpec)return;
  const at=matrixPoint(e);if(at.x<matrixSpec.label)return leaveMatrix();
  const held=dragNote?.moved?dragNote.pending.find(n=>n.id===dragNote.id):null,step=state.snap?state.grid:1;
  const pitch=held?.pitch??clamp(matrixSpec.min+Math.floor((at.x-matrixSpec.label)/matrixSpec.cell),matrixSpec.min,matrixSpec.max);
  const tick=held?.tick??clamp(Math.floor(at.y/matrixSpec.scale/step)*step,0,matrixSpec.tickEnd-1);
  $('matrixRange').textContent=`${noteName(pitch)} at ${formatPosition(state.song,tick,state.format)}`;
  const key=$('keyboard').querySelector(`[data-key="${pitch}"]`);
  if(key?.classList.contains('over'))return;
  $('keyboard').querySelector('.over')?.classList.remove('over');key?.classList.add('over');
});
function leaveMatrix(){
  $('keyboard').querySelector('.over')?.classList.remove('over');
  if(state.lowerView==='matrix'&&matrixSpec)$('matrixRange').textContent=`${noteName(matrixSpec.min)}\u2013${noteName(matrixSpec.max)}`;
}
$('matrix').addEventListener('pointerleave',leaveMatrix);

// The top bar stays put, and what stays put below it starts where the bar ends.
const placeBelowBar=()=>document.documentElement.style.setProperty('--bar',`${$('topbar').offsetHeight}px`);
placeBelowBar();
if(typeof ResizeObserver==='function')new ResizeObserver(placeBelowBar).observe($('topbar'));

// HYPER EDIT, chapter 15 of the manual: a lane for every drum or controller, with time
// to the right and the value as height. Drawing on empty ground puts in new events on
// the lane's grid; a stroke that begins on an event only changes those that are there.
// The right button wipes them out, and Ctrl moves the whole lane up or down.
const HYPER_GRIDS=[24,32,48,64,96,128,192];
let hyperSpec=null,stroke=null,laneDrag=null;
const laneGrid=lane=>lane?.grid||state.grid;
const laneLength=lane=>lane?.length||24;
const laneName=lane=>lane.name||laneTitled(lane.key,hasUsualDrums(state.song,currentTrack()));
const continuous=key=>!isNoteLane(key);
function laneBeams(held,lane,index){
  const {scale,laneHeight:h,tickEnd}=hyperSpec,events=inLane(held,lane.key).sort((a,b)=>a.tick-b.tick);
  const top=index*h,room=h-8,out=[],wide=clamp(laneGrid(lane)*scale*.8,3,14);
  events.forEach((n,i)=>{
    const x=n.tick*scale,next=events.slice(i+1,i+9).find(m=>m.tick>n.tick)?.tick??Infinity,gap=(Math.min(next,tickEnd)-n.tick)*scale;
    const tall=Math.max(2,valueOf(n)/127*room),y=top+h-3-tall;
    // A controller stays where it is until the next one, so its level is drawn on.
    if(continuous(lane.key))out.push(`<rect class="beam-hold" x="${x}" y="${y}" width="${Math.max(1,gap)}" height="${tall}"/>`);
    out.push(`<rect class="beam${selection.has(n.id)?' selected':''}${elsewhere(n)}" data-beam="${n.id}" x="${x}" y="${y}" width="${Math.max(2,Math.min(wide,gap-1))}" height="${tall}"/>`);
  });
  return out.join('');
}
// The height of a lane belongs to the screen and not to the song.
const LANE_STORE='recreator.laneHeight',LANE_HEIGHT=30,LANE_LOW=24,LANE_HIGH=200;
let laneHeightNow=LANE_HEIGHT,laneSizing=null;
try{laneHeightNow=clamp(Number(localStorage.getItem(LANE_STORE))||LANE_HEIGHT,LANE_LOW,LANE_HIGH);}catch{/* no storage: the usual height */}
// `y` is a place among the lanes that stays where it is on the screen.
function setLaneHeight(value,y=0){
  const next=clamp(Math.round(value),LANE_LOW,LANE_HIGH),old=laneHeightNow;if(next===old)return;
  laneHeightNow=next;try{localStorage.setItem(LANE_STORE,String(next));}catch{/* kept until the page closes */}
  renderHyper();$('hyper').scrollTop+=y*(next/old-1);
}
function renderHyper(){
  const p=currentPattern(),track=currentTrack(),song=state.song,tickEnd=editorTicks(song,p),heard=heardContents(track),lanes=lanesOf(song,{...track,...heard}),split=splitsNotes(song,track);
  const scale=.3*state.zoom,width=Math.ceil(tickEnd*scale);
  const laneHeight=laneHeightNow,height=lanes.length*laneHeight;
  hyperSpec={lanes,scale,width,laneHeight,height,tickEnd};
  $('eachNote').setAttribute('aria-pressed',String(split));
  $('hyperNames').classList.toggle('low',laneHeight<44);
  $('hyperNames').innerHTML=lanes.map((lane,i)=>{
    const name=laneName(lane),note=laneNote(lane.key),grid=laneGrid(lane),steps=[...new Set([...HYPER_GRIDS,grid])].sort((a,b)=>a-b);
    return `<div class="lane-head${lane.tied&&i<lanes.length-1?' tied':''}${i&&lanes[i-1].tied?' tied-up':''}" data-lane="${esc(lane.key)}" style="height:${laneHeight}px">`+
      `<button class="lane-name" title="${esc(name===note||!note?name:`${name}, ${note}`)}. Click selects these events. Drag onto another lane to copy them there, or between lanes to change the order. Double-click renames.">${esc(name)}</button>`+
      `<span class="lane-note" title="${esc(note+lanePlays(track,lane)+laneFeel(track,lane))}">${name===note||name.length>9&&lane.key.startsWith('control:')?'':esc(note)}${lanePlays(track,lane)}${laneFeel(track,lane).slice(0,2)}</span>`+
      `<select class="lane-grid" aria-label="Grid of ${esc(name)}" title="Grid for new events. What is there already stays.">${steps.map(t=>`<option value="${t}"${t===grid?' selected':''}>${quantizeText(t)}</option>`).join('')}</select><span class="lane-size" title="Drag for the height of the lanes, or Ctrl and the wheel here. Double-click: as usual"></span></div>`;
  }).join('')||`<div class="lane-none">${split?'No lanes yet.':'Nothing in this track.'}<br>+ LANE makes one.</div>`;
  const bar=barTicks(song),beat=beatTicks(song),ruler=[],ground=[];
  for(let tick=0;tick<tickEnd;tick+=beat){
    const x=tick*scale,onBar=tick%bar===0;
    ruler.push(`<path d="M${x} ${onBar?0:13}V22" stroke="#4a5647" stroke-width="${onBar?2:1}"/>`);
    if(onBar)ruler.push(`<text x="${x+5}" y="15">${Math.floor(tick/bar)+1}</text>`);
  }
  lanes.forEach((lane,i)=>{
    const lines={fine:[],beat:[],bar:[]},y=i*laneHeight,step=laneGrid(lane);
    // Closer than this the lines would only be a grey haze.
    if(step*scale>=5)for(let tick=0;tick<=tickEnd;tick+=step)if(tick%beat)lines.fine.push(`M${tick*scale} ${y}v${laneHeight}`);
    for(let tick=0;tick<=tickEnd;tick+=beat)lines[tick%bar?'beat':'bar'].push(`M${tick*scale} ${y}v${laneHeight}`);
    ground.push(`<rect class="lane-ground${i%2?' odd':''}" y="${y}" width="${width}" height="${laneHeight}"/><path class="lane-fine" d="${lines.fine.join('')}"/><path class="lane-beat" d="${lines.beat.join('')}"/><path class="lane-bar" d="${lines.bar.join('')}"/>`+
      `<g data-beams="${i}">${laneBeams(heard,lane,i)}</g><path class="lane-edge" d="M0 ${y+laneHeight-.5}H${width}"/>`);
  });
  $('hyperRuler').innerHTML=ruler.join('');$('hyperRuler').setAttribute('width',width);
  const svg=$('hyperLanes');svg.setAttribute('width',width);svg.setAttribute('height',height);
  svg.innerHTML=ground.join('')+`<line id="hyperPlayhead" class="matrix-playhead" y1="0" y2="${height}" visibility="hidden"/>`;
  if(!stroke)hyperRest();
}
function lanePlays(track,lane){
  const pitch=lanePitch(lane.key),to=pitch===null?null:state.song.plays?.[channelKey(track.port,track.channel)]?.[clamp(pitch+(track.transpose||0),0,127)];
  return to?` \u2192 ${`${noteName(to.pitch)} ${placeName(to)}`}`:'';
}
// A lane with a groove of its own says which.
const laneFeel=(track,lane)=>{
  const own=laneGroove(loopOwner(state.song,track),lanePitch(lane.key));
  return own?` \u223f ${own.label.replace(/\s+/g,' ')}`:'';
};
function laneGrooveRows(lane){
  const track=currentTrack(),pitch=lanePitch(lane.key),now=laneGroove(track,pitch);
  const row=(id,label)=>[`${(now?.id||null)===id?'\u2713 ':''}${label}`,'','',()=>change(id?`${laneName(lane)} has a groove of its own.`:`${laneName(lane)} follows the track.`,()=>setLaneGroove(currentTrack(),pitch,id))];
  const rows=[row(null,'As the track'),row('16 A','1/16  straight'),row('8 A','1/8  straight')];
  const offered=GROOVES.filter(grooveOffered);
  for(const group of new Set(offered.map(g=>g.group)))rows.push([group],...offered.filter(g=>g.group===group).map(g=>row(g.id,g.label)));
  return rows;
}
const quantizeText=ticks=>QUANTIZE_STEPS.find(s=>s.ticks===ticks)?.label||String(ticks);
function moveHyperPlayhead(local){
  const line=$('hyperPlayhead');if(!line||!hyperSpec)return;
  const shown=engine.playing&&local!==null&&local<hyperSpec.tickEnd;line.setAttribute('visibility',shown?'visible':'hidden');if(!shown)return;
  const x=local*hyperSpec.scale,area=$('hyper');line.setAttribute('x1',x);line.setAttribute('x2',x);
  if(!state.follow||isDragging())return;
  const room=area.clientWidth-$('hyperNames').offsetWidth;
  if(x<area.scrollLeft||x>area.scrollLeft+room-20)area.scrollLeft=Math.max(0,x-20);
}
function hyperRest(){$('matrixRange').textContent=hyperSpec?.lanes.length?`${hyperSpec.lanes.length} lane${hyperSpec.lanes.length===1?'':'s'}`:'';}
function revealInHyper(id){
  const track=currentTrack(),n=heardNotes(track).find(x=>x.id===id)||currentControl(id);if(!n||!hyperSpec)return;
  const area=$('hyper'),x=n.tick*hyperSpec.scale,names=$('hyperNames').offsetWidth,room=area.clientWidth-names;
  if(x<area.scrollLeft||x>area.scrollLeft+room-20)area.scrollLeft=Math.max(0,x-room/3);
  const i=hyperSpec.lanes.findIndex(lane=>laneHas(lane.key,n)),y=i*hyperSpec.laneHeight;
  if(i>=0&&(y<area.scrollTop||y+hyperSpec.laneHeight>area.scrollTop+area.clientHeight-22))area.scrollTop=Math.max(0,y-hyperSpec.laneHeight);
}
function hyperPoint(e,index=null){
  const box=$('hyperLanes').getBoundingClientRect(),{scale,laneHeight:h,tickEnd,lanes}=hyperSpec,y=e.clientY-box.top;
  const i=index??Math.floor(y/h);
  const raw=((i+1)*h-3-y)/(h-8)*127;
  return {i,lane:lanes[i],y,raw,tick:clamp((e.clientX-box.left)/scale,0,tickEnd-1),value:clamp(Math.round(raw),0,127)};
}
function beamAt(point){
  const {scale}=hyperSpec,wide=clamp(laneGrid(point.lane)*scale*.8,3,14)/scale,near=3/scale;
  return inLane(heardContents(),point.lane.key).filter(n=>point.tick>=n.tick-near&&point.tick<=n.tick+wide).sort((a,b)=>b.tick-a.tick)[0];
}
const changedIn=(a,b)=>a.events!==b.events||a.controls!==b.controls;
$('hyperLanes').addEventListener('contextmenu',e=>e.preventDefault());
$('hyperLanes').addEventListener('pointerdown',e=>{
  if(stroke||!hyperSpec||e.button!==0&&e.button!==2)return;
  const point=hyperPoint(e),lane=point.lane;if(!lane)return;
  e.preventDefault();$('hyperLanes').setPointerCapture?.(e.pointerId);
  const hit=beamAt(point),raising=e.button===0&&(e.ctrlKey||e.metaKey),grid=laneGrid(lane);
  const start=heardContents();
  stroke={track:currentTrack().events,pointer:e.pointerId,i:point.i,lane,start,held:start,last:point,first:point,hit,grid,only:e.altKey?grid:0,
    mode:e.button===2?'wipe':raising?'raise':'paint',draw:!hit||continuous(lane.key),
    phase:state.snap?0:Math.round(point.tick)%grid,reach:clamp(grid*hyperSpec.scale*.8,3,14)/hyperSpec.scale,
    silence:groupOf(hyperSpec.lanes,lane.key),still:Boolean(hit),end:hyperSpec.tickEnd,
    leave:renderHyper,readout:hyperReadout,
    show:s=>hyperSpec.lanes.forEach((other,i)=>{if(i===s.i||s.silence.includes(other.key))$('hyperLanes').querySelector(`[data-beams="${i}"]`).innerHTML=laneBeams(s.held,other,i);})};
  // A click on an event only selects it. Its value changes once the pointer moves.
  if(stroke.mode==='wipe'||stroke.mode==='paint'&&!hit)strokeTo(point);
});
// A stroke that is for the selected events only leaves the others alone.
function among(s,held,fn){
  if(!s.chosen&&!s.apart?.size)return fn(held);
  const mine=n=>s.chosen?s.chosen.has(n.id):!s.apart.has(n.id),done=fn({events:held.events.filter(mine),controls:held.controls.filter(mine)});
  const now=new Map([...done.events,...done.controls].map(n=>[n.id,n])),put=n=>now.get(n.id)||n;
  return {events:held.events.map(put),controls:held.controls.map(put)};
}
function strokeTo(point,level=false){
  const s=stroke,{lane}=s;
  if(s.mode==='wipe')s.held=wipe(s.held,lane.key,s.last.tick,point.tick,{reach:s.reach,only:s.only});
  else if(s.mode==='raise'){s.by=Math.round(point.raw-s.first.raw);s.held=among(s,s.start,held=>raise(held,lane.key,s.by));}
  else{
    const at={...point,value:level?s.level??=s.last.value:point.value};if(!level)s.level=null;
    s.held=among(s,s.held,held=>paint(held,lane.key,s.last,at,{draw:s.draw,grid:s.grid,phase:s.phase,reach:s.reach,length:laneLength(lane),end:s.end,silence:s.silence}));
    point=at;
  }
  s.last=point;
  s.show(s);s.readout(point,s);
}
function hyperReadout(point,s=null){
  const place=formatPosition(state.song,Math.floor(point.tick/laneGrid(point.lane))*laneGrid(point.lane),state.format);
  $('matrixRange').textContent=s?.mode==='raise'?`${laneName(point.lane)}: all ${signed(s.by)}`:`${laneName(point.lane)} at ${place}: ${s?.mode==='wipe'?'delete':point.value}`;
}
$('hyperLanes').addEventListener('pointermove',e=>{
  if(!hyperSpec||stroke&&stroke.leave!==renderHyper)return;
  if(!stroke){const at=hyperPoint(e);if(at.lane)hyperReadout(at);return;}
  if(stroke.pointer!==e.pointerId)return;
  const point=hyperPoint(e,stroke.i);
  if(stroke.still){
    if(Math.abs(point.y-stroke.first.y)<3&&Math.abs(point.tick-stroke.first.tick)*hyperSpec.scale<3)return;
    stroke.still=false;
  }
  strokeTo(point,e.shiftKey);
});
$('hyperLanes').addEventListener('pointerleave',()=>{if(!stroke)hyperRest();});
function endStroke(cancel=false){
  if(!stroke)return false;
  const s=stroke;stroke=null;
  if(cancel){s.leave();return true;}
  const track=currentTrack(),name=s.name||laneName(s.lane);
  if(s.still&&s.mode==='paint'){
    if(s.same?.length>1){selection=new Set(s.same);selectNote(s.hit.id,true,true,true);return true;}
    selectNote(s.hit.id,!s.hit.type,false,true);return true;}
  // Something else may have changed the track meanwhile, such as an UNDO by key.
  if(!changedIn(s.start,s.held)||s.track!==track.events)s.leave();
  else{
    const before=howMany(s.start),after=howMany(s.held),old=new Set([...s.start.events,...s.start.controls].map(n=>n.id));
    const fresh=[...s.held.events,...s.held.controls].filter(n=>!old.has(n.id));
    if(s.mode==='wipe'&&before===after){s.leave();return true;}
    change(s.mode==='wipe'?`${name}: ${before-after} deleted.`:s.mode==='raise'?`${name}: ${s.chosen?`${s.chosen.size} selected`:'all'} ${signed(s.by)}.`:fresh.length?`${name}: ${fresh.length} added.`:`${name} changed.`,
      ()=>{writeLanes(asPlayed(s.start,s.held));if(fresh.length===1){selection=new Set([fresh[0].id]);state.noteId=fresh[0].id;}});
    if(fresh.length===1&&!fresh[0].type&&!engine.playing)sound(fresh[0].pitch+track.transpose,fresh[0].velocity+track.velocityOffset,fresh[0].length,track.instrument);
  }
  return true;
}
const heardContents=(track=currentTrack())=>({controls:ghostSource(state.song,track)?controlsOf(state.song,track):track.controls||[],events:heardNotes(track)});
// Notes that a stroke left where they were heard go back to where they were played.
function asPlayed(start,held){
  const was=new Map(start.events.filter(n=>n.playedAt!==undefined).map(n=>[n.id,n]));
  return {...held,events:held.events.map(({playedAt,by,...n})=>was.get(n.id)?.tick===n.tick?{...n,tick:was.get(n.id).playedAt}:n)};
}
function writeLanes(held){const track=currentTrack();track.events=held.events;if(held.controls.length||track.controls)track.controls=held.controls;}
// THE LEVELS beside the matrix: velocity or one controller, on the time of the notes. It is
// a lane of HYPER EDIT stood on end, with time downward and the value to the right, and is
// drawn in the same way.
const LEVELS_STORE='recreator.levels',LEVELS_WIDE=132,CHORD=12;
let levelsWide=LEVELS_WIDE;
try{const kept=localStorage.getItem(LEVELS_STORE);if(kept==='off')state.levels=null;else if(kept&&isLaneKey(kept)&&lanePitch(kept)===null)state.levels=kept;}catch{/* no storage: velocity */}
const levelsLane=()=>lanesOf(state.song,currentTrack()).find(lane=>lane.key===state.levels)||{key:state.levels};
const levelsName=lane=>lane.key==='note'?'Velocity':laneName(lane);
// A bend goes to either side of its middle.
const levelsRest=key=>key==='bend'?64:0;
const levelsAt=value=>value/127*(levelsWide-6);
// Where each bar stands. The notes of a chord share one bar, with a paler shade for every
// louder note, so the softest lies on top. With a note of the chord selected, only what is
// selected shows, and only that is changed.
function levelBoxes(held,lane){
  const {scale,tickEnd}=levelSpec,rest=levelsRest(lane.key),step=laneGrid(lane)*scale,groups=levelGroups(held,lane);
  return groups.flatMap(({all,shown},i)=>{
    const tick=all[0].tick,gap=(Math.min(groups.slice(i+1,i+13).find(g=>g.all[0].tick>tick)?.all[0].tick??Infinity,tickEnd)-tick)*scale;
    const values=[...new Set(shown.map(valueOf))].sort((a,b)=>a-b);
    return shown.slice().sort((a,b)=>valueOf(b)-valueOf(a)).map(n=>({n,all,shown,gap,y:tick*scale,tall:Math.max(2,Math.min(clamp(step*.8,3,9),gap-1)),
      shade:values.length>1?values.indexOf(valueOf(n))/Math.max(2,values.length-1):null,
      from:levelsAt(Math.min(rest,valueOf(n))),long:Math.max(2,levelsAt(Math.abs(valueOf(n)-rest)))}));
  });
}
function levelGroups(held,lane){
  const groups=[];
  for(const n of inLane(held,lane.key).sort((a,b)=>a.tick-b.tick)){
    const last=groups.at(-1);
    if(lane.key==='note'&&last&&n.tick-last.all[0].tick<=CHORD)last.all.push(n);else groups.push({all:[n]});
  }
  for(const g of groups){const picked=g.all.filter(n=>selection.has(n.id));g.shown=lane.key==='note'&&picked.length?picked:g.all;}
  return groups;
}
function levelBeams(held,lane){
  return levelBoxes(held,lane).map(({n,gap,y,tall,from,long,shade})=>
    (continuous(lane.key)?`<rect class="beam-hold" x="${from}" y="${y}" width="${long}" height="${Math.max(1,gap)}"/>`:'')+
    `<rect class="beam${shade===null?'':' shaded'}${selection.has(n.id)?' selected':''}${elsewhere(n)}"${shade===null?'':` style="--shade:${Math.round(shade*100)}%"`} data-beam="${n.id}" x="${from}" y="${y}" width="${long}" height="${tall}"><title>${n.type?'':`${noteName(n.pitch)} \u00b7 `}${esc(levelsName(lane))} ${valueOf(n)}</title></rect>`).join('');
}
function renderLevels(events){
  const svg=$('levels');if(!state.levels){levelSpec=null;svg.innerHTML='';return;}
  const {height,scale,tickEnd}=matrixSpec,lane=levelsLane(),bar=barTicks(state.song),beat=beatTicks(state.song),out=[`<rect width="${levelsWide}" height="${height}" fill="#f5f6ef"/>`];
  levelSpec={lane,height,scale,tickEnd};
  for(const value of [32,64,96])out.push(`<path class="${value===levelsRest(lane.key)?'lane-beat':'lane-fine'}" d="M${levelsAt(value)} 0V${height}"/>`);
  for(const tick of gridTicks(lineStep(scale),beat,tickEnd))out.push(`<path class="${tick%bar===0?'lane-bar':tick%beat===0?'lane-beat':'lane-fine'}" d="M0 ${tick*scale}H${levelsWide}"/>`);
  svg.setAttribute('viewBox',`0 0 ${levelsWide} ${height}`);svg.setAttribute('height',String(height));
  svg.innerHTML=out.join('')+`<g data-beams>${levelBeams({...heardContents(),events},lane)}</g><line id="levelsPlayhead" class="matrix-playhead" x1="0" x2="${levelsWide}" visibility="hidden"/>`;
}
function moveLevelsPlayhead(y){
  const line=$('levelsPlayhead');if(!line)return;
  line.setAttribute('visibility',y===null?'hidden':'visible');if(y!==null){line.setAttribute('y1',String(y));line.setAttribute('y2',String(y));}
}
function levelsPoint(e){
  const box=$('levels').getBoundingClientRect(),{lane,height,scale,tickEnd}=levelSpec;
  const x=(e.clientX-box.left)/box.width*levelsWide,y=(e.clientY-box.top)/box.height*height,raw=x/(levelsWide-6)*127;
  return {lane,x,y,raw,tick:clamp(y/scale,0,tickEnd-1),value:clamp(Math.round(raw),0,127)};
}
// The shade under the pointer, or the loudest when the pointer is past the bar. `same` are
// the notes that end there, since equal ones cannot be told apart in the bar.
function levelUnder(point){
  const off=b=>Math.max(b.y-point.y,point.y-b.y-b.tall,0),row=levelBoxes(heardContents(),point.lane).filter(b=>off(b)<=2).sort((a,b)=>off(a)-off(b));
  if(!row.length)return null;
  const here=row.filter(b=>b.all===row[0].all||b.y===row[0].y),box=here.findLast(b=>point.x<=b.from+b.long)||here[0];
  return {...box,held:point.x<=box.from+box.long+6,same:box.shown.filter(n=>valueOf(n)===valueOf(box.n))};
}
function levelsReadout(point,s=null){
  const step=laneGrid(point.lane),name=levelsName(point.lane);
  $('matrixRange').textContent=s?.mode==='raise'?`${name}: ${s.chosen?'selected':'all'} ${signed(s.by)}`:`${name} at ${formatPosition(state.song,Math.floor(point.tick/step)*step,state.format)}: ${s?.mode==='wipe'?'delete':point.value}`;
}
$('levels').addEventListener('pointerdown',e=>{
  if(stroke||!levelSpec||e.button!==0&&e.button!==2)return;
  const point=levelsPoint(e),{lane}=point,notes=lane.key==='note';
  // Velocity belongs to a note, which the right button has a menu for.
  if(e.button===2&&notes)return;
  e.preventDefault();$('levels').setPointerCapture?.(e.pointerId);
  const bar=levelUnder(point),hit=bar?.n,grid=laneGrid(lane),start=heardContents(),all=e.button===0&&(e.ctrlKey||e.metaKey);
  // From one of several selected, all of those follow. A single selected note is changed
  // alone, so that one note of a chord can be.
  const picked=e.button===0&&!all&&hit&&selection.has(hit.id),several=picked&&selection.size>1;
  stroke={track:currentTrack().events,pointer:e.pointerId,lane,start,held:start,last:point,first:point,hit,grid,only:e.altKey?grid:0,
    mode:e.button===2?'wipe':all||several?'raise':'paint',chosen:several||picked&&notes?new Set(selection):null,
    // One shade taken hold of leaves the others of the chord alone, and what does not show
    // is never changed.
    apart:notes&&!all?new Set([...levelGroups(start,lane).flatMap(g=>g.all.filter(n=>!g.shown.includes(n))),...(bar?.held?bar.all.filter(n=>!bar.same.some(x=>x.id===n.id)):[])].map(n=>n.id)):null,
    same:notes?bar?.same.map(n=>n.id):null,draw:!notes&&!(picked&&several),
    phase:state.snap?0:Math.round(point.tick)%grid,reach:clamp(grid*levelSpec.scale*.8,3,9)/levelSpec.scale,silence:[],name:levelsName(lane),still:Boolean(hit),end:levelSpec.tickEnd,
    leave:renderEvents,readout:levelsReadout,show:s=>{$('levels').querySelector('[data-beams]').innerHTML=levelBeams(s.held,lane);}};
  if(stroke.mode==='wipe'||stroke.mode==='paint'&&!hit)strokeTo(point);
});
$('levels').addEventListener('pointermove',e=>{
  if(!levelSpec)return;
  if(!stroke){const point=levelsPoint(e);light(...(levelUnder(point)?.same.map(n=>n.id)||[]));return levelsReadout(point);}
  if(stroke.pointer!==e.pointerId||stroke.readout!==levelsReadout)return;
  const point=levelsPoint(e);
  if(stroke.still){
    if(Math.abs(point.x-stroke.first.x)<3&&Math.abs(point.y-stroke.first.y)<3)return;
    stroke.still=false;
  }
  strokeTo(point,e.shiftKey);
});
$('levels').addEventListener('pointerleave',()=>{if(!stroke){light();leaveMatrix();}});
$('levels').addEventListener('contextmenu',e=>e.preventDefault());
rightClick($('levels'),e=>{
  if(state.levels!=='note')return [];
  const id=e.target.closest('[data-beam]')?.dataset.beam;
  if(id&&!selection.has(id))selectNote(id,false,false,true);
  return id?noteMenu(id):[];
});
function showLevels(key){
  state.levels=key;try{localStorage.setItem(LEVELS_STORE,key||'off');}catch{/* kept until the page closes */}
  dropUnseen();renderEvents();
}
dropDown($('levelsPick'),()=>{
  const mark=(key,name)=>`${state.levels===key?'\u2713':'\u2007'} ${name}`,held=heardContents(),count=key=>inLane(held,key).length;
  const own=lanesOf(state.song,{...currentTrack(),...held}).map(lane=>lane.key).filter(key=>!isNoteLane(key)&&count(key));
  return [[mark(null,'\u2013 OFF \u2013'),'only the matrix','',()=>showLevels(null)],[mark('note','Velocity'),'','',()=>showLevels('note')],
    ['IN THIS TRACK'],...own.map(key=>[mark(key,key.startsWith('keypressure')?laneTitled(key):listKindName(key)),String(count(key)),'',()=>showLevels(key)]),
    ['ANOTHER'],...laneChoices(showLevels,false).filter(([text])=>!own.some(key=>listKindName(key)===text))];
});
// A note and its bar belong together: with the pointer on one, both light up.
function light(...ids){
  for(const [area,name] of [['matrix','matrixNote'],['levels','beam']])for(const el of $(area).querySelectorAll('.matrix-note,.beam')){
    const on=ids.includes(el.dataset[name]);if(on!==el.classList.contains('lit'))el.classList.toggle('lit',on);}
}
$('matrix').addEventListener('pointermove',e=>{
  if(isDragging())return;
  const on=e.target.closest('[data-matrix-note],[data-matrix-room],[data-matrix-resize]');
  light(on?on.dataset.matrixNote||on.dataset.matrixRoom||on.dataset.matrixResize:'');
});
$('matrix').addEventListener('pointerleave',()=>light());
// The edge between the strip and the matrix. While it moves the picture only stretches.
{
  const edge=$('levelsSplit'),panel=edge.parentElement;let held=null;
  const wide=(value,draw=true)=>{
    prefs.levelsWide=value===null?null:Math.round(clamp(value,60,Math.max(132,(panel.clientWidth||900)*.7)));
    panel.style.setProperty('--levels-wide',`${prefs.levelsWide??LEVELS_WIDE}px`);
    if(draw){levelsWide=prefs.levelsWide??LEVELS_WIDE;savePrefs();renderMatrix();}
  };
  if(Number.isFinite(prefs.levelsWide)){levelsWide=prefs.levelsWide;panel.style.setProperty('--levels-wide',`${levelsWide}px`);}
  edge.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();held={pointer:e.pointerId,moved:false};edge.classList.add('dragging');
    try{edge.setPointerCapture(e.pointerId);}catch{/* the pointer is gone already */}
  });
  edge.addEventListener('pointermove',e=>{if(held?.pointer!==e.pointerId)return;held.moved=true;wide(e.clientX-panel.getBoundingClientRect().left,false);});
  for(const type of ['pointerup','pointercancel','lostpointercapture'])edge.addEventListener(type,()=>{
    if(!held)return;
    const {moved}=held;held=null;edge.classList.remove('dragging');if(moved)wide(prefs.levelsWide);
  });
  edge.addEventListener('dblclick',()=>wide(null));
  edge.addEventListener('keydown',e=>{
    const step={ArrowLeft:-20,ArrowRight:20}[e.key];if(!step)return;
    e.preventDefault();e.stopPropagation();wide(levelsWide+step);
  });
}
window.addEventListener('pointerup',e=>{if(stroke?.pointer===e.pointerId)endStroke();});
window.addEventListener('pointercancel',e=>{if(stroke?.pointer===e.pointerId)endStroke(true);if(laneDrag?.pointer===e.pointerId)endLaneDrag(true);});
window.addEventListener('blur',()=>{endStroke(true);endLaneDrag(true);});
$('hyper').addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.metaKey)return;
  e.preventDefault();if(stroke)return;
  // Over the names, or with Shift, the lanes grow in height. Shift may turn the wheel sideways.
  if(e.shiftKey||e.target.closest('#hyperNames'))
    return setLaneHeight(laneHeightNow*((e.deltaY||e.deltaX)<0?1.15:1/1.15),e.clientY-$('hyperLanes').getBoundingClientRect().top);
  // The place under the pointer stays there.
  const area=$('hyper'),x=e.clientX-$('hyperLanes').getBoundingClientRect().left,old=hyperSpec.scale;
  setZoom(state.zoom*(e.deltaY<0?1.2:1/1.2));
  area.scrollLeft+=x*(hyperSpec.scale/old-1);
},{passive:false});

// The names. Dropped on a lane, the events are copied there; between two lanes, the
// lane itself moves.
const laneOfHead=el=>hyperSpec?.lanes.find(x=>x.key===el?.closest?.('[data-lane]')?.dataset.lane);
$('hyperNames').addEventListener('pointerdown',e=>{
  if(e.button===0&&e.target.closest('.lane-size')){
    e.preventDefault();const i=[...$('hyperNames').children].indexOf(e.target.closest('[data-lane]'));
    laneSizing={pointer:e.pointerId,y:e.clientY,height:laneHeightNow,count:i+1};return;}
  if(e.button!==0||!e.target.closest('.lane-name'))return;
  laneDrag={pointer:e.pointerId,lane:laneOfHead(e.target),y:e.clientY,moved:false,to:null};
});
// The edge follows the pointer, so further down in the list a little goes a long way.
window.addEventListener('pointermove',e=>{if(laneSizing?.pointer===e.pointerId)setLaneHeight(laneSizing.height+(e.clientY-laneSizing.y)/laneSizing.count);});
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{if(laneSizing?.pointer===e.pointerId)laneSizing=null;});
$('hyperNames').addEventListener('dblclick',e=>{if(e.target.closest('.lane-size'))setLaneHeight(LANE_HEIGHT);});
window.addEventListener('pointermove',e=>{
  if(laneDrag?.pointer!==e.pointerId)return;
  if(!laneDrag.moved&&Math.abs(e.clientY-laneDrag.y)<5)return;
  e.preventDefault();laneDrag.moved=true;
  const box=$('hyperLanes').getBoundingClientRect(),at=(e.clientY-box.top)/hyperSpec.laneHeight,i=clamp(Math.floor(at),0,hyperSpec.lanes.length-1),part=at-i;
  const edge=part<.25||part>.75,own=hyperSpec.lanes[i].key===laneDrag.lane.key;
  laneDrag.to=edge?{index:part<.5?i:i+1}:own?null:{key:hyperSpec.lanes[i].key};
  [...$('hyperNames').children].forEach((el,n)=>{
    el.classList.toggle('drop-on',laneDrag.to?.key===el.dataset.lane);
    el.classList.toggle('drop-above',laneDrag.to?.index===n);
    el.classList.toggle('drop-below',laneDrag.to?.index===n+1&&n===hyperSpec.lanes.length-1);});
});
window.addEventListener('pointerup',e=>{if(laneDrag?.pointer===e.pointerId)endLaneDrag();});
let laneClick=null;
function endLaneDrag(cancel=false){
  if(!laneDrag)return false;
  const {lane,moved,to}=laneDrag;laneDrag=null;
  if(cancel){if(moved)renderHyper();return true;}
  if(!moved){
    // The second click of a pair renames.
    const now=performance.now(),again=laneClick?.key===lane.key&&now-laneClick.at<450;
    laneClick=again?null:{key:lane.key,at:now};
    if(again)renameLane(lane);else selectLane(lane);
    return true;
  }
  const from=hyperSpec.lanes.findIndex(x=>x.key===lane.key);
  if(to?.key){
    const target=hyperSpec.lanes.find(x=>x.key===to.key),count=inLane(contents(currentTrack()),lane.key).length;
    if(!count){renderHyper();message(`${laneName(lane)} has no events to copy.`);return true;}
    change(`${count} copied from ${laneName(lane)} to ${laneName(target)}.`,()=>writeLanes(copyLane(contents(currentTrack()),lane.key,to.key,laneLength(target))));
  }else if(to&&to.index!==from&&to.index!==from+1)change(`${laneName(lane)} moved.`,()=>placeLane(state.song,currentTrack(),lane.key,to.index));
  else renderHyper();
  return true;
}
function selectLane(lane){
  const mine=inLane(contents(currentTrack()),lane.key);
  selection=new Set(mine.map(n=>n.id));state.noteId=mine[0]?.id||null;
  renderEvents();revealSelectedRow();
  message(mine.length?`${laneName(lane)}: ${mine.length} selected.`:`${laneName(lane)} is empty here.`);
}
$('hyperNames').addEventListener('keydown',e=>{
  if(!e.target.closest('.lane-name'))return;
  if(e.key==='Enter'){e.preventDefault();selectLane(laneOfHead(e.target));}
  else if(e.key==='F2'){e.preventDefault();renameLane(laneOfHead(e.target));}
});
$('hyperNames').addEventListener('change',e=>{
  const lane=laneOfHead(e.target),grid=Number(e.target.value);if(!lane||!grid)return;
  change(`${laneName(lane)}: new events on ${quantizeText(grid)}.`,()=>setLane(state.song,currentTrack(),lane.key,{grid}));
});

// One line asked for in a small window.
let lineAsk=null;
function askLine(ask){
  lineAsk=ask;$('lineTitle').textContent=ask.title.toUpperCase();$('lineText').textContent=ask.text;$('lineLabel').textContent=ask.label;
  $('lineValue').maxLength=ask.max||24;$('lineValue').classList.toggle('wide',Boolean(ask.max));$('lineValue').value=ask.value??'';$('lineError').textContent='';$('lineDialog').showModal();$('lineValue').focus();$('lineValue').select?.();
}
function answerLine(){
  const value=lineAsk.read($('lineValue').value.trim());
  if(value===null){$('lineError').textContent=lineAsk.hint;return;}
  $('lineDialog').close();lineAsk.run(value);
}
$('lineGo').onclick=answerLine;
$('lineValue').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();answerLine();}};
$('lineClose').onclick=$('lineCancel').onclick=()=>$('lineDialog').close();
const readWhole=(low,high)=>text=>{const n=Number(text.replace('\u2212','-'));return text&&Number.isInteger(n)&&n>=low&&n<=high?n:null;};
const readPitch=text=>/^\d+$/.test(text)?readWhole(0,127)(text):noteNumber(text);

function renameLane(lane){
  const {type,number}=(([type,number])=>({type,number:Number(number)}))(lane.key.split(':')),track=currentTrack();
  askLine({title:'Name of the lane',text:`${laneNote(lane.key)||laneTitled(lane.key)} on ${currentTrack().port||'A'} ${currentTrack().channel+1}, in every pattern. Leave it empty for the usual name.`.trim(),
    label:'NAME',value:lane.name||(type==='control'?controllerName(state.song,track.port||'A',track.channel,number):''),read:text=>text.slice(0,24),hint:'',
    run:name=>change(name?`Lane named ${name}.`:'The lane has its usual name.',()=>{
      // A controller is called the same in every list, so its name is not the lane's own.
      if(type==='control')nameController(currentTrack(),number,name);
      setLane(state.song,currentTrack(),lane.key,{name:type==='control'?'':name});
    })});
}
// Every kind of lane there can be, as menus: `use` gets the key that was chosen.
function laneChoices(use,notes=true){
  const drum=()=>Object.entries(DRUM_NAMES).map(([n,name])=>[name,noteName(Number(n)),'',()=>use(`note:${n}`,name)]);
  const named=calledOn(currentTrack()),isNamed=n=>named.some(([x])=>x===Number(n));
  const controller=()=>[...named.map(([n,name])=>[name,`CC ${n}`,'',()=>use(`control:${n}`)]),...Object.entries(CONTROLLER_NAMES).filter(([n])=>!isNamed(n)).map(([n,name])=>[name,`CC ${n}`,'',()=>use(`control:${n}`)]),
    ['Other\u2026','','',()=>askController(({number,name})=>{
      if(name)change(`CC ${number} is called ${name}.`,()=>nameController(currentTrack(),number,name));
      use(`control:${number}`);})]];
  return [
    ...(notes?[more('Drum sound','by its usual place',drum),
      ['Note\u2026','such as C1','',()=>askLine({title:'Note',text:'A note such as C1, or its number.',label:'NOTE',read:readPitch,hint:'Write a note such as C1, or a number up to 127.',run:n=>use(`note:${n}`)})]]:[]),
    more('Controller','volume, pan, modulation',controller),
    ['Pitch bend','','',()=>use('bend')],
    ['Channel pressure','','',()=>use('pressure')],
    ['Program change','','',()=>use('program')],
  ];
}
// Off the drum channel a lane goes by its note, so a drum put there brings its name.
const drumLaneName=key=>hasUsualDrums(state.song,currentTrack())?undefined:DRUM_NAMES[lanePitch(key)];
function addLane(keys,label){
  const wantsSplit=keys.some(k=>lanePitch(k.key)!==null);
  change(label,()=>{const track=currentTrack();if(wantsSplit&&!splitsNotes(state.song,track))setSplit(state.song,track,true);addLanes(state.song,track,keys);});
  $('hyper').scrollTop=$('hyper').scrollHeight;
}
dropDown($('addLane'),()=>{
  const track=currentTrack(),missing=drumKit().some(x=>!lanesOf(state.song,track).some(y=>y.key===x.key));
  return [
    ['NEW LANE',`for channel ${track.port||'A'} ${track.channel+1}`],
    ['Whole drum kit',`${DRUM_KIT.length} lanes, usual places`,missing?'':'all there',()=>addLane(drumKit().map(x=>({...x,name:drumLaneName(x.key)})),'Drum kit laid out.')],
    ...(state.song.hyperSets||[]).map(set=>[`Hyper Set ${set.number}`,`${set.lanes.slice(0,3).map(l=>l.name).join(', ')}${set.lanes.length>3?'\u2026':''}`,setIsThere(state.song,track,set)?'all there':'',
      ()=>change(`Hyper Set ${set.number} laid out.`,()=>addSet(state.song,currentTrack(),set))]),
    ...laneChoices((key,drum)=>addLane([drum?{key,name:drumLaneName(key)}:{key}],`${drum||laneTitled(key,hasUsualDrums(state.song,track))} has a lane.`)),
  ];
});
$('eachNote').onclick=()=>{
  const track=currentTrack(),split=!splitsNotes(state.song,track);
  change(split?'Each note has its own lane.':'All notes share one lane.',()=>setSplit(state.song,currentTrack(),split));
};
rightClick($('hyperNames'),e=>{
  const lane=laneOfHead(e.target);if(!lane)return [];
  const {lanes}=hyperSpec,below=lanes[lanes.indexOf(lane)+1],held=contents(currentTrack()),count=inLane(held,lane.key).length;
  const single=lanePitch(lane.key)!==null,group=groupOf(lanes,lane.key),clashes=howMany(held)-howMany(clearClashes(held,lane.key,group));
  const none=count?'':'empty',end=hyperSpec.tickEnd;
  return [
    [laneName(lane).toUpperCase(),`${count} event${count===1?'':'s'}`],
    ['Length of new notes\u2026',formatLength(laneLength(lane)),single?'':'no notes',()=>askLine({title:'Length of new notes',text:LENGTH_HELP,label:'LENGTH',value:formatLength(laneLength(lane)),
      read:parseLength,hint:LENGTH_HELP,run:length=>change('New notes get this length.',()=>setLane(state.song,currentTrack(),lane.key,{length}))})],
    [lane.tied?`May sound with ${below?laneName(below):''}`:`Never sounds with ${below?laneName(below):''}`,'the lane below',single&&below&&lanePitch(below.key)!==null?'':'not notes',
      ()=>change(lane.tied?'They may sound together.':'Drawing one now takes away the other.',()=>setLane(state.song,currentTrack(),lane.key,{tied:!lane.tied}))],
    more('Groove',laneFeel(currentTrack(),lane).slice(3)||'as the track',()=>laneGrooveRows(lane)).map((x,i)=>i===2?single?ghostSource(state.song,currentTrack())?'ghost':'':'not one note':x),
    ['Drum mapper\u2026','which channel and note it plays',single?'':'no note',()=>{
      const t=currentTrack(),port=t.port||'A';
      if(!isDrumChannel(state.song,port,t.channel))change(`${port} ${t.channel+1} is a drum channel.`,()=>setChannelFixed(state.song,port,t.channel,true));
      openDrums(drumKey({port,channel:t.channel,pitch:clamp(lanePitch(lane.key)+(t.transpose||0),0,127)}));}],
    ['Clear clashes',`${clashes} in other lanes`,clashes?'':'none',()=>change(`${clashes} deleted where ${laneName(lane)} sounds.`,()=>writeLanes(clearClashes(contents(currentTrack()),lane.key,group)))],
    ['Earlier or later\u2026','in ticks',none,()=>askLine({title:'Earlier or later',text:'Moves every event in this lane. A sixteenth is 48 ticks. Minus is earlier.',label:'TICKS',value:'0',
      read:readWhole(-768,768),hint:'Write a number from -768 to 768.',run:n=>{if(n)change(`${laneName(lane)} moved ${signed(n)} ticks.`,()=>writeLanes(shift(contents(currentTrack()),lane.key,n,end)));}})],
    more('Turn into','the events, not the lane',()=>laneChoices(key=>{
      if(key===lane.key)return;
      change(`${count} turned into ${laneTitled(key,hasUsualDrums(state.song,currentTrack()))}.`,()=>writeLanes(convertLane(contents(currentTrack()),lane.key,key,laneLength(lane))));},lane.key!=='note')).map((x,i)=>i===2?none:x),
    ['Remove the lane','',count?'has events':'',()=>change('Lane removed.',()=>{removeLane(state.song,currentTrack(),lane.key);if(single)setLaneGroove(currentTrack(),lanePitch(lane.key),null);})],
  ];
});

// DRUM MAPPER: every drum of the song by the names of its tracks, where it played on the
// old gear, and the channel and note it plays now.
const drumById=id=>drumsOf(state.song).find(d=>drumKey(d)===id);
const drumNow=d=>playsAs(state.song,d.port,d.channel,d.pitch);
// The rows stay where they are when another note in is chosen for one.
let drumRows=[];
function openDrums(first=null){
  drumRows=[];
  drawDrums();if(!$('drumsDialog').open)$('drumsDialog').showModal();
  if(first)$('drumsList').querySelector(`[data-drum="${first}"]`)?.scrollIntoView({block:'center'});
}
function drawDrums(){
  const found=drumsOf(state.song),open=currentTrack(),keys=found.map(drumKey);
  drumRows=[...drumRows.filter(k=>keys.includes(k)),...keys.filter(k=>!drumRows.includes(k))];
  const drums=drumRows.map(k=>found[keys.indexOf(k)]);
  const here=new Set(open.events.map(n=>drumKey({port:open.port||'A',channel:open.channel,pitch:clamp(n.pitch+(open.transpose||0),0,127)})));
  $('drumsList').innerHTML=drums.length?'<div class="drum-row drum-legend"><span></span><span>DRUM</span><span class="drum-in">NOTE IN</span><span></span><span class="drum-out">NOTE OUT</span></div>'+drums.map(d=>{
    // One track may play two drums, such as HH+OH: the hits tell its rows apart.
    const twin=drums.some(x=>x!==d&&x.name===d.name&&x.port===d.port&&x.channel===d.channel);
    const id=drumKey(d),name=esc(d.name);
    return `<div class="drum-row${here.has(id)?' here':''}" data-drum="${id}"><button data-hear title="Hear it" aria-label="Hear ${name}">\u25b6</button>`+
      `<b title="${name}">${name}${twin?` <small>${d.count} hit${d.count===1?'':'s'}</small>`:''}</b><small title="${esc(d.label)}">${placeName(d)}</small>${drums.some(x=>x!==d&&x.port===d.port&&x.channel===d.channel)?`<button data-in aria-label="Note in of ${name}" title="Choose which note in goes out here">${noteName(d.pitch)} \u25bc</button>`:`<strong>${noteName(d.pitch)}</strong>`}<i aria-hidden="true">\u2192</i>`+
      `<input data-to="place" size="4" aria-label="New MIDI channel of ${name}" title="Port and channel, such as C1. Type it or turn the wheel"><input data-to="pitch" size="4" aria-label="New note of ${name}" title="A note such as G3, or its number. Type it or turn the wheel"></div>`;
  }).join(''):'<p class="small-note">No drums found. + CHANNEL shows the drums of a channel.</p>';
  for(const d of drums)showDrum(d);
  for(const button of $('drumsList').querySelectorAll('[data-in]'))dropDown(button,()=>notesIn(drumById(button.closest('[data-drum]').dataset.drum)));
  drumPorts();
}
// The notes in of its channel. The one chosen goes where this row sends, and only that one.
function notesIn(d){
  return drumsOf(state.song).filter(x=>x.port===d.port&&x.channel===d.channel).sort((a,b)=>a.pitch-b.pitch).map(x=>
    [noteName(x.pitch),`${x.name}, ${x.count} hit${x.count===1?'':'s'}`,x.pitch===d.pitch?'chosen here':'',()=>{
      const mine=drumKey(d),other=drumKey(x);
      change(`${noteName(x.pitch)} on ${placeName(x)} goes out here.`,()=>tradePlays(state.song,d.port,d.channel,d.pitch,x.pitch),false,true);
      drumRows=drumRows.map(k=>k===mine?other:k===other?mine:k);
      drawDrums();$('drumsList').querySelector(`[data-drum="${other}"] [data-in]`)?.focus();if(!engine.playing)hearDrum(drumById(other));
    }]);
}
function showDrum(d){
  const now=drumNow(d),row=$('drumsList').querySelector(`[data-drum="${drumKey(d)}"]`);if(!row)return;
  for(const [field,text,same] of [['place',placeName(now),placeName(now)===placeName(d)],['pitch',noteName(now.pitch),now.pitch===d.pitch]]){
    const input=row.querySelector(`[data-to=${field}]`);input.value=text;input.classList.toggle('changed',!same);
  }
}
function drumPorts(){
  const loose=[...new Set(drumsOf(state.song).filter(d=>d.to).map(d=>d.to.port))].filter(p=>!portOutput(state.song,p));
  $('drumsNote').textContent=loose.length?`Port ${loose.join(' and ')} ${loose.length>1?'have':'has'} no cable yet. Choose it under PORTS OUT in MIDI STUDIO.`:'';
}
function hearDrum(d){
  const to=drumNow(d);
  engine.audition({...to,velocity:110,length:PPQ/2,sendProgram:sendsProgram(state.song,to),program:channelProgram(state.song,to.port,to.channel)},channelSound(state.song,to)).catch(e=>message(e.message));
}
function sendDrum(d,patch,wheel=false){
  const was=drumNow(d),now={...was,...patch};
  if(now.port===was.port&&now.channel===was.channel&&now.pitch===was.pitch)return showDrum(d);
  const label=`${d.name} plays ${noteName(now.pitch)} on ${placeName(now)}.`,run=()=>setPlays(state.song,d.port,d.channel,d.pitch,now);
  if(wheel)wheelChange(`drum/${drumKey(d)}/${Object.keys(patch)[0]}`,label,run,true);else change(label,run,false,true);
  bindPorts();if($('studioDialog').open)drawStudio();
  // While the song plays, it is the song that lets you hear it.
  showDrum(d);drumPorts();if(!engine.playing)hearDrum(d);
}
const drumPatch=(field,now,steps)=>field==='place'?stepPlace(now,steps):{pitch:clamp(now.pitch+steps,0,127)};
$('openDrums').onclick=()=>openDrums();
$('drumsClose').onclick=()=>$('drumsDialog').close();
$('drumsList').addEventListener('change',e=>{
  const d=drumById(e.target.closest('[data-drum]')?.dataset.drum),field=e.target.dataset.to;if(!d||!field)return;
  const text=e.target.value.trim(),pitch=readPitch(text);
  // An empty field takes the old value back.
  const patch=field==='place'?(text?readPlace(text):{port:d.port,channel:d.channel}):!text?{pitch:d.pitch}:pitch===null?null:{pitch};
  if(!patch){showDrum(d);return $('drumsNote').textContent=field==='place'?'Write port and channel, such as C1.':'Write a note such as G3, or a number up to 127.';}
  sendDrum(d,patch);
});
// Space starts and stops the song from here too, also from a field.
$('drumsDialog').addEventListener('keydown',e=>{if(e.code==='Space'&&!e.target.closest('button')&&!e.repeat){e.preventDefault();togglePlay();}});
$('drumsList').addEventListener('focusin',e=>{if(e.target.dataset.to)e.target.select?.();});
$('drumsList').addEventListener('keydown',e=>{
  const field=e.target.dataset.to,d=field&&drumById(e.target.closest('[data-drum]').dataset.drum);if(!d)return;
  const steps={ArrowUp:1,ArrowDown:-1}[e.key];
  if(steps){e.preventDefault();sendDrum(d,drumPatch(field,drumNow(d),steps),true);}
  // Enter goes on to the same field of the next drum.
  else if(e.key==='Enter'){e.preventDefault();const next=e.target.closest('[data-drum]').nextElementSibling?.querySelector(`[data-to=${field}]`);if(next)next.focus();else e.target.blur();}
});
$('drumsList').addEventListener('click',e=>{if(e.target.closest('[data-hear]'))hearDrum(drumById(e.target.closest('[data-drum]').dataset.drum));});
// The wheel over a field turns its value. A scroll of the list that happens to pass
// over one goes on scrolling.
let listScrolled=-1e9,drumTurn=0;
$('drumsList').addEventListener('wheel',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY)return;
  const field=e.target.dataset?.to,now=performance.now();
  if(!field||now-listScrolled<250){listScrolled=now;return;}
  e.preventDefault();
  const d=drumById(e.target.closest('[data-drum]').dataset.drum),turn=-e.deltaY*(e.deltaMode?33:1);
  if(drumTurn*turn<0)drumTurn=0;
  drumTurn+=turn;
  const steps=Math.abs(turn)>=50?Math.sign(turn):Math.trunc(drumTurn/40);if(!steps)return;
  drumTurn=0;sendDrum(d,drumPatch(field,drumNow(d),steps),true);
},{passive:false});
rightClick($('drumsList'),e=>{
  const drum=drumById(e.target.closest('[data-drum]')?.dataset.drum);if(!drum)return [];
  const others=drumsOf(state.song).filter(d=>d.port===drum.port&&d.channel===drum.channel);
  return [[`CHANNEL ${placeName(drum)}`,drum.label],['Not drums','takes it off this list',others.some(d=>d.to)?'in use':'',()=>{
    change(`${placeName(drum)} is not a drum channel.`,()=>{(state.song.studio||={labels:{},outputs:{}}).fixed={...state.song.studio.fixed,[channelKey(drum.port,drum.channel)]:false};});drawDrums();}]];
});
dropDown($('drumsAdd'),()=>studioRows(state.song).filter(r=>r.notes&&!isDrumChannel(state.song,r.port,r.channel)).map(r=>[`${placeName(r)} ${r.label}`,`${r.tracks} track${r.tracks===1?'':'s'}`,'',()=>{
  change(`${placeName(r)} is a drum channel.`,()=>setChannelFixed(state.song,r.port,r.channel,true));drawDrums();}]));

// THE SONG EVERYTHING STARTS FROM. On the Atari that was AUTOLOAD.SON on the program
// disk (manual, chapter 28). Here it is AUTOLOAD.rson beside the page, or a song that the
// browser keeps, whichever was chosen last. New begins from it too.
const START_STORE='recreator.start';
const keptAt=()=>{try{return Number(localStorage.getItem(`${START_STORE}.at`))||0;}catch{return 0;}};
const fromFile=()=>Boolean(autoload)&&(autoload.autoload?.saved||0)>=keptAt();
function startSong(){
  try{
    const text=fromFile()?JSON.stringify(autoload):localStorage.getItem(START_STORE),found=text?openRson(text):null;
    // It is a new song, so it does not have the name of the one it was made from.
    if(found)found.song.title='';
    return found;
  }
  catch(error){message(`Your start song could not be read: ${error.message}`);return null;}
}
// The setup is all but the music: an empty pattern with the tracks of this one.
function setupOnly(song,pattern){
  const {title,notes,patterns,arrangement,tempos,chainMute,...kept}=clone(song),bare={...kept,title:'',patterns:[],arrangement:[]};
  const first=ensurePattern(bare,1);
  // A track without notes that sets up sounds, volumes and the like is setup as well.
  first.tracks=clone(pattern.tracks).map(({ghostOf,controls,...track})=>({...track,...(controls?.length&&!track.events.length?{controls}:{}),events:[],loop:0}));
  addEntry(bare,first.id,'A',0);
  return bare;
}
function keepStart(whole){
  try{
    const song=whole?state.song:setupOnly(state.song,currentPattern());
    localStorage.setItem(START_STORE,saveRson(song,whole?{leftLocator:songLocators().left,rightLocator:songLocators().right}:{}));
    localStorage.setItem(`${START_STORE}.at`,String(Date.now()));
    message(whole?'reCreator and New start with this whole song from now on.':'reCreator and New start with this setup from now on.');
  }catch(error){message(`Not kept: ${error.name==='QuotaExceededError'?'the browser has no room for it.':error.message}`);}
}
function useStart(found){
  Object.assign(state,{file:{},song:found.song,...freshLocators,leftLocator:found.session.leftLocator,rightLocator:found.session.rightLocator,trackId:1,noteId:null,scope:'arrange'});
  state.entryId=state.song.arrangement[0]?.id||null;state.patternId=currentEntry()?.patternId||state.song.patterns[0].id;
  reserveSongIds(state.song);
}
const hasStart=()=>{if(fromFile())return true;try{return Boolean(localStorage.getItem(START_STORE));}catch{return false;}};
rightClick($('newSong'),()=>[
  ['WHAT TO START WITH',fromFile()?'AUTOLOAD.rson':hasStart()?'your own':'the demo'],
  ['Open the demo','F\u00fcr Elise','',()=>leaveSong(openDemo)],
  ['FROM NOW ON'],
  ['This setup, no music','','',()=>keepStart(false)],
  ['This whole song','notes and all','',()=>keepStart(true)],
  ['This setup as a file\u2026','AUTOLOAD.rson','',saveAutoload],
  ['The demo again','',fromFile()?'AUTOLOAD.rson is in the folder':hasStart()?'':'it does already',()=>{localStorage.removeItem(START_STORE);localStorage.removeItem(`${START_STORE}.at`);autoload=null;message('reCreator starts with the demo again, and New with an empty song.');}],
]);
{
  const found=startSong();
  if(found){useStart(found);normalizeSelection();selection=new Set(state.noteId?[state.noteId]:[]);syncPorts();engine.setSong(state.song,playbackOptions());setSessionName('NEW SONG');connectSong();}
}

useLiveRules();render();requestAnimationFrame(frame);findWork();
if(window.reCreatorStartBroken&&!autoload)message('AUTOLOAD.rson is not in the right form. Open it here and save it again under the same name.');
