"""Package this prototype as a double-clickable offline HTML and its sources.

Usage: python3 scripts/package-local.py /absolute/output-directory
"""
from pathlib import Path
import re
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
src = root / 'dist'
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)

exported = {}

def transform(code):
    # Only the first name of an `export const a = 1, b = 2` is found, so check them all.
    for names, module in re.findall(r"^import \{([^}]+)\} from '[^']*/([^/']+)\.js';$", code, re.M):
        missing = {n.strip().split(':')[0].split(' as ')[0].strip() for n in names.split(',')} - set(exported[module])
        assert not missing, f'{module} does not export {missing}'
    return re.sub(
        r"^import \{([^}]+)\} from '[^']*/([^/']+)\.js';$",
        lambda m: 'const {' + m[1] + '} = modules["' + m[2] + '"];',
        code, flags=re.M)

parts = ['(()=>{\n"use strict";\nconst modules={};']
for name in ['sysex', 'model', 'drums', 'hyper', 'mixer', 'tempo', 'rson', 'midiout', 'sync', 'timing', 'son', 'demo', 'audio', 'midi', 'midifile', 'midiin', 'recorder', 'copy', 'notes', 'transform', 'arrange', 'keep', 'timeline', 'importers', 'event-editor', 'oldscreen']:
    code = (src / 'modules' / (name + '.js')).read_text()
    exports = re.findall(r'^export (?:async )?(?:const|function|class) (\w+)', code, re.M)
    exported[name] = exports
    code = transform(re.sub(r'^export ', '', code, flags=re.M))
    parts.append('modules["' + name + '"] = (()=>{\n' + code + '\nreturn {' + ','.join(exports) + '};\n})();')
parts.extend([transform((src / 'app.js').read_text()), '})();'])
bundle = '\n'.join(parts)
assert not re.search(r'^(import|export) ', bundle, re.M)
html = (src / 'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="styles.css">', '<style>' + (src / 'styles.css').read_text() + '</style>')
html = html.replace('<script type="module" src="app.js"></script>', '<script>' + bundle.replace('</script', '<\\/script') + '</script>')
# The one file it looks for beside itself. The page works without it.
assert not re.search(r'<script[^>]+src=(?!"AUTOLOAD\.rson")|<link[^>]+stylesheet', html)
(out / 'START-reCreator.html').write_text(html)
readme = """reCreator v35 — channel-based sounds (based on v34)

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
"""
archive = out / 'reCreator-v35-local.zip'

with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('reCreator/START-reCreator.html', html)
    z.writestr('reCreator/README.txt', readme)
    for p in root.rglob('*'):
        rel = p.relative_to(root)
        if p.is_file() and not any(part.startswith('.') or part in ['node_modules', '__pycache__'] for part in rel.parts):
            z.write(p, 'reCreator/source/' + str(rel))
    assert z.testzip() is None
print(archive)
