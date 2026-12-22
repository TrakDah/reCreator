reCreator v35 — channel-based sounds (based on v34)

Unzip and open START-reCreator.html. No installation is needed.

Click a selected Pattern track row's channel number to edit it (1–16).
Sounds belong to the port/channel: A1 Piano, A2 Bass, A10 Percussion by default.
Click the row's SOUND label to set Piano/Bass for that channel across all tracks
and patterns. Channel 10 is reserved for Percussion. No sound/channel controls
are shown in the Track settings column. RSON saves the shared channel mapping.
Legacy RSON files without a mapping use the default channel sounds.
The built-in percussion kit supports MIDI 35/36 kick, 38/40 snare, 42/44/46 hi-hat;
other percussion notes are silent in the preview but remain in MIDI exports.
External instruments and General MIDI program selection are not implemented.

SAVE RSON downloads the editable project as a .rson file. OPEN RSON restores it.
The file includes all patterns, tracks, raw notes, Arrange positions and mutes,
ghosts, track settings, tempo/signature, local mutes and locators.
RSON v1 is JSON with format/version/ppq/song/session fields. Unsupported versions
or invalid data are rejected before replacing the current project.
Opening a project can be undone. Playback opens stopped, in Arrange mode.
Save your project before closing or reloading the page; there is no autosave.

Shift + left-click on empty matrix space: add a note.
Left-click a note: select it. Ctrl/Cmd-click: add/remove from selection.
Drag empty space: select with a rectangle. Ctrl/Cmd makes this additive.
Click empty space: clear selection. Drag selected notes: move the group.
Drag a note's bottom edge: resize it.
Right-click a note: delete only that note, even in a selected group.
DELETE SELECTED: delete the selected notes. Undo restores deleted notes.
The Delete key still clears the selected TRACK, not the note selection.

LOOP ON repeats the selected track from tick zero to its last note end rounded
up to a whole bar. Initial rests remain part of the loop. OFF plays it once.
In Arrange, looping continues to the next entry in the same chain or song end.
In Pattern mode it fills the pattern duration; transport CYCLE repeats that range.
Muted tracks stay silent. Ghosts have their own LOOP setting. MIDI export includes
all repeated notes. Empty tracks remain silent. Loop defaults to OFF.
This update adds only per-track LOOP; it does not add an editable loop length.
Project edits remain in this tab's memory; closing or reloading loses them.
Source and tests are included. SON import is not implemented.
