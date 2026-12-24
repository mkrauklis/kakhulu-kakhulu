# Model credits

"Character_Hazmat" from Quaternius's **Toon Shooter Kit**
(https://quaternius.com -- see `License.txt` in this directory for the
full license text). Quaternius's own license isn't CC0 (it's a custom
"Quaternius License"), but it permits exactly this project's use: free
for personal/commercial use, no attribution required, incorporate the
asset into a game and ship that game -- the one thing it disallows is
redistributing the raw asset itself as a standalone asset pack, which
this isn't.

Downloaded via https://app.cinevva.com (a third-party mirror that
re-hosts Quaternius's CC-adjacent assets as plain, directly-downloadable
GLB files, crediting the original creator) rather than from
quaternius.com or poly.pizza directly -- both of those gate their actual
download click behind client-side anti-bot logic that this project's
tooling couldn't get past; cinevva's CDN serves the same file as a plain
URL. Re-fetch from `https://cdn.cinevva.com/assets/packs/quaternius/toon-shooter-kit/Character_Hazmat.glb`
if this file is ever lost, or go straight to quaternius.com/poly.pizza
by hand if cinevva ever disappears.

| Files | Used for |
|---|---|
| `Character_Hazmat.glb` | the Survivor-round hazmat character's real body (`buildHazmatMeshFromModel` in `js/game.js`) and, cropped to just the arm-weighted triangles of the same skinned mesh, the first-person view-model hands (replacing the old fully-procedural capsule/sphere `buildGloveGroup`) |

The file bundles the character alongside a full set of pickup-weapon
props (AK, Shotgun, Pistol, Knife, Shovel, etc. -- every weapon in the
Toon Shooter Kit, attached to the same rig's hand bone so any of them
can be equipped) that this game doesn't use; they're left in the GLB
(simplest to just not instantiate those nodes) rather than hand-edited
out, since this project doesn't have a 3D editing tool in its pipeline
to re-export a trimmed copy.
