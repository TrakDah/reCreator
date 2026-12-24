// The upper graphic is one bar wide. Vertical position identifies the event.
export function eventBar(note, ticksPerBar) {
  const offset = note.tick % ticksPerBar;
  return {
    left: offset / ticksPerBar * 100,
    width: Math.min(note.length, ticksPerBar - offset) / ticksPerBar * 100,
    continues: note.length > ticksPerBar - offset,
  };
}

// A length made by hand stops one tick short of the step, so that the note is let go
// before the next one begins. Typed lengths are taken as they are.
export const justShort = (length, step = 1) => length > 1 && (length % 48 === 0 || (step > 1 && length % step === 0)) ? length - 1 : length;
// One of the held notes was given a new length: the others grow or shrink as much.
export function resizeHeld(held, original, length, step, end) {
  const change = length - original.length, whole = Math.round(change / step) * step;
  const by = Math.abs(whole - change) <= 1 ? whole : change;
  return held.filter(n => !n.type).map(n => ({...n, length: Math.min(end - n.tick,
    n.id === original.id ? length : change ? justShort(Math.max(1, n.length + by)) : n.length)}));
}

// Move preserves duration. Resize preserves onset and may cross a bar line.
export function editEvent(original, deltaTicks, mode, ticksPerBar, patternEnd, grid) {
  const snap = value => Math.round(value / grid) * grid;
  const least = Math.min(24, grid);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  if (mode === 'resize') {
    return {...original, length: justShort(clamp(snap(original.length + deltaTicks), least, patternEnd - original.tick), grid)};
  }
  const barStart = Math.floor(original.tick / ticksPerBar) * ticksPerBar;
  const lastStart = Math.min(barStart + ticksPerBar - least, patternEnd - original.length);
  return {...original, tick: clamp(snap(original.tick + deltaTicks), barStart, lastStart)};
}
