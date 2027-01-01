# Storage

**`storage/`:** IndexedDB (`proccity` db), debounced autosave (written in slices of a few ms, `jsonPieces`, one save at a time), download/open; cities are stored and
downloaded as gzipped JSON (`pack.ts`: seed 1, 72 MB → 8.5 MB), and Open takes plain JSON too.
**Loading a saved city shows its stored tree and does not regenerate.**
`settings.ts`: the editor's settings, in `localStorage`, only those that differ from the defaults. The index of cities has each one's stored size.
