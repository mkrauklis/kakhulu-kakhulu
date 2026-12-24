# Kakhulu Kakhulu

A single-player, browser-based horror-survival game. No build step, no
backend -- open `index.html` (or serve the folder with any static file
server) and play.

You wake up in a lobby facility. Walk up to the Shop kiosk to spend
currency on cosmetic skins, or the Map Console to browse and play saved
maps. Each saved map also gets its own physical door in the lobby --
step through one to start a round on that map.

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

## Testing

Add `?role=monster` or `?role=survivor` to the URL to force that role on
every round instead of rolling it against Lobby Size -- useful for
checking a model/visual change without repeatedly re-entering a map and
waiting out the post-round cooldown for the dice to land right.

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

Three.js r149, loaded as an ES module via an import map in `index.html`
(`"three"` / `"three/examples/jsm/"` both resolve to a pinned
`unpkg.com` CDN build) so `js/game.js` can `import` `GLTFLoader`
directly -- no bundler, still no build step, but the page now needs to
be served over http(s) rather than opened directly via `file://`
(`js/maplogic.js` stays a classic script and is unaffected). Crates,
barrels, walls, floors, and door frames use real CC0 PBR photo
textures (diffuse/normal/roughness/metalness) from Poly Haven, tiled
onto procedural geometry -- see `textures/CREDITS.md`. The Survivor-
round monster is a real CC0 rigged glTF character (Kay Lousberg's
KayKit Skeletons "Minion", `models/kaykit-skeletons/`), reskinned per
MONSTER_SKINS by recoloring its body/eye materials and eye-glow light
rather than swapping meshes, with its walk cycle retargeted from
KayKit's separate shared-rig animation pack via a plain
`THREE.AnimationMixer` (same bone names, no extra retargeting code
needed). The first-person gloves and ceilings still use textures
generated procedurally on a `<canvas>` at load time. Shadow mapping,
ACES filmic tone mapping, a wetter-looking facility floor, and
higher-resolution procedural textures are enabled for fidelity. As a
Survivor, a CSS vignette overlay frames the view like a gas-mask lens.
Currency, unlocked/equipped skins, the Lobby Size setting, and all
saved maps persist in `localStorage`.

Maps are static, saved JSON and replayed as-is -- the facility is no
longer regenerated fresh every round. A map is a grid of per-edge
wall/open/door states (see `js/maplogic.js`), built into 3D geometry
and a pathfinding adjacency graph by `js/game.js`'s `buildFacility`.

- `js/maplogic.js` -- pure, DOM/THREE-independent map data model,
  BFS pathfinding, role-odds math, and `localStorage` map CRUD. Has no
  dependency on the 3D game and is unit-tested directly in the browser
  via `tests.html` (open it and check for the PASS/FAIL summary --
  there's no Node.js-based test runner in this project).
- `js/game.js` -- the 3D game itself. The AI monster re-paths every
  half second via BFS toward whichever survivor (the player or a bot)
  is nearest by actual path length, treating a currently-closed door as
  a blocked edge. AI survivor bots flee using a BFS distance field
  flood-filled from whatever they're fleeing (the monster's cell when
  you're a Survivor, your own cell when you're the Monster), greedily
  stepping toward whichever open neighbor cell is farthest from it.
