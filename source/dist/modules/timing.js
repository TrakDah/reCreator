// MIDI timing measurement. Sends notes to an output on a fixed grid, listens on
// an input, and reports how far each arrival fell from the instant it was
// scheduled for. Point both at the same loopback port.
//
// The statistics are separated from the scheduling so they can be tested
// without a browser or a MIDI device.

export const PUMP = 25;        // ms between look-ahead passes, as in playback
export const LOOKAHEAD = 130;  // ms of notes handed to the MIDI layer in advance
const NOTE = 60, VELOCITY = 100, CHANNEL = 0, GATE = 40;

// A control run whose grid divides evenly into the pump is not a control: every
// note is late by the same amount, and a constant offset cancels out of jitter.
export const phaseLocked = (interval, scheduled) => !scheduled && interval % PUMP === 0;

export function summarise(expected, arrivals, {interval = 137, scheduled = true} = {}) {
  const paired = Math.min(expected.length, arrivals.length);
  if (paired < 5) return {ok: false, sent: expected.length, received: arrivals.length};
  const errors = [];
  for (let i = 0; i < paired; i += 1) errors.push(arrivals[i] - expected[i]);
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
  // Latency is not jitter: remove the constant offset before measuring spread.
  const centred = errors.map(e => e - mean);
  const sorted = centred.slice().sort((a, b) => a - b);
  const sd = Math.sqrt(centred.reduce((a, b) => a + b * b, 0) / centred.length);
  const at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  const worst = centred.reduce((most, e) => Math.max(most, Math.abs(e)), 0);
  const buckets = new Array(12).fill(0);
  for (const e of centred) buckets[Math.min(11, Math.floor(Math.abs(e)))] += 1;
  const lost = expected.length - arrivals.length;
  return {
    ok: true, sent: expected.length, received: arrivals.length, lost,
    mean, sd, worst, interval, scheduled,
    p95: Math.max(Math.abs(at(0.025)), Math.abs(at(0.975))),
    buckets, locked: phaseLocked(interval, scheduled),
    verdict: verdictFor({sd, worst, lost, scheduled}),
  };
}

function verdictFor({sd, worst, lost, scheduled}) {
  if (!scheduled) return {rank: 'control', text: 'Control run: this is meant to be loose. Compare its spread with a scheduled run.'};
  if (lost) return {rank: 'bad', text: `${lost} notes never arrived. Timing figures mean little until that is explained.`};
  if (sd < 1 && worst < 5) return {rank: 'good', text: 'Tight. The spread is about the transmission time of one MIDI message, which is the floor the protocol imposes.'};
  if (sd < 3 && worst < 15) return {rank: 'fair', text: 'Usable but not tight. Worth retesting with background throttling disabled.'};
  return {rank: 'bad', text: 'Loose. Something beyond ordinary scheduling noise; check for other load and retest.'};
}

// A uniform 0..PUMP lateness has this spread. The control run should land near
// it, which is how we know the harness itself is honest.
export const expectedControlSd = () => PUMP / Math.sqrt(12);

export class TimingRun {
  constructor({output, input, clock, onProgress = () => {}, onDone = () => {}}) {
    this.output = output; this.input = input; this.clock = clock;
    this.onProgress = onProgress; this.onDone = onDone;
    this.timer = null; this.running = false;
  }

  start({seconds = 30, interval = 137, scheduled = true} = {}) {
    if (this.running) return;
    const count = Math.max(5, Math.floor(seconds * 1000 / interval));
    this.expected = []; this.arrivals = []; this.running = true;
    this.settings = {interval, scheduled};

    this.input.onmidimessage = event => {
      if ((event.data[0] & 0xf0) !== 0x90 || !event.data[2]) return;
      this.arrivals.push(event.timeStamp);
    };

    // Every deadline is fixed once, up front, from the same clock reading.
    const origin = this.clock() + 400;
    for (let i = 0; i < count; i += 1) this.expected.push(origin + i * interval);

    let next = 0;
    const pump = () => {
      if (!this.running) return;
      const horizon = performance.now() + (scheduled ? LOOKAHEAD : 0);
      while (next < count && this.expected[next] <= horizon) {
        const at = scheduled ? this.expected[next] : 0;   // 0 means send now
        this.output.send([0x90 | CHANNEL, NOTE, VELOCITY], at);
        this.output.send([0x80 | CHANNEL, NOTE, 0], scheduled ? at + GATE : 0);
        next += 1;
      }
      this.onProgress(next, count, this.arrivals.length);
      if (next >= count && performance.now() > this.expected[count - 1] + 600) this.finish();
    };
    this.timer = setInterval(pump, PUMP);
    pump();
  }

  finish() {
    if (!this.running) return;
    this.stop();
    this.onDone(summarise(this.expected, this.arrivals, this.settings));
  }

  stop() {
    this.running = false;
    clearInterval(this.timer); this.timer = null;
    if (this.input) this.input.onmidimessage = null;
    if (this.output) this.output.send([0xb0 | CHANNEL, 123, 0]);
  }
}
