import {uid} from './model.js';

// What is being recorded into one track, kept apart from the app and the clocks.
//
// Every time that comes in is an absolute tick: it counts on through a cycle
// instead of jumping back, and 0 is the start of the pattern. The recorder folds
// it into the cycle itself, so it always knows which pass a note belongs to.
//
//   originals  what the track held before, less whatever RECORD or PUNCH erased
//   takes      what has been played, each marked with its pass
//
// Nothing is lost on the way: contents() works out the track afresh each time.
export const PUSH = 16;   // 1/48 note: a first note this early belongs on the beat

export class Recorder {
  // clear    RECORD: the old contents go at once
  // punch    the old contents go wherever we are dropped in
  // cycle    {start,end}: the range that repeats, or null
  // window   {from,to}: AUTODROP, record only inside here, or null
  // overdub  later passes add to earlier ones; otherwise they replace them
  // push     move a note played just ahead of the start onto it
  constructor({events = [], controls = [], clear = false, punch = false, cycle = null, window = null, overdub = true, push = true} = {}) {
    Object.assign(this, {clear, punch, cycle, window, overdub, push});
    this.originals = {events, controls};
    this.takes = [];
    this.held = new Map();
    this.erased = [];      // folded ranges that PUNCH has gone over
    this.settled = [];     // {pass, id}: takes that a hand edit has built upon
    this.wipes = [];       // {pass, from, to}: earlier takes a later pass replaced
    this.since = null;     // absolute tick of the open DROP, or null
    this.origin = 0;       // where recording can first begin
    this.early = 0;        // played before there was anywhere to put it
    this.changed = false;
  }

  get capturing() { return this.since !== null; }
  get span() { return this.cycle ? this.cycle.end - this.cycle.start : Infinity; }
  passOf(tick) { return this.cycle ? Math.max(0, Math.floor((tick - this.cycle.start) / this.span)) : 0; }
  fold(tick) { return tick - (this.cycle ? this.passOf(tick) * this.span : 0); }

  // The first place a note may go: the drop-in, the window or the cycle start.
  dropIn(tick, origin = tick) {
    if (this.capturing) return;
    this.since = tick;
    this.origin = Math.max(0, origin);
    this.changed = true;
  }

  dropOut(tick) {
    if (!this.capturing) return;
    const since = this.since;
    if (this.punch) this.erased.push(...this.ranges(since, tick));
    this.since = null;
    this.closeWipes(tick);
    this.changed = true;
  }

  // Where PUNCH has been between two absolute ticks, folded into the cycle.
  ranges(from, to) {
    if (this.window) {
      // AUTODROP erases its own stretch, as far as the song has come.
      const reached = this.passOf(to) > 0 ? this.window.to : Math.min(this.window.to, this.fold(to));
      return reached > this.window.from ? [{from: this.window.from, to: reached}] : [];
    }
    if (to <= from) return [];
    if (!this.cycle) return [{from, to}];
    if (to - from >= this.span) return [{from: Math.min(from, this.cycle.start), to: this.cycle.end}];
    if (this.passOf(from) === this.passOf(to)) return [{from: this.fold(from), to: this.fold(to)}];
    return [{from: this.fold(from), to: this.cycle.end}, {from: this.cycle.start, to: this.fold(to)}];
  }

  // Where an event played now belongs, or null when it is not being recorded.
  place(at, isNote) {
    let tick = Math.round(at), pass = this.passOf(tick);
    if (!this.capturing) return null;
    const near = this.push && isNote ? PUSH : 0;
    // Just ahead of the next time round: meant for its first beat.
    if (this.cycle && !this.window && near) {
      const left = this.cycle.start + (pass + 1) * this.span - tick;
      if (tick >= this.cycle.start && left <= near) { tick += left; pass += 1; }
    }
    let local = this.cycle ? tick - pass * this.span : tick;
    const from = this.window ? this.window.from : pass > 0 ? this.cycle.start : this.origin;
    const to = this.window ? this.window.to : Infinity;
    if (local < from) {
      if (from - local > near) { if (isNote && !this.window) this.early += 1; return null; }
      local = from;
    }
    if (local >= to || local < 0) return null;
    return {tick: local, pass};
  }

  noteOn(key, at, pitch, velocity) {
    this.noteOff(key, at);
    const spot = this.place(at, true);
    if (!spot) return;
    if (this.cycle && !this.overdub && spot.pass > 0 && !this.wipes.some(w => w.pass === spot.pass))
      this.wipes.push({pass: spot.pass, from: spot.tick, to: Infinity});
    this.held.set(key, {...spot, at: Math.round(at), pitch, velocity});
    this.changed = true;
  }

  noteOff(key, at) {
    const note = this.held.get(key);
    if (!note) return;
    this.held.delete(key);
    const end = this.window ? this.window.to : this.cycle ? this.cycle.end : Infinity;
    const length = Math.max(1, Math.min(Math.round(at) - note.at, end - note.tick));
    this.takes.push({pass: note.pass, event: {id: uid('note'), tick: note.tick, length, pitch: note.pitch, velocity: note.velocity}});
    this.changed = true;
  }

  // `touch` is a fader: while it is moved, what it did there before goes. `own` is
  // the port and channel, when they are not those of the track.
  control(at, {type, data1, data2 = 0, data, touch = false, own = {}}) {
    const spot = this.place(at, false);
    if (!spot) return false;
    this.takes.push({pass: spot.pass, touch, event: {id: uid('event'), tick: spot.tick, type, ...(type === 'sysex' ? {data} : {data1, data2}), ...own}});
    this.changed = true;
    return true;
  }

  closeWipes(tick) {
    const pass = this.passOf(tick);
    for (const wipe of this.wipes) if (wipe.to === Infinity)
      wipe.to = pass > wipe.pass ? this.cycle.end : pass === wipe.pass ? Math.max(wipe.from, this.fold(tick)) : wipe.from;
  }

  // UNDO while recording: the latest pass goes, and what it replaced comes back.
  undoLayer() {
    const passes = [...this.takes, ...this.held.values()].map(t => t.pass);
    if (!passes.length) return false;
    const last = Math.max(...passes);
    this.takes = this.takes.filter(t => t.pass !== last);
    for (const [key, note] of this.held) if (note.pass === last) this.held.delete(key);
    this.wipes = this.wipes.filter(w => w.pass !== last);
    this.changed = true;
    return true;
  }

  // The times round that something was played in: [{pass, ids}].
  layers() {
    const found = new Map();
    for (const {pass, id} of [...this.settled, ...this.takes.map(t => ({pass: t.pass, id: t.event.id}))])
      found.set(pass, [...(found.get(pass) || []), id]);
    return [...found].sort((a, b) => a[0] - b[0]).map(([pass, ids]) => ({pass, ids}));
  }
  removeLayer(pass) {
    const gone = new Set(this.settled.filter(t => t.pass === pass).map(t => t.id)), stays = event => !gone.has(event.id);
    this.originals = {events: this.originals.events.filter(stays), controls: this.originals.controls.filter(stays)};
    this.settled = this.settled.filter(t => t.pass !== pass);
    this.takes = this.takes.filter(t => t.pass !== pass);
    for (const [key, note] of this.held) if (note.pass === pass) this.held.delete(key);
    this.wipes = this.wipes.filter(w => w.pass !== pass);
    this.changed = true;
  }

  // The recording ends here. Keys still down end with it.
  finish(at) {
    for (const key of [...this.held.keys()]) this.noteOff(key, at);
    this.dropOut(at);
    this.closeWipes(at);
  }

  get count() { return this.takes.length; }

  // The track as it stands at an absolute tick.
  contents(at) {
    const erased = this.punch && this.capturing
      // What PUNCH is running over now is silent from here to where it ends.
      ? [...this.erased, ...(this.window ? [{...this.window}]
        : this.passOf(at) > this.passOf(this.since)
          ? this.ranges(this.since, at).concat({from: this.fold(at), to: Infinity})
          : [{from: this.fold(this.since), to: Infinity}])]
      : this.erased;
    const gone = event => erased.some(r => event.tick >= r.from && event.tick < r.to);
    // A note that rings into an erased stretch is cut where the stretch begins.
    const trim = event => {
      const end = erased.reduce((most, r) => event.tick < r.from ? Math.min(most, r.from) : most, Infinity);
      return event.tick + event.length > end ? {...event, length: end - event.tick} : event;
    };
    // Each stroke of a fader, from its first event to its last.
    const fader = e => [e.type, e.data1, e.port, e.channel].join('/'), strokes = new Map();
    for (const {touch, pass, event} of this.takes) if (touch) {
      const key = `${pass}/${fader(event)}`, s = strokes.get(key) || {pass, fader: fader(event), from: event.tick, to: event.tick};
      s.from = Math.min(s.from, event.tick); s.to = Math.max(s.to, event.tick); strokes.set(key, s);
    }
    const passed = (event, pass) => event.type && strokes.size && [...strokes.values()].some(s =>
      pass < s.pass && s.fader === fader(event) && event.tick >= s.from && event.tick <= s.to);
    const old = list => this.clear ? [] : list.filter(event => !gone(event) && !passed(event, -1));
    const live = this.takes.filter(t => !passed(t.event, t.pass) &&
      !this.wipes.some(w => t.pass < w.pass && t.event.tick >= w.from && t.event.tick < w.to));
    const order = (a, b) => a.tick - b.tick;
    return {
      events: [...old(this.originals.events).map(trim), ...live.map(t => t.event).filter(e => !e.type)].sort(order),
      controls: [...old(this.originals.controls), ...live.map(t => t.event).filter(e => e.type)].sort(order),
    };
  }

  // The track was edited by hand while recording: go on from how it is now.
  rebase({events = [], controls = []}) {
    this.originals = {events, controls};
    this.settled.push(...this.takes.map(t => ({pass: t.pass, id: t.event.id})));
    this.takes = []; this.erased = []; this.wipes = [];
    this.clear = false; this.punch = false;
    this.changed = false;
  }
}
