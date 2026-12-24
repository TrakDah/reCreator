// Live MIDI input: a keyboard, a pad, or a program on a virtual cable. It hands
// on what was played together with the moment the message arrived.

import {toHex} from './sysex.js';

const KINDS = {0xa0: 'keypressure', 0xb0: 'control', 0xc0: 'program', 0xd0: 'pressure', 0xe0: 'bend'};
export const ALL_INPUTS = '*';

export class MidiIn {
  constructor() {
    this.open = new Map();        // input device -> its listener
    this.onnote = () => {};       // ({on, key, pitch, velocity, at})
    this.oncontrol = () => {};    // ({type, data1, data2, at})
    this.onsysex = () => {};      // ({data, at}), the bytes between F0 and F7 as hex
    this.paused = false;
  }

  // Listen to the named input, or to all of them. A cable that reCreator itself
  // plays into is left out: hearing its own notes would send them round forever.
  // Returns the names that are being listened to.
  listen(access, wanted, busy = new Set()) {
    const inputs = access ? Array.from(access.inputs?.values() || []) : [];
    const chosen = new Set(inputs.filter(i => i.addEventListener && i.state !== 'disconnected' &&
      !busy.has(i.name) && (wanted === ALL_INPUTS || i.name === wanted)));
    for (const [input, heard] of this.open) if (!chosen.has(input)) {
      input.removeEventListener('midimessage', heard);
      this.open.delete(input);
    }
    for (const input of chosen) if (!this.open.has(input)) {
      const heard = event => this.receive(event, input.id);
      input.addEventListener('midimessage', heard);
      if (input.open) Promise.resolve(input.open()).catch(() => {});
      this.open.set(input, heard);
    }
    return Array.from(this.open.keys()).map(input => input.name);
  }

  receive(event, source) {
    if (this.paused || !event.data?.length) return;
    const [status, data1 = 0, data2 = 0] = event.data;
    const at = event.timeStamp > 0 ? event.timeStamp : performance.now();
    if (status === 0xf0) return this.onsysex({data: toHex(event.data.slice(1, -1)), at});
    const kind = status & 0xf0;
    if (kind === 0x80 || kind === 0x90) {
      const key = `${source}/${status & 15}/${data1}`;
      return this.onnote({on: kind === 0x90 && data2 > 0, key, pitch: data1, velocity: data2, at});
    }
    if (!KINDS[kind]) return;                        // clock and the like
    if (kind === 0xb0 && data1 >= 120) return;       // all notes off and other modes
    this.oncontrol({type: KINDS[kind], data1, data2: kind === 0xc0 || kind === 0xd0 ? 0 : data2, at});
  }
}

// The computer's own keys as a small piano: the A row is white, the row above it
// black, and Z and X move an octave. Codes, not letters, so any layout works.
const PIANO = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ',
  'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
export const pianoStep = code => { const step = PIANO.indexOf(code); return step < 0 ? null : step; };
