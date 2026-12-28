import {sysexBytes} from './sysex.js';
export const MIN_START_BARS = -32;
export const PPQ = 192;
export const CHAINS = ['A', 'B', 'C', 'D'];
export const INSTRUMENTS = { piano: 'Piano', bass: 'Bass', kick: 'Kick', snare: 'Snare', hihat: 'Hi-hat' };
// The General MIDI program set. Assignment is per port and channel, and is what
// gets written into the MIDI file; the built-in synth only approximates it.
export const GM_PROGRAMS = 'Acoustic Grand Piano,Bright Acoustic Piano,Electric Grand Piano,Honky-tonk Piano,Electric Piano 1,Electric Piano 2,Harpsichord,Clavi,Celesta,Glockenspiel,Music Box,Vibraphone,Marimba,Xylophone,Tubular Bells,Dulcimer,Drawbar Organ,Percussive Organ,Rock Organ,Church Organ,Reed Organ,Accordion,Harmonica,Tango Accordion,Acoustic Guitar (nylon),Acoustic Guitar (steel),Electric Guitar (jazz),Electric Guitar (clean),Electric Guitar (muted),Overdriven Guitar,Distortion Guitar,Guitar Harmonics,Acoustic Bass,Electric Bass (finger),Electric Bass (pick),Fretless Bass,Slap Bass 1,Slap Bass 2,Synth Bass 1,Synth Bass 2,Violin,Viola,Cello,Contrabass,Tremolo Strings,Pizzicato Strings,Orchestral Harp,Timpani,String Ensemble 1,String Ensemble 2,Synth Strings 1,Synth Strings 2,Choir Aahs,Voice Oohs,Synth Voice,Orchestra Hit,Trumpet,Trombone,Tuba,Muted Trumpet,French Horn,Brass Section,Synth Brass 1,Synth Brass 2,Soprano Sax,Alto Sax,Tenor Sax,Baritone Sax,Oboe,English Horn,Bassoon,Clarinet,Piccolo,Flute,Recorder,Pan Flute,Blown Bottle,Shakuhachi,Whistle,Ocarina,Lead 1 (square),Lead 2 (sawtooth),Lead 3 (calliope),Lead 4 (chiff),Lead 5 (charang),Lead 6 (voice),Lead 7 (fifths),Lead 8 (bass + lead),Pad 1 (new age),Pad 2 (warm),Pad 3 (polysynth),Pad 4 (choir),Pad 5 (bowed),Pad 6 (metallic),Pad 7 (halo),Pad 8 (sweep),FX 1 (rain),FX 2 (soundtrack),FX 3 (crystal),FX 4 (atmosphere),FX 5 (brightness),FX 6 (goblins),FX 7 (echoes),FX 8 (sci-fi),Sitar,Banjo,Shamisen,Koto,Kalimba,Bag pipe,Fiddle,Shanai,Tinkle Bell,Agogo,Steel Drums,Woodblock,Taiko Drum,Melodic Tom,Synth Drum,Reverse Cymbal,Guitar Fret Noise,Breath Noise,Seashore,Bird Tweet,Telephone Ring,Helicopter,Applause,Gunshot'.split(',');
export const GM_FAMILIES = [
  {name:'Piano', from:0}, {name:'Chromatic Percussion', from:8}, {name:'Organ', from:16},
  {name:'Guitar', from:24}, {name:'Bass', from:32}, {name:'Strings', from:40},
  {name:'Ensemble', from:48}, {name:'Brass', from:56}, {name:'Reed', from:64},
  {name:'Pipe', from:72}, {name:'Synth Lead', from:80}, {name:'Synth Pad', from:88},
  {name:'Synth Effects', from:96}, {name:'Ethnic', from:104}, {name:'Percussive', from:112},
  {name:'Sound Effects', from:120},
];
export const DRUM_CHANNEL = 9; // zero-based: MIDI channel 10
export const channelKey = (port, channel) => `${port || 'A'}:${channel}`;

// Older files stored a name here; read those as the nearest GM program.
const LEGACY = {piano:0, bass:33, percussion:0};
export function channelProgram(song, port, channel) {
  if (channel === DRUM_CHANNEL) return 0;
  const stored = song.channelSounds?.[channelKey(port, channel)];
  if (typeof stored === 'number') return Math.max(0, Math.min(127, Math.floor(stored)));
  if (typeof stored === 'string' && stored in LEGACY) return LEGACY[stored];
  return channel === 1 ? 33 : 0;
}
export function setChannelProgram(song, port, channel, program) {
  if (!(Number.isInteger(program) && program >= 0 && program <= 127)) throw Error('Program 0-127.');
  if (!song.channelSounds) song.channelSounds = {};
  song.channelSounds[channelKey(port, channel)] = program;
}
export const programName = program =>
  `${String(program + 1).padStart(3, '0')} ${GM_PROGRAMS[program] || 'Program'}`;

// What the built-in synth should use for a given GM program. It is a rough
// family map, not an emulation: the MIDI file carries the real program number.
export function previewVoice(program, channel) {
  if (channel === DRUM_CHANNEL) return 'percussion';
  if (program >= 32 && program < 40) return 'bass';
  if (program >= 24 && program < 32) return 'pluck';
  if (program >= 16 && program < 24) return 'organ';
  if ((program >= 40 && program < 56) || (program >= 88 && program < 104)) return 'pad';
  if (program >= 56 && program < 88) return 'reed';
  if (program >= 8 && program < 16) return 'bell';
  return 'piano';
}
// In the original, drums often sat on a sampler's own channels. Without that
// sampler, the preview picks a drum from the track name instead of a piano.
export function drumByName(name) {
  const text = String(name || '');
  if (/hat|hh|cymb|ride|crash/i.test(text)) return 'hihat';
  if (/snare|sd|clap|perc|rim|tom/i.test(text)) return 'snare';
  if (/bd|kick|drum/i.test(text)) return 'kick';
  return null;
}
export function channelSound(song, track) {
  const chosen = song.channelSounds?.[channelKey(track.port, track.channel)] !== undefined;
  const drum = song.drumsByName && !chosen && track.channel !== DRUM_CHANNEL ? drumByName(track.name) : null;
  if (drum) return drum;
  return previewVoice(channelProgram(song, track.port, track.channel), track.channel);
}
let counter = 1000;
export const uid = (prefix = 'id') => `${prefix}-${++counter}`;
// Imported project IDs must not collide with the next newly created note/entry.
export function reserveSongIds(song) {
  const ids=[...song.arrangement.map(e=>e.id),...song.patterns.flatMap(p=>p.tracks.flatMap(t=>[...t.events,...(t.controls||[])].map(n=>n.id)))];
  for(const id of ids){const suffix=/-(\d+)$/.exec(id);if(suffix){const n=Number(suffix[1]);if(Number.isSafeInteger(n))counter=Math.max(counter,n);}}
}
export const clone = value => structuredClone(value);
// A beat is a quarter by default; 6/8 counts eighths, so a bar is beats x beatTicks.
export const beatUnit = song => song.beatUnit || 4;
export const beatTicks = song => PPQ * 4 / beatUnit(song);
export const barTicks = song => song.beatsPerBar * beatTicks(song);

// Changing the signature re-bars the music without moving a single event in time.
export function setSignature(song, beats, unit) {
  if (!(Number.isInteger(beats) && beats >= 1 && beats <= 32) || ![1,2,4,8,16].includes(unit)) throw Error('Invalid time signature.');
  song.beatsPerBar = beats; song.beatUnit = unit;
  return song;
}
export const patternOf = (song, id) => song.patterns.find(p => p.id === id);
export const entryOf = (song, id) => song.arrangement.find(e => e.id === id);
export const trackOf = (pattern, id) => pattern?.tracks.find(t => t.id === id);
export function patternTicks(song, pattern) {
  let last = 0;
  for (const track of pattern.tracks)
    for (const event of eventsOf(song, track)) last = Math.max(last, event.tick + event.length);
  // A sound dump has to get out as a whole, and so has a pattern of controllers alone.
  const silent = !last;
  for (const track of pattern.tracks)
    for (const event of controlsOf(song, track)) if (silent || event.type === 'sysex') last = Math.max(last, event.tick + 1);
  const bar = barTicks(song);
  return Math.max(bar, Math.ceil(last / bar) * bar);
}
// LOOP is a number of quarter-note beats, counted from the pattern downbeat.
// Events past that point stay stored but are not heard. 0 means no loop.

// ---- Quantize -------------------------------------------------------------
// Unlike TRANSPOSE and the rest, the manual calls QUANTIZE and GROOVE the
// exceptions: they alter time positions rather than being applied in realtime.
// They stay reversible because the stored events never move -- switching value
// always starts again from the original timings.
//
// The step is expressed in ticks. 1/768 is one tick, so it is the identity:
// that is the manual's "unquantized" setting.
export const QUANTIZE_STEPS = [
  {label: '1/768', ticks: 1}, {label: '1/96', ticks: 8}, {label: '1/64', ticks: 12},
  {label: '1/48', ticks: 16}, {label: '1/32', ticks: 24}, {label: '1/24', ticks: 32},
  {label: '1/16', ticks: 48}, {label: '1/12', ticks: 64}, {label: '1/8', ticks: 96},
  {label: '1/6', ticks: 128}, {label: '1/4', ticks: 192},
];
export const QUANTIZE_MODES = [
  {id: 'all', label: 'Quantize all'},
  {id: 'onoff', label: 'Note On and Off'},
  {id: 'on', label: 'Note On'},
  {id: 'musical1', label: 'Musical Quantize I'},
  {id: 'musical2', label: 'Musical Quantize II'},
  {id: 'capture', label: 'Capture Quantize'},
];
export const CAPTURE_MAX = 384;   // half a whole note: everything is in range
export const quantizeLabel = ticks =>
  (QUANTIZE_STEPS.find(s => s.ticks === ticks) || QUANTIZE_STEPS[0]).label;
export const trackQuantize = track => {
  const value = Math.round(Number(track && track.quantize) || 1);
  return QUANTIZE_STEPS.some(s => s.ticks === value) ? value : 1;
};
// ---- Groove ---------------------------------------------------------------
// The preset grooves of the manual, 17-11. Each is a list of places that repeats
// after `period` ticks. A swing of 58 % puts the second of two notes 58 % of the
// way through the pair.
const swing = (pair, late) => ({period: pair, at: [0, pair / 2 + late]});
const tuplet = n => ({period: PPQ, at: Array.from({length: n}, (_, i) => Math.round(i * PPQ / n))});
const SWINGS = [['A', 0, '50'], ['B', 4, '54'], ['C', 8, '58'], ['D', 12, '62.5'], ['E', 16, '67'], ['F', 20, '71']];
const swings = (name, pair, scale) => SWINGS.map(([letter, late, percent]) =>
  ({id: `${name} ${letter}`, group: `SWING 1/${name}`, label: `1/${name}  ${percent} %`, ...swing(pair, late * scale)}));
export const GROOVES = [
  ...swings('16', 96, 1), ...swings('8', 192, 2),
  {id: '8-12', group: 'STRAIGHT + TRIPLETS', label: '1/8 + 1/12', period: PPQ, at: [0, 64, 96, 128]},
  {id: '1216', group: 'STRAIGHT + TRIPLETS', label: '1/16 + 1/12', period: PPQ, at: [0, 48, 64, 96, 128, 144]},
  {id: 'five', group: 'ODD', label: '5 per beat', ...tuplet(5)},
  {id: 'sept', group: 'ODD', label: '7 per beat', ...tuplet(7)},
  {id: 'nine', group: 'ODD', label: '9 per beat', ...tuplet(9)},
  // Off-beats played anywhere from straight to triplet stay as they were played.
  {id: 'Free', group: 'SWING 1/16', label: '1/16  as played', period: 96, at: [0, 48, 64], free: [48, 64]},
];
// Adaptive Groove, 17-20. The music decides, a segment at a time, which of several
// grids it was played in. `parts` are the notes in a beat, `length` is the segment and
// `least` the notes there must be in it. `bias` goes to the simpler grid when the
// playing leaves it open. `bend` gives the notes of that grid a groove of their own.
const EIGHTHS3 = {parts: 3, length: PPQ, least: 3, bias: 0};
const SIXTEENTHS = {parts: 4, length: PPQ / 2, least: 1, bias: 0};
const SIXTEENTHS3 = {parts: 6, length: PPQ / 2, least: 3, bias: 1};
const THIRTYSECONDS = {parts: 8, length: PPQ / 2, least: 2, bias: 1.5};
const EVERYTHING = [EIGHTHS3, SIXTEENTHS, SIXTEENTHS3, THIRTYSECONDS];
const bent = (grids, id) => grids.map(g => g === SIXTEENTHS ? {...g, bend: GROOVES.find(x => x.id === id)} : g);
GROOVES.push(...[
  ['1624', '1/16 + triplets', [SIXTEENTHS, SIXTEENTHS3]],
  ['16C+', '1/16  58 % + triplets', bent([SIXTEENTHS, SIXTEENTHS3], '16 C')],
  ['1632', '1/16 + 1/32', [SIXTEENTHS, THIRTYSECONDS]],
  ['1216', '1/12 + 1/16', [EIGHTHS3, SIXTEENTHS]],
  ['1216C', '1/12 + 1/16  58 %', bent([EIGHTHS3, SIXTEENTHS], '16 C')],
  ['1224', '1/12 + 1/24', [EIGHTHS3, {...EIGHTHS3, length: PPQ / 2, least: 1}, SIXTEENTHS3]],
  ['All', '1/12 to 1/32', EVERYTHING],
  ['Joha', '1/12 to 1/32, off-beats as played', bent(EVERYTHING, 'Free')],
].map(([id, label, adaptive]) => ({id: `adapt ${id}`, group: 'ADAPTIVE', label, adaptive})));
// A straight swing is the same as QUANTIZE, so it is not offered twice.
export const grooveOffered = groove => !/ A$/.test(groove.id);
export const trackGroove = track => (track && track.groove) || null;
// A track can also follow another track of its pattern: that track's notes are then
// the places. The value names the slot, so a copied pattern follows its own track.
export const followedTrack = track => Number(/^like (\d+)$/.exec(trackGroove(track) || '')?.[1]) || null;
export const homeOf = (song, track) => song.patterns.find(p => p.tracks.includes(track)) || null;
// Closer than half a sixteenth, so that a thirty-second between two places is left
// alone. Capture Quantize has a range of its own.
const FOLLOW_RANGE = 20;
function grooveLike(song, pattern, id, seen) {
  const track = trackOf(pattern, id);
  if (!track || seen.includes(track)) return null;
  const period = trackLoopTicks(song, track) || patternTicks(song, pattern);
  // Of notes at one place the loudest gives the accent.
  const accents = new Map();
  for (const {tick, velocity} of resolvedEvents(song, track, pattern, seen))
    if (tick >= 0 && tick < period) accents.set(tick, Math.max(accents.get(tick) || 1, velocity));
  const at = [...accents.keys()].sort((a, b) => a - b);
  return at.length ? {id: `like ${id}`, group: 'LIKE TRACK', label: `${id}  ${track.name || ''}`.trim(), period, at, accents, within: FOLLOW_RANGE} : null;
}
export function grooveOf(song, track, pattern = null, seen = []) {
  const id = followedTrack(track);
  if (!id) return GROOVES.find(g => g.id === trackGroove(track)) || null;
  return grooveLike(song, pattern || homeOf(song, track), id, [...seen, track]);
}
// One note of a track can have a groove of its own, such as a hi-hat that swings over
// a straight kick. It goes before what the track has. Kept as {pitch: groove}.
export const laneGroove = (track, pitch) => GROOVES.find(g => g.id === track.laneGrooves?.[pitch]) || null;
export const hasLaneGrooves = track => Object.keys(track.laneGrooves || {}).some(pitch => laneGroove(track, pitch));
export function setLaneGroove(track, pitch, id) {
  const all = {...track.laneGrooves};
  if (id) all[pitch] = id; else delete all[pitch];
  if (Object.keys(all).length) track.laneGrooves = all; else delete track.laneGrooves;
}
// Once the timing and the accents are written into the notes.
export function clearTiming(track) {
  track.accents = false;
  Object.assign(track, {quantize: 1, groove: null});
  delete track.laneGrooves;
}
// The feel of a track in one value, to tell whether two tracks have the same.
export const laneGroovesOf = track => JSON.stringify(Object.entries(track.laneGrooves || {}).sort());
// VEL gives the notes the velocities of another track, whatever GROOVE does with their
// timing: 'like 3'. Or 'beat', where what stands between the beats is softer. In older
// songs it is true, for the track that GROOVE follows.
export const accentTrack = track => track?.accents === true ? followedTrack(track)
  : Number(/^like (\d+)$/.exec(track?.accents || '')?.[1]) || null;
export const beatAccents = track => track?.accents === 'beat';
export const trackAccents = track => beatAccents(track) ? 'beat' : accentTrack(track) ? `like ${accentTrack(track)}` : null;
export const accentSources = (song, track) => (homeOf(song, track)?.tracks || []).filter(t => t !== track && eventsOf(song, t).length);
// What follows track `from` follows `to` from now on, or nothing.
export function followInstead(track, from, to) {
  const accents = accentTrack(track) === from, value = to && to !== track.id ? `like ${to}` : null;
  if (followedTrack(track) === from) track.groove = value;
  if (accents) track.accents = value || false;
}
const byTheBeat = tick => {
  const inside = ((tick % PPQ) + PPQ) % PPQ, near = place => Math.abs(inside - place) <= FOLLOW_RANGE;
  return near(0) || near(PPQ) ? 1 : near(PPQ / 2) ? .85 : .7;
};
// The tracks this one can follow: those with notes that do not follow it themselves.
export function followable(song, track) {
  const pattern = homeOf(song, track);
  const leadsBack = other => {
    for (let at = other, steps = 0; at && steps <= pattern.tracks.length; steps += 1) {
      if (at === track) return true;
      at = trackOf(pattern, followedTrack(loopOwner(song, at)));
    }
    return false;
  };
  return (pattern?.tracks || []).filter(t => eventsOf(song, t).length && !leadsBack(t))
    .map(t => grooveLike(song, pattern, t.id, [track])).filter(Boolean);
}
// Whether QUANTIZE or GROOVE moves the notes of this track. They are two ways to
// the same thing, and a groove goes first.
export const trackTimed = (song, track) => trackQuantize(track) > 1 || Boolean(grooveOf(song, track)) || hasLaneGrooves(track);

export function captureSettings(song, mode) {
  if (mode !== 'capture') return {range: CAPTURE_MAX, strength: 100};
  const set = (song && song.capture) || {};
  return {
    range: Number.isFinite(set.range) ? Math.max(0, Math.round(set.range)) : 24,
    strength: Number.isFinite(set.strength) ? Math.max(0, Math.min(100, Math.round(set.strength))) : 100,
  };
}

// One time position, moved towards the nearest step by at most `strength`, and
// only if it started within `range` of it. `step` is a number of ticks or a groove.
export function quantizeTick(tick, step, {range = CAPTURE_MAX, strength = 100} = {}) {
  if (!step?.at && !step?.place && !(step > 1)) return tick;
  const ideal = step.place ? step.place(tick) : step.at ? groovePlace(tick, step) : Math.round(tick / step) * step;
  if (Math.abs(ideal - tick) > range) return tick;
  return Math.round(tick + (ideal - tick) * (strength / 100));
}

// The nearest place of a groove. Halfway between two, the later one wins, as with a step.
function groovePlace(tick, {period, at, free}) {
  const from = Math.floor(tick / period) * period, inside = tick - from;
  if (free && inside >= free[0] && inside <= free[1]) return tick;
  // The first place after it and the one before, which can be in the turn next to this.
  let low = 0, high = at.length;
  while (low < high) { const middle = (low + high) >> 1; if (at[middle] <= inside) low = middle + 1; else high = middle; }
  const after = low < at.length ? at[low] : at[0] + period;
  const before = low ? at[low - 1] : at[at.length - 1] - period;
  const best = tick >= 0 && from + before < 0 || after - inside <= inside - before ? after : before;
  return from + best;
}

// Finds the grid each part of the music was played in, and returns the place of a tick.
// A finer grid is always nearer to the notes, so it has to earn its place: every note
// costs the logarithm of the number of places it could have had, and what it is off by
// against a spread of LOOSE ticks. Notes that would fall together cost extra.
// Three notes spread evenly over two or four beats, which is one or none in most beats, so
// no beat can tell by itself. Each has the ticks it may be loose by, and what it costs:
// over two beats it is easily mistaken for 1/16 played 3 + 2 + 3.
const WIDE = [{beats: 4, loose: 12, bias: 1.5}, {beats: 2, loose: 8, bias: 4}].map(w => ({...w, parts: 3 / w.beats}));
const WIDE_EARLY = 24;
// How far around a note its lateness is looked for, the most of it that counts, how many
// notes on the beat it is weighed against, and how many times it is worked out.
const LEAN_SPAN = PPQ * 2, MOST_LEAN = 14, STEADY = 1, TURNS = 2;
const LOOSE = 8, TOGETHER = 10, EARLY = 8, SQUEEZED = 6;
function adaptivePlaces(ticks, grids) {
  // The notes of a chord count as one, and move as one.
  const chordOf = new Map(), chords = [];
  let chord = null;
  for (const tick of [...new Set(ticks)].sort((a, b) => a - b)) {
    if (!chord || tick - chord[0] > TOGETHER) chords.push(chord = []);
    chord.push(tick); chordOf.set(tick, chord);
  }
  const middle = list => list.reduce((sum, x) => sum + x, 0) / list.length;
  // A swung grid is recognised by its own places, not by the straight ones.
  const nearest = (tick, grid) => grid.bend && !grid.bend.free ? groovePlace(tick, grid.bend) : Math.round(tick * grid.parts / PPQ) * PPQ / grid.parts;
  const usual = grids.find(g => g.least === 1);
  const cost = (notes, grid) => {
    const places = notes.map(at => nearest(at, grid));
    return notes.reduce((sum, at, i) => sum + (at - places[i]) ** 2 / (2 * LOOSE ** 2) + Math.log(grid.parts), 0) +
      SQUEEZED * (places.length - new Set(places).size) + (notes.length ? grid.bias : 0);
  };
  // The best way to cover a segment: one grid for all of it, or each half by itself.
  const cover = (notes, from, length) => {
    let best = null;
    for (const grid of grids) {
      if (grid.length !== length || notes.length < grid.least && (notes.length || grid !== usual)) continue;
      const price = cost(notes, grid);
      if (!best || price < best.price) best = {price, segments: [{to: from + length, grid}]};
    }
    if (length <= Math.min(...grids.map(g => g.length))) return best || {price: 0, segments: [{to: from + length, grid: usual}]};
    const half = from + length / 2, first = cover(notes.filter(at => at + EARLY < half), from, length / 2);
    const second = cover(notes.filter(at => at + EARLY >= half), half, length / 2), price = first.price + second.price;
    return best && best.price <= price ? best : {price, segments: [...first.segments, ...second.segments]};
  };
  const wideTriplets = notes => {
    const spanOf = (at, w) => Math.floor((at + WIDE_EARLY) / (PPQ * w.beats)), taken = new Map();
    if (grids.some(g => g.parts === 3)) for (const w of WIDE) {
      const spans = new Map();
      for (const at of notes) spans.set(spanOf(at, w), [...(spans.get(spanOf(at, w)) || []), at]);
      for (const [span, own] of spans) {
        if (own.length !== 3 || new Set(own.map(at => nearest(at, w))).size !== 3) continue;
        const price = w.bias + own.reduce((sum, at) => sum + (at - nearest(at, w)) ** 2 / (2 * w.loose ** 2), 0);
        const beatOf = at => Math.floor((at + EARLY) / PPQ), beats = new Set(own.map(beatOf));
        const apart = [...beats].reduce((sum, beat) => sum + cover(own.filter(at => beatOf(at) === beat), beat * PPQ, PPQ).price, 0);
        if (price < apart) taken.set(`${w.beats}/${span}`, w);
      }
    }
    return at => WIDE.map(w => taken.get(`${w.beats}/${spanOf(at, w)}`)).find(Boolean);
  };
  const search = notes => {
    const beats = new Map();
    for (const at of notes) {
      const beat = Math.floor((at + EARLY) / PPQ);
      beats.set(beat, [...(beats.get(beat) || []), at]);
    }
    const found = new Map([...beats].map(([beat, own]) => [beat, cover(own, beat * PPQ, PPQ).segments])), wide = wideTriplets(notes);
    return at => wide(at) || found.get(Math.floor((at + EARLY) / PPQ))?.find(s => at + EARLY < s.to)?.grid || usual;
  };
  // Who plays behind the beat for a while is late with every note. So how late or early
  // the notes around it are is taken off each one, and the search is made again.
  const played = chords.map(middle);
  let leans = played.map(() => 0), gridAt = search(played);
  for (let turn = 0; turn < TURNS; turn += 1) {
    const off = played.map((at, i) => at - nearest(at - leans[i], gridAt(at - leans[i])));
    leans = played.map((at, i) => {
      let sum = 0, weight = STEADY;
      for (let j = Math.max(0, i - 8); j < Math.min(played.length, i + 9); j += 1) {
        const near = j === i ? 0 : 1 - Math.abs(played[j] - at) / LEAN_SPAN;
        if (near > 0) { sum += near * off[j]; weight += near; }
      }
      return Math.max(-MOST_LEAN, Math.min(MOST_LEAN, sum / weight));
    });
    gridAt = search(played.map((at, i) => at - leans[i]));
  }
  const leanOf = new Map(chords.map((list, i) => [list, leans[i]]));
  return tick => {
    const own = chordOf.get(tick), at = own ? middle(own) - leanOf.get(own) : tick;
    const grid = gridAt(at), place = nearest(at, grid);
    if (!grid.bend?.free) return place;
    const free = grid.bend.free, inside = ((tick % grid.bend.period) + grid.bend.period) % grid.bend.period;
    return inside >= free[0] && inside <= free[1] ? tick : groovePlace(place, grid.bend);
  };
}

// MUSICAL QUANTIZE II, 17-5: the notes around a note help to tell which place it was meant
// for. Whoever plays behind the beat is late with every note, so how late or early the
// others are is taken off each one before the nearest place is looked for. A chord moves
// as one. Only a note well away from every place can end up somewhere else than with
// Musical Quantize I. What C-LAB weighed, and how much, is not known.
const LEAN_PART = .35, DOUBTFUL = .4;
function musicalPlaces(ticks, step) {
  const groove = step.at ? step : null;
  const nearest = tick => groove ? groovePlace(tick, groove) : Math.round(tick / step) * step;
  const gap = groove ? Math.min(...groove.at.map((at, i) => (groove.at[i + 1] ?? groove.at[0] + groove.period) - at)) : step;
  const together = Math.min(TOGETHER, gap / 4), most = gap * LEAN_PART;
  const chordOf = new Map(), chords = [];
  for (const tick of [...new Set(ticks)].sort((a, b) => a - b)) {
    if (!chords.length || tick - chords.at(-1)[0] > together) chords.push([]);
    chords.at(-1).push(tick); chordOf.set(tick, chords.length - 1);
  }
  const played = chords.map(list => list.reduce((sum, x) => sum + x, 0) / list.length);
  let leans = played.map(() => 0);
  for (let turn = 0; turn < TURNS; turn += 1) {
    const off = played.map((at, i) => at - nearest(at - leans[i]));
    leans = played.map((at, i) => {
      let sum = 0, weight = STEADY;
      for (let j = Math.max(0, i - 8); j < Math.min(played.length, i + 9); j += 1) {
        const near = j === i ? 0 : 1 - Math.abs(played[j] - at) / LEAN_SPAN;
        if (near > 0) { sum += near * off[j]; weight += near; }
      }
      return Math.max(-most, Math.min(most, sum / weight));
    });
  }
  const places = played.map((at, i) => nearest(at - leans[i]));
  // Two notes in a row that fall together, while the place beside them is empty: the one
  // that was in doubt goes there.
  for (let i = 1; i < places.length; i += 1) if (places[i] === places[i - 1]) {
    const before = nearest(places[i] - gap), after = nearest(places[i] + gap);
    const early = (places[i] - played[i - 1] + leans[i - 1]) / gap, late = (played[i] - leans[i] - places[i]) / gap;
    if (early > DOUBTFUL && early >= late && (i < 2 || places[i - 2] < before)) places[i - 1] = before;
    else if (late > DOUBTFUL && (i + 1 === places.length || places[i + 1] > after)) places[i] = after;
  }
  return tick => places[chordOf.get(tick)];
}

// Returns fresh {tick,length} for each event. The originals are never touched.
export function quantizeEvents(events, {step = 1, mode = 'musical2', range, strength} = {}) {
  const settings = {range: range ?? CAPTURE_MAX, strength: strength ?? 100};
  if (!step?.at && !step?.adaptive && !(step > 1)) return events.map(e => ({...e}));
  const ticks = events.map(e => e.tick);
  // Notes that follow another track, or are free in their groove, are not weighed.
  if (step.adaptive) step = {place: adaptivePlaces(ticks, step.adaptive)};
  else if ((mode === 'musical2' || mode === 'capture') && !step.within && !step.free) step = {place: musicalPlaces(ticks, step), within: null};
  const moved = events.map(event => {
    const tick = quantizeTick(event.tick, step, settings);
    let length = event.length;
    if (mode === 'onoff') {
      // On and Off are quantized independently, which is what makes this mode
      // capable of the drastic length changes the manual describes.
      length = Math.max(1, quantizeTick(event.tick + event.length, step, settings) - tick);
    } else if (mode === 'on' || mode === 'all') {
      // The Note Off does not move, so the length absorbs the shift.
      length = Math.max(1, event.length - (tick - event.tick));
    }
    // musical1, musical2 and capture keep the length intact.
    return {...event, tick, length};
  });
  // A quantize step can push two notes of one pitch into each other; the manual
  // shortens the first rather than letting them overlap.
  const byPitch = new Map();
  for (const note of moved.slice().sort((a, b) => a.tick - b.tick)) {
    const previous = byPitch.get(note.pitch);
    if (previous && previous.tick + previous.length > note.tick)
      previous.length = Math.max(1, note.tick - previous.tick);
    byPitch.set(note.pitch, note);
  }
  return moved;
}

// A ghost takes QUANTIZE, GROOVE and LOOP from the track it ghosts.
// `pattern` is for a track that is not in the song, such as a copy being merged.
export function resolvedEvents(song, track, pattern = null, seen = []) {
  const owner = loopOwner(song, track), events = eventsOf(song, track);
  const step = grooveOf(song, owner, owner === track ? pattern : null, seen) || trackQuantize(owner);
  let out = events;
  if (hasLaneGrooves(owner)) {
    // Quantizing looks at one pitch at a time when notes meet, so each can go by itself.
    const lanes = new Map();
    for (const note of events) {
      const own = laneGroove(owner, note.pitch), key = own ? note.pitch : null;
      if (!lanes.has(key)) lanes.set(key, {step: own || step, notes: []});
      lanes.get(key).notes.push(note);
    }
    const moved = new Map([...lanes.values()].flatMap(lane => timed(song, owner, lane.notes, lane.step)).map(n => [n.id, n]));
    out = events.map(n => moved.get(n.id));
  } else if (step !== 1) out = timed(song, owner, events, step);
  if (beatAccents(owner)) out = out.map((note, i) => ({...note, velocity: Math.max(1, Math.round(note.velocity * byTheBeat(events[i].tick)))}));
  const leader = accentTrack(owner) && grooveLike(song, (owner === track && pattern) || homeOf(song, owner), accentTrack(owner), [...seen, owner]);
  if (leader) out = out.map(note => {
    const place = groovePlace(note.tick, leader);
    return Math.abs(place - note.tick) <= FOLLOW_RANGE ? {...note, velocity: leader.accents.get((place % leader.period + leader.period) % leader.period)} : note;
  });
  return out;
}
function timed(song, owner, events, step) {
  if (step === 1) return events;
  const mode = (song && song.quantizeMode) || 'musical2';
  const settings = captureSettings(song, mode);
  if (step.within && mode !== 'capture') settings.range = step.within;
  return quantizeEvents(events, {step, mode, ...settings});
}




// ---- the studio -----------------------------------------------------------
// Notator stored the rig in the song: the track list named the D-110, the
// TX-802, the MKS-70. A studio is not set in stone, so the names belong with
// the music rather than with this machine.
//
// Two different things live here, and they are kept apart on purpose:
//   labels   what is at the other end of a port and channel. Documentation,
//            always portable, never affects a single note.
//   outputs  which device on THIS machine a port is wired to. A hint: when the
//            named device is absent the sound falls back, and the name is kept.
export const PORTS = ['A', 'B', 'C', 'D', 'E', 'F'];
// Where a key of an old drum channel plays now, or itself. See drums.js.
export const playsAs = (song, port, channel, pitch) => ({port, channel, pitch, ...song.plays?.[channelKey(port, channel)]?.[pitch]});
export const PORT_NOTES = {
  A: 'the machine\u2019s own MIDI out',
  B: 'expander', C: 'expander', D: 'expander',
  E: 'Unitor', F: 'Unitor',
};

const studioOf = song => (song.studio || (song.studio = {labels: {}, outputs: {}}));

export function channelLabel(song, port, channel) {
  return song.studio?.labels?.[channelKey(port, channel)] || '';
}
export function setChannelLabel(song, port, channel, name) {
  const studio = studioOf(song);
  const key = channelKey(port, channel);
  const clean = String(name || '').trim().slice(0, 24);
  if (!studio.labels) studio.labels = {};
  if (clean) studio.labels[key] = clean; else delete studio.labels[key];
  if (studio.imported) delete studio.imported[key];   // named by hand now
  return clean;
}
// A name that came from a .SON says what used to be there. It stays marked until
// that channel is settled here: its name kept or changed, or the channel
// re-patched. Connecting the port is not enough, since a cable to another synth
// says nothing about which sound sits on each channel.
export function channelUnmapped(song, port, channel) {
  return Boolean(song.studio?.imported?.[channelKey(port, channel)]);
}
// Being General MIDI is a property of the cable, not of each channel: a Sound
// Canvas on port B makes all sixteen of B's channels GM, kit included. Most
// gear is not GM, and telling a sampler which patch to load is simply wrong,
// so program changes are only sent to a port that says it is one.
export const BUILT_IN = '__built-in__';
export function portIsGM(song, port) {
  if (port === BUILT_IN) return true;            // the internal synth is a GM device
  return Boolean(song.studio?.gm?.[port]);
}
export function setPortGM(song, port, isGM) {
  if (!PORTS.includes(port)) throw Error('Ports are A to F.');
  const studio = studioOf(song);
  if (!studio.gm) studio.gm = {};
  if (isGM) studio.gm[port] = true; else delete studio.gm[port];
  return Boolean(isGM);
}
// Whether a program change should be sent for a track at all.
export function sendsProgram(song, track) {
  const port = track.port || 'A';
  return portIsGM(song, port) && track.channel !== DRUM_CHANNEL;
}

export function portOutput(song, port) {
  return song.studio?.outputs?.[port] || null;
}
export function setPortOutput(song, port, name) {
  if (!PORTS.includes(port)) throw Error('Ports are A to F.');
  const studio = studioOf(song);
  const clean = String(name || '').trim();
  if (clean) studio.outputs[port] = clean; else delete studio.outputs[port];
  return clean || null;
}

// Every port and channel the song actually speaks on, with whatever is known
// about it. This is what a studio view lists.
export function studioRows(song) {
  const seen = new Map();
  for (const pattern of song.patterns)
    for (const track of pattern.tracks) {
      if (!trackHasEvents(track) && !track.ghostOf) continue;
      const port = track.port || 'A', channel = track.channel;
      const key = channelKey(port, channel);
      if (!seen.has(key)) seen.set(key, {port, channel, key, tracks: 0, notes: 0});
      const row = seen.get(key);
      row.tracks += 1;
      row.notes += track.events.length;
    }
  for (const {port, channel} of Object.values(song.plays || {}).flatMap(Object.values)) {
    const key = channelKey(port, channel);
    if (!seen.has(key)) seen.set(key, {port, channel, key, tracks: 0, notes: 0});
  }
  return Array.from(seen.values())
    .sort((a, b) => PORTS.indexOf(a.port) - PORTS.indexOf(b.port) || a.channel - b.channel)
    .map(row => ({...row,
      label: channelLabel(song, row.port, row.channel),
      fixed: channelFixed(song, row.port, row.channel),
      unmapped: channelUnmapped(song, row.port, row.channel),
      program: channelProgram(song, row.port, row.channel),
      output: portOutput(song, row.port)}));
}

// Pattern TRANSPOSE in Arrange leaves some channels alone: drums, where another
// key is another drum. Channel 10 is one until told otherwise.
export const channelFixed = (song, port, channel) =>
  song.studio?.fixed?.[channelKey(port, channel)] ?? channel === DRUM_CHANNEL;
export function setChannelFixed(song, port, channel, fixed) {
  const studio = song.studio || (song.studio = {labels: {}, outputs: {}});
  if (!studio.fixed) studio.fixed = {};
  if (fixed === (channel === DRUM_CHANNEL)) delete studio.fixed[channelKey(port, channel)];
  else studio.fixed[channelKey(port, channel)] = fixed;
}

// A port and channel is a destination: a box at the end of a cable. Re-patching
// that box to another port moves everything addressed to it, along with its
// name and its assigned sound. Moving one track alone is a different act.
export function repatchChannel(song, fromPort, channel, toPort) {
  if (!PORTS.includes(fromPort) || !PORTS.includes(toPort)) throw Error('Ports are A to F.');
  if (fromPort === toPort) return 0;
  let moved = 0;
  for (const map of Object.values(song.plays || {})) for (const to of Object.values(map))
    if (to.port === fromPort && to.channel === channel) { to.port = toPort; moved += 1; }
  for (const pattern of song.patterns)
    for (const track of pattern.tracks)
      if ((track.port || 'A') === fromPort && track.channel === channel) {
        track.port = toPort;
        moved += 1;
      }
  if (!moved) return 0;
  const studio = song.studio || (song.studio = {labels: {}, outputs: {}});
  const from = channelKey(fromPort, channel), to = channelKey(toPort, channel);
  // The name and the sound belong to the box, so they travel with it -- unless
  // something is already at the destination, which we must not overwrite.
  if (studio.labels?.[from] && !studio.labels[to]) studio.labels[to] = studio.labels[from];
  if (studio.labels?.[from]) delete studio.labels[from];
  if (studio.imported) { delete studio.imported[from]; delete studio.imported[to]; }
  if (studio.fixed && studio.fixed[from] !== undefined) {
    if (studio.fixed[to] === undefined) studio.fixed[to] = studio.fixed[from];
    delete studio.fixed[from];
  }
  const sounds = song.channelSounds;
  if (sounds && sounds[from] !== undefined) {
    if (sounds[to] === undefined) sounds[to] = sounds[from];
    delete sounds[from];
  }
  // HYPER EDIT: the names of its drums. And where its drums play.
  // Its place in the mixer, and the movements recorded for it from there.
  for (const track of song.patterns.flatMap(p => p.tracks)) for (const event of track.controls || [])
    if (event.port === fromPort && event.channel === channel) event.port = toPort;
  for (const kept of [song.lanes, song.plays, song.controllers, song.mix, ...(song.mixes || []).map(m => m.mix)]) if (kept?.[from]) {
    if (!kept[to]) kept[to] = kept[from];
    delete kept[from];
  }
  return moved;
}

// Which ports are in use, and what each would be bound to.
// A track that sends every one of its notes to another place leaves its port alone.
function playsElsewhere(song, source, track) {
  const map = song.plays?.[channelKey(track.port, track.channel)];
  return Boolean(map && source.events.length && !source.controls?.length &&
    source.events.every(e => map[Math.max(0, Math.min(127, e.pitch + (track.transpose || 0)))]));
}
export function portsInUse(song) {
  const used = new Set();
  for (const pattern of song.patterns)
    for (const track of pattern.tracks)
      if ((trackHasEvents(track) || track.ghostOf) && !playsElsewhere(song, ghostSource(song, track) || track, track)) used.add(track.port || 'A');
  for (const to of Object.values(song.plays || {}).flatMap(Object.values)) used.add(to.port);
  return PORTS.map(port => ({port, used: used.has(port),
    output: portOutput(song, port), note: PORT_NOTES[port]}));
}

// Which device each port plays through, as {A: name, ...}, or null for the
// built-in synth. Until a port is connected to a device that is really there,
// nothing leaves the app. After that a port without a device is left out: its
// notes would otherwise play some other track's sound on somebody else's device.
export function portRouting(song, available) {
  const names = new Set(available || []);
  const connected = PORTS.map(port => [port, portOutput(song, port)]).filter(([, name]) => names.has(name));
  return connected.length ? Object.fromEntries(connected) : null;
}

// What each port plays through and why. `silent` marks a port that has music but
// no device, while others have one. With none connected the built-in synth plays.
export function resolveOutputs(song, available) {
  const routing = portRouting(song, available);
  return portsInUse(song).map(entry => {
    const resolved = routing?.[entry.port] || null;
    const state = !entry.used ? 'unused' : resolved ? 'bound' : entry.output ? 'missing' : 'unassigned';
    return {...entry, resolved, state, silent: Boolean(entry.used && routing && !resolved)};
  });
}

// ---- Hide and Solo --------------------------------------------------------
// HIDE belongs to the track: a hidden track is never transmitted, anywhere it
// appears, and you must un-hide it by hand. That is what separates it from a
// mute, which belongs to an Arrange occurrence and can be automated.
export const trackHidden = track => Boolean(track && track.hidden);
export function toggleHidden(track) {
  track.hidden = !track.hidden;
  return track.hidden;
}
// SOLO is a transient mode rather than stored data. It follows the track
// number, and within one Arrange chain, so the same track is soloed in each
// pattern as the cursor moves along.
export function soloSilences(solo, entry, track) {
  if (!solo) return false;
  // Pattern playback has no chain, so the chain filter simply does not apply.
  if (solo.chain && entry.chain && entry.chain !== solo.chain) return true;
  return track.id !== solo.trackId;
}

// ---- Compress, Lowest, Highest --------------------------------------------
// COMPRESS pulls velocities towards the middle value of 64, or pushes them
// away from it. The scale is what the difference from 64 is multiplied by, so
// 1:2 halves it, -1:2 doubles it, and "fix" collapses everything onto 64.
export const COMPRESS_MIDDLE = 64;
export const COMPRESS_STEPS = [
  {label: '-1:4', scale: 4}, {label: '-1:2', scale: 2}, {label: '1:1', scale: 1},
  {label: '1:2', scale: 0.5}, {label: '1:4', scale: 0.25}, {label: '1:8', scale: 0.125},
  {label: 'fix', scale: 0},
];
export const trackCompress = track => {
  const value = Number(track && track.compress);
  return COMPRESS_STEPS.some(s => s.scale === value) ? value : 1;
};
export const compressLabel = scale =>
  (COMPRESS_STEPS.find(s => s.scale === scale) || COMPRESS_STEPS[2]).label;

// VELOCITY is applied afterwards, to the compressed value, which is what makes
// the manual's recipe work: fix gives 64, then adding 62 reaches 126.
export function compressVelocity(velocity, scale, offset = 0) {
  const middle = COMPRESS_MIDDLE;
  const compressed = Math.round(middle + (velocity - middle) * scale);
  return Math.max(1, Math.min(127, compressed + offset));
}

// LOWEST and HIGHEST zone a track by pitch. A blank value means no limit.
export const trackLowest = track =>
  Number.isFinite(track && track.lowest) ? Math.max(0, Math.min(127, track.lowest)) : null;
export const trackHighest = track =>
  Number.isFinite(track && track.highest) ? Math.max(0, Math.min(127, track.highest)) : null;
// The zone is judged on the pitch as recorded, before TRANSPOSE, so that it
// works the way the manual describes for zoning a keyboard as you play.
export function inZone(track, pitch) {
  const low = trackLowest(track), high = trackHighest(track);
  if (low !== null && pitch < low) return false;
  if (high !== null && pitch > high) return false;
  return true;
}

// DELAY moves every event in a track later (+) or earlier (-). The unit is one
// tick, which at this resolution is a 1/768th. It is a playback offset: the
// stored events do not move, and it does not decide what falls inside a loop.
export const WHOLE_NOTE = PPQ * 4;
export const trackDelay = track => Math.round(Number(track && track.delay) || 0);

export function formatDelay(ticks, {ms = false, bpm = 120} = {}) {
  if (!ticks) return '0';
  if (ms) {
    const value = Math.round(ticks / PPQ * 60000 / bpm);
    // Notator shows a bare sign when the value outruns the display.
    if (value > 9999) return '+';
    if (value < -999) return '-';
    return String(value);
  }
  const size = Math.abs(ticks);
  if (size <= WHOLE_NOTE && WHOLE_NOTE % size === 0)
    return `${ticks < 0 ? '-' : ''}1/${WHOLE_NOTE / size}`;
  return String(ticks);
}

export function parseDelay(text, {ms = false, bpm = 120} = {}) {
  const raw = String(text).trim();
  if (!raw) return 0;
  const fraction = raw.match(/^(-?)\s*1\s*\/\s*(\d+)$/);
  if (fraction) {
    const divisor = Number(fraction[2]);
    if (!divisor || WHOLE_NOTE % divisor) return null;
    return (fraction[1] ? -1 : 1) * (WHOLE_NOTE / divisor);
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return ms ? Math.round(value * bpm / 60000 * PPQ) : Math.round(value);
}

export function trackLoopBeats(track) {
  const beats = Number(track && track.loop) || 0;
  return beats > 0 ? Math.floor(beats) : 0;
}
export const LOOP_HORIZON_BARS = 64;
export const loopHorizon = song => LOOP_HORIZON_BARS * barTicks(song);
// The manual describes LOOP as producing a Track Loop event in the event list,
// and a ghost borrows its source's events. So the loop travels with the events:
// a ghost obeys the loop of the track it ghosts, not one of its own.
export const loopOwner = (song, track) => ghostSource(song, track) || track;
export function trackLoopTicks(song, track) {
  return trackLoopBeats(loopOwner(song, track)) * beatTicks(song);
}
// Playback length is derived from the events. The editor deliberately shows
// further than that, so a pattern can be extended by writing into the space
// past its current end. Without this the two definitions are circular: the
// length comes from the notes, and the notes cannot be placed past the length.
export const EDITOR_HEADROOM_BARS = 4;
export function editorTicks(song, pattern) {
  return patternTicks(song, pattern) + EDITOR_HEADROOM_BARS * barTicks(song);
}
export const editorBars = (song, pattern) => editorTicks(song, pattern) / barTicks(song);
export const patternBars = (song, pattern) => patternTicks(song, pattern) / barTicks(song);

// PATTERN LENGTH belongs to the occurrence, not the pattern. Changing it moves
// everything later in the same chain by the difference.
export function setOccurrenceLength(song, entryId, ticks) {
  const entry = entryOf(song, entryId);
  if (!entry) throw Error('No entry selected.');
  const bar = barTicks(song);
  const wanted = Math.max(bar, Math.round(ticks / bar) * bar);
  const later = orderedChain(song, entry.chain).filter(e => entryPoint(e) > entryPoint(entry));
  if (!later.length) {
    // Nothing comes after it, so it gets a length of its own, unless that is
    // simply what its pattern plays anyway.
    const before = entry.length;
    delete entry.length;
    if (entryLoops(song, entry) || entryFrom(entry) + wanted !== entryEnd(song, entry)) entry.length = wanted;
    return entry.length === before ? 0 : wanted;
  }
  delete entry.length;   // from here on the next entry decides
  const delta = entryFrom(entry) + wanted - entryFrom(later[0]);
  if (!delta) return 0;
  if (later.some(e => e.start + delta < MIN_START_BARS * bar)) throw Error('This would move an entry before the earliest allowed position.');
  for (const e of later) e.start += delta;
  return delta;
}
// An entry's `start` is where its pattern's 1 1 1 1 falls. UPBEAT/CUT is `offset`:
// the changeover from the entry before it comes that much later (a cut into the
// pattern) or earlier (an upbeat). `entryFrom` is the place people see and use: the
// first bar of a cut entry that is heard, and the downbeat of all others.
export const entryOffset = entry => entry.offset || 0;
export const entryPoint = entry => entry.start + entryOffset(entry);
export const entryFrom = entry => entry.start + Math.max(0, entryOffset(entry));
export const entryName = (song, entry) => entry.name || patternOf(song, entry.patternId)?.name || '';
export const nextInChain = (song, entry) => orderedChain(song, entry.chain).find(e => entryPoint(e) > entryPoint(entry));
// `length` is set on the last entry of a chain when it is to end somewhere else than
// its pattern does. It counts from `entryFrom`.
export const entryEnd = (song, entry) => entry.length ? entryFrom(entry) + entry.length
  : entry.start + patternTicks(song, patternOf(song, entry.patternId));
export const entryLoops = (song, entry) =>
  patternOf(song, entry.patternId).tracks.some(t => trackLoopTicks(song, t) > 0 && eventsOf(song, t).length);
export function orderedChain(song, chain) { return song.arrangement.filter(e => e.chain === chain).sort((a,b) => entryPoint(a) - entryPoint(b)); }
// The slot an occurrence owns: up to the next entry on its chain.
export function slotEnd(song, entry) {
  const next = nextInChain(song, entry);
  return next ? entryPoint(next) : entryEnd(song, entry);
}
export function effectiveEnd(song, entry) {
  const next = nextInChain(song, entry);
  const looping = !entry.length && entryLoops(song, entry);
  const open = Math.max(songTicks(song), entry.start + loopHorizon(song));
  return Math.min(looping ? open : entryEnd(song, entry), next ? entryPoint(next) : Infinity);
}
export function songTicks(song) {
  const natural = Math.max(barTicks(song), ...song.arrangement.map(e => entryEnd(song, e)));
  const stop = songStop(song);
  return Number.isFinite(stop) ? Math.max(barTicks(song), stop) : natural;
}
// Pattern 00 is a stop marker, not music: the song ends where it sits.
export function songStop(song) {
  const stops = song.arrangement
    .filter(e => patternOf(song, e.patternId)?.number === 0)
    .map(entryPoint);
  return stops.length ? Math.min(...stops) : Infinity;
}
// Playback, and an exported MIDI file, begin on a bar line.
export function songStart(song) {
  const bar = barTicks(song);
  return Math.floor(Math.min(0, ...song.arrangement.map(entryPoint)) / bar) * bar;
}
// Notator calls MIDI note 60 C3, so the range runs from C-2 to G8.
export function noteName(n) { return ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][((n%12)+12)%12]+(Math.floor(n/12)-2); }
export function noteNumber(text) {
  const m=String(text).trim().replace('♯','#').replace('♭','b').match(/^([a-g])([#b]?)(-?\d)$/i);
  if (!m) return null;
  const n=(Number(m[3])+2)*12+{C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()]+(m[2]==='#'?1:m[2]==='b'?-1:0);
  return n>=0&&n<=127?n:null;
}
export function position(song,tick) {
  const bar=barTicks(song),beat=beatTicks(song),t=Math.floor(tick);
  const index=Math.floor(t/bar),inBar=t-index*bar;
  return {bar:index+1,beat:Math.floor(inBar/beat)+1,tick:inBar%beat};
}
export function createPattern(number) {
  const tracks = [];
  for (let id = 1; id <= 16; id += 1)
    tracks.push({id, name:'', instrument:'piano', channel:0, transpose:0, velocityOffset:0, loop:false, events:[]});
  return {id:`p${number}`, number, name: number === 0 ? 'STOP' : '', defaultMuted:[], tracks};
}
export function ensurePattern(song, number) {
  if (!(Number.isInteger(number) && number >= 0 && number <= 99)) throw Error('Pattern 0-99.');
  let pattern = song.patterns.find(p => p.number === number);
  if (!pattern) { pattern = createPattern(number); song.patterns.push(pattern);
    song.patterns.sort((a, b) => a.number - b.number); }
  return pattern;
}
// Only patterns that actually hold something are worth ghosting.
export function ghostCandidates(song, track) {
  const rows = [];
  for (const pattern of song.patterns) {
    const usable = pattern.tracks.filter(t => trackHasEvents(t) && !t.ghostOf && t !== track);
    if (usable.length) rows.push({pattern, tracks: usable});
  }
  return rows;
}
export function addEntry(song, patternId, chain, start = null) {
  const pattern=patternOf(song,patternId); if(!pattern||!CHAINS.includes(chain))throw Error('Invalid pattern or chain.');
  if(start===null) start=Math.max(0,...orderedChain(song,chain).map(e=>entryEnd(song,e)));
  start=Math.max(MIN_START_BARS*barTicks(song),Math.round(start));
  if(song.arrangement.some(e=>e.chain===chain&&e.start===start)){
    for(const e of orderedChain(song,chain))if(e.start>=start)e.start+=patternTicks(song,pattern);
  }
  const entry={id:uid('arr'),chain,patternId,start,muted:[...pattern.defaultMuted]};
  song.arrangement.push(entry); return entry;
}
export function duplicateEntry(song,id) {
  const source=entryOf(song,id); if(!source)return null;
  // The copy follows straight on; later entries make room only if they must.
  const next=nextInChain(song,source),end=Math.min(entryEnd(song,source),next?entryFrom(next):Infinity);
  const length=Math.max(barTicks(song),end-entryFrom(source)),at=entryFrom(source)+length;
  if(next&&entryFrom(next)<at+length)
    for(const other of orderedChain(song,source.chain))if(entryPoint(other)>entryPoint(source))other.start+=length;
  const copy={...clone(source),id:uid('arr'),start:source.start+length};song.arrangement.push(copy);return copy;
}
export function relocateEntry(song,id,chain,start) {
  const e=entryOf(song,id); if(!e||!CHAINS.includes(chain))return;
  start=Math.max(MIN_START_BARS*barTicks(song),Math.round(start));
  // Entries may share a position; moving one never displaces another.
  e.chain=chain;e.start=start;
}
export function toggleMute(entry,trackId){entry.muted=entry.muted.includes(trackId)?entry.muted.filter(id=>id!==trackId):[...entry.muted,trackId];}
export function chainMuted(song, chain) { return Boolean(song.chainMute && song.chainMute[chain]); }
export function toggleChainMute(song, chain) {
  if (!song.chainMute) song.chainMute = {};
  song.chainMute[chain] = !song.chainMute[chain];
}
// A ghost has no events of its own; it plays another real track's, with its
// own settings. Sources must be real tracks, so there is no ghost of a ghost.
export function ghostSource(song, track) {
  if (!track?.ghostOf) return null;
  const pattern = patternOf(song, track.ghostOf.patternId);
  const source = trackOf(pattern, track.ghostOf.trackId);
  return source && !source.ghostOf ? source : null;
}
// Advancing a ghost would place it before the source it copies, so a negative
// delay is refused there.
export function delayAllowed(song, track, ticks) {
  return !(ticks < 0 && ghostSource(song, track));
}
// EDIT on a ghost offers to make a real copy: the source's events are copied in,
// the track keeps its own parameters, and it stops being a ghost.
export function materialiseGhost(song, pattern, trackId) {
  const track = trackOf(pattern, trackId);
  const source = ghostSource(song, track);
  if (!source) return null;
  // The manual (6-22): the source's events are copied in and the track keeps its
  // own parameters. Playback applies them just as it did for the ghost, so
  // nothing is written into the notes and the copy sounds the same.
  // A groove that follows a track of another pattern has nothing to follow here,
  // so that timing is written into the copy. So are the velocities of VEL.
  const away = (followedTrack(source) || accentTrack(source)) && homeOf(song, source) !== pattern;
  track.events = (away ? resolvedEvents(song, track) : source.events).map(event => ({...event, id: uid('note')}));
  track.controls = controlsOf(song, track).map(event => ({...event, id: uid('event')}));
  // LOOP, QUANTIZE and GROOVE were dictated by the source, so they come across.
  track.loop = trackLoopBeats(source);
  clearTiming(track);
  if (!away) Object.assign(track, {quantize: trackQuantize(source), groove: trackGroove(source), accents: trackAccents(source) || false},
    source.laneGrooves && {laneGrooves: {...source.laneGrooves}});
  delete track.ghostOf;
  if (/^\*GHOST /.test(track.name || '')) track.name = source.name || '';
  return track;
}

// Everything in a track that is not a note: controllers, pitch bend, program
// changes and pressure. They sit beside the notes, so nothing that works on
// notes has to step around them. An event names its own channel only when it
// differs from the track's, as in a Notator track set to "original".
//   {id, tick, type, data1, data2, channel?}
export const CONTROL_TYPES = {
  control: {label: 'CONTROL', status: 0xb0, bytes: 2},
  bend: {label: 'PITCHWH', status: 0xe0, bytes: 2},
  program: {label: 'PROGRAM', status: 0xc0, bytes: 1},
  pressure: {label: 'C-PRESS', status: 0xd0, bytes: 1},
  keypressure: {label: 'P-PRESS', status: 0xa0, bytes: 2},
};
export const CONTROLLER_NAMES = {0: 'Bank', 1: 'Modulation', 2: 'Breath', 4: 'Foot pedal', 5: 'Portamento time',
  6: 'Data entry', 7: 'Volume', 8: 'Balance', 10: 'Pan', 11: 'Expression', 64: 'Sustain', 65: 'Portamento',
  66: 'Sostenuto', 67: 'Soft pedal', 71: 'Resonance', 74: 'Cutoff', 91: 'Reverb', 93: 'Chorus'};
// The manual, 8-17: an event that mutes a track of its pattern, or lets it sound again. It
// is {type: 'mute', data1: the track, data2: 1 or 0}, belongs to reCreator, and is sent nowhere.
export const isMute = event => event.type === 'mute';
export const muteName = event => `${event.data2 ? 'MUTE' : 'DEMUTE'} track ${event.data1}`;
// What such events do in one entry: for each track they are about, where it is muted. The
// entry begins with its own mutes. The events of a track that is muted there are not read.
export function muteSpans(song, pattern, entry, until = Infinity) {
  const found = [];
  for (const track of pattern.tracks) {
    if (entry.muted.includes(track.id) || trackHidden(track)) continue;
    const events = controlsOf(song, track).filter(isMute), period = trackLoopTicks(song, track), delay = trackDelay(track);
    const turns = events.length && period && Number.isFinite(until) ? Math.max(1, Math.ceil((until - entry.start) / period)) : 1;
    for (let turn = 0; turn < turns; turn += 1) for (const event of events)
      if (!period || event.tick < period) found.push({tick: entry.start + turn * period + event.tick + delay, id: event.data1, on: Boolean(event.data2)});
  }
  const spans = new Map();
  for (const {tick, id, on} of found.sort((a, b) => a.tick - b.tick)) {
    if (!spans.has(id)) spans.set(id, entry.muted.includes(id) ? [{from: -Infinity, to: Infinity}] : []);
    const list = spans.get(id), open = list.at(-1)?.to === Infinity;
    if (on && !open) list.push({from: tick, to: Infinity});
    else if (!on && open) list.at(-1).to = tick;
  }
  return spans;
}
export function mutesAt(song, pattern, entry, tick) {
  const spans = muteSpans(song, pattern, entry, tick + 1);
  return pattern.tracks.map(t => t.id).filter(id => spans.has(id) ? spans.get(id).some(s => tick >= s.from && tick < s.to) : entry.muted.includes(id));
}
// What a synth calls its controllers, by channel:
//   song.controllers = {'A:1': {113: 'Filter'}}
export const CONTROLLER_NAME_MAX = 24;
export const controllerName = (song, port, channel, number) => song.controllers?.[channelKey(port, channel)]?.[number] || '';
export function setControllerName(song, port, channel, number, name) {
  const key = channelKey(port, channel), all = song.controllers ||= {}, names = all[key] ||= {}, clean = String(name).trim().slice(0, CONTROLLER_NAME_MAX);
  if (clean && clean !== CONTROLLER_NAMES[number]) names[number] = clean; else delete names[number];
  if (!Object.keys(names).length) delete all[key];
  if (!Object.keys(all).length) delete song.controllers;
}
// '113 Filter' or only '113'.
export function readController(text) {
  const found = /^(\d{1,3})(?:[\s:=,]+(.*))?$/.exec(String(text).trim());
  return found && Number(found[1]) <= 127 ? {number: Number(found[1]), name: (found[2] || '').trim().slice(0, CONTROLLER_NAME_MAX)} : null;
}
export function controlName(event) {
  if (isMute(event)) return muteName(event);
  if (event.type === 'sysex') return 'SysEx';
  if (event.type === 'control') return CONTROLLER_NAMES[event.data1] || `Controller ${event.data1}`;
  if (event.type === 'bend') return event.data2 === 64 && !event.data1 ? 'Pitch bend, centre' : 'Pitch bend';
  return {program: 'Program change', pressure: 'Channel pressure', keypressure: 'Key pressure'}[event.type];
}
export const controlBytes = event => {
  if (event.type === 'sysex') return sysexBytes(event);
  const type = CONTROL_TYPES[event.type];
  return [type.status | event.channel, event.data1, ...(type.bytes === 2 ? [event.data2] : [])];
};
export function controlsOf(song, track) {
  return (ghostSource(song, track) || track).controls || [];
}
export const trackHasEvents = track => Boolean(track && (track.events.length || track.controls?.length));
export function eventsOf(song, track) {
  const source = ghostSource(song, track);
  return source ? source.events : track.events;
}
export function canGhost(song, track, patternId, trackId) {
  const pattern = patternOf(song, patternId);
  const source = trackOf(pattern, trackId);
  if (!source || source.ghostOf) return false;
  return !(source === track);
}
export function compile(song, {scope='arrange', patternId=null, muted=[], solo=null}={}) {
  const notes=[],controls=[];
  const pattern=patternOf(song,patternId);
  const rows=scope==='pattern'&&pattern
    ?[{id:'audition',chain:null,patternId:pattern.id,start:0,muted}]
    :song.arrangement.filter(e=>!chainMuted(song,e.chain));
  const end=scope==='pattern'&&pattern?patternTicks(song,pattern):songTicks(song);
  const start=scope==='pattern'&&pattern?0:songStart(song);
  const stop=scope==='pattern'?Infinity:songStop(song);
  for(const entry of rows){
    const p=patternOf(song,entry.patternId);if(!p||p.number===0)continue;
    if(entryPoint(entry)>=stop)continue;
    const slot=scope==='pattern'?end:Math.min(effectiveEnd(song,entry),stop);
    const horizon=scope==='pattern'?Math.max(slot,loopHorizon(song)):slot,spans=muteSpans(song,p,entry,horizon);
    for(const tr of p.tracks){
      const sounding=new Map(),silent=spans.get(tr.id);
      if(!silent&&entry.muted.includes(tr.id))continue;
      const mutedAt=tick=>silent?.some(s=>tick>=s.from&&tick<s.to);
      if(trackHidden(tr))continue;
      if(soloSilences(solo,entry,tr))continue;
      const events=resolvedEvents(song,tr),period=trackLoopTicks(song,tr),delay=trackDelay(tr);
      // Nothing from before a cut is heard; an upbeat lets advanced notes through.
      const offset=entryOffset(entry);
      const from=entry.start+(offset>0?offset+Math.min(0,delay):Math.min(offset,delay,0));
      const shift=channelFixed(song,tr.port,tr.channel)?0:entry.transpose||0;
      const until=period?horizon:slot;
      const repetitions=period?Math.max(0,Math.ceil((until-entry.start)/period)):1;
      for(let repeat=0;repeat<repetitions;repeat++)for(const event of controlsOf(song,tr)){
        // A sound dump is not sent again each time its track loops.
        if(isMute(event)||period&&event.tick>=period||repeat&&event.type==='sysex')continue;
        const tick=entry.start+repeat*period+event.tick+delay;
        if(tick<start||tick<from||tick>=until||mutedAt(tick))continue;
        controls.push({type:event.type,...(event.type==='sysex'?{data:event.data}:{data1:event.data1,data2:event.data2}),tick,eventId:event.id,patternId:p.id,
          trackId:tr.id,trackName:tr.name,port:event.port??tr.port??'A',channel:event.channel??tr.channel});
      }
      for(let repeat=0;repeat<repetitions;repeat++)for(const event of events){
        if(period&&(event.tick>=period||repeat&&event.tick<0))continue;
        const tick=entry.start+repeat*period+event.tick+delay;
        // A mute also ends what is sounding.
        const duration=Math.min(event.length,until-tick,...(silent||[]).filter(s=>s.from>tick).map(s=>s.from-tick));
        // Advancing past the beginning pushes a note before playback starts, and
        // there it is simply not heard. The manual's answer is a matching UPBEAT.
        if(tick<start||tick<from||tick>=until||duration<=0||mutedAt(tick))continue;
        if(!inZone(tr,event.pitch))continue;
        const pitch=Math.max(0,Math.min(127,event.pitch+(tr.transpose||0)+shift));
        const to=song.plays&&playsAs(song,tr.port||'A',tr.channel,pitch),out=to&&(to.port!==(tr.port||'A')||to.channel!==tr.channel)?to:{...tr,port:tr.port||'A',pitch:to?.pitch??pitch};
        const key=`${out.port}${out.channel}/${out.pitch}`;
        const velocity=compressVelocity(event.velocity,trackCompress(tr),tr.velocityOffset||0);
        const voice={id:`${entry.id}/${tr.id}/${event.id}${repeat?`/loop-${repeat}`:''}`,eventId:event.id,entryId:entry.id,patternId:p.id,trackId:tr.id,
          trackName:tr.name,instrument:channelSound(song,out),channel:out.channel,port:out.port,program:channelProgram(song,out.port,out.channel),sendProgram:sendsProgram(song,out),tick,length:duration,pitch:out.pitch,velocity,chain:entry.chain};
        notes.push(voice);
        if(!sounding.has(key))sounding.set(key,[]);
        sounding.get(key).push(voice);
      }
      // One key cannot be down twice: the first Note Off would end the second note.
      // So a note ends where the next one of its pitch begins. Stored lengths stay.
      for(const same of sounding.values()){
        same.sort((a,b)=>a.tick-b.tick);
        for(let i=1;i<same.length;i++)
          if(same[i].tick>same[i-1].tick)same[i-1].length=Math.min(same[i-1].length,same[i].tick-same[i-1].tick);
      }
    }
  }
  notes.sort((a,b)=>a.tick-b.tick||a.trackId-b.trackId||a.pitch-b.pitch);
  controls.sort((a,b)=>a.tick-b.tick||a.trackId-b.trackId);
  const last=notes.reduce((most,n)=>Math.max(most,n.tick+n.length),0);
  // Pattern 00 ends the song. Without one the transport runs on until STOP.
  const marker=scope==='pattern'?Infinity:stop;
  return {notes,controls,end:Math.max(end,last),start,stop:Number.isFinite(marker)?marker:null};
}

// Import adapters translate a file into this model. Playback and editing never
// depend on SON bytes or a particular decoder. SON support is a later module.
export function validateSong(song){
  if(!song||!Number.isFinite(song.bpm)||!song.patterns?.length||!Array.isArray(song.arrangement))throw Error('Invalid song model.');
  for(const p of song.patterns)for(const t of p.tracks)for(const n of t.events){
    // Notes from the count-in lie before bar 1. An UPBEAT on the entry lets them sound.
    if(!Number.isFinite(n.tick)||n.tick<MIN_START_BARS*barTicks(song)||!Number.isFinite(n.length)||n.length<=0||n.pitch<0||n.pitch>127)throw Error('Invalid note.');
  }
  return song;
}

// Notator-style position and length. Position is BAR / BEAT / DIVISION / TICK,
// all counted from 1, where the division follows the editor grid setting.
export const divisionsPerBar = (song, grid) => Math.max(1, Math.round(barTicks(song) / Math.max(1, grid)));
export function positionParts(song, tick, grid) {
  const bar = barTicks(song), beat = beatTicks(song), step = Math.max(1, grid);
  const t = Math.floor(tick), index = Math.floor(t / bar);
  const inBar = t - index * bar, inBeat = inBar % beat;
  return {bar: index + 1, beat: Math.floor(inBar / beat) + 1,
    div: Math.floor(inBeat / step) + 1, tick: inBeat % step + 1};
}
export function formatPosition(song, tick, grid) {
  const p = positionParts(song, tick, grid);
  return `${p.bar} ${p.beat} ${p.div} ${p.tick}`;
}
export const positionLegend = (song, grid) =>
  `BAR / ${song.beatsPerBar} / ${divisionsPerBar(song, grid)} / ${barTicks(song)}`;
export function parsePosition(song, text, grid) {
  const n = (String(text).match(/-?\d+/g) || []).map(Number);
  if (!n.length) return null;
  const [bar = 1, beat = 1, div = 1, tick = 1] = n, step = Math.max(1, grid);
  const value = (bar - 1) * barTicks(song) + (beat - 1) * beatTicks(song) + (div - 1) * step + (tick - 1);
  if (!Number.isFinite(value)) return null;
  return value >= MIN_START_BARS * barTicks(song) ? value : null;
}
// Length/Info always counts sixteenths plus 0–47 ticks, independent of snap.
export function formatLength(length) {
  const units = Math.floor(length / 48), ticks = length % 48;
  return `${units} ${ticks}`;
}
export function parseLength(text) {
  if (!/^\s*\d+(?:\s+\d+)?\s*$/.test(String(text))) return null;
  const n = String(text).trim().split(/\s+/).map(Number);
  if (n.length > 1 && n[1] > 47) return null;
  const value = n.length > 1 ? n[0] * 48 + n[1] : n[0];
  return value > 0 ? value : null;
}

// --- track slots -------------------------------------------------------
// A pattern always owns sixteen slots. Deleting empties one, inserting names one.
function forgetGhostsOf(song, patternId, trackId) {
  for (const p of song.patterns)
    for (const t of p.tracks)
      if (t.ghostOf && t.ghostOf.patternId === patternId && t.ghostOf.trackId === trackId) delete t.ghostOf;
}
export function clearTrack(song, pattern, id) {
  const track = trackOf(pattern, id);
  if (!track) return null;
  forgetGhostsOf(song, pattern.id, id);
  // Every parameter goes back to its default. A leftover HIDE or zone would keep
  // whatever is written here next from being heard.
  Object.assign(track, {name:'', instrument:'piano', channel:0, port:'A', transpose:0, velocityOffset:0,
    compress:1, quantize:1, groove:null, accents:false, loop:0, delay:0, lowest:null, highest:null, hidden:false, events:[], controls:[]});
  delete track.ghostOf;
  for (const entry of song.arrangement)
    if (entry.patternId === pattern.id) entry.muted = entry.muted.filter(x => x !== id);
  return track;
}
export function initTrack(pattern, id) {
  const track = trackOf(pattern, id);
  if (!track || track.name || trackHasEvents(track)) return track;
  track.name = `Track ${String(id).padStart(2, '0')}`;
  return track;
}
// Dragging a track to another slot takes its mutes and any ghosts with it.
export function swapTracks(song, pattern, a, b) {
  if (a === b) return;
  const first = trackOf(pattern, a), second = trackOf(pattern, b);
  if (!first || !second) return;
  for (const p of song.patterns)
    for (const t of p.tracks) {
      if (t === first || t === second) continue;
      if (!t.ghostOf || t.ghostOf.patternId !== pattern.id) continue;
      if (t.ghostOf.trackId === a) t.ghostOf.trackId = b;
      else if (t.ghostOf.trackId === b) t.ghostOf.trackId = a;
    }
  // Everything but the slot number moves, the port and QUANTIZE included.
  for (const key of new Set([...Object.keys(first), ...Object.keys(second)])) {
    if (key === 'id') continue;
    const held = first[key];
    if (second[key] === undefined) delete first[key]; else first[key] = second[key];
    if (held === undefined) delete second[key]; else second[key] = held;
  }
  for (const t of pattern.tracks) {
    // By way of a slot there is not, so that the two do not meet.
    followInstead(t, a, 99); followInstead(t, b, a); followInstead(t, 99, b);
    for (const event of t.controls || []) if (isMute(event) && (event.data1 === a || event.data1 === b)) event.data1 = event.data1 === a ? b : a;
  }
  for (const entry of song.arrangement) {
    if (entry.patternId !== pattern.id) continue;
    const hadA = entry.muted.includes(a), hadB = entry.muted.includes(b);
    entry.muted = entry.muted.filter(x => x !== a && x !== b);
    if (hadB) entry.muted.push(a);
    if (hadA) entry.muted.push(b);
    entry.muted.sort((x, y) => x - y);
  }
}
