// The upper graphic is one bar wide. Vertical position identifies the event.
export function eventBar(note, ticksPerBar) {
  const offset = note.tick % ticksPerBar;
  return {
    left: offset / ticksPerBar * 100,
    width: Math.min(note.length, ticksPerBar - offset) / ticksPerBar * 100,
    continues: note.length > ticksPerBar - offset,
  };
}

// Move preserves duration. Resize preserves onset and may cross a bar line.
export function editEvent(original, deltaTicks, mode, ticksPerBar, patternEnd, grid) {
  const snap = value => Math.round(value / grid) * grid;
  const least = Math.min(24, grid);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  if (mode === 'resize') {
    return {...original, length: clamp(snap(original.length + deltaTicks), least, patternEnd - original.tick)};
  }
  const barStart = Math.floor(original.tick / ticksPerBar) * ticksPerBar;
  const lastStart = Math.min(barStart + ticksPerBar - least, patternEnd - original.length);
  return {...original, tick: clamp(snap(original.tick + deltaTicks), barStart, lastStart)};
}
