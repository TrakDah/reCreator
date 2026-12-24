import {CONTROLLER_NAMES,channelKey,studioRows} from './model.js';

// THE MIXER. A fader for each channel the song uses, for one controller at a time.
//
//   song.mix     {'A:0': {7: 100, 10: 64}}: where a channel begins, sent ahead of the
//                music each time it starts. Movements recorded in a track go over it.
//   song.mixes   [{name, mix}]: snapshots, of the same shape
//
// A channel nobody has set is left alone, for the synth may have a level of its own.
export const MIX_CONTROLS = [7, 10, 91, 93, 11, 74, 71, 1];
const USUAL = {7: 100, 8: 64, 10: 64, 11: 127, 71: 64, 74: 64, 91: 40};
export const usualValue = number => USUAL[number] ?? 0;
export const mixName = number => CONTROLLER_NAMES[number] || `Controller ${number}`;
export const mixStrips = song => studioRows(song).map(({port, channel, key}) => ({port, channel, key}));
const placeOf = key => ({port: key.slice(0, 1), channel: Number(key.slice(2))});

export const mixEvent = (key, number, value) => ({type: 'control', data1: number, data2: value, ...placeOf(key)});
export const mixEvents = song => Object.entries(song.mix || {}).flatMap(([key, values]) =>
  Object.entries(values).map(([number, value]) => mixEvent(key, Number(number), value)));

// Changes are [{key, number, value}]. A value of null forgets the setting.
export function setMix(song, changes) {
  const mix = {...song.mix};
  for (const {key, number, value} of changes) {
    mix[key] = {...mix[key]};
    if (value === null) delete mix[key][number]; else mix[key][number] = value;
    if (!Object.keys(mix[key]).length) delete mix[key];
  }
  if (Object.keys(mix).length) song.mix = mix; else delete song.mix;
}

// One fader of a group moves them all alike. Those that reach the end wait there, and
// find their distance again on the way back within the same stroke.
export function moveTogether(start, moved, value) {
  const by = value - start.get(moved);
  return [...start].map(([key, from]) => ({key, value: Math.max(0, Math.min(127, from + by))}));
}

// The movements in what is playing, by channel, for one controller.
export function movementsOf(timeline, number) {
  const found = new Map();
  for (const c of timeline.controls || []) if (c.type === 'control' && c.data1 === number) {
    const key = channelKey(c.port, c.channel);
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(c);
  }
  return found;
}
// The last movement at a place, or undefined ahead of the first.
export function movementAt(list, tick) {
  let low = 0, high = list?.length || 0;
  while (low < high) { const middle = low + high >> 1; if (list[middle].tick <= tick) low = middle + 1; else high = middle; }
  return low ? list[low - 1] : undefined;
}
// Whether an event in a track moves this fader.
export const movesFader = (track, key, number) => event => event.type === 'control' && event.data1 === number &&
  channelKey(event.port ?? track.port, event.channel ?? track.channel) === key;

export function cleanMix(mix) {
  const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x), whole = n => Number.isInteger(n) && n >= 0 && n <= 127;
  return plain(mix) && Object.entries(mix).every(([key, values]) => /^[A-F]:(\d|1[0-5])$/.test(key) && plain(values) &&
    Object.entries(values).every(([number, value]) => /^\d{1,3}$/.test(number) && whole(Number(number)) && whole(value)));
}
