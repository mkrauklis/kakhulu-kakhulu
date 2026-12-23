# Kakhulu Kakhulu

A single-player, browser-based horror-survival game. No build step, no
backend -- open `index.html` (or serve the folder with any static file
server) and play.

You wake up in a lobby facility. Walk up to the Shop kiosk to spend
currency on cosmetic skins, the Map Console to browse and play saved
maps, or the Map Editor kiosk to build your own. Each saved map also
gets its own physical door in the lobby -- step through one to start a
round on that map.

Entering a map randomly assigns you a role based on the **Lobby Size**
setting (adjustable in the Map Console): with N simulated players in
the match, the odds of being the Monster are 1/N (4 players = 25%
Monster / 75% Survivor, 10 players = 10%, etc), capped at 30% so
Survivor always stays the more likely role even at the smallest lobby
sizes. Every other slot is filled by an AI bot.

After a round ends, the lobby's map doors and the Map Console's Play
buttons are locked for 30 seconds (shown as a countdown) before another
round can start.

- **Survivor** -- an AI monster hunts you (and any other AI survivor
  bots) through the maze. Survive 5 minutes to earn 10 currency.
  Scattered doors throughout the facility can be closed (E) to block
  the monster for 5 seconds (10 second cooldown after). The monster
  always chases whichever survivor -- you or a bot -- is nearest by
  actual path distance; a caught bot is eliminated but doesn't end your
  round, only getting caught yourself does.
- **Monster** -- you play as the monster, hunting the other AI survivor
  bots through the maze. Catch all of them before time runs out to earn
  20 currency. Bots flee intelligently and will close doors behind
  themselves if you're close.

This was originally designed as a Roblox multiplayer game (a real human
player is picked as the monster each round, everyone else survives or
bots fill empty slots) and was rebuilt from scratch as single-player
browser instead. The Lobby Size / role-odds system is the single-player
substitute for "sometimes you're the monster."

## Map Editor

Open the Map Editor from its lobby kiosk. It's a top-down 2D canvas
editor, independent of the 3D game:

- **Walls / Doors tool** -- click near a cell edge to cycle it
  `wall -> open -> door -> wall`.
- **Place Survivor Spawn / Place Monster Spawn tools** -- click inside a
  cell to place or remove a spawn point. Multiple spawns of each type
  are allowed; one is picked at random each round.
- **Place Light tool** -- click a cell to toggle a point light there,
  rendered in-game alongside the facility's own ambient lighting.
- **Place Decor tool** -- click a cell to cycle a decoration through
  barrel -> crate -> work light -> (none). The work light is a tripod
  prop with a glowing twin-panel head and its own point light.
- **Erase tool** -- click a cell to clear whatever's placed there
  (spawn, light, or decor).
- **Randomize Maze** -- generates a fresh maze (recursive-backtracker)
  as a starting point to hand-edit further.
- **Resize** -- change the grid's width/height, preserving any
  overlapping edges.
- **Save** -- stores the map to `localStorage`, where it shows up in
  the lobby's Map Console and gets its own lobby door.
- **Export JSON / Import JSON** -- download a map as a `.json` file, or
  load one from disk. The map schema is documented at the top of
  `js/maplogic.js`.
- **Load existing map** -- continue editing a previously saved map.

## Controls

- **WASD** -- move
- **Mouse** -- look (the game requests Pointer Lock on click; if your
  browser/context won't grant it, click-and-drag with the mouse works
  as a fallback)
- **Shift** -- run (Survivor role only)
- **Space** -- jump. Pressing it again while still airborne dives
  instead of jumping higher -- a forward lunge with a quick downward
  arc -- followed by a 3 second cooldown before you can dive again
  (you can still jump normally during that cooldown).
- **E** -- interact (open the shop/consoles, close a nearby door)
- **Esc** -- pause / release the mouse

## Skins

Spend 50 currency at the Shop kiosk to roll a random skin from a
weighted rarity pool (same odds Roblox version used):
Usual 30% / Unusual 20% / Interesting 15% / Fascinating 10% /
Magnificent 5% / Immaculate 2.5%.

- **Hazmat skins** -- tint your own first-person view-model hands when
  playing as a Survivor. You start with the Usual Hazmat skin unlocked.
- **Monster skins** -- tint your own view-model claws when playing as
  the Monster. Unlocked monster skins (not just the equipped one) are
  also drawn from at random as the AI monster's appearance when you
  play as a Survivor, so collecting more monster skins adds more
  variety to what hunts you. You start with The Wretch unlocked.

Two seasonal "Christmas" skins exist for each pool (Santa/Elf Hazmat,
Krampus/Yule Husk) and disappear from the roll pool after January 5,
2027.

Equip owned skins from the Wardrobe tab in the shop.

## Tech

Classic (non-module) Three.js, pinned to r149 via a CDN `<script>` tag
-- no bundler, no `import`, so the page works even opened directly via
`file://`. All textures are generated procedurally on a `<canvas>` at
load time; there are no external image/model assets -- including the
first-person gloves, whose worn-rubber look (grain, creases, wet
highlights) is a generated texture rather than a photo. Shadow mapping,
ACES filmic tone mapping, a wetter-looking facility floor, and
higher-resolution procedural textures are enabled for fidelity. As a
Survivor, a CSS vignette overlay frames the view like a gas-mask lens.
Currency, unlocked/equipped skins, the Lobby Size setting, and all
saved maps persist in `localStorage`.

Maps are authored once (by hand in the Map Editor, or generated via its
Randomize Maze button) and replayed as-is -- the facility is no longer
regenerated fresh every round. A map is a grid of per-edge
wall/open/door states (see `js/maplogic.js`), built into 3D geometry
and a pathfinding adjacency graph by `js/game.js`'s `buildFacility`.

- `js/maplogic.js` -- pure, DOM/THREE-independent map data model,
  BFS pathfinding, role-odds math, and `localStorage` map CRUD. Has no
  dependency on the 3D game and is unit-tested directly in the browser
  via `tests.html` (open it and check for the PASS/FAIL summary --
  there's no Node.js-based test runner in this project).
- `js/editor.js` -- the 2D map editor UI (plain `<canvas>` + DOM
  toolbar), depends only on `js/maplogic.js`.
- `js/game.js` -- the 3D game itself. The AI monster re-paths every
  half second via BFS toward whichever survivor (the player or a bot)
  is nearest by actual path length, treating a currently-closed door as
  a blocked edge. AI survivor bots flee using a BFS distance field
  flood-filled from whatever they're fleeing (the monster's cell when
  you're a Survivor, your own cell when you're the Monster), greedily
  stepping toward whichever open neighbor cell is farthest from it.
