import {validateSong} from './model.js';

/** Import boundary: an adapter reads bytes and returns a reCreator Song.
 * No file-format knowledge belongs in playback, the editor, or MIDI export.
 * Future SON adapter: {name:'Creator/Notator', extensions:['son'], parse(bytes)}.
 * Not registered in v0.1: the experimental SON decoder needs its own validation.
 */
export async function importThrough(adapter,bytes){
  if(typeof adapter?.parse!=='function')throw Error('An import module with parse(bytes) is required.');
  const song=await adapter.parse(bytes);
  return validateSong(song);
}
