# HeatRoute

**Maps route you by distance. HeatRoute routes you by the shade that exists at this hour.**

Building and tree shadows move as the sun does — so the coolest walking route at
09:00 is not the coolest route at 15:00. HeatRoute simulates sun geometry,
casts building/tree shadows across a city grid, converts shade into a
feels-like temperature for every street cell, and runs heat-weighted A*
routing tuned to who is walking (adult, senior, child, heat-sensitive).

In the demo scenario (14:00, senior walker), walking 85 m further cuts
direct-sun time from 5.9 to 2.4 minutes (−59%) and raises shade coverage
from 63% to 85%.

## Run it

Open `index.html` in any browser (or `python3 -m http.server`). No build step,
no dependencies, no account, no API keys — everything runs locally.

- Drag the time slider and watch shadows sweep across the city; both routes re-plan live.
- Switch the walker profile: a heat-sensitive walker accepts longer detours for shade.
- Click the map to move the start/destination. Press "Walk the coolest route".

## How it works

- `core.js` — deterministic city generation, sun position by hour, shadow
  casting from building heights and tree canopy, feels-like heat map
  (air temperature + radiant load − shade/park/water cooling), and A* where
  step cost = distance × (1 + profile heat-weight × excess-heat²).
- `index.html` — canvas heat map, shortest-vs-coolest comparison, walker animation.
- `test.js` — Node tests: shade moves between morning/evening, routes avoid
  buildings, coolest route beats shortest on sun-minutes and exposure.

```bash
node test.js   # ALL TESTS PASS
```

## Honest scope

The demo city is simulated (seeded, reproducible). The engine is real and
city-agnostic: swap the generated grid for OpenStreetMap building footprints
+ heights and a tree-canopy layer, and the same sun/shadow/routing pipeline
plans real streets. Heat figures are a transparent model, not medical advice.

Built for GenHacks 2026 (Healthcare & Environmental track) with AI assistance,
disclosed in the submission. MIT licensed.
