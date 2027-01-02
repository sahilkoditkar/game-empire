# Kilnborn

A real-time strategy game that runs in the browser on phones and laptops. Lead a people of fired clay: gather food, reed, clay and copper, build a village, put up walls and gates, advance through three ages and break your rivals' Hearths.

## Play

Play it at <https://sahilkoditkar.github.io/game-empire/>, on a phone or a laptop.

There is nothing to install or build. To run your own copy, serve this folder from any static host, or locally with `python3 -m http.server` and then open <http://localhost:8000>. Opening `index.html` directly as a file also works, but the browser may lose your saved game when the page reloads.

The two typefaces come from Google Fonts; without a connection the game falls back to system fonts.

New here? Start an island on **Practice**, where rivals never attack, and follow the yellow guide. It points at each thing to press, from your first worker to winning. The **?** button explains everything else.

## Controls

| | Phone | Laptop |
|---|---|---|
| Choose workers | Tap one; double tap for all in view | Click one; double click for all in view |
| Gather, build or attack | Tap the target | Click the target |
| Walk somewhere | Tap the ground | Right-click the ground |
| Send workers to goods | Tap the goods, then "Send 2" | Click the goods, then "Send 2" |
| Choose a group | Hold, then drag a box | Drag a box |
| Draw a wall | Choose a Maker, tap Wall, drag along the ground | The same, with the mouse |
| Move and zoom | Drag and pinch | WASD or arrow keys, and scroll |

Workers carry goods home by themselves, and idle ones find a job. You can turn that off in the pause menu. If the game runs slowly, set Graphics to Light there.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page, menus and styles |
| `sim.js` | The rules: units, buildings, path finding, computer rivals, saves. No drawing, so it also runs in Node |
| `gfx.js` | Surfaces, sky, water, particles, lens effects, time of day |
| `art.js` | Every model, built from simple shapes |
| `ui.js` | Drawing, controls, panels and sound |
| `three.min.js` | [three.js](https://threejs.org) r128, MIT licence in `three.LICENSE.txt` |
