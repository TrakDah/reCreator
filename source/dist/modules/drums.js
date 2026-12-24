import {channelKey,trackHasEvents,inZone,PORTS,studioRows,channelFixed,channelLabel,setChannelLabel} from './model.js';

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
const usedPorts = song => new Set(song.patterns.flatMap(p => p.tracks).filter(trackHasEvents).map(t => t.port || 'A'));

// ---- what a name says ------------------------------------------------------------
// The kind of drum, and the keys it has in a standard kit. The second drum of a kind
// gets the kit's second sound of it.
const WORDS = [
  ['hat', /open|(^|[^a-z])oh/i, [46]], ['hat', /pedal/i, [44]], ['hat', /hi.?hat|hard.?hat|(^|[^a-z])hh|(^|[^a-z])hats?($|[^a-z])/i, [42, 44]],
  ['clap', /clap|kn[aä]pp|snap/i, [39]], ['rim', /rim|stick/i, [37]], ['cymbal', /crash|cymb/i, [49, 57]], ['cymbal', /(^|[^a-z])ride/i, [51, 59]],
  ['tom', /(^|[^a-z])toms?($|[^a-z])/i, [43, 47, 50]], ['metal', /tamb/i, [54]], ['metal', /cow/i, [56]], ['metal', /shak|marac/i, [70]],
  ['snare', /snare|sd/i, [38, 40]], ['kick', /kick|bdrum|bass.?dr|bd/i, [36, 35]],
];
const wordOf = names => names.map(name => WORDS.find(([, test]) => test.test(name))).find(Boolean) || null;
export const drumKind = names => wordOf(names)?.[0] || null;

// ---- the drums of a song ---------------------------------------------------------
// A channel holds drums if the user says so (DRUMS in MIDI STUDIO), if a drum there has
// been given an instrument, or if the names on it say so.
export function isDrumChannel(song, port, channel) {
  const key = channelKey(port, channel);
  if (song.plays?.[key]) return true;
  if (song.studio?.fixed?.[key] !== undefined) return song.studio.fixed[key];
  if (channelFixed(song, port, channel) || /rh?yth?m|perc|drum|snare|kick/i.test(channelLabel(song, port, channel))) return true;
  const keys = keysOf(song, port, channel), all = keys.reduce((n, k) => n + k.count, 0);
  return all > 0 && keys.filter(k => wordOf(k.names)).reduce((n, k) => n + k.count, 0) * 4 >= all;
}
// One drum for each key of these channels: {port, channel, pitch, name, count, kind, to}
export function drumsOf(song) {
  return studioRows(song).filter(r => r.notes && isDrumChannel(song, r.port, r.channel)).flatMap(r =>
    keysOf(song, r.port, r.channel).map(k => ({port: r.port, channel: r.channel, pitch: k.pitch, count: k.count, to: k.to, label: r.label,
      name: k.names.join(', ') || `${r.label || `${r.port} ${r.channel + 1}`}, key ${k.pitch}`, kind: drumKind(k.names), names: k.names})));
}
export const drumKey = drum => `${drum.port}:${drum.channel}:${drum.pitch}`;

// ---- instruments -----------------------------------------------------------------
// What is at the receiving end: {name, port, channel, kit?}. The browser keeps the
// list for the next song, and each song keeps the names of those it uses, as the
// labels of their channels.
export const cleanInstruments = list => (Array.isArray(list) ? list : []).filter(x => x && PORTS.includes(x.port) && Number.isInteger(x.channel) && x.channel >= 0 && x.channel <= 15)
  .map(x => ({name: String(x.name || '').slice(0, 24), port: x.port, channel: x.channel, ...(x.kit ? {kit: true} : {})}))
  .filter((x, i, all) => all.findIndex(y => y.port === x.port && y.channel === x.channel) === i);
const samePlace = (a, b) => a.port === b.port && a.channel === b.channel;
export function instrumentsOf(song, kept) {
  const list = cleanInstruments(kept);
  for (const to of Object.values(song.plays || {}).flatMap(Object.values))
    if (!list.some(x => samePlace(x, to))) list.push({name: channelLabel(song, to.port, to.channel), port: to.port, channel: to.channel});
  return list;
}
// The next free channel, on the port of the last instrument or one the song leaves alone.
export function freePlace(song, instruments) {
  const used = usedPorts(song), port = instruments.at(-1)?.port || PORTS.find(p => !used.has(p)) || 'D';
  const taken = new Set([...instruments, ...studioRows(song)].filter(x => x.port === port).map(x => x.channel));
  return {port, channel: Array.from({length: 16}, (_, n) => n).find(n => !taken.has(n)) ?? 0};
}
export const usersOf = (song, place) => drumsOf(song).filter(d => d.to && samePlace(d.to, place));
export function moveInstrument(song, from, to) {
  for (const map of Object.values(song.plays || {})) for (const x of Object.values(map)) if (samePlace(x, from)) Object.assign(x, {port: to.port, channel: to.channel});
}
// In a whole kit every drum has its usual key. An instrument that is one drum is tuned
// by ear, and starts where most of them sound natural.
function firstKey(song, drum, instrument) {
  const word = wordOf(drum.names);
  if (!instrument.kit) return word?.[0] === 'kick' ? 36 : 60;
  if (!word) return drum.pitch;
  const taken = new Set(usersOf(song, instrument).map(d => d.to.pitch));
  return word[2].find(n => !taken.has(n)) ?? word[2].at(-1);
}
export function giveInstrument(song, drum, instrument) {
  setPlays(song, drum.port, drum.channel, drum.pitch, instrument && {port: instrument.port, channel: instrument.channel, pitch: firstKey(song, drum, instrument)});
  if (instrument?.name) setChannelLabel(song, instrument.port, instrument.channel, instrument.name);
}
// Drums that have no instrument get the one whose name says the same: XSD to Snare.
// A whole kit takes what no other instrument is named for.
export function matches(song, instruments) {
  const kit = instruments.find(x => x.kit);
  return drumsOf(song).filter(d => !d.to && d.kind).map(drum => ({drum, instrument: instruments.find(x => !x.kit && drumKind([x.name]) === drum.kind) || kit})).filter(x => x.instrument);
}
