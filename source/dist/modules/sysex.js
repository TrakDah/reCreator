// System Exclusive, chapter 8-6 of the manual. A message is one event, whatever its
// length: {id, tick, type: 'sysex', data}, where data is every byte between F0 and F7
// as hex. The track's channel has no effect on it.
export const isSysex = event => event.type === 'sysex';
export const isSysexData = data => typeof data === 'string' && /^(?:[0-7][0-9a-f]){2,}$/.test(data);
export const toHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const bytesIn = data => (data.match(/../g) || []).map(pair => parseInt(pair, 16));
export const sysexBytes = event => [0xf0, ...bytesIn(event.data), 0xf7];
export const showSysex = data => data.toUpperCase().replace(/..(?!$)/g, '$& ');

// Takes what people paste: with or without F0 and F7, spaces, commas or 0x.
export function readSysex(text) {
  const data = String(text).toLowerCase().replace(/0x/g, ' ').replace(/[\s,;]+/g, ' ').trim()
    .split(' ').map(part => part.length === 1 ? `0${part}` : part).join('').replace(/^f0/, '').replace(/f7$/, '');
  return isSysexData(data) ? data : null;
}

const MAKERS = {'01': 'Sequential', '04': 'Moog', '06': 'Lexicon', '07': 'Kurzweil', '0f': 'Ensoniq', '10': 'Oberheim', '18': 'E-mu',
  '29': 'PPG', '33': 'Clavia', '3e': 'Waldorf', '40': 'Kawai', '41': 'Roland', '42': 'Korg', '43': 'Yamaha', '44': 'Casio', '47': 'Akai',
  '7e': 'Universal', '7f': 'Universal', '002029': 'Novation', '002032': 'Behringer', '002033': 'Access', '00203c': 'Elektron', '00206b': 'Arturia'};
export const sysexMaker = data => MAKERS[data.startsWith('00') ? data.slice(0, 6) : data.slice(0, 2)] || '';
// A sound dump holds the name of its sound as plain letters.
function sysexTitle(data) {
  const text = bytesIn(data).slice(2).map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : '\n').join('');
  const found = text.split('\n').find(run => (run.match(/[a-z]/gi) || []).length >= 4);
  return found ? found.trim().replace(/\s+/g, ' ').slice(0, 16) : '';
}
export const sysexInfo = data => [sysexMaker(data), sysexTitle(data), `${data.length / 2 + 2} bytes`].filter(Boolean).join(' \u00b7 ');

// Messages to every instrument that are no part of the music: General MIDI on and off,
// time code and remote control. The last two come in a stream while something else runs.
export const isHousekeeping = data => data.startsWith('7f') || /^7e..09/.test(data);
