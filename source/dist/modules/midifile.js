import {PPQ,PORTS,DRUM_CHANNEL,uid,channelKey,ensurePattern,patternOf,trackOf,trackHasEvents,setChannelProgram,setSignature} from './model.js';
import {cleanBpm} from './tempo.js';
import {toHex,isSysexData,isHousekeeping} from './sysex.js';

// Reads a Standard MIDI File, format 0 or 1, and lays it out in a pattern: chapter 28,
// section 6. Each channel of each track in the file becomes a track of its own.
const plain = bytes => {
  let text;
  try { text = new TextDecoder('utf-8', {fatal: true}).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
  return text.replace(/[\u0000-\u001f]+/g, ' ').trim();
};
const KINDS = {0xa0: 'keypressure', 0xb0: 'control', 0xc0: 'program', 0xd0: 'pressure', 0xe0: 'bend'};
const BROKEN = 'The MIDI file is damaged.';

export function readMidiFile(input) {
  // A .RMI is the same file inside a wrapper, so the header is looked for.
  const data = input instanceof Uint8Array ? input : new Uint8Array(input);
  let pos = 0;
  const word = (at, size) => { let n = 0; for (let i = 0; i < size; i += 1) n = n * 256 + (data[at + i] ?? 0); return n; };
  const tag = at => String.fromCharCode(...data.subarray(at, at + 4));
  while (pos < 64 && tag(pos) !== 'MThd') pos += 1;
  if (tag(pos) !== 'MThd') throw Error('This is not a MIDI file.');
  const format = word(pos + 8, 2), division = word(pos + 12, 2);
  if (format === 2) throw Error('This MIDI file holds loose patterns (format 2), which cannot be read.');
  if (!division || division & 0x8000) throw Error('This MIDI file counts in film frames, not in beats, and cannot be read.');
  const scale = tick => Math.round(tick * PPQ / division);
  const file = {title: '', tempos: [], beatsPerBar: null, beatUnit: null, tracks: []};
  let left = 0;
  pos += 8 + word(pos + 4, 4);
  for (let number = 0; pos + 8 <= data.length; number += 1) {
    const kind = tag(pos), end = Math.min(data.length, pos + 8 + word(pos + 4, 4));
    pos += 8;
    if (kind === 'MTrk') left += readTrack(number, end);
    pos = end;
  }
  function readTrack(number, end) {
    const parts = new Map(), sounding = new Map(), system = [];
    let tick = 0, status = 0, name = '', port = 0, skipped = 0;
    const byte = () => { if (pos >= end) throw Error(BROKEN); return data[pos++]; };
    const length = () => { let n = 0; for (let i = 0; i < 4; i += 1) { const b = byte(); n = n * 128 + (b & 127); if (b < 128) return n; } throw Error(BROKEN); };
    const part = channel => {
      const key = `${port}/${channel}`;
      if (!parts.has(key)) parts.set(key, {port: PORTS[port] || 'A', channel, events: [], controls: []});
      return parts.get(key);
    };
    const close = note => { note.length = Math.max(1, scale(tick) - note.tick); };
    while (pos < end) {
      tick += length();
      let first = byte();
      if (first === 0xff) {
        const type = byte(), size = length(), value = data.subarray(pos, pos += size);
        if (pos > end) throw Error(BROKEN);
        if (type === 0x2f) break;
        if (type === 3 && !name) name = plain(value);
        else if (type === 0x21 && size) port = value[0];
        else if (type === 0x51 && size === 3) {
          const micros = value[0] * 65536 + value[1] * 256 + value[2];
          if (micros) file.tempos.push({tick: scale(tick), bpm: cleanBpm(60000000 / micros)});
        } else if (type === 0x58 && size >= 2 && file.beatsPerBar === null) { file.beatsPerBar = value[0]; file.beatUnit = 2 ** value[1]; }
        continue;
      }
      if (first === 0xf0 || first === 0xf7) {
        const size = length(), value = data.subarray(pos, pos += size), hex = toHex(value.subarray(0, -1));
        if (pos > end) throw Error(BROKEN);
        if (first === 0xf0 && value.at(-1) === 0xf7 && isSysexData(hex) && !isHousekeeping(hex)) system.push({id: uid('event'), tick: scale(tick), type: 'sysex', data: hex});
        else skipped += 1;
        continue;
      }
      if (first >= 0xf0) throw Error(BROKEN);
      if (first & 0x80) { status = first; first = byte(); }
      if (!status) throw Error(BROKEN);
      const high = status & 0xf0, channel = status & 15, second = high === 0xc0 || high === 0xd0 ? 0 : byte();
      const data1 = first & 127, data2 = second & 127, key = `${port}/${channel}/${data1}`;
      if (high === 0x90 && data2) {
        const note = {id: uid('note'), pitch: data1, tick: scale(tick), length: 1, velocity: data2};
        part(channel).events.push(note);
        sounding.set(key, [...(sounding.get(key) || []), note]);
      } else if (high === 0x80 || high === 0x90) {
        const note = sounding.get(key)?.shift();
        if (note) close(note);
      } else if (high !== 0xb0 || data1 < 120)   // all notes off and other modes are not music
        part(channel).controls.push({id: uid('event'), tick: scale(tick), type: KINDS[high], data1, data2});
    }
    for (const notes of sounding.values()) notes.forEach(close);
    // It has no channel, so it goes with the first part of its track.
    if (system.length) { const home = parts.values().next().value || part(0); home.controls = [...home.controls, ...system].sort((a, b) => a.tick - b.tick); }
    if (!number && format === 1 && !parts.size) file.title = name;
    for (const found of parts.values()) file.tracks.push({name, ...found});
    return skipped;
  }
  // Of several at one place the last one counts.
  file.tempos = [...new Map(file.tempos.map(t => [t.tick, t])).values()].sort((a, b) => a.tick - b.tick);
  // Several channels in one track of the file: the name alone would not tell them apart.
  const shared = file.tracks.filter(t => file.tracks.some(x => x !== t && x.name === t.name));
  for (const track of shared) track.name = `${track.name || 'Channel'} ${track.channel + 1}`;
  file.skipped = left;
  if (!file.tracks.some(t => t.events.length || t.controls.length)) throw Error('There are no notes in this MIDI file.');
  return file;
}

const isFree = track => !track.name && !trackHasEvents(track) && !track.ghostOf;
const spread = (pattern, from) => pattern.tracks.filter(isFree).sort((a, b) => (a.id < from) - (b.id < from) || a.id - b.id);

// Puts the tracks into the free slots of the pattern, from track `from` on. If they do
// not fit there, they get the first empty pattern. One track alone plays on the channel
// of its slot, which is set up already. A song without notes takes the tempo too.
export function placeMidi(song, patternId, from, file, fallback = 'MIDI') {
  const blank = !song.patterns.some(p => p.tracks.some(trackHasEvents)), wanted = file.tracks.slice(0, 16);
  const used = new Set(song.patterns.flatMap(p => p.tracks).filter(trackHasEvents).map(t => channelKey(t.port || 'A', t.channel)));
  let pattern = patternOf(song, patternId), slots = pattern.number ? spread(pattern, from) : [];
  const chosen = trackOf(pattern, from), ready = wanted.length === 1 && pattern.number && chosen && !trackHasEvents(chosen) && !chosen.ghostOf;
  if (ready) slots = [chosen];   // it may have a name already
  // Otherwise not a bass line among the drums, if there is another place.
  else if (wanted.length === 1) { const drums = t => (t.channel === DRUM_CHANNEL) !== (wanted[0].channel === DRUM_CHANNEL); slots.sort((a, b) => drums(a) - drums(b)); }
  if (slots.length < wanted.length) {
    const arranged = new Set(song.arrangement.map(e => e.patternId));
    let number = 1;
    for (; number <= 99; number += 1) {
      const p = song.patterns.find(x => x.number === number);
      if (!p || !arranged.has(p.id) && p.tracks.every(isFree)) break;
    }
    if (number > 99) throw Error('There is no empty pattern left for the MIDI file.');
    pattern = ensurePattern(song, number); slots = spread(pattern, 1);
    if (!pattern.name) pattern.name = (file.title || fallback).slice(0, 24);
  }
  wanted.forEach((source, i) => {
    const track = slots[i];
    if (wanted.length > 1) { track.port = source.port; track.channel = source.channel; }
    if (!track.name) track.name = (source.name || fallback).slice(0, 24);
    track.events = source.events;
    // The program before the first note is the choice of a sound. It goes to the built-in
    // synth and to General MIDI ports, but never into the music: a synth with sounds of
    // its own would change its patch.
    const start = Math.min(...source.events.map(n => n.tick), Infinity), key = channelKey(track.port || 'A', track.channel);
    const sound = source.controls.filter(c => c.type === 'program' && c.tick <= start && start < Infinity);
    track.controls = source.controls.filter(c => !sound.includes(c));
    if (sound.length && !used.has(key) && wanted.length > 1) setChannelProgram(song, track.port || 'A', track.channel, sound.at(-1).data1);
  });
  const bpm = file.tempos[0]?.tick === 0 ? file.tempos[0].bpm : file.tempos.length ? 120 : null;
  if (blank) {
    if (bpm) song.bpm = bpm;
    const changes = file.tempos.filter(t => t.tick > 0);
    if (changes.length) song.tempos = changes; else delete song.tempos;
    if (file.beatsPerBar) try { setSignature(song, file.beatsPerBar, file.beatUnit); } catch { /* one that is not known here: 4/4 stays */ }
  }
  return {pattern, tracks: slots.slice(0, wanted.length).map(t => t.id), left: file.tracks.length - wanted.length, blank, bpm};
}
