import {PPQ,uid,validateSong} from './model.js';

// A freely arranged, hardcoded 100-note study of Beethoven's public-domain
// Für Elise theme. Rebarred in 3/4 for this prototype; not a score edition.
export const MELODY = [
  [76,75,76,75,76,71,74,72,69,60,64,69,71,64,68,71,72,64,76,75,76,75,76,71],
  [74,72,69,60,64,69,71,64,72,71,69,71,72,74,76,67,77,76,74,65,76,74,72,64],
  [74,72,71,64,76,75,76,75,76,71,74,72,69,60,64,69,71,64,68,71,72,64,76,75,76,75,76,71,74,72,69,60,64,69,71,64,72,71,69,64,69,72,76,72,69,64,69,72,71,68,69,69]
];
function event(pitch,beat,length=.42,velocity=82){return {id:uid('note'),pitch,tick:Math.round(beat*PPQ),length:Math.round(length*PPQ),velocity};}
function track(id,name,instrument='piano',channel=0){return {id,name,instrument,channel,transpose:0,velocityOffset:0,loop:false,events:[]};}
function makePattern(number,name,bars,pitches){
  const p={id:`p${number}`,number,name,bars,defaultMuted:number===4?[1,3]:[2,3,4,5,6],tracks:[]};
  for(let i=1;i<=16;i++)p.tracks.push(track(i,i===1?'Elise':i===2?'Bass · basic':i===3?'Bass · syncopated':i===4?'Kick':i===5?'Snare':i===6?'Hi-hat':'',i===2||i===3?'bass':i===4?'kick':i===5?'snare':i===6?'hihat':'piano',i===2||i===3?1:i>=4&&i<=6?9:0));
  let beat=0;
  (pitches||[]).forEach((pitch,i)=>{const step=number===3&&i<8?.25:.5;p.tracks[0].events.push(event(pitch,beat,step*.88,76+(i%6===0?13:i%3===0?5:0)));beat+=step;});
  for(let b=0;b<bars;b++){
    const root=[33,40,33,40][b%4];
    p.tracks[1].events.push(event(root,b*3,1.1,85),event(root+12,b*3+2,.55,67));
    p.tracks[2].events.push(event(root,b*3+.5,.48,91),event(root+7,b*3+1.75,.30,72),event(root+12,b*3+2.5,.36,81));
    p.tracks[3].events.push(event(36,b*3,.2,106),event(36,b*3+2.5,.16,b%2?77:94));
    p.tracks[4].events.push(event(38,b*3+1.5,.2,94));
    for(let k=0;k<6;k++)p.tracks[5].events.push(event(42,b*3+k*.5,.09,k%2?49:70));
  }
  // Melodic patterns hold bass alternatives; the beat pattern holds percussion.
  if(number!==4)for(const tr of p.tracks.slice(3,6))tr.events=[];
  else p.tracks[0].events=[];
  // A track with no events carries no name either, so empty slots read as empty.
  for(const tr of p.tracks)if(!tr.events.length)tr.name='';
  return p;
}
export function createDemo(){
  const song={title:'ELISE / AFTER HOURS',bpm:104,beatsPerBar:3,patterns:[
    makePattern(1,'Elise · question',4,MELODY[0]),makePattern(2,'Elise · answer',4,MELODY[1]),
    makePattern(3,'Elise · return',8,MELODY[2]),makePattern(4,'Beat · halftime',4,[])],arrangement:[]};
  const row=(chain,patternId,bar,muted)=>({id:uid('arr'),chain,patternId,start:(bar-1)*3*PPQ,muted});
  song.arrangement=[row('A','p1',1,[2,3]),row('A','p2',5,[2,3]),row('A','p3',9,[2,3]),
    row('B','p4',5,[2,3,5]),row('B','p4',9,[3]),row('B','p4',13,[2])];
  return validateSong(song);
}
