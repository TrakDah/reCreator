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
    this.port = null;          // the one device, when every port shares it
    this.routes = new Map();   // 'A'..'F' -> device, when ports have their own
    this.programs = new Map(); // device -> channel -> last program sent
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
    return this.active;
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
    const program = Number.isFinite(note.program) ? note.program : 0;
    const allowed = note.sendProgram !== false;
    if (allowed && channel !== DRUM_CHANNEL && this.programs.get(device)?.get(channel) !== program) {
      if (!this.programs.has(device)) this.programs.set(device, new Map());
      this.programs.get(device).set(channel, program);
      // Ahead of the note: at an identical timestamp a synth may sound the note
      // before it has switched program, giving the channel's previous sound.
      device.send([0xc0 | channel, program], Math.max(performance.now(), at - PROGRAM_LEAD));
    }
    device.send([0x90 | channel, pitch, velocity], at);
    device.send([0x80 | channel, pitch, 0], at + Math.max(20, duration));
  }

  allNotesOff() {
    for (const device of this.devices()) this.silence(device);
  }

  silence(device) {
    // Notes are handed to the MIDI layer ahead of time, so stopping has to empty
    // that queue first. Otherwise queued Note Ons still sound after STOP, and
    // queued Note Offs arrive during the next run and cut notes short.
    if (typeof device.clear === 'function') device.clear();
    for (let channel = 0; channel < 16; channel += 1) {
      device.send([0xb0 | channel, 123, 0]);
      device.send([0xb0 | channel, 120, 0]);
    }
  }
}
