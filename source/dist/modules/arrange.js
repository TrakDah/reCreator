import {uid,clone,CHAINS,barTicks,patternOf,trackOf,entryPoint,entryFrom,entryOffset,orderedChain,nextInChain,effectiveEnd,songStop,ensurePattern,trackHasEvents,compile} from './model.js';
import {insertTempoTime,cutTempoTime,repeatTempoTime} from './tempo.js';
import {MOST_EVENTS} from './copy.js';

// Chapter 20 of the manual: working on the arrangement as a whole.

const isStop = (song, entry) => patternOf(song, entry.patternId)?.number === 0;
const inOrder = song => song.arrangement.slice()
  .sort((a, b) => entryFrom(a) - entryFrom(b) || CHAINS.indexOf(a.chain) - CHAINS.indexOf(b.chain));
// What comes after an entry in the list, whichever chain it is on.
export function followers(song, entry) {
  const all = inOrder(song);
  return all.slice(all.findIndex(e => e.id === entry.id) + 1).filter(e => !isStop(song, e));
}

// ---- one entry ------------------------------------------------------------
const tidy = (entry, key, value) => { if (value) entry[key] = value; else delete entry[key]; };
export const setEntryTranspose = (entry, value) => tidy(entry, 'transpose', value);
// An entry with a length of its own goes on ending where it did.
export function setEntryOffset(entry, value) {
  const end = entryFrom(entry) + (entry.length || 0);
  tidy(entry, 'offset', value);
  if (entry.length) entry.length = Math.max(1, end - entryFrom(entry));
}
export const setEntryName = (song, entry, name) =>
  tidy(entry, 'name', name === patternOf(song, entry.patternId)?.name ? '' : name.trim().slice(0, 24));

// Mutes belong to track numbers, so they only make sense where the same pattern plays.
export function copySetting(song, entry, what, all) {
  const later = followers(song, entry).filter(e => what !== 'mutes' || e.patternId === entry.patternId);
  const targets = all ? later : later.slice(0, 1);
  for (const target of targets) {
    if (what === 'mutes') target.muted = [...entry.muted];
    else if (what === 'transpose') setEntryTranspose(target, entry.transpose || 0);
    else setEntryOffset(target, entryOffset(entry));
  }
  return targets.length;
}
// The same entry on the next chain that has nothing starting there.
export function chainBeside(song, entry) {
  const at = CHAINS.indexOf(entry.chain);
  return [1, 2, 3].map(n => CHAINS[(at + n) % 4])
    .find(chain => !song.arrangement.some(e => e.chain === chain && entryFrom(e) === entryFrom(entry))) || null;
}
export function copyBeside(song, entry) {
  const chain = chainBeside(song, entry);
  if (!chain) throw Error('All four chains have an entry here.');
  const copy = {...clone(entry), id: uid('arr'), chain};
  song.arrangement.push(copy);
  return copy;
}
// Put a copy of an entry on a chain where it is first heard at `at`. What comes in
// there or later on that chain moves back only if there is no room.
export function placeEntry(song, source, chain, at, length) {
  const later = orderedChain(song, chain).filter(e => entryFrom(e) >= at);
  if (later.length && entryFrom(later[0]) < at + length) {
    const push = at + length - entryFrom(later[0]);
    for (const e of later) e.start += push;
  }
  const copy = {...clone(source), id: uid('arr'), chain, start: at - Math.max(0, entryOffset(source))};
  song.arrangement.push(copy);
  return copy;
}
// Move or copy an entry so that it is first heard at `at`. Only this entry moves,
// unless something starts in the same place: that is replaced, or pushed back.
export const startsAt = (song, chain, at, but = null) =>
  song.arrangement.filter(e => e.chain === chain && e.id !== but && entryFrom(e) === at);
export function moveEntry(song, id, chain, at, {copy = false, clash = null, length = 0} = {}) {
  const source = song.arrangement.find(e => e.id === id);
  if (!copy) song.arrangement = song.arrangement.filter(e => e.id !== id);
  if (clash === 'replace') {
    const gone = new Set(startsAt(song, chain, at).map(e => e.id));
    song.arrangement = song.arrangement.filter(e => !gone.has(e.id));
  }
  if (clash === 'push') { const made = placeEntry(song, source, chain, at, length); if (!copy) made.id = id; return made; }
  const entry = {...clone(source), id: copy ? uid('arr') : id, chain, start: at - Math.max(0, entryOffset(source))};
  song.arrangement.push(entry);
  return entry;
}
export function removeAndClose(song, entry) {
  const next = nextInChain(song, entry), gap = next ? entryFrom(next) - entryFrom(entry) : 0;
  const later = orderedChain(song, entry.chain).filter(e => entryPoint(e) > entryPoint(entry));
  song.arrangement = song.arrangement.filter(e => e.id !== entry.id);
  for (const e of later) e.start -= gap;
  return next || null;
}

// ---- the song between two places, on all four chains ----------------------
// A pattern that goes on over a border is carried across it with a CUT, so every
// note on either side still starts where it did. A note held over it stops there.
const resumed = (entry, at, shift) => ({...clone(entry), id: uid('arr'), start: entry.start + shift, offset: at - entry.start,
  ...(entry.length ? {length: entryFrom(entry) + entry.length - at} : {})});
// The entry of a chain that is still sounding when the song reaches `at`.
function soundingAt(song, chain, at) {
  const entry = orderedChain(song, chain).filter(e => entryFrom(e) < at).at(-1);
  if (!entry || isStop(song, entry)) return null;
  return Math.min(effectiveEnd(song, entry), songStop(song)) > at ? entry : null;
}
// Stops what a chain is playing without starting anything.
function silence(song, chain, at) {
  const free = p => p.number > 0 && p.name === 'SILENCE' && !p.tracks.some(t => trackHasEvents(t) || t.ghostOf);
  let pattern = song.patterns.find(free);
  if (!pattern) {
    const number = Array.from({length: 99}, (_, n) => 99 - n).find(n => !song.patterns.some(p => p.number === n));
    if (!number) throw Error('This needs an empty pattern, and all 99 are in use.');
    pattern = ensurePattern(song, number);
    pattern.name = 'SILENCE';
  }
  return {id: uid('arr'), chain, patternId: pattern.id, start: at, muted: []};
}
function checkSpan(song, left, right) {
  if (!(right > left)) throw Error('The right locator must be after the left one.');
  if (left >= songStop(song)) throw Error('The locators are after the end of the song.');
}
const pushFrom = (song, at, span) => { for (const e of song.arrangement) if (entryFrom(e) >= at) e.start += span; };

export function insertTime(song, left, right) {
  checkSpan(song, left, right);
  const span = right - left, added = [];
  for (const chain of CHAINS) {
    const entry = soundingAt(song, chain, left);
    if (entry) added.push(resumed(entry, left, span), silence(song, chain, left));
  }
  pushFrom(song, left, span);
  insertTempoTime(song, left, right);
  song.arrangement.push(...added);
}
export function cutTime(song, left, right) {
  checkSpan(song, left, right);
  const span = right - left, stop = songStop(song), added = [];
  for (const chain of CHAINS) {
    const entry = soundingAt(song, chain, right);
    if (entry) added.push(resumed(entry, right, -span));
    // What began before the cut must not run on where there was nothing after it.
    else if (soundingAt(song, chain, left) && right < stop) added.push(silence(song, chain, left));
  }
  const inside = e => entryFrom(e) >= left && entryFrom(e) < right;
  const ends = song.arrangement.filter(e => isStop(song, e) && inside(e));
  song.arrangement = song.arrangement.filter(e => !inside(e));
  pushFrom(song, right, -span);
  cutTempoTime(song, left, right);
  song.arrangement.push(...added.filter(e => !song.arrangement.some(x => x.chain === e.chain && entryFrom(x) === left)));
  // The song still ends, only sooner.
  if (ends.length) song.arrangement.push({...ends[0], start: left});
}
export function repeatTime(song, left, right) {
  checkSpan(song, left, right);
  if (right > songStop(song)) throw Error('The right locator is after the end of the song.');
  const span = right - left, added = [];
  for (const chain of CHAINS) {
    const before = soundingAt(song, chain, left), after = soundingAt(song, chain, right);
    const again = song.arrangement.filter(e => e.chain === chain && entryFrom(e) >= left && entryFrom(e) < right);
    const place = (e, start) => added.push({...clone(e), id: uid('arr'), start});
    for (const e of again) place(e, e.start + span);
    if (!again.some(e => entryFrom(e) === left)) {
      if (before) added.push(resumed(before, left, span));
      else if (after) added.push(silence(song, chain, right));
    }
    if (after) added.push(resumed(after, right, span));
  }
  pushFrom(song, right, span);
  repeatTempoTime(song, left, right);
  song.arrangement.push(...added);
  return added.length;
}

// ---- a chain as one pattern -----------------------------------------------
// Everything the chain plays, with mutes, loops, quantizing and transposing
// written into the notes. A track number that plays on several channels needs a
// track for each, since a track has one channel.
export function chainToPattern(song, chain, number) {
  const entries = orderedChain(song, chain).filter(e => !isStop(song, e));
  if (!entries.length) throw Error(`Chain ${chain.toLowerCase()} is empty.`);
  const heard = compile({...song, chainMute: {}, arrangement: song.arrangement.filter(e => e.chain === chain || isStop(song, e))});
  const events = [...heard.notes, ...heard.controls];
  if (!events.length) throw Error(`Chain ${chain.toLowerCase()} plays nothing.`);
  if (events.length > MOST_EVENTS) throw Error('That is more than 100,000 events.');
  const bar = barTicks(song), base = Math.floor(Math.min(...entries.map(entryFrom), ...events.map(e => e.tick)) / bar) * bar;
  const sourceOf = e => trackOf(patternOf(song, e.patternId), e.trackId);
  const parts = new Map();
  for (const event of events.sort((a, b) => a.tick - b.tick)) {
    const track = sourceOf(event), key = `${track.id}/${track.port || 'A'}/${track.channel}`;
    if (!parts.has(key)) parts.set(key, {track, events: []});
    parts.get(key).events.push(event);
  }
  if (parts.size > 16) throw Error(`This needs ${parts.size} tracks, because some track numbers change channel along the chain. A pattern has 16.`);
  const taken = new Set(), later = [];
  for (const part of parts.values()) if (taken.has(part.track.id)) later.push(part); else { part.id = part.track.id; taken.add(part.id); }
  for (const part of later) { part.id = Array.from({length: 16}, (_, n) => n + 1).find(n => !taken.has(n)); taken.add(part.id); }
  const pattern = ensurePattern(song, number);
  pattern.name = `CHAIN ${chain}`;
  for (const {id, track, events: own} of parts.values()) {
    const target = trackOf(pattern, id), notes = own.filter(e => e.pitch !== undefined);
    Object.assign(target, {name: track.name, instrument: track.instrument, port: track.port || 'A', channel: track.channel});
    target.events = notes.map(n => ({id: uid('note'), tick: n.tick - base, length: n.length, pitch: n.pitch, velocity: n.velocity}));
    target.controls = own.filter(e => e.pitch === undefined).map(c => ({id: uid('event'), type: c.type, tick: c.tick - base,
      ...(c.type === 'sysex' ? {data: c.data} : {data1: c.data1, data2: c.data2}), ...(c.channel !== track.channel ? {channel: c.channel} : {})}));
  }
  return {pattern, base, moved: later.length};
}
