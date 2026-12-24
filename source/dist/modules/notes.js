import {materialiseGhost,ghostSource,trackOf,followedTrack,accentTrack,clearTiming,hasLaneGrooves,trackAccents,homeOf,PPQ,barTicks,resolvedEvents,quantizeEvents,captureSettings,trackTimed,trackLoopBeats,trackDelay,trackCompress,trackLowest,trackHighest,inZone,compressVelocity} from './model.js';

// Chapter 19 of the manual: functions that change the stored notes themselves.
// Each works on the notes in `ids`, or on the whole track without it, and returns
// how many notes it changed.

const chosen = (track, ids) => ids ? track.events.filter(n => ids.has(n.id)) : track.events;

// ---- lengths ----------------------------------------------------------------
// The original can also round a short note to no length at all. A note of no
// length is not played, so ROUND never goes below one step.
const LENGTHS = {
  fixed: (length, value) => value,
  shortest: (length, value) => Math.max(length, value),
  longest: (length, value) => Math.min(length, value),
  round: (length, value) => Math.max(1, Math.round(length / value)) * value,
  longer: (length, value) => length + value,
  shorter: (length, value) => Math.max(1, length - value),
};
export function changeLengths(track, ids, how, value) {
  let count = 0;
  for (const note of chosen(track, ids)) {
    const length = LENGTHS[how](note.length, value);
    if (length !== note.length) { note.length = length; count += 1; }
  }
  return count;
}

// Notes at one position are a chord. QUANTIZE counts: what matters is where a
// note is heard, not where it was played.
function steps(song, track, ids) {
  const heard = new Map(resolvedEvents(song, track).map(n => [n.id, n.tick]));
  const at = new Map();
  for (const note of chosen(track, ids)) {
    const tick = heard.get(note.id) ?? note.tick;
    if (!at.has(tick)) at.set(tick, []);
    at.get(tick).push(note);
  }
  const rows = [...at].sort((a, b) => a[0] - b[0]).map(([tick, notes]) => ({tick, notes}));
  rows.forEach((row, i) => { row.next = rows[i + 1]?.tick ?? null; });
  return rows;
}
// Three of the quantize modes keep the Note Off where it was played, so there the
// length counts from the played position instead of the heard one.
const offStays = (song, track) => trackTimed(song, track) && ['on', 'all', 'onoff'].includes(song.quantizeMode);
const reach = (stays, note, row) => Math.max(1, row.next - (stays ? note.tick : row.tick));

export function forceLegato(song, track, ids) {
  let count = 0;
  const stays = offStays(song, track);
  for (const row of steps(song, track, ids)) if (row.next !== null) for (const note of row.notes) {
    const length = reach(stays, note, row);
    if (length !== note.length) { note.length = length; count += 1; }
  }
  return count;
}
// No note lasts into the next one. Chords stay, unless `single` asks for one note
// at a time, and then the highest is kept.
export function removeOverlaps(song, track, ids, single = false) {
  const gone = new Set(), shortened = new Set(), stays = offStays(song, track);
  for (const row of steps(song, track, ids)) {
    if (single) for (const note of row.notes.sort((a, b) => b.pitch - a.pitch).slice(1)) gone.add(note.id);
    if (row.next !== null) for (const note of row.notes) {
      const most = reach(stays, note, row);
      if (note.length > most && !gone.has(note.id)) { note.length = most; shortened.add(note.id); }
    }
  }
  track.events = track.events.filter(n => !gone.has(n.id));
  return gone.size + shortened.size;
}

// ---- cleaning up --------------------------------------------------------------
export function deleteShort(track, ids, below) {
  const gone = new Set(chosen(track, ids).filter(n => n.length < below).map(n => n.id));
  track.events = track.events.filter(n => !gone.has(n.id));
  return gone.size;
}
// The same pitch at the same position, as when a part is played twice in CYCLE.
// The loudest is kept. Other events have to be the same in every value.
export function deleteDuplicates(song, track, ids) {
  const gone = new Set(), seen = new Set();
  for (const row of steps(song, track, ids))
    for (const note of row.notes.sort((a, b) => b.velocity - a.velocity || b.length - a.length)) {
      const key = `${row.tick}/${note.pitch}`;
      if (seen.has(key)) gone.add(note.id); else seen.add(key);
    }
  for (const event of track.controls || []) {
    if (ids && !ids.has(event.id)) continue;
    const key = [event.tick, event.type, event.data ?? event.data1, event.data2, event.channel ?? ''].join('/');
    if (seen.has(key)) gone.add(event.id); else seen.add(key);
  }
  track.events = track.events.filter(n => !gone.has(n.id));
  track.controls = (track.controls || []).filter(e => !gone.has(e.id));
  return gone.size;
}

// ---- track settings into the notes ----------------------------------------------
// VEL goes on by itself afterwards, unless `accents` writes it in as well.
export function fixQuantize(song, track, accents = false) {
  const before = new Map(track.events.map(n => [n.id, n]));
  const vel = accents ? false : trackAccents(track) || false;
  const events = resolvedEvents(song, vel ? {...track, accents: false} : track, homeOf(song, track)).map(n => ({...n}));
  track.events = events;
  clearTiming(track);
  track.accents = vel;
  return events.filter(n => n.tick !== before.get(n.id).tick || n.length !== before.get(n.id).length).length;
}
// Every note is moved by chance, at most `most` ticks either way. QUANTIZE would
// pull the notes straight back, so it is written into them first.
export function humanize(song, track, ids, most, end, random = Math.random) {
  if (trackTimed(song, track)) fixQuantize(song, track);
  let count = 0;
  for (const note of chosen(track, ids)) {
    const tick = Math.max(0, Math.min(end - 1, note.tick + Math.round((random() * 2 - 1) * most)));
    if (tick !== note.tick) { note.tick = tick; count += 1; }
  }
  return count;
}
// NORMALIZE, 6-27: the settings go into the notes and back to neutral, and the track
// sounds the same. LOOP, QUANTIZE and GROOVE stay, as on the Atari. So does whatever
// would sound different from inside the notes: DELAY where QUANTIZE or GROOVE would pull
// the notes back or LOOP cut them off, and the velocity settings where VEL has its say
// before them. A track that others follow keeps both, for they go by its notes.
const SETTINGS = {
  DELAY: t => trackDelay(t) !== 0, TRANSPOSE: t => Boolean(t.transpose),
  LOWEST: t => trackLowest(t) !== null, HIGHEST: t => trackHighest(t) !== null,
  COMPRESS: t => trackCompress(t) !== 1, VELOCITY: t => Boolean(t.velocityOffset),
};
function staysPut(song, track) {
  const led = homeOf(song, track)?.tracks.some(t => t !== track && [followedTrack(t), accentTrack(t)].includes(track.id));
  return [...(led || trackTimed(song, track) || trackLoopBeats(track) ? ['DELAY'] : []), ...(led || trackAccents(track) ? ['COMPRESS', 'VELOCITY'] : [])];
}
export function normalizable(song, track) {
  const stays = staysPut(song, track);
  return Object.keys(SETTINGS).filter(name => SETTINGS[name](track) && !stays.includes(name));
}
export function normalize(song, track) {
  const doing = normalizable(song, track), delay = doing.includes('DELAY') ? trackDelay(track) : 0, before = track.events.length;
  const loud = doing.includes('COMPRESS') || doing.includes('VELOCITY'), up = track.transpose || 0;
  // What an early track plays before 1 1 1 1 cannot be stored there.
  if ([...track.events, ...(track.controls || [])].some(e => e.tick >= 0 && e.tick + delay < 0))
    throw Error('DELAY starts some notes before 1 1 1 1, where they cannot be stored. Set DELAY to 0 first.');
  track.events = track.events.filter(n => inZone(track, n.pitch)).map(n => ({...n, tick: n.tick + delay,
    pitch: Math.max(0, Math.min(127, n.pitch + up)),
    velocity: loud ? compressVelocity(n.velocity, trackCompress(track), track.velocityOffset || 0) : n.velocity}));
  track.controls = (track.controls || []).map(c => ({...c, tick: c.tick + delay}));
  // The groove of a single drum goes with its note.
  if (up && track.laneGrooves) track.laneGrooves = Object.fromEntries(Object.entries(track.laneGrooves).map(([pitch, id]) => [Number(pitch) + up, id]).filter(([pitch]) => pitch >= 0 && pitch <= 127));
  Object.assign(track, {transpose: 0, lowest: null, highest: null});
  if (loud) Object.assign(track, {compress: 1, velocityOffset: 0});
  if (delay) track.delay = 0;
  return before - track.events.length;
}

// FIX, 6-31: QUANTIZE and GROOVE go into the notes. VEL goes on by itself after that, and
// is written in where it is the only one there is.
export function fixTracks(song, pattern, ids) {
  const left = new Set(ids.map(id => trackOf(pattern, id)));
  while (left.size) {
    // Those that follow another go before it, while it still stands where it stood.
    const next = [...left].find(t => ![...left].some(x => x !== t && [followedTrack(x), accentTrack(x)].includes(t.id))) || [...left][0];
    left.delete(next);
    fixQuantize(song, next, !trackTimed(song, next));
  }
}
// QUANTIZE or GROOVE for a part of a track, 6-29. The notes are moved for good, and those
// around them are written down as they are heard now, so nothing moves them again.
export function quantizeInside(song, track, left, right, step) {
  const heard = new Map(resolvedEvents(song, track, homeOf(song, track)).map(n => [n.id, n]));
  const inside = track.events.filter(n => heard.get(n.id).tick >= left && heard.get(n.id).tick < right);
  const mode = song.quantizeMode || 'musical2';
  const placed = new Map(quantizeEvents(inside, {step, mode, ...captureSettings(song, mode)}).map(n => [n.id, n]));
  const accents = track.accents;
  let count = 0;
  track.events = track.events.map(n => {
    const now = heard.get(n.id), to = placed.get(n.id) || now;
    if (placed.has(n.id) && (to.tick !== now.tick || to.length !== now.length)) count += 1;
    return {...n, tick: to.tick, length: to.length};
  });
  clearTiming(track);
  track.accents = accents === true ? false : accents;
  return count;
}
export const playedByGhost = (song, track) => song.patterns.some(p => p.tracks.some(x => x.ghostOf && ghostSource(song, x) === track));

// Note values to choose from, as {label: ticks}.
export const noteValues = song => ({'1/32': PPQ / 8, '1/16': PPQ / 4, '1/8': PPQ / 2, '1/4': PPQ, '1/2': PPQ * 2, '1 bar': barTicks(song)});
