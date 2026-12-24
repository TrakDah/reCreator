import {CHAINS,barTicks,patternOf,patternTicks,entryPoint,entryFrom,entryOffset,entryName,orderedChain,trackLoopTicks,trackHasEvents,ghostSource,eventsOf,loopHorizon,songStart,songTicks,songStop} from './model.js';

// The arrangement as bars on a timeline: the manual's Graphic Arrange Mode. Time
// runs down, as in the matrix, and each chain is a column.

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');

// Where every entry is heard: `point` to `end`, and `slot`, where the next entry of
// its chain takes over (null for the last). The same as effectiveEnd, for all at
// once: a drag asks for this at every step.
export function spans(song) {
  const known = new Map(), out = new Map(), whole = songTicks(song), stop = songStop(song);
  const about = id => {
    if (!known.has(id)) {
      const pattern = patternOf(song, id);
      known.set(id, {ticks: patternTicks(song, pattern),
        loops: pattern.tracks.some(t => trackLoopTicks(song, t) > 0 && eventsOf(song, t).length)});
    }
    return known.get(id);
  };
  for (const chain of CHAINS) {
    const row = orderedChain(song, chain);
    row.forEach((entry, i) => {
      const point = entryPoint(entry), next = row.slice(i + 1).find(e => entryPoint(e) > point);
      const {ticks, loops} = about(entry.patternId);
      const own = entry.length ? entryFrom(entry) + entry.length : loops ? Math.max(whole, entry.start + loopHorizon(song)) : entry.start + ticks;
      const twins = row.filter(e => entryPoint(e) === point);
      out.set(entry.id, {point, from: entryFrom(entry), slot: next ? entryPoint(next) : null, twin: twins.indexOf(entry), twins: twins.length,
        end: Math.max(point, Math.min(own, next ? entryPoint(next) : Infinity, Math.max(stop, point)))});
    });
  }
  return out;
}

// Bar numbers stay far enough apart to read, on the steps music is counted in.
export const rulerStep = (zoom, room = 15) => [1, 2, 4, 8, 16, 32, 64, 128].find(n => n * zoom >= room) || 256;

export const EXTRA_BARS = 16;
export function layout(song, zoom) {
  const bar = barTicks(song), origin = songStart(song);
  const last = Math.max(songTicks(song), ...song.arrangement.map(entryFrom));
  const bars = Math.ceil((last - origin) / bar) + EXTRA_BARS;
  return {bar, origin, bars, zoom, height: bars * zoom, y: tick => (tick - origin) / bar * zoom, tick: y => origin + y / zoom * bar};
}

export function timelineHTML(song, view, {selected = null, left = null, right = null} = {}) {
  const {bar, origin, bars, zoom, height, y} = view, where = spans(song), stop = songStop(song);
  const every = rulerStep(zoom), first = origin / bar + 1;
  const numbers = [];
  for (let n = Math.ceil(first); n < first + bars; n += 1) if ((n - 1) % every === 0)
    numbers.push(`<span class="tl-bar" style="top:${y((n - 1) * bar)}px">${n}</span>`);
  const band = left !== null && right > left ? `<i class="tl-band" style="top:${y(left)}px;height:${(right - left) / bar * zoom}px"></i>` : '';
  const beam = entry => {
    const pattern = patternOf(song, entry.patternId), s = where.get(entry.id), offset = entryOffset(entry);
    const isStop = pattern.number === 0, end = isStop ? s.from : s.end;
    const top = y(s.point), tall = Math.max(isStop ? 14 : 4, y(end) - top - 1), name = entryName(song, entry);
    const silent = !isStop && pattern.tracks.every(t => entry.muted.includes(t.id) || !(trackHasEvents(t) || ghostSource(song, t)));
    const rest = s.slot !== null && !isStop && s.slot > end ? (s.slot - end) / bar * zoom : 0;
    const low = tall < 16;   // too low for edges to grip: it can only be moved
    const width = 100 / s.twins;
    const title = `${pad(pattern.number)} ${name}, bar ${Math.floor(s.from / bar) + 1}, ${Math.round((end - s.from) / bar * 10) / 10} bars` +
      (offset > 0 ? '. Cut: starts inside the pattern' : offset < 0 ? '. Upbeat' : '');
    return `<div class="tl-beam${entry.id === selected ? ' selected' : ''}${isStop ? ' stop' : ''}${silent ? ' silent' : ''}${offset > 0 ? ' cut' : ''}${tall < 10 ? ' tiny' : ''}" data-beam="${entry.id}" tabindex="0" role="option" aria-selected="${entry.id === selected}" title="${esc(title)}" ` +
      `style="top:${top}px;height:${tall}px;left:${s.twin * width}%;width:calc(${width}% - 2px);--hue:${pattern.number * 47 % 360}">` +
      (offset < 0 ? `<i class="tl-upbeat" style="height:${-offset / bar * zoom}px"></i>` : '') +
      `<span class="tl-name" data-name-edit>${isStop ? 'END' : `<b>${pad(pattern.number)}</b> ${esc(name)}`}${entry.transpose ? ` ${entry.transpose > 0 ? '+' : ''}${entry.transpose}` : ''}</span>` +
      (isStop || low ? '' : '<i class="tl-top" data-trim></i>') + (isStop || low || rest ? '' : '<i class="tl-end" data-length></i>') + '</div>' +
      (rest > 3 ? `<div class="tl-rest" style="top:${y(end)}px;height:${rest - 1}px"><i class="tl-end" data-length="${entry.id}"></i></div>` : '');
  };
  return `<div class="tl-ruler" style="height:${height}px">${band}${numbers.join('')}${(song.tempos || []).map(t => `<span class="tl-tempo" style="top:${y(t.tick)}px">${t.glide ? '\u2192' : ''}${Math.round(t.bpm)}</span>`).join('')}</div>` + CHAINS.map(chain =>
    `<div class="tl-lane${song.chainMute?.[chain] ? ' off' : ''}" data-lane="${chain}" style="height:${height}px;--every:${every * zoom}px;--shift:${y(0) % (every * zoom)}px">${orderedChain(song, chain).map(beam).join('')}</div>`).join('') +
    (Number.isFinite(stop) ? `<i class="tl-stop" style="top:${y(stop)}px"></i>` : '') + '<i class="tl-now" id="timelineNow" hidden></i>';
}
