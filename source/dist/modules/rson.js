import {cleanMix} from './mixer.js';
import {isLaneKey} from './hyper.js';
import {isSysexData} from './sysex.js';
import {MIN_START_BARS,barTicks,PPQ,CHAINS,PORTS,INSTRUMENTS,CONTROL_TYPES} from './model.js';

// RSON v1 keeps the editable song intact; MIDI is a separate rendered export.
// `spot` follows the check through the song, so a refusal says where the fault is.
let spot='';
const fail=()=>{throw Error(`Invalid RSON project${spot?`: ${spot}`:''}.`);};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const integer=(x,min,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x)&&x.length<=128;
const mutes=x=>Array.isArray(x)&&x.every(n=>integer(n,1,16));
function validate(project){
 spot='song settings';
 if(!object(project)||project.format!=='RSON')throw Error('This is not an RSON file.');
 if(project.version!==1)throw Error('Unsupported RSON version.');
 if(project.ppq!==PPQ)throw Error('Unsupported RSON timing resolution.');
 const s=project.song;
 if(!object(s)||typeof s.title!=='string'||!Number.isFinite(s.bpm)||s.bpm<=0||
    !integer(s.beatsPerBar,1,32)||![1,2,4,8,16].includes(s.beatUnit??4)||
    !Array.isArray(s.patterns)||!s.patterns.length||!Array.isArray(s.arrangement))fail();
 const patterns=new Map(),numbers=new Set(),eventIds=new Set(),entryIds=new Set();
 for(const p of s.patterns){
  spot=`pattern ${p?.number}`;
  if(!object(p)||!id(p.id)||patterns.has(p.id)||!integer(p.number,0,99)||numbers.has(p.number)||
     typeof p.name!=='string'||!mutes(p.defaultMuted)||!Array.isArray(p.tracks)||p.tracks.length!==16)fail();
  patterns.set(p.id,p);numbers.add(p.number);const slots=new Set();
  for(const t of p.tracks){
   spot=`pattern ${p.number}, track ${t?.id}`;
   if(!object(t)||!integer(t.id,1,16)||slots.has(t.id)||typeof t.name!=='string'||
      !Object.hasOwn(INSTRUMENTS,t.instrument)||!integer(t.channel,0,15)||
      !integer(t.transpose,-127,127)||!integer(t.velocityOffset,-127,127)||
      (t.loop!==undefined&&!(Number.isInteger(t.loop)&&t.loop>=0)&&typeof t.loop!=='boolean')||(t.delay!==undefined&&!Number.isInteger(t.delay))||(t.quantize!==undefined&&!(Number.isInteger(t.quantize)&&t.quantize>=1))||(t.groove!==undefined&&t.groove!==null&&typeof t.groove!=='string')||(t.accents!==undefined&&typeof t.accents!=='boolean'&&!/^(beat|like \d+)$/.test(t.accents))||(t.laneGrooves!==undefined&&!(object(t.laneGrooves)&&Object.entries(t.laneGrooves).every(([k,g])=>/^\d+$/.test(k)&&Number(k)<128&&typeof g==='string')))||(t.compress!==undefined&&!Number.isFinite(t.compress))||(t.hidden!==undefined&&typeof t.hidden!=='boolean')||(t.hidden!==undefined&&typeof t.hidden!=='boolean')||(t.lowest!==undefined&&t.lowest!==null&&!Number.isInteger(t.lowest))||(t.highest!==undefined&&t.highest!==null&&!Number.isInteger(t.highest))||!Array.isArray(t.events))fail();
   slots.add(t.id);
   for(const n of t.events){
    if(!object(n)||!id(n.id)||eventIds.has(n.id)||!integer(n.tick,MIN_START_BARS*barTicks(s))||!integer(n.length,1)||
       !Number.isSafeInteger(n.tick+n.length)||!integer(n.pitch,0,127)||!integer(n.velocity,1,127))fail();
    eventIds.add(n.id);
   }
   if(t.controls!==undefined&&!Array.isArray(t.controls))fail();
   for(const c of t.controls||[]){
    if(!object(c)||!id(c.id)||eventIds.has(c.id)||!integer(c.tick,0)||!(c.type==='sysex'?isSysexData(c.data):c.type==='mute'?integer(c.data1,1,16)&&integer(c.data2,0,1):Object.hasOwn(CONTROL_TYPES,c.type)&&integer(c.data1,0,127)&&integer(c.data2,0,127))||
       (c.channel!==undefined&&!integer(c.channel,0,15))||(c.port!==undefined&&!PORTS.includes(c.port)))fail();
    eventIds.add(c.id);
   }
  }
 }
 for(const p of s.patterns)for(const t of p.tracks)if(t.ghostOf){
  spot=`pattern ${p.number}, track ${t.id}, ghost`;
  const g=t.ghostOf,src=patterns.get(g.patternId)?.tracks.find(x=>x.id===g.trackId);
  if(!src||src===t||src.ghostOf)fail();
 }
 for(const e of s.arrangement){
  spot=`Arrange entry ${e?.id}`;
  if(!object(e)||!id(e.id)||entryIds.has(e.id)||!patterns.has(e.patternId)||!CHAINS.includes(e.chain)||
     !Number.isSafeInteger(e.start)||!mutes(e.muted)||
     (e.offset!==undefined&&!integer(e.offset,-1e7,1e7))||(e.length!==undefined&&!integer(e.length,1,1e7))||(e.transpose!==undefined&&!integer(e.transpose,-127,127))||
     (e.name!==undefined&&(typeof e.name!=='string'||e.name.length>24)))fail();
  entryIds.add(e.id);
 }
 spot='MIXER';
 if((s.mix!==undefined&&!cleanMix(s.mix))||(s.mixes!==undefined&&(!Array.isArray(s.mixes)||s.mixes.some(m=>!object(m)||typeof m.name!=='string'||m.name.length>24||!cleanMix(m.mix)))))fail();
 spot='notes';
 if(s.notes!==undefined&&(typeof s.notes!=='string'||s.notes.length>20000))fail();
 spot='tempo changes';
 if(s.tempos!==undefined&&(!Array.isArray(s.tempos)||s.tempos.some((t,i)=>!object(t)||!Number.isSafeInteger(t.tick)||(i>0&&t.tick<=s.tempos[i-1].tick)||
    !Number.isFinite(t.bpm)||t.bpm<1||t.bpm>1000||(t.glide!==undefined&&typeof t.glide!=='boolean'))))fail();
 spot='HYPER EDIT lanes';
 if(s.lanes!==undefined&&(!object(s.lanes)||Object.entries(s.lanes).some(([key,x])=>!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||!object(x)||typeof x.split!=='boolean'||
    !Array.isArray(x.list)||new Set(x.list.map(l=>l?.key)).size!==x.list.length||x.list.some(l=>!object(l)||typeof l.key!=='string'||!isLaneKey(l.key)||
      (l.name!==undefined&&(typeof l.name!=='string'||l.name.length>24))||(l.grid!==undefined&&!integer(l.grid,1,768))||
      (l.length!==undefined&&!integer(l.length,1,1e6))||(l.tied!==undefined&&l.tied!==true)))))fail();
 spot='Hyper Sets';
 if(s.hyperSets!==undefined&&(!Array.isArray(s.hyperSets)||s.hyperSets.some(x=>!object(x)||!integer(x.number,1,8)||!Array.isArray(x.lanes)||x.lanes.some(l=>!object(l)||typeof l.key!=='string'||!isLaneKey(l.key)||
    typeof l.name!=='string'||l.name.length>24||(l.grid!==undefined&&!integer(l.grid,1,768))||(l.length!==undefined&&!integer(l.length,1,1e6))||(l.tied!==undefined&&l.tied!==true)))))fail();
 spot='controller names';
 if(s.controllers!==undefined&&(!object(s.controllers)||Object.entries(s.controllers).some(([key,names])=>!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||!object(names)||
    Object.entries(names).some(([n,name])=>!/^\d{1,3}$/.test(n)||Number(n)>127||typeof name!=='string'||!name||name.length>24))))fail();
 spot='DRUM MAPPER';
 if(s.plays!==undefined&&(!object(s.plays)||Object.entries(s.plays).some(([key,map])=>!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||!object(map)||
    Object.entries(map).some(([pitch,to])=>!/^\d{1,3}$/.test(pitch)||Number(pitch)>127||!object(to)||!/^[A-F]$/.test(to.port)||!integer(to.channel,0,15)||!integer(to.pitch,0,127)))))fail();
 spot='MIDI STUDIO';
 if(s.chainMute!==undefined&&(!object(s.chainMute)||Object.entries(s.chainMute).some(([k,v])=>!CHAINS.includes(k)||typeof v!=='boolean')))fail();
 if(s.channelSounds!==undefined&&(!object(s.channelSounds)||Object.entries(s.channelSounds).some(([key,value])=>!/^([A-F]):([0-9]|1[0-5])$/.test(key)||!(Number.isInteger(value)&&value>=0&&value<=127)&&!['piano','bass','percussion'].includes(value))))fail();
 // The studio travels with the song, as it did in Notator, where the track list
 // named the D-110 and the TX-802. Labels are portable; outputs are a hint.
 if(s.studio!==undefined){
  if(!object(s.studio))fail();
  const {labels,outputs}=s.studio;
  if(labels!==undefined){
   if(!object(labels))fail();
   for(const [key,value] of Object.entries(labels))
    if(!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||typeof value!=='string'||value.length>24)fail();
  }
  if(s.studio.imported!==undefined){
   if(!object(s.studio.imported))fail();
   for(const [key,value] of Object.entries(s.studio.imported))
    if(!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||value!==true)fail();
  }
  if(s.studio.fixed!==undefined){
   if(!object(s.studio.fixed))fail();
   for(const [key,value] of Object.entries(s.studio.fixed))
    if(!/^[A-F]:(1[0-5]|[0-9])$/.test(key)||typeof value!=='boolean')fail();
  }
  if(s.studio.gm!==undefined){
   if(!object(s.studio.gm))fail();
   for(const [key,value] of Object.entries(s.studio.gm))
    if(!/^[A-F]$/.test(key)||value!==true)fail();
  }
  if(outputs!==undefined){
   if(!object(outputs))fail();
   for(const [key,value] of Object.entries(outputs))
    if(!/^[A-F]$/.test(key)||typeof value!=='string'||!value.length)fail();
  }
 }
 spot='locators';
 const session=project.session??{};
 if(!object(session))fail();
 for(const key of ['leftLocator','rightLocator'])if(session[key]!==undefined&&!Number.isSafeInteger(session[key]))fail();
 if(session.leftLocator!==undefined&&session.rightLocator!==undefined&&session.rightLocator<=session.leftLocator)fail();
 if(session.localMutes!==undefined){
  if(!object(session.localMutes))fail();
  for(const [key,value] of Object.entries(session.localMutes))if(!id(key)||['__proto__','constructor','prototype'].includes(key)||!mutes(value))fail();
 }
 // LOOP was a switch before it became a beat count. Old files load with the
 // loop off rather than guessing a length that was never stored.
 for(const p of s.patterns)for(const t of p.tracks)if(typeof t.loop==='boolean')t.loop=0;
 return {song:s,session:{localMutes:session.localMutes??{},leftLocator:session.leftLocator,rightLocator:session.rightLocator}};
}
// The locators are a convenience: unset or odd ones are left out, and never stop a
// song from being saved.
export function saveRson(song,session={}){
 const {leftLocator:left,rightLocator:right,...kept}=session,whole=Number.isSafeInteger;
 if(whole(left)&&!(whole(right)&&right<=left))kept.leftLocator=left;
 if(whole(right)&&!(whole(left)&&right<=left))kept.rightLocator=right;
 const project={format:'RSON',version:1,ppq:PPQ,song,session:kept};validate(project);
 return JSON.stringify(project,null,2)+'\n';
}
// A page may not read a file by itself, but it may run a script that lies beside it. So
// AUTOLOAD.rson is a song inside one call. `room` is what belongs to the studio and not
// to the song: settings of this browser, by name.
const CALL='reCreatorAutoload(';
export const isAutoload=name=>/^autoload\.rson$/i.test(name||'');
export const wrapAutoload=(text,room,saved)=>`${CALL}${JSON.stringify({...JSON.parse(text),autoload:{saved,room}},null,2)});\n`;
export function plainRson(text){
 const plain=String(text).replace(/^\uFEFF/,'').trim();
 return plain.startsWith(CALL)?plain.slice(CALL.length).replace(/\);?$/,''):plain;
}
export function openRson(text){
 let project;try{project=JSON.parse(plainRson(text));}catch{throw Error('The RSON file is not valid JSON.');}
 return validate(project);
}
