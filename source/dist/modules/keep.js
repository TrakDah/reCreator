import {clone,ensurePattern,materialiseGhost,addEntry} from './model.js';
import {placeTrack,slotIsFree} from './copy.js';

// What the browser keeps, so that no work is lost: the unsaved song of every tab, and
// what a file held before it was saved over. The Atari had *.BON files for the second.
export const WORK = 'recreator.work.';
export const BEFORE = 'recreator.before.';
const MOST_BEFORE = 8;

export function keptSongs(store, prefix) {
  const found = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (!key.startsWith(prefix)) continue;
    try {
      const {name, at, text} = JSON.parse(store.getItem(key));
      if (typeof text === 'string') found.push({key, name: String(name), at: Number(at) || 0, text});
    } catch { /* not one of ours */ }
  }
  return found.sort((a, b) => b.at - a.at);
}
// False when the browser has no room for it, even without the earlier versions.
export function keepSong(store, key, {name, at = Date.now(), text}) {
  const value = JSON.stringify({name, at, text});
  for (;;) {
    try { store.setItem(key, value); return true; } catch {
      const oldest = keptSongs(store, BEFORE).filter(x => x.key !== key).at(-1);
      if (!oldest) return false;
      store.removeItem(oldest.key);
    }
  }
}
// One earlier version of each name.
export function keepBefore(store, {name, at, text}) {
  const kept = keepSong(store, BEFORE + name, {name, at, text});
  for (const old of keptSongs(store, BEFORE).slice(MOST_BEFORE)) store.removeItem(old.key);
  return kept;
}

// ---- from one song into another -------------------------------------------
// The manual's Load System: how the studio is set up, and none of the music. Cables that
// are connected here stay connected.
const SETUP = {channelSounds: 'sounds', plays: 'DRUM MAPPER', drumsByName: '', lanes: 'HYPER EDIT lanes', hyperSets: 'Hyper Sets', controllers: 'controller names', mix: 'MIXER', mixes: 'MIXER snapshots'};
const holds = value => Boolean(value) && (typeof value !== 'object' || Object.keys(value).length > 0);
export function takeSetup(song, from) {
  const taken = [];
  if (from.studio) {
    song.studio = {...clone(from.studio), outputs: {...from.studio.outputs, ...song.studio?.outputs}};
    if (holds(from.studio.labels)) taken.push('channel names');
  }
  for (const [key, name] of Object.entries(SETUP)) if (holds(from[key])) {
    song[key] = clone(from[key]);
    if (name) taken.push(name);
  }
  return taken;
}
// Tracks that can live in another song: a ghost is only a pointer into its own.
export const onTheirOwn = (song, tracks) => clone(tracks).map(track => {
  if (track.ghostOf) materialiseGhost(song, {tracks: [track]}, track.id);
  delete track.ghostOf;
  return track;
});
// A pattern from another song keeps its number if that is free here.
export function bringPattern(song, from, pattern) {
  const free = number => { const p = song.patterns.find(x => x.number === number); return !p || !p.name && p.tracks.every(slotIsFree) && !song.arrangement.some(e => e.patternId === p.id); };
  const number = pattern.number === 0 ? 0 : free(pattern.number) ? pattern.number : Array.from({length: 99}, (_, i) => i + 1).find(free);
  if (number === undefined) throw Error('All 99 patterns are in use.');
  const target = ensurePattern(song, number);
  if (number === 0) return target;
  target.name = pattern.name;
  target.defaultMuted = [...(pattern.defaultMuted || [])];
  for (const track of onTheirOwn(from, pattern.tracks)) placeTrack(song, target, track.id, track);
  return target;
}
// A song with nothing but one pattern in it, for a MIDI file.
export function patternAlone(song, pattern) {
  const alone = {...clone(song), arrangement: [], chainMute: {}, tempos: []};
  addEntry(alone, pattern.id, 'A', 0).muted = [];
  return alone;
}
