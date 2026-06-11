# QIX — Neon Reclamation

A 2026 tribute to Taito's 1981 arcade classic. Three.js + Vite + TypeScript:
a near-top-down 3D field where claimed territory rises as backlit crystal,
with a spectral ribbon Qix, bloom, scanlines, and a WebAudio synth.

## Run

```sh
npm install
npm run dev      # → http://localhost:5173
```

`npm run build` produces a static bundle in `dist/`.

## How to play

Claim **75%** of the field. Push off the edge to draw a line (the *stix*);
when it reconnects with a border, the side without the Qix is yours.

| Key | Action |
| --- | --- |
| Arrows / WASD | move |
| hold **Space** | fast draw (1× points) |
| hold **Shift** | slow draw (2× points) |
| hold **X** | focus — bullet time (meter drains, refills on claims) |
| F | fullscreen |
| P | pause · M | sound |

Threats: the **Qix** (kills your line or marker), **Sparx** (patrol the
borders), and your own **fuse** (stop mid-draw and it burns up your line).
From sector 3 there are two Qix — split them into separate regions to end
the sector instantly (+15 000).

Scoring mechanics:

- **Combo chain** — land claims within 6 s of each other for ×2…×5 points.
- **Close call** — if the Qix brushes within 8 cells of your marker
  mid-draw and you still close the shape, the claim pays double.
- **Capture orbs** — three relics spawn per sector; enclose them in a claim
  or drive within 3 cells of them: green = +1500, magenta = extra life,
  ice = freezes the Qix for 4 s.
- **Rage** — past 50% claimed, the Qix hunts you and accelerates; watch its
  colors burn faster as the field runs out.
- **Boosters** — spinning rings appear in the open field; drive within a few
  cells to grab them: ⚡ **Surge** (+55% speed, 7 s), ⬡ **Shield** (absorbs
  one death — even mid-draw, your trail survives), ◈ **Phase** (the Qix
  can't cut your stix for 6 s).

Deeper sectors add new dangers:

- **Seeker mines** (sector 2+) — dormant red orbs; draw too close and they
  arm, chase, and detonate a blast that kills you or severs your trail.
  Crush one under a claim for +750.
- **Pulsars** (sector 3+) — stationary cores emitting expanding lethal
  rings; time your draws between pulses, or crush them for +750.
- **Interference panels** (sector 2+) — rectangular hazard zones with
  amber hatching that halve your speed (the Qix and mines wade slowly
  too — your fuse doesn't).
- **Interceptors** (sector 2+) — dart fighters that patrol, lock on with a
  flashing aim-lance, then dash faster than you can draw, cutting any stix
  in the lane. Dodge the telegraph or claim over them (+750).
- **Corsairs** (sector 5+) — heavy chevron cruisers that lob slow-homing
  plasma bolts at a drawing marker. Bolts fizzle on walls and claims — and
  on your own stix, so a well-placed line is a shield.

Everything hostile carries a red dashed targeting reticle on the floor;
everything friendly sits on a hex pad in its own color.

## Architecture

- `src/game/` — pure 2D logic on a 176×110 grid: movement, flood-fill
  claiming, sparx pathing, fuse, collisions. No rendering dependencies.
- `src/render/` — Three.js view layer: mask-texture field shader, greedy-
  meshed rising slabs with a BFS sweep reveal, fat-line Qix ribbon,
  bloom + film-grain post chain.
- `scripts/` — Playwright smoke probes (`node scripts/smoke.mjs`, dev
  server must be running). The game object is exposed as `window.__game`
  for tests.
