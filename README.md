# proccity

Procedural cities, rendered in 3D in the browser with Three.js (WebGPU, falling back to
WebGL 2).

Cities are generated in stages by a shape grammar, each stage dividing what the one before it
made: terrain, districts, arterials, sub-districts, blocks, lots, lot layouts, buildings,
streets and street furniture. Every value is a decision that can be set on any piece, and only
what it affects is made again. A finished city can be seen as a map, flown over or walked.

```bash
npm install
npm run dev        # builds on save; Express serves https://localhost:5281 (app + API)
npm test
```

In this environment it runs as the `proccity` systemd user service. See `CLAUDE.md`, and
`docs/architecture.md` for how it works.
