# SNABB · Flatpack Time Trial

A 3D time-trial racer with IKEA-flavoured visuals. Pure HTML/JS with no build or install: three.js is bundled in `vendor/`.

## Play

Double-click `index.html` (Chrome or Edge recommended for PlayStation controller support). Progress is saved in the browser.

- **3 tracks**: Market Hall Loop, Showroom Shuffle and Bistro Blitz. Each run is 3 laps with a rolling start, so every lap is a flying lap.
- **Medals** are awarded on your best lap: Bronze, Silver and Gold, plus a secret 4th medal that is revealed once you get Gold.
- **Ghost**: your best lap replays as a translucent car. A live "vs PB" gap and checkpoint splits show whether you're ahead.
- **Drift-boost**: hold drift while turning. The sparks turn blue, then orange, and releasing gives a boost (a bigger one after orange).
- **Your car**: STADSBIL, a yellow flat-pack city pod with a smoked-glass cabin and white cross-hub wheels.
- **Unlockable rides**: KORV (hot dog), PLATTPAKET (flatpack) and GULD STADSBIL, earned with medal points.
- **Horizon trees**: tall, colourful low-poly trees ring every track. They're drawn on their own render layer and softly blurred.

| Action | Keyboard | PlayStation controller |
| --- | --- | --- |
| Steer | ← → / A D | Left stick / D-pad |
| Accelerate / Brake | ↑ ↓ / W S | R2 / L2 (or ✕ / □) |
| Drift | Space / Shift | R1 or ○ |
| Restart | R | △ |
| Camera · Ghost | C · G | L1 · Create |
| Pause | Esc | Options |
| Mute | M | |

## Code map

- `js/sim.js`: fixed-step (120 Hz) driving physics, track geometry, lap/checkpoint logic and the autopilot used for the attract mode. It runs in Node too, which is how the medal times were calibrated.
- `js/trackdefs.js`: track layouts and medal target times.
- `js/tracks.js`: builds the road, curbs, barriers and themed scenery.
- `js/props.js`: IKEA-style models (FRAKTA, hot dogs, BILLY, flatpacks, soft-serve…) and car skins.
- `js/game.js`: rendering, camera, ghosts, HUD, menus and saving.
- `js/input.js` and `js/audio.js`: keyboard/gamepad input and procedural WebAudio sound.
