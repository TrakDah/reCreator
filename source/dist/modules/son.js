// Reading Creator/Notator .SON files.
//
// The decoding was reverse engineered from a single song, so it carries its own
// warnings: anything the file does not match is reported rather than guessed at.
// Nothing here writes to a project; sonToSong builds a fresh one and inspectSon
// says what was understood and what was not.

import {toHex} from './sysex.js';
import {controlName, trackHasEvents, COMPRESS_STEPS} from './model.js';
import {isLaneKey, layHyperSets} from './hyper.js';

const PPQ = 192;
const ORIGIN = 7680;
const POINTER_TABLE = 0x440;
// A block that can grow sits before these tables, so they are found from the
// pointer to it. In a song where it has its usual size, the pattern names are
// at 0x21be and the names for ports E and F at 0x25a6.
const FRONT_BLOCK_POINTER = 0x41c;
const FRONT_BLOCK_USUAL = 0x2092;
const PATTERN_NAMES_AFTER = 0x12c;
const UNITOR_NAMES_AFTER = 0x514;
// The notepad: sixteen lines of sixty-four characters, filled out with spaces.
const NOTEPAD_AFTER = 0xe84;
const NOTEPAD_LINES = 16;
const NOTEPAD_WIDTH = 64;
// Hyper Edit: eight sets of sixteen instruments. An instrument is sixteen bytes: the
// status with a channel nobody has to heed, the first data byte, the grid, HHAT, the
// delay, the length of new notes, and eight characters of name.
const HYPER_AFTER = 0x1e7c;
const HYPER_SETS = 8;
const HYPER_LANES = 16;
const HYPER_KINDS = {9: 'note', 10: 'keypressure', 11: 'control', 12: 'program', 13: 'pressure', 14: 'bend'};
const HYPER_GRIDS = [192, 128, 96, 64, 48, 32, 24, 16, 12, 8];
// A name of four characters for each of the 128 keys.
const KEY_NAMES_AFTER = 0xc84;
// Channel names are nine bytes each: eight characters and a zero. The first is
// the word "original", then A1 to A16, B1 to B16 and so on.
const CHANNEL_NAMES = 0x64;
const CHANNEL_NAME_SIZE = 9;
const PATTERN_NAMES = FRONT_BLOCK_USUAL + PATTERN_NAMES_AFTER;
const ARRANGE_POINTER = 0x40c;
const TEMPO = 0x3f0;
const MIN_TRACK_POINTER = 0x1d40;
const MAX_PATTERNS = 100;
const TRACKS_PER_PATTERN = 16;

const CP437_HIGH =
  '\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5' +
  '\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192' +
  '\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb' +
  '\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510' +
  '\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567' +
  '\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580' +
  '\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229' +
  '\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0';

// ---------------------------------------------------------------- primitives

const u16 = (d, o) => (d[o] << 8) | d[o + 1];
const u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;
const signed = (v) => (v < 128 ? v : v - 256);

// The Atari's own characters below the space: names used its arrows.
const ATARI_LOW = {1: '\u2191', 2: '\u2193', 3: '\u2192', 4: '\u2190', 8: '\u2713'};
function label(bytes) {
  let out = '';
  for (const b of bytes) {
    if (b === 0) break;
    if (b < 32) { out += ATARI_LOW[b] || ''; continue; }
    out += b < 128 ? String.fromCharCode(b) : CP437_HIGH[b - 128];
  }
  return out.trim();
}

function readHyperSets(data, at) {
  const sets = [];
  for (let set = 0; set < HYPER_SETS; set += 1) {
    const lanes = [];
    for (let i = 0; i < HYPER_LANES; i += 1) {
      const r = data.subarray(at + (set * HYPER_LANES + i) * 16, at + (set * HYPER_LANES + i + 1) * 16);
      if (r.length < 16 || r[1] > 127 || r[3] > 1 || r.subarray(8).some(b => b === 0)) return [];   // not the sets after all
      const kind = HYPER_KINDS[r[0] >> 4];
      const key = ['note', 'keypressure', 'control'].includes(kind) ? `${kind}:${r[1]}` : kind;
      const name = label(r.subarray(8));
      // One that was never given a name was never set up.
      if (!kind || !name || name === 'Name' || !isLaneKey(key) || lanes.some(l => l.key === key)) continue;
      const lane = {key, name};
      if (HYPER_GRIDS[r[2]]) lane.grid = HYPER_GRIDS[r[2]];
      if (kind === 'note' && u16(r, 6)) lane.length = u16(r, 6);
      if (r[3]) lane.tied = true;
      lanes.push(lane);
    }
    // HHAT marks every member of a group. Here a lane is joined to the one below it.
    lanes.forEach((lane, i) => { if (!lanes[i + 1]?.tied) delete lane.tied; });
    if (lanes.length) sets.push({number: set + 1, lanes});
  }
  return sets;
}
// Only the names somebody has written. The rest say the note, or Off.
function readKeyNames(data, at) {
  const names = {};
  for (let key = 0; key < 128; key += 1) {
    const bytes = data.subarray(at + key * 4, at + key * 4 + 4);
    if (bytes.length < 4 || bytes.includes(0)) return {};
    const name = label(bytes);
    if (name && name !== 'Off' && !/^[A-G]#?-?\d$/.test(name)) names[key] = name;
  }
  return names;
}
function readNotepad(data, at) {
  const bytes = data.subarray(at, at + NOTEPAD_LINES * NOTEPAD_WIDTH);
  if (bytes.length < NOTEPAD_LINES * NOTEPAD_WIDTH || bytes.includes(0)) return '';   // not a notepad after all
  const lines = Array.from({length: NOTEPAD_LINES}, (_, i) =>
    Array.from(bytes.subarray(i * NOTEPAD_WIDTH, (i + 1) * NOTEPAD_WIDTH),
      b => b < 32 ? ATARI_LOW[b] || ' ' : b < 128 ? String.fromCharCode(b) : CP437_HIGH[b - 128]).join('').trimEnd());
  return lines.join('\n').trimEnd();
}

function matchesBoundary(d, o) {
  if (o + 4 > d.length) return false;
  const a = d[o], b = d[o + 1], c = d[o + 2], e = d[o + 3];
  return (a === 0x7f && b === 0xff && c === 0xff && e === 0xff) ||
         (a === 0x00 && b === 0x0f && c === 0xff && e === 0xff);
}

const storedTick = (d, o) => (((d[o + 1] & 15) << 16) | u16(d, o + 2));

class Warnings {
  constructor() { this.items = []; }
  add(severity, area, message) {
    const key = severity + '|' + area + '|' + message;
    const seen = this.items.find((w) => w.key === key);
    if (seen) { seen.count += 1; return; }
    this.items.push({ key, severity, area, message, count: 1 });
  }
  get worst() {
    if (this.items.some((w) => w.severity === 'severe')) return 'severe';
    if (this.items.length) return 'caution';
    return 'clean';
  }
}

// -------------------------------------------------------------------- reader

function readTrack(data, pointer, warn) {
  if (pointer < MIN_TRACK_POINTER || pointer + 44 > data.length) return null;
  const header = data.subarray(pointer, pointer + 22);
  const name = data.subarray(pointer + 22, pointer + 30);
  const records = [];
  let pos = pointer + 44;
  let closed = false;
  while (pos + 4 <= data.length) {
    if (matchesBoundary(data, pos)) { closed = true; break; }
    if (pos + 6 > data.length) break;
    const raw = data.subarray(pos, pos + 6);
    records.push({
      offset: pos,
      raw: Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join(''),
      continuation: Boolean(raw[0] & 128),
      kind: raw[1] & 240,
      tick: storedTick(data, pos) - ORIGIN,
      data1: raw[0] & 127,
      value: raw[4] >> 1,
      original_channel: raw[5] & 15,
    });
    pos += 6;
  }
  if (!closed) {
    warn.add('severe', 'track data',
      'A track ran to the end of the file without a terminator. Its events may be truncated or invented.');
  }
  const code = header[3];
  const loopBeats = u16(header, 18);
  const ghost = u16(header, 20);
  if (header[8])
    warn.add('caution', 'track settings', 'A track has a setting that is not understood yet. It was left off.');
  const markers = records
    .filter((r) => !r.continuation && r.kind === 0x40 && (parseInt(r.raw.slice(10, 12), 16) & 15) === 0)
    .map((r) => r.tick);
  if (loopBeats && !(markers.length === 1 && markers[0] === loopBeats * PPQ)) {
    warn.add('severe', 'loop length',
      'A track header claims a loop length its own loop marker disagrees with. Repeats of that track are unreliable.');
  }
  return {
    pointer,
    end_offset: pos,
    name: label(name),
    name_raw: Array.from(name, (b) => b.toString(16).padStart(2, '0')).join(''),
    header_raw: Array.from(header, (b) => b.toString(16).padStart(2, '0')).join(''),
    port: code >> 5,
    channel_override: (code & 31) ? (code & 31) - 1 : null,
    transpose: signed(header[5]),
    velocity_offset: signed(header[6]),
    // Counted from 1:1 in the steps of the COMPRESS list, to either side.
    compress_steps: signed(header[7]),
    // LOWEST and HIGHEST. Left empty they are 0.
    lowest: header[9] || null,
    highest: header[10] || null,
    // In 1/768, later when positive.
    delay: (u16(header, 16) << 16) >> 16,
    hidden: header[0] === 1,
    // Tracks are numbered on from pattern 0, with sixteen to a pattern and one pattern
    // to spare, so that 0 can mean that the track is no ghost.
    ghost_of: ghost ? { pattern: (ghost >> 4) - 1, track: (ghost & 15) + 1 } : null,
    quantize_code_unverified: header[4],
    loop_beats: loopBeats,
    records,
  };
}

// The factory names say only which box would add the port, so they are not names.
const PLACEHOLDER = /^\*\s*(ExPort|UNIT\.[EF])$/i;
function readChannelNames(data, unitorNames) {
  const names = {};
  const read = (at, port, count) => {
    const entries = [];
    for (let i = 0; i < count; i += 1) {
      const from = at + i * CHANNEL_NAME_SIZE;
      if (data[from + 8] !== 0) return;          // not a table of names after all
      entries.push(label(data.subarray(from, from + 8)).replace(/\s+/g, ' '));
    }
    entries.forEach((name, i) => {
      if (/[\p{L}\p{N}]/u.test(name) && !PLACEHOLDER.test(name))
        names[`${portLetter(port + (i >> 4))}:${i & 15}`] = name;
    });
  };
  read(CHANNEL_NAMES + CHANNEL_NAME_SIZE, 0, 64);
  if (unitorNames + 32 * CHANNEL_NAME_SIZE <= data.length) read(unitorNames, 4, 32);
  return names;
}

function readSong(bytes, filename) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const warn = new Warnings();
  if (data.length < PATTERN_NAMES + 800) {
    throw new Error('This file is too small to be a Notator song. It is ' + data.length +
      ' bytes; the layout needs at least ' + (PATTERN_NAMES + 800) + '.');
  }
  const magic = (data[0] << 8) | data[1];
  if (magic !== 0x3b9e) {
    warn.add('severe', 'file identity',
      'The first two bytes are 0x' + magic.toString(16).padStart(4, '0') +
      ', not the 0x3b9e seen in the reference song. This is probably a different Notator version, and every offset below is a guess.');
  }

  const front = u32(data, FRONT_BLOCK_POINTER);
  const frontBlock = front >= MIN_TRACK_POINTER && front + UNITOR_NAMES_AFTER < data.length ? front : FRONT_BLOCK_USUAL;
  const patternNames = frontBlock + PATTERN_NAMES_AFTER;

  const patterns = [];
  const cache = new Map();
  let badPointers = 0;
  for (let p = 0; p < MAX_PATTERNS; p += 1) {
    const tracks = [];
    for (let t = 0; t < TRACKS_PER_PATTERN; t += 1) {
      const at = POINTER_TABLE + p * 64 + t * 4;
      if (at + 4 > data.length) break;
      const pointer = u32(data, at);
      if (!cache.has(pointer)) cache.set(pointer, readTrack(data, pointer, warn));
      const source = cache.get(pointer);
      if (source === null) { if (pointer !== 0) badPointers += 1; continue; }
      if (source.records.length || source.ghost_of) tracks.push(Object.assign({}, source, { number: t + 1 }));
    }
    if (tracks.length) {
      patterns.push({
        number: p,
        name: label(data.subarray(patternNames + p * 8, patternNames + p * 8 + 8)),
        tracks,
      });
    }
  }
  if (badPointers) {
    warn.add('severe', 'pattern table',
      badPointers + ' track pointer(s) fell outside the file. Those tracks were dropped; the pattern table may sit at a different offset in this version.');
  }
  if (!patterns.length) {
    throw new Error('No readable patterns were found. The pattern pointer table is not at 0x440 in this file, so nothing can be decoded from it yet.');
  }

  const arrangement = [];
  let stop = null;
  const arrangePointer = u32(data, ARRANGE_POINTER);
  if (arrangePointer < MIN_TRACK_POINTER || arrangePointer + 44 > data.length) {
    warn.add('severe', 'arrangement',
      'The arrangement pointer at 0x40c does not land inside the file. No arrangement was read; only patterns can be exported.');
  } else {
    let pos = arrangePointer + 44;
    while (pos + 24 <= data.length && !matchesBoundary(data, pos)) {
      const raw = data.subarray(pos, pos + 24);
      if ((raw[1] & 240) !== 0x30 || raw[5] > 3) {
        warn.add('severe', 'arrangement',
          'An arrangement record at offset 0x' + pos.toString(16) +
          ' has an unexpected shape. Reading stopped there, so the arrangement is incomplete.');
        break;
      }
      if (!(raw[6] & 128) || !(raw[12] & 128) || !(raw[18] & 128)) {
        warn.add('caution', 'arrangement',
          'An arrangement record is missing its continuation markers. Its mute bits are especially doubtful.');
      }
      const pattern = raw[0];
      const tick = storedTick(data, pos) - ORIGIN;
      if (pattern === 0 && stop === null) stop = tick;
      arrangement.push({
        index: arrangement.length,
        offset: pos,
        raw: Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join(''),
        pattern,
        pattern_name: label(data.subarray(patternNames + pattern * 8, patternNames + pattern * 8 + 8)),
        chain: 'ABCD'[raw[5]],
        tick,
        bar_assuming_4_4: 1 + tick / 768,
        // UPBEAT/CUT: the record's position is the changeover, and this says where
        // in the pattern that is. Taken off, the downbeat lands on a bar line.
        own_name: label(raw.subarray(12, 20).map(b => b & 127)).replace(/[\s:]+$/, ''),
        source_offset_assumed: (u16(raw, 8) | ((raw[7] & 15) << 16)) - ORIGIN,
        unresolved_fields: { byte6: raw[6], byte7: raw[7], word10_11: u16(raw, 10) },
        enabled_tracks: null,
      });
      pos += 24;
    }
  }

  if (stop === null && arrangement.length) {
    const last = Math.max(...arrangement.map((e) => e.tick));
    stop = last + 768;
    warn.add('severe', 'song end',
      'No explicit stop marker was found. The song end was assumed to be one bar after the last arrangement entry, which is a guess.');
  }

  // BPM in ten-thousandths. The 120 near the start of the file is the same in every song.
  const bpm = u32(data, TEMPO) / 10000;
  if (bpm < 20 || bpm > 400) {
    warn.add('caution', 'tempo',
      'The stored tempo reads as ' + bpm + ' BPM, which is outside the plausible range. Exports use 120 BPM instead.');
  }

  const severe = warn.items.filter((w) => w.severity === 'severe').length;
  let confidence = 'high';
  if (magic !== 0x3b9e) confidence = 'doubtful';
  else if (severe) confidence = 'partial';

  return {
    format_profile: 'CYBER.SON research profile v0.2 (best-effort)',
    status: 'INCOMPLETE: arrangement mute bit packing is unverified',
    confidence,
    source_name: filename || 'unknown.SON',
    size_bytes: data.length,
    bpm_header: bpm,
    bpm_used: (bpm < 20 || bpm > 400) ? 120 : bpm,
    ppq_assumed: PPQ,
    ticks_per_bar_header: u16(data, 0x22),
    stored_tick_origin_assumed: ORIGIN,
    stop_tick: stop,
    channel_names: readChannelNames(data, frontBlock + UNITOR_NAMES_AFTER),
    hyper_sets: readHyperSets(data, frontBlock + HYPER_AFTER),
    key_names: readKeyNames(data, frontBlock + KEY_NAMES_AFTER),
    notepad: readNotepad(data, frontBlock + NOTEPAD_AFTER),
    patterns,
    arrangement,
    warnings: warn.items.map(({ severity, area, message, count }) => ({ severity, area, message, count })),
    limitations: [
      'No verified decoding of all sixteen arrangement mute bits.',
      'Track groove is not decoded.',
      'MIDI conversion uses stored timestamps; channel, transpose and velocity offset are inferred.',
      'Source offsets and note releases at chain transitions need comparison with original playback.',
      'Original hardware sounds and sampler contents are not present as audio.',
    ],
  };
}

// --------------------------------------------------------------- SMF writing

function trackEvents(track, warn) {
  const events = [];
  for (const record of track.records) {
    if (record.continuation) continue;
    let kind = record.kind;
    const rawByte5 = parseInt(record.raw.slice(10, 12), 16);
    if (kind === 0x40 && (rawByte5 & 15) === 0) continue;
    let channel = track.channel_override;
    if (channel === null) channel = record.original_channel;
    if (!(channel >= 0 && channel < 16)) {
      if (warn) warn.add('severe', 'channels', 'A track produced an out-of-range MIDI channel. Those events were dropped.');
      continue;
    }
    if (kind !== 0x80 && kind !== 0x90 && kind !== 0xb0) {
      if (warn && kind !== 0xf0 && !CONTROL_KINDS[kind]) {
        warn.add('caution', 'event types',
          'Event type 0x' + kind.toString(16) + ' is not understood and was left out of the MIDI. Nothing was guessed in its place.');
      }
      continue;
    }
    const first = record.data1;
    let second = record.value;
    if (kind === 0x80 || kind === 0x90) {
      // TRANSPOSE and VELOCITY belong to the track. The notes stay as they were stored,
      // so that a ghost, which has settings of its own, hears them that way too.
      if (kind === 0x80 || second === 0) { kind = 0x80; second = 0; }
    }
    events.push([record.tick, [kind | channel, first, second]]);
  }
  return events.map((e, i) => [e[0], e[1], i]).sort((a, b) => (a[0] - b[0]) || (a[2] - b[2]))
    .map(([t, m]) => [t, m]);
}

const MUTE_FORMULA = 'b[10]&127 << 8 | b[11]&127 | (b[6]&1) << 7 | (b[6]&2) << 14';

function muteWord(raw) {
  return ((raw[10] & 127) << 8) | (raw[11] & 127) | ((raw[6] & 1) << 7) | ((raw[6] & 2) << 14);
}

function selectionMap(song, applyHypothesis) {
  const available = new Map(song.patterns.map((p) => [p.number, p.tracks.map((t) => t.number)]));
  const entries = song.arrangement.map((row) => {
    const tracks = available.get(row.pattern) || [];
    const entry = Object.assign({}, row, { available_tracks: tracks });
    entry.enabled_tracks = tracks.length ? null : [];
    if (applyHypothesis) {
      const raw = Uint8Array.from(row.raw.match(/../g).map((h) => parseInt(h, 16)));
      const mute = muteWord(raw);
      entry.candidate_mute_word = mute.toString(16).padStart(4, '0');
      entry.enabled_tracks = tracks.filter((t) => !(mute & (1 << (t - 1))));
    }
    return entry;
  });
  const map = {
    source_name: song.source_name,
    instructions: 'Fill enabled_tracks with confirmed track numbers for each occurrence. null means UNKNOWN, [] means all muted.',
    entries,
  };
  if (applyHypothesis) {
    map.verification_status = 'INFERRED_NOT_CONFIRMED';
    map.hypothesis = {
      formula: MUTE_FORMULA,
      meaning: 'Hypothesis only: bit 0..15 corresponds to tracks 1..16; 1 means muted.',
      evidence: 'Internal musical consistency on the reference song only. No original-playback comparison.',
    };
  }
  return map;
}

function channelPlan(song, selections) {
  const patterns = new Map(song.patterns.map((p) => [p.number, p]));
  const selected = new Map(selections.entries.map((e) => [e.index, e]));
  const pairs = new Set();
  for (const row of song.arrangement) {
    if (row.tick >= song.stop_tick) continue;
    const enabled = (selected.get(row.index) || {}).enabled_tracks || [];
    for (const track of (patterns.get(row.pattern) || { tracks: [] }).tracks) {
      if (!enabled.includes(track.number)) continue;
      for (const [, msg] of trackEvents(track, null)) pairs.add(track.port * 16 + (msg[0] & 15));
    }
  }
  if (!pairs.size || pairs.size > 16) return null;
  const order = Array.from(pairs).sort((a, b) => a - b);
  // Channel 10 is the General MIDI drum channel. Put the most percussive
  // port/channel there so a plain MIDI player picks sensible sounds.
  if (order.length > 9) {
    const score = new Map(order.map((k) => [k, 0]));
    const DRUMMY = /(drum|snare|hihat|hi-?hat|\bhh\b|kick|\bbd\b|\bsd\b|cymb|tom|clap|perc|rythm|rhythm|hat)/i;
    for (const row of song.arrangement) {
      if (row.tick >= song.stop_tick) continue;
      const enabled = (selected.get(row.index) || {}).enabled_tracks || [];
      for (const track of (patterns.get(row.pattern) || { tracks: [] }).tracks) {
        if (!enabled.includes(track.number) || !DRUMMY.test(track.name)) continue;
        for (const [, msg] of trackEvents(track, null)) {
          const k = track.port * 16 + (msg[0] & 15);
          if (score.has(k)) score.set(k, score.get(k) + 1);
        }
      }
    }
    let best = null;
    for (const [k, v] of score) if (v > 0 && (best === null || v > score.get(best))) best = k;
    if (best !== null) {
      const at = order.indexOf(best);
      if (at !== 9) { const tmp = order[9]; order[9] = best; order[at] = tmp; }
    }
  }
  const plan = new Map();
  order.forEach((key, i) => plan.set(key, i));
  return plan;
}

function buildArrangement(song, selections, warn, options) {
  const opts = options || {};
  const plan = opts.remapChannels ? channelPlan(song, selections) : null;
  if (opts.remapChannels && !plan) {
    warn.add('caution', 'channels',
      'This song needs more than 16 port/channel combinations, so they cannot all be given their own MIDI channel. Original channels were kept and some tracks will share one.');
  }
  const remap = (msg, port) => {
    if (!plan) return msg;
    const to = plan.get(port * 16 + (msg[0] & 15));
    return to === undefined ? msg : [(msg[0] & 240) | to, msg[1], msg[2]];
  };
  const selected = new Map(selections.entries.map((e) => [e.index, e]));
  const patterns = new Map(song.patterns.map((p) => [p.number, p]));
  const rows = song.arrangement.filter((e) => e.tick < song.stop_tick);
  if (!rows.length) throw new Error('There is no arrangement to render in this file. Export the patterns instead.');
  for (const row of rows) {
    const supplied = selected.get(row.index);
    if (!supplied || supplied.raw !== row.raw) throw new Error('Selection entry ' + row.index + ' is missing or does not match this file.');
    if (!Array.isArray(supplied.enabled_tracks)) throw new Error('Entry ' + row.index + ' has no decided mute selection, so no arrangement was written.');
  }
  const start = Math.min(0, ...rows.map((e) => e.tick));
  const placed = new Map();
  const markers = [];
  rows.forEach((row, index) => {
    let end = song.stop_tick;
    for (let j = index + 1; j < rows.length; j += 1) {
      if (rows[j].chain === row.chain) { end = rows[j].tick; break; }
    }
    const duration = end - row.tick;
    const enabled = selected.get(row.index).enabled_tracks;
    markers.push([row.tick - start,
      'Atari bar ' + (+row.bar_assuming_4_4.toFixed(4)) + ': chain ' + row.chain + ' P' + row.pattern +
      ' ' + row.pattern_name + ' tracks ' + (enabled.join(',') || 'none')]);
    if (duration <= 0) {
      warn.add('caution', 'arrangement',
        'An arrangement entry has zero or negative length and was skipped. Two entries may share a position on one chain.');
      return;
    }
    for (const track of (patterns.get(row.pattern) || { tracks: [] }).tracks) {
      if (!enabled.includes(track.number)) continue;
      const key = row.chain + '|' + row.pattern + '|' + track.number;
      let route = routeName(track);
      if (plan) {
        const chans = Array.from(new Set(trackEvents(track, null)
          .map(([, m]) => plan.get(track.port * 16 + (m[0] & 15)))
          .filter((c) => c !== undefined))).sort((a, b) => a - b);
        if (chans.length) route += ' as ch ' + chans.map((c) => c + 1).join('/');
      }
      const name = 'Arr ' + row.chain + ' P' + String(row.pattern).padStart(2, '0') +
        ' T' + String(track.number).padStart(2, '0') + ' ' + track.name + ' [' + route + ']';
      if (!placed.has(key)) placed.set(key, [name, track.port, []]);
      for (const [t, msg] of placeTrack(track, row.source_offset_assumed, duration, warn)) {
        placed.get(key)[2].push([t + row.tick - start, remap(msg, track.port)]);
      }
    }
  });
  const built = { tracks: Array.from(placed.values()), markers, endTick: song.stop_tick - start, plan };
  const notes = [];
  if (plan) {
    notes.push('Channels were reassigned so each Notator port/channel pair gets its own MIDI channel.');
    Array.from(plan.entries()).sort((a, b) => a[1] - b[1]).forEach(([pair, ch]) => {
      notes.push('ch ' + String(ch + 1).padStart(2) + '  was  MIDI ' +
        String.fromCharCode(65 + Math.floor(pair / 16)) + ((pair % 16) + 1));
    });
  } else {
    notes.push('Original Notator channels kept. Tracks on different ports may share a MIDI channel.');
  }
  built.notes = notes;
  return built;
}

function portLetter(p) { return String.fromCharCode(65 + p); }

/* Three ways to fit a multi-port Notator song into Standard MIDI Files:
   'fold'   one file, ports folded into one 16-channel space (only when they fit)
   'single' one file, original channels kept, ports marked with FF 21 meta events
   'split'  one file per Notator port, each a plain 16-channel file            */
function renderArrangementFiles(song, selections, warn, options) {
  const opts = options || {};
  const ports = new Set();
  for (const p of song.patterns) for (const tr of p.tracks) ports.add(tr.port);
  const plan = channelPlan(song, selections);
  let strategy = opts.strategy || (plan ? 'fold' : (ports.size > 1 ? 'split' : 'single'));
  if (strategy === 'fold' && !plan) {
    strategy = 'split';
    warn.add('caution', 'channels',
      'This song uses more than 16 port and channel combinations, so they cannot share one 16-channel file. One file per Notator port was written instead.');
  }
  const built = buildArrangement(song, selections, warn, { remapChannels: strategy === 'fold' });
  const base = (opts.base || 'song');
  if (strategy !== 'split') {
    if (strategy === 'single' && ports.size > 1) {
      built.notes = ['Original Notator channels kept, one track per source track.',
        'Ports are marked with FF 21 port meta events, which many players ignore.',
        'If instruments collide, use the one-file-per-port export instead.'];
    }
    return [{ name: base + '_arrangement.mid',
      bytes: writeMidi('Arrangement with Notator Arrange mutes applied', built.tracks,
        song.bpm_used, built.endTick, built.markers, built.notes) }];
  }
  const files = [];
  for (const port of Array.from(ports).sort((a, b) => a - b)) {
    const mine = built.tracks.filter((tr) => tr[1] === port);
    if (!mine.length) continue;
    files.push({
      name: base + '_arrangement_MIDI-' + portLetter(port) + '.mid',
      bytes: writeMidi('Arrangement, Notator port ' + portLetter(port), mine, song.bpm_used,
        built.endTick, built.markers,
        ['Only the tracks Notator sent to port ' + portLetter(port) + ' are in this file.',
         'Original channel numbers are kept, so load each port file onto its own instrument set.']),
    });
  }
  return files;
}

function muteEvidence(song) {
  const avail = new Map(song.patterns.map((p) => [p.number, p.tracks.map((t) => t.number)]));
  const map = selectionMap(song, true);
  const rows = map.entries.filter((e) => (avail.get(e.pattern) || []).length > 0);
  const result = {
    rows: rows.length, all_on: 0, none_on: 0, variant_selectors: [], varying: [], verdict: 'inconclusive',
  };
  if (!rows.length) return result;
  const byPattern = new Map();
  for (const e of rows) {
    const a = avail.get(e.pattern);
    const n = e.enabled_tracks.length;
    if (n === a.length) result.all_on += 1;
    if (n === 0) result.none_on += 1;
    if (!byPattern.has(e.pattern)) byPattern.set(e.pattern, { available: a.length, counts: [], combos: new Set() });
    const rec = byPattern.get(e.pattern);
    rec.counts.push(n);
    rec.combos.add(e.enabled_tracks.join(','));
  }
  const named = new Map(song.patterns.map((p) => [p.number, p.name]));
  for (const [number, rec] of byPattern) {
    const label = 'P' + String(number).padStart(2, '0') + ' ' + (named.get(number) || '');
    if (rec.available >= 3 && rec.counts.length >= 3 && rec.counts.every((c) => c === 1)) {
      result.variant_selectors.push({ pattern: label, of: rec.available, occurrences: rec.counts.length });
    }
    if (rec.counts.length >= 2 && rec.combos.size >= 2) {
      result.varying.push({ pattern: label, occurrences: rec.counts.length, combinations: rec.combos.size });
    }
  }
  const allOnRatio = result.all_on / rows.length;
  if (allOnRatio > 0.95) result.verdict = 'suspect';
  else if (result.variant_selectors.length || result.varying.length >= 2) result.verdict = 'corroborated';
  else if (allOnRatio < 0.9) result.verdict = 'plausible';
  return result;
}

/* What actually sounds on each Notator port/channel, so a person can decide
   which sources may share a MIDI channel when there are more than sixteen. */
function channelUsage(song, selections, warn) {
  const built = buildArrangement(song, selections, warn, { remapChannels: false });
  const map = new Map();
  for (const [name, port, events] of built.tracks) {
    const clean = name.replace(/^Arr \S+ P\d+ T\d+ /, '').replace(/ \[.*$/, '').trim();
    const active = new Map();
    for (const [tick, msg] of events) {
      const kind = msg[0] & 240, ch = msg[0] & 15, key = port * 16 + ch;
      if (!map.has(key)) map.set(key, { port, channel: ch, notes: 0, tracks: new Set(), spans: [] });
      const rec = map.get(key);
      if (kind === 0x90 && msg[2]) { rec.notes += 1; rec.tracks.add(clean); active.set(msg[1], tick); }
      else if (kind === 0x80 && active.has(msg[1])) {
        rec.spans.push([active.get(msg[1]), tick]); active.delete(msg[1]);
      }
    }
  }
  return Array.from(map.entries()).sort((a, b) => a[0] - b[0]).map(function (e) {
    const v = e[1];
    v.spans.sort((a, b) => a[0] - b[0]);
    return { key: e[0], port: v.port, channel: v.channel, label: portLetter(v.port) + (v.channel + 1),
      notes: v.notes, tracks: Array.from(v.tracks), spans: v.spans };
  });
}

function usageOverlaps(a, b) {
  let i = 0, j = 0;
  while (i < a.spans.length && j < b.spans.length) {
    const x = a.spans[i], y = b.spans[j];
    if (x[1] > y[0] && y[1] > x[0]) return true;
    if (x[1] <= y[1]) i += 1; else j += 1;
  }
  return false;
}

function renderWithAssignment(song, selections, warn, assignment, base) {
  const built = buildArrangement(song, selections, warn, { remapChannels: false });
  const tracks = built.tracks.map(function (tr) {
    const [name, port, events] = tr;
    const moved = events.map(function (e) {
      const to = assignment[port * 16 + (e[1][0] & 15)];
      return to === undefined ? e : [e[0], [(e[1][0] & 240) | to, e[1][1], e[1][2]]];
    });
    const chans = Array.from(new Set(moved.map((e) => (e[1][0] & 15)))).sort((a, b) => a - b);
    return [name.replace(/\]$/, '') + ' as ch ' + chans.map((c) => c + 1).join('/') + ']', port, moved];
  });
  const notes = ['Channels were assigned by hand for this export.'];
  Object.keys(assignment).map(Number).sort((a, b) => assignment[a] - assignment[b]).forEach(function (k) {
    notes.push('ch ' + String(assignment[k] + 1).padStart(2) + '  was  MIDI ' + portLetter(Math.floor(k / 16)) + ((k % 16) + 1));
  });
  return [{ name: (base || 'song') + '_arrangement.mid',
    bytes: writeMidi('Arrangement with Notator Arrange mutes applied', tracks,
      song.bpm_used, built.endTick, built.markers, notes) }];
}

// ---- adapting to the reCreator model --------------------------------------
const PORTS = 'ABCDEF';

function pairNotes(track, warn) {
  const notes = [];
  const open = new Map();
  let index = 0;
  const events = trackEvents(track, warn);
  let last = 0;
  for (const [tick] of events) last = Math.max(last, tick);
  // A note left open at the end of the track is not dropped: the original
  // released it at the loop point, so it is closed there instead.
  const close = track.loop_beats ? track.loop_beats * PPQ : last + 1;
  const add = (pitch, on, off) => notes.push({
    id: `son-${track.pointer}-${index += 1}`, pitch,
    tick: on.tick, length: Math.max(1, off - on.tick), velocity: on.velocity});
  for (const [tick, message] of events) {
    const kind = message[0] & 240;
    // One pitch can be struck again before it is released, so each pitch holds
    // a queue rather than a single note; keying by pitch alone loses the first.
    if (kind === 0x90 && message[2]) {
      if (!open.has(message[1])) open.set(message[1], []);
      open.get(message[1]).push({tick, velocity: message[2]});
    } else if (kind === 0x80 && open.get(message[1])?.length) {
      add(message[1], open.get(message[1]).shift(), tick);
    }
  }
  for (const [pitch, queue] of open)
    for (const on of queue) add(pitch, on, Math.max(close, on.tick + 1));
  return notes;
}

const CONTROL_KINDS = {0xa0: 'keypressure', 0xb0: 'control', 0xc0: 'program', 0xd0: 'pressure', 0xe0: 'bend'};
// The first row holds the manufacturer and the device number, and the rows after it six
// bytes each. Their top bits say how many bytes of the row count and which row is last.
function readSysexAt(records, index) {
  const first = records[index], data = [first.data1, first.value & 127];
  for (let i = index + 1; records[i]?.continuation; i += 1) {
    const row = records[i].raw.match(/../g).map(x => parseInt(x, 16));
    const count = (row[1] >> 7) << 2 | (row[4] >> 7) << 1 | row[5] >> 7;
    data.push(...row.slice(0, count).map(x => x & 127));
    if (row[3] & 128) return toHex(data);
  }
  return null;
}
function readControls(track, channel, warn) {
  const controls = [];
  track.records.forEach((record, index) => {
    if (record.kind === 0xf0 && !record.continuation) {
      const data = readSysexAt(track.records, index);
      if (data) controls.push({id: `son-${track.pointer}-c${index}`, tick: Math.max(0, record.tick), type: 'sysex', data});
      else warn?.add('caution', 'system exclusive', 'A SysEx message has no end and was left out.');
      return;
    }
    const type = CONTROL_KINDS[record.kind];
    if (record.continuation || !type) return;
    const event = {id: `son-${track.pointer}-c${index}`, tick: Math.max(0, record.tick), type,
      data1: record.data1, data2: record.value & 127};
    // A track set to "original" sends each event on the channel it was played on.
    if (track.channel_override === null && record.original_channel !== channel) event.channel = record.original_channel;
    controls.push(event);
  });
  return controls;
}

function channelOf(track) {
  if (track.channel_override !== null) return track.channel_override;
  const counts = new Map();
  for (const record of track.records)
    if (!record.continuation) counts.set(record.original_channel, (counts.get(record.original_channel) || 0) + 1);
  let best = 0, most = -1;
  for (const [channel, count] of counts) if (count > most) { best = channel; most = count; }
  return best;
}

function emptyTrack(id) {
  return {id, name: '', instrument: 'piano', channel: 0, port: 'A', transpose: 0,
    velocityOffset: 0, compress: 1, quantize: 1, groove: null, loop: 0,
    delay: 0, lowest: null, highest: null, hidden: false, events: [], controls: []};
}

// The header holds QUANTIZE as a place in the list from 1/4 to 1/96, and 10 for none.
// The stored notes have been moved already, so the value is only taken over where it
// leaves every note alone. A 0 stands on tracks that are plainly not in quarters.
const QUANTIZE_CODES = [1, 128, 96, 64, 48, 32, 24, 16, 12, 8];
function readQuantize(from, events) {
  const step = QUANTIZE_CODES[from.quantize_code_unverified] || 1;
  return events.length && events.every(n => n.tick % step === 0) ? step : 1;
}

const ghostSourceOf = (decoded, {pattern, track}) =>
  decoded.patterns.find(p => p.number === pattern)?.tracks.find(t => t.number === track && t.records.length && !t.ghost_of);
// The same list that COMPRESS shows on screen, from -1:4 by way of 1:1 to fix.
const COMPRESS_FROM = COMPRESS_STEPS.findIndex(x => x.scale === 1);
const readCompress = steps => COMPRESS_STEPS[COMPRESS_FROM + steps]?.scale ?? 1;

export function sonToSong(decoded, warn) {
  const barTicks = decoded.ticks_per_bar_header || 768;
  const song = {
    title: (decoded.source_name || 'song').replace(/\.[sb]on$/i, ''),
    bpm: decoded.bpm_used, beatsPerBar: Math.max(1, Math.round(barTicks / PPQ)), beatUnit: 4,
    quantizeMode: 'musical2', capture: {range: 24, strength: 100},
    channelSounds: {}, patterns: [], arrangement: [],
    // The built-in synth has no kit on these channels, so it goes by track name.
    drumsByName: true,
    // Names from the file stay marked until the channel is mapped in the studio.
    studio: {labels: {...decoded.channel_names}, outputs: {},
      imported: Object.fromEntries(Object.keys(decoded.channel_names || {}).map(key => [key, true]))},
  };
  if (decoded.notepad) song.notes = decoded.notepad;
  const wanted = new Set(decoded.arrangement.map(row => row.pattern));
  for (const source of decoded.patterns) wanted.add(source.number);
  for (const number of Array.from(wanted).sort((a, b) => a - b)) {
    const source = decoded.patterns.find(p => p.number === number);
    const tracks = [];
    for (let id = 1; id <= 16; id += 1) {
      const from = source && source.tracks.find(t => t.number === id);
      const track = emptyTrack(id);
      if (from) {
        track.name = from.name;
        track.port = PORTS[from.port] || 'A';
        track.channel = channelOf(from);
        track.transpose = from.transpose;
        track.velocityOffset = from.velocity_offset;
        track.loop = Math.round((from.loop_beats || 0) * PPQ / beatTicksOf(song));
        track.events = pairNotes(from, warn);
        track.controls = readControls(from, track.channel, warn);
        track.quantize = readQuantize(from, track.events);
        track.compress = readCompress(from.compress_steps);
        track.lowest = from.lowest;track.highest = from.highest;
        track.delay = from.delay;track.hidden = from.hidden;
        const ghost = from.ghost_of && ghostSourceOf(decoded, from.ghost_of);
        if (ghost) {
          track.ghostOf = {patternId: `p${from.ghost_of.pattern}`, trackId: from.ghost_of.track};
          if (from.channel_override === null) track.channel = channelOf(ghost);
        } else if (from.ghost_of) warn?.add('caution', 'ghost tracks', 'A ghost track points at a track that is empty. It was left empty too.');
      }
      if (!trackHasEvents(track) && !track.ghostOf) track.name = '';
      tracks.push(track);
    }
    song.patterns.push({id: `p${number}`, number,
      name: source ? source.name : (number === 0 ? 'STOP' : ''),
      defaultMuted: [], tracks});
  }
  layHyperSets(song, decoded.hyper_sets, decoded.key_names);
  const selections = selectionMap(decoded, true);
  const byIndex = new Map(selections.entries.map(e => [e.index, e]));
  for (const row of decoded.arrangement) {
    const pattern = song.patterns.find(p => p.number === row.pattern);
    if (!pattern) continue;
    const enabled = byIndex.get(row.index)?.enabled_tracks || [];
    const muted = [];
    for (let id = 1; id <= 16; id += 1) if (!enabled.includes(id)) muted.push(id);
    const offset = row.source_offset_assumed;
    const entry = {id: `a${row.index}`, chain: row.chain, patternId: pattern.id, start: row.tick - offset, muted};
    if (offset) entry.offset = offset;
    if (row.own_name && row.own_name !== 'pattern' && row.own_name !== pattern.name) entry.name = row.own_name;
    song.arrangement.push(entry);
  }
  const earliest = Math.min(0, ...song.arrangement.map(e => e.start));
  return {song, preRoll: earliest};
}

const beatTicksOf = song => PPQ * 4 / (song.beatUnit || 4);


// The original addressed several MIDI outputs, each a separate synth. Ports and
// channels are kept as they were; this plan is for playing such a song on one
// synth of sixteen channels, on request. Simply folding the ports
// together would collide them -- three ports using channel 1 would become one
// sound. Instead each port/channel pair is given a channel of its own, which
// fits whenever a song uses sixteen pairs or fewer.
const DRUMMY = /(drum|snare|hihat|hi-?hat|\bhh\b|kick|\bbd\b|\bsd\b|cymb|tom|clap|perc|rythm|rhythm|hat)/i;

export function planPorts(song) {
  const pairs = new Map();                       // "A:0" -> {port, channel, drumWeight}
  for (const pattern of song.patterns)
    for (const track of pattern.tracks) {
      if (!track.events.length && !track.ghostOf) continue;
      const key = `${track.port}:${track.channel}`;
      if (!pairs.has(key)) pairs.set(key, {port: track.port, channel: track.channel, drums: 0});
      if (DRUMMY.test(track.name || '')) pairs.get(key).drums += track.events.length;
    }
  const order = Array.from(pairs.keys()).sort();
  if (!order.length || order.length > 16) return {fits: false, pairs: order.length, map: null};
  // Channel 10 is the General MIDI drum channel: put the most percussive pair
  // there so a plain synth picks drum sounds for the drums.
  if (order.length > 9) {
    let best = null;
    for (const key of order) {
      const pair = pairs.get(key);
      if (pair.drums > 0 && (!best || pair.drums > pairs.get(best).drums)) best = key;
    }
    if (best) {
      const at = order.indexOf(best);
      if (at !== 9) { const held = order[9]; order[9] = best; order[at] = held; }
    }
  }
  const map = new Map();
  order.forEach((key, index) => map.set(key, index));
  return {fits: true, pairs: order.length, map,
    legend: order.map((key, index) => ({from: key.replace(':', ''), to: index + 1,
      fromLabel: `${pairs.get(key).port}${pairs.get(key).channel + 1}`}))};
}

export function applyPortPlan(song, plan) {
  if (!plan.fits) return song;
  // The names and their marks follow the channels to their new numbers.
  const {labels = {}, imported = {}} = song.studio || {};
  const moved = {labels: {}, imported: {}};
  for (const [from, to] of plan.map) {
    if (labels[from]) moved.labels[`A:${to}`] = labels[from];
    if (imported[from]) moved.imported[`A:${to}`] = true;
  }
  if (song.studio) Object.assign(song.studio, moved);
  if (song.lanes) song.lanes = Object.fromEntries(Object.entries(song.lanes).filter(([from]) => plan.map.has(from)).map(([from, x]) => [`A:${plan.map.get(from)}`, x]));
  for (const pattern of song.patterns)
    for (const track of pattern.tracks) {
      // Events with a channel of their own follow that channel to its new number.
      track.controls = (track.controls || []).flatMap(event => {
        if (event.channel === undefined) return [event];
        const own = plan.map.get(`${track.port}:${event.channel}`);
        return own === undefined ? [] : [{...event, channel: own}];
      });
      const to = plan.map.get(`${track.port}:${track.channel}`);
      if (to === undefined) { track.controls = track.controls.filter(event => event.channel !== undefined || event.type === 'sysex'); track.port = 'A'; continue; }
      track.channel = to;
      track.port = 'A';
    }
  return song;
}

// What came along besides the notes, counted by name for the import report.
function countControls(song) {
  const counts = new Map();
  for (const pattern of song.patterns) for (const track of pattern.tracks)
    for (const event of track.controls) {
      const name = controlName(event).replace(/^(?!SysEx)./, x => x.toLowerCase()).replace(/, centre$/, '');
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  return Array.from(counts, ([name, count]) => ({name, count})).sort((a, b) => b.count - a.count);
}

function countSettings(song) {
  const tracks = song.patterns.flatMap(p => p.tracks), count = test => tracks.filter(test).length;
  return {ghosts: count(t => t.ghostOf), hidden: count(t => t.hidden),
    settings: [['TRANSPOSE', t => t.transpose], ['VELOCITY', t => t.velocityOffset], ['COMPRESS', t => t.compress !== 1],
      ['DELAY', t => t.delay], ['LOWEST/HIGHEST', t => t.lowest !== null || t.highest !== null]]
      .map(([name, test]) => ({name, count: count(test)})).filter(x => x.count)};
}

// Rows of a kind nobody has described, track by track, so that the user knows where to
// listen. Tempo changes, mutes and score symbols recorded on the Atari would be among them.
function unreadEvents(decoded) {
  const known = row => row.continuation || [0x80, 0x90, 0xf0].includes(row.kind) || CONTROL_KINDS[row.kind] ||
    row.kind === 0x40 && (parseInt(row.raw.slice(10, 12), 16) & 15) === 0;   // the end of the track
  return decoded.patterns.flatMap(p => p.tracks.map(t => ({pattern: p.number, track: t.number, count: t.records.filter(row => !known(row)).length})))
    .filter(x => x.count);
}
// What the decoder understood, and what it could not.
export function inspectSon(bytes, name) {
  const warn = new Warnings();
  const decoded = readSong(bytes, name);
  const {song, preRoll} = sonToSong(decoded, warn);
  const plan = planPorts(song);
  const notes = song.patterns.reduce((sum, p) =>
    sum + p.tracks.reduce((n, t) => n + t.events.length, 0), 0);
  const ports = new Set();
  for (const p of song.patterns) for (const t of p.tracks) if (t.events.length) ports.add(t.port);
  const chains = new Set(song.arrangement.map(e => e.chain));
  const evidence = muteEvidence(decoded);
  const others = countControls(song);
  const stop = song.patterns.find(p => p.number === 0);
  return {
    decoded, song,
    report: {
      name, confidence: decoded.confidence,
      patterns: song.patterns.length,
      tracks: song.patterns.reduce((n, p) => n + p.tracks.filter(t => t.events.length).length, 0),
      otherEvents: others, otherTotal: others.reduce((sum, o) => sum + o.count, 0),
      notes, entries: song.arrangement.length,
      chains: Array.from(chains).sort(),
      ports: Array.from(ports).sort(),
      preRollBars: preRoll ? Math.abs(preRoll) / (song.beatsPerBar * PPQ) : 0,
      portPlan: plan,
      channelNames: Object.keys(song.studio.labels).length, notepad: Boolean(song.notes),
      stopMarker: Boolean(stop && song.arrangement.some(e => e.patternId === stop.id)),
      mutes: evidence,
      warnings: warn.items.concat(decoded.warnings).map(({severity, area, message, count}) => ({severity, area, message, count})),
      ...countSettings(song),
      unread: unreadEvents(decoded),
      // What the format profile never resolved, so it arrives neutral. QUANTIZE comes over
      // where the notes lie on it; the rest of its codes are unknown.
      unmapped: ['GROOVE'],
    },
  };
}
