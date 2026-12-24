import {channelKey,trackHasEvents,noteName,inZone,PORTS} from './model.js';
import {DRUM_NAMES} from './hyper.js';

// DRUM SOUNDS. Before General MIDI every sampler had its drums on channels and keys of
// its own. Here each key of such a channel can play a key somewhere else: all drums in
// one instrument, or each in its own. The notes in the song stay as they are:
//   song.plays = {'B:14': {67: {port: 'C', channel: 9, pitch: 36}}}
// The key is the one that would have gone out, after the track's TRANSPOSE.

export const tracksOn = (song, port, channel) => song.patterns.flatMap(p => p.tracks)
  .filter(t => (t.port || 'A') === port && t.channel === channel && trackHasEvents(t));
// Every key the song plays there, the most used first, with the tracks it stands in.
export function keysOf(song, port, channel) {
  const keys = new Map();
  for (const track of tracksOn(song, port, channel)) for (const event of track.events) {
    if (!inZone(track, event.pitch)) continue;
    const pitch = Math.max(0, Math.min(127, event.pitch + (track.transpose || 0)));
    if (!keys.has(pitch)) keys.set(pitch, {pitch, count: 0, names: new Map()});
    const key = keys.get(pitch), name = String(track.name || '').trim();
    key.count += 1;
    if (name && !name.startsWith('*')) key.names.set(name, (key.names.get(name) || 0) + 1);
  }
  const to = song.plays?.[channelKey(port, channel)] || {};
  return [...keys.values()].sort((a, b) => b.count - a.count || a.pitch - b.pitch)
    .map(key => ({...key, names: [...key.names].sort((a, b) => b[1] - a[1]).map(([name]) => name), to: to[key.pitch] || null}));
}
export function setPlays(song, port, channel, pitch, to) {
  const key = channelKey(port, channel), all = song.plays ||= {}, map = all[key] ||= {};
  if (to && (to.port !== port || to.channel !== channel || to.pitch !== pitch)) map[pitch] = {port: to.port, channel: to.channel, pitch: to.pitch}; else delete map[pitch];
  if (!Object.keys(map).length) delete all[key];
  if (!Object.keys(all).length) delete song.plays;
}
// Where a drum goes at first: where this channel's drums go already, else where the
// song's other drums go, else channel 10 of the first port that nothing plays on.
export function targetOf(song, port, channel) {
  const own = Object.values(song.plays?.[channelKey(port, channel)] || {})[0], any = Object.values(song.plays || {}).flatMap(Object.values)[0];
  const used = new Set(song.patterns.flatMap(p => p.tracks).filter(trackHasEvents).map(t => t.port || 'A'));
  const {port: p, channel: c} = own || any || {port: PORTS.find(x => !used.has(x)) || 'A', channel: 9};
  return {port: p, channel: c};
}
// What the names say. The second key of a kind gets the kit's second sound of it.
const WORDS = [
  [/open|(^|[^a-z])oh/i, [46]], [/pedal/i, [44]], [/hi.?hat|hard.?hat|(^|[^a-z])hh/i, [42, 44]],
  [/clap|kn[aä]pp|snap/i, [39]], [/rim|stick/i, [37]], [/crash|cymb/i, [49, 57]], [/ride/i, [51, 59]],
  [/tom/i, [43, 47, 50]], [/tamb/i, [54]], [/cow/i, [56]], [/shak|marac/i, [70]],
  [/snare|sd/i, [38, 40]], [/kick|bdrum|bass.?dr|bd/i, [36, 35]],
];
export function suggest(keys) {
  const taken = new Map(), out = new Map();
  for (const {pitch, names} of keys) {
    const word = names.map(name => WORDS.findIndex(([test]) => test.test(name))).find(i => i >= 0);
    if (word === undefined) continue;
    const sounds = WORDS[word][1], n = taken.get(word) || 0;
    taken.set(word, n + 1);out.set(pitch, sounds[Math.min(n, sounds.length - 1)]);
  }
  return out;
}
export const drumLabel = pitch => DRUM_NAMES[pitch] || noteName(pitch);
