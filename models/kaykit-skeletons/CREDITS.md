# Model credits

CC0 (public domain, no attribution required) from Kay Lousberg's
[KayKit Character Pack: Skeletons](https://kaylousberg.itch.io/kaykit-skeletons)
-- see `License.txt` in this directory for the full license text.

| Files | Used for |
|---|---|
| `Skeleton_Minion.glb` | the Survivor-round monster (`buildMonsterMeshFromModel` in `js/game.js`) |
| `Rig_Medium_MovementBasic.glb` | shared-rig walk animation (`Walking_B`), retargeted onto `Skeleton_Minion.glb` via a plain `THREE.AnimationMixer` -- same bone names across the whole KayKit "Rig_Medium" character family, no extra retargeting code needed |

The pack's other 3 free character variants (Mage, Rogue, Warrior) and
weapon/prop assets aren't used by this game and were left out of the
repo to avoid shipping dead weight -- re-download the pack if one is
ever wanted.
