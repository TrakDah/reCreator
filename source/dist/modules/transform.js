import {PPQ,barTicks,beatTicks,noteName,noteNumber,formatLength,parseLength,uid,trackHasEvents,ghostSource,trackHidden,CONTROL_TYPES,CONTROLLER_NAMES} from './model.js';

// TRANSFORM, chapter 24 of the manual: rules pick the events, and changes are made
// to those that match. A rule set is plain text throughout, exactly as it stands in
// the fields, so that it can be shown, stored and shared as it is:
//   {kind, rules: [{field, is, a, b}], action, changes: [{field, op, a, b, map}], into}

// Everything a kind of event has. A bend, a program and pressure have one value.
const isNote = event => event.pitch !== undefined;
const oneByte = event => event.type === 'program' || event.type === 'pressure';
const READ = {
  pitch: e => e.pitch, velocity: e => e.velocity, length: e => e.length, position: e => e.tick,
  number: e => e.data1, value: e => oneByte(e) ? e.data1 : e.data2,
};
const limit = (n, low, high) => Math.max(low, Math.min(high, Math.round(n)));
const WRITE = {
  pitch: (e, n) => { e.pitch = limit(n, 0, 127); },
  velocity: (e, n) => { e.velocity = limit(n, 1, 127); },
  length: (e, n) => { e.length = limit(n, 1, 1e6); },
  position: (e, n) => { e.tick = limit(n, 0, 1e6); },
  number: (e, n) => { e.data1 = limit(n, 0, 127); },
  // The fine half of a bend belongs to the old value.
  value: (e, n) => { if (oneByte(e)) e.data1 = limit(n, 0, 127); else { e.data2 = limit(n, 0, 127); if (e.type === 'bend') e.data1 = 0; } },
};
export const FIELD_NAMES = {pitch: 'Pitch', velocity: 'Velocity', length: 'Length', position: 'Position', number: 'Number', value: 'Value', beat: 'Beat of the bar'};

// ---- kinds of event -----------------------------------------------------------
// 'note', 'any', 'control' for every controller, 'control:7' for one, 'bend' ...
const kindParts = kind => { const [type, number] = kind.split(':'); return {type, number: number === undefined ? null : Number(number)}; };
export function kindName(kind) {
  const {type, number} = kindParts(kind);
  if (type === 'note') return 'Notes';
  if (type === 'any') return 'Every kind of event';
  if (type === 'control') return number === null ? 'All controllers' : `${CONTROLLER_NAMES[number] || 'Controller'} (${number})`;
  return {bend: 'Pitch bend', program: 'Program change', pressure: 'Channel pressure', keypressure: 'Key pressure', sysex: 'SysEx', mute: 'Mutes'}[type];
}
export const isKind = kind => {
  const {type, number} = kindParts(String(kind));
  return ['note', 'any', 'sysex', 'mute', ...Object.keys(CONTROL_TYPES)].includes(type) && (number === null || type === 'control' && Number.isInteger(number) && number >= 0 && number <= 127);
};
function ofKind(event, kind) {
  const {type, number} = kindParts(kind);
  if (type === 'any') return true;
  if (type === 'note') return isNote(event);
  return event.type === type && (number === null || event.data1 === number);
}
export function kindOf(event) {
  return isNote(event) ? 'note' : event.type === 'control' ? `control:${event.data1}` : event.type;
}
const valuesOf = kind => ({note: ['pitch', 'velocity', 'length'], any: [], sysex: [], mute: [], control: kind === 'control' ? ['number', 'value'] : ['value'],
  keypressure: ['number', 'value']}[kindParts(kind).type] || ['value']);
export const ruleFields = kind => [...valuesOf(kind), 'beat'];
export const changeFields = kind => [...valuesOf(kind), 'position'];

export const TESTS = {is: 'is', not: 'is not', from: 'from \u2026 to', outside: 'outside'};
const OPS = {
  set: ['becomes', ['TO']], add: ['up or down by', ['BY']], multiply: ['times', ['TIMES']],
  fade: ['goes evenly from \u2026 to', ['FROM', 'TO']], swell: ['is scaled from \u2026 to, in %', ['FROM %', 'TO %']],
  random: ['by chance, up or down by at most', ['AT MOST']], mirror: ['mirrored around', ['AROUND']],
  take: ['takes the value of', []], map: ['one by one', []],
};
const OPS_OF = {
  pitch: ['add', 'set', 'map', 'mirror', 'random', 'take'], velocity: ['add', 'multiply', 'set', 'fade', 'swell', 'random', 'mirror', 'take'],
  value: ['add', 'multiply', 'set', 'fade', 'swell', 'random', 'mirror', 'take'], number: ['set', 'add', 'map'],
  length: ['multiply', 'add', 'set', 'random'], position: ['add', 'multiply', 'random'],
};
export const opsFor = (field, kind) => OPS_OF[field].filter(op => op !== 'take' || takeFrom(field, kind).length);
export const opName = op => OPS[op][0];
export const opBoxes = op => OPS[op][1];
export const takeFrom = (field, kind) => valuesOf(kind).filter(f => f !== field && f !== 'length');

// ---- text and numbers -----------------------------------------------------------
const PERCENT = ['swell'], FACTOR = ['multiply'];
const keyed = (field, kind) => field === 'pitch' || field === 'number' && kindParts(kind).type === 'keypressure';
export function readValue(field, kind, op, text) {
  const raw = String(text ?? '').trim().replace(/^\u2212/, '-');
  if (!raw) return null;
  if (FACTOR.includes(op) || PERCENT.includes(op)) {
    const n = Number(raw.replace(',', '.').replace('%', ''));
    return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : null;
  }
  if (field === 'length' || field === 'position') {
    const sign = raw.startsWith('-') ? -1 : 1, body = raw.replace(/^[+-]\s*/, '');
    if (sign < 0 && op !== 'add') return null;
    if (/^0+(\s+0+)?$/.test(body)) return op === 'add' ? 0 : null;
    const n = parseLength(body);
    return n === null ? null : sign * n;
  }
  if (keyed(field, kind) && op !== 'add' && op !== 'random') return /^\d+$/.test(raw) ? (Number(raw) <= 127 ? Number(raw) : null) : noteNumber(raw);
  const n = Number(raw);
  if (!Number.isInteger(n)) return null;
  return op === 'add' ? (Math.abs(n) <= 127 ? n : null) : n >= 0 && n <= (field === 'beat' ? 32 : 127) ? n : null;
}
export function writeValue(field, kind, op, n) {
  if (FACTOR.includes(op) || PERCENT.includes(op)) return String(Math.round(n * 100) / 100);
  if (field === 'length' || field === 'position') return `${n < 0 ? '-' : ''}${formatLength(Math.abs(n))}`;
  return keyed(field, kind) && op !== 'add' && op !== 'random' ? noteName(n) : String(n);
}
export const valueStep = (field, op) => FACTOR.includes(op) ? .1 : PERCENT.includes(op) ? 5 : field === 'length' || field === 'position' ? PPQ / 4 : 1;

// ---- rules ----------------------------------------------------------------------
// A note played a little early belongs to the beat it was meant for.
const EARLY = PPQ / 8;
const beatNumber = (song, tick) => Math.floor((tick + EARLY) % barTicks(song) / beatTicks(song)) + 1;
function test(rule, kind) {
  const name = FIELD_NAMES[rule.field], read = text => readValue(rule.field, kind, rule.is, text);
  if (rule.is === 'is' || rule.is === 'not') {
    // Several values may be given: C1, D1. A length has a space inside, so only commas part them.
    const wanted = String(rule.a ?? '').split(',').map(read);
    if (wanted.includes(null)) throw Error(`${name}: ${hint(rule.field, kind)}`);
    return n => wanted.includes(n) === (rule.is === 'is');
  }
  const ends = [read(rule.a), read(rule.b)];
  if (ends.includes(null)) throw Error(`${name}: ${hint(rule.field, kind)}`);
  const [low, high] = ends.sort((a, b) => a - b);
  return n => (n >= low && n <= high) === (rule.is === 'from');
}
export function hint(field, kind) {
  if (field === 'length' || field === 'position') return 'write sixteenths and ticks, such as 2 0 for an eighth note.';
  return keyed(field, kind) ? 'write a note such as C3, or a number up to 127.' : field === 'beat' ? 'write a beat such as 1 or 4.' : 'write a number from 0 to 127.';
}
// The events of these tracks that the rules let through, in order of time. `others`
// are those of the same kind that they do not.
export function pick(song, spec, places, {ids = null, range = null} = {}) {
  const tests = spec.rules.map(rule => [rule.field, test(rule, spec.kind)]);
  const matched = [], others = [];
  for (const {pattern, track} of places) for (const event of [...track.events, ...(track.controls || [])]) {
    if (ids && !ids.has(event.id) || range && (event.tick < range.left || event.tick >= range.right) || !ofKind(event, spec.kind)) continue;
    const fits = tests.every(([field, fit]) => fit(field === 'beat' ? beatNumber(song, event.tick) : READ[field](event)));
    (fits ? matched : others).push({pattern, track, event});
  }
  const byTime = (a, b) => a.event.tick - b.event.tick;
  return {matched: matched.sort(byTime), others: others.sort(byTime)};
}

// ---- changes ----------------------------------------------------------------------
function changer(change, kind, span, random) {
  const {field, op} = change, name = FIELD_NAMES[field], get = READ[field];
  if (op === 'take') { const from = takeFrom(field, kind).includes(change.a) ? change.a : takeFrom(field, kind)[0]; return (e, was) => READ[from](was); }
  if (op === 'map') {
    const map = new Map();
    for (const [from, text] of Object.entries(change.map || {})) {
      if (!String(text).trim()) continue;
      const to = readValue(field, kind, 'set', text);
      if (to === null) throw Error(`${name}: ${hint(field, kind)}`);
      map.set(Number(from), to);
    }
    return e => map.get(get(e)) ?? get(e);
  }
  const [a, b] = opBoxes(op).map((_, i) => {
    const n = readValue(field, kind, op, i ? change.b : change.a);
    if (n === null) throw Error(`${name}: ${op === 'multiply' ? 'write a number such as 1.5.' : op === 'swell' ? 'write two percentages, such as 100 and 20.'
      : op === 'add' && field !== 'length' && field !== 'position' ? 'write a number such as 12 or -12.' : hint(field, kind)}`);
    return n;
  });
  const along = e => span.end > span.start ? (e.tick - span.start) / (span.end - span.start) : 0;
  return {
    set: () => a, add: e => get(e) + a, mirror: e => 2 * a - get(e),
    // Positions are multiplied from where the range begins, or a part would move away.
    multiply: e => field === 'position' ? span.origin + (get(e) - span.origin) * a : get(e) * a,
    fade: (e, was) => a + (b - a) * along(was), swell: (e, was) => get(e) * (a + (b - a) * along(was)) / 100,
    random: e => get(e) + Math.round((random() * 2 - 1) * a),
  }[op];
}
function converted(event, into) {
  const {type, number} = kindParts(into);
  if (isNote(event) && type === 'note' || event.type === 'sysex' || event.type === 'mute') return event;
  const value = isNote(event) ? event.velocity : READ.value(event);
  const made = {id: event.id, tick: event.tick, type, data1: 0, data2: 0, ...(event.channel === undefined ? {} : {channel: event.channel})};
  if (type === 'control') made.data1 = number ?? 0;
  WRITE.value(made, value);
  return made;
}
export const intoKinds = ['control:7', 'control:10', 'control:1', 'control:11', 'control:64', 'control:74', 'bend', 'pressure', 'program'];
// What each event becomes. Nothing is changed yet, so this also serves the preview.
export function results(spec, matched, {range = null, random = Math.random} = {}) {
  if (!spec.changes.length && !spec.into) throw Error('Add a change, or choose what the events turn into.');
  const ticks = matched.map(m => m.event.tick);
  const span = range ? {start: range.left, end: range.right, origin: range.left} : {start: ticks[0] ?? 0, end: ticks.at(-1) ?? 0, origin: 0};
  const steps = spec.changes.map(change => [WRITE[change.field], changer(change, spec.kind, span, random)]);
  return matched.map(({event}) => {
    const made = {...event};
    for (const [write, next] of steps) write(made, next(made, event));
    return spec.into ? converted(made, spec.into) : made;
  });
}
const same = (a, b) => ['tick', 'pitch', 'velocity', 'length', 'type', 'data1', 'data2'].every(key => a[key] === b[key]);

// Carries it out, and returns how many events were changed, copied or deleted.
export function transform(song, spec, places, options = {}) {
  const {matched, others} = pick(song, spec, places, options), tracks = new Map();
  const about = track => { if (!tracks.has(track)) tracks.set(track, {gone: new Set(), added: [], changed: new Map()}); return tracks.get(track); };
  let count = 0;
  if (spec.action === 'delete' || spec.action === 'keep')
    for (const {track, event} of spec.action === 'keep' ? others : matched) { about(track).gone.add(event.id); count += 1; }
  else results(spec, matched, options).forEach((made, i) => {
    const {track, event} = matched[i], plan = about(track);
    if (same(made, event)) return;
    if (spec.action === 'copy') { made.id = uid(isNote(made) ? 'note' : 'event'); plan.added.push(made); }
    else plan.changed.set(event.id, made);
    count += 1;
  });
  for (const [track, {gone, added, changed}] of tracks) {
    const all = [...track.events, ...(track.controls || [])].filter(e => !gone.has(e.id)).map(e => changed.get(e.id) || e).concat(added);
    all.sort((x, y) => x.tick - y.tick);
    track.events = all.filter(isNote);
    track.controls = all.filter(e => !isNote(e));
  }
  return count;
}

// ---- as it is played --------------------------------------------------------------
// What a rule set does to one event on its way in, or null when it needs to know more
// than that: how long a note will be, where it stands, or what comes after it.
export function liveTransform(spec) {
  const timed = ['length', 'beat', 'position'];
  if (spec.rules.some(r => timed.includes(r.field)) || spec.changes.some(c => timed.includes(c.field) || ['fade', 'swell'].includes(c.op))) return null;
  const through = event => {
    const {matched} = pick(null, spec, [{pattern: null, track: {events: [event], controls: []}}]);
    if (spec.action === 'delete' || spec.action === 'keep') return Boolean(matched.length) === (spec.action === 'keep') || !ofKind(event, spec.kind) ? [event] : [];
    if (!matched.length) return [event];
    return [...(spec.action === 'copy' ? [event] : []), ...results(spec, matched)];
  };
  // One that is not filled in yet does nothing.
  try { through({id: '', tick: 0, length: 1, pitch: 60, velocity: 64}); through({id: '', tick: 0, type: 'control', data1: 1, data2: 1}); } catch { return null; }
  return through;
}

// ---- where ------------------------------------------------------------------------
// The tracks to work on. A ghost has no events of its own, and pattern 00 no music.
export function placesFor(song, scope, pattern, track, {sameChannel = false, skipHidden = false} = {}) {
  if (scope === 'track' || scope === 'selected') return ghostSource(song, track) ? [] : [{pattern, track}];
  const patterns = scope === 'pattern' ? [pattern] : song.patterns.filter(p => p.number !== 0);
  return patterns.flatMap(p => p.tracks.filter(t => trackHasEvents(t) && !ghostSource(song, t) && !(skipHidden && trackHidden(t)) &&
    (!sameChannel || t.channel === track.channel && (t.port || 'A') === (track.port || 'A'))).map(t => ({pattern: p, track: t})));
}

// ---- rule sets to begin with ------------------------------------------------------
export const blank = (kind = 'note') => ({kind, rules: [], action: 'change', changes: [{field: valuesOf(kind).at(kind === 'note' ? 0 : -1) || 'position', op: 'add', a: '', b: ''}], into: ''});
const ready = (name, more) => ({name, spec: {kind: 'note', rules: [], action: 'change', changes: [], into: '', ...more}});
export const READY = [
  ready('Drums to another drum kit', {changes: [{field: 'pitch', op: 'map', a: '', b: '', map: {}}]}),
  ready('More dynamics', {changes: [{field: 'velocity', op: 'multiply', a: '1.3', b: ''}, {field: 'velocity', op: 'add', a: '-20', b: ''}]}),
  ready('Accent on beat 1', {rules: [{field: 'beat', is: 'is', a: '1', b: ''}], changes: [{field: 'velocity', op: 'add', a: '15', b: ''}]}),
  ready('Fade out', {changes: [{field: 'velocity', op: 'swell', a: '100', b: '10'}]}),
  ready('Twice as slow', {changes: [{field: 'position', op: 'multiply', a: '2', b: ''}, {field: 'length', op: 'multiply', a: '2', b: ''}]}),
  ready('Twice as fast', {changes: [{field: 'position', op: 'multiply', a: '0.5', b: ''}, {field: 'length', op: 'multiply', a: '0.5', b: ''}]}),
  ready('Double in octaves', {action: 'copy', changes: [{field: 'pitch', op: 'add', a: '-12', b: ''}]}),
  ready('Modulation wheel to volume', {kind: 'control:1', into: 'control:7'}),
  ready('Delete the softest notes', {action: 'delete', rules: [{field: 'velocity', is: 'from', a: '1', b: '20'}]}),
];
// A stored rule set comes from outside the program and may be anything.
export function cleanSpec(raw) {
  if (!raw || !isKind(raw.kind)) return null;
  const text = v => String(v ?? '').slice(0, 60), kind = String(raw.kind);
  const list = (value, fields) => (Array.isArray(value) ? value : []).filter(x => x && fields.includes(x.field)).slice(0, 12);
  return {kind, action: ['change', 'copy', 'delete', 'keep'].includes(raw.action) ? raw.action : 'change',
    into: raw.into && isKind(raw.into) && !['any', 'note', 'control'].includes(raw.into) ? String(raw.into) : '',
    rules: list(raw.rules, ruleFields(kind)).filter(r => Object.hasOwn(TESTS, r.is)).map(r => ({field: r.field, is: r.is, a: text(r.a), b: text(r.b)})),
    changes: list(raw.changes, changeFields(kind)).filter(c => opsFor(c.field, kind).includes(c.op)).map(c => ({field: c.field, op: c.op, a: text(c.a), b: text(c.b),
      ...(c.op === 'map' ? {map: Object.fromEntries(Object.entries(c.map || {}).filter(([k]) => /^\d{1,3}$/.test(k)).map(([k, v]) => [k, text(v)]))} : {})}))};
}
