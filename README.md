<div align="center">

# reCreator

**C-Lab's Creator and Notator, back from the Atari ST. In your browser.**

[**Download START-reCreator.html**](START-reCreator.html) · [What it does](#what-it-does) · [Your old songs](#your-old-songs) · [VSTs and synths](#vsts-and-synths)

</div>

![reCreator playing a song: Arrange, Pattern, Track and Transport, with the Event Editor below](docs/main.png)

Patterns, arrange chains, ghost tracks, grooves and the event list work the way your fingers remember. Notes go to your VSTs and hardware synths over MIDI, and your old .SON songs open too.

It is one file. There is nothing to install and no account, and your songs stay on your computer.

> **Work in progress.** The first beta is getting close. Keep copies of your songs, and tell us what breaks.

## Start in a minute

1. Open [START-reCreator.html](START-reCreator.html) here on GitHub and click **Download raw file**.
2. Open the file in Chrome, Edge or Brave.
3. Press **Space**. The demo plays on the built-in sounds.

The **?** button explains the rest. The functions are on right-click, wherever you are.

| | |
|---|---|
| **Windows** | Tested here |
| **Mac** | An early version worked. Tell us how this one does |
| **Linux** | Should work in Chrome, not tested yet |
| **Safari** | Has no Web MIDI, so it cannot reach synths or VSTs |

## What it does

- **Arrange** four chains of patterns, as a list or on a timeline, with mutes, transpose, upbeat and cut for each entry.
- **Tracks** with quantize, groove, delay, velocity, compress, loop and ghosts, all without touching the notes you played.
- **Record** with count-in, punch, autodrop and cycle. Each time round is a layer that you can take away or put on its own track. Mutes and tempo changes can be recorded too.
- **Edit** events in the list, the matrix or Hyper Edit, or by rules with Transform.
- **Mix** with a fader for each channel, snapshots and recorded fader movements.
- **Sync** as MIDI Clock master or slave.
- **Save** as a project file, and import and export MIDI files.

![Hyper Edit with a lane for each drum, below the event list](docs/hyper-edit.png)

## Your old songs

**Open** reads .SON songs and their .BON backups. Patterns, arrangement, ghosts, track settings, controllers and SysEx come along.

Not read yet: grooves, tempo changes and mute events inside a song. Notation is left out. If something in a song could not be read, reCreator says what and where.

**Do you have songs that use any of that?** They are just what we need to learn the last parts of the format.

## VSTs and synths

**MIDI STUDIO** connects ports A to F to your MIDI devices, with 16 channels on each. For VSTs, use a virtual MIDI cable into a DAW or plugin host. On Windows, [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) does it. On a Mac, the IAC Driver is already there.

<details>
<summary><b>What is not there</b></summary>

- Notation and score printing
- Soft Link and the Atari hardware extras
- More than one time signature in a song
- More than 16 tracks in a pattern
- Macros

</details>

<details>
<summary><b>For developers</b></summary>

Plain JavaScript, without a framework. The source is in `source/dist`. Node.js and Python 3 are needed for tests and packaging.

```
cd source
npm install
npm test
python3 scripts/package-local.py /path/to/output
```

The last command builds `START-reCreator.html` from the source. Copy it to the top folder after a change.

</details>

## License

Copyright © 2026 TrakDah. Free software under the [GNU GPL, version 3](LICENSE) or later: use it, share it and change it, and pass on the source when you share your version. The music you make with it is yours.

---

<sub>reCreator is an independent project, not connected to C-Lab or its successors. Creator and Notator are named only to say what it recreates.</sub>
