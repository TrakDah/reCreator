# reCreator

A recreation of C-Lab's Creator/Notator sequencer for the Atari ST, without the notation parts. It runs in the browser and plays VSTs and hardware synths over MIDI.

## Use it

Download `START-reCreator.html` and open it in Chrome or Edge. Nothing needs installing.

- **Open SON** reads original Creator/Notator songs. **Save RSON** keeps an editable project; there is no autosave.
- **MIDI STUDIO** connects ports A to F to MIDI devices. To play VSTs, use a virtual MIDI cable into a DAW or plugin host.
- Channel names from a .SON are amber until you keep or change the name in MIDI STUDIO.
- Live MIDI input, thru and recording work, including count-in, metronome, punch and cycle recording. KEYS plays from the computer keyboard.
- Groove, SysEx and tempo changes inside a song are not implemented yet.

## Work on it

The source is in `source/dist`. Node.js and Python 3 are needed for tests and packaging.

```
cd source
npm install
npm test
python3 scripts/package-local.py /path/to/output
```

The last command builds `START-reCreator.html` from the source. Copy it to the top folder after a change.
