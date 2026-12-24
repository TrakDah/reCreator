import {PPQ} from './model.js';

// SYNCHRONIZATION, chapter 26 of the manual. MIDI Clock counts 24 to a quarter note,
// and a Song Position Pointer counts sixteenths, six clocks each.
const CLOCK = PPQ / 24, SIXTEENTH = PPQ / 4;
const START = 0xfa, GO_ON = 0xfb, STOP = 0xfc, PULSE = 0xf8, POINTER = 0xf2;

// Starts and stops another program or machine together with reCreator, and gives it
// the tempo. Ticks here count on through a CYCLE: what is recording at the other end
// is not to be thrown back every time round.
export class SyncOut {
  constructor() { this.device = null; this.delay = 0; this.running = false; this.sent = []; }
  connect(device) { if (device !== this.device) { this.stop(); this.device = device; } }
  start(tick) {
    this.stop();
    if (!this.device) return;
    this.running = true; this.begun = false; this.sent = [];
    // The clock has nothing before bar 1, so a count-in there is waited out.
    this.next = Math.max(0, Math.ceil(tick / SIXTEENTH)) * SIXTEENTH;
    this.command = this.next ? GO_ON : START;
    if (this.next) {
      const place = Math.min(16383, this.next / SIXTEENTH);
      this.device.send([POINTER, place & 127, place >> 7]);
    }
  }
  // Hands over every pulse up to `limit`. `timeOf` gives the moment of a tick in
  // milliseconds on the system clock.
  run(limit, timeOf) {
    if (!this.running) return;
    const now = performance.now();
    for (let at; (at = timeOf(this.next) + this.delay) < limit; this.next += CLOCK) {
      if (!this.begun) { this.device.send([this.command], Math.max(now, at - 2)); this.begun = true; }
      this.device.send([PULSE], Math.max(now, at));
      this.sent.push([this.next, at]);
    }
    while (this.sent.length && this.sent[0][1] < now) this.sent.shift();
  }
  // The queue of the device was emptied, by silencing notes on the same cable. The
  // pulses that were in it are sent again.
  emptied() {
    const now = performance.now(), lost = this.sent.find(([, at]) => at > now);
    if (lost) { this.next = lost[0]; this.sent = this.sent.filter(([tick]) => tick < lost[0]); }
  }
  stop() {
    if (!this.running) return;
    this.running = false;
    if (typeof this.device.clear === 'function') this.device.clear();
    this.device.send([STOP]);
  }
}

// Follows the clock of another program or machine. The place and the tempo come from
// a line drawn through the latest pulses, so that a pulse which is a little early or
// late does not shake the music.
const WINDOW = 24, SILENT_MS = 1000;
export class SyncIn {
  constructor() {
    this.input = null; this.running = false; this.armed = false; this.pulses = []; this.at = 0;
    this.onstart = () => {};    // (tick, ms, bpm or null)
    this.ontime = () => {};     // (ms at tick 0, ms per tick, bpm)
    this.onplace = () => {};    // (tick), while stopped
    this.onstop = () => {};
    this.heard = e => this.receive(e.data, e.timeStamp > 0 ? e.timeStamp : performance.now());
  }
  connect(input) {
    if (input === this.input) return;
    this.input?.removeEventListener('midimessage', this.heard);
    if (this.running) this.end();
    this.input = input; this.armed = false; this.pulses = [];
    if (!input) return;
    input.addEventListener('midimessage', this.heard);
    if (input.open) Promise.resolve(input.open()).catch(() => {});
  }
  receive(data, ms) {
    const [status] = data;
    if (status === POINTER) {
      this.at = (data[1] | data[2] << 7) * SIXTEENTH;
      // Moved while it runs: go on from there at the next pulse.
      if (this.running) this.armed = true; else this.onplace(this.at);
    } else if (status === START || status === GO_ON) {
      if (status === START) this.at = 0;
      this.armed = true;
    } else if (status === STOP) {
      this.armed = false;
      if (this.running) this.end();
    } else if (status === PULSE) this.pulse(ms);
  }
  pulse(ms) {
    if (this.pulses.length && ms - this.pulses.at(-1) > SILENT_MS) this.pulses = [];
    this.pulses.push(ms);
    if (this.pulses.length > WINDOW + 1) this.pulses.shift();
    this.last = performance.now();
    if (this.armed) {
      this.armed = false; this.tick = this.at;
      const line = this.line();
      this.running = true; this.watch();
      this.onstart(this.tick, ms, line && line.bpm);
      return;
    }
    if (!this.running) return;
    this.tick += CLOCK; this.at = this.tick;
    const line = this.line();
    if (line) this.ontime(line.zero, line.perTick, line.bpm);
  }
  // The best straight line through the latest pulses.
  line() {
    const n = this.pulses.length;
    if (n < 4) return null;
    const middle = (n - 1) / 2, mean = this.pulses.reduce((a, b) => a + b) / n;
    let up = 0, across = 0;
    this.pulses.forEach((ms, i) => { up += (i - middle) * (ms - mean); across += (i - middle) ** 2; });
    const perPulse = up / across;
    if (!(perPulse > 0)) return null;
    const now = mean + perPulse * middle, perTick = perPulse / CLOCK;
    return {perTick, bpm: 60000 / (perPulse * 24), zero: now - this.tick * perTick};
  }
  // A cable that is pulled out sends no Stop.
  watch() {
    clearInterval(this.watching);
    this.watching = setInterval(() => { if (performance.now() - this.last > SILENT_MS) this.end(); }, 250);
    this.watching.unref?.();
  }
  end() { clearInterval(this.watching); this.running = false; this.onstop(); }
}
