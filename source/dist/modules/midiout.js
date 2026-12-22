// Real MIDI output. The browser hands us a list of ports; the Microsoft GS
// Wavetable Synth, a virtual cable and a hardware interface are all just
// entries in it. Nothing here is specific to any one of them.
//
// Web MIDI needs a secure context (https, localhost, or an extension) and an
// explicit permission grant triggered by a user gesture. When it is not
// available the app keeps using its built-in synth.

export const DRUM_CHANNEL = 9;
const PROGRAM_LEAD = 8; // ms

export class MidiOut {
  constructor() {
    this.access = null;
    this.port = null;
    this.programs = new Map();
    this.onports = () => {};
  }

  static supported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  // Call from a click. Resolves to the port list, or throws with a reason a
  // person can act on.
  async request() {
    if (this.access) return this.list();
    if (!MidiOut.supported()) {
      throw Error('This browser has no Web MIDI. Chrome or Edge, served from localhost, is the working combination.');
    }
    try {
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
    this.port = null;
    if (!id || !this.access) return null;
    for (const port of this.access.outputs.values()) if (port.id === id) this.port = port;
    return this.port ? { id: this.port.id, name: this.port.name } : null;
  }

  get active() { return Boolean(this.port); }

  // when and duration are milliseconds in the performance.now() domain, which
  // is what Web MIDI timestamps use. The caller converts from its own clock.
  play(note, when, duration) {
    if (!this.port) return;
    const at = Math.max(performance.now(), when);
    const channel = (note.channel || 0) & 15;
    const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
    const velocity = Math.max(1, Math.min(127, Math.round(note.velocity)));
    const program = Number.isFinite(note.program) ? note.program : 0;
    const allowed = note.sendProgram !== false;
    if (allowed && channel !== DRUM_CHANNEL && this.programs.get(channel) !== program) {
      this.programs.set(channel, program);
      // Ahead of the note: at an identical timestamp a synth may sound the note
      // before it has switched program, giving the channel's previous sound.
      this.port.send([0xc0 | channel, program], Math.max(performance.now(), at - PROGRAM_LEAD));
    }
    this.port.send([0x90 | channel, pitch, velocity], at);
    this.port.send([0x80 | channel, pitch, 0], at + Math.max(20, duration));
  }

  allNotesOff() {
    if (!this.port) return;
    // Notes are handed to the MIDI layer ahead of time, so stopping has to empty
    // that queue first. Otherwise queued Note Ons still sound after STOP, and
    // queued Note Offs arrive during the next run and cut notes short.
    if (typeof this.port.clear === 'function') this.port.clear();
    for (let channel = 0; channel < 16; channel += 1) {
      this.port.send([0xb0 | channel, 123, 0]);
      this.port.send([0xb0 | channel, 120, 0]);
    }
  }
}
