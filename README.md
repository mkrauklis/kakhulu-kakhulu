# Kakhulu Kakhulu

A scripted Roblox asymmetric horror-survival game: everyone starts as a
hazmat-suited worker in a lobby, one player is picked as the monster each
round, and survivors try to last 5 minutes inside a maze-like facility by
hiding, running, and slamming doors shut behind them.

**Known limitation up front:** none of this has been visually playtested
in actual Roblox Studio (no Studio available in this environment) -- it
was written carefully and self-reviewed for logic bugs, but a real
in-Studio pass is the next step before this is "done." See **Known
limitations** at the bottom for specifics.

## What's built

- **Lobby** (`LobbyBuilder.server.lua`) -- a big room (~courtroom-sized)
  with red rusty barrels scattered around, 12 spawn points, and a shop
  kiosk. Everyone starts and returns here between rounds.
- **Facility** (`FacilityBuilder.server.lua`) -- a randomized 5x5 maze
  (recursive-backtracker algorithm, regenerates every server start) with
  corridors, scattered debris, flickering lights, and a void kill-plane
  underneath as a safety net.
- **Closable doors** (`DoorSystem.server.lua`) -- about a third of the
  maze's openings get a sliding door instead of a plain gap. Trigger its
  ProximityPrompt to slam it shut: stays closed 5 seconds, slides back
  open, then a 10 second cooldown before it can be closed again.
- **Round loop** (`GameManager.server.lua`) -- picks a random connected
  player as the monster each round (slightly faster, `WalkSpeed` 19 vs the
  base 16), fills remaining survivor slots with bots up to 4 total,
  teleports everyone into the facility, runs a 5-minute timer with
  distance-based catch detection, pays out currency, and returns everyone
  to the lobby for a 10-second intermission.
- **Survivor bots** (`BotManager.server.lua`) -- blank R15 NPC rigs (no
  asset IDs, so no network dependency) that flee the monster when within
  40 studs, else wander randomly. Straight-line `Humanoid:MoveTo()`, not
  real pathfinding -- see limitations.
- **Hazmat appearance** (`HazmatAppearance.server.lua`) -- every
  character's own avatar clothing is stripped and replaced with a tinted
  suit, a dark full-face respirator visor with two filter canisters, and
  a backpack oxygen tank, matching the reference "hazmat guy in a
  facility" look. The tint color (and an optional seasonal hat) comes
  from whichever hazmat skin is equipped.
- **Monster appearance** (`MonsterAppearance.server.lua`) -- whichever
  real player is picked as the monster gets their equipped monster skin
  applied (body-scale changes, color/material tint, glowing eyes, and
  horns/antlers/crest/mouth accessories depending on the skin), reverted
  back to their normal hazmat look once the round ends.
- **Currency & skin gacha** (`CurrencyAndShop.server.lua`) -- DataStore-
  backed currency per player. Win a round as a survivor: +10. Win as the
  monster: +20. Skins aren't picked directly -- paying 50 currency rolls
  one random skin from a weighted rarity pool (separate pools for hazmat
  and monster skins). Equipping an already-owned skin is free, from the
  Wardrobe tab.
- **Shop UI** (`ShopUI.client.lua`) -- opened via the lobby kiosk's
  ProximityPrompt. Shop tab rolls (with live rarity odds shown); Wardrobe
  tab equips anything already owned.
- **Match HUD** (`MatchHud.client.lua`) -- the timer / "MATCH IN
  PROGRESS" / "N Survivors Left" banner, driven by round-state broadcasts.

## Skins

### Hazmat skins (worn as a survivor)

| Skin | Rarity | Roll weight |
|---|---|---|
| Usual Hazmat (starter, free) | Usual | 30 |
| Unusual Hazmat | Unusual | 20 |
| Interesting Hazmat | Interesting | 15 |
| Fascinating Hazmat | Fascinating | 10 |
| Magnificent Hazmat | Magnificent | 5 |
| Immaculate Hazmat | Immaculate | 2.5 |
| Santa Hazmat *(Christmas, gone after Jan 5 2027)* | Fascinating | 10 |
| Elf Hazmat *(Christmas, gone after Jan 5 2027)* | Interesting | 15 |

### Monster skins (worn when picked as the monster)

| Skin | Rarity | Roll weight |
|---|---|---|
| The Wretch (starter, free) -- gaunt, oversized skull, gaping mouth | Usual | 30 |
| The Husk -- pale, tall, hollow-eyed | Unusual | 20 |
| Xenohunter -- dark armored alien, cyan glow | Interesting | 15 |
| Krampus *(Christmas, gone after Jan 5 2027)* -- horned, red-eyed | Interesting | 15 |
| Yule Husk *(Christmas, gone after Jan 5 2027)* -- icy, antlered, blue glow | Unusual | 20 |

Weights are relative, not percentages that need to add to 100 -- a roll
picks a point in `[0, pool's total weight)` and walks the cumulative sum.
A skin's odds are `weight / (sum of weights of every skin currently
available in that pool)`, which is exactly what the Shop tab displays
live.

Christmas skins are never taken away once unlocked -- `expiresAt` (Jan 5
2027, interpreted as UTC by `os.time`) only removes them from future
rolls, checked fresh on every roll in `CurrencyAndShop.server.lua`'s
`isAvailable()`/`rollFromPool()`.

## Setup

### Option A: Rojo (recommended)

1. Install [Rojo](https://rojo.space/) (VS Code extension or CLI) and the
   matching Roblox Studio plugin.
2. Open this folder, run `rojo serve`, connect from Studio's Rojo plugin.
   `default.project.json` maps `src/ServerScriptService` and
   `src/StarterPlayer/StarterPlayerScripts` into the right services.

### Option B: Manual copy-paste into Studio

1. Create a `Script` under `ServerScriptService` for each `.server.lua`
   file in `src/ServerScriptService/`, named to match, and paste its
   contents in.
2. Create a `LocalScript` under `StarterPlayer > StarterPlayerScripts`
   for each `.client.lua` file in `src/StarterPlayer/StarterPlayerScripts/`,
   named to match, and paste its contents in.
3. Nothing else needs manual setup -- remotes, the lobby, the facility,
   and every door are all built by the scripts themselves at server
   start.

### Enabling DataStores (currency persistence)

Currency and skins are saved via `DataStoreService`. In Studio, enable
**Game Settings > Security > Enable Studio Access to API Services** (or
just publish the game -- DataStores work automatically once live).
Without this, currency still works for the session but won't be saved
between test runs (`GetAsync`/`SetAsync` calls fail silently via `pcall`
and fall back to a fresh 0-currency profile).

## Tuning

- **Round length / intermission**: `ROUND_DURATION` / `INTERMISSION_DURATION`
  in `GameManager.server.lua`.
- **Monster speed edge**: `MONSTER_WALKSPEED` vs `BASE_WALKSPEED` in the
  same file (currently 19 vs 16 -- about 19% faster).
- **Door timing**: `CLOSED_DURATION` / `COOLDOWN_DURATION` in
  `DoorSystem.server.lua` (currently 5s closed / 10s cooldown, as specced).
- **Maze size / door frequency**: `GRID`, `CELL_SIZE`, `DOOR_CHANCE` in
  `FacilityBuilder.server.lua`.
- **Survivor bot count**: `TARGET_SURVIVOR_COUNT` in `GameManager.server.lua`.
- **Roll price / rarity weights**: `ROLL_PRICE` and each skin's `weight`
  in `CurrencyAndShop.server.lua` / `MonsterAppearance.server.lua`.

## Known limitations

- **Not yet playtested in Studio.** Every script was carefully
  self-reviewed (including a pass specifically hunting for logic bugs,
  not just syntax) but none of it has actually been run in the real
  engine. Expect some amount of in-Studio polish/debugging before this
  plays well.
- **Bot AI is simple.** Bots flee/wander via straight-line
  `Humanoid:MoveTo()`, not `PathfindingService` -- a bot can get stuck on
  a wall corner it would need to path around. Fine for testing the round
  loop solo; a real pathfinding pass would make bots feel much smarter.
- **Monster is always a real player.** If only one real player is
  connected, they'll be the monster every round (there's no one else to
  rotate the role to) -- bots never become the monster.
- **A survivor leaving mid-round isn't specially handled.** The round
  loop guards against `nil` characters/HumanoidRootParts everywhere it
  touches a player, so it shouldn't error, but there's no explicit
  "replace a disconnected survivor" logic.
- **Catch detection is a 6-stud distance check every 0.3 seconds**, not a
  touch/hitbox event -- simple and robust, but a fast-moving catch right
  at the edge of that radius could feel slightly inconsistent. Tune
  `CATCH_RADIUS`/`STEP` in `GameManager.server.lua` if it feels off.
- **No Lua interpreter/linter was available in this environment** (no
  `luacheck`/`lua5.1`), so every file was manually read through for
  syntax and Roblox API correctness rather than executed.
