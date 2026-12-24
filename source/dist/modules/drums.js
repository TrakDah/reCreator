import {noteName,channelKey,trackHasEvents,inZone,PORTS,studioRows,channelFixed,channelLabel} from './model.js';

// DRUM MAPPER. Before General MIDI every sampler had its drums on channels and keys of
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
// What one note in played, another note in of the channel plays from now on. A place
// that the other one had goes the other way, so no two notes in end up in one by this.
export function tradePlays(song, port, channel, from, to) {
  const map = song.plays?.[channelKey(port, channel)] || {}, a = map[from] || null, b = map[to] || null;
  setPlays(song, port, channel, from, b);
  setPlays(song, port, channel, to, a);
}
// ---- what a name says ------------------------------------------------------------
const DRUM_WORDS = /open|(^|[^a-z])oh|pedal|hi.?hat|hard.?hat|(^|[^a-z])hh|(^|[^a-z])(hats?|ride|toms?)($|[^a-z])|clap|kn[aä]pp|snap|rim|stick|crash|cymb|tamb|cow|shak|marac|snare|sd|kick|bdrum|bass.?dr|bd/i;

// ---- the drums of a song ---------------------------------------------------------
// A channel holds drums if the user says so (DRUMS in MIDI STUDIO), if a drum there has
// been sent somewhere else, or if the names on it say so.
export function isDrumChannel(song, port, channel) {
  const key = channelKey(port, channel);
  if (song.plays?.[key]) return true;
  if (song.studio?.fixed?.[key] !== undefined) return song.studio.fixed[key];
  if (channelFixed(song, port, channel) || /rh?yth?m|perc|drum|snare|kick/i.test(channelLabel(song, port, channel))) return true;
  const keys = keysOf(song, port, channel), all = keys.reduce((n, k) => n + k.count, 0);
  return all > 0 && keys.filter(k => k.names.some(name => DRUM_WORDS.test(name))).reduce((n, k) => n + k.count, 0) * 4 >= all;
}
// What the lane of a key is called in HYPER EDIT, unless that is only the note.
const laneSays = (song, r, pitch) => {
  const name = song.lanes?.[channelKey(r.port, r.channel)]?.list.find(l => l.key === `note:${pitch}`)?.name;
  return name === noteName(pitch) ? '' : name;
};
// One drum for each key of these channels: {port, channel, pitch, name, count, label, to}
export function drumsOf(song) {
  return studioRows(song).filter(r => r.notes && isDrumChannel(song, r.port, r.channel)).flatMap(r =>
    keysOf(song, r.port, r.channel).map(k => ({port: r.port, channel: r.channel, pitch: k.pitch, count: k.count, to: k.to, label: r.label,
      name: k.names.join(', ') || laneSays(song, r, k.pitch) || r.label || `${r.port}${r.channel + 1}`})));
}
export const drumKey = drum => `${drum.port}:${drum.channel}:${drum.pitch}`;

// ---- a place, as it is written ------------------------------------------------------
// Port and channel in one: B 15. Stepping goes on from B 16 to C 1.
export const placeName = x => `${x.port}${x.channel + 1}`;
export function readPlace(text) {
  const found = /^\s*([A-F])\s*(\d{1,2})\s*$/i.exec(text);
  return found && found[2] >= 1 && found[2] <= 16 ? {port: found[1].toUpperCase(), channel: Number(found[2]) - 1} : null;
}
export function stepPlace(x, steps) {
  const n = Math.max(0, Math.min(PORTS.length * 16 - 1, PORTS.indexOf(x.port) * 16 + x.channel + steps));
  return {port: PORTS[Math.floor(n / 16)], channel: n % 16};
}
