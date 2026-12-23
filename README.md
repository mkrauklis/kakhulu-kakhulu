# Kakhulu Kakhulu

A single-player, browser-based horror-survival game. No build step, no
backend -- open `index.html` (or serve the folder with any static file
server) and play.

You wake up in a lobby facility. Walk up to the Shop kiosk to spend
currency on cosmetic skins, or step through one of the two glowing
doorways to start a round in a freshly generated maze facility:

- **Survivor Mode** -- an AI monster hunts you through the maze. Survive
  5 minutes to earn 10 currency. Scattered doors throughout the facility
  can be closed (E) to block the monster for 5 seconds (10 second
  cooldown after).
- **Monster Mode** -- you play as the monster, hunting 4 AI survivor
  bots through the maze. Catch all of them before time runs out to earn
  20 currency. Bots flee intelligently and will close doors behind
  themselves if you're close.

This was originally designed as a Roblox multiplayer game (a real human
player is picked as the monster each round, everyone else survives or
bots fill empty slots) and was rebuilt from scratch as single-player
browser instead. Survivor Mode and Monster Mode are the single-player
substitute for "sometimes you're the monster" -- both keep the original
design's two reward amounts meaningful.

## Controls

- **WASD** -- move
- **Mouse** -- look (the game requests Pointer Lock on click; if your
  browser/context won't grant it, click-and-drag with the mouse works
  as a fallback)
- **Shift** -- run (Survivor Mode only)
- **E** -- interact (open the shop, close a nearby door)
- **Esc** -- pause / release the mouse

## Skins

Spend 50 currency at the Shop kiosk to roll a random skin from a
weighted rarity pool (same odds Roblox version used):
Usual 30% / Unusual 20% / Interesting 15% / Fascinating 10% /
Magnificent 5% / Immaculate 2.5%.

- **Hazmat skins** -- tint your own first-person view-model hands in
  Survivor Mode. You start with the Usual Hazmat skin unlocked.
- **Monster skins** -- tint your own view-model claws in Monster Mode.
  Unlocked monster skins (not just the equipped one) are also drawn
  from at random as the AI monster's appearance when you play Survivor
  Mode, so collecting more monster skins adds more variety to what
  hunts you. You start with The Wretch unlocked.

Two seasonal "Christmas" skins exist for each pool (Santa/Elf Hazmat,
Krampus/Yule Husk) and disappear from the roll pool after January 5,
2027.

Equip owned skins from the Wardrobe tab in the shop.

## Tech

Classic (non-module) Three.js, pinned to r149 via a CDN `<script>` tag
-- no bundler, no `import`, so the page works even opened directly via
`file://`. All textures are generated procedurally on a `<canvas>` at
load time; there are no external image/model assets. Currency and
unlocked/equipped skins persist in `localStorage`.

The facility is a fresh recursive-backtracker maze generated every
round. The AI monster in Survivor Mode re-paths toward the player via
BFS every half second (treating a currently-closed door as a blocked
edge); AI survivor bots in Monster Mode flee using a BFS distance field
flood-filled from the monster's (the player's) position, greedily
stepping toward whichever open neighbor cell is farthest from it.
