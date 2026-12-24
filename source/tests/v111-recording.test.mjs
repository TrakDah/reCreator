import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../dist/modules/demo.js';
import {compile, mutesAt, muteSpans, swapTracks, trackOf, trackHasEvents, clone} from '../dist/modules/model.js';
import {Recorder} from '../dist/modules/recorder.js';
import {splitLayers} from '../dist/modules/copy.js';
import {saveRson, openRson} from '../dist/modules/rson.js';

const note = (id, tick, length = 40, pitch = 60) => ({id, tick, length, pitch, velocity: 100});
const mute = (id, tick, track, on) => ({id, tick, type: 'mute', data1: track, data2: on ? 1 : 0});
function song(muted = []) {
  const s = clone(createDemo()), p = s.patterns.find(x => x.number === 1) || s.patterns[0];
  for (const t of p.tracks) Object.assign(t, {events: [], controls: [], delay: 0, quantize: 1, groove: null, loop: 0, transpose: 0, lowest: null, highest: null, hidden: false});
  s.arrangement = [{id: 'e1', chain: 'A', patternId: p.id, start: 0, muted}];
  return {s, p};
}
const heard = s => compile(s).notes.filter(n => n.trackId === 1).map(n => [n.tick, n.length]);

test('a MUTE event silences its track from there, ends what sounds, and DEMUTE brings it back', () => {
  const {s, p} = song();
  trackOf(p, 1).events = [note('a', 0), note('b', 180, 100), note('c', 300), note('d', 500)];
  trackOf(p, 5).controls = [mute('m', 200, 1, true), mute('n', 480, 1, false)];
  assert.deepEqual(heard(s), [[0, 40], [180, 20], [500, 40]]);
  assert.equal(compile(s).controls.length, 0, 'it is sent nowhere');
  assert.deepEqual(mutesAt(s, p, s.arrangement[0], 199), []);
  assert.deepEqual(mutesAt(s, p, s.arrangement[0], 200), [1]);
  assert.deepEqual(mutesAt(s, p, s.arrangement[0], 480), []);
});
test('the entry begins with its own mutes, and the manual\'s DEMUTE halfway works', () => {
  const {s, p} = song([1]);
  trackOf(p, 1).events = [note('a', 0), note('b', 400)];
  trackOf(p, 5).controls = [mute('n', 384, 1, false)];
  assert.deepEqual(heard(s), [[400, 40]]);
  s.arrangement[0].muted = [1, 5];
  assert.deepEqual(heard(s), [], 'a muted track mutes and demutes nothing');
});
test('MUTE events are heard with a pattern on its own, follow a moved track, and are saved', () => {
  const {s, p} = song();
  trackOf(p, 1).events = [note('a', 0), note('b', 400)];
  trackOf(p, 5).controls = [mute('m', 200, 1, true)];
  assert.equal(compile(s, {scope: 'pattern', patternId: p.id}).notes.length, 1);
  swapTracks(s, p, 1, 9);
  assert.equal(trackOf(p, 5).controls[0].data1, 9);
  assert.equal(compile(s).notes.length, 1);
  const back = openRson(saveRson(s)).song;
  assert.equal(compile(back).notes.length, 1);
  trackOf(p, 5).controls[0].data1 = 17;
  assert.throws(() => saveRson(s));
});
test('a MUTE event in a looping track comes round with it', () => {
  const {s, p} = song();
  trackOf(p, 1).events = [note('a', 700)];
  Object.assign(trackOf(p, 5), {loop: 1, controls: [mute('m', 20, 1, true), mute('n', 60, 1, false)]});
  const spans = muteSpans(s, p, s.arrangement[0], 768).get(1);
  assert.ok(spans.length > 1);
  assert.ok(spans.every(x => x.to - x.from === 40));
});

function threeRounds() {
  const r = new Recorder({clear: true, cycle: {start: 0, end: 768}});
  r.dropIn(0);
  for (const [pass, pitch] of [[0, 60], [1, 62], [2, 64]]) { r.noteOn('k', pass * 768 + 100, pitch, 90); r.noteOff('k', pass * 768 + 150); }
  return r;
}
const pitches = r => r.contents(3000).events.map(n => n.pitch).sort();
test('a chosen layer can go, not only the latest', () => {
  const r = threeRounds();
  assert.deepEqual(r.layers().map(l => l.pass), [0, 1, 2]);
  r.removeLayer(1);
  assert.deepEqual(pitches(r), [60, 64]);
  assert.deepEqual(r.layers().map(l => l.pass), [0, 2], 'the others keep their numbers');
});
test('a layer can go after an edit by hand', () => {
  const r = threeRounds(), {events, controls} = r.contents(3000);
  r.rebase({events: events.map(n => ({...n, velocity: 50})), controls});
  r.removeLayer(0);
  assert.deepEqual(pitches(r), [62, 64]);
});
test('each layer goes to its own track, and the first stays with what was there', () => {
  const {s, p} = song(), r = threeRounds(), t = trackOf(p, 1);
  Object.assign(t, {name: 'Bass', port: 'B', channel: 4, events: [note('old', 0, 10, 40), ...r.contents(3000).events]});
  for (const x of p.tracks.slice(1)) x.name = trackHasEvents(x) ? x.name : '';
  const made = splitLayers(s, p, 1, r.layers());
  assert.equal(made.length, 2);
  assert.deepEqual(t.events.map(n => n.pitch), [40, 60]);
  assert.deepEqual(made.map(id => [trackOf(p, id).name, trackOf(p, id).port, trackOf(p, id).channel, trackOf(p, id).events[0].pitch]), [['Bass 2', 'B', 4, 62], ['Bass 3', 'B', 4, 64]]);
  for (const x of p.tracks) x.name ||= 'full';
  assert.throws(() => splitLayers(s, p, made[0], [{pass: 0, ids: []}, {pass: 1, ids: []}]), /empty track/);
});
