import {mixEvents} from './mixer.js';
import {PPQ,compile,beatTicks,barTicks} from './model.js';
import {tempoMap} from './tempo.js';

// Browsers slow a page's own timers to about one tick a second when its window is
// covered, which is where reCreator sits while a VST host is in front. A worker's
// timer is left alone. Where workers are missing, the page's timer has to do.
export class Ticker {
  constructor(){this.worker=undefined;this.timer=null;this.fn=null;}
  start(fn,ms){
    this.stop();this.fn=fn;
    if(this.worker===undefined)this.worker=this.makeWorker();
    if(this.worker)this.worker.postMessage(ms);else this.timer=setInterval(fn,ms);
    this.ms=ms;
  }
  stop(){
    this.fn=null;clearInterval(this.timer);this.timer=null;
    if(this.worker)this.worker.postMessage(0);
  }
  makeWorker(){
    if(typeof Worker!=='function'||typeof document==='undefined')return null;
    const code='let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data);}';
    let url=null;
    try{
      url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      const worker=new Worker(url);
      worker.onmessage=()=>{if(this.fn)this.fn();};
      worker.onerror=()=>{
        this.worker=null;
        if(this.fn&&!this.timer)this.timer=setInterval(this.fn,this.ms);
      };
      return worker;
    }catch{return null;}
    finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),5000);}
  }
}

export class AudioEngine {
  constructor(){this.context=null;this.master=null;this.voices=new Set();this.playing=false;this.loop=false;this.volume=.65;this.position=0;this.timeline={notes:[],end:PPQ,start:0};this.bpm=104;this.map=tempoMap({bpm:104});this.ticker=new Ticker();this.cycleIndex=0;this.next=0;this.sink=null;this.hum=null;this.onstate=()=>{};
    this.preroll=null;       // a count-in may start this far ahead of the song
    this.metronome=null;     // (accent, seconds on the clock in use) or null
    this.sync=null;          // a SyncOut: what starts and stops along with this
    this.outside=null;       // the tempo of a clock that is followed, or null
    this.startAt=null;       // when that clock said the first note is, in ms
    this.shift=0;            // how far places fell back when a cycle was set anew
    this.levels=new Map();   // built-in synth: 'A/0' -> its volume, expression and pan
    this.outlets=new Map();
    this.onpass=()=>{};      // called on every look-ahead, for work that must keep up
  }
  // Chrome and Windows give a silent program in the background coarse timers and
  // low priority, and MIDI is silent to them. A tone far below hearing keeps
  // reCreator counted as a program that is playing. Timing never depends on it.
  async keepAwake(){
    if(this.hum)return;
    const hum=this.hum={};
    try{
      await this.unlock();
      if(this.hum!==hum)return;
      const tone=this.context.createOscillator(),level=this.context.createGain();
      tone.frequency.value=25;level.gain.value=.001;
      tone.connect(level);level.connect(this.context.destination);tone.start();
      hum.stop=()=>{tone.stop();tone.disconnect();level.disconnect();};
    }catch{/* no sound device: MIDI plays on regardless */}
  }
  letSleep(){const hum=this.hum;this.hum=null;if(hum?.stop)hum.stop();}
  async unlock(){
    if(!this.context){
      const C=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!C)throw Error('Web Audio is unavailable. Try a current Chrome, Safari or Firefox.');
      this.context=new C();
      this.master=this.context.createGain();this.master.gain.value=this.volume*.65;
      const limiter=this.context.createDynamicsCompressor();
      limiter.threshold.value=-12;limiter.knee.value=18;limiter.ratio.value=5;limiter.attack.value=.005;limiter.release.value=.18;
      this.master.connect(limiter);limiter.connect(this.context.destination);
      const seconds=1;this.noise=this.context.createBuffer(1,this.context.sampleRate*seconds,this.context.sampleRate);
      const samples=this.noise.getChannelData(0);
      // Deterministic noise: repeatable instrument envelopes between sessions.
      let seed=7391;for(let i=0;i<samples.length;i++){seed=(seed*16807)%2147483647;samples[i]=(seed/2147483647)*2-1;}
    }
    if(this.context.state!=='running')await this.context.resume();
    if(this.context.state!=='running')throw Error('Audio is suspended by the browser. Press START again.');
  }
  setVolume(value){this.volume=Math.max(0,Math.min(1,value));if(this.master)this.master.gain.setTargetAtTime(this.volume*.65,this.context.currentTime,.015);}
  loadTimeline(song,options={}){
    this.timeline=compile(song,options);this.mix=mixEvents(song);this.bpm=this.outside??options.bpm??song.bpm;this.map=tempoMap(song,this.outside||options.scope==='pattern'?this.bpm:null);this.beatTicks=beatTicks(song);this.barTicks=barTicks(song);
    this.cycleStart=options.cycleStart??this.timeline.start??0;
    this.cycleEnd=options.cycleEnd??this.timeline.end;
  }
  setSong(song,options){
    const wasPlaying=this.playing;this.pause(true);const at=this.position;
    this.loadTimeline(song,options);
    this.position=at;this.prepareSequence();
    if(wasPlaying)this.begin(true);
  }
  setCycleRange(start,end){
    const on=this.playing;this.pause(true);const at=this.position;
    this.cycleStart=start??this.timeline.start??0;
    this.cycleEnd=end??this.timeline.end;
    this.position=at;this.prepareSequence();
    if(on)this.begin(true);else this.onstate();
  }
  prepareSequence(){
    this.pickSequence();
    // One list in time order; what sets up a sound goes ahead of the notes.
    const s=this.sequence;
    this.items=s.controls?.length
      ?[...s.controls,...s.notes].sort((a,b)=>a.tick-b.tick||(a.type?0:1)-(b.type?0:1)):s.notes;
    // A count-in ahead of a cycle is heard once, on the way in.
    const from=this.position;
    this.lead=s===this.timeline||from>=s.start?[]:[
      ...(this.timeline.controls||[]).filter(c=>c.tick>=from&&c.tick<s.start),
      ...this.timeline.notes.filter(n=>n.tick<s.start&&n.tick+n.length>from)
        .map(n=>({...n,tick:Math.max(from,n.tick),length:Math.min(s.start,n.tick+n.length)-Math.max(from,n.tick)})),
    ].sort((a,b)=>a.tick-b.tick||(a.type?0:1)-(b.type?0:1));
    this.leadNext=0;
  }
  pickSequence(){
    const valid=this.loop&&Number.isFinite(this.cycleStart)&&this.cycleEnd>this.cycleStart;
    if(valid){
      const start=this.cycleStart,end=this.cycleEnd;
      // Clip held notes at both locators, including notes that began before LEFT.
      const notes=this.timeline.notes.filter(n=>n.tick<end&&n.tick+n.length>start)
        .map(n=>({...n,tick:Math.max(start,n.tick),length:Math.min(end,n.tick+n.length)-Math.max(start,n.tick)}));
      const controls=(this.timeline.controls||[]).filter(c=>c.tick>=start&&c.tick<end);
      this.sequence={notes,controls,start,end};
      if((this.position<start&&this.preroll===null)||this.position>=end)this.position=start;
    }else{
      this.sequence=this.timeline;
      // Only the lower bound is a limit: the transport may run past the last note.
      this.position=Math.max(this.preroll??(this.sequence.start||0),this.position);
    }
  }
  // Seconds on the clock the notes are timed by. MIDI runs on the system clock,
  // so a sound device that another program holds, or that stalls, cannot drag it.
  // The built-in synth has to follow its own audio clock.
  now(){return this.sink?performance.now()/1000:this.context?this.context.currentTime:0;}
  async play(song,options){
    if(!this.sink)await this.unlock();
    this.loadTimeline(song,options);this.prepareSequence();
    if(this.position>=this.sequence.end)this.position=this.sequence.start||0;
    this.begin();
  }
  // `onward` when it only goes on after a change: what follows us is not told.
  begin(onward=false){
    if(!this.sink&&!this.context)return;
    this.prepareSequence();
    this.ticker.stop();this.silence();this.playing=true;
    this.secondsPerTick=60/this.bpm/PPQ;
    // The first click of a count-in needs a little longer to be on time.
    const wait=onward?0:this.preroll===null?.04:.2;
    this.baseTime=this.now()+wait-this.secondsAt(this.position);
    // The beat stays exactly where it was, or whatever follows us would drift away.
    if(onward){this.baseTime=this.lastTime-this.secondsAt(this.position);this.shift+=this.lastRaw-this.position;}
    else{
      this.shift=0;
      // The other clock is already running, so the first note does not wait.
      if(this.startAt!==null)this.baseTime=this.fromSystem(this.startAt)-this.secondsAt(this.position);
      this.sync?.start(this.position);
    }
    this.startAt=null;
    this.clickNext=Math.ceil(this.position/this.beatTicks)*this.beatTicks;this.horizon=this.position;
    this.next=this.items.findIndex(n=>n.tick>=this.position);if(this.next<0)this.next=this.items.length;
    this.cycleIndex=0;
    this.chase();
    for(const note of this.sequence.notes)if(note.tick<this.position&&note.tick+note.length>this.position){
      this.voice(note,this.now()+wait,this.secondsAt(note.tick+note.length)-this.secondsAt(this.position));
    }
    this.schedule();this.ticker.start(()=>this.schedule(),25);
    if(this.sink)this.keepAwake();this.onstate();
  }
  // Starting in the middle of a song: every volume, pan, bend and program is first
  // set to what it would have been, had the song played up to here.
  chase(){
    if(this.sink&&!this.sink.control)return;
    if(!this.sink){this.levels.clear();for(const key of this.outlets.keys())this.setOutlet(key,this.now());}
    // The mixer first, and what the song itself has set goes over it.
    const state=new Map((this.mix||[]).map(c=>[[c.port,c.channel,c.type,c.data1].join('/'),c]));
    for(const c of this.timeline.controls||[]){
      if(c.type==='sysex')continue;   // sent where it stands, and only there
      const key=[c.port,c.channel,c.type,c.type==='control'||c.type==='keypressure'?c.data1:''].join('/');
      if(c.tick<this.position)state.set(key,c);
      else if(!state.has(key)){
        // Set further on, but not yet. Only what has a resting value is put back.
        const rest=c.type==='bend'?{data1:0,data2:64}:c.type==='pressure'?{data1:0}
          :c.type==='control'&&(c.data1===1||c.data1===64)?{data2:0}:null;
        if(rest)state.set(key,{...c,...rest});
      }
    }
    const at=this.now()+.02;
    for(const c of state.values())this.control(c,at);
  }
  // A controller, at seconds on the clock in use. The built-in synth knows volume,
  // expression and pan.
  control(c,at=this.now()){
    if(this.sink){this.sink.control?.(c,at*1000);return;}
    if(c.type!=='control'||![7,10,11].includes(c.data1))return;
    const key=`${c.port}/${c.channel}`;
    this.levels.set(key,{...this.levels.get(key),[c.data1]:c.data2});
    if(this.context)this.setOutlet(key,at);
  }
  // Each channel that has a level goes out through a gain and a pan of its own.
  setOutlet(key,at){
    let outlet=this.outlets.get(key);
    if(!outlet){
      const gain=this.context.createGain(),pan=this.context.createStereoPanner?.();
      if(pan){gain.connect(pan);pan.connect(this.master);}else gain.connect(this.master);
      this.outlets.set(key,outlet={gain,pan});
    }
    const {7:volume=100,11:expression=127,10:place=64}=this.levels.get(key)||{},when=Math.max(at,this.context.currentTime);
    outlet.gain.gain.setTargetAtTime((volume/100*expression/127)**2,when,.004);
    outlet.pan?.pan.setTargetAtTime(Math.max(-1,(place-64)/63),when,.004);
  }
  outlet(note){
    const key=`${note.port||'A'}/${note.channel}`;
    if(this.levels.has(key)&&!this.outlets.has(key))this.setOutlet(key,this.context.currentTime);
    return this.outlets.get(key)?.gain||this.master;
  }
  getPosition(){
    return this.playing?this.fold(Math.max(this.position,this.ticksIn(this.now()-this.baseTime))):this.position;
  }
  // Time from the song's zero to a tick that may count on through the cycle, and back.
  // Every pass of the cycle goes through the same tempo changes again.
  secondsAt(raw){
    if(this.map.fixed)return raw*this.secondsPerTick;
    const from=this.sequence.start||0,end=this.sequence.end;
    if(!this.loop||raw<from||!(end>from))return this.map.seconds(raw);
    const passes=Math.floor((raw-from)/(end-from));
    return this.map.seconds(raw-passes*(end-from))+passes*(this.map.seconds(end)-this.map.seconds(from));
  }
  ticksIn(seconds){
    if(this.map.fixed)return seconds/this.secondsPerTick;
    const from=this.sequence.start||0,end=this.sequence.end,start=this.map.seconds(from);
    if(!this.loop||seconds<start||!(end>from))return this.map.tick(seconds);
    const pass=this.map.seconds(end)-start,passes=Math.floor((seconds-start)/pass);
    return this.map.tick(seconds-passes*pass)+passes*(end-from);
  }
  // Where a tick that counts on through the cycle falls in the song.
  fold(raw){
    const from=this.sequence.start||0,span=Math.max(1,this.sequence.end-from);
    return this.loop&&raw>=from?from+(raw-from)%span:raw;
  }
  // What the listener is hearing at a moment on the system clock, as an absolute
  // tick: it counts on through a cycle rather than jumping back.
  tickAt(ms){
    let at=ms/1000;
    if(!this.sink)at=this.audioTime(ms);
    return this.ticksIn(at-this.baseTime);
  }
  // The audio clock's reading for whatever leaves the speakers at that moment.
  audioTime(ms){
    const heard=this.context.getOutputTimestamp?.();
    return heard?.performanceTime>0?heard.contextTime+(ms-heard.performanceTime)/1000
      :this.context.currentTime+(ms-performance.now())/1000;
  }
  // The song changed while it plays, and it goes on without a break. Notes that
  // are already on their way stay; everything after them follows the new song.
  refresh(song,options){
    if(!this.playing){this.loadTimeline(song,options);this.prepareSequence();return;}
    const raw=this.ticksIn(this.now()-this.baseTime);
    this.loadTimeline(song,options);this.prepareSequence();
    this.secondsPerTick=60/this.bpm/PPQ;this.baseTime=this.now()-this.secondsAt(raw);
    const after=(list,tick)=>{const i=list.findIndex(n=>n.tick>=tick);return i<0?list.length:i;};
    this.leadNext=after(this.lead,this.horizon);
    const span=this.sequence.end-(this.sequence.start||0);
    this.next=after(this.items,this.horizon-this.cycleIndex*(this.loop?span:0));
  }
  // `onward` when it starts again at once.
  pause(onward=false){
    if(this.playing){
      this.lastTime=this.now();this.lastRaw=this.ticksIn(this.lastTime-this.baseTime);
      // In the first moment nothing has sounded yet, and the start is not to be lost.
      if(this.lastRaw<this.position){this.lastRaw=this.position;this.lastTime=this.baseTime+this.secondsAt(this.position);}
      this.position=this.fold(this.lastRaw);
    }
    this.playing=false;this.ticker.stop();this.letSleep();
    if(!onward)this.sync?.stop();
    this.silence();
    if(onward&&typeof this.sync?.device?.clear==='function'&&this.sink?.devices?.().has(this.sync.device))this.sync.emptied();
    this.onstate();
  }
  // A moment on the system clock, on the clock the notes are timed by, and back.
  fromSystem(ms){return this.sink?ms/1000:this.audioTime(ms);}
  toSystem(seconds){return this.sink?seconds*1000:performance.now()+(seconds-this.context.currentTime)*1000;}
  // The place and the tempo as another clock has them: the moment of tick 0, and how
  // long a tick is, in ms. null goes back to the song's own tempo.
  follow(zero,perTick,bpm){
    if(zero===null){
      if(this.outside===null)return;
      if(this.playing)this.pause();
      this.outside=null;return;
    }
    this.outside=this.bpm=bpm;
    if(!this.playing)return;
    const was=this.ticksIn(this.now()-this.baseTime);
    this.map=tempoMap({bpm});this.secondsPerTick=perTick/1000;
    this.baseTime=this.fromSystem(zero+this.shift*perTick);
    // Moved by hand, here or there: a real jump has to pick up its notes anew.
    const is=this.ticksIn(this.now()-this.baseTime);
    if(Math.abs(is-was)<PPQ/2)return;
    const place=is+this.shift;
    this.pause(true);this.position=this.fold(place);this.shift=0;this.lastRaw=place;
    this.begin(true);
  }
  stop(){this.pause();this.position=this.loop?(this.sequence?.start??0):(this.timeline.start||0);this.onstate();}
  seek(tick){
    const on=this.playing;this.pause();this.position=tick;this.prepareSequence();
    if(on)this.begin();else this.onstate();
  }
  setLoop(value){
    const on=this.playing;this.pause(true);const at=this.position;this.loop=value;this.position=at;this.prepareSequence();
    if(on)this.begin(true);else this.onstate();
  }
  schedule(){
    if(!this.playing)return;
    this.onpass();
    if(!this.playing)return;
    const now=this.now(),limit=now+.13;
    this.horizon=Math.max(this.horizon,this.ticksIn(limit-this.baseTime));
    this.sync?.run(this.toSystem(limit),tick=>this.toSystem(this.baseTime+this.secondsAt(tick-this.shift)));
    const sequence=this.sequence,from=sequence.start||0,span=Math.max(1,sequence.end-from);
    // Skip expired cycles after a suspended/background tab without a note burst.
    if(this.loop){
      const cycle=Math.max(0,Math.floor((this.ticksIn(now-this.baseTime)-from)/span));
      if(cycle>this.cycleIndex){this.cycleIndex=cycle;this.next=0;}
    }
    const send=(note,tick,at)=>{
      if(note.type){this.control(note,at);return;}
      const length=this.secondsAt(tick+note.length)-this.secondsAt(tick);
      if(at+length>now)this.voice(note,Math.max(at,now),Math.max(.001,length-Math.max(0,now-at)));
    };
    for(;this.leadNext<this.lead.length;this.leadNext++){
      const note=this.lead[this.leadNext],at=this.baseTime+this.secondsAt(note.tick);
      if(at>=limit)break;
      send(note,note.tick,at);
    }
    for(;this.baseTime+this.secondsAt(this.clickNext)<limit;this.clickNext+=this.beatTicks){
      const at=this.baseTime+this.secondsAt(this.clickNext);
      const tick=this.loop&&this.clickNext>=from?from+(this.clickNext-from)%span:this.clickNext;
      if(this.metronome&&at>now-.02)this.metronome(tick%this.barTicks===0,at);
    }
    let guard=0;
    while(guard++<4096){
      if(this.next>=this.items.length){
        const nextCycleTime=this.baseTime+this.secondsAt(from+(this.cycleIndex+1)*span);
        if(this.loop&&nextCycleTime<limit){this.cycleIndex++;this.next=0;if(!this.items.length)break;}
        else break;
      }
      const note=this.items[this.next];if(!note)break;
      const tick=note.tick+this.cycleIndex*span,at=this.baseTime+this.secondsAt(tick);
      if(at>=limit)break;
      send(note,tick,at);
      this.next++;
    }
    // Running out of material is not the end of the song: the transport keeps
    // counting until STOP or PAUSE, or wraps if a CYCLE range is set. A pattern
    // 00 marker is the exception -- that really does end it.
    const marker=this.sequence===this.timeline?this.timeline.stop:null;
    if(!this.loop&&marker!==null&&marker!==undefined&&
       now>=this.baseTime+this.secondsAt(marker)){
      this.pause();this.position=marker;this.onstate();return;
    }
    for(const v of this.voices)if(v.end<now){v.disconnect();this.voices.delete(v);}
  }
  silence(){
    if(this.sink)this.sink.allNotesOff();
    if(!this.context)return;
    const now=this.context.currentTime;
    for(const v of this.voices){
      try{v.gain.gain.cancelScheduledValues(now);v.gain.gain.setTargetAtTime(.00001,now,.009);for(const s of v.sources)s.stop(now+.04);}catch{}
      // Disconnect only after a short release, preventing clicky transport edits.
      setTimeout(()=>v.disconnect(),60);
    }
    this.voices.clear();
  }
  async audition(note,instrument='piano'){if(!this.sink)await this.unlock();this.voice({...note,instrument},this.now()+.008,Math.min(.65,note.length/PPQ*60/this.bpm));}
  // A note played by hand. Returns what ends it when the key comes up.
  live(note,delay=0){
    if(this.sink)return this.sink.live?this.sink.live(note,delay):()=>{};
    if(!this.context||this.context.state!=='running'){
      // The very first note has to wake the audio up, and plays if still held.
      let held=true,end=null;
      this.unlock().then(()=>{if(held)end=this.live(note,delay);}).catch(()=>{});
      return ()=>{held=false;if(end)end();};
    }
    const voice=this.voice(note,this.context.currentTime+.002+delay/1000,20);
    if(!voice)return ()=>{};
    return ()=>{
      const now=this.context.currentTime+delay/1000,level=voice.gain.gain;
      if(level.cancelAndHoldAtTime)level.cancelAndHoldAtTime(now);else level.cancelScheduledValues(now);
      level.setTargetAtTime(.00001,now,.05);voice.end=now+.35;
      for(const source of voice.sources){try{source.stop(now+.35);}catch{}}
      setTimeout(()=>{voice.disconnect();this.voices.delete(voice);},500+delay);
    };
  }
  // The metronome comes from the computer's speakers, as it did from the Atari's,
  // so it keeps out of the synths. at is seconds on the clock the notes use.
  tock(accent,at){
    const ctx=this.context;if(!ctx||ctx.state!=='running')return;
    const when=Math.max(ctx.currentTime,this.sink?this.audioTime(at*1000):at);
    const tone=ctx.createOscillator(),level=ctx.createGain();
    tone.type='square';tone.frequency.value=accent?1760:1175;
    level.gain.setValueAtTime(accent?.16:.09,when);level.gain.exponentialRampToValueAtTime(.0001,when+.04);
    tone.connect(level);level.connect(ctx.destination);
    tone.start(when);tone.stop(when+.05);
  }
  // Changing between MIDI and the built-in synth changes the clock, so a running
  // song is stopped on the old one and picked up at the same place on the new.
  setSink(sink){
    const next=sink||null;
    if(this.sink===next){this.silence();return;}
    const wasPlaying=this.playing;
    if(wasPlaying)this.pause();else this.silence();
    this.sink=next;
    if(!wasPlaying)return;
    if(next)this.begin();
    else this.unlock().then(()=>{if(!this.playing&&!this.sink)this.begin();}).catch(()=>{});
  }
  voice(note,at,duration){
    if(this.sink){
      // Real MIDI out replaces the built-in synth for playback.
      if(!Number.isFinite(at)||!Number.isFinite(duration)||duration<=0)return;
      this.sink.play(note,at*1000,duration*1000);
      return;
    }
    if(note.instrument==='percussion'){
      const drum={35:'kick',36:'kick',38:'snare',40:'snare',42:'hihat',44:'hihat',46:'hihat'}[note.pitch];
      if(!drum)return; // The demo kit contains kick, snare and hi-hat only.
      note={...note,instrument:drum};
    }
    const ctx=this.context;
    if(!ctx||!Number.isFinite(at)||!Number.isFinite(duration)||duration<=0)return;
    const gain=ctx.createGain();gain.connect(this.outlet(note));
    const sources=[],nodes=[gain];
    const velocity=Math.max(.02,note.velocity/127);
    let end=at+duration+.3;
    const osc=(type,freq,level=1)=>{
      const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(freq,at);
      const g=ctx.createGain();g.gain.value=level;o.connect(g);g.connect(gain);sources.push(o);nodes.push(g,o);return o;
    };
    const noise=(filterType,freq,q=1)=>{
      const n=ctx.createBufferSource();n.buffer=this.noise;n.loop=true;
      const f=ctx.createBiquadFilter();f.type=filterType;f.frequency.value=freq;f.Q.value=q;n.connect(f);f.connect(gain);sources.push(n);nodes.push(n,f);return f;
    };
    const envelope=(peak,attack,decay,hold,release)=>{
      const g=gain.gain;
      const a=Math.min(attack,duration*.2),d=Math.min(decay,duration*.55);
      g.setValueAtTime(.00001,at);g.linearRampToValueAtTime(peak,at+a);
      g.exponentialRampToValueAtTime(Math.max(.0001,peak*hold),at+a+d);
      g.exponentialRampToValueAtTime(Math.max(.0001,peak*hold*.6),at+duration);
      g.exponentialRampToValueAtTime(.00001,at+duration+release);end=at+duration+release+.015;
    };
    const freq=440*Math.pow(2,(note.pitch-69)/12);
    const program=Number.isFinite(note.program)?note.program:0;
    // 0..1 across the eight programs of a GM group: brighter towards the end.
    const bright=.55+(program%8)/8*.9;
    if(note.instrument==='kick'){
      const o=osc('sine',145*Math.pow(2,(note.pitch-36)/24));o.frequency.exponentialRampToValueAtTime(42,at+.15);
      duration=Math.min(duration+.10,.3);envelope(.38*velocity,.003,.12,.10,.08);
    }else if(note.instrument==='snare'){
      noise('bandpass',1800, .7);osc('triangle',175,.25);
      duration=Math.min(duration+.02,.17);envelope(.26*velocity,.002,.10,.05,.08);
    }else if(note.instrument==='hihat'){
      noise('highpass',6500,.5);duration=Math.min(duration,.085);envelope(.10*velocity,.001,.035,.08,.025);
    }else if(note.instrument==='bass'){
      // Within a family the exact program still shades the tone, so that picking
      // Synth Bass 2 instead of Electric Bass is audible.
      const synth=program>=36;
      osc(synth?'sawtooth':'triangle',freq,.7);
      osc('sine',freq*.5,.25);
      if(synth)osc('square',freq*1.005,.12*bright);
      envelope(.16*velocity,synth?.004:.010,.12,synth?.6:.42,.08);
    }else if(note.instrument==='organ'){
      osc('sine',freq,.6);osc('sine',freq*2,.3*bright);osc('sine',freq*3,.18*bright);
      osc('sine',freq*4,.08*bright);
      envelope(.11*velocity,.006,.03,.95,.06);
    }else if(note.instrument==='pluck'){
      osc('sawtooth',freq,.5);osc('triangle',freq*2,.12*bright);osc('sine',freq*3,.05*bright);
      envelope(.13*velocity,.003,.09,.18,.14);
    }else if(note.instrument==='pad'){
      osc('sawtooth',freq,.34);osc('sawtooth',freq*(1+.004*bright),.3);osc('sine',freq*.5,.2*bright);
      envelope(.10*velocity,.13,.22,.85,.45);
    }else if(note.instrument==='reed'){
      osc('square',freq,.28);osc('sine',freq*2,.16*bright);osc('triangle',freq*3,.08*bright);
      envelope(.11*velocity,.035,.10,.8,.14);
    }else if(note.instrument==='bell'){
      osc('sine',freq,1);osc('sine',freq*2.76,.32);osc('sine',freq*5.4,.1);
      envelope(.11*velocity,.002,.35,.12,.6);
    }else{
      // A small, piano-like additive voice. No recordings, downloads or plugins.
      osc('sine',freq,1);osc('sine',freq*2.002,.25*bright);osc('sine',freq*3.006,.075*bright);osc('triangle',freq,.08*bright);
      envelope(.12*Math.pow(velocity,1.4),.004,.12,.28,.22);
    }
    const voice={gain,sources,end,disconnect:()=>{for(const n of nodes){try{n.disconnect();}catch{}}}};
    this.voices.add(voice);
    for(const source of sources){source.start(at);source.stop(end);}
    return voice;
  }
}
