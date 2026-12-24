import {PPQ,songTicks} from './model.js';

// TEMPO, chapter 25 of the manual. `song.bpm` is the tempo the song starts with, and
// `song.tempos` the changes on the way: {tick, bpm} from there on, or with `glide`
// reached evenly from the point before. They belong to the song, not to a pattern.
export const MIN_BPM = 20, MAX_BPM = 400;
const byTick = (a, b) => a.tick - b.tick;
const tidy = bpm => Math.round(bpm * 1e4) / 1e4;
export function cleanBpm(value) {
  const n = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.') || NaN);
  return Number.isFinite(n) ? tidy(Math.max(MIN_BPM, Math.min(MAX_BPM, n))) : null;
}
export const bpmText = bpm => String(Math.round(bpm * 100) / 100);

// Seconds from position 1 1 1 1, and back. With no changes this is a plain
// multiplication, exactly as it was before there were any.
export function tempoMap(song, fixed = null) {
  const base = fixed ?? song.bpm, per = 60 / PPQ, changes = fixed === null ? [...(song.tempos || [])].sort(byTick) : [];
  if (!changes.length) return {
    fixed: true, seconds: tick => tick * per / base, tick: seconds => seconds * base / per, bpm: () => base,
  };
  const points = [{tick: Math.min(0, changes[0].tick), bpm: base}, ...changes].map(p => ({...p, to: null, at: 0}));
  points.forEach((p, i) => {
    const next = points[i + 1];
    if (!next) return;
    p.span = next.tick - p.tick;
    if (next.glide && p.span > 0 && next.bpm !== p.bpm) p.to = next.bpm;
    next.at = p.at + within(p, p.span);
  });
  function within(p, ticks) {
    if (p.to === null) return ticks * per / p.bpm;
    const slope = (p.to - p.bpm) / p.span;
    return per / slope * Math.log((p.bpm + slope * ticks) / p.bpm);
  }
  const last = (key, value) => {
    let found = points[0];
    for (const p of points) if (p[key] <= value) found = p; else break;
    return found;
  };
  const raw = tick => { const p = last('tick', tick); return p.at + within(p, tick - p.tick); };
  const zero = raw(0);
  return {
    fixed: false,
    seconds: tick => raw(tick) - zero,
    tick: seconds => {
      const p = last('at', seconds + zero), left = seconds + zero - p.at;
      if (p.to === null) return p.tick + left * p.bpm / per;
      const slope = (p.to - p.bpm) / p.span;
      return p.tick + p.bpm * (Math.exp(left * slope / per) - 1) / slope;
    },
    bpm: tick => { const p = last('tick', tick); return p.to === null ? p.bpm : p.bpm + (p.to - p.bpm) * (tick - p.tick) / p.span; },
  };
}
export const bpmAt = (song, tick) => tempoMap(song).bpm(tick);
const bpmBefore = (song, tick) => bpmAt(song, tick - 1e-6);

// The change that decides the tempo at a position, or null: the tempo of the start.
export const tempoRuling = (song, tick) => [...(song.tempos || [])].sort(byTick).filter(t => t.tick <= tick).at(-1) || null;
function keep(song, tempos) {
  if (tempos.length) song.tempos = tempos.sort(byTick); else delete song.tempos;
}
export function setTempo(song, tick, bpm, glide = undefined) {
  const found = (song.tempos || []).find(t => t.tick === tick), made = {tick, bpm: cleanBpm(bpm)};
  if (glide ?? found?.glide) made.glide = true;
  keep(song, [...(song.tempos || []).filter(t => t !== found), made]);
  return made;
}
export function removeTempo(song, tick) { keep(song, (song.tempos || []).filter(t => t.tick !== tick)); }
export function moveTempo(song, from, to) {
  if (from === to) return;
  if (song.tempos.some(t => t.tick === to)) throw Error('There is already a tempo change there.');
  keep(song, song.tempos.map(t => t.tick === from ? {...t, tick: to} : t));
}
// For a MIDI file, which knows no glides: steps of a sixteenth, each with the tempo
// that makes it last exactly as long.
export function tempoSteps(song, from = 0) {
  const map = tempoMap(song), out = [{tick: from, bpm: map.bpm(from)}], changes = [...(song.tempos || [])].sort(byTick);
  let before = Math.min(0, from);
  for (const t of changes) {
    if (t.glide) for (let tick = Math.max(before, from); tick < t.tick; tick += PPQ / 4) {
      const end = Math.min(t.tick, tick + PPQ / 4);
      out.push({tick, bpm: (end - tick) * 60 / PPQ / (map.seconds(end) - map.seconds(tick))});
    }
    if (t.tick >= from) out.push({tick: t.tick, bpm: t.bpm});
    before = t.tick;
  }
  // The last word on a position counts.
  return out.filter((t, i) => !out.slice(i + 1).some(x => x.tick === t.tick)).sort(byTick);
}

// ---- when the arrangement is cut and stretched --------------------------------
// The tempo follows the music that is moved.
const glideOver = (song, tick) => {
  const changes = [...(song.tempos || [])].sort(byTick), i = changes.findIndex(t => t.tick > tick);
  return i >= 0 && Boolean(changes[i].glide) && (i ? changes[i - 1].tick : Math.min(0, changes[0].tick)) < tick;
};
export function insertTempoTime(song, left, right) {
  if (song.tempos) keep(song, song.tempos.map(t => t.tick >= left ? {...t, tick: t.tick + right - left} : t));
}
export function cutTempoTime(song, left, right) {
  if (!song.tempos) return;
  const before = bpmBefore(song, left), after = bpmAt(song, right), glide = glideOver(song, left);
  const rest = song.tempos.filter(t => t.tick < left || t.tick >= right).map(t => t.tick >= right ? {...t, tick: t.tick - (right - left)} : t);
  if (!rest.some(t => t.tick === left) && Math.abs(before - after) > 1e-3) rest.push({tick: left, bpm: tidy(after), ...(glide ? {glide: true} : {})});
  keep(song, rest);
}
export function repeatTempoTime(song, left, right) {
  if (!song.tempos) return;
  const span = right - left, start = bpmAt(song, left), end = bpmBefore(song, right), inside = song.tempos.filter(t => t.tick >= left && t.tick < right);
  const again = inside.map(t => ({...t, tick: t.tick + span}));
  if (!inside.some(t => t.tick === left) && Math.abs(start - end) > 1e-3) again.push({tick: right, bpm: tidy(start)});
  keep(song, [...song.tempos.map(t => t.tick >= right ? {...t, tick: t.tick + span} : t), ...again]);
}

// ---- Fittime ------------------------------------------------------------------
// Makes a part last a given time, by one factor on every tempo in it.
export function fitTime(song, left, right, seconds) {
  if (!(right > left)) throw Error('The right locator must be after the left one.');
  if (!(seconds > 0)) throw Error('Write a time such as 0:32 or 32.5.');
  const changes = [...(song.tempos || [])].sort(byTick);
  changes.forEach((t, i) => {
    const from = i ? changes[i - 1].tick : Math.min(0, t.tick);
    if (t.glide && from < t.tick && (from < left && left <= t.tick || from < right && right <= t.tick))
      throw Error('A gradual tempo change crosses a locator. Move the locator, or make the change at once.');
  });
  const map = tempoMap(song), factor = (map.seconds(right) - map.seconds(left)) / seconds;
  const scaled = bpm => {
    const n = tidy(bpm * factor);
    if (n < MIN_BPM || n > MAX_BPM) throw Error(`That needs a tempo of ${bpmText(bpm * factor)}. It can be ${MIN_BPM} to ${MAX_BPM}.`);
    return n;
  };
  const start = map.bpm(left), after = map.bpm(right);
  const list = changes.map(t => t.tick >= left && t.tick < right ? {...t, bpm: scaled(t.bpm)} : t);
  const first = left <= 0 && !changes.some(t => t.tick <= left);
  const base = first ? scaled(song.bpm) : song.bpm;
  if (!first && !changes.some(t => t.tick === left)) list.push({tick: left, bpm: scaled(start)});
  if (right < songTicks(song) && !changes.some(t => t.tick === right)) list.push({tick: right, bpm: tidy(after)});
  song.bpm = base;
  keep(song, list);
}
export function timeText(seconds) {
  const ms = Math.round(Math.abs(seconds) * 1000);
  return `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}
export function readTime(text) {
  const m = /^\s*(?:(\d+)\s*:\s*)?(\d+(?:[.,]\d+)?)\s*s?\s*$/.exec(String(text));
  return m ? Number(m[1] || 0) * 60 + Number(m[2].replace(',', '.')) : null;
}
