# Slipstitch

A Three.js game. Fly a needle that trails real thread through embroidery hoops, come home and pull tight. Whether the stitch holds depends on how you wove it.

- Play it locally: `npm start`, then open the address it prints. There is no build step.
- Test it: `npm install`, then `npm test`. It plays the real game in headless Chrome.

| Path | What it does |
|---|---|
| `core/topology.js` | the rule: what holds and what slips |
| `core/flight.js` | how the needle flies |
| `core/autopilot.js` | a pilot that solves every level, used by the menu and the tests |
| `game.js` | input, camera, game flow |
| `cinch.js` | the thread pulling tight |
| `levels.js` | levels and the Free stitch generator |
| `art/`, `audio.js`, `ui.js`, `ui.css` | models, sound, screens |
