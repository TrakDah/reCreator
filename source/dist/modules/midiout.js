import {controlBytes} from './model.js';

// Real MIDI output. The browser hands us a list of ports; the Microsoft GS
// Wavetable Synth, a virtual cable and a hardware interface are all just
// entries in it. Nothing here is specific to any one of them.
//
// Web MIDI needs a secure context (https, localhost, or an extension) and an
// explicit permission grant triggered by a user gesture. When it is not
// available the app keeps using its built-in synth.

export const DRUM_CHANNEL = 9;
const PROGRAM_LEAD = 8; // ms
// A note lets go this long before its end. Of a key struck again right there, the
// Note Off could otherwise arrive after the new Note On, and silence it.
const OFF_LEAD = 3; // ms
// How long leaving the page may be held up, in milliseconds: at most for the queue to
// run out, and then for the last messages to get through.
const LONGEST_HOLD = 500, LAST_WORDS = 60;
const holdFor = ms => { const end = performance.now() + ms; while (performance.now() < end); };
// How late notes came back: the extremes, and how many at each tenth of a ms.
const noFigures = () => ({ count: 0, least: Infinity, most: -Infinity, steps: new Map() });

export class MidiOut {
  constructor() {
    this.access = null;
    this.port = null;          // the one device, when every port shares it
    this.routes = new Map();   // 'A'..'F' -> device, when ports have their own
    this.sent = {};            // 'A'..'F' -> notes sent since START
    this.returns = new Map();  // device -> what a loopback cable echoes back
    this.programs = new Map(); // device -> channel -> last program sent
    this.sounded = new Map();  // device -> every key played there, for silence
    this.latest = 0;           // when the last note handed over begins
    this.onports = () => {};
    this.wantsSysex = false;   // ask for it, since the browser has a question of its own
    this.sysex = false;        // whether it was allowed
  }

  static supported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  // Call from a click. Resolves to the port list, or throws with a reason a
  // person can act on.
  async request() {
    if (this.access && (this.sysex || !this.wantsSysex)) return this.list();
    if (!MidiOut.supported()) {
      throw Error('This browser has no Web MIDI. Chrome or Edge, served from localhost, is the working combination.');
    }
    const old = this.access;
    if (this.wantsSysex) {
      // A no to SysEx is not a no to MIDI.
      try { this.access = await navigator.requestMIDIAccess({ sysex: true }); this.sysex = true; } catch { this.wantsSysex = false; }
      if (this.sysex && old) old.onstatechange = null;
      if (!this.sysex && old) return this.list();
    }
    if (!this.sysex) try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (error) {
      if (error && error.name === 'SecurityError') {
        throw Error('MIDI needs a secure context. Serve the folder with "python3 -m http.server" and open it on localhost.');
      }
      throw Error('MIDI access was refused.');
    }
    this.access.onstatechange = () => this.onports(this.list());
    return this.list();
  }

  list() {
    if (!this.access) return [];
    return Array.from(this.access.outputs.values()).map(port => ({ id: port.id, name: port.name }));
  }

  inputs() {
    if (!this.access) return [];
    return Array.from(this.access.inputs.values()).map(port => ({ id: port.id, name: port.name }));
  }

  portFor(id, kind) {
    if (!this.access) return null;
    for (const port of this.access[kind].values()) if (port.id === id) return port;
    return null;
  }

  select(id) {
    this.allNotesOff();
    this.programs.clear();
    this.routes.clear();
    this.port = null;
    if (!id || !this.access) return null;
    for (const port of this.access.outputs.values()) if (port.id === id) this.port = port;
    return this.port ? { id: this.port.id, name: this.port.name } : null;
  }

  // Give each port letter its own device, by id. Two letters may share one.
  route(ids) {
    this.allNotesOff();
    this.programs.clear();
    this.routes.clear();
    this.port = null;
    for (const [letter, id] of Object.entries(ids || {})) {
      const device = this.portFor(id, 'outputs');
      if (device) this.routes.set(letter, device);
    }
    this.listen();
    this.panic();   // whatever a page before this one left sounding
    return this.active;
  }

  // A loopback cable is also an input, so it can tell when each note really came
  // out at the far end. A synth has no such input and is simply not measured.
  listen() {
    for (const back of this.returns.values()) back.input.removeEventListener('midimessage', back.heard);
    this.returns.clear();
    this.sent = {};
    if (!this.access) return;
    for (const device of this.devices()) {
      const input = Array.from(this.access.inputs?.values() || []).find(p => p.name === device.name);
      if (!input || !input.addEventListener) continue;
      const back = { input, waiting: [], ...noFigures() };
      back.heard = event => {
        const [status, pitch, velocity] = event.data;
        if ((status & 0xf0) !== 0x90 || !velocity) return;
        const key = (status & 15) << 7 | pitch;
        // The nearest note of its key. One that got lost is not to be taken for a
        // very late one, nor the last of the run before for a very early one.
        const away = w => Math.abs(event.timeStamp - w.at);
        let found = null;
        for (const w of back.waiting) if (w.key === key && (!found || away(w) < away(found))) found = w;
        if (!found || event.timeStamp < found.at - 20) return;
        back.waiting = back.waiting.filter(w => w.key !== key || w.at > found.at);
        const late = event.timeStamp - found.at, step = Math.round(late * 10);
        back.count += 1;
        back.least = Math.min(back.least, late);
        back.most = Math.max(back.most, late);
        back.steps.set(step, (back.steps.get(step) || 0) + 1);
      };
      input.addEventListener('midimessage', back.heard);
      if (input.open) Promise.resolve(input.open()).catch(() => {});
      this.returns.set(device, back);
    }
  }

  // For one port letter: notes sent, notes heard back, and how unevenly.
  flow(letter) {
    const back = this.returns.get(this.deviceFor(letter));
    let middle = null;
    if (back?.count) {
      let left = back.count >> 1;
      for (const [step, count] of [...back.steps].sort((a, b) => a[0] - b[0])) {
        if (left < count) { middle = step / 10; break; }
        left -= count;
      }
    }
    return { sent: this.sent[letter] || 0, measured: Boolean(back), back: back ? back.count : 0,
      delay: middle,
      uneven: middle === null ? null : Math.max(back.most - middle, middle - back.least, 0) };
  }

  // START counts from nothing, so the figures are those of the whole run. They stay
  // after STOP, to be read, and CONT adds to them.
  startOver() {
    this.sent = {};
    for (const back of this.returns.values()) Object.assign(back, { waiting: [] }, noFigures());
  }

  deviceFor(letter) { return this.routes.get(letter || 'A') || this.port; }
  devices() { return new Set([...this.routes.values(), this.port].filter(Boolean)); }

  get active() { return this.devices().size > 0; }

  // when and duration are milliseconds in the performance.now() domain, which
  // is what Web MIDI timestamps use. The caller converts from its own clock.
  play(note, when, duration) {
    const device = this.deviceFor(note.port);
    if (!device) return;
    const at = Math.max(performance.now(), when);
    const channel = (note.channel || 0) & 15;
    const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
    const velocity = Math.max(1, Math.min(127, Math.round(note.velocity)));
    this.setProgram(device, channel, note, at);
    device.send([0x90 | channel, pitch, velocity], at);
    this.latest = Math.max(this.latest, at);
    this.remember(device, channel, pitch);
    this.sent[note.port || 'A'] = (this.sent[note.port || 'A'] || 0) + 1;
    const back = this.returns.get(device);
    if (back) {
      back.waiting.push({ key: channel << 7 | pitch, at });
      if (back.waiting.length > 500) back.waiting.shift();
    }
    device.send([0x80 | channel, pitch, 0], at + Math.max(20, duration - OFF_LEAD));
  }

  setProgram(device, channel, note, at) {
    const program = Number.isFinite(note.program) ? note.program : 0;
    if (note.sendProgram === false || channel === DRUM_CHANNEL || this.programs.get(device)?.get(channel) === program) return;
    if (!this.programs.has(device)) this.programs.set(device, new Map());
    this.programs.get(device).set(channel, program);
    // Ahead of the note: at an identical timestamp a synth may sound the note
    // before it has switched program, giving the channel's previous sound.
    device.send([0xc0 | channel, program], Math.max(performance.now(), at - PROGRAM_LEAD));
  }

  // A note played by hand: it sounds now and lasts until the key comes up.
  // Returns what ends it, on the device where it began.
  // `delay` is for an echo, in milliseconds.
  live(note, delay = 0) {
    const device = this.deviceFor(note.port);
    if (!device) return () => {};
    const channel = (note.channel || 0) & 15;
    const later = () => delay ? [performance.now() + delay] : [];
    this.setProgram(device, channel, note, performance.now());
    device.send([0x90 | channel, note.pitch, note.velocity], ...later());
    this.remember(device, channel, note.pitch);
    return () => device.send([0x80 | channel, note.pitch, 0], ...later());
  }

  // A controller, bend, program change or pressure, a moment ahead of any note at
  // the same place. A program needs longer, because the synth has to load it.
  control(event, when) {
    const device = this.deviceFor(event.port);
    if (!device || event.type === 'sysex' && !this.sysex) return;
    const lead = event.type === 'program' ? PROGRAM_LEAD : 1;
    device.send(controlBytes(event), Math.max(performance.now(), when - lead));
  }

  // Bend, modulation, sustain and pressure back to rest on every channel. Volume
  // and pan are left as they are, being part of the mix.
  resetControls() {
    for (const device of this.devices())
      for (let channel = 0; channel < 16; channel += 1)
        for (const bytes of [[0xb0 | channel, 64, 0], [0xb0 | channel, 1, 0], [0xe0 | channel, 0, 64], [0xd0 | channel, 0]])
          device.send(bytes);
  }

  remember(device, channel, pitch) {
    if (!this.sounded.has(device)) this.sounded.set(device, new Set());
    this.sounded.get(device).add(channel << 7 | pitch);
  }

  // Everything quiet and at rest: what STOP does.
  panic() {
    this.allNotesOff();
    this.resetControls();
  }

  // The page is about to go, and with it the Note Offs still in the queue. Not every
  // browser can empty that queue, so notes already handed over must be let out before
  // they can be ended. The page has to be held meanwhile: nothing runs once it is left.
  leave(hold = holdFor) {
    if (!this.active) return;
    this.allNotesOff();
    hold(Math.min(LONGEST_HOLD, Math.max(0, this.latest - performance.now()) + 5));
    this.panic();
    hold(LAST_WORDS);
  }

  allNotesOff() {
    for (const device of this.devices()) this.silence(device);
  }

  silence(device) {
    // Notes are handed to the MIDI layer ahead of time, so stopping has to empty
    // that queue first. Otherwise queued Note Ons still sound after STOP, and
    // queued Note Offs arrive during the next run and cut notes short.
    if (typeof device.clear === 'function') device.clear();
    const back = this.returns.get(device);
    if (back) back.waiting.length = 0;
    // Some synths heed no All Notes Off, so each key played gets a Note Off of its own.
    for (const key of this.sounded.get(device) || []) device.send([0x80 | key >> 7, key & 127, 0]);
    for (let channel = 0; channel < 16; channel += 1) {
      device.send([0xb0 | channel, 123, 0]);
      device.send([0xb0 | channel, 120, 0]);
    }
  }
}
