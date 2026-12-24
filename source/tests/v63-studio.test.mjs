import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {PORTS,PORT_NOTES,channelLabel,setChannelLabel,portOutput,setPortOutput,
        studioRows,portsInUse,resolveOutputs,trackOf,repatchChannel,setChannelProgram,channelProgram,portIsGM,setPortGM,sendsProgram,BUILT_IN,DRUM_CHANNEL} from '../dist/modules/model.js';
import {saveRson,openRson} from '../dist/modules/rson.js';

test('Six ports, as the hardware had them',()=>{
  assert.deepEqual(PORTS,['A','B','C','D','E','F']);
  assert.match(PORT_NOTES.A,/own MIDI out/,'A was the machine\u2019s own');
  assert.equal(PORT_NOTES.C,'expander');
  assert.equal(PORT_NOTES.E,'Unitor','E and F only existed with a Unitor');
  assert.equal(PORT_NOTES.F,'Unitor');
  assert.equal(PORTS.length*16,96,'ninety-six destinations, against sixteen in a MIDI file');
});

test('Labels are documentation and never touch the music',()=>{
  const song=createDemo();
  const before=JSON.stringify(song.patterns);
  assert.equal(channelLabel(song,'A',0),'','nothing by default');
  setChannelLabel(song,'A',0,'  TX-802  ');
  assert.equal(channelLabel(song,'A',0),'TX-802','trimmed');
  assert.equal(channelLabel(song,'B',0),'','and the same channel on another port is separate');
  setChannelLabel(song,'A',0,'');
  assert.equal(channelLabel(song,'A',0),'','clearing removes it');
  setChannelLabel(song,'A',0,'x'.repeat(40));
  assert.equal(channelLabel(song,'A',0).length,24,'and a long one is cut, not refused');
  assert.equal(JSON.stringify(song.patterns),before,'no note or track was touched');
});

test('Outputs are per port, and only A to F exist',()=>{
  const song=createDemo();
  assert.equal(portOutput(song,'A'),null);
  setPortOutput(song,'A','loopMIDI Port');
  assert.equal(portOutput(song,'A'),'loopMIDI Port');
  setPortOutput(song,'F','Unitor out');
  assert.equal(portOutput(song,'F'),'Unitor out');
  assert.throws(()=>setPortOutput(song,'G','nope'),/A to F/);
  setPortOutput(song,'A','');
  assert.equal(portOutput(song,'A'),null,'clearing unbinds it');
});

test('The studio lists only the ports and channels in use',()=>{
  const song=createDemo();
  const rows=studioRows(song);
  assert.ok(rows.length>0&&rows.length<96,'in use, not all ninety-six');
  assert.ok(rows.every(r=>r.tracks>0));
  for(let i=1;i<rows.length;i+=1){
    const a=rows[i-1],b=rows[i];
    assert.ok(PORTS.indexOf(a.port)<PORTS.indexOf(b.port)||
      (a.port===b.port&&a.channel<b.channel),'sorted by port then channel');
  }
  setChannelLabel(song,rows[0].port,rows[0].channel,'D-110');
  assert.equal(studioRows(song)[0].label,'D-110','labels show up against their row');
  assert.equal(typeof studioRows(song)[0].program,'number','so does the assigned GM program');
});

test('Ports A to F are always offered, with the used ones marked',()=>{
  const song=createDemo();
  const ports=portsInUse(song);
  assert.equal(ports.length,6,'all six are listed, so a Unitor port can be bound before use');
  assert.ok(ports.some(p=>p.used),'something is in use');
  assert.ok(ports.some(p=>!p.used),'and something is not');
  assert.ok(ports.every(p=>p.note),'each says what it was');
});

test('A port whose device is missing is silent and says so once another port is connected',()=>{
  const song=createDemo();
  const used=portsInUse(song).find(p=>p.used).port;
  setPortOutput(song,used,'A synth that is not here');
  const gone=resolveOutputs(song,['loopMIDI Port']).find(p=>p.port===used);
  assert.equal(gone.state,'missing');
  assert.equal(gone.resolved,null,'it never borrows the device of another port');
  assert.equal(gone.silent,false,'no port is connected, so the built-in synth plays');
  setPortOutput(song,'F','loopMIDI Port');
  assert.equal(resolveOutputs(song,['loopMIDI Port']).find(p=>p.port===used).silent,true);
  assert.equal(portOutput(song,used),'A synth that is not here',
    'and the name is kept, so it binds again on the studio machine');

  setPortOutput(song,used,'loopMIDI Port');
  assert.equal(resolveOutputs(song,['loopMIDI Port']).find(p=>p.port===used).state,'bound');

  setPortOutput(song,used,'');
  const unbound=resolveOutputs(song,['loopMIDI Port']).find(p=>p.port===used);
  assert.equal(unbound.state,'unassigned');
  assert.equal(unbound.silent,true);

  const nothing=resolveOutputs(song,[]).find(p=>p.port===used);
  assert.equal(nothing.silent,false,'with no device at all the built-in synth plays');
  assert.equal(nothing.resolved,null);
});

test('Moving a track to another port keeps its own sound and label',()=>{
  const song=createDemo();
  const track=trackOf(song.patterns[0],1);
  track.port='A';
  setChannelLabel(song,'A',track.channel,'D-110');
  setChannelLabel(song,'B',track.channel,'Emax');
  assert.equal(channelLabel(song,track.port,track.channel),'D-110');

  track.port='B';
  assert.equal(channelLabel(song,track.port,track.channel),'Emax',
    'the row now reads what is on the new port, not the old one');
  const rows=studioRows(song);
  assert.ok(rows.some(r=>r.port==='B'),'and the studio lists the new port');
  assert.ok(portsInUse(song).find(p=>p.port==='B').used);
});

test('Re-patching a destination takes every track on it, with its name and sound',()=>{
  const song=createDemo();
  const on=(port,channel)=>song.patterns.flatMap(p=>p.tracks)
    .filter(t=>(t.port||'A')===port&&t.channel===channel).length;
  const channel=trackOf(song.patterns[0],2).channel;
  const before=on('A',channel);
  assert.ok(before>1,'several tracks address this destination');
  setChannelLabel(song,'A',channel,'Emax Bass');
  setChannelProgram(song,'A',channel,33);

  const moved=repatchChannel(song,'A',channel,'C');
  assert.equal(moved,before,'all of them followed the box to the new port');
  assert.equal(on('A',channel),0);
  assert.equal(on('C',channel),before);
  assert.equal(channelLabel(song,'C',channel),'Emax Bass','the name went with it');
  assert.equal(channelLabel(song,'A',channel),'','and did not stay behind');
  assert.equal(channelProgram(song,'C',channel),33,'so did the sound');

  assert.equal(repatchChannel(song,'C',channel,'C'),0,'re-patching to the same port does nothing');
  assert.throws(()=>repatchChannel(song,'C',channel,'Z'),/A to F/);
});

test('Re-patching onto an occupied destination does not overwrite it',()=>{
  const song=createDemo();
  const channel=trackOf(song.patterns[0],2).channel;
  setChannelLabel(song,'A',channel,'Emax Bass');
  setChannelLabel(song,'C',channel,'Something already here');
  setChannelProgram(song,'A',channel,33);
  setChannelProgram(song,'C',channel,48);

  repatchChannel(song,'A',channel,'C');
  assert.equal(channelLabel(song,'C',channel),'Something already here','the occupant keeps its name');
  assert.equal(channelProgram(song,'C',channel),48,'and its sound');
  assert.equal(channelLabel(song,'A',channel),'','the source is still cleared');
});

test('General MIDI belongs to the port, and several ports may be GM',()=>{
  const song=createDemo();
  assert.equal(portIsGM(song,'A'),false,'nothing is assumed to be General MIDI');
  assert.equal(portIsGM(song,BUILT_IN),true,'except the internal synth, which is one');
  setPortGM(song,'A',true);
  setPortGM(song,'C',true);
  assert.equal(portIsGM(song,'A'),true);
  assert.equal(portIsGM(song,'C'),true,'two GM modules on two ports is an ordinary rig');
  assert.equal(portIsGM(song,'B'),false);
  setPortGM(song,'A',false);
  assert.equal(portIsGM(song,'A'),false);
  assert.throws(()=>setPortGM(song,'Z',true),/A to F/);
});

test('A program change is sent only to a port that says it is GM',()=>{
  const song=createDemo();
  const track={port:'B',channel:2};
  assert.equal(sendsProgram(song,track),false,'a sampler is left to its own patches');
  setPortGM(song,'B',true);
  assert.equal(sendsProgram(song,track),true);
  assert.equal(sendsProgram(song,{port:'B',channel:DRUM_CHANNEL}),false,
    'and the kit is never reprogrammed, even on a GM port');
});

test('The GM flag survives a save and load',()=>{
  const song=createDemo();
  setPortGM(song,'B',true);
  setPortOutput(song,'B','loopMIDI Port');
  const back=openRson(saveRson(song,{leftLocator:0,rightLocator:3072})).song;
  assert.equal(portIsGM(back,'B'),true);
  assert.equal(portIsGM(back,'A'),false);
  assert.equal(portOutput(back,'B'),'loopMIDI Port');
});
