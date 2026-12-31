# Kilnborn

A real-time strategy game that runs in the browser on phones and laptops. Lead a people of fired clay: gather food, reed, clay and copper, build a village, put up walls and gates, advance through three ages and break your rivals' Hearths.

## Play

Open `index.html` in a browser. There is nothing to install or build. The two typefaces come from Google Fonts; without a connection the game falls back to system fonts.

To play it on your phone, serve the folder from any static host, such as GitHub Pages.

## Controls

| | Phone | Laptop |
|---|---|---|
| Select | Tap; double tap for all of a kind; hold and drag for a box | Click or drag a box |
| Give orders | Tap the target | Right-click |
| Draw a wall | Choose a Maker, tap Wall, drag along the ground | The same, with the mouse |
| Move and zoom | Drag and pinch | WASD or arrow keys, and scroll |

If it runs slowly, set Graphics to Light in the pause menu.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page, menus and styles |
| `sim.js` | The rules: units, buildings, path finding, computer rivals, saves. No drawing, so it also runs in Node |
| `gfx.js` | Surfaces, sky, water, particles, lens effects, time of day |
| `art.js` | Every model, built from simple shapes |
| `ui.js` | Drawing, controls, panels and sound |
| `three.min.js` | [three.js](https://threejs.org) r128, MIT licence in `three.LICENSE.txt` |
