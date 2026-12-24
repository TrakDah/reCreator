import {PPQ,compile,controlBytes,channelProgram,sendsProgram,DRUM_CHANNEL} from './model.js';
import {mixEvents} from './mixer.js';
import {tempoSteps} from './tempo.js';
const text=new TextEncoder();
const bytes=(...arrays)=>new Uint8Array(arrays.flatMap(a=>Array.from(a)));
function int(n,size){return Array.from({length:size},(_,i)=>(n>>>((size-i-1)*8))&255);}
function vlq(n){const out=[n&127];while(n>>=7)out.unshift((n&127)|128);return out;}
function meta(type,value){const b=typeof value==='string'?text.encode(value):value;return [255,type,...vlq(b.length),...b];}
function chunk(events,end){
  let last=0;const raw=[];
  events.sort((a,b)=>a.tick-b.tick||(a.order||0)-(b.order||0));
  for(const event of events){raw.push(...vlq(event.tick-last),...event.bytes);last=event.tick;}
  raw.push(...vlq(Math.max(last,end)-last),255,47,0);
  return bytes(text.encode('MTrk'),int(raw.length,4),raw);
}
export function exportMidi(song){
  const built=compile(song),groups=new Map();
  // A Standard MIDI File cannot hold a negative timestamp, so a song that
  // starts before bar 1 is shifted so its earliest event lands on tick 0.
  const shift=Math.min(0,built.start||0);
  const conductor=chunk([{tick:0,bytes:meta(3,song.title)},...tempoSteps(song,shift).map(t=>({tick:t.tick-shift,bytes:meta(81,int(Math.round(60000000/t.bpm),3))})),
    {tick:0,bytes:meta(88,[song.beatsPerBar,Math.log2(song.beatUnit||4),24,8])}],built.end-shift);
  for(const n of built.notes){
    const key=`${n.trackId}/${n.instrument}/${n.port||'A'}/${n.channel}`;
    if(!groups.has(key))groups.set(key,{name:n.trackName||n.instrument,instrument:n.instrument,channel:n.channel,port:n.port,events:[]});
    const events=groups.get(key).events;
    events.push({tick:n.tick-shift,order:1,bytes:[0x90|n.channel,n.pitch,n.velocity]},
      {tick:n.tick+n.length-shift,order:0,bytes:[0x80|n.channel,n.pitch,0]});
  }
  // Controllers join the notes of their own track, or make one where there are none.
  for(const c of built.controls){
    let group=[...groups.entries()].find(([key,g])=>key.startsWith(`${c.trackId}/`)&&(g.port||'A')===c.port&&g.channel===c.channel)?.[1];
    if(!group){
      group={name:c.trackName||'Controllers',channel:c.channel,port:c.port,events:[]};
      groups.set(`${c.trackId}/controls/${c.port}/${c.channel}`,group);
    }
    group.events.push({tick:c.tick-shift,order:.5,bytes:c.type==='sysex'?[0xf0,...vlq(c.data.length/2+1),...controlBytes(c).slice(1)]:controlBytes(c)});
  }
  // Where the mixer stands goes first, with the first track of its channel.
  for(const c of mixEvents(song)){
    const group=[...groups.values()].find(g=>(g.port||'A')===c.port&&g.channel===c.channel);
    group?.events.push({tick:0,order:-1,bytes:controlBytes(c)});
  }
  const tracks=[conductor];
  const severalPorts=new Set([...groups.values()].map(g=>g.port||'A')).size>1;
  for(const g of groups.values()){
    g.events.unshift({tick:0,order:-3,bytes:meta(3,g.name)});
    // B1 and A1 are different synths; the port event keeps them apart in the file.
    if(severalPorts)g.events.unshift({tick:0,order:-4,bytes:meta(33,[Math.max(0,'ABCDEF'.indexOf(g.port||'A'))])});
    // One program change per channel, from the GM assignment, not the preview voice.
    // Only a port declared General MIDI is told which program to load; a synth
    // with its own patches must be left alone.
    if(sendsProgram(song,{port:g.port,channel:g.channel}))
      g.events.unshift({tick:0,order:-2,bytes:[0xc0|g.channel,channelProgram(song,g.port,g.channel)]});
    tracks.push(chunk(g.events,built.end-shift));
  }
  return bytes(text.encode('MThd'),int(6,4),int(1,2),int(tracks.length,2),int(PPQ,2),...tracks);
}
