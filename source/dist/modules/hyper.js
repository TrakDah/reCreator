import {PPQ,DRUM_CHANNEL,CONTROL_TYPES,CONTROLLER_NAMES,channelKey,channelSound,noteName,uid} from './model.js';
import {isDrumChannel,keysOf} from './drums.js';

// HYPER EDIT, chapter 15 of the manual. A lane shows one kind of event in a track:
// one note, all notes, or one controller. Its key says which:
//   'note:36', 'note' for all of them, 'control:7', 'keypressure:60', 'bend',
//   'program', 'pressure'
// What the user gives a lane belongs to the sound it plays, so it is kept once for
// each port and channel, and follows that sound through all patterns:
//   song.lanes = {'A:9': {split, list: [{key, name?, grid?, length?, tied?}]}}
// `tied` joins a lane to the one below it: the two never sound at the same time.

export const DRUM_NAMES = {35: 'Kick 2', 36: 'Kick', 37: 'Side stick', 38: 'Snare', 39: 'Clap', 40: 'Snare 2',
  41: 'Low tom 2', 42: 'Closed hi-hat', 43: 'Low tom', 44: 'Pedal hi-hat', 45: 'Mid tom 2', 46: 'Open hi-hat',
  47: 'Mid tom', 48: 'High tom 2', 49: 'Crash', 50: 'High tom', 51: 'Ride', 52: 'China', 53: 'Ride bell',
  54: 'Tambourine', 55: 'Splash', 56: 'Cowbell', 57: 'Crash 2', 58: 'Vibraslap', 59: 'Ride 2',
  69: 'Cabasa', 70: 'Maracas', 75: 'Claves'};
export const DRUM_KIT = [49, 51, 46, 42, 50, 47, 43, 39, 38, 36];
const SAME = PPQ / 16;   // nearer than this is the same place in the bar
const limit = (n, low, high) => Math.max(low, Math.min(high, Math.round(n)));
const isNote = event => event.pitch !== undefined;
const parts = key => { const [type, number] = key.split(':'); return {type, number: number === undefined ? null : Number(number)}; };
export const isNoteLane = key => parts(key).type === 'note';
export const lanePitch = key => isNoteLane(key) ? parts(key).number : null;

export function isLaneKey(key) {
  const {type, number} = parts(String(key));
  if (String(key).split(':').length > 2) return false;
  const numbered = Number.isInteger(number) && number >= 0 && number <= 127;
  if (type === 'note') return number === null || numbered;
  if (type === 'control' || type === 'keypressure') return numbered;
  return Object.hasOwn(CONTROL_TYPES, type) && number === null;
}
export const laneHas = (key, event) => {
  const {type, number} = parts(key);
  if (type === 'note') return isNote(event) && (number === null || event.pitch === number);
  return event.type === type && (number === null || event.data1 === number);
};
const keyOf = (event, split) => isNote(event) ? (split ? `note:${event.pitch}` : 'note')
  : event.type === 'control' || event.type === 'keypressure' ? `${event.type}:${event.data1}` : event.type;

export function laneTitle(key, drums = false) {
  const {type, number} = parts(key);
  if (type === 'note') return number === null ? 'All notes' : drums && DRUM_NAMES[number] || noteName(number);
  if (type === 'control') return CONTROLLER_NAMES[number] || `Controller ${number}`;
  if (type === 'keypressure') return `Pressure ${noteName(number)}`;
  return {bend: 'Pitch bend', program: 'Program', pressure: 'Channel pressure'}[type];
}
export function laneNote(key) {
  const {type, number} = parts(key);
  return type === 'note' && number !== null ? noteName(number) : type === 'control' ? `CC ${number}` : '';
}

// ---- values ------------------------------------------------------------------
const oneByte = event => event.type === 'program' || event.type === 'pressure';
export const valueOf = event => isNote(event) ? event.velocity : oneByte(event) ? event.data1 : event.data2;
const least = event => isNote(event) ? 1 : 0;
function withValue(event, value) {
  const n = limit(value, least(event), 127);
  if (isNote(event)) return {...event, velocity: n};
  if (oneByte(event)) return {...event, data1: n};
  // The fine half of a bend belongs to the old value.
  return event.type === 'bend' ? {...event, data1: 0, data2: n} : {...event, data2: n};
}
function make(key, tick, value, length) {
  const {type, number} = parts(key);
  if (type === 'note') return {id: uid('note'), pitch: number, tick, length, velocity: limit(value, 1, 127)};
  const n = limit(value, 0, 127), one = type === 'program' || type === 'pressure';
  return {id: uid('control'), tick, type, data1: one ? n : number ?? 0, data2: one ? 0 : n};
}

// ---- which lanes there are -----------------------------------------------------
const stored = (song, track) => song.lanes?.[channelKey(track.port, track.channel)];
export const isDrums = (song, track) => track.channel === DRUM_CHANNEL || ['kick', 'snare', 'hihat', 'percussion'].includes(channelSound(song, track));
// The General MIDI names fit channel 10, and what the built-in synth plays as drums.
// The drums of an Atari song sit on keys of their own.
export const hasUsualDrums = (song, track) => isDrums(song, track) && (track.channel === DRUM_CHANNEL || !song.hyperSets);
export const splitsNotes = (song, track) => stored(song, track)?.split ?? isDrums(song, track);
const RANK = ['note', 'control', 'bend', 'pressure', 'keypressure', 'program'];
const natural = (a, b) => {
  const x = parts(a), y = parts(b);
  return RANK.indexOf(x.type) - RANK.indexOf(y.type) || (x.type === 'note' ? y.number - x.number : x.number - y.number);
};
const fitsSplit = (key, split) => !isNoteLane(key) || (lanePitch(key) !== null) === split;
// The lanes the user has set up come first, in their order. Whatever else the track
// holds gets a lane by itself, so that nothing in it is out of sight.
export function lanesOf(song, track) {
  const split = splitsNotes(song, track), list = (stored(song, track)?.list || []).filter(lane => fitsSplit(lane.key, split));
  const known = new Set(list.map(lane => lane.key));
  const found = new Set([...track.events, ...(track.controls || []).filter(event => event.type !== 'sysex' && event.type !== 'mute')].map(event => keyOf(event, split)));
  return [...list.map(lane => ({...lane})), ...[...found].filter(key => !known.has(key)).sort(natural).map(key => ({key}))];
}
// Only what has been set is kept.
const tidy = lane => Object.fromEntries(Object.entries(lane).filter(([, x]) => x !== undefined && x !== '' && x !== false));
export function saveLanes(song, track, lanes) {
  const split = splitsNotes(song, track), old = stored(song, track);
  const hidden = (old?.list || []).filter(lane => !fitsSplit(lane.key, split) && !lanes.some(x => x.key === lane.key));
  (song.lanes ||= {})[channelKey(track.port, track.channel)] = {split, list: [...lanes, ...hidden].map(tidy)};
}
export function setSplit(song, track, split) {
  const key = channelKey(track.port, track.channel);
  (song.lanes ||= {})[key] = {split, list: song.lanes[key]?.list || []};
}
export function setLane(song, track, key, patch) {
  const lanes = lanesOf(song, track), lane = lanes.find(x => x.key === key);
  if (!lane) throw Error('That lane is gone.');
  Object.assign(lane, patch);
  saveLanes(song, track, lanes);
}
export function addLanes(song, track, wanted) {
  const lanes = lanesOf(song, track), known = new Set(lanes.map(x => x.key));
  const fresh = wanted.filter(x => !known.has(x.key));
  if (!fresh.length) throw Error('There is a lane for that already.');
  saveLanes(song, track, [...lanes, ...fresh]);
  return fresh.length;
}
// A Hyper Set laid out on a channel. A lane that is there already keeps what it has.
export function addSet(song, track, set) {
  const lanes = lanesOf(song, track);
  for (const wanted of set.lanes) {
    const at = lanes.findIndex(x => x.key === wanted.key);
    if (at < 0) lanes.push({...wanted}); else lanes[at] = {...wanted, ...lanes[at]};
  }
  setSplit(song, track, true);
  saveLanes(song, track, lanes);
}
export const setIsThere = (song, track, set) => {
  const lanes = lanesOf(song, track);
  return set.lanes.every(x => lanes.some(y => y.key === x.key && y.name));
};
// The sets of an Atari song held for all its channels, since the file does not say
// which were meant. They stay in the song to choose from, as song.hyperSets. Each drum
// channel gets the lanes it plays from the set that knows most of its notes, or from
// all of them if the key names do. What the first one lacks, the others fill in.
export function layHyperSets(song, sets = [], keyNames = {}) {
  if (sets.length) song.hyperSets = sets;
  const channels = new Map(song.patterns.flatMap(p => p.tracks).filter(t => t.events.length).map(t => [channelKey(t.port, t.channel), t]));
  for (const track of channels.values()) {
    if (!isDrumChannel(song, track.port, track.channel)) continue;
    const keys = keysOf(song, track.port, track.channel), all = keys.reduce((n, k) => n + k.count, 0);
    const known = has => keys.filter(k => has(k.pitch)).reduce((n, k) => n + k.count, 0);
    const scores = sets.map(set => known(pitch => set.lanes.some(l => l.key === `note:${pitch}`)));
    const best = Math.max(0, ...scores), first = sets[scores.indexOf(best)];
    const bySet = best * 2 >= all;
    if (!bySet && known(pitch => keyNames[pitch]) * 2 < all) continue;
    const played = new Set(keys.map(k => `note:${k.pitch}`)), lanes = [];
    for (const set of bySet ? [first, ...sets.filter(s => s !== first)] : sets)
      set.lanes.forEach((lane, i) => {
        if (!played.has(lane.key) || lanes.some(l => l.key === lane.key)) return;
        // Joined only to the lane that stood below it.
        const {tied, ...rest} = lane, below = set.lanes[i + 1];
        lanes.push(tied && below && played.has(below.key) && !lanes.some(l => l.key === below.key) ? {...rest, tied} : rest);
      });
    for (const {pitch} of keys) if (keyNames[pitch] && !lanes.some(l => l.key === `note:${pitch}`)) lanes.push({key: `note:${pitch}`, name: keyNames[pitch]});
    if (lanes.length) (song.lanes ||= {})[channelKey(track.port, track.channel)] = {split: true, list: lanes};
  }
}
// The common drums, with the hi-hats kept from sounding together.
export const drumKit = () => DRUM_KIT.map(n => n === 46 ? {key: `note:${n}`, tied: true} : {key: `note:${n}`});
export function removeLane(song, track, key) { saveLanes(song, track, lanesOf(song, track).filter(x => x.key !== key)); }
export function placeLane(song, track, key, index) {
  const lanes = lanesOf(song, track), from = lanes.findIndex(x => x.key === key);
  const [lane] = lanes.splice(from, 1);
  lanes.splice(index > from ? index - 1 : index, 0, lane);
  saveLanes(song, track, lanes);
}
// The other lanes that must be silent when this one sounds.
export function groupOf(lanes, key) {
  const at = lanes.findIndex(x => x.key === key);
  if (at < 0) return [];
  let first = at, last = at;
  while (first > 0 && lanes[first - 1].tied) first -= 1;
  while (last < lanes.length - 1 && lanes[last].tied) last += 1;
  return lanes.slice(first, last + 1).map(x => x.key).filter(x => x !== key && lanePitch(x) !== null);
}

// ---- editing -------------------------------------------------------------------
// These take and give back {events, controls}, and never touch what they were given,
// so that a stroke can be shown while it is drawn and left again with Escape.
export const contents = track => ({events: track.events, controls: track.controls || []});
const side = key => isNoteLane(key) ? 'events' : 'controls';
export const inLane = (held, key) => held[side(key)].filter(event => laneHas(key, event));
const mapLane = (held, key, fn) => ({...held, [side(key)]: held[side(key)].map(event => laneHas(key, event) ? fn(event) : event)});
const dropLane = (held, key, test) => ({...held, [side(key)]: held[side(key)].filter(event => !(laneHas(key, event) && test(event)))});
const sorted = list => list.slice().sort((a, b) => a.tick - b.tick);

// A piece of a stroke, from one point {tick, value} to the next. With `draw`, every
// place of the grid on the way gets an event, unless there is one there to change.
// Otherwise only events that exist change; `reach` is how far a beam sticks out.
export function paint(held, key, from, to, {draw = false, grid = PPQ / 4, phase = 0, reach = 0, length = 24, end = Infinity, silence = []} = {}) {
  const [a, b] = from.tick <= to.tick ? [from, to] : [to, from];
  // Standing still, the newest value counts.
  const at = tick => b.tick - a.tick < 1 ? to.value : a.value + (b.value - a.value) * limit01((tick - a.tick) / (b.tick - a.tick));
  if (!draw) return mapLane(held, key, event => event.tick >= a.tick - reach && event.tick <= b.tick ? withValue(event, at(event.tick)) : event);
  const cell = tick => Math.floor((tick - phase) / grid), first = cell(a.tick), last = cell(b.tick), full = new Set();
  let out = mapLane(held, key, event => {
    const c = cell(event.tick);
    if (c < first || c > last) return event;
    full.add(c);return withValue(event, at(event.tick));
  });
  if (key === 'note') return out;   // which note would it be?
  const fresh = [];
  for (let c = first; c <= last; c += 1) {
    const tick = c * grid + phase;
    if (!full.has(c) && tick >= 0 && tick < end) fresh.push(make(key, tick, at(tick), Math.min(length, end - tick)));
  }
  if (!fresh.length) return out;
  for (const other of silence) out = dropLane(out, other, event => fresh.some(x => Math.abs(x.tick - event.tick) < SAME));
  return {...out, [side(key)]: sorted([...out[side(key)], ...fresh])};
}
const limit01 = n => Math.max(0, Math.min(1, n));
// Wiping takes away. `only` keeps what lies between the places of that grid.
export function wipe(held, key, from, to, {reach = 0, only = 0} = {}) {
  const low = Math.min(from, to) - reach, high = Math.max(from, to);
  return dropLane(held, key, event => event.tick >= low && event.tick <= high && !(only && event.tick % only));
}
export const raise = (held, key, by) => mapLane(held, key, event => withValue(event, valueOf(event) + by));
// Never before the start of the pattern, and never past its end.
export const shift = (held, key, by, end = Infinity) => {
  const out = mapLane(held, key, event => ({...event, tick: limit(event.tick + by, 0, end - 1)}));
  return {...out, [side(key)]: sorted(out[side(key)])};
};
// Another lane's sound for the same rhythm. Values go along: a velocity can become a
// volume and back.
function recast(event, key, length) {
  if (isNote(event) && isNoteLane(key)) return {...event, pitch: lanePitch(key)};
  const made = make(key, event.tick, valueOf(event), length);
  return event.channel === undefined || isNoteLane(key) ? made : {...made, channel: event.channel};
}
export function copyLane(held, from, to, length = 24) {
  if (to === 'note') throw Error('All notes has no pitch of its own. Copy to one note.');
  const copies = inLane(held, from).map(event => ({...recast(event, to, length), id: uid(isNoteLane(to) ? 'note' : 'control')}));
  const out = dropLane(held, to, event => copies.some(x => Math.abs(x.tick - event.tick) < SAME));
  return {...out, [side(to)]: sorted([...out[side(to)], ...copies])};
}
export function convertLane(held, from, to, length = 24) {
  if (to === 'note') throw Error('All notes has no pitch of its own.');
  const turned = inLane(held, from).map(event => recast(event, to, length)), out = dropLane(held, from, () => true);
  return {...out, [side(to)]: sorted([...out[side(to)], ...turned])};
}
// This lane wins over the others of its group.
export function clearClashes(held, key, group) {
  const mine = inLane(held, key);
  return group.reduce((out, other) => dropLane(out, other, event => mine.some(x => Math.abs(x.tick - event.tick) < SAME)), held);
}
export const howMany = held => held.events.length + held.controls.length;
