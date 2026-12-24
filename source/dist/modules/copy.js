import {clearTiming,trackAccents,accentTrack,followInstead,followedTrack,laneGroovesOf,uid,clone,barTicks,trackOf,patternTicks,ensurePattern,ghostSource,materialiseGhost,trackHasEvents,trackGroove,homeOf,resolvedEvents,trackQuantize,trackLoopBeats,trackLoopTicks,trackDelay,trackCompress,trackLowest,trackHighest,inZone,compressVelocity,clearTrack,swapTracks} from './model.js';

// Chapter 18 of the manual: copy, merge, insert, cut, delete, move, swap.
// Everything here changes stored events. Ranges are ticks from the start of the
// pattern; the left end is included and the right end is not.

const fresh = event => ({...event, id: uid(event.pitch === undefined ? 'event' : 'note')});
const allOf = track => [...track.events, ...(track.controls || [])];
const refresh = track => { track.events = track.events.map(fresh); track.controls = (track.controls || []).map(fresh); };
export const slotIsFree = track => Boolean(track) && !track.name && !track.ghostOf && !trackHasEvents(track);

// ---- whole tracks ---------------------------------------------------------
// Put a copy of a track, with its parameters, into another slot.
export function placeTrack(song, pattern, id, track) {
  const target = clearTrack(song, pattern, id);
  Object.assign(target, clone(track), {id});
  refresh(target);
  // A ghost pasted onto the very track it plays would play nothing.
  if (target.ghostOf && !ghostSource(song, target)) delete target.ghostOf;
  return target;
}

// Write playback parameters into the events, in the order playback applies them.
function bakeTime(song, track, length, home) {
  const period = trackLoopTicks(song, track), delay = trackDelay(track);
  const turns = period ? Math.max(1, Math.ceil(length / period)) : 1;
  const spread = events => {
    const out = [];
    for (let turn = 0; turn < turns; turn += 1) for (const event of events) {
      if (period && event.tick >= period) continue;
      const tick = event.tick + turn * period;
      if (period && tick >= length) continue;
      out.push({...fresh(event), tick: Math.max(0, tick + delay)});
    }
    return out;
  };
  const controls = spread(track.controls || []);
  track.events = spread(resolvedEvents(song, track, home));
  track.controls = controls;
  clearTiming(track);
  Object.assign(track, {loop: 0, delay: 0});
}
function bakePitch(track) {
  track.events = track.events.filter(n => inZone(track, n.pitch))
    .map(n => ({...n, pitch: Math.max(0, Math.min(127, n.pitch + (track.transpose || 0)))}));
  Object.assign(track, {transpose: 0, lowest: null, highest: null});
}
function bakeVelocity(track) {
  track.events = track.events.map(n => ({...n, velocity: compressVelocity(n.velocity, trackCompress(track), track.velocityOffset || 0)}));
  Object.assign(track, {compress: 1, velocityOffset: 0});
}

// Merge a track into one that already holds something. Parameters both share are
// left as they are. Those that differ go into the events of both, so that each
// part goes on sounding as it did. Notes always play on their track's channel, so
// the merged notes move to the destination's.
export function mergeTrack(song, pattern, id, source) {
  const target = trackOf(pattern, id), from = clone(source), home = homeOf(song, source) || pattern;
  const real = track => { if (track.ghostOf) materialiseGhost(song, {tracks: [track]}, track.id); };
  real(from); real(target);
  const length = Math.max(patternTicks(song, pattern), patternTicks(song, {tracks: [from]}));
  const differ = (...reads) => reads.some(read => read(from) !== read(target));
  const time = differ(trackQuantize, trackGroove, laneGroovesOf, trackAccents, trackLoopBeats, trackDelay) || Boolean((followedTrack(from) || accentTrack(from)) && home !== pattern);
  const pitch = differ(t => t.transpose || 0, trackLowest, trackHighest);
  const velocity = differ(trackCompress, t => t.velocityOffset || 0);
  const unrolled = time && [from, target].some(track => trackLoopBeats(track) > 0);
  for (const track of [from, target]) {
    if (time) bakeTime(song, track, length, track === from ? home : pattern);
    if (pitch) bakePitch(track);
    if (velocity) bakeVelocity(track);
  }
  const rerouted = from.channel !== target.channel || (from.port || 'A') !== (target.port || 'A');
  target.events.push(...from.events.map(fresh));
  target.controls = [...(target.controls || []), ...(from.controls || []).map(fresh)];
  return {rerouted, unrolled};
}

const hasGhosts = (song, pattern, id) => song.patterns.some(p => p.tracks.some(t =>
  t.ghostOf?.patternId === pattern.id && t.ghostOf.trackId === id));

// One track dragged onto another: 'merge', 'replace' or 'copy'. With `keep` the
// dragged track stays. It also stays when a ghost elsewhere plays it.
export function dropTrack(song, pattern, from, to, how, keep = false) {
  const source = trackOf(pattern, from);
  if (from === to || !source || !trackOf(pattern, to)) return {};
  if (how === 'merge') {
    const result = mergeTrack(song, pattern, to, source);
    const kept = keep || hasGhosts(song, pattern, from);
    if (!kept) {
      clearTrack(song, pattern, from);
      for (const t of pattern.tracks) followInstead(t, from, to);
    }
    return {...result, kept: !keep && kept};
  }
  if (how === 'copy' || keep) { placeTrack(song, pattern, to, source); return {}; }
  swapTracks(song, pattern, from, to);
  clearTrack(song, pattern, from);
  return {};
}

// Several into the first of them, one after the other.
export function mergeTracks(song, pattern, ids) {
  const [first, ...rest] = [...ids].sort((a, b) => a - b);
  return rest.map(id => dropTrack(song, pattern, id, first, 'merge')).reduce((sum, r) =>
    ({rerouted: sum.rerouted || r.rerouted, unrolled: sum.unrolled || r.unrolled, kept: sum.kept || r.kept}), {});
}

// ---- several tracks at once -------------------------------------------------
// They keep the distance between them. At the edge of the pattern they stop together.
export const fitOffset = (ids, offset) => Math.max(1 - Math.min(...ids), Math.min(16 - Math.max(...ids), offset));
// Nothing is lost by a move: what stood in the way takes the places left behind, in
// the same order. Mutes, ghosts and grooves follow their tracks.
export function moveTracks(song, pattern, ids, by) {
  const offset = fitOffset(ids, by), from = [...ids].sort((a, b) => a - b), to = from.map(id => id + offset);
  const left = from.filter(id => !to.includes(id)), away = to.filter(id => !from.includes(id));
  const goal = new Map([...from.map((id, i) => [to[i], id]), ...away.map((id, i) => [left[i], id])]);
  const at = new Map(pattern.tracks.map(t => [t.id, t.id]));   // which track is in each slot by now
  for (const [slot, wanted] of goal) {
    const now = [...at].find(([, track]) => track === wanted)[0];
    if (now === slot) continue;
    swapTracks(song, pattern, now, slot);
    at.set(now, at.get(slot)); at.set(slot, wanted);
  }
  return to;
}
// Copies of tracks, from here or another pattern. One that follows another among them
// follows the copy of it.
export function placeTracks(song, pattern, tracks, by) {
  const ids = tracks.map(t => t.id), offset = fitOffset(ids, by), copies = clone(tracks);
  for (const copy of copies) {
    const timing = followedTrack(copy), accents = accentTrack(copy), slot = copy.id + offset;
    // One that would end up following itself follows nothing.
    const now = id => { const to = ids.includes(id) ? id + offset : id; return to === slot ? null : `like ${to}`; };
    if (timing) copy.groove = now(timing);
    if (accents) copy.accents = now(accents) || false;
  }
  for (const copy of copies) placeTrack(song, pattern, copy.id + offset, copy);
  return ids.map(id => id + offset);
}

// Copy a pattern with all its tracks to another number.
export function copyPattern(song, pattern, number) {
  const target = ensurePattern(song, number);
  target.name = pattern.name;
  target.defaultMuted = [...(pattern.defaultMuted || [])];
  for (const track of pattern.tracks) placeTrack(song, target, track.id, track);
  return target;
}

// ---- segments -------------------------------------------------------------
export const MOST_EVENTS = 100000;
// Copy what starts between left and right to a position, `copies` times in a row.
export function copySegment(song, source, target, {left, right, to, copies = 1, replace = false}) {
  const span = right - left;
  if (!(span > 0)) throw Error('The right limit must be after the left one.');
  if (!(to >= 0)) throw Error('The position must be 1 1 1 1 or later.');
  if (!(Number.isInteger(copies) && copies >= 1 && copies <= 999)) throw Error('Number of copies is 1 to 999.');
  if (target.ghostOf) throw Error(`Track ${target.id} is a ghost. EDIT makes it a real track.`);
  const inside = event => event.tick >= left && event.tick < right;
  const real = ghostSource(song, source) || source;
  const notes = real.events.filter(inside), controls = (real.controls || []).filter(inside);
  if ((notes.length + controls.length) * copies > MOST_EVENTS) throw Error('That is more than 100,000 events. Use fewer copies, or LOOP.');
  // An empty track takes the sound and settings along, or the copy would sound different.
  if (target !== source && slotIsFree(target)) {
    const {id} = target;
    Object.assign(target, clone(source), {id, events: [], controls: [], loop: 0});
    delete target.ghostOf;
  }
  if (replace) {
    const outside = event => event.tick < to || event.tick >= to + span * copies;
    target.events = target.events.filter(outside);
    target.controls = (target.controls || []).filter(outside);
  }
  if (!target.controls) target.controls = [];
  for (let n = 0; n < copies; n += 1) {
    const shift = to - left + n * span;
    for (const event of notes) target.events.push({...fresh(event), tick: event.tick + shift});
    for (const event of controls) target.controls.push({...fresh(event), tick: event.tick + shift});
  }
  return (notes.length + controls.length) * copies;
}

// ---- cutting and reversing ------------------------------------------------
const keepOnly = (track, wanted) => {
  const before = allOf(track).length;
  track.events = track.events.filter(wanted);
  track.controls = (track.controls || []).filter(wanted);
  return before - allOf(track).length;
};
export const cutInside = (track, left, right) => keepOnly(track, e => e.tick < left || e.tick >= right);
export const cutOutside = (track, left, right) => keepOnly(track, e => e.tick >= left && e.tick < right);
export function reverseInside(track, left, right) {
  let count = 0;
  const turn = event => {
    if (event.tick < left || event.tick >= right) return event;
    count += 1;
    return {...event, tick: Math.max(left, left + right - event.tick - (event.length ?? 1))};
  };
  track.events = track.events.map(turn);
  track.controls = (track.controls || []).map(turn);
  return count;
}
// Take the range out of all sixteen tracks and close the gap.
export function cutAndMove(pattern, left, right) {
  let count = 0;
  for (const track of pattern.tracks) {
    count += cutInside(track, left, right);
    for (const event of allOf(track)) if (event.tick >= right) event.tick -= right - left;
  }
  return count;
}
// Make room in all sixteen tracks by pushing back what comes after.
export function insertAndMove(pattern, left, right) {
  for (const track of pattern.tracks)
    for (const event of allOf(track)) if (event.tick >= left) event.tick += right - left;
}

// ---- chords ---------------------------------------------------------------
// Notes at one position make a chord, highest first. QUANTIZE counts, so an
// unquantized track can be quantized first, as the manual advises.
function chordsOf(song, track) {
  const at = new Map();
  const heard = new Map(resolvedEvents(song, track).map(n => [n.id, n.tick]));
  for (const note of track.events) {
    const tick = heard.get(note.id) ?? note.tick;
    if (!at.has(tick)) at.set(tick, []);
    at.get(tick).push(note);
  }
  return [...at.values()].map(notes => notes.sort((a, b) => b.pitch - a.pitch));
}
function newLine(track, target, notes, label) {
  const {id} = target;
  Object.assign(target, clone(track), {id, name: `${track.name || 'Track'} ${label}`.slice(0, 64), events: notes, controls: []});
}
// What was recorded going round a cycle, each time round to a track of its own. The first
// stays, with whatever was there before. `layers` is [{pass, ids}] of the events.
export function splitLayers(song, pattern, id, layers) {
  const track = trackOf(pattern, id), away = layers.slice(1), free = pattern.tracks.filter(slotIsFree);
  if (free.length < away.length) throw Error(`That takes ${away.length} empty tracks, and there ${free.length === 1 ? 'is 1' : `are ${free.length}`}.`);
  away.forEach(({pass, ids}, i) => {
    const mine = event => ids.includes(event.id), {id: slot} = free[i];
    Object.assign(free[i], clone(track), {id: slot, name: `${track.name || 'Track'} ${pass + 1}`.slice(0, 64),
      events: track.events.filter(mine), controls: (track.controls || []).filter(mine)});
    track.events = track.events.filter(event => !mine(event));
    track.controls = (track.controls || []).filter(event => !mine(event));
  });
  return free.slice(0, away.length).map(t => t.id);
}
export function extractLine(song, pattern, id, which) {
  const track = trackOf(pattern, id);
  const picked = chordsOf(song, track).filter(c => c.length > 1).map(c => which === 'lowest' ? c.at(-1) : c[0]);
  if (!picked.length) throw Error('This track has no chords: no two notes share a position.');
  const target = pattern.tracks.find(slotIsFree);
  if (!target) throw Error('There is no empty track to put the line in.');
  const ids = new Set(picked.map(n => n.id));
  newLine(track, target, picked, which === 'lowest' ? 'low' : 'high');
  track.events = track.events.filter(n => !ids.has(n.id));
  return {track: target.id, count: picked.length};
}
// The highest voice stays; each lower one gets a track of its own.
export function extractAllLines(song, pattern, id) {
  const track = trackOf(pattern, id), chords = chordsOf(song, track);
  const voices = Math.max(0, ...chords.map(c => c.length));
  if (voices < 2) throw Error('This track has no chords: no two notes share a position.');
  const free = pattern.tracks.filter(slotIsFree);
  if (free.length < voices - 1) throw Error(`The chords have ${voices} voices, but only ${free.length} empty track${free.length === 1 ? ' is' : 's are'} left.`);
  for (let v = 1; v < voices; v += 1) newLine(track, free[v - 1], chords.map(c => c[v]).filter(Boolean), String(v + 1));
  track.events = chords.map(c => c[0]);
  return free.slice(0, voices - 1).map(t => t.id);
}

// ---- notes on the clipboard -----------------------------------------------
// Whole bars from the first event's bar to the last one's, so that pasting after
// the original keeps every event on its beat.
export function clipSpan(song, events) {
  const bar = barTicks(song), ticks = events.map(e => e.tick);
  return (Math.floor(Math.max(...ticks) / bar) - Math.floor(Math.min(...ticks) / bar) + 1) * bar;
}
export function pasteEvents(track, events, shift) {
  if (!track.controls) track.controls = [];
  return events.map(event => {
    const copy = {...fresh(event), tick: event.tick + shift};
    (copy.pitch === undefined ? track.controls : track.events).push(copy);
    return copy.id;
  });
}
