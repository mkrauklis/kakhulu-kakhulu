/* Kakhulu Kakhulu -- single-player browser version. This is now a
 * type="module" script (see index.html's own comment for why: real
 * glTF character models need GLTFLoader, which three.js only ships as
 * an ES module addon) -- js/maplogic.js stays a classic script (loaded
 * first, see index.html) and is read off window.KKMapLogic as before.
 *
 * Originally scoped as a Roblox multiplayer game (a real human monster,
 * real survivor players), then redirected to a single-player browser
 * build. There's no backend/matchmaking here, so "every round a monster
 * is chosen" is modeled as a per-round role roll against a configurable
 * "Lobby Size" (how many simulated players are in this match): odds of
 * being the Monster are exactly 1/lobbySize, and every other slot is
 * filled by an AI survivor bot -- see js/maplogic.js's pickRole /
 * survivorBotCount for the pure, unit-tested version of this math.
 *
 * Maps are static, saved JSON (see js/maplogic.js's map data model) and
 * loaded by name through a lobby door -- there's no in-browser map
 * editor; js/maplogic.js documents the edge-grid map schema this file
 * consumes.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeBufferGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';

function boot() {

const K = window.KKMapLogic;

// Testing aid: ?role=monster or ?role=survivor in the URL forces that
// role on every round instead of rolling it, so a model/visual change
// can be checked immediately without repeatedly re-entering a map and
// waiting out the post-round cooldown for the dice to land right.
const DEBUG_FORCE_ROLE = new URLSearchParams(window.location.search).get('role');

const scene = new THREE.Scene();
scene.background = makeSkyGradientTexture('#05060a', '#14151c');

const EYE_H = 1.65;
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 150);
let yaw = 0, pitch = 0;
camera.position.set(0, EYE_H, 2);
camera.rotation.order = 'YXZ';
scene.add(camera); // so attached view-model hands (camera.add(...)) actually render

// powerPreference hints Chrome/Edge/Firefox to pick the discrete GPU on a
// hybrid-graphics (Optimus) laptop instead of defaulting to the weaker
// integrated one -- without this the browser often defaults to whichever
// GPU is set as its own power-saving choice.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.getElementById('game-root').appendChild(renderer.domElement);
renderer.domElement.classList.add('game-canvas');
function resizeRenderer() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
resizeRenderer();
window.addEventListener('resize', resizeRenderer);

scene.add(new THREE.AmbientLight(0x3a3a48, 0.55));
const sun = new THREE.DirectionalLight(0xccd6ff, 0.55);
sun.position.set(12, 30, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -20; sun.shadow.camera.right = 20;
sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
scene.add(sun);

function enableShadows(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

function makeSkyGradientTexture(topHex, bottomHex) {
  const w = 8, h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(canvas);
}

function distanceXZ(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/* ================= real (CC0) PBR texture materials ================= */
// Unlike most materials in this file (still procedurally generated on a
// <canvas>, see below -- ceilings and the small metal/emissive door
// trim details), crates, barrels, walls, floors, and door frames use
// real downloaded photo textures under textures/ -- diffuse + OpenGL-
// convention normal + roughness (+ metalness, for metal_plate_02) maps,
// all CC0 (public domain, no attribution required) from Poly Haven; see
// textures/CREDITS.md for the exact source page of each. A flat-colored
// box read as an obviously fake "shaded primitive" even with shadows
// on; real surface detail (grain, rust, grout lines, scratches) is what
// actually sells a prop or surface as solid.
const textureLoader = new THREE.TextureLoader();
function loadTiledTexture(url, repeatX, repeatY, isColorMap) {
  const tex = textureLoader.load(url);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY != null ? repeatY : repeatX);
  if (isColorMap) tex.encoding = THREE.sRGBEncoding;
  return tex;
}
// baseName_diff/_nor_gl/_rough(/_metal)_1k.jpg under textures/, tiled
// repeatX x repeatY times. A fresh set of Texture instances is created
// per call (never cached/shared) since each surface this is used on
// needs its own repeat count sized to its own real-world span.
function makePbrMaterial(baseName, repeatX, repeatY, opts) {
  opts = opts || {};
  const mat = new THREE.MeshStandardMaterial({
    map: loadTiledTexture(`textures/${baseName}_diff_1k.jpg`, repeatX, repeatY, true),
    normalMap: loadTiledTexture(`textures/${baseName}_nor_gl_1k.jpg`, repeatX, repeatY),
    roughnessMap: loadTiledTexture(`textures/${baseName}_rough_1k.jpg`, repeatX, repeatY),
    roughness: opts.roughness != null ? opts.roughness : 1,
    metalness: opts.metalness || 0,
  });
  if (opts.metalMap) mat.metalnessMap = loadTiledTexture(`textures/${baseName}_metal_1k.jpg`, repeatX, repeatY);
  return mat;
}
// Shared (one Texture/material instance reused everywhere) since every
// crate/barrel/door-frame is roughly the same real-world scale, unlike
// walls/floors below which each need their own per-surface repeat.
const sharedBarrelMat = makePbrMaterial('rusty_metal_02', 1, 1, { metalness: 0.5 });
const sharedDoorFrameMat = makePbrMaterial('metal_plate_02', 2, 2, { metalness: 0.8, metalMap: true });

// A styled sci-fi supply crate (direct reference: a red trunk-shaped case
// with white corner/strap trim, rivets, and a handle) built entirely from
// primitives -- a wide low body plus corner posts, top-and-bottom straps,
// and a front handle, each its own material group on ONE merged geometry
// so every crate instance is still a single draw call. Built once at
// unit size and reused (via per-instance .scale) everywhere a crate
// appears: the lobby's two floating shop crates, every random facility
// decor crate, and every author-placed decor crate -- replacing the
// former plain wood-textured cube.
const crateBodyMat = new THREE.MeshStandardMaterial({ color: 0xa3271e, roughness: 0.55, metalness: 0.25 });
const crateTrimMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.5, metalness: 0.15 });
const crateHandleMat = new THREE.MeshStandardMaterial({ color: 0x241f1c, roughness: 0.6, metalness: 0.4 });
const styledCrateGeo = (() => {
  const w = 1, h = 0.62, d = 0.8, trimW = 0.1;
  const geos = [new THREE.BoxGeometry(w, h, d)]; // group 0: body
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.BoxGeometry(trimW, h * 1.03, trimW);
      post.translate(sx * (w / 2 - trimW / 2), 0, sz * (d / 2 - trimW / 2));
      geos.push(post); // groups 1-4: corner posts
    }
  }
  for (const sz of [-1, 1]) {
    const strap = new THREE.BoxGeometry(w * 1.02, h * 0.16, 0.06);
    strap.translate(0, 0, sz * (d / 2 - 0.04));
    geos.push(strap); // groups 5-6: front/back straps
  }
  const handle = new THREE.BoxGeometry(w * 0.3, h * 0.26, 0.06);
  handle.translate(0, -h * 0.05, d / 2 + 0.02);
  geos.push(handle); // group 7: handle
  return mergeBufferGeometries(geos, true);
})();
const styledCrateMats = [
  crateBodyMat,
  crateTrimMat, crateTrimMat, crateTrimMat, crateTrimMat,
  crateTrimMat, crateTrimMat,
  crateHandleMat,
];
function buildStyledCrate(size) {
  const mesh = new THREE.Mesh(styledCrateGeo, styledCrateMats);
  mesh.scale.setScalar(size);
  return mesh;
}

/* ================= real (CC0) glTF monster model ================= */
// "The Minion" from Kay Lousberg's KayKit Character Pack: Skeletons
// (CC0, kaylousberg.com -- see models/kaykit-skeletons/License.txt),
// reskinned at runtime per the existing MONSTER_SKINS gacha (recolor
// the body material, recolor+relight the glowing-eyes material) rather
// than swapping meshes per skin. Walk cycle is retargeted from Kay
// Lousberg's separate shared "Rig_Medium" animation set -- the character
// and the animation glb both use the same bone names, so three.js's
// AnimationMixer can just play the clip directly on this model's own
// skeleton with no manual retargeting step.
//
// Only one monster exists at a time in this single-player game (never
// two rounds' worth of monsters alive simultaneously), so the loaded
// template is reused/reparented/repainted in place each round rather
// than cloned -- plain Object3D.clone() doesn't correctly re-bind a
// SkinnedMesh's skeleton anyway (that needs three/addons' SkeletonUtils,
// not worth adding for a model this project never needs two copies of).
const gltfLoader = new GLTFLoader();
let monsterModel = null; // { root, skeletonMat, glowMat, walkClip, mixer, eyeLight }
Promise.all([
  new Promise((resolve, reject) => gltfLoader.load('models/kaykit-skeletons/Skeleton_Minion.glb', resolve, undefined, reject)),
  new Promise((resolve, reject) => gltfLoader.load('models/kaykit-skeletons/Rig_Medium_MovementBasic.glb', resolve, undefined, reject)),
]).then(([charGltf, animGltf]) => {
  const root = charGltf.scene;
  let skeletonMat = null, glowMat = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (o.material.name === 'skeleton') skeletonMat = o.material;
    else if (o.material.name === 'Glow') glowMat = o.material;
    // Jaw (a visible mouth) and Cloak (its texture samples a rust-orange
    // swatch off the pack's shared palette atlas, fighting the pale-skin
    // tint below) don't match the "pale, no mouth" look wanted here.
    if (o.name === 'Skeleton_Minion_Jaw' || o.name === 'Skeleton_Minion_Cloak') o.visible = false;
  });
  glowMat.emissiveIntensity = 1.5;
  // Stretch key limb/torso bones along their own local Y (each bone's
  // length axis in this rig) for a long, lanky silhouette -- found by
  // trial in the browser console. The original, much milder pass here
  // (1.15-1.2x on everything) still read as short and stocky (direct
  // report, with a screenshot: "it is short and stalky... update the
  // model to be long and lanky") -- the legs especially, since this
  // rig's thigh/shin bones are quite short in their own rest pose, so a
  // small multiplier barely moved the feet at all. Pushed much further
  // here, legs most of all, with the head *shrunk* to read as a small
  // skull atop a long body rather than a big head dominating a short one.
  function stretchBone(name, factor) {
    const bone = root.getObjectByName(name);
    if (bone) bone.scale.y = factor;
  }
  function scaleBoneUniform(name, factor) {
    const bone = root.getObjectByName(name);
    if (bone) bone.scale.set(factor, factor, factor);
  }
  stretchBone('chest', 1.3);
  stretchBone('spine', 1.4);
  for (const side of ['l', 'r']) {
    // Arm stretch compounds down the chain (upperarm's own scale also
    // stretches lowerarm's position offset, and that stretches the
    // hand's), and the whole chain is rotated ~90 deg off the spine so
    // "along the bone's own Y" reads as world-sideways reach -- the
    // original 1.45/1.35 here (~2x combined) put the hands almost two
    // body-heights out to each side in a T-pose, reading as a broken/
    // glitched model rather than an intentionally long-limbed one
    // (direct report: "the monster and player models look pretty bad").
    // Dialled back to a combined ~1.3x, which still reads as noticeably
    // longer-armed than the model's own rest pose without the T-pose
    // turning into a horizontal line.
    stretchBone('upperarm' + side, 1.15);
    stretchBone('lowerarm' + side, 1.12);
    stretchBone('upperleg' + side, 2.0);
    stretchBone('lowerleg' + side, 1.9);
  }
  scaleBoneUniform('head', 0.68);
  // Every one of those stretches compounds down the chain (a bone's own
  // scale also stretches its children's position offsets), so the feet
  // end up well below floor level unless corrected -- measure where they
  // actually landed and shift the *scene container* (not any bone -- see
  // the scale-track note below for why) up by exactly that much so the
  // feet still meet the floor at y=0, however these factors get tuned.
  root.updateMatrixWorld(true);
  const footWorldPos = new THREE.Vector3();
  root.getObjectByName('footl').getWorldPosition(footWorldPos);
  root.position.y -= footWorldPos.y;
  root.updateMatrixWorld(true);
  const walkClip = animGltf.animations.find((a) => a.name === 'Walking_B');
  // This rig's exported walk clip carries a (constant, identity-valued --
  // confirmed by sampling it) .scale track for *every* bone, left over
  // from however it was authored/exported. AnimationMixer applies every
  // track it has a binding for every frame, so without this the mixer
  // would silently reset every bone back to scale 1 the instant the clip
  // starts playing, undoing the stretch above the moment the monster
  // actually moves -- this is almost certainly why the original (milder)
  // stretch pass here never visibly took effect in real gameplay despite
  // being applied once at load time. Position/quaternion tracks (the
  // actual walk motion, plus root's own walk-bob) are left untouched.
  walkClip.tracks = walkClip.tracks.filter((t) => !t.name.endsWith('.scale'));
  const eyeLight = new THREE.PointLight(0xffffff, 1.2, 5);
  // Local offset to the model's own eye sockets, re-measured for the
  // taller/shrunken-head proportions above (was (0, 1.64, 0.26) before).
  eyeLight.position.set(0, 2.37, 0.17);
  root.add(eyeLight);
  monsterModel = { root, skeletonMat, glowMat, walkClip, mixer: null, eyeLight };
}).catch((err) => console.error('Monster model failed to load, falling back to the procedural mesh:', err));

/* ================= real glTF hazmat survivor model ================= */
// "Character_Hazmat" from Quaternius's Toon Shooter Kit (see
// models/quaternius-hazmat/CREDITS.md for the source/license -- it's not
// CC0, but its terms permit exactly this: ship it as part of this game).
// Used two ways from the one loaded template:
//  - Survivor bots (buildHazmatMeshFromModel): the full rigged body,
//    cloned per bot via SkeletonUtils since (unlike the single monster)
//    several can be alive on screen at once.
//  - The first-person view-model hands (buildHazmatArmsViewModel): the
//    SAME body mesh's geometry, but filtered down to only the triangles
//    whose dominant skin weight belongs to an arm/hand bone (see
//    filterSkinnedMeshToBones) -- this project has no 3D editing tool to
//    cut "just the arms" out of a single-mesh body by hand, so the cut is
//    done in code instead, off the real skin weights already baked into
//    the file. The filtered mesh still carries the model's full skeleton,
//    so the kit's own "_Shoot" animations (arms raised, as if aiming a
//    weapon this game doesn't actually give the player) double as a
//    ready-made first-person idle/walk pose.
function filterSkinnedMeshToBones(sourceMesh, boneNameSet) {
  const skeleton = sourceMesh.skeleton;
  const boneAllowed = skeleton.bones.map((b) => boneNameSet.has(b.name));
  const geom = sourceMesh.geometry;
  // Raw .array indexing rather than getComponent (which -- confirmed
  // against three.js r149's own source -- is a Vector2 method, not a
  // BufferAttribute one): works the same for a plain or normalized
  // attribute, and only relative weight order matters here anyway.
  const skinIndexAttr = geom.attributes.skinIndex;
  const skinWeightAttr = geom.attributes.skinWeight;
  const vertexCount = geom.attributes.position.count;
  const vertexAllowed = new Uint8Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    let bestW = -1, bestB = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeightAttr.array[i * skinWeightAttr.itemSize + k];
      if (w > bestW) { bestW = w; bestB = skinIndexAttr.array[i * skinIndexAttr.itemSize + k]; }
    }
    vertexAllowed[i] = boneAllowed[bestB] ? 1 : 0;
  }
  const srcIndex = geom.index.array;
  const newIndex = [];
  for (let i = 0; i < srcIndex.length; i += 3) {
    const a = srcIndex[i], b = srcIndex[i + 1], c = srcIndex[i + 2];
    // Keep a triangle only when all 3 corners are arm-dominant -- a
    // partial triangle at the shoulder seam is dropped rather than left
    // stretching back toward the (invisible) torso.
    if (vertexAllowed[a] && vertexAllowed[b] && vertexAllowed[c]) newIndex.push(a, b, c);
  }
  const newGeom = geom.clone();
  newGeom.setIndex(newIndex);
  const mesh = new THREE.SkinnedMesh(newGeom, sourceMesh.material);
  mesh.bindMode = sourceMesh.bindMode;
  mesh.bind(skeleton, sourceMesh.bindMatrix);
  return mesh;
}
const HAZMAT_WEAPON_NODE_NAMES = [
  'AK', 'GrenadeLauncher', 'Knife_1', 'Knife_2', 'Pistol', 'Revolver', 'Revolver_Small',
  'RocketLauncher', 'ShortCannon', 'Shotgun', 'Shovel', 'SMG', 'Sniper', 'Sniper_2',
];
const HAZMAT_ARM_BONE_NAMES = new Set([
  'ShoulderL', 'UpperArmL', 'LowerArmL', 'Pinky1L', 'Pinky2L', 'Pinky3L', 'Middle1L', 'Middle2L',
  'Middle3L', 'Index1L', 'Index2L', 'Index3L', 'Thumb1L', 'Thumb2L',
  'ShoulderR', 'UpperArmR', 'LowerArmR', 'Pinky1R', 'Pinky2R', 'Pinky3R', 'Middle1R', 'Middle2R',
  'Middle3R', 'Index1R', 'Index2R', 'Index3R', 'Thumb1R', 'Thumb2R',
]);
let hazmatModel = null; // { root, animations, groundOffset, armsRoot, mainMatName }
gltfLoader.load('models/quaternius-hazmat/Character_Hazmat.glb', (gltf) => { // onLoad; onError is the 4th arg below, GLTFLoader.load isn't promise-returning
  const root = gltf.scene;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  for (const name of HAZMAT_WEAPON_NODE_NAMES) {
    const node = root.getObjectByName(name);
    if (node) node.visible = false;
  }
  root.updateMatrixWorld(true);
  const footPos = new THREE.Vector3();
  root.getObjectByName('FootL').getWorldPosition(footPos);

  // Build the arms-only view-model once, from its own full SkeletonUtils
  // clone of the template (so it has its own independent, already-correctly-
  // bound skeleton to animate -- no manual bone remapping needed) with each
  // body mesh swapped for its filtered, arm-only cut in place. Only ever
  // built once since there's only ever one first-person view-model.
  const armsSkeletonRoot = cloneSkeleton(root);
  for (const name of ['Cube002', 'Cube002_1', 'Cube002_2']) { // the body (non-head) skinned meshes
    const orig = armsSkeletonRoot.getObjectByName(name);
    if (!orig) continue;
    const filtered = filterSkinnedMeshToBones(orig, HAZMAT_ARM_BONE_NAMES);
    filtered.name = orig.name;
    orig.parent.add(filtered);
    orig.parent.remove(orig);
  }
  // The head meshes and every weapon prop stay in the hierarchy (so the
  // same skeleton/animations still work) but shouldn't render here --
  // only arm/hand geometry belongs in a first-person view.
  for (const name of ['Cube006', 'Cube006_1', ...HAZMAT_WEAPON_NODE_NAMES]) {
    const node = armsSkeletonRoot.getObjectByName(name);
    if (node) node.visible = false;
  }

  hazmatModel = {
    root, animations: gltf.animations, groundOffset: -footPos.y, armsRoot: armsSkeletonRoot,
  };

  // viewModelGroup is built synchronously at module load (see
  // buildViewModel()'s own call below) and this GLTFLoader callback fires
  // well after that -- so swap the procedural gloves for the real
  // view-model hands here, once they're actually ready, rather than
  // buildViewModel() waiting on or guessing at a load that hasn't
  // resolved yet.
  const hazmatArms = buildHazmatArmsViewModel(); // comes pre-positioned, see its own comment
  viewModelGroup.add(hazmatArms);
  viewModelGroup.userData.hazmatArms = hazmatArms;
  applyViewModelSkin();
  // The lobby's idle wander bots (see spawnLobbyBots) were already built
  // with the procedural placeholder if buildLobby() ran before this load
  // resolved, which it normally does -- rebuild them now that the real
  // model is ready.
  if (lobbyGroup) spawnLobbyBots();
}, undefined, (err) => console.error('Hazmat survivor model failed to load, falling back to the procedural mesh:', err));

/* ================= procedural canvas textures ================= */
// No external image assets -- same "no build step" convention as the
// sky gradient above, just for ceilings and small trim/detail materials.

function makeMottledTexture(baseHex, opts) {
  opts = opts || {};
  const size = opts.size || 384;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  const speckles = opts.speckles !== undefined ? opts.speckles : 2500;
  for (let i = 0; i < speckles; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = 0.5 + Math.random() * 1.8;
    const dark = Math.random() < 0.55;
    ctx.fillStyle = dark ? `rgba(0,0,0,${0.05 + Math.random() * 0.18})` : `rgba(255,255,255,${0.04 + Math.random() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (opts.streaks) {
    for (let i = 0; i < opts.streaks; i++) {
      const x = Math.random() * size;
      const w = 1 + Math.random() * 3;
      ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.09})`;
      ctx.fillRect(x, 0, w, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeHazardStripeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#17150f';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#d6a81e';
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(Math.PI / 4);
  const stripeW = 16;
  for (let x = -size; x < size * 2; x += stripeW * 2) {
    ctx.fillRect(x, -size * 2, stripeW, size * 4);
  }
  ctx.restore();
  // subtle metal scuffing on top of the stripes
  for (let i = 0; i < 400; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    ctx.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.1})`;
    ctx.fillRect(x, y, 1, 1 + Math.random() * 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Winter Rooms: "yellow striped wall paper" -- direct request. Vertical
// mustard/gold bands on a paler gold ground (stripes run top-to-bottom,
// same as a real roll of wallpaper), with a thin darker pinstripe at each
// band edge and light grime speckling so it doesn't read as a flat,
// perfectly clean color swap of the hazard-stripe texture above.
function makeStripedWallpaperTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d9b84a';
  ctx.fillRect(0, 0, size, size);
  const stripeW = size / 8;
  ctx.fillStyle = '#b88f22';
  for (let x = 0; x < size; x += stripeW * 2) {
    ctx.fillRect(x, 0, stripeW, size);
  }
  ctx.fillStyle = 'rgba(70,50,8,0.35)';
  for (let x = 0; x <= size; x += stripeW) {
    ctx.fillRect(x - 1, 0, 2, size);
  }
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dark = Math.random() < 0.6;
    ctx.fillStyle = dark ? `rgba(40,30,5,${0.04 + Math.random() * 0.1})` : `rgba(255,250,220,${0.03 + Math.random() * 0.08})`;
    ctx.fillRect(x, y, 1, 1 + Math.random() * 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Winter Rooms: "damp yellow carpeted floors" -- direct request. A worn
// mustard-yellow fiber base (dense speckling for the fiber grain, same
// technique as makeMottledTexture above) plus a handful of soft, larger
// radial-gradient blotches for the "damp" staining -- darker and slightly
// desaturated/greenish rather than another fiber color, so it reads as a
// water stain rather than just a pattern in the carpet itself.
function makeDampCarpetTexture() {
  const size = 384;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#9c8420';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dark = Math.random() < 0.5;
    ctx.fillStyle = dark ? `rgba(30,24,4,${0.05 + Math.random() * 0.12})` : `rgba(210,185,90,${0.04 + Math.random() * 0.1})`;
    ctx.fillRect(x, y, 1, 1);
  }
  for (let i = 0; i < 10; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = 30 + Math.random() * 70;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(40,45,20,0.35)');
    grad.addColorStop(1, 'rgba(40,45,20,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Winter Rooms: "the ceiling will be like those styrofoam tiles in most
// stores" -- direct request. An off-white pitted-foam base (dense tiny
// speckling) with a drawn border around each texture repeat, which --
// since the material's own .repeat is set to the tile count across the
// ceiling, same convention as every other per-map ceiling material in
// buildFacility -- reproduces the grid of individual acoustic tiles
// rather than one seamless surface.
function makeStyrofoamCeilingTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e8e4d4';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.08})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.strokeStyle = 'rgba(60,55,40,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// A worn-rubber glove look -- fine grain, diagonal wrinkle/fold creases,
// and a few soft wet-highlight blobs -- so the first-person gloves read
// as textured rubber instead of a flat-shaded color, matching this
// site's "generate it on a <canvas>, no external image assets" rule
// (see README) rather than embedding a reference photo as a texture.
function makeRubberGloveTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dark = Math.random() < 0.5;
    ctx.fillStyle = dark ? `rgba(0,0,0,${0.05 + Math.random() * 0.1})` : `rgba(255,255,255,${0.03 + Math.random() * 0.08})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 30; i++) {
    const x0 = Math.random() * size, y0 = Math.random() * size;
    const len = 18 + Math.random() * 55;
    const ang = Math.PI / 2 + (Math.random() - 0.5) * 1.1;
    ctx.strokeStyle = `rgba(0,0,0,${0.08 + Math.random() * 0.16})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const r = 6 + Math.random() * 20;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.3)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ================= persistence (localStorage) ================= */

const STORAGE_KEY = 'kakhuluKakhulu_save_v1';
function loadSave() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { data = null; }
  if (!data || typeof data !== 'object') data = {};
  // Infinite currency by direct request -- Infinity minus any finite
  // ROLL_PRICE stays Infinity, so every "enough currency?" check below
  // passes forever without having to special-case the roll/shop logic.
  data.currency = Infinity;
  data.ownedHazmatSkins = data.ownedHazmatSkins || {};
  data.ownedHazmatSkins.usual = true;
  data.equippedHazmatSkin = data.equippedHazmatSkin || 'usual';
  data.ownedMonsterSkins = data.ownedMonsterSkins || {};
  data.ownedMonsterSkins.wretch = true;
  data.equippedMonsterSkin = data.equippedMonsterSkin || 'wretch';
  data.lobbySize = Math.max(2, Math.min(10, data.lobbySize || 4));
  return data;
}
function saveGame() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (e) { /* storage unavailable -- play continues, just unsaved */ }
}
const save = loadSave();

/* ================= skin definitions + gacha ================= */

const ROLL_PRICE = 50;
// Interpreted as UTC, same cutoff the Roblox version used.
const CHRISTMAS_CUTOFF = Date.UTC(2027, 0, 5, 0, 0, 0);

const HAZMAT_SKINS = [
  { id: 'usual', name: 'Usual Hazmat', rarity: 'Usual', color: 0xebc828, weight: 30 },
  { id: 'unusual', name: 'Unusual Hazmat', rarity: 'Unusual', color: 0x3caa5a, weight: 20 },
  { id: 'interesting', name: 'Interesting Hazmat', rarity: 'Interesting', color: 0x326ed2, weight: 15 },
  { id: 'fascinating', name: 'Fascinating Hazmat', rarity: 'Fascinating', color: 0x963cc8, weight: 10 },
  { id: 'magnificent', name: 'Magnificent Hazmat', rarity: 'Magnificent', color: 0xe68c14, weight: 5 },
  { id: 'immaculate', name: 'Immaculate Hazmat', rarity: 'Immaculate', color: 0xf5f5fa, weight: 2.5 },
  { id: 'santa_hazmat', name: 'Santa Hazmat', rarity: 'Fascinating', weight: 10, color: 0xb9191e, seasonal: true, expiresAt: CHRISTMAS_CUTOFF },
  { id: 'elf_hazmat', name: 'Elf Hazmat', rarity: 'Interesting', weight: 15, color: 0x19823c, seasonal: true, expiresAt: CHRISTMAS_CUTOFF },
];
const HAZMAT_BY_ID = {};
HAZMAT_SKINS.forEach((d) => { HAZMAT_BY_ID[d.id] = d; });

const MONSTER_SKINS = [
  { id: 'wretch', name: 'The Wretch', rarity: 'Usual', weight: 30, color: 0xbeb9aa, eyeColor: 0x0a0a0a, headScale: 1.4, accessory: 'gaping_mouth' },
  { id: 'husk', name: 'The Husk', rarity: 'Unusual', weight: 20, color: 0xded4c6, eyeColor: 0x0f0f0f, accessory: null },
  { id: 'xenohunter', name: 'Xenohunter', rarity: 'Interesting', weight: 15, color: 0x101014, eyeColor: 0x3ce6d2, accessory: 'head_crest' },
  { id: 'krampus', name: 'Krampus', rarity: 'Interesting', weight: 15, color: 0x302620, eyeColor: 0xdc1e1e, accessory: 'antlers', accessoryColor: 0x1e1914, seasonal: true, expiresAt: CHRISTMAS_CUTOFF },
  { id: 'yule_husk', name: 'Yule Husk', rarity: 'Unusual', weight: 20, color: 0xd2e1eb, eyeColor: 0x50c8e6, accessory: 'antlers', accessoryColor: 0xe1ebee, seasonal: true, expiresAt: CHRISTMAS_CUTOFF },
];
const MONSTER_BY_ID = {};
MONSTER_SKINS.forEach((d) => { MONSTER_BY_ID[d.id] = d; });

function isAvailable(def) {
  return !def.expiresAt || Date.now() < def.expiresAt;
}
function rollFromPool(definitions) {
  const pool = definitions.filter(isAvailable);
  if (pool.length === 0) return null;
  const total = pool.reduce((sum, d) => sum + d.weight, 0);
  let roll = Math.random() * total;
  for (const def of pool) {
    roll -= def.weight;
    if (roll <= 0) return def;
  }
  return pool[pool.length - 1];
}
function pickRandomUnlockedMonsterSkin() {
  const owned = MONSTER_SKINS.filter((d) => save.ownedMonsterSkins[d.id]);
  const pool = owned.length > 0 ? owned : [MONSTER_SKINS[0]];
  return pool[Math.floor(Math.random() * pool.length)];
}

function addCurrency(amount) {
  save.currency += amount;
  saveGame();
  updateCurrencyDisplay();
}
function updateCurrencyDisplay() {
  const shown = save.currency === Infinity ? '\u221e' : save.currency;
  document.getElementById('currency-display').textContent = shown + ' Currency';
}

/* ================= shop / wardrobe UI (plain DOM) ================= */

const shopModal = document.getElementById('shop-modal');
const tabShopBtn = document.getElementById('tab-shop');
const tabWardrobeBtn = document.getElementById('tab-wardrobe');
const shopTabContent = document.getElementById('shop-tab-content');
const wardrobeTabContent = document.getElementById('wardrobe-tab-content');

function setShopTab(which) {
  shopTabContent.hidden = which !== 'shop';
  wardrobeTabContent.hidden = which !== 'wardrobe';
  tabShopBtn.classList.toggle('active', which === 'shop');
  tabWardrobeBtn.classList.toggle('active', which === 'wardrobe');
}
tabShopBtn.addEventListener('click', () => setShopTab('shop'));
tabWardrobeBtn.addEventListener('click', () => setShopTab('wardrobe'));

const shopTitleEl = document.getElementById('shop-title');
// One shared modal, filtered down to just the Hazmat or just the Monster
// half (both the Shop tab's roll section and the Wardrobe tab's grid) --
// each of the lobby's two floating-crate kiosks opens its own category
// rather than the old single kiosk showing both skin pools at once.
function openShopModal(category) {
  controlsLocked = true;
  document.exitPointerLock();
  shopModal.hidden = false;
  document.querySelectorAll('[data-shop-category]').forEach((el) => {
    el.hidden = el.dataset.shopCategory !== category;
  });
  shopTitleEl.textContent = category === 'monster' ? 'Monster Skins Shop' : 'Hazmat Skins Shop';
  setShopTab('shop');
  refreshShopUI();
}
function closeShopModal() {
  shopModal.hidden = true;
  controlsLocked = false;
  if (gameStarted) renderer.domElement.requestPointerLock();
}
document.getElementById('shop-close').addEventListener('click', closeShopModal);

function hexToCss(color) {
  return '#' + color.toString(16).padStart(6, '0');
}

/* ---- wardrobe skin thumbnails ---- */
// A flat color chip doesn't show what a skin actually looks like once
// there's more going on than one solid color (accent trim, eye glow,
// accessories) -- so each row gets a real rendered thumbnail instead,
// produced by its own tiny offscreen renderer/scene (not the main
// `renderer`/`scene`: those keep running the lobby's animate() loop
// behind the shop modal, so borrowing them here would show up as a
// one-frame flicker/resize on the real canvas) and cached forever as a
// data URL, since skin definitions never change at runtime. Monster
// thumbnails always go through buildMonsterMeshProcedural, never
// buildMonsterMesh/buildMonsterMeshFromModel -- that path reparents and
// repaints the single shared glTF monster instance in place rather than
// cloning it, so calling it here would rip the real in-round monster out
// of the scene (and repaint its live materials) just to draw a thumbnail.
const THUMB_SIZE = 96;
const thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
thumbRenderer.setSize(THUMB_SIZE, THUMB_SIZE);
thumbRenderer.setPixelRatio(1);
const thumbScene = new THREE.Scene();
const thumbCamera = new THREE.PerspectiveCamera(32, 1, 0.1, 10);
thumbScene.add(new THREE.AmbientLight(0xffffff, 0.8));
const thumbKeyLight = new THREE.DirectionalLight(0xffffff, 1.1);
thumbKeyLight.position.set(1.1, 2, 1.6);
thumbScene.add(thumbKeyLight);
const thumbFillLight = new THREE.DirectionalLight(0xffffff, 0.4);
thumbFillLight.position.set(-1.2, 0.6, 1.2);
thumbScene.add(thumbFillLight);

const skinThumbCache = {};
function disposeThumbMesh(mesh) {
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => m && m.dispose());
  });
}
function renderSkinThumbnail(cacheKey, buildMesh) {
  if (skinThumbCache[cacheKey]) return skinThumbCache[cacheKey];
  const mesh = buildMesh();
  thumbScene.add(mesh);
  thumbCamera.position.set(0, 1.3, 3.3);
  thumbCamera.lookAt(0, 0.9, 0);
  thumbRenderer.render(thumbScene, thumbCamera);
  const url = thumbRenderer.domElement.toDataURL('image/png');
  skinThumbCache[cacheKey] = url;
  thumbScene.remove(mesh);
  disposeThumbMesh(mesh);
  return url;
}
function hazmatThumbnail(def) {
  return renderSkinThumbnail('hazmat:' + def.id, () => buildHazmatBotMesh(def.color));
}
function monsterThumbnail(def) {
  return renderSkinThumbnail('monster:' + def.id, () => buildMonsterMeshProcedural(def));
}
function formatOdds(definitions) {
  const pool = definitions.filter(isAvailable);
  const total = pool.reduce((s, d) => s + d.weight, 0);
  return pool.map((d) => {
    const pct = total > 0 ? ((d.weight / total) * 100).toFixed(1) : '0.0';
    return `${d.name} (${d.rarity}): ${pct}%${d.seasonal ? '  [Holiday]' : ''}`;
  }).join('\n');
}
function renderWardrobe(containerId, definitions, owned, equippedId, onEquip, getThumbnail) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  for (const def of definitions) {
    const isOwned = !!owned[def.id];
    const isEquipped = equippedId === def.id;
    const row = document.createElement('div');
    row.className = 'wardrobe-row ' + (isEquipped ? 'equipped' : isOwned ? 'owned' : 'locked');
    const swatch = document.createElement('span');
    swatch.className = 'wardrobe-swatch';
    swatch.style.backgroundColor = hexToCss(def.color);
    swatch.style.backgroundImage = `url(${getThumbnail(def)})`;
    row.appendChild(swatch);
    const label = document.createElement('span');
    label.style.flex = '1';
    label.textContent = `${def.name} (${def.rarity})`;
    row.appendChild(label);
    const status = document.createElement('span');
    status.textContent = isEquipped ? 'Equipped' : isOwned ? 'Equip' : 'Locked';
    row.appendChild(status);
    if (isOwned && !isEquipped) {
      row.addEventListener('click', () => onEquip(def.id));
    }
    container.appendChild(row);
  }
}
function refreshShopUI() {
  document.getElementById('hazmat-odds').textContent = formatOdds(HAZMAT_SKINS);
  document.getElementById('monster-odds').textContent = formatOdds(MONSTER_SKINS);
  renderWardrobe('hazmat-wardrobe', HAZMAT_SKINS, save.ownedHazmatSkins, save.equippedHazmatSkin, (id) => {
    save.equippedHazmatSkin = id;
    saveGame();
    applyViewModelSkin();
    refreshShopUI();
  }, hazmatThumbnail);
  renderWardrobe('monster-wardrobe', MONSTER_SKINS, save.ownedMonsterSkins, save.equippedMonsterSkin, (id) => {
    save.equippedMonsterSkin = id;
    saveGame();
    applyViewModelSkin();
    refreshShopUI();
  }, monsterThumbnail);
  updateCurrencyDisplay();
}
document.getElementById('roll-hazmat').addEventListener('click', () => {
  const resultEl = document.getElementById('hazmat-roll-result');
  if (save.currency < ROLL_PRICE) { resultEl.textContent = "Not enough currency."; return; }
  const def = rollFromPool(HAZMAT_SKINS);
  if (!def) { resultEl.textContent = "Nothing available to roll."; return; }
  save.currency -= ROLL_PRICE;
  const duplicate = !!save.ownedHazmatSkins[def.id];
  save.ownedHazmatSkins[def.id] = true;
  saveGame();
  resultEl.textContent = `Got: ${def.name} (${def.rarity})${duplicate ? ' -- already owned' : ''}`;
  refreshShopUI();
});
document.getElementById('roll-monster').addEventListener('click', () => {
  const resultEl = document.getElementById('monster-roll-result');
  if (save.currency < ROLL_PRICE) { resultEl.textContent = "Not enough currency."; return; }
  const def = rollFromPool(MONSTER_SKINS);
  if (!def) { resultEl.textContent = "Nothing available to roll."; return; }
  save.currency -= ROLL_PRICE;
  const duplicate = !!save.ownedMonsterSkins[def.id];
  save.ownedMonsterSkins[def.id] = true;
  saveGame();
  resultEl.textContent = `Got: ${def.name} (${def.rarity})${duplicate ? ' -- already owned' : ''}`;
  refreshShopUI();
});

/* ================= map console + lobby-size UI (plain DOM) ================= */

const mapConsoleModal = document.getElementById('map-console-modal');
const mapConsoleList = document.getElementById('map-console-list');
const lobbySizeValueEl = document.getElementById('lobby-size-value');
const lobbySizeOddsEl = document.getElementById('lobby-size-odds');
function refreshLobbySizeUI() {
  lobbySizeValueEl.textContent = save.lobbySize;
  const pct = (K.monsterProbability(save.lobbySize) * 100).toFixed(1);
  lobbySizeOddsEl.textContent = pct + '% chance of being the Monster';
}
document.getElementById('lobby-size-minus').addEventListener('click', () => {
  save.lobbySize = Math.max(2, save.lobbySize - 1);
  saveGame();
  refreshLobbySizeUI();
});
document.getElementById('lobby-size-plus').addEventListener('click', () => {
  save.lobbySize = Math.min(10, save.lobbySize + 1);
  saveGame();
  refreshLobbySizeUI();
});

function refreshMapConsoleList() {
  mapConsoleList.innerHTML = '';
  const maps = listPlayableMaps();
  if (maps.length === 0) {
    const note = document.createElement('div');
    note.className = 'map-empty-note';
    note.textContent = 'No maps available.';
    mapConsoleList.appendChild(note);
    return;
  }
  for (const m of maps) {
    const row = document.createElement('div');
    row.className = 'map-row';
    const name = document.createElement('div');
    name.className = 'map-row-name';
    name.textContent = m.name;
    row.appendChild(name);
    const meta = document.createElement('div');
    meta.className = 'map-row-meta';
    meta.textContent = m.width + 'x' + m.height;
    row.appendChild(meta);
    const playBtn = document.createElement('button');
    playBtn.className = 'map-play-btn';
    const count = tallyFor(m.id);
    const votedThis = playerVoteId === m.id;
    playBtn.textContent = (votedThis ? 'Voted' : 'Vote') + ' (' + count + ')';
    playBtn.disabled = votedThis;
    playBtn.addEventListener('click', () => castMapVote(m.id));
    row.appendChild(playBtn);
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'map-delete-btn';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      if (!window.confirm('Delete "' + m.name + '" permanently?')) return;
      K.deleteMap(window.localStorage, m.id);
      refreshMapConsoleList();
      buildLobby();
    });
    row.appendChild(deleteBtn);
    mapConsoleList.appendChild(row);
  }
}
function openMapConsole() {
  controlsLocked = true;
  document.exitPointerLock();
  mapConsoleModal.hidden = false;
  refreshLobbySizeUI();
  refreshMapConsoleList();
}
function closeMapConsole() {
  mapConsoleModal.hidden = true;
  controlsLocked = false;
  if (gameStarted) renderer.domElement.requestPointerLock();
}
document.getElementById('map-console-close').addEventListener('click', closeMapConsole);

/* ================= first-person view-model hands ================= */

let viewModelGroup;
let rubberGloveTex = null; // generated once, shared (via .map) by both hand materials
// A thick rubber hazmat glove: forearm + a folded-over cuff band (this
// is the one the player's hazmat skin now tints, via g.userData.accentMat
// -- the reference photo's gloves are plain dark tactical rubber, so the
// glove itself no longer takes the whole-hand skin paint job applyView
// ModelSkin used to give it) + a rounded palm + four individually jointed
// fingers and a splayed thumb. Direct report: "improve the graphics of
// the first-person hands... so they're not so blocky" -- the old palm
// was a single flat BoxGeometry slab with three identical box "finger
// nubs" bolted on, which reads as blocky from any angle since every
// surface is an axis-aligned rectangle. CapsuleGeometry (rounded ends,
// no flat caps) replaces every one of those boxes here: a flattened
// sphere for the palm, and two capsule segments per finger (a base
// segment plus a slightly curled tip segment, the same fan-of-bones
// idea buildClawHand already uses for the monster's hand, just
// shorter/thicker/rounder instead of long tapered claws).
function buildGloveGroup(sideSign) {
  if (!rubberGloveTex) rubberGloveTex = makeRubberGloveTexture();
  const g = new THREE.Group();
  const gloveMat = new THREE.MeshStandardMaterial({ map: rubberGloveTex, color: 0x1c1b18, roughness: 0.55, metalness: 0.05 });
  const cuffMat = new THREE.MeshStandardMaterial({ color: 0x242420, roughness: 0.6 });

  const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.36, 4, 10), gloveMat);
  forearm.rotation.x = Math.PI / 2.3;
  forearm.position.set(0, -0.06, 0.22);
  g.add(forearm);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 10), cuffMat);
  cuff.rotation.x = Math.PI / 2.3;
  cuff.position.set(0, -0.12, 0.38);
  g.add(cuff);

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), gloveMat);
  palm.scale.set(1.05, 0.48, 1.25);
  palm.position.set(0, -0.005, -0.1);
  g.add(palm);

  const fingerDefs = [
    { x: -0.075, len1: 0.085, len2: 0.055 },
    { x: -0.025, len1: 0.1, len2: 0.065 },
    { x: 0.025, len1: 0.1, len2: 0.065 },
    { x: 0.075, len1: 0.08, len2: 0.05 },
  ];
  for (const fd of fingerDefs) {
    const finger = new THREE.Group();
    finger.position.set(fd.x * sideSign, 0.005, -0.21);
    finger.rotation.x = -0.2;
    const base = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, fd.len1, 3, 6), gloveMat);
    base.position.y = -fd.len1 / 2;
    finger.add(base);
    const tip = new THREE.Group();
    tip.position.y = -fd.len1;
    tip.rotation.x = -0.3; // a slight curl, like a relaxed hand rather than a flat paddle
    const tipMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, fd.len2, 3, 6), gloveMat);
    tipMesh.position.y = -fd.len2 / 2;
    tip.add(tipMesh);
    finger.add(tip);
    g.add(finger);
  }

  const thumbLen = 0.095;
  const thumb = new THREE.Group();
  thumb.position.set(-0.1 * sideSign, -0.04, -0.13);
  thumb.rotation.z = 1.25 * sideSign;
  thumb.rotation.x = -0.15;
  const thumbMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, thumbLen, 3, 6), gloveMat);
  thumbMesh.position.y = -thumbLen / 2;
  thumb.add(thumbMesh);
  g.add(thumb);

  g.userData.gloveMat = gloveMat;
  g.userData.accentMat = cuffMat;
  return g;
}
// A clawed monster hand: a rounded palm, four long tapered finger bones
// fanning forward off it (each capped with a dark cone claw tip), and a
// splayed thumb -- deliberately long and skeletal-looking rather than
// the hazmat glove's stubby nubs. Takes either a color (builds its own
// skin material) or an existing material (so a view-model hand can share
// one material with its forearm for single-call recoloring). The palm
// used to be a flat BoxGeometry slab -- fine behind long claw fingers at
// a distance (third-person/the procedural monster body), but the exact
// same "blocky" complaint that prompted buildGloveGroup's rework (see
// its own comment) turned out to apply here too once checked from the
// first-person claw view-model's own close-up camera angle, where the
// box reads as a flat plank with the claws barely peeking out past it.
function buildClawHand(sideSign, colorOrMat, scale) {
  scale = scale || 1;
  const g = new THREE.Group();
  const skinMat = (colorOrMat && colorOrMat.isMaterial)
    ? colorOrMat
    : new THREE.MeshStandardMaterial({ color: colorOrMat, roughness: 0.8 });
  const clawMat = new THREE.MeshStandardMaterial({ color: 0x15110c, roughness: 0.3, metalness: 0.2 });

  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.09 * scale, 10, 8), skinMat);
  palm.scale.set(1, 0.5, 1.1);
  g.add(palm);

  const fingerDefs = [
    { x: -0.06, len: 0.21, spread: -0.32 },
    { x: -0.02, len: 0.25, spread: -0.1 },
    { x: 0.02, len: 0.25, spread: 0.1 },
    { x: 0.06, len: 0.21, spread: 0.32 },
  ];
  for (const fd of fingerDefs) {
    const finger = new THREE.Group();
    finger.position.set(fd.x * scale, 0, -0.065 * scale);
    finger.rotation.x = -1.15; // point forward/down off the palm's front edge
    finger.rotation.z = fd.spread * sideSign;
    const len = fd.len * scale;
    const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * scale, 0.02 * scale, len, 6), skinMat);
    bone.position.y = -len / 2;
    finger.add(bone);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.018 * scale, 0.09 * scale, 6), clawMat);
    claw.position.y = -len - 0.045 * scale;
    finger.add(claw);
    g.add(finger);
  }

  const thumb = new THREE.Group();
  thumb.position.set(-0.09 * sideSign * scale, 0, 0.02 * scale);
  thumb.rotation.x = -0.5;
  thumb.rotation.z = 0.9 * sideSign;
  const thumbLen = 0.14 * scale;
  const thumbBone = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * scale, 0.022 * scale, thumbLen, 6), skinMat);
  thumbBone.position.y = -thumbLen / 2;
  thumb.add(thumbBone);
  const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.018 * scale, 0.07 * scale, 6), clawMat);
  thumbClaw.position.y = -thumbLen - 0.035 * scale;
  thumb.add(thumbClaw);
  g.add(thumb);

  g.userData.skinMat = skinMat;
  return g;
}
// First-person claw view-model: a bony forearm sharing one material with
// its hand, so applyViewModelSkin can recolor the whole arm in one call.
function buildClawViewGroup(sideSign) {
  const g = new THREE.Group();
  const hand = buildClawHand(sideSign, 0xbeb9aa, 1.0);
  const skinMat = hand.userData.skinMat;
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.46, 10), skinMat);
  forearm.rotation.x = Math.PI / 2.3;
  forearm.position.set(0, -0.08, 0.22);
  g.add(forearm);
  hand.position.set(0, -0.02, -0.08);
  hand.rotation.x = -0.1;
  g.add(hand);
  g.userData.skinMat = skinMat;
  return g;
}
function buildViewModel() {
  viewModelGroup = new THREE.Group();
  camera.add(viewModelGroup);
  const leftGlove = buildGloveGroup(-1);
  leftGlove.position.set(-0.24, -0.34, -0.5);
  leftGlove.rotation.y = 0.12;
  const rightGlove = buildGloveGroup(1);
  rightGlove.position.set(0.24, -0.34, -0.5);
  rightGlove.rotation.y = -0.12;
  const leftClaw = buildClawViewGroup(-1);
  leftClaw.position.set(-0.24, -0.34, -0.5);
  leftClaw.rotation.y = 0.12;
  const rightClaw = buildClawViewGroup(1);
  rightClaw.position.set(0.24, -0.34, -0.5);
  rightClaw.rotation.y = -0.12;
  viewModelGroup.add(leftGlove, rightGlove, leftClaw, rightClaw);
  viewModelGroup.userData.leftGlove = leftGlove;
  viewModelGroup.userData.rightGlove = rightGlove;
  viewModelGroup.userData.leftClaw = leftClaw;
  viewModelGroup.userData.rightClaw = rightClaw;
  viewModelGroup.userData.hazmatArms = null; // filled in once hazmatModel finishes loading, see its own loading comment
}
// If the real glTF hazmat arms view-model has finished loading, it takes
// over from the procedural gloves (which stay built either way, as the
// fallback for however long the model takes to load, or forever if it
// fails) -- same real-model-over-procedural precedence as buildHazmatMesh.
function applyViewModelSkin() {
  const monsterMode = mode === 'monster';
  const hazmatArms = viewModelGroup.userData.hazmatArms;
  viewModelGroup.userData.leftGlove.visible = !monsterMode && !hazmatArms;
  viewModelGroup.userData.rightGlove.visible = !monsterMode && !hazmatArms;
  if (hazmatArms) hazmatArms.visible = !monsterMode;
  viewModelGroup.userData.leftClaw.visible = monsterMode;
  viewModelGroup.userData.rightClaw.visible = monsterMode;
  if (monsterMode) {
    const def = MONSTER_BY_ID[save.equippedMonsterSkin] || MONSTER_SKINS[0];
    viewModelGroup.userData.leftClaw.userData.skinMat.color.setHex(def.color);
    viewModelGroup.userData.rightClaw.userData.skinMat.color.setHex(def.color);
  } else {
    const def = HAZMAT_BY_ID[save.equippedHazmatSkin] || HAZMAT_SKINS[0];
    viewModelGroup.userData.leftGlove.userData.accentMat.color.setHex(def.color);
    viewModelGroup.userData.rightGlove.userData.accentMat.color.setHex(def.color);
    if (hazmatArms) hazmatArms.userData.accentMat.color.setHex(def.color);
  }
}

/* ================= character meshes ================= */

// A hunched, clawed humanoid: boxy torso/head (unchanged from before, so
// existing skin accessories still attach at the same spots) plus bent
// arms ending in buildClawHand claws and simple bent legs, instead of a
// floating armless/legless torso.
function buildMonsterArm(sideSign, color) {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
  const upperLen = 0.42, foreLen = 0.4;

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, upperLen, 8), skinMat);
  upper.position.y = -upperLen / 2;
  upper.rotation.z = 0.2 * sideSign;
  g.add(upper);

  const elbow = new THREE.Group();
  elbow.position.set(0.08 * sideSign, -upperLen, 0);
  elbow.rotation.x = -1.0;
  g.add(elbow);

  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, foreLen, 8), skinMat);
  fore.position.y = -foreLen / 2;
  elbow.add(fore);

  const hand = buildClawHand(sideSign, skinMat, 1.6);
  hand.position.y = -foreLen;
  hand.rotation.x = 0.4;
  elbow.add(hand);

  return g;
}
function buildMonsterLeg(sideSign, color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  const upperLen = 0.22, lowerLen = 0.2;

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, upperLen, 8), mat);
  upper.position.y = -upperLen / 2;
  g.add(upper);

  const knee = new THREE.Group();
  knee.position.set(0, -upperLen, 0.02);
  knee.rotation.x = 0.1;
  g.add(knee);

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, lowerLen, 8), mat);
  lower.position.y = -lowerLen / 2;
  knee.add(lower);

  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.2), mat);
  foot.position.set(0, -lowerLen, -0.04);
  knee.add(foot);

  return g;
}
function buildMonsterMesh(skinDef) {
  if (monsterModel) return buildMonsterMeshFromModel(skinDef);
  return buildMonsterMeshProcedural(skinDef);
}
// Reparents and repaints the single loaded glTF monster template (see
// its loading comment above) rather than building new geometry --
// headScale/accessory (antlers, head crest, gaping mouth) only applied
// to the old procedural box body and don't carry over; body + eye color
// are what actually distinguish MONSTER_SKINS, and both still apply.
function buildMonsterMeshFromModel(skinDef) {
  const group = new THREE.Group();
  const { root, skeletonMat, glowMat, walkClip } = monsterModel;
  group.add(root); // reparents (THREE.Object3D.add moves it out of any previous parent)

  skeletonMat.color.setHex(skinDef.color);
  glowMat.color.setHex(skinDef.eyeColor);
  glowMat.emissive.setHex(skinDef.eyeColor);
  monsterModel.eyeLight.color.setHex(skinDef.eyeColor);

  if (monsterModel.mixer) monsterModel.mixer.stopAllAction();
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(walkClip).play();
  monsterModel.mixer = mixer;

  group.userData.isModel = true;
  return group;
}
function buildMonsterMeshProcedural(skinDef) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: skinDef.color, roughness: 0.85 });
  const headScale = skinDef.headScale || 1;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.35), bodyMat);
  torso.position.y = 0.95;
  group.add(torso);

  const limbArms = [], limbLegs = [];
  for (const side of [-1, 1]) {
    const arm = buildMonsterArm(side, skinDef.color);
    arm.position.set(side * 0.34, 1.42, 0);
    group.add(arm);
    limbArms.push(arm);
    const leg = buildMonsterLeg(side, skinDef.color);
    leg.position.set(side * 0.16, 0.42, 0);
    group.add(leg);
    limbLegs.push(leg);
  }
  group.userData.arms = limbArms;
  group.userData.legs = limbLegs;

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.38 * headScale, 0.42 * headScale, 0.38 * headScale), bodyMat);
  head.position.y = 1.5 + 0.21 * headScale;
  group.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: skinDef.eyeColor });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(side * 0.1 * headScale, head.position.y, -0.19 * headScale);
    group.add(eye);
    const light = new THREE.PointLight(skinDef.eyeColor, 1.2, 5);
    light.position.copy(eye.position);
    group.add(light);
  }

  const accessoryColor = skinDef.accessoryColor !== undefined ? skinDef.accessoryColor : skinDef.color;
  if (skinDef.accessory === 'antlers') {
    const antlerMat = new THREE.MeshStandardMaterial({ color: accessoryColor, roughness: 0.9 });
    for (const side of [-1, 1]) {
      const antler = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), antlerMat);
      antler.position.set(side * 0.16 * headScale, head.position.y + 0.45, 0);
      antler.rotation.z = side * 0.3;
      group.add(antler);
    }
  } else if (skinDef.accessory === 'head_crest') {
    const crestMat = new THREE.MeshStandardMaterial({ color: accessoryColor, roughness: 0.4, metalness: 0.6 });
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.3), crestMat);
    crest.position.set(0, head.position.y + 0.4, 0.05);
    group.add(crest);
  } else if (skinDef.accessory === 'gaping_mouth') {
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.06), new THREE.MeshStandardMaterial({ color: 0x0c0a0a }));
    mouth.position.set(0, head.position.y - 0.12, -0.18 * headScale);
    group.add(mouth);
  }
  return enableShadows(group);
}

// A simple two-segment arm (shoulder -> elbow -> wrist) ending in a
// blocky gloved hand, self-contained (its own small glove/cuff group,
// not a reuse of the first-person buildGloveGroup -- that one's sized
// and positioned for a camera-relative view-model, not a shoulder-
// mounted third-person rig).
function buildHazmatArm(sideSign, suitMat, gloveMat) {
  const g = new THREE.Group();
  const upperLen = 0.32, foreLen = 0.3;

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, upperLen, 8), suitMat);
  upper.position.y = -upperLen / 2;
  upper.rotation.z = 0.08 * sideSign;
  g.add(upper);

  const elbow = new THREE.Group();
  elbow.position.set(0.03 * sideSign, -upperLen, 0);
  g.add(elbow);

  const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, foreLen, 8), suitMat);
  fore.position.y = -foreLen / 2;
  elbow.add(fore);

  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.08), gloveMat);
  hand.position.y = -foreLen - 0.06;
  elbow.add(hand);

  return g;
}
// Direct report, with a reference photo: a black tactical operator in a
// full-face gas mask (chin-mounted filter canister, dark goggle lenses),
// a plate-carrier vest with chest pouches, and dark tactical gloves --
// the previous version of this mesh was a plain bright-yellow box torso
// with a sphere head and a flat visor rectangle, no limbs at all (so it
// never read as "a guy," just a floating painted block). Rebuilt as a
// full standing figure in that same tactical silhouette: legs (reusing
// buildMonsterLeg's own simple upper/knee/lower/foot pattern), full arms
// ending in gloved hands, a plate-carrier torso with raised pouch
// blocks, and a gas-mask head (domed hood + goggle lenses + a forward
// filter canister) instead of a bare sphere-with-visor.
//
// The suit itself is now predominantly dark/tactical (matching the
// reference) rather than skin-colored all over, but the hazmat-skin
// rarity system (HAZMAT_SKINS, rolled via the gacha) still needs to
// visibly matter -- `accentColor` (defaults to the base "Usual Hazmat"
// gold so an unskinned call still looks intentional) tints a chest
// plate on the vest and the mask's lens glow instead of repainting the
// whole suit, so every skin still reads as "the same tactical gear,
// this rarity's own accent color" rather than contradicting the
// reference photo for all but one skin.
function buildHazmatBotMesh(accentColor) {
  const accent = accentColor !== undefined ? accentColor : 0xebc828;
  const group = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x23231f, roughness: 0.8 });
  const vestMat = new THREE.MeshStandardMaterial({ color: 0x171714, roughness: 0.75 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.6 });
  const maskMat = new THREE.MeshStandardMaterial({ color: 0x19191c, roughness: 0.5, metalness: 0.15 });
  const canisterMat = new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.45, metalness: 0.4 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x0c1410, roughness: 0.25, metalness: 0.2, emissive: accent, emissiveIntensity: 0.12 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.55 });

  const legs = [];
  for (const side of [-1, 1]) {
    const leg = buildMonsterLeg(side, 0x1b1b18);
    leg.position.set(side * 0.16, 0.42, 0);
    group.add(leg);
    legs.push(leg);
  }

  // Plate-carrier torso: the base suit box, a slightly narrower/forward
  // vest plate over it, and 3 raised pouch blocks across the chest --
  // the "tactical vest with pouches" read from the reference.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.35), suitMat);
  torso.position.y = 0.95;
  group.add(torso);

  const vestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.1), vestMat);
  vestPlate.position.set(0, 1.05, -0.21);
  group.add(vestPlate);

  const chestAccent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.03), accentMat);
  chestAccent.position.set(0, 1.22, -0.265);
  group.add(chestAccent);

  const pouchPositions = [-0.16, 0, 0.16];
  for (const px of pouchPositions) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.1), vestMat);
    pouch.position.set(px, 0.85, -0.225);
    group.add(pouch);
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const arm = buildHazmatArm(side, suitMat, gloveMat);
    arm.position.set(side * 0.33, 1.4, 0);
    group.add(arm);
    arms.push(arm);
  }

  // Gas-mask head: a domed hood (not a bare sphere), two goggle lenses,
  // and a forward-chin filter canister -- the reference photo's own
  // 3 most readable features.
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), maskMat);
  head.scale.set(1, 1.05, 1.08);
  head.position.y = 1.6;
  group.add(head);

  for (const side of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), lensMat);
    lens.scale.set(1, 1, 0.5);
    lens.position.set(side * 0.1, 1.61, -0.18);
    group.add(lens);
  }

  const canister = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.22, 10), canisterMat);
  canister.rotation.x = Math.PI / 2.4;
  canister.position.set(0, 1.47, -0.22);
  group.add(canister);
  const canisterRing = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 6, 12), canisterMat);
  canisterRing.rotation.y = Math.PI / 2;
  canisterRing.position.set(0, 1.47, -0.33);
  group.add(canisterRing);

  const hoodRim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.025, 6, 16), vestMat);
  hoodRim.rotation.x = Math.PI / 2;
  hoodRim.position.y = 1.47;
  group.add(hoodRim);

  group.userData.legs = legs;
  group.userData.arms = arms;
  return enableShadows(group);
}

// Picks the real glTF hazmat model (see its loading comment) when it's
// ready, same load-or-fallback pattern as buildMonsterMesh/monsterModel --
// wardrobe thumbnails (renderSkinThumbnail('hazmat:'...)) deliberately
// keep using the plain procedural buildHazmatBotMesh above regardless,
// same as monster thumbnails always use buildMonsterMeshProcedural: a
// shop icon doesn't need the real model, and thumbnails render before
// this model is guaranteed to have finished loading anyway.
function buildHazmatMesh() {
  if (hazmatModel) return buildHazmatMeshFromModel();
  return buildHazmatBotMesh();
}
// Clones (SkeletonUtils, not plain Object3D.clone -- see hazmatModel's own
// loading comment for why) the real glTF hazmat body per bot, since unlike
// the single monster several survivor bots can be alive on screen at once.
function buildHazmatMeshFromModel() {
  const root = cloneSkeleton(hazmatModel.root);
  root.position.y += hazmatModel.groundOffset;
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const walkClip = hazmatModel.animations.find((a) => a.name === 'Walk');
  const idleClip = hazmatModel.animations.find((a) => a.name === 'Idle');
  const mixer = new THREE.AnimationMixer(root);
  const idleAction = mixer.clipAction(idleClip);
  const walkAction = mixer.clipAction(walkClip);
  idleAction.play();

  const group = new THREE.Group();
  group.add(root);
  group.userData.isModel = true;
  group.userData.mixer = mixer;
  group.userData.idleAction = idleAction;
  group.userData.walkAction = walkAction;
  group.userData.moving = false;
  return group;
}
// Cross-fades a model-based hazmat bot between its Idle/Walk clips when
// its moving state changes, and always advances the mixer -- the
// procedural fallback's own animateWalkCycle has no equivalent state to
// track since it just computes a swing angle fresh from nowSec every call.
function tickHazmatModelAnim(userData, moving, dt) {
  const mixer = userData.mixer;
  if (!mixer) return;
  if (moving !== userData.moving) {
    userData.moving = moving;
    const from = moving ? userData.idleAction : userData.walkAction;
    const to = moving ? userData.walkAction : userData.idleAction;
    to.reset().play();
    from.crossFadeTo(to, 0.2, false);
  }
  mixer.update(dt);
}

// First-person hazmat hands built from the real model's own arms-only cut
// (hazmatModel.armsRoot -- see its loading comment), replacing the old
// fully-procedural buildGloveGroup. Only ever called once (there's only
// one local player), unlike buildHazmatMeshFromModel which clones per bot.
// Posed by hand rather than played from one of the kit's own clips: every
// "_Shoot" animation grips an imaginary two-handed weapon, which bends the
// two arms quite differently from each other (one hand forward on a
// handguard, one back on a trigger grip) -- fine for a held rifle, but
// asymmetric and off-center with no weapon model there to justify it. The
// rotations below instead give both arms the same elbows-bent, hands-
// raised-together stance, the generic "FPS hands with nothing to hold"
// silhouette -- found by posing the live, already-filtered view-model in
// the browser until both hands sat centered and symmetric in frame.
function buildHazmatArmsViewModel() {
  const root = hazmatModel.armsRoot;
  function setRot(name, x, y, z) { root.getObjectByName(name).rotation.set(x, y, z); }
  setRot('ShoulderR', -0.10, -0.05, 0.51);
  setRot('UpperArmR', -1.65, -0.33, 1.49);
  setRot('LowerArmR', 0.26, -0.36, 1.46);
  setRot('ShoulderL', -0.10, 0.05, -0.51);
  setRot('UpperArmL', -1.65, 0.33, -1.49);
  setRot('LowerArmL', -0.26, 0.36, -1.46);
  root.updateMatrixWorld(true);

  // Every arm submesh that uses the suit's main color shares ONE cloned
  // material (cloned so this doesn't also recolor the bots' own copies),
  // so applyViewModelSkin can recolor the whole view-model in one call,
  // same contract buildGloveGroup's userData.accentMat offered.
  let accentMat = null;
  root.traverse((o) => {
    if (!o.isMesh || !o.material || o.material.name !== 'Hazmat_Main') return;
    if (!accentMat) accentMat = o.material.clone();
    o.material = accentMat;
  });

  const group = new THREE.Group();
  group.add(root);
  group.position.set(0, -1.18, -0.3);
  group.userData.accentMat = accentMat;
  return group;
}

// Swings a character's limb groups (each returned pre-positioned at its
// own shoulder/hip pivot, see buildHazmatArm/buildMonsterLeg) through a
// walking gait: legs alternate opposite the same-side arm, same-side
// limbs opposite each other, like an actual stride -- rather than the
// gliding, rigid-limbed slide bots/the procedural monster used to move
// with. Only swings while actually moving so an idle character doesn't
// stand there pumping its limbs in place.
const WALK_CYCLE_SPEED = 9, WALK_SWING_LEG = 0.55, WALK_SWING_ARM = 0.4;
function animateWalkCycle(userData, moving, nowSec, seed) {
  const swing = moving ? Math.sin(nowSec * WALK_CYCLE_SPEED + seed) * WALK_SWING_LEG : 0;
  const armSwing = moving ? -Math.sin(nowSec * WALK_CYCLE_SPEED + seed) * WALK_SWING_ARM : 0;
  const legs = userData.legs, arms = userData.arms;
  if (legs) { legs[0].rotation.x = swing; legs[1].rotation.x = -swing; }
  if (arms) { arms[0].rotation.x = armSwing; arms[1].rotation.x = -armSwing; }
}

/* ================= composed door model (facility + lobby doors) ================= */
// Replaces the old single hazard-striped box with a framed, windowed,
// riveted door -- reused for both the facility's closable corridor
// doors (hazard-stripe panel) and the lobby's per-map entry doors (an
// emissive colored glow panel instead, same "portal" look as before).
function buildComposedDoor(orientation, spanLength, height, panelMaterial, withWindow) {
  const thickness = WALL_THICKNESS;
  const group = new THREE.Group();

  // Local convention: thin axis is X (depth through the wall), long axis
  // is Z (spanLength) -- built as if orientation is 'vertical', then the
  // whole group is rotated 90 degrees around Y at the end for
  // 'horizontal' doors. Frame and panel are NOT concentric -- the panel
  // is offset outward so it visibly pokes out past the frame's front
  // face instead of being hidden entirely inside it.
  const frame = new THREE.Mesh(new THREE.BoxGeometry(thickness, height, spanLength + 0.14), sharedDoorFrameMat);
  group.add(frame);

  // The panel is centered on the frame but made THICKER than it, so it
  // pokes out past both faces symmetrically -- visible head-on from
  // either direction the player approaches, regardless of which way
  // local +X ends up facing in world space once the group is placed.
  const panelDepth = thickness * 1.3;
  const panelFrontX = panelDepth / 2;
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(panelDepth, height - 0.3, Math.max(spanLength - 0.3, 0.1)),
    panelMaterial
  );
  group.add(panel);

  if (withWindow) {
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x0a0d10, roughness: 0.25, metalness: 0.2, transparent: true, opacity: 0.88 });
    const winLong = Math.min(spanLength * 0.35, 1.2);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, winLong), windowMat);
    win.position.set(panelFrontX + 0.02, height * 0.15, 0);
    group.add(win);
  }

  const rivetMat = new THREE.MeshStandardMaterial({ color: 0x15140f, roughness: 0.3, metalness: 0.8 });
  const rivetYs = [height / 2 - 0.2, -height / 2 + 0.2];
  const rivetLongOffsets = [spanLength / 2 - 0.25, -(spanLength / 2 - 0.25)];
  for (const ry of rivetYs) {
    for (const rl of rivetLongOffsets) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), rivetMat);
      rivet.position.set(panelFrontX + 0.02, ry, rl);
      group.add(rivet);
    }
  }

  const handleMat = new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.3, metalness: 0.85 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), handleMat);
  handle.rotation.z = Math.PI / 2;
  handle.position.set(panelFrontX + 0.02, 0, spanLength / 2 - 0.3);
  group.add(handle);

  if (orientation === 'horizontal') group.rotation.y = Math.PI / 2;

  return enableShadows(group);
}

// A mine-cart-style portcullis gate used for the Mines map's doors
// instead of buildComposedDoor's solid hazard-stripe panel -- same local
// convention (built along Z for 'vertical', rotated for 'horizontal') and
// the same scratched-metal sharedDoorFrameMat, just bars instead of a
// solid panel so it reads as a mine gate rather than a facility door.
function buildGateDoor(orientation, spanLength, height) {
  const group = new THREE.Group();
  const railThick = 0.12;
  for (const ry of [height / 2 - railThick / 2, -(height / 2 - railThick / 2)]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(WALL_THICKNESS, railThick, spanLength), sharedDoorFrameMat);
    rail.position.y = ry;
    group.add(rail);
  }
  const barCount = Math.max(5, Math.round(spanLength / 0.35));
  const usableSpan = spanLength - 0.3;
  for (let i = 0; i < barCount; i++) {
    const t = barCount === 1 ? 0 : (i / (barCount - 1) - 0.5) * usableSpan;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, height - railThick * 2, 6), sharedDoorFrameMat);
    bar.position.set(0, 0, t);
    group.add(bar);
  }
  if (orientation === 'horizontal') group.rotation.y = Math.PI / 2;
  return enableShadows(group);
}

// A simple rusty-metal minecart (reusing the real rusty_metal_02 PBR
// barrel material) on 4 wheels over a short pair of rail stubs -- the
// Mines map's prop, scattered in buildFacility() the same way plain
// crates are scattered for every other map.
function buildMinecart() {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x25221c, roughness: 0.6, metalness: 0.6 });
  const bin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7), sharedBarrelMat);
  bin.position.y = 0.55;
  group.add(bin);
  for (const sx of [-0.45, 0.45]) {
    for (const sz of [-0.3, 0.3]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 10), metalMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(sx, 0.22, sz);
      group.add(wheel);
    }
  }
  for (const rz of [-0.25, 0.25]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.06), metalMat);
    rail.position.set(0, 0.04, rz);
    group.add(rail);
  }
  return enableShadows(group);
}

/* ================= Winter Rooms Christmas decor ================= */
// Winter Rooms' own floor props -- a Christmas tree, nutcracker, couch,
// and wrapped present, each a small primitive assembly in the same style
// as buildMinecart/buildStyledCrate above (a handful of boxes/cylinders/
// spheres on shared materials, not merged -- there are only ever a few
// dozen of these on a 10x10 map, nowhere near the hundred-plus-instance
// scale that makes merging worthwhile elsewhere in this file).
const treeTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1b, roughness: 0.9 });
const treeFoliageMat = new THREE.MeshStandardMaterial({ color: 0x1f5c33, roughness: 0.85 });
const treeStarMat = new THREE.MeshStandardMaterial({ color: 0xffd700, emissive: 0xffd700, emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.4 });
const treeOrnamentMats = [0xc81e2c, 0xffd700, 0x4da6ff].map(
  (color) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.3 })
);
function buildChristmasTree() {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.5, 8), treeTrunkMat);
  trunk.position.y = 0.25;
  group.add(trunk);
  const tiers = [
    { r: 0.9, h: 1.1, y: 0.9 },
    { r: 0.68, h: 0.95, y: 1.65 },
    { r: 0.45, h: 0.8, y: 2.3 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 10), treeFoliageMat);
    cone.position.y = t.y;
    group.add(cone);
  }
  const star = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 5), treeStarMat);
  star.position.y = 2.85;
  group.add(star);
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const tier = tiers[Math.floor(Math.random() * tiers.length)];
    const r = tier.r * 0.75;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), treeOrnamentMats[i % treeOrnamentMats.length]);
    orb.position.set(Math.cos(angle) * r, tier.y, Math.sin(angle) * r);
    group.add(orb);
  }
  return enableShadows(group);
}

const nutBaseMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 });
const nutCoatMat = new THREE.MeshStandardMaterial({ color: 0xa3182a, roughness: 0.55 });
const nutTrimMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.6 });
const nutSkinMat = new THREE.MeshStandardMaterial({ color: 0xe8c39e, roughness: 0.7 });
const nutHatMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 });
const nutGoldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.4, metalness: 0.6 });
function buildNutcracker() {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 10), nutBaseMat);
  base.position.y = 0.06;
  group.add(base);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.3), nutBaseMat);
  legs.position.y = 0.37;
  group.add(legs);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.34), nutGoldMat);
  belt.position.y = 0.68;
  group.add(belt);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.6, 0.32), nutCoatMat);
  body.position.y = 0.92;
  group.add(body);
  for (let i = 0; i < 3; i++) {
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), nutGoldMat);
    button.position.set(0, 0.78 + i * 0.12, 0.17);
    group.add(button);
  }
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), nutSkinMat);
  head.position.y = 1.37;
  group.add(head);
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.1), nutTrimMat);
  mustache.position.set(0, 1.3, 0.17);
  group.add(mustache);
  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 10), nutTrimMat);
  hatBrim.position.y = 1.53;
  group.add(hatBrim);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10), nutHatMat);
  hat.position.y = 1.72;
  group.add(hat);
  const hatTop = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), nutTrimMat);
  hatTop.position.y = 1.93;
  group.add(hatTop);
  return enableShadows(group);
}

const couchFabricMat = new THREE.MeshStandardMaterial({ color: 0x6b2030, roughness: 0.85 });
const couchLegMat = new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.6 });
function buildCouch() {
  const group = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.4, 0.8), couchFabricMat);
  seat.position.y = 0.4;
  group.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 0.2), couchFabricMat);
  back.position.set(0, 0.75, -0.3);
  group.add(back);
  for (const sx of [-0.8, 0.8]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 0.8), couchFabricMat);
    arm.position.set(sx, 0.5, 0);
    group.add(arm);
  }
  for (const sx of [-0.8, 0.8]) {
    for (const sz of [-0.3, 0.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), couchLegMat);
      leg.position.set(sx, 0.1, sz);
      group.add(leg);
    }
  }
  return enableShadows(group);
}

// A present's wrap/ribbon color is one of 3 fixed pairs (not an
// independently-random wrap + ribbon combo) so it always reads as a
// deliberate gift-wrap scheme rather than a random clash.
const presentWrapMats = [0xb3242b, 0x1f5c33, 0xd4af37].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
const presentRibbonMats = [0xf4e8c8, 0xf4e8c8, 0xb3242b].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2 }));
function buildPresent(size) {
  const idx = Math.floor(Math.random() * presentWrapMats.length);
  const wrapMat = presentWrapMats[idx], ribbonMat = presentRibbonMats[idx];
  const group = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), wrapMat);
  box.position.y = size / 2;
  group.add(box);
  const ribbonA = new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 1.02, size * 0.14), ribbonMat);
  ribbonA.position.y = size / 2;
  group.add(ribbonA);
  const ribbonB = new THREE.Mesh(new THREE.BoxGeometry(size * 0.14, size * 1.02, size * 1.02), ribbonMat);
  ribbonB.position.y = size / 2;
  group.add(ribbonB);
  const bow = new THREE.Mesh(new THREE.SphereGeometry(size * 0.14, 8, 6), ribbonMat);
  bow.position.y = size + size * 0.05;
  group.add(bow);
  return enableShadows(group);
}

// Winter Rooms: "christmas lights... all over the place" -- direct
// request. A swag (a sagging QuadraticBezierCurve3, same droop technique
// as buildHangingVines' vines) strung near the ceiling in a random subset
// of cells, either along X or along Z, with small emissive "bulb" spheres
// spaced along it. The wire is one merged mesh; bulbs are merged per
// color (not per cell) since there are only 4 bulb colors total -- same
// "cap the draw-call count, not the instance count" approach as the dome
// ceiling/vines above.
const LIGHT_STRAND_CHANCE = 0.45;
const BULB_COLORS = [0xff3b30, 0x34c759, 0x4da6ff, 0xffd60a];
function buildChristmasLights() {
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x1d2b1d, roughness: 0.8 });
  const wireGeos = [];
  const bulbGeosByColor = BULB_COLORS.map(() => []);
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      if (Math.random() > LIGHT_STRAND_CHANCE) continue;
      const c = cellCenter(x, y);
      const horizontal = Math.random() < 0.5;
      const half = CELL_SIZE * 0.42;
      const sag = 0.35 + Math.random() * 0.35;
      const jitter = (Math.random() - 0.5) * 1.5;
      const start = horizontal
        ? new THREE.Vector3(c.x - half, WALL_HEIGHT - 0.15, c.z + jitter)
        : new THREE.Vector3(c.x + jitter, WALL_HEIGHT - 0.15, c.z - half);
      const end = horizontal
        ? new THREE.Vector3(c.x + half, WALL_HEIGHT - 0.15, c.z + jitter)
        : new THREE.Vector3(c.x + jitter, WALL_HEIGHT - 0.15, c.z + half);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      mid.y -= sag;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      wireGeos.push(new THREE.TubeGeometry(curve, 10, 0.012, 5, false));
      const bulbCount = 5 + Math.floor(Math.random() * 3);
      const colorOffset = Math.floor(Math.random() * BULB_COLORS.length);
      curve.getPoints(bulbCount - 1).forEach((p, i) => {
        const g = new THREE.SphereGeometry(0.07, 8, 6);
        g.translate(p.x, p.y, p.z);
        bulbGeosByColor[(i + colorOffset) % BULB_COLORS.length].push(g);
      });
    }
  }
  if (wireGeos.length > 0) facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(wireGeos), wireMat));
  BULB_COLORS.forEach((color, i) => {
    if (bulbGeosByColor[i].length === 0) return;
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4 });
    facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(bulbGeosByColor[i]), mat));
  });
}

/* ================= real-time wall mirror (lobby) ================= */
// Hand-rolled planar reflection (same technique as three.js's Reflector
// example, not available here since that's an ES-module example file and
// this project is a classic script). Simplified for a mirror whose plane
// is axis-aligned and faces +Z, which is all the lobby needs -- that
// lets the camera-reflection math skip general plane/matrix algebra.
//
// `occluders` (the solid wall segment + baseboard the mirror is mounted
// on) must be hidden during the reflected pass for the same reason the
// mirror mesh itself is: the reflected camera's position is the real
// camera's position mirrored *through* the mirror plane, which places it
// outside the building, behind that wall. The wall is genuinely solid
// geometry (it still blocks real player movement), so left visible it
// sits directly between the reflected camera and the room it's supposed
// to be looking back into -- the reflected camera sees only the wall's
// own backside and the empty void beyond, i.e. black, not the room
// (direct report: the mirror just showed a flat gray panel, confirmed by
// reading the render target's pixels back -- they were ~(0,0,0), not a
// render of the room at all).
function createWallMirror(x, y, z, width, height, occluders) {
  const rtHeight = Math.round(512 * (height / width));
  const renderTarget = new THREE.WebGLRenderTarget(512, rtHeight);
  const virtualCamera = new THREE.PerspectiveCamera(70, width / height, 0.1, 150);

  const texture = renderTarget.texture;

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture }));
  mesh.position.set(x, y, z);
  // Mirrors are horizontally flipped relative to a naive render -- flipping
  // the plane's own scale (rather than the old repeat=-1/offset=1 UV trick)
  // avoids relying on REPEAT wrapping on a non-power-of-two render target
  // size, which isn't guaranteed to behave the same across GPUs/drivers.
  mesh.scale.x = -1;

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.16, height + 0.16, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 0.4, metalness: 0.6 })
  );
  frame.position.set(x, y, z - 0.03);

  const tmpDir = new THREE.Vector3();
  const tmpLookTarget = new THREE.Vector3();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    // Hide the mirror and the view-model hands for the reflected pass --
    // the mirror avoids infinite recursion, the hands avoid floating
    // unreflected at the real camera's own position in the reflection.
    mesh.visible = false;
    if (viewModelGroup) viewModelGroup.visible = false;
    if (occluders) for (const o of occluders) o.visible = false;

    camera.getWorldDirection(tmpDir);
    virtualCamera.position.set(camera.position.x, camera.position.y, 2 * z - camera.position.z);
    tmpLookTarget.set(virtualCamera.position.x + tmpDir.x, virtualCamera.position.y + tmpDir.y, virtualCamera.position.z - tmpDir.z);
    virtualCamera.up.set(0, 1, 0);
    virtualCamera.lookAt(tmpLookTarget);

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(scene, virtualCamera);
    renderer.setRenderTarget(prevTarget);

    mesh.visible = true;
    if (viewModelGroup) viewModelGroup.visible = true;
    if (occluders) for (const o of occluders) o.visible = true;
  };

  const group = new THREE.Group();
  group.add(frame, mesh);
  return group;
}

/* ================= movement + collision ================= */

const PLAYER_R = 0.35;
const WALK_SPEED = 5.0, RUN_SPEED = 7.5, MONSTER_SPEED = 5.9;
const keys = { w: false, a: false, s: false, d: false, shift: false };
let controlsLocked = false;
let currentArea = 'lobby'; // 'lobby' | 'facility'
let lobbyColliders = [];
let lobbyFloatingCrates = []; // the Hazmat/Monster shop kiosks -- bobbed + spun in tick()
let facilityColliders = [];

function isBlocked(x, z) {
  const colliders = currentArea === 'facility' ? facilityColliders : lobbyColliders;
  for (const b of colliders) {
    if (x > b.minX - PLAYER_R && x < b.maxX + PLAYER_R && z > b.minZ - PLAYER_R && z < b.maxZ + PLAYER_R) return true;
  }
  if (currentArea === 'facility') {
    for (const d of doors) {
      if (d.state === 'closed' && x > d.rect.minX - PLAYER_R && x < d.rect.maxX + PLAYER_R && z > d.rect.minZ - PLAYER_R && z < d.rect.maxZ + PLAYER_R) return true;
    }
  }
  return false;
}

function isLocked() { return document.pointerLockElement === renderer.domElement; }
function applyLookDelta(mx, my) {
  yaw -= mx * 0.0022;
  pitch -= my * 0.0022;
  pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch));
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}
// Same Pointer Lock fallback as hollowtread -- it silently fails in some
// browsers/contexts, so movement/look must not depend on it succeeding.
let dragLooking = false;
renderer.domElement.addEventListener('mousedown', () => {
  if (gameStarted && !controlsLocked && !isLocked()) dragLooking = true;
});
document.addEventListener('mouseup', () => { dragLooking = false; });
document.addEventListener('mousemove', (e) => {
  if (controlsLocked) return;
  if (isLocked() || dragLooking) applyLookDelta(e.movementX, e.movementY);
});

/* ---- jump / double-jump dive ---- */
// Jump #1 is a normal vertical hop. Jump #2, taken while still airborne,
// is a "dive" instead -- a forward lunge with an immediate downward arc
// rather than more height -- followed by a 3s cooldown (from the moment
// the dive is triggered) before the player can jump again at all.
const JUMP_SPEED = 4.2;
const GRAVITY = 14;
// Direct request: "when you dive you speed up really fast then slow down
// and stop for 0.5sec". The burst itself is still instantaneous (nothing
// is faster than jumping straight to top speed), raised from 9 to 13 so
// that burst actually reads as "really fast" rather than just a brisk
// jog; SLIDE_DECAY_RATE is new and much steeper than the old single 3.5
// (airborne)/6 (grounded) decay pair, so the slow-down after landing is a
// quick, deliberate brake instead of a long gradual coast. STAND_UP_MS
// (the frozen stop once velocity actually hits 0) is now exactly the
// requested 500ms, down from 650.
const DIVE_FORWARD_SPEED = 13;
const DIVE_DOWNWARD_BOOST = 2.5;
const DIVE_AIRBORNE_DECAY_RATE = 3.5;
const DIVE_SLIDE_DECAY_RATE = 14;
const DIVE_COOLDOWN_MS = 3000;
const STAND_UP_MS = 500;
let verticalVelocity = 0;
let jumpCount = 0; // 0 = grounded, 1 = single jump used (airborne), 2 = dove (airborne)
let diveVelX = 0, diveVelZ = 0;
let diveCooldownUntil = 0;
// A dive now commits the player: WASD is locked out from the moment it
// triggers ('diving') through landing-and-sliding-to-a-stop ('sliding')
// and a brief forced recovery ('standing') before normal control resumes
// -- previously the player could freely steer at full speed throughout a
// dive, which made the "lunge" meaningless.
let moveState = 'normal'; // 'normal' | 'diving' | 'sliding' | 'standing'
let standUpUntil = 0;

function resetJumpState() {
  verticalVelocity = 0; jumpCount = 0; diveVelX = 0; diveVelZ = 0; moveState = 'normal';
}
function tryJump() {
  if (!isPlayingNow()) return;
  const now = Date.now();
  if (jumpCount === 0 && moveState === 'normal') {
    verticalVelocity = JUMP_SPEED;
    jumpCount = 1;
  } else if (jumpCount === 1 && now >= diveCooldownUntil) {
    let mx = 0, mz = 0;
    if (keys.w) mz -= 1;
    if (keys.s) mz += 1;
    if (keys.a) mx -= 1;
    if (keys.d) mx += 1;
    if (!mx && !mz) mz = -1; // no movement keys held -- dive straight ahead
    const len = Math.hypot(mx, mz); mx /= len; mz /= len;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    diveVelX = (mx * c + mz * s) * DIVE_FORWARD_SPEED;
    diveVelZ = (-mx * s + mz * c) * DIVE_FORWARD_SPEED;
    verticalVelocity = -DIVE_DOWNWARD_BOOST;
    jumpCount = 2;
    diveCooldownUntil = now + DIVE_COOLDOWN_MS;
    moveState = 'diving';
  }
}

function movePlayer(dt) {
  const speed = mode === 'monster' ? MONSTER_SPEED : (keys.shift ? RUN_SPEED : WALK_SPEED);
  // WASD is locked out for the whole dive -> slide -> stand-up sequence --
  // only 'normal' responds to it. See the moveState comment above.
  if (moveState === 'normal') {
    let mx = 0, mz = 0;
    if (keys.w) mz -= 1;
    if (keys.s) mz += 1;
    if (keys.a) mx -= 1;
    if (keys.d) mx += 1;
    if (mx || mz) {
      const len = Math.hypot(mx, mz); mx /= len; mz /= len;
      const s = Math.sin(yaw), c = Math.cos(yaw);
      const wx = mx * c + mz * s, wz = -mx * s + mz * c;
      const prevX = camera.position.x, prevZ = camera.position.z;
      const stepX = camera.position.x + wx * speed * dt;
      if (!isBlocked(stepX, camera.position.z)) camera.position.x = stepX;
      const stepZ = camera.position.z + wz * speed * dt;
      if (!isBlocked(camera.position.x, stepZ)) camera.position.z = stepZ;
      advanceFootstep(Math.hypot(camera.position.x - prevX, camera.position.z - prevZ));
    }
  }

  if (diveVelX || diveVelZ) {
    const stepX = camera.position.x + diveVelX * dt;
    if (!isBlocked(stepX, camera.position.z)) camera.position.x = stepX; else diveVelX = 0;
    const stepZ = camera.position.z + diveVelZ * dt;
    if (!isBlocked(camera.position.x, stepZ)) camera.position.z = stepZ; else diveVelZ = 0;
    // Sliding (grounded, post-landing) loses speed much faster than the
    // dive's own airborne momentum does -- floor friction, not just air
    // drag -- so the burst reads as speed-up-then-hard-brake rather than
    // a long gradual coast to a stop.
    const decay = Math.max(0, 1 - dt * (moveState === 'sliding' ? DIVE_SLIDE_DECAY_RATE : DIVE_AIRBORNE_DECAY_RATE));
    diveVelX *= decay; diveVelZ *= decay;
    if (Math.hypot(diveVelX, diveVelZ) < 0.05) { diveVelX = 0; diveVelZ = 0; }
  }

  if (jumpCount > 0 || camera.position.y > EYE_H) {
    verticalVelocity -= GRAVITY * dt;
    camera.position.y += verticalVelocity * dt;
    if (camera.position.y <= EYE_H) {
      camera.position.y = EYE_H;
      verticalVelocity = 0;
      jumpCount = 0;
      // Landing out of a dive doesn't hand control back yet -- the slide
      // (still carrying diveVel momentum) has to finish first.
      if (moveState === 'diving') moveState = 'sliding';
    }
  }

  if (moveState === 'sliding' && diveVelX === 0 && diveVelZ === 0) {
    moveState = 'standing';
    standUpUntil = Date.now() + STAND_UP_MS;
  } else if (moveState === 'standing' && Date.now() >= standUpUntil) {
    moveState = 'normal';
  }
}

const blocker = document.getElementById('blocker');
let gameStarted = false;
function startGame() {
  gameStarted = true;
  blocker.style.display = 'none';
  startLobbyWaitPeriod(); // the 30s map-vote/auto-start timer begins only once the player actually drops in
  const p = renderer.domElement.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}
blocker.addEventListener('click', startGame);
document.addEventListener('pointerlockchange', () => {
  if (isLocked()) blocker.style.display = 'none';
  else if (gameStarted && !controlsLocked && shopModal.hidden && mapConsoleModal.hidden) blocker.style.display = 'flex';
});

function isPlayingNow() {
  return gameStarted && !controlsLocked && blocker.style.display === 'none'
    && shopModal.hidden && mapConsoleModal.hidden;
}

document.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'KeyW': keys.w = true; break;
    case 'KeyS': keys.s = true; break;
    case 'KeyA': keys.a = true; break;
    case 'KeyD': keys.d = true; break;
    case 'ShiftLeft': case 'ShiftRight': keys.shift = true; break;
    case 'KeyE': tryInteract(); break;
    case 'Space': e.preventDefault(); tryJump(); break;
    case 'KeyF': if (isPlayingNow()) toggleAfkMode(); break;
  }
});
document.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'KeyW': keys.w = false; break;
    case 'KeyS': keys.s = false; break;
    case 'KeyA': keys.a = false; break;
    case 'KeyD': keys.d = false; break;
    case 'ShiftLeft': case 'ShiftRight': keys.shift = false; break;
  }
});

/* ================= lobby ================= */

const LOBBY_SIZE = { x: 30, z: 18 };
const WALL_HEIGHT = 4.2;
const MAP_DOOR_COLORS = [0x2a9fd6, 0xaa2a2a, 0x3cc85a, 0xc8aa2a, 0x9a3cc8, 0xc86e2a, 0x2ac8a0, 0xc82a6e];
let interactables = [];
let lobbyGroup = null;
// Keep-clear zones for the lobby's random barrel scatter (see buildLobby)
// -- every fixed piece of lobby furniture (shop crates, Map Console
// kiosk, each map-vote portal) registers its own position+radius here as
// it's built, so a randomly-placed barrel can be rerolled away from it
// instead of landing on top of / inside it.
let lobbyKeepClearZones = [];
// "Make it so you can see the AI in the lobby" -- direct request. A
// handful of idle hazmat-suited bots (the same mesh used for in-round
// survivor bots) wander the lobby forever once buildLobby() spawns them
// at boot -- not tied to any round, just ambient company so the lobby
// doesn't read as completely empty between rounds. See buildLobby's own
// spawn loop and tickLobbyBots below.
let lobbyBots = [];

function lobbySpawnPoint() { return new THREE.Vector3(0, EYE_H, 2); }

// All three built-in maps are 10x10 with a lowered door chance (0.3 ->
// 0.12) -- direct request to shrink the grid and thin out the doors,
// which at the old 20x20/0.3 defaults added up to a lot of stop-and-open
// interruptions to cross the whole map. Re-generated in place (not just
// "create if totally missing") so a save from before this change still
// gets the new size/door count rather than being stuck at the old one
// forever -- same "always re-apply" spirit as carveMinesStartRoom below.
const BUILTIN_MAP_SIZE = 10;
const BUILTIN_MAP_DOOR_CHANCE = 0.12;
function ensureStarterMap() {
  const existing = K.listMaps(window.localStorage).find((m) => m.name === 'Starter Facility');
  if (!existing || existing.width !== BUILTIN_MAP_SIZE || existing.height !== BUILTIN_MAP_SIZE) {
    const starter = K.createEmptyMap(BUILTIN_MAP_SIZE, BUILTIN_MAP_SIZE, 'Starter Facility');
    K.randomizeMaze(starter, Math.random, BUILTIN_MAP_DOOR_CHANCE);
    if (existing) starter.id = existing.id; // keep the same id so it isn't a brand-new map in the console's list
    K.saveMap(window.localStorage, starter);
  }
}
// A second, distinct map -- buildFacility() special-cases mapData.name
// === 'Mines' for the dark/flickering/minecart/gate-door look (see its
// own comments). Seeded once, alongside the starter map, rather than
// folded into ensureStarterMap() so it still gets added for anyone who
// already has a save with only "Starter Facility" in it.
// Mines' survivor spawn (0,0) sits inside one big, fully open room instead
// of a normal 1-cell-wide maze corridor -- direct request: "it should
// start in a big open room, but then the mine tunnels are much smaller
// passageways... a little claustrophobic." Carving it is just opening
// every *internal* edge of a MINES_ROOM_SIZE x MINES_ROOM_SIZE block of
// cells after randomizeMaze() runs; the block's own outer boundary edges
// are left exactly as randomizeMaze carved them, so the room still
// connects out into the rest of the maze through whatever doors/openings
// it naturally generated there, same as any other maze wall. See the
// matching MINES_ROOM_SIZE check in buildFacility()'s tunnel-narrowing
// pass below for why the room and the narrow tunnels can share one
// constant: cells inside it are left full-width, cells outside it aren't.
const MINES_ROOM_SIZE = 3;
function carveMinesStartRoom(map) {
  for (let x = 0; x < MINES_ROOM_SIZE; x++) {
    for (let y = 0; y < MINES_ROOM_SIZE; y++) {
      if (x + 1 < MINES_ROOM_SIZE) map.vEdges[x + 1][y] = 'open';
      if (y + 1 < MINES_ROOM_SIZE) map.hEdges[x][y + 1] = 'open';
    }
  }
}
function ensureMinesMap() {
  // Re-carves the start room into an already-existing "Mines" save too
  // (not just a freshly-created one), so a browser that already had a
  // Mines map saved from before this room existed still gets it on next
  // load, rather than needing the map deleted and regenerated by hand.
  // Same treatment for the grid size/door chance -- see BUILTIN_MAP_SIZE.
  let mines = K.listMaps(window.localStorage).find((m) => m.name === 'Mines');
  if (!mines || mines.width !== BUILTIN_MAP_SIZE || mines.height !== BUILTIN_MAP_SIZE) {
    const id = mines ? mines.id : undefined;
    mines = K.createEmptyMap(BUILTIN_MAP_SIZE, BUILTIN_MAP_SIZE, 'Mines');
    if (id) mines.id = id;
    K.randomizeMaze(mines, Math.random, BUILTIN_MAP_DOOR_CHANCE);
  }
  carveMinesStartRoom(mines);
  K.saveMap(window.localStorage, mines);
}
// A third built-in map -- a flooded sewer network. Unlike Mines it needs
// no special start-room carving (a plain generated maze reads fine as a
// sewer's tunnel network), so this just (re)creates it at the shared
// built-in size/door chance if it's missing or the wrong size --
// buildFacility()'s own isSewer branch (see its comments) supplies all of
// the actual sewer look: damp mossy-brick/concrete textures, a partial
// water fill, sloshing footstep audio, and movement ripples.
function ensureSewerMap() {
  const existing = K.listMaps(window.localStorage).find((m) => m.name === 'Sewer');
  if (!existing || existing.width !== BUILTIN_MAP_SIZE || existing.height !== BUILTIN_MAP_SIZE) {
    const sewer = K.createEmptyMap(BUILTIN_MAP_SIZE, BUILTIN_MAP_SIZE, 'Sewer');
    K.randomizeMaze(sewer, Math.random, BUILTIN_MAP_DOOR_CHANCE);
    if (existing) sewer.id = existing.id;
    K.saveMap(window.localStorage, sewer);
  }
}
// A fourth built-in map -- "a map that has no doors" (direct request).
// Reuses the exact same randomizeMaze generator as every other built-in
// map, just with doorChance 0 -- every edge the maze would otherwise have
// made a door comes out 'open' (permanently passable) instead, so it's
// still a proper maze of separate rooms/corridors, never a single
// wall-less open floor. buildFacility()'s own isWinterRooms branch (see
// its comments) supplies the actual look: damp yellow carpet, yellow
// striped wallpaper, a styrofoam-tile ceiling, and Christmas decor.
function ensureWinterRoomsMap() {
  const existing = K.listMaps(window.localStorage).find((m) => m.name === 'Winter Rooms');
  if (!existing || existing.width !== BUILTIN_MAP_SIZE || existing.height !== BUILTIN_MAP_SIZE) {
    const winter = K.createEmptyMap(BUILTIN_MAP_SIZE, BUILTIN_MAP_SIZE, 'Winter Rooms');
    K.randomizeMaze(winter, Math.random, 0);
    if (existing) winter.id = existing.id;
    K.saveMap(window.localStorage, winter);
  }
}

// Maps hidden from play/voting "for now" (direct request) -- the map data
// itself is untouched (ensureSewerMap keeps regenerating it, and it still
// exists in storage), it's just excluded everywhere a player could pick or
// vote for a map to play. Remove a name from this set to bring it back.
const HIDDEN_MAP_NAMES = new Set(['Sewer']);
function listPlayableMaps() {
  return K.listMaps(window.localStorage).filter((m) => !HIDDEN_MAP_NAMES.has(m.name));
}

// Sewer's partial flood fill -- direct request: "about 1/4 filled with
// water". A flat, semi-transparent plane at a fixed fraction of the
// facility's own wall height, so it scales with WALL_HEIGHT automatically
// if that ever changes rather than needing its own hand-tuned constant.
const SEWER_WATER_LEVEL = WALL_HEIGHT * 0.25;
// Set by buildSewerWater() for a Sewer round, null otherwise (reset at the
// top of buildFacility() for every round, Sewer or not) -- movePlayer's
// footstep accumulator and animate()'s per-frame tick both check this
// before doing any ripple/splash work, so every other map pays nothing.
let waterState = null;
function buildSewerWater(spanX, spanZ) {
  // The ripple "shader" is a plain 2D canvas used as a MeshStandardMaterial
  // bumpMap: stamping a soft white blob at a mover's position and fading
  // the whole canvas toward black a little every frame gives real lit,
  // moving ripples (bump mapping reacts correctly to the facility's own
  // point lights, direction included) without the cost of displacing an
  // actual subdivided water mesh every frame -- the plane itself stays a
  // single flat quad.
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  // Dark green (direct request), not the previous teal -- a murkier,
  // more stagnant-looking pool color.
  const mat = new THREE.MeshStandardMaterial({
    color: 0x142e12, transparent: true, opacity: 0.85, roughness: 0.3, metalness: 0.1,
    bumpMap: texture, bumpScale: 0.18, depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 4, spanZ + 4), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(FACILITY_CENTER.x, SEWER_WATER_LEVEL, FACILITY_CENTER.z);
  mesh.renderOrder = 1; // after the floor underneath it, so transparency blends correctly
  facilityGroup.add(mesh);
  waterState = {
    mesh, ctx, texture, size,
    minX: FACILITY_CENTER.x - (spanX + 4) / 2, maxX: FACILITY_CENTER.x + (spanX + 4) / 2,
    minZ: FACILITY_CENTER.z - (spanZ + 4) / 2, maxZ: FACILITY_CENTER.z + (spanZ + 4) / 2,
    trackers: new Map(), // mover object -> last {x, z} it was stamped at
  };
}
// Sewer: "vines hanging from the ceiling all over the place" -- direct
// request. One drooping vine in a random subset of cells (not literally
// every one of a 10x10 grid's cells -- that would be wall-to-wall
// foliage), hanging from the dome ceiling built above down into the
// room, each a TubeGeometry along a gentle 3-point curve for an organic
// droop/sway rather than a stiff straight rod. Merged into one mesh, same
// performance reason as every other per-cell prop in this file.
const VINE_CHANCE = 0.4;
function buildHangingVines() {
  const vineMat = new THREE.MeshStandardMaterial({ color: 0x24401f, roughness: 0.9 });
  const vineGeos = [];
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      if (Math.random() > VINE_CHANCE) continue;
      const c = cellCenter(x, y);
      const ox = (Math.random() - 0.5) * CELL_SIZE * 0.7;
      const oz = (Math.random() - 0.5) * CELL_SIZE * 0.7;
      const length = 1.2 + Math.random() * 1.8;
      const sway = (Math.random() - 0.5) * 0.7;
      const top = new THREE.Vector3(c.x + ox, WALL_HEIGHT, c.z + oz);
      const mid = new THREE.Vector3(c.x + ox + sway * 0.5, WALL_HEIGHT - length * 0.5, c.z + oz + sway * 0.3);
      const bottom = new THREE.Vector3(c.x + ox + sway, WALL_HEIGHT - length, c.z + oz + sway * 0.6);
      const curve = new THREE.QuadraticBezierCurve3(top, mid, bottom);
      vineGeos.push(new THREE.TubeGeometry(curve, 6, 0.025 + Math.random() * 0.02, 5, false));
    }
  }
  if (vineGeos.length === 0) return;
  const vines = new THREE.Mesh(mergeBufferGeometries(vineGeos), vineMat);
  facilityGroup.add(vines);
}
// Draws one soft ripple at a world position into the water's ripple
// canvas. `strength` scales both the blob's radius and brightness -- the
// player's own footsteps (see advanceFootstep in movePlayer) use 1,
// NPCs/the monster use a bit less so the player's own steps still read as
// the most prominent ripples near the camera.
function stampRipple(worldX, worldZ, strength) {
  if (!waterState) return;
  const { ctx, size, minX, maxX, minZ, maxZ } = waterState;
  const u = (worldX - minX) / (maxX - minX);
  const v = (worldZ - minZ) / (maxZ - minZ);
  const cx = u * size, cy = v * size;
  const r = 15 * strength;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  grad.addColorStop(0, 'rgba(255,255,255,' + (0.55 * strength) + ')');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter'; // overlapping ripples brighten instead of replacing each other
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}
// Called every frame from animate() while a Sewer round is active: fades
// the ripple canvas toward black (old ripples disappear) and stamps a new
// ripple for every bot/monster that's moved far enough since its last one
// -- the player's own ripples are stamped separately, from its footstep
// accumulator, so they land exactly on each footstep rather than once per
// frame.
function updateWaterRipples(dt) {
  if (!waterState) return;
  const { ctx, size, texture, trackers } = waterState;
  ctx.globalAlpha = Math.min(1, dt * 2.2);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;
  texture.needsUpdate = true;

  const movers = [];
  for (const bot of bots) if (bot.alive) movers.push(bot.group);
  if (monster && monster.group) movers.push(monster.group);
  const seen = new Set();
  for (const m of movers) {
    seen.add(m);
    const last = trackers.get(m);
    if (!last) { trackers.set(m, { x: m.position.x, z: m.position.z }); continue; }
    const d = Math.hypot(m.position.x - last.x, m.position.z - last.z);
    if (d > 1.1) {
      stampRipple(m.position.x, m.position.z, 0.7);
      last.x = m.position.x; last.z = m.position.z;
    }
  }
  // Drop trackers for movers that no longer exist (round ended, bot removed).
  for (const key of trackers.keys()) if (!seen.has(key)) trackers.delete(key);
}

// A tiny procedural splash sound (no audio asset pipeline exists in this
// project at all yet, so this is synthesized rather than sourced/licensed)
// for the sloshing-footstep request below -- a short burst of band-passed
// noise with a fast decay reads as a shallow-water splash. Lazily created
// on first use since browsers block audio until a user gesture, which the
// game already requires anyway (clicking to lock the pointer).
let sewerAudioCtx = null;
function getSewerAudioCtx() {
  if (!sewerAudioCtx) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    sewerAudioCtx = new Ctor();
  }
  if (sewerAudioCtx.state === 'suspended') sewerAudioCtx.resume();
  return sewerAudioCtx;
}
function playSplash(volume) {
  const ctx = getSewerAudioCtx();
  if (!ctx) return;
  const dur = 0.22;
  const bufferSize = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    const t = i / bufferSize;
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.3);
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 850 + Math.random() * 500;
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  noise.connect(filter).connect(gain).connect(ctx.destination);
  noise.start();
}
// The player's own footstep cadence -- accumulates actual distance moved
// (see movePlayer) and fires once per FOOTSTEP_STRIDE meters, regardless
// of map. Only a Sewer round (waterState set) actually does anything with
// it, so every other map pays nothing for this.
let footstepAccum = 0;
const FOOTSTEP_STRIDE = 1.3;
function advanceFootstep(dist) {
  footstepAccum += dist;
  if (footstepAccum < FOOTSTEP_STRIDE) return;
  footstepAccum = 0;
  if (!waterState) return;
  stampRipple(camera.position.x, camera.position.z, 1);
  playSplash(0.16 + Math.random() * 0.07);
}

// The map-vote portals used to show a rendered top-down diagram of the
// maze (a throwaway scene of plain wall boxes, shot from a fixed
// dollhouse angle). Direct feedback: "I want those to be screenshots
// from the world being played, not a rendering of the map. Rendering
// the map gives away the whole map, lol. No bueno." -- a diagram reveals
// the *entire* layout before anyone's set foot in it, which defeats the
// point of a maze. Replaced with a real screenshot taken from inside an
// actual round on that map (see schedulePreviewCapture/captureMapPreview
// below), cached per map in localStorage under MAP_PREVIEW_PREFIX+mapId
// and reused/refreshed every time that map gets played again. A map
// nobody has played yet has no screenshot to show, so its portal falls
// back to buildUnexploredPreviewTexture()'s plain placeholder instead.
const MAP_PREVIEW_PREFIX = 'kk_map_preview_';
let pendingPreviewCapture = null; // { mapId, atMs } -- see animate()
function schedulePreviewCapture(mapId) {
  // ~0.5s into the round: buildFacility() + the spawn camera position are
  // already set synchronously before this is called, so even the very
  // next rendered frame shows the real spawn view -- the extra delay is
  // just to let that first frame actually land before grabbing it, not
  // to wait out playTransition's fade/title-card, which are a DOM
  // overlay drawn on top of the canvas and don't appear in a screenshot
  // of the canvas itself.
  pendingPreviewCapture = { mapId, atMs: Date.now() + 500 };
}
function captureMapPreview(mapId) {
  try {
    window.localStorage.setItem(MAP_PREVIEW_PREFIX + mapId, renderer.domElement.toDataURL('image/jpeg', 0.72));
  } catch (err) {
    console.warn('Could not save a map preview screenshot:', err);
  }
}
let unexploredPreviewTexture = null;
function buildUnexploredPreviewTexture() {
  if (unexploredPreviewTexture) return unexploredPreviewTexture;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#121318';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#3a3d46';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.fillStyle = '#6b6f7a';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', c.width / 2, c.height / 2 - 10);
  ctx.font = '20px sans-serif';
  ctx.fillText('Not yet explored', c.width / 2, c.height - 28);
  unexploredPreviewTexture = new THREE.CanvasTexture(c);
  return unexploredPreviewTexture;
}
function loadMapPreviewTexture(mapId) {
  let dataUrl = null;
  try { dataUrl = window.localStorage.getItem(MAP_PREVIEW_PREFIX + mapId); } catch (err) { /* no storage access */ }
  return dataUrl ? new THREE.TextureLoader().load(dataUrl) : buildUnexploredPreviewTexture();
}

// A framed map-vote portal: a real screenshot of the map (see above) in a
// dark frame, with a name+vote-count plaque mounted below it -- replacing
// the old plain flat colored door panel, per direct reference to another
// game's wall-mounted map-vote frames (preview + name + "Votes: N"
// plate). Still functionally a vote kiosk, not a walkable door: entering
// a round is still driven entirely by finalizeLobbyVote(), never by
// physically walking through this.
function buildMapEntryDoor(x, z, color, mapId, mapName, mapData) {
  const frameW = 2.4, frameH = 1.8, frameDepth = 0.15, frameBorder = 0.14;
  const plaqueW = frameW, plaqueH = 0.6, plaqueGap = 0.1;
  const centerY = 2.3;

  const group = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.7, metalness: 0.1 });
  const frameGeos = [];
  const topBar = new THREE.BoxGeometry(frameW, frameBorder, frameDepth);
  topBar.translate(0, frameH / 2 - frameBorder / 2, 0);
  frameGeos.push(topBar);
  const bottomBar = new THREE.BoxGeometry(frameW, frameBorder, frameDepth);
  bottomBar.translate(0, -frameH / 2 + frameBorder / 2, 0);
  frameGeos.push(bottomBar);
  const leftBar = new THREE.BoxGeometry(frameBorder, frameH, frameDepth);
  leftBar.translate(-frameW / 2 + frameBorder / 2, 0, 0);
  frameGeos.push(leftBar);
  const rightBar = new THREE.BoxGeometry(frameBorder, frameH, frameDepth);
  rightBar.translate(frameW / 2 - frameBorder / 2, 0, 0);
  frameGeos.push(rightBar);
  group.add(new THREE.Mesh(mergeBufferGeometries(frameGeos), frameMat));

  const previewMat = new THREE.MeshStandardMaterial({ map: loadMapPreviewTexture(mapId), roughness: 0.9 });
  const preview = new THREE.Mesh(
    new THREE.PlaneGeometry(frameW - frameBorder * 2 - 0.02, frameH - frameBorder * 2 - 0.02),
    previewMat
  );
  preview.position.z = frameDepth / 2 + 0.01;
  group.add(preview);

  const plaqueMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.6 });
  const plaqueY = -frameH / 2 - plaqueGap - plaqueH / 2;
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(plaqueW, plaqueH, 0.1), plaqueMat);
  plaque.position.y = plaqueY;
  group.add(plaque);

  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = 512; labelCanvas.height = 160;
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(plaqueW - 0.1, plaqueH - 0.1),
    new THREE.MeshBasicMaterial({ map: labelTex, transparent: true })
  );
  labelPlane.position.set(0, plaqueY, 0.051);
  group.add(labelPlane);

  function redrawLabel(count) {
    const ctx = labelCanvas.getContext('2d');
    ctx.fillStyle = '#15171c';
    ctx.fillRect(0, 0, labelCanvas.width, labelCanvas.height);
    ctx.fillStyle = '#e9e4d8';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(mapName, labelCanvas.width / 2, 66);
    ctx.fillStyle = '#d6a81e';
    ctx.font = '34px sans-serif';
    ctx.fillText('Votes: ' + count, labelCanvas.width / 2, 124);
    labelTex.needsUpdate = true;
  }
  redrawLabel(0);

  group.position.set(x, centerY, z);
  // these portals stand along the lobby's east wall facing west, into
  // the room -- a plane's default +Z normal rotated -90 deg about Y
  // points down -X, which is "into the room" from the east wall.
  group.rotation.y = -Math.PI / 2;
  lobbyGroup.add(group);

  const light = new THREE.PointLight(color, 1.2, 7);
  light.position.set(x, centerY, z + 1.2);
  lobbyGroup.add(light);
  lobbyKeepClearZones.push({ x, z, r: 2.6 });

  // hint is computed live (vote tally changes), see animate()'s isMapDoor
  // case; the plaque's own redraw (also tally-driven) happens there too.
  interactables.push({
    position: new THREE.Vector3(x, centerY, z), radius: 3.2,
    onInteract: () => castMapVote(mapId), isMapDoor: true, mapId, mapName,
    redrawLabel, lastRenderedVoteCount: -1,
    setPreviewTexture: (tex) => { previewMat.map = tex; previewMat.needsUpdate = true; },
  });
}

function buildLobby() {
  if (lobbyGroup) scene.remove(lobbyGroup);
  lobbyGroup = new THREE.Group();
  scene.add(lobbyGroup);
  lobbyColliders = [];
  interactables = [];
  lobbyFloatingCrates = [];
  lobbyKeepClearZones = [{ x: 0, z: 0, r: 4 }, { x: 0, z: 2, r: 3 }]; // room center + the fixed player spawn

  const floorMat = makePbrMaterial('worn_tile_floor', LOBBY_SIZE.x / 4, LOBBY_SIZE.z / 4, { roughness: 0.85 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(LOBBY_SIZE.x, LOBBY_SIZE.z), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  lobbyGroup.add(floor);

  const lobbyCeilingTex = makeMottledTexture('#201f22', { speckles: 1600, streaks: 18 });
  lobbyCeilingTex.repeat.set(LOBBY_SIZE.x / 5, LOBBY_SIZE.z / 5);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(LOBBY_SIZE.x, LOBBY_SIZE.z), new THREE.MeshStandardMaterial({ map: lobbyCeilingTex, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = WALL_HEIGHT * 1.4;
  lobbyGroup.add(ceiling);

  const wallMat = makePbrMaterial('concrete_block_wall', LOBBY_SIZE.x / 3, (WALL_HEIGHT * 1.4) / 2.2, { roughness: 0.95 });
  const lobbyBaseboardMat = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.4, metalness: 0.2 });
  function wall(cx, cz, sizeX, sizeZ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, WALL_HEIGHT * 1.4, sizeZ), wallMat);
    mesh.position.set(cx, (WALL_HEIGHT * 1.4) / 2, cz);
    mesh.castShadow = true; mesh.receiveShadow = true;
    lobbyGroup.add(mesh);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(sizeX + 0.04, 0.3, sizeZ + 0.04), lobbyBaseboardMat);
    baseboard.position.set(cx, 0.15, cz);
    lobbyGroup.add(baseboard);
    lobbyColliders.push({ minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 });
    return [mesh, baseboard];
  }
  const northWall = wall(0, -LOBBY_SIZE.z / 2, LOBBY_SIZE.x, 0.4);
  wall(0, LOBBY_SIZE.z / 2, LOBBY_SIZE.x, 0.4);
  wall(-LOBBY_SIZE.x / 2, 0, 0.4, LOBBY_SIZE.z);
  wall(LOBBY_SIZE.x / 2, 0, 0.4, LOBBY_SIZE.z);

  // Overhead lights.
  for (const lx of [-9, 0, 9]) {
    const light = new THREE.PointLight(0xfff4d2, 1.4, 20);
    light.position.set(lx, WALL_HEIGHT * 1.2, 0);
    lobbyGroup.add(light);
  }

  // The two Skin Shop kiosks (one per MONSTER_SKINS/HAZMAT_SKINS pool)
  // are floating wood crates -- reusing the real wood_planks PBR material
  // from the facility's physical crates -- that bob and slowly spin in
  // place (see the lobbyFloatingCrates loop in tick()) rather than a
  // static box, so the two read as a slightly supernatural "shop" rather
  // than more lobby furniture identical to the Map Console kiosk.
  function buildFloatingShopCrate(x, z, category, label) {
    const crate = buildStyledCrate(1.4);
    crate.position.set(x, 1.5, z);
    crate.castShadow = true; crate.receiveShadow = true;
    crate.userData.floatSeed = Math.random() * 10;
    crate.userData.floatBaseY = crate.position.y;
    lobbyGroup.add(crate);
    lobbyFloatingCrates.push(crate);
    interactables.push({ position: new THREE.Vector3(x, 1.1, z), radius: 3.2, hint: 'Press E to open the ' + label, onInteract: () => openShopModal(category) });
    lobbyColliders.push({ minX: x - 0.8, maxX: x + 0.8, minZ: z - 0.8, maxZ: z + 0.8 });
    lobbyKeepClearZones.push({ x, z, r: 2.4 });
  }
  // The Hazmat kiosk -- "the wardrobe", since hazmat skins are the
  // survivor's own outfit -- is a grounded rusty metal locker instead of
  // a floating crate: direct request, "make the wardrobe a rusty closet
  // to the side of the lobby". Reuses sharedBarrelMat (the same
  // rusty_metal_02 PBR material as the facility's barrels/minecart) for a
  // worn, lived-in look rather than a new texture, and stays out of
  // lobbyFloatingCrates -- a locker bobbing and spinning in place like
  // the Monster kiosk's "slightly supernatural" crate would look absurd.
  function buildRustyCloset(x, z, category, label) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.65), sharedBarrelMat);
    body.position.y = 1.05;
    group.add(body);

    // Two door-sized panels with a visible center seam (rather than one
    // flat slab) plus a handle each, so it reads as an openable closet.
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x332c25, roughness: 0.8, metalness: 0.4 });
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.9, 0.04), doorMat);
      door.position.set(side * 0.265, 1.05, 0.335);
      group.add(door);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), sharedBarrelMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(side * 0.46, 1.0, 0.37);
      group.add(handle);
    }
    // A couple of raised ribs near the top, breaking up the flat door
    // faces -- a cheap "worn metal locker" detail.
    for (const vy of [1.65, 1.5]) {
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.05), sharedBarrelMat);
      vent.position.set(0, vy, 0.34);
      group.add(vent);
    }

    group.position.set(x, 0, z);
    enableShadows(group);
    lobbyGroup.add(group);
    interactables.push({ position: new THREE.Vector3(x, 1.1, z), radius: 3.2, hint: 'Press E to open the ' + label, onInteract: () => openShopModal(category) });
    lobbyColliders.push({ minX: x - 0.6, maxX: x + 0.6, minZ: z - 0.4, maxZ: z + 0.4 });
    lobbyKeepClearZones.push({ x, z, r: 2.4 });
    return group;
  }
  buildRustyCloset(-LOBBY_SIZE.x / 2 + 3, -6, 'hazmat', 'Hazmat Skin Shop');
  buildFloatingShopCrate(-LOBBY_SIZE.x / 2 + 3, 6, 'monster', 'Monster Skin Shop');

  // Map Console kiosk.
  const mapKiosk = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 2), new THREE.MeshStandardMaterial({ color: 0x3c6ec8, roughness: 0.5, metalness: 0.4 }));
  mapKiosk.position.set(-LOBBY_SIZE.x / 2 + 3, 1.1, 0);
  mapKiosk.castShadow = true; mapKiosk.receiveShadow = true;
  lobbyGroup.add(mapKiosk);
  interactables.push({ position: mapKiosk.position.clone(), radius: 3.2, hint: 'Press E to open the Map Console', onInteract: openMapConsole });
  lobbyColliders.push({ minX: mapKiosk.position.x - 1, maxX: mapKiosk.position.x + 1, minZ: mapKiosk.position.z - 1, maxZ: mapKiosk.position.z + 1 });
  lobbyKeepClearZones.push({ x: mapKiosk.position.x, z: mapKiosk.position.z, r: 2.4 });

  // One physical door per saved map, spaced along the east wall (spacing
  // shrinks automatically so any number of maps stays inside the wall).
  const maps = listPlayableMaps();
  if (maps.length > 0) {
    const spacing = Math.min(3.4, (LOBBY_SIZE.z - 2) / maps.length);
    const startZ = -((maps.length - 1) * spacing) / 2;
    maps.forEach((m, i) => {
      const z = startZ + i * spacing;
      const color = MAP_DOOR_COLORS[i % MAP_DOOR_COLORS.length];
      buildMapEntryDoor(LOBBY_SIZE.x / 2 - 3, z, color, m.id, m.name, m);
    });
  }

  // Real-time wall mirror, mounted on the north wall facing into the room.
  lobbyGroup.add(createWallMirror(0, 1.6, -LOBBY_SIZE.z / 2 + 0.22, 3, 2.2, northWall));
  lobbyKeepClearZones.push({ x: 0, z: -LOBBY_SIZE.z / 2 + 0.22, r: 2.6 }); // keep barrels from blocking it

  // Red rusty barrels -- hugging the north/south walls rather than
  // scattered across the open floor (direct report: "make the barrels in
  // the lobby off to the side" -- loose anywhere in the room, they kept
  // landing in the middle of the main east-west walkway between the shop
  // kiosks and the map-vote portals). Placed last, after every other
  // piece of lobby furniture above has registered its own
  // lobbyKeepClearZones entry, and rerolled (rather than just checked
  // once) against all of them so a barrel can never land on top of /
  // inside a shop crate, the Map Console kiosk, a map-vote portal, or the
  // mirror (previously this only kept clear of the room's center, which
  // left every one of those free to be landed on -- direct report:
  // "placing objects inside one another").
  for (let i = 0; i < 10; i++) {
    let x, z, attempts = 0;
    do {
      x = (Math.random() - 0.5) * (LOBBY_SIZE.x - 4);
      z = (Math.random() < 0.5 ? -1 : 1) * (LOBBY_SIZE.z / 2 - 1.3 - Math.random() * 1.4);
      attempts++;
    } while (
      attempts < 40 &&
      // a box check, not a circular-distance check: these colliders are
      // axis-aligned squares (barrel-vs-barrel especially, since each
      // placed barrel registers itself with r equal to its own exact
      // half-width, no safety margin), and a Euclidean-distance check
      // against two squares under-rejects a diagonal arrangement -- two
      // 1.8-wide boxes whose centers are a hair over 1.8 apart on the
      // diagonal still overlap on both axes even though their *center*
      // distance clears a naive "< combined radius" circular check.
      lobbyKeepClearZones.some((zone) => Math.abs(x - zone.x) < zone.r + 0.9 && Math.abs(z - zone.z) < zone.r + 0.9)
    );
    if (attempts >= 40) continue; // couldn't find a clear spot -- skip this barrel rather than force an overlap
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14), sharedBarrelMat);
    barrel.position.set(x, 0.7, z);
    barrel.castShadow = true; barrel.receiveShadow = true;
    lobbyGroup.add(barrel);
    lobbyColliders.push({ minX: x - 0.9, maxX: x + 0.9, minZ: z - 0.9, maxZ: z + 0.9 });
    lobbyKeepClearZones.push({ x, z, r: 0.9 }); // so the next barrel also keeps clear of this one
  }

  spawnLobbyBots();
}

// Picks a random open floor spot inside the lobby, clear of furniture
// (reusing the same lobbyKeepClearZones registry the barrel scatter
// above checks against) -- used both for an idle lobby bot's starting
// position and for its next wander target.
function pickLobbyWanderTarget() {
  for (let attempts = 0; attempts < 20; attempts++) {
    const x = (Math.random() - 0.5) * (LOBBY_SIZE.x - 5);
    const z = (Math.random() - 0.5) * (LOBBY_SIZE.z - 3);
    if (!lobbyKeepClearZones.some((zone) => Math.hypot(x - zone.x, z - zone.z) < zone.r)) return { x, z };
  }
  return { x: 0, z: 0 };
}
// (Re)spawns the lobby's idle wandering bots -- called once from
// buildLobby() itself (so there's *something* visible immediately) and
// again from the hazmat model's own GLTFLoader onLoad callback once the
// real rigged model is actually ready, since that load resolves well
// after buildLobby() already ran and buildHazmatMesh() would otherwise
// permanently fall back to the old procedural placeholder for these.
function spawnLobbyBots() {
  for (const bot of lobbyBots) lobbyGroup.remove(bot.group);
  lobbyBots = [];
  for (let i = 0; i < 3; i++) {
    const spot = pickLobbyWanderTarget();
    const group = buildHazmatMesh();
    group.position.set(spot.x, 0, spot.z);
    enableShadows(group);
    lobbyGroup.add(group);
    lobbyBots.push({ group, seed: Math.random() * 100, target: pickLobbyWanderTarget() });
  }
}
// Slower than a round survivor's actual WALK_SPEED -- these are just
// idling around, not fleeing anything.
const LOBBY_BOT_SPEED = WALK_SPEED * 0.55;
function tickLobbyBots(dt, nowSec) {
  for (const bot of lobbyBots) {
    const dx = bot.target.x - bot.group.position.x, dz = bot.target.z - bot.group.position.z;
    const dist = Math.hypot(dx, dz);
    let moving = false;
    if (dist < 0.6) {
      bot.target = pickLobbyWanderTarget();
    } else {
      const nx = dx / dist, nz = dz / dist;
      bot.group.position.x += nx * LOBBY_BOT_SPEED * dt;
      bot.group.position.z += nz * LOBBY_BOT_SPEED * dt;
      bot.group.rotation.y = Math.atan2(nx, nz);
      moving = true;
    }
    animateWalkCycle(bot.group.userData, moving, nowSec, bot.seed);
    tickHazmatModelAnim(bot.group.userData, moving, dt);
    bot.group.position.y = moving ? Math.abs(Math.sin(nowSec * WALK_CYCLE_SPEED + bot.seed)) * 0.04 : 0;
  }
}

/* ================= facility (built from a saved map's data) ================= */

const CELL_SIZE = 6.3; // kept at this size (down from an original 7) across the built-in maps' later resize from 20x20 to 10x10 -- not tied to grid size, just a corridor-width tuning value
const WALL_THICKNESS = 0.4;
const DOOR_CLOSED_DURATION = 5;
const DOOR_COOLDOWN_DURATION = 10;
const DOOR_INTERACT_RADIUS = 3;
const FACILITY_CENTER = { x: 0, z: 300 };
let GRID_W = 5, GRID_H = 5;
let BASE_X = FACILITY_CENTER.x - (CELL_SIZE * GRID_W) / 2;
let BASE_Z = FACILITY_CENTER.z - (CELL_SIZE * GRID_H) / 2;

function cellCenter(x, y) {
  return { x: BASE_X + x * CELL_SIZE + CELL_SIZE / 2, z: BASE_Z + y * CELL_SIZE + CELL_SIZE / 2 };
}
function cellKey(x, y) { return x + ',' + y; }
function worldToCell(x, z) {
  const cx = Math.round((x - BASE_X - CELL_SIZE / 2) / CELL_SIZE);
  const cy = Math.round((z - BASE_Z - CELL_SIZE / 2) / CELL_SIZE);
  return [Math.max(0, Math.min(GRID_W - 1, cx)), Math.max(0, Math.min(GRID_H - 1, cy))];
}
function randomSpawnCell(list, fallback) {
  if (!list || list.length === 0) return fallback;
  const entry = list[Math.floor(Math.random() * list.length)];
  return [entry.x, entry.y];
}
// Round start used to hard-code yaw=0, so whichever way that happened to
// point depended entirely on the maze's random layout around the spawn
// cell -- half the time that's a blank wall a few feet away, both for the
// player stepping in and for the auto-captured lobby-portal screenshot
// (schedulePreviewCapture/captureMapPreview), which fires early in the
// round and froze whatever the camera was facing (direct report: the
// portal previews were "pointed at a random wall"). Pick a yaw that
// actually looks down an open corridor from the spawn cell instead: a
// plain open connection first (no door panel filling the view up close),
// falling back to a door connection, and only to the old yaw=0 if a spawn
// cell is somehow fully walled in.
function pickFacingYaw(cellX, cellY) {
  const neighbors = cellNeighbors.get(cellKey(cellX, cellY)) || [];
  if (neighbors.length === 0) return 0;
  const open = neighbors.find((n) => !n.door) || neighbors[0];
  const from = cellCenter(cellX, cellY);
  const to = cellCenter(open.x, open.y);
  return Math.atan2(-(to.x - from.x), -(to.z - from.z));
}

let facilityGroup = null;
let doors = [];
let cellNeighbors = new Map();
let facilityLights = [];

function buildFacility(mapData) {
  if (facilityGroup) scene.remove(facilityGroup);
  facilityGroup = new THREE.Group();
  scene.add(facilityGroup);
  facilityColliders = [];
  doors = [];
  cellNeighbors = new Map();
  facilityLights = [];
  waterState = null; // only Sewer (see isSewer below) rebuilds this
  // Every floor-level prop (scattered crate/minecart, author-placed
  // barrel/worklight/crate) is tracked here as it's created so a final
  // safety pass, right before buildFacility() returns, can guarantee no
  // spawn point ends up physically inside one -- belt-and-suspenders on
  // top of the per-cell spawnCellKeys exclusion each placement loop
  // already does, since that only excludes a prop's *own* cell and can't
  // account for a prop in a neighboring cell reaching in via its
  // PLAYER_R-inflated collider.
  const floorProps = [];
  // Mines: a second map (see ensureMinesMap) that reuses the same facility
  // builder but swaps in a darker/closer fog, far dimmer and more erratic
  // flickering lights, mine-cart props, and gate doors (see each below)
  // instead of Starter Facility's hazard-stripe panel doors.
  const isMines = mapData.name === 'Mines';
  // Sewer: a third map (see ensureSewerMap) that reuses the same facility
  // builder but swaps in damp mossy-brick/concrete textures, a murky green
  // fog, and a partial water fill with sloshing footsteps and movement
  // ripples (see the isSewer water-plane block further down).
  const isSewer = mapData.name === 'Sewer';
  // Winter Rooms: a fourth map (see ensureWinterRoomsMap) that reuses the
  // same facility builder but swaps in damp yellow carpet, yellow striped
  // wallpaper, a styrofoam-tile ceiling, Christmas decor scattered through
  // its rooms, and no doors at all -- every maze opening came out of
  // randomizeMaze as 'open' rather than 'door' (see ensureWinterRoomsMap).
  const isWinterRooms = mapData.name === 'Winter Rooms';
  scene.fog = isMines ? new THREE.Fog(0x030303, 5, 32)
    : isSewer ? new THREE.Fog(0x0a1410, 6, 40)
    : isWinterRooms ? new THREE.Fog(0x1a140c, 8, 50)
    : new THREE.Fog(0x08090c, 10, 65);

  GRID_W = mapData.width;
  GRID_H = mapData.height;
  BASE_X = FACILITY_CENTER.x - (CELL_SIZE * GRID_W) / 2;
  BASE_Z = FACILITY_CENTER.z - (CELL_SIZE * GRID_H) / 2;

  const spanX = CELL_SIZE * GRID_W, spanZ = CELL_SIZE * GRID_H;
  // Lower roughness + a touch of metalness than the lobby floor -- a damp,
  // faintly reflective sheen under the facility's point lights. Mines
  // gets its own real (CC0, Poly Haven) dirt/rock texture set instead --
  // the tile/concrete look read as a sterile modern facility, not a dug
  // mine shaft, no matter how the geometry around it changed.
  const floorMat = isMines
    ? makePbrMaterial('dirt', (spanX + 4) / 3, (spanZ + 4) / 3, { roughness: 1 })
    : isSewer
    ? makePbrMaterial('concrete_floor_damaged_01', (spanX + 4) / 4, (spanZ + 4) / 4, { roughness: 0.85 })
    : isWinterRooms
    ? (() => {
        const tex = makeDampCarpetTexture();
        tex.repeat.set((spanX + 4) / 4, (spanZ + 4) / 4);
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
      })()
    : makePbrMaterial('worn_tile_floor', (spanX + 4) / 4, (spanZ + 4) / 4, { roughness: 0.5, metalness: 0.1 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 4, spanZ + 4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(FACILITY_CENTER.x, 0, FACILITY_CENTER.z);
  floor.receiveShadow = true;
  facilityGroup.add(floor);

  const ceilingMat = isMines
    ? makePbrMaterial('rock_face', spanX / 4, spanZ / 4, { roughness: 1 })
    : isSewer
    ? makePbrMaterial('concrete_moss', spanX / 4, spanZ / 4, { roughness: 1 })
    : isWinterRooms
    ? (() => {
        const tex = makeStyrofoamCeilingTexture();
        tex.repeat.set(spanX / 1.2, spanZ / 1.2);
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
      })()
    : (() => {
        const ceilingTex = makeMottledTexture('#28282c', { speckles: 1800, streaks: 20 });
        ceilingTex.repeat.set(spanX / 5, spanZ / 5);
        return new THREE.MeshStandardMaterial({ map: ceilingTex, roughness: 1 });
      })();
  if (isSewer) {
    // Sewer: "sphere shaped tunnels instead of halls" -- direct request.
    // One dome (an upper hemisphere, same concrete_moss material as the
    // flat ceiling everywhere else) per cell instead of one flat plane,
    // merged into a single mesh for the same performance reason every
    // other per-cell/per-edge geometry in this function is merged rather
    // than left as individual meshes. Radius is bigger than half the
    // cell's own width, so neighboring domes overlap into each other's
    // footprint and there's no flat gap at the seams -- the corridors
    // read as one continuous round tunnel rather than a row of separate
    // bumps. A flat backdrop plane still sits above the domes (cheap,
    // never actually seen from inside them) purely so a thin true gap
    // right at the maze's own outer corners shows more ceiling material
    // instead of a flash of void.
    const domeRadius = CELL_SIZE * 0.62;
    const domeGeo = new THREE.SphereGeometry(domeRadius, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const domeGeos = [];
    for (let x = 0; x < GRID_W; x++) {
      for (let y = 0; y < GRID_H; y++) {
        const c = cellCenter(x, y);
        const g = domeGeo.clone();
        g.translate(c.x, WALL_HEIGHT, c.z);
        domeGeos.push(g);
      }
    }
    const domesMerged = mergeBufferGeometries(domeGeos);
    ceilingMat.side = THREE.BackSide; // seen from inside/underneath the dome
    const domes = new THREE.Mesh(domesMerged, ceilingMat);
    facilityGroup.add(domes);

    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 4, spanZ + 4), ceilingMat.clone());
    backdrop.material.side = THREE.FrontSide;
    backdrop.rotation.x = Math.PI / 2;
    backdrop.position.set(FACILITY_CENTER.x, WALL_HEIGHT + domeRadius * 0.9, FACILITY_CENTER.z);
    facilityGroup.add(backdrop);

    buildHangingVines();
  } else {
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(spanX + 4, spanZ + 4), ceilingMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(FACILITY_CENTER.x, WALL_HEIGHT, FACILITY_CENTER.z);
    facilityGroup.add(ceiling);
    if (isWinterRooms) buildChristmasLights();
  }

  if (isSewer) buildSewerWater(spanX, spanZ);

  // Mines walls use the same real dirt texture as its corner-fill rock
  // (see the isMines block below) rather than Starter Facility's
  // concrete blocks -- a dug dirt tunnel, not a poured-concrete corridor.
  const wallMat = isMines
    ? makePbrMaterial('excavated_soil_wall', CELL_SIZE / 2.2, WALL_HEIGHT / 2.2, { roughness: 1 })
    : isSewer
    ? makePbrMaterial('brick_moss_001', CELL_SIZE / 2.2, WALL_HEIGHT / 2.2, { roughness: 0.9 })
    : isWinterRooms
    ? (() => {
        const tex = makeStripedWallpaperTexture();
        tex.repeat.set(CELL_SIZE / 2.2, WALL_HEIGHT / 2.2);
        return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
      })()
    : makePbrMaterial('concrete_block_wall', CELL_SIZE / 2.2, WALL_HEIGHT / 2.2, { roughness: 0.95 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.4, metalness: 0.2 });
  // Wall segments and baseboards are collected here and merged into just
  // two meshes total (see the mergeBufferGeometries() calls below, right
  // after both edge loops finish) instead of two THREE.Mesh objects per
  // segment -- a 20x20 facility has 400+ wall segments, and one draw call
  // (plus GPU upload) per segment was the single biggest contributor to
  // the facility-entry freeze this whole pass fixes. Every segment is the
  // same shared material either way, so merging is visually identical.
  const wallGeos = [];
  const baseboardGeos = [];
  function buildWallSegment(cx, cz, orientation) {
    const sizeX = orientation === 'vertical' ? WALL_THICKNESS : CELL_SIZE;
    const sizeZ = orientation === 'vertical' ? CELL_SIZE : WALL_THICKNESS;
    const wallGeo = new THREE.BoxGeometry(sizeX, WALL_HEIGHT, sizeZ);
    wallGeo.translate(cx, WALL_HEIGHT / 2, cz);
    wallGeos.push(wallGeo);
    const baseboardGeo = new THREE.BoxGeometry(sizeX + 0.04, 0.26, sizeZ + 0.04);
    baseboardGeo.translate(cx, 0.13, cz);
    baseboardGeos.push(baseboardGeo);
    facilityColliders.push({ minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 });
  }
  // Every door in a given map shares the exact same spanLength/WALL_HEIGHT
  // (both are constants here, not per-cell), so the hazard-stripe texture
  // and panel material only need to be built once and reused -- a 20x20
  // map has well over a hundred doors, and cloning a fresh texture plus
  // compiling a brand-new material for each one (the old per-door code)
  // was a major contributor to the facility-entry freeze this replaces.
  const doorSpanLength = CELL_SIZE - 0.6;
  const sharedDoorTex = makeHazardStripeTexture();
  sharedDoorTex.repeat.set(doorSpanLength / 2.4, (WALL_HEIGHT - 0.3) / 2.4);
  sharedDoorTex.needsUpdate = true;
  const sharedDoorPanelMat = new THREE.MeshStandardMaterial({ map: sharedDoorTex, roughness: 0.55, metalness: 0.4 });
  // A bright, always-on outline traced around every doorway opening --
  // direct request, "make the doors visible by having an outline around
  // them" -- so a door reads as a door at a glance, not just another wall
  // segment, even before the hazard stripes or interact hint are visible.
  // One shared LineBasicMaterial (doors are few enough post-10x10/lower-
  // door-chance resize that merging the geometry too isn't worth it, see
  // the wall-merging comment above for where that line actually matters).
  const sharedDoorOutlineMat = new THREE.LineBasicMaterial({ color: 0xffd24a });
  const sharedDoorIndicatorGeo = new THREE.SphereGeometry(0.09, 10, 8);
  function buildDoor(cx, cz, orientation) {
    const spanLength = doorSpanLength;
    const sizeX = orientation === 'vertical' ? WALL_THICKNESS : spanLength;
    const sizeZ = orientation === 'vertical' ? spanLength : WALL_THICKNESS;
    const doorGroup = isMines
      ? buildGateDoor(orientation, spanLength, WALL_HEIGHT)
      : buildComposedDoor(orientation, spanLength, WALL_HEIGHT, sharedDoorPanelMat, true);
    // Shadow-casting from well over a hundred multi-mesh door groups (on
    // top of every wall segment doing the same) was the other major
    // contributor to the freeze -- doors are small and sit flush in a
    // wall, so losing their own cast shadow isn't noticeable.
    doorGroup.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    doorGroup.position.set(cx, WALL_HEIGHT * 1.5, cz); // starts open: tucked up out of the doorway
    facilityGroup.add(doorGroup);

    // The outline traces the doorway OPENING in the wall, not the sliding
    // panel above -- added straight to facilityGroup (not as a child of
    // doorGroup) so it stays put while doorGroup's own position animates
    // between open/closed in tickDoors.
    const outlineBox = new THREE.BoxGeometry(
      orientation === 'vertical' ? WALL_THICKNESS + 0.02 : spanLength,
      WALL_HEIGHT,
      orientation === 'vertical' ? spanLength : WALL_THICKNESS + 0.02
    );
    const outline = new THREE.LineSegments(new THREE.EdgesGeometry(outlineBox), sharedDoorOutlineMat);
    outline.position.set(cx, WALL_HEIGHT / 2, cz);
    facilityGroup.add(outline);

    // A small status-light sphere mounted above the doorway's center,
    // visible from either approach direction -- tickDoors recolors it
    // each frame: green once you're close enough to actually press E
    // right now, red while closed/cooling down, dim amber if open but
    // still out of interact range. Direct request: "a button that glows
    // green when you are able to press it and glows red when it is on
    // cooldown". A sphere (not a flat panel) so it reads the same from
    // both sides without needing to orient it per approach direction.
    const indicatorMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, emissive: 0x4a3a1a, emissiveIntensity: 0.6, roughness: 0.35 });
    const indicator = new THREE.Mesh(sharedDoorIndicatorGeo, indicatorMat);
    indicator.position.set(cx, WALL_HEIGHT - 0.35, cz);
    facilityGroup.add(indicator);

    const door = {
      group: doorGroup, cx, cz,
      rect: { minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 },
      state: 'open', timer: 0,
      indicatorMat,
    };
    doors.push(door);
    return door;
  }
  function addEdge(ax, ay, bx, by, door) {
    const a = cellKey(ax, ay), b = cellKey(bx, by);
    if (!cellNeighbors.has(a)) cellNeighbors.set(a, []);
    if (!cellNeighbors.has(b)) cellNeighbors.set(b, []);
    cellNeighbors.get(a).push({ x: bx, y: by, door });
    cellNeighbors.get(b).push({ x: ax, y: ay, door });
  }

  // Build the facility directly from the map's edge grid -- vEdges[x][y]
  // is the edge to the left of cell (x,y), hEdges[x][y] the edge above
  // it (see js/maplogic.js). Boundary edges are always 'wall'.
  for (let x = 0; x <= GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      const state = mapData.vEdges[x][y];
      const edgeX = BASE_X + x * CELL_SIZE;
      const edgeZ = BASE_Z + y * CELL_SIZE + CELL_SIZE / 2;
      if (state === 'wall') {
        buildWallSegment(edgeX, edgeZ, 'vertical');
      } else if (x > 0 && x < GRID_W) {
        if (state === 'door') addEdge(x - 1, y, x, y, buildDoor(edgeX, edgeZ, 'vertical'));
        else addEdge(x - 1, y, x, y, null);
      }
    }
  }
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y <= GRID_H; y++) {
      const state = mapData.hEdges[x][y];
      const edgeX = BASE_X + x * CELL_SIZE + CELL_SIZE / 2;
      const edgeZ = BASE_Z + y * CELL_SIZE;
      if (state === 'wall') {
        buildWallSegment(edgeX, edgeZ, 'horizontal');
      } else if (y > 0 && y < GRID_H) {
        if (state === 'door') addEdge(x, y - 1, x, y, buildDoor(edgeX, edgeZ, 'horizontal'));
        else addEdge(x, y - 1, x, y, null);
      }
    }
  }

  if (wallGeos.length > 0) {
    const wallMesh = new THREE.Mesh(mergeBufferGeometries(wallGeos), wallMat);
    wallMesh.receiveShadow = true;
    facilityGroup.add(wallMesh);
  }
  if (baseboardGeos.length > 0) {
    facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(baseboardGeos), baseboardMat));
  }

  // Mines-only: narrow every tunnel cell outside the open start room
  // (see carveMinesStartRoom/MINES_ROOM_SIZE above) down to a cramped
  // TUNNEL_WIDTH by filling in each cell's corners with rock, leaving a
  // "+"-shaped crossing just wide enough to walk through regardless of
  // which of that cell's edges the maze actually opened. A corner is
  // only skipped when one of its two adjacent edges is a *door* -- a
  // door's frame spans almost that whole edge, so a filler there would
  // poke into it. A plain 'open' edge has no frame object at all (it's
  // just a gap to the next cell), so corners next to one are still
  // filled -- without this, any long straight run of the maze (open on
  // two opposite sides, no doors) would get zero narrowing at all and
  // stay full-width, undercutting the claustrophobic effect everywhere
  // it matters most.
  if (isMines) {
    const TUNNEL_WIDTH = 2.8;
    const cornerSize = (CELL_SIZE - TUNNEL_WIDTH) / 2;
    const cornerOffset = TUNNEL_WIDTH / 2 + cornerSize / 2;
    // Same real dirt texture as the tunnel walls (not a separate
    // procedural canvas swatch) -- these corner fillers ARE wall, just a
    // different box shape, and a mismatched material here would read as
    // an obvious patch rather than the same dug tunnel continuing.
    const rockMat = makePbrMaterial('excavated_soil_wall', cornerSize / 1.4, WALL_HEIGHT / 2.2, { roughness: 1 });
    const rockGeos = [];
    // Periodic timber support frames (two posts + an overhead crossbeam,
    // real wood_planks PBR texture) -- the single detail that most reads
    // as "an actual mine" rather than a reskinned corridor, so it's worth
    // the extra geometry even though it's purely decorative (no collider:
    // posts sit inset from the tunnel's own walkable width, and missing
    // them by a few cm doesn't matter for a visual-only prop). Oriented
    // per-cell to actually cross the corridor it sits in (posts on the
    // two side walls, crossbeam spanning between them) rather than a
    // fixed world-axis orientation, which would plant posts in the
    // middle of the walkway on half the maze's corridor runs. Skipped at
    // junctions/dead-ends (ambiguous which way to orient) and thinned to
    // roughly 1-in-3 straight cells so frames read as periodic framing,
    // not a fence post every single step.
    const beamGeos = [];
    const POST_SIZE = 0.16, POST_INSET = 0.3, BEAM_SIZE = 0.22;
    const postOffset = TUNNEL_WIDTH / 2 - POST_INSET;
    const postHeight = WALL_HEIGHT - 0.06;
    function addBeamFrame(cx, cz, alongX) {
      const halfSpan = postOffset + POST_SIZE / 2;
      if (alongX) {
        for (const sx of [-1, 1]) {
          const g = new THREE.BoxGeometry(POST_SIZE, postHeight, POST_SIZE);
          g.translate(cx + sx * postOffset, postHeight / 2, cz);
          beamGeos.push(g);
        }
        const beam = new THREE.BoxGeometry(halfSpan * 2, BEAM_SIZE, BEAM_SIZE);
        beam.translate(cx, WALL_HEIGHT - BEAM_SIZE / 2, cz);
        beamGeos.push(beam);
      } else {
        for (const sz of [-1, 1]) {
          const g = new THREE.BoxGeometry(POST_SIZE, postHeight, POST_SIZE);
          g.translate(cx, postHeight / 2, cz + sz * postOffset);
          beamGeos.push(g);
        }
        const beam = new THREE.BoxGeometry(BEAM_SIZE, BEAM_SIZE, halfSpan * 2);
        beam.translate(cx, WALL_HEIGHT - BEAM_SIZE / 2, cz);
        beamGeos.push(beam);
      }
    }
    for (let x = 0; x < GRID_W; x++) {
      for (let y = 0; y < GRID_H; y++) {
        if (x < MINES_ROOM_SIZE && y < MINES_ROOM_SIZE) continue; // the open room stays full width
        const { x: cx, z: cz } = cellCenter(x, y);
        const leftOk = mapData.vEdges[x][y] !== 'door';
        const rightOk = mapData.vEdges[x + 1][y] !== 'door';
        const topOk = mapData.hEdges[x][y] !== 'door';
        const bottomOk = mapData.hEdges[x][y + 1] !== 'door';
        const corners = [
          { sx: -1, sz: -1, ok: leftOk && topOk },
          { sx: 1, sz: -1, ok: rightOk && topOk },
          { sx: -1, sz: 1, ok: leftOk && bottomOk },
          { sx: 1, sz: 1, ok: rightOk && bottomOk },
        ];
        for (const c of corners) {
          if (!c.ok) continue;
          const gx = cx + c.sx * cornerOffset, gz = cz + c.sz * cornerOffset;
          const g = new THREE.BoxGeometry(cornerSize, WALL_HEIGHT, cornerSize);
          g.translate(gx, WALL_HEIGHT / 2, gz);
          rockGeos.push(g);
          facilityColliders.push({
            minX: gx - cornerSize / 2, maxX: gx + cornerSize / 2,
            minZ: gz - cornerSize / 2, maxZ: gz + cornerSize / 2,
          });
        }
        if ((x + y) % 3 === 0) {
          const connLeft = mapData.vEdges[x][y] !== 'wall';
          const connRight = mapData.vEdges[x + 1][y] !== 'wall';
          const connTop = mapData.hEdges[x][y] !== 'wall';
          const connBottom = mapData.hEdges[x][y + 1] !== 'wall';
          const horizontalThrough = connLeft && connRight && !(connTop || connBottom);
          const verticalThrough = connTop && connBottom && !(connLeft || connRight);
          if (horizontalThrough) addBeamFrame(cx, cz, true);
          else if (verticalThrough) addBeamFrame(cx, cz, false);
        }
      }
    }
    if (rockGeos.length > 0) facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(rockGeos), rockMat));
    if (beamGeos.length > 0) {
      const beamMat = makePbrMaterial('wood_planks', 1, 1, { roughness: 0.9 });
      facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(beamGeos), beamMat));
    }
  }

  // Flickering corridor lights (with a visible fixture, not a bare point
  // light), ceiling conduit pipes, and scattered debris crates -- all to
  // reinforce the enclosed-hallway feel alongside the ceiling above.
  const fixtureMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xfff0c8, emissiveIntensity: 1.2, roughness: 0.6 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x484c50, roughness: 0.5, metalness: 0.7 });
  // Fixture meshes are scattered at a flat 60%-per-cell rate regardless of
  // map size, but only a capped, evenly-thinned subset of them also gets a
  // real THREE.PointLight -- on a 20x20 map that's ~240 fixtures, and
  // giving every one a real light measurably broke rendering (confirmed:
  // "FRAGMENT shader uniforms count exceeds MAX_FRAGMENT_UNIFORM_VECTORS
  // (1024)" at ~250 simultaneous point lights). Unlit fixtures still read
  // as lit thanks to their own emissive material, just don't cast light.
  const MAX_AMBIENT_FIXTURE_LIGHTS = 40;
  // These per-cell chances used to be flat regardless of map size, which
  // was fine at the old 5x5 default (25 cells) but meant a 20x20 map (400
  // cells, 16x as many) tried to scatter ~16x as many fixture/pipe/prop
  // meshes -- thousands of extra objects, each with its own geometry --
  // which was the other major contributor to the facility-entry freeze.
  // Scaling each chance down so the *expected total count* stays capped
  // keeps a small map's density unchanged while keeping a big map's prop
  // count sane.
  const cellCount = GRID_W * GRID_H;
  const MAX_FIXTURE_MESHES = 90, MAX_PIPES = 90, MAX_SCATTER_PROPS = 70;
  const baseFixtureChance = isMines ? 0.45 : 0.6;
  const fixtureMeshChance = Math.min(baseFixtureChance, MAX_FIXTURE_MESHES / Math.max(1, cellCount));
  const pipeChance = Math.min(0.55, MAX_PIPES / Math.max(1, cellCount));
  const baseScatterChance = isMines ? 0.35 : 0.3;
  const scatterChance = Math.min(baseScatterChance, MAX_SCATTER_PROPS / Math.max(1, cellCount));
  const expectedFixtures = cellCount * fixtureMeshChance;
  const fixtureLightChance = Math.min(1, MAX_AMBIENT_FIXTURE_LIGHTS / Math.max(1, expectedFixtures));
  // Mines' fixtures are dimmer (lower base) and flicker far more erratically
  // (tickDoors' sibling loop below reads .erratic to pick the harsher
  // formula) than every other map's gentle, steady pulse.
  const fixtureBase = isMines ? 0.55 : 1.1;
  // Fixtures and pipes are collected and merged into one mesh each per
  // material for the same reason walls/baseboards are above -- up to 90
  // of each is still 90 extra draw calls apiece otherwise.
  const fixtureGeos = [];
  const pipeGeos = [];
  // Crates/minecarts sit at floor level with a real collider, so a spawn
  // cell is excluded from that scatter entirely -- otherwise a survivor,
  // bot, or monster could spawn stuck inside one.
  const spawnCellKeys = new Set(
    [...(mapData.survivorSpawns || []), ...(mapData.monsterSpawns || [])].map((s) => s.x + ',' + s.y)
  );
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      const { x: cx, z: cz } = cellCenter(x, y);
      if (Math.random() < fixtureMeshChance) {
        const fixtureGeo = new THREE.BoxGeometry(1.4, 0.12, 0.3);
        fixtureGeo.translate(cx, WALL_HEIGHT - 0.08, cz);
        fixtureGeos.push(fixtureGeo);
        if (Math.random() < fixtureLightChance) {
          const light = new THREE.PointLight(0xfff0c8, fixtureBase, 14);
          light.position.set(cx, WALL_HEIGHT - 0.5, cz);
          facilityGroup.add(light);
          facilityLights.push({ light, base: fixtureBase, seed: Math.random() * 100, erratic: isMines });
        }
      }
      if (Math.random() < pipeChance) {
        const alongX = Math.random() < 0.5;
        const pipeGeo = new THREE.CylinderGeometry(0.1, 0.1, CELL_SIZE * 0.9, 8);
        if (alongX) pipeGeo.rotateZ(Math.PI / 2);
        else pipeGeo.rotateX(Math.PI / 2);
        pipeGeo.translate(cx, WALL_HEIGHT - 0.3, cz);
        pipeGeos.push(pipeGeo);
      }
      const isSpawnCell = spawnCellKeys.has(x + ',' + y);
      if (isMines) {
        if (!isSpawnCell && Math.random() < scatterChance) {
          const ox = cx + (Math.random() - 0.5) * (CELL_SIZE - 3);
          const oz = cz + (Math.random() - 0.5) * (CELL_SIZE - 3);
          const cart = buildMinecart();
          cart.position.set(ox, 0, oz);
          cart.rotation.y = Math.random() * Math.PI * 2;
          facilityGroup.add(cart);
          const cartCollider = { minX: ox - 0.7, maxX: ox + 0.7, minZ: oz - 0.55, maxZ: oz + 0.55 };
          facilityColliders.push(cartCollider);
          floorProps.push({ mesh: cart, collider: cartCollider });
        }
      } else if (isWinterRooms) {
        // One of 4 prop types per scattered point, each its own collider
        // shape -- a couch is rectangular and only ever rotated in 90deg
        // steps (so its AABB collider stays axis-aligned and accurate);
        // the rest are roughly square-footprint enough that a free random
        // rotation doesn't need its own collider math.
        if (!isSpawnCell && Math.random() < scatterChance) {
          const ox = cx + (Math.random() - 0.5) * (CELL_SIZE - 3);
          const oz = cz + (Math.random() - 0.5) * (CELL_SIZE - 3);
          const roll = Math.random();
          let prop, half;
          if (roll < 0.2) {
            prop = buildChristmasTree();
            prop.rotation.y = Math.random() * Math.PI * 2;
            half = { x: 0.95, z: 0.95 };
          } else if (roll < 0.45) {
            prop = buildNutcracker();
            prop.rotation.y = Math.random() * Math.PI * 2;
            half = { x: 0.3, z: 0.3 };
          } else if (roll < 0.6) {
            prop = buildCouch();
            const quarter = Math.floor(Math.random() * 4);
            prop.rotation.y = quarter * (Math.PI / 2);
            half = quarter % 2 === 0 ? { x: 1.1, z: 0.5 } : { x: 0.5, z: 1.1 };
          } else {
            prop = buildPresent(0.4 + Math.random() * 0.3);
            prop.rotation.y = Math.random() * Math.PI * 2;
            half = { x: 0.3, z: 0.3 };
          }
          prop.position.x = ox;
          prop.position.z = oz;
          facilityGroup.add(prop);
          const propCollider = { minX: ox - half.x, maxX: ox + half.x, minZ: oz - half.z, maxZ: oz + half.z };
          facilityColliders.push(propCollider);
          floorProps.push({ mesh: prop, collider: propCollider });
        }
      } else if (!isSpawnCell && Math.random() < scatterChance) {
        const size = 0.6 + Math.random() * 0.8;
        const ox = cx + (Math.random() - 0.5) * (CELL_SIZE - 3);
        const oz = cz + (Math.random() - 0.5) * (CELL_SIZE - 3);
        const crate = buildStyledCrate(size);
        crate.position.set(ox, size * 0.31, oz); // half of the template's own 0.62 height
        crate.rotation.y = Math.random() * Math.PI * 2;
        crate.castShadow = true; crate.receiveShadow = true;
        facilityGroup.add(crate);
        const crateCollider = { minX: ox - size / 2, maxX: ox + size / 2, minZ: oz - size / 2, maxZ: oz + size / 2 };
        facilityColliders.push(crateCollider);
        floorProps.push({ mesh: crate, collider: crateCollider });
      }
    }
  }
  if (fixtureGeos.length > 0) facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(fixtureGeos), fixtureMat));
  if (pipeGeos.length > 0) facilityGroup.add(new THREE.Mesh(mergeBufferGeometries(pipeGeos), pipeMat));

  // The random ambient fixtures above are sparse enough on a big map that
  // a spawn point can unluckily land with no lit fixture anywhere nearby,
  // leaving the player or monster starting in near-total darkness -- so
  // every spawn cell gets one guaranteed light regardless of that RNG.
  for (const spawn of [...(mapData.survivorSpawns || []), ...(mapData.monsterSpawns || [])]) {
    const { x: sx, z: sz } = cellCenter(spawn.x, spawn.y);
    const light = new THREE.PointLight(0xfff0c8, fixtureBase, 14);
    light.position.set(sx, WALL_HEIGHT - 0.5, sz);
    facilityGroup.add(light);
    facilityLights.push({ light, base: fixtureBase, seed: Math.random() * 100, erratic: isMines });
  }

  // Author-placed lights + decor (map.lights / map.decor, built in the 2D
  // editor), layered on top of the random ambient fixtures above.
  for (const l of mapData.lights || []) {
    const { x: lx, z: lz } = cellCenter(l.x, l.y);
    const intensity = l.intensity != null ? l.intensity : 1.2;
    const light = new THREE.PointLight(new THREE.Color(l.color || '#fff4d2').getHex(), intensity, 14);
    light.position.set(lx, WALL_HEIGHT - 0.5, lz);
    facilityGroup.add(light);
    facilityLights.push({ light, base: intensity, seed: Math.random() * 100 });
  }
  const worklightLegMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.6, metalness: 0.5 });
  const worklightPanelMat = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff6d8, emissiveIntensity: 1.6, roughness: 0.4 });
  for (const d of mapData.decor || []) {
    if (spawnCellKeys.has(d.x + ',' + d.y)) continue; // never block a spawn cell, even an author-placed one
    const { x: dx, z: dz } = cellCenter(d.x, d.y);
    if (d.type === 'barrel') {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14), sharedBarrelMat);
      barrel.position.set(dx, 0.7, dz);
      barrel.castShadow = true; barrel.receiveShadow = true;
      facilityGroup.add(barrel);
      const barrelCollider = { minX: dx - 0.9, maxX: dx + 0.9, minZ: dz - 0.9, maxZ: dz + 0.9 };
      facilityColliders.push(barrelCollider);
      floorProps.push({ mesh: barrel, collider: barrelCollider });
    } else if (d.type === 'worklight') {
      // A tripod work light -- three splayed legs + a glowing twin-panel
      // head, plus an actual point light so it lights up the corridor.
      const standHeight = 1.7;
      const tripod = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const angle = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, standHeight, 6), worklightLegMat);
        leg.position.set(Math.cos(angle) * 0.22, standHeight / 2, Math.sin(angle) * 0.22);
        leg.rotation.z = Math.cos(angle) * 0.22;
        leg.rotation.x = Math.sin(angle) * -0.22;
        leg.castShadow = true;
        tripod.add(leg);
      }
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.14), worklightPanelMat);
      head.position.set(0, standHeight, 0);
      tripod.add(head);
      tripod.position.set(dx, 0, dz);
      facilityGroup.add(tripod);
      const wl = new THREE.PointLight(0xfff6d8, 1.6, 16);
      wl.position.set(dx, standHeight, dz);
      facilityGroup.add(wl);
      facilityLights.push({ light: wl, base: 1.6, seed: Math.random() * 100 });
      const wlCollider = { minX: dx - 0.3, maxX: dx + 0.3, minZ: dz - 0.3, maxZ: dz + 0.3 };
      facilityColliders.push(wlCollider);
      floorProps.push({ mesh: tripod, collider: wlCollider });
    } else { // 'crate', and any unrecognized future decor type as a safe default
      const size = 1.0;
      const crate = buildStyledCrate(size);
      crate.position.set(dx, size * 0.31, dz);
      crate.castShadow = true; crate.receiveShadow = true;
      facilityGroup.add(crate);
      const crateCollider = { minX: dx - size / 2, maxX: dx + size / 2, minZ: dz - size / 2, maxZ: dz + size / 2 };
      facilityColliders.push(crateCollider);
      floorProps.push({ mesh: crate, collider: crateCollider });
    }
  }

  // Final safety net: no matter how a prop ended up near a spawn point --
  // the per-cell spawnCellKeys exclusion above only ever protects a
  // prop's *own* cell, which can't account for a prop in a neighboring
  // cell whose PLAYER_R-inflated collider happens to reach into the
  // spawn cell anyway -- make it physically impossible for a spawn point
  // to come up blocked by removing any floor prop whose collider still
  // reaches a spawn point's exact position, checked once after every
  // prop above has been placed.
  for (const spawn of [...(mapData.survivorSpawns || []), ...(mapData.monsterSpawns || [])]) {
    const { x: sx, z: sz } = cellCenter(spawn.x, spawn.y);
    for (let i = floorProps.length - 1; i >= 0; i--) {
      const { mesh, collider } = floorProps[i];
      if (sx > collider.minX - PLAYER_R && sx < collider.maxX + PLAYER_R
        && sz > collider.minZ - PLAYER_R && sz < collider.maxZ + PLAYER_R) {
        facilityGroup.remove(mesh);
        const idx = facilityColliders.indexOf(collider);
        if (idx !== -1) facilityColliders.splice(idx, 1);
        floorProps.splice(i, 1);
      }
    }
  }
}

function closeDoor(door) {
  if (door.state !== 'open') return;
  // Direct request: "make it so you can't get trapped in a door when
  // closing it" -- a closed door is a solid collider (see isBlocked),
  // so letting one close while the player is still standing inside its
  // own opening would embed them in that collider. Refuse the close (the
  // door just stays open) rather than let that happen; stepping clear of
  // the threshold and pressing E again closes it normally.
  const r = door.rect;
  if (camera.position.x > r.minX - PLAYER_R && camera.position.x < r.maxX + PLAYER_R
      && camera.position.z > r.minZ - PLAYER_R && camera.position.z < r.maxZ + PLAYER_R) return;
  door.state = 'closed';
  door.timer = DOOR_CLOSED_DURATION;
}
// Colors for the per-door status sphere (see buildDoor's own comment):
// green once it's actually pressable from here right now, red for the
// whole closed+cooldown stretch where E does nothing at all, dim amber
// for "open, but walk closer first".
const DOOR_LIGHT_GREEN = 0x29ff5e, DOOR_LIGHT_RED = 0xff2a2a, DOOR_LIGHT_AMBER = 0x4a3a1a;
function tickDoors(dt) {
  for (const door of doors) {
    if (door.state === 'closed' || door.state === 'cooldown') {
      door.timer -= dt;
      if (door.timer <= 0) {
        if (door.state === 'closed') { door.state = 'cooldown'; door.timer = DOOR_COOLDOWN_DURATION; }
        else { door.state = 'open'; door.timer = 0; }
      }
    }
    const targetY = door.state === 'closed' ? WALL_HEIGHT / 2 : WALL_HEIGHT * 1.5;
    door.group.position.y += (targetY - door.group.position.y) * Math.min(1, dt * 6);

    const inRange = distanceXZ(camera.position, { x: door.cx, z: door.cz }) < DOOR_INTERACT_RADIUS;
    const canPressNow = door.state === 'open' && inRange;
    const color = canPressNow ? DOOR_LIGHT_GREEN : door.state === 'open' ? DOOR_LIGHT_AMBER : DOOR_LIGHT_RED;
    door.indicatorMat.color.setHex(color);
    door.indicatorMat.emissive.setHex(color);
    door.indicatorMat.emissiveIntensity = canPressNow || door.state !== 'open' ? 1.8 : 0.6;
  }
}

function bfsPath(startX, startY, goalX, goalY) {
  const startKey = cellKey(startX, startY), goalKey = cellKey(goalX, goalY);
  if (startKey === goalKey) return [];
  const visited = new Set([startKey]);
  const cameFrom = new Map();
  const queue = [[startX, startY]];
  while (queue.length) {
    const [cx, cy] = queue.shift();
    const neighbors = cellNeighbors.get(cellKey(cx, cy)) || [];
    for (const n of neighbors) {
      if (n.door && n.door.state === 'closed') continue;
      const nk = cellKey(n.x, n.y);
      if (visited.has(nk)) continue;
      visited.add(nk);
      cameFrom.set(nk, [cx, cy]);
      if (nk === goalKey) {
        const path = [[n.x, n.y]];
        let cur = [cx, cy];
        while (cellKey(cur[0], cur[1]) !== startKey) {
          path.unshift(cur);
          cur = cameFrom.get(cellKey(cur[0], cur[1]));
        }
        return path;
      }
      queue.push([n.x, n.y]);
    }
  }
  return null;
}
function bfsDistanceField(startX, startY) {
  const dist = new Map();
  dist.set(cellKey(startX, startY), 0);
  const queue = [[startX, startY]];
  while (queue.length) {
    const [cx, cy] = queue.shift();
    const d = dist.get(cellKey(cx, cy));
    const neighbors = cellNeighbors.get(cellKey(cx, cy)) || [];
    for (const n of neighbors) {
      if (n.door && n.door.state === 'closed') continue;
      const nk = cellKey(n.x, n.y);
      if (dist.has(nk)) continue;
      dist.set(nk, d + 1);
      queue.push([n.x, n.y]);
    }
  }
  return dist;
}
// "Make the AI pathfind instead of following a grid" -- direct request.
// bfsPath/bfsDistanceField above already give the monster/bots a real
// shortest-path-over-the-maze-graph plan, not a blind wander, but
// walking every raw path node (always an exact cell center) still reads
// as grid-locked: a mover always travels squarely north/south/east/west
// and turns a hard right angle at every single cell boundary, even
// through a straight run of open corridor or a wide room where it could
// cut the corner. hasLineOfSight/smoothPath below collapse a raw
// cell-by-cell path into the fewest straight-line stretches a mover can
// actually walk without clipping a wall or a closed door -- real
// pathfinding's visual signature -- while still remembering every door
// a collapsed stretch passed through, so door-aware behavior (the bots
// closing one behind them) keeps firing even when that door's own cell
// got folded into a longer stretch instead of stopped at individually.
function hasLineOfSight(x1, z1, x2, z2) {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  const steps = Math.max(1, Math.ceil(dist / 0.4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isBlocked(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)) return false;
  }
  return true;
}
function smoothPath(startX, startZ, rawNodes) {
  const out = [];
  let fromX = startX, fromZ = startZ, i = 0;
  while (i < rawNodes.length) {
    let furthest = i;
    for (let j = rawNodes.length - 1; j > i; j--) {
      if (hasLineOfSight(fromX, fromZ, rawNodes[j].x, rawNodes[j].z)) { furthest = j; break; }
    }
    const doors = [];
    for (let k = i; k <= furthest; k++) if (rawNodes[k].door) doors.push(rawNodes[k].door);
    out.push({ x: rawNodes[furthest].x, z: rawNodes[furthest].z, doors });
    fromX = rawNodes[furthest].x; fromZ = rawNodes[furthest].z;
    i = furthest + 1;
  }
  return out;
}
const BOT_LOOKAHEAD_STEPS = 5;

/* ================= round state ================= */

const ROUND_DURATION = 300;
const CATCH_RADIUS = 1.6;
const MONSTER_REPATH_INTERVAL = 0.5;
const BOT_DECISION_INTERVAL = 0.6;
const WAYPOINT_ARRIVE_DIST = 0.6;
const DOOR_CLOSE_ALERT_RADIUS = 10;
const SURVIVOR_WIN_REWARD = 10;
const MONSTER_WIN_REWARD = 20;
const LOBBY_COOLDOWN_MS = 30000;

let mode = null; // 'survivor' | 'monster' | null (in the lobby)
let roundActive = false;
let roundTimeLeft = 0;
let monster = null;
let bots = [];
let survivorsLeft = 0;
let currentMapData = null;
// The player no longer chooses when a round starts -- every lobby visit
// opens a fixed LOBBY_COOLDOWN_MS (30s) map vote instead. Map doors and
// the Map Console's per-map rows cast a vote (yours, changeable any
// time before the timer ends) rather than entering immediately; a fixed
// number of "other lobby" bot votes are rolled once up front so a vote
// actually has something to tally against in this single-player game.
// Highest tally (ties broken randomly) auto-starts via enterMap() when
// lobbyCooldownUntil passes -- see startLobbyWaitPeriod/finalizeLobbyVote.
let lobbyCooldownUntil = 0; // Date.now() timestamp the current wait period/vote ends at
let playerVoteId = null;
let voteBotPicks = [];
let voteFinalized = false;

// What survivor bots flee FROM: the AI monster's cell in Survivor Mode
// (the player isn't the threat there), the player's own cell in Monster
// Mode (the player IS the monster).
function threatCellForBots() {
  if (mode === 'monster') return worldToCell(camera.position.x, camera.position.z);
  if (mode === 'survivor' && monster) return worldToCell(monster.group.position.x, monster.group.position.z);
  return [0, 0];
}

function tickMonsterAI(dt, nowSec) {
  const monsterCell = worldToCell(monster.group.position.x, monster.group.position.z);

  if (nowSec - monster.lastRepath > MONSTER_REPATH_INTERVAL) {
    monster.lastRepath = nowSec;
    // Chase whichever of {player, alive survivor bots} is nearest by
    // actual path length -- not just the player, now that Survivor Mode
    // can have other survivor bots sharing the facility too.
    const candidates = [worldToCell(camera.position.x, camera.position.z)];
    for (const bot of bots) if (bot.alive) candidates.push(worldToCell(bot.group.position.x, bot.group.position.z));
    let bestPath = null;
    for (const cell of candidates) {
      const path = bfsPath(monsterCell[0], monsterCell[1], cell[0], cell[1]);
      if (path && (bestPath === null || path.length < bestPath.length)) bestPath = path;
    }
    monster.waypoints = smoothPath(monster.group.position.x, monster.group.position.z,
      (bestPath || []).map(([x, y]) => cellCenter(x, y)));
  }

  let moving = false;
  if (monster.waypoints.length > 0) {
    const target = monster.waypoints[0];
    const dx = target.x - monster.group.position.x, dz = target.z - monster.group.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < WAYPOINT_ARRIVE_DIST) {
      monster.waypoints.shift();
    } else {
      const nx = dx / dist, nz = dz / dist;
      monster.group.position.x += nx * MONSTER_SPEED * dt;
      monster.group.position.z += nz * MONSTER_SPEED * dt;
      monster.group.rotation.y = Math.atan2(nx, nz);
      moving = true;
    }
  }
  monster.moving = moving;
  if (monster.isModel) {
    // The glTF model's own walk-clip animation already drives a natural
    // bob/stride -- no extra sine bounce needed (and the fallback's
    // stops the AnimationMixer from updating while idle, in animate()).
  } else {
    animateWalkCycle(monster.group.userData, moving, nowSec, 0);
    monster.group.position.y = moving ? Math.abs(Math.sin(nowSec * WALK_CYCLE_SPEED)) * 0.04 : 0;
  }
}

function tickBotsAI(dt, nowSec) {
  const threatCell = threatCellForBots();
  const distField = bfsDistanceField(threatCell[0], threatCell[1]);

  for (const bot of bots) {
    if (!bot.alive) continue;
    if (!bot.waypoints || bot.waypoints.length === 0 || nowSec - bot.lastDecision > BOT_DECISION_INTERVAL) {
      bot.lastDecision = nowSec;
      // Climb the flow field a few cells ahead (not just the single best
      // immediate neighbor) so there's an actual short path to smooth --
      // see smoothPath's own comment above for why that matters.
      const rawPath = [];
      let cur = worldToCell(bot.group.position.x, bot.group.position.z);
      for (let step = 0; step < BOT_LOOKAHEAD_STEPS; step++) {
        const neighbors = (cellNeighbors.get(cellKey(cur[0], cur[1])) || []).filter((n) => !(n.door && n.door.state === 'closed'));
        if (neighbors.length === 0) break;
        let best = null, bestDist = -1;
        for (const n of neighbors) {
          const d = distField.has(cellKey(n.x, n.y)) ? distField.get(cellKey(n.x, n.y)) : -1;
          if (d > bestDist) { bestDist = d; best = n; }
        }
        if (!best) break;
        const c = cellCenter(best.x, best.y);
        rawPath.push({ x: c.x, z: c.z, door: best.door });
        cur = [best.x, best.y];
      }
      bot.waypoints = smoothPath(bot.group.position.x, bot.group.position.z, rawPath);
    }
    let moving = false;
    if (bot.waypoints.length > 0) {
      const target = bot.waypoints[0];
      const dx = target.x - bot.group.position.x, dz = target.z - bot.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < WAYPOINT_ARRIVE_DIST) {
        const threatWorld = cellCenter(threatCell[0], threatCell[1]);
        for (const door of target.doors) {
          if (door.state === 'open' && distanceXZ(threatWorld, { x: door.cx, z: door.cz }) < DOOR_CLOSE_ALERT_RADIUS) {
            closeDoor(door);
          }
        }
        bot.waypoints.shift();
      } else {
        const nx = dx / dist, nz = dz / dist;
        bot.group.position.x += nx * WALK_SPEED * dt;
        bot.group.position.z += nz * WALK_SPEED * dt;
        bot.group.rotation.y = Math.atan2(nx, nz);
        moving = true;
      }
    }
    animateWalkCycle(bot.group.userData, moving, nowSec, bot.seed);
    tickHazmatModelAnim(bot.group.userData, moving, dt);
    bot.group.position.y = moving ? Math.abs(Math.sin(nowSec * WALK_CYCLE_SPEED + bot.seed)) * 0.04 : 0;
  }
}
function eliminateBot(bot) {
  bot.alive = false;
  facilityGroup.remove(bot.group);
  survivorsLeft -= 1;
}

/* ================= HUD ================= */

const matchTimerEl = document.getElementById('match-timer');
const matchStatusEl = document.getElementById('match-status');
const survivorsLeftEl = document.getElementById('survivors-left');
const maskOverlayEl = document.getElementById('mask-overlay');
const afkIndicatorEl = document.getElementById('afk-indicator');
// Direct request: "add an afk mode where you wont get put into any
// rounds" -- a simple session-only (not saved) toggle. finalizeLobbyVote
// checks this and, when it's on, keeps re-opening the lobby's own vote
// wait period forever instead of ever calling enterMap -- the player
// just never leaves the lobby while it's set.
let afkMode = false;
function toggleAfkMode() {
  afkMode = !afkMode;
  afkIndicatorEl.hidden = !afkMode;
  updateMatchHud();
}
function formatTime(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60), sec = s % 60;
  return m + ':' + String(sec).padStart(2, '0');
}
function updateMatchHud() {
  if (!roundActive) {
    const cooldownLeft = lobbyCooldownUntil - Date.now();
    if (currentArea === 'lobby' && afkMode) {
      matchTimerEl.textContent = '';
      matchStatusEl.textContent = 'AFK MODE -- NOT JOINING ROUNDS';
      survivorsLeftEl.textContent = '';
    } else if (currentArea === 'lobby' && cooldownLeft > 0) {
      matchTimerEl.textContent = formatTime(cooldownLeft / 1000);
      matchStatusEl.textContent = 'NEXT ROUND STARTS IN -- VOTE FOR A MAP';
      survivorsLeftEl.textContent = '';
    } else {
      matchTimerEl.textContent = ''; matchStatusEl.textContent = ''; survivorsLeftEl.textContent = '';
    }
    return;
  }
  matchTimerEl.textContent = formatTime(roundTimeLeft);
  matchStatusEl.textContent = mode === 'survivor' ? 'SURVIVE THE MONSTER' : 'HUNT THE SURVIVORS';
  survivorsLeftEl.textContent = bots.length > 0
    ? (survivorsLeft + (mode === 'survivor' ? ' Other Survivors Left' : ' Survivors Left'))
    : '';
}

/* ================= title card + scene transitions ================= */

const fadeOverlay = document.getElementById('fade-overlay');
const titleCard = document.getElementById('title-card');
function showTitleCard(mainText, subText) {
  titleCard.innerHTML = '';
  const main = document.createElement('div');
  main.textContent = mainText;
  titleCard.appendChild(main);
  if (subText) {
    const sub = document.createElement('div');
    sub.className = 'subtext';
    sub.textContent = subText;
    titleCard.appendChild(sub);
  }
  titleCard.hidden = false;
  requestAnimationFrame(() => titleCard.classList.add('show'));
}
function hideTitleCard() {
  titleCard.classList.remove('show');
  setTimeout(() => { titleCard.hidden = true; }, 700);
}
function playTransition(setupFn, title, subtitle) {
  controlsLocked = true;
  const t0 = performance.now();
  // Each stage's one-time action fires the first frame its own time
  // threshold is crossed, however late that frame actually runs -- the
  // old version used an exclusive t<X / t<Y chain of windows instead,
  // which meant that if setupFn() (building the facility) ever took
  // longer than the ~1.85s gap between the "show title" and "fade back
  // in" windows, the very next frame's t could land past BOTH windows at
  // once, skipping hideTitleCard()/fadeOverlay removal forever and
  // leaving the screen stuck black -- exactly the freeze this replaces.
  let stage = 0;
  function tick() {
    const t = (performance.now() - t0) / 1000;
    if (stage === 0) {
      fadeOverlay.classList.add('show');
      if (t >= 0.5) {
        setupFn();
        showTitleCard(title, subtitle);
        stage = 1;
      }
    } else if (stage === 1) {
      if (t >= 2.3) {
        hideTitleCard();
        fadeOverlay.classList.remove('show');
        stage = 2;
      }
    } else if (t >= 3.2) {
      controlsLocked = false;
      return;
    }
    requestAnimationFrame(tick);
  }
  tick();
}

/* ================= lobby map vote ================= */

// Rolls a fixed set of "other lobby" votes once, at the start of a wait
// period -- these don't change for the rest of the vote, only the
// player's own pick (playerVoteId) can.
function startLobbyWaitPeriod() {
  lobbyCooldownUntil = Date.now() + LOBBY_COOLDOWN_MS;
  voteFinalized = false;
  playerVoteId = null;
  const maps = listPlayableMaps();
  voteBotPicks = [];
  if (maps.length > 1) {
    const voterCount = Math.max(0, K.survivorBotCount(save.lobbySize, true));
    for (let i = 0; i < voterCount; i++) {
      voteBotPicks.push(maps[Math.floor(Math.random() * maps.length)].id);
    }
  }
}
function tallyFor(mapId) {
  return voteBotPicks.filter((id) => id === mapId).length + (playerVoteId === mapId ? 1 : 0);
}
function castMapVote(mapId) {
  if (voteFinalized) return;
  playerVoteId = mapId;
  if (!mapConsoleModal.hidden) refreshMapConsoleList();
}
function finalizeLobbyVote() {
  voteFinalized = true;
  if (afkMode) { startLobbyWaitPeriod(); return; } // never actually enter a round while AFK
  const maps = listPlayableMaps();
  if (maps.length === 0) return; // nothing saved to play (shouldn't happen -- ensureStarterMap guarantees one)
  let winner = maps[0], bestCount = -1, tied = [];
  for (const m of maps) {
    const c = tallyFor(m.id);
    if (c > bestCount) { bestCount = c; tied = [m]; }
    else if (c === bestCount) tied.push(m);
  }
  winner = tied[Math.floor(Math.random() * tied.length)];
  enterMap(winner);
}

/* ================= round start/end ================= */

function enterMap(mapData) {
  const role = (DEBUG_FORCE_ROLE === 'monster' || DEBUG_FORCE_ROLE === 'survivor')
    ? DEBUG_FORCE_ROLE
    : K.pickRole(save.lobbySize);
  if (role === 'monster') startMonsterRound(mapData);
  else startSurvivorRound(mapData);
}

function startSurvivorRound(mapData) {
  playTransition(() => {
    mode = 'survivor';
    currentMapData = mapData;
    buildFacility(mapData);
    currentArea = 'facility';
    const spawnCell = randomSpawnCell(mapData.survivorSpawns, [0, 0]);
    const spawn = cellCenter(spawnCell[0], spawnCell[1]);
    camera.position.set(spawn.x, EYE_H, spawn.z);
    yaw = pickFacingYaw(spawnCell[0], spawnCell[1]); pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');
    resetJumpState();

    const skinDef = pickRandomUnlockedMonsterSkin();
    const monsterCell = randomSpawnCell(mapData.monsterSpawns, [GRID_W - 1, GRID_H - 1]);
    const mCell = cellCenter(monsterCell[0], monsterCell[1]);
    monster = { group: buildMonsterMesh(skinDef), waypoints: [], lastRepath: -999, moving: false };
    monster.isModel = !!monster.group.userData.isModel;
    monster.group.position.set(mCell.x, 0, mCell.z);
    facilityGroup.add(monster.group);

    const botCount = K.survivorBotCount(save.lobbySize, true);
    bots = [];
    for (let i = 0; i < botCount; i++) {
      const cell = randomSpawnCell(mapData.survivorSpawns, [0, 0]);
      const pos = cellCenter(cell[0], cell[1]);
      const bot = { group: buildHazmatMesh(), seed: Math.random() * 100, alive: true, waypoints: [], lastDecision: -999 };
      bot.group.position.set(pos.x, 0, pos.z);
      facilityGroup.add(bot.group);
      bots.push(bot);
    }
    survivorsLeft = bots.length;

    roundTimeLeft = ROUND_DURATION;
    roundActive = true;
    applyViewModelSkin();
    updateMatchHud();
    maskOverlayEl.hidden = false; // the hazmat suit's gas-mask lens -- Survivor Mode only
    schedulePreviewCapture(mapData.id);
  }, 'SURVIVOR MODE', 'Survive 5 minutes. Close doors to slow it down.');
}

function startMonsterRound(mapData) {
  playTransition(() => {
    mode = 'monster';
    currentMapData = mapData;
    buildFacility(mapData);
    currentArea = 'facility';
    const spawnCell = randomSpawnCell(mapData.monsterSpawns, [GRID_W - 1, GRID_H - 1]);
    const spawn = cellCenter(spawnCell[0], spawnCell[1]);
    camera.position.set(spawn.x, EYE_H, spawn.z);
    yaw = pickFacingYaw(spawnCell[0], spawnCell[1]); pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');
    resetJumpState();

    monster = null; // the player IS the monster in this mode -- no AI monster object

    const botCount = K.survivorBotCount(save.lobbySize, false);
    bots = [];
    for (let i = 0; i < botCount; i++) {
      const cell = randomSpawnCell(mapData.survivorSpawns, [0, 0]);
      const pos = cellCenter(cell[0], cell[1]);
      const bot = { group: buildHazmatMesh(), seed: Math.random() * 100, alive: true, waypoints: [], lastDecision: -999 };
      bot.group.position.set(pos.x, 0, pos.z);
      facilityGroup.add(bot.group);
      bots.push(bot);
    }
    survivorsLeft = bots.length;

    roundTimeLeft = ROUND_DURATION;
    roundActive = true;
    applyViewModelSkin();
    updateMatchHud();
    maskOverlayEl.hidden = true; // the monster doesn't wear a gas mask
    schedulePreviewCapture(mapData.id);
  }, 'MONSTER MODE', 'Catch every survivor before time runs out.');
}

function returnToLobby() {
  // The map just played now has a freshly captured screenshot sitting in
  // localStorage (captured early in the round -- see schedulePreviewCapture),
  // but its lobby portal was already built with whatever was there before
  // (or the "not yet explored" placeholder), so refresh it here rather
  // than waiting for buildLobby() to ever run again, which it doesn't.
  const justPlayedMapId = currentMapData ? currentMapData.id : null;
  mode = null;
  currentMapData = null;
  currentArea = 'lobby';
  scene.fog = null;
  if (monster) { facilityGroup.remove(monster.group); monster = null; }
  for (const bot of bots) if (bot.alive) facilityGroup.remove(bot.group);
  bots = [];
  if (justPlayedMapId) {
    const door = interactables.find((it) => it.isMapDoor && it.mapId === justPlayedMapId);
    if (door) door.setPreviewTexture(loadMapPreviewTexture(justPlayedMapId));
  }
  startLobbyWaitPeriod();
  const spawn = lobbySpawnPoint();
  camera.position.copy(spawn);
  yaw = 0; pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');
  resetJumpState();
  applyViewModelSkin();
  updateMatchHud();
  maskOverlayEl.hidden = true;
}

function endRound(won) {
  if (!roundActive) return;
  roundActive = false;
  if (mode === 'survivor' && won) addCurrency(SURVIVOR_WIN_REWARD);
  if (mode === 'monster' && won) addCurrency(MONSTER_WIN_REWARD);

  const bannerText = mode === 'survivor'
    ? (won ? 'YOU SURVIVED' : 'THE MONSTER CAUGHT YOU')
    : (won ? 'ALL SURVIVORS CAUGHT' : 'THEY GOT AWAY');
  const rewardText = (mode === 'survivor' && won) ? '+10 currency'
    : (mode === 'monster' && won) ? '+20 currency' : '';

  playTransition(() => { returnToLobby(); }, bannerText, rewardText);
}

/* ================= interaction ================= */

function tryInteract() {
  if (controlsLocked) return;
  if (currentArea === 'lobby') {
    for (const it of interactables) {
      if (distanceXZ(camera.position, it.position) < it.radius) { it.onInteract(); return; }
    }
  } else if (currentArea === 'facility') {
    for (const door of doors) {
      if (door.state === 'open' && distanceXZ(camera.position, { x: door.cx, z: door.cz }) < DOOR_INTERACT_RADIUS) {
        closeDoor(door);
        return;
      }
    }
  }
}

/* ================= main loop ================= */

const interactHint = document.getElementById('interact-hint');
let last = performance.now();
let lastConsoleCooldownRefresh = 0;
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const nowSec = now / 1000;

  // Keep the Map Console's Play buttons (disabled label + countdown) live
  // while it's left open during the post-round cooldown.
  if (!mapConsoleModal.hidden && now - lastConsoleCooldownRefresh > 1000) {
    lastConsoleCooldownRefresh = now;
    refreshMapConsoleList();
  }

  for (const crate of lobbyFloatingCrates) {
    crate.position.y = crate.userData.floatBaseY + Math.sin(nowSec * 1.2 + crate.userData.floatSeed) * 0.15;
    crate.rotation.y = nowSec * 0.4 + crate.userData.floatSeed;
  }

  // The lobby's 30s map vote always runs down on its own -- the player
  // never chooses the exact moment a round starts, only (via votes) which
  // map it'll be on.
  if (gameStarted && currentArea === 'lobby' && !voteFinalized && Date.now() >= lobbyCooldownUntil) {
    finalizeLobbyVote();
  }

  // Each map-vote portal's plaque shows its live vote count at all times
  // (not just when the player is close enough to see the "Press E" hint),
  // so it has to be checked every frame regardless of proximity -- only
  // actually redraws the canvas when the tally for that map has changed.
  if (currentArea === 'lobby') {
    for (const it of interactables) {
      if (!it.isMapDoor) continue;
      const count = tallyFor(it.mapId);
      if (count !== it.lastRenderedVoteCount) {
        it.lastRenderedVoteCount = count;
        it.redrawLabel(count);
      }
    }
  }

  const playing = isPlayingNow();

  if (playing) {
    movePlayer(dt);

    let hintText = null;
    if (currentArea === 'lobby') {
      for (const it of interactables) {
        if (distanceXZ(camera.position, it.position) < it.radius) {
          if (it.isMapDoor) {
            const count = tallyFor(it.mapId);
            hintText = 'Press E to vote "' + it.mapName + '" -- ' + count + ' vote' + (count === 1 ? '' : 's')
              + (playerVoteId === it.mapId ? ' (your vote)' : '');
          } else {
            hintText = it.hint;
          }
          break;
        }
      }
    } else if (currentArea === 'facility') {
      for (const door of doors) {
        if (door.state === 'open' && distanceXZ(camera.position, { x: door.cx, z: door.cz }) < DOOR_INTERACT_RADIUS) {
          hintText = 'Press E to close the door';
          break;
        }
      }
    }
    if (hintText) { interactHint.textContent = hintText; interactHint.classList.add('show'); }
    else interactHint.classList.remove('show');

    if (viewModelGroup) {
      const moving = keys.w || keys.a || keys.s || keys.d;
      viewModelGroup.position.y = Math.sin(nowSec * 8) * (moving ? 0.02 : 0.004);
    }
  }

  if (currentArea === 'facility') {
    tickDoors(dt);
    updateWaterRipples(dt);
    for (const fl of facilityLights) {
      fl.light.intensity = fl.erratic
        // Mines: two mismatched sine frequencies plus an occasional sharp
        // dip toward near-dark, instead of the gentle steady pulse below.
        ? fl.base * Math.max(0.05, 0.55 + 0.35 * Math.sin(nowSec * 9 + fl.seed) + 0.25 * Math.sin(nowSec * 2.2 + fl.seed * 1.7))
        : fl.base * (0.85 + 0.15 * Math.sin(nowSec * 3 + fl.seed));
    }
  }

  if (roundActive) {
    roundTimeLeft -= dt;
    if (bots.length > 0) tickBotsAI(dt, nowSec);
    if (mode === 'survivor') {
      tickMonsterAI(dt, nowSec);
      if (monsterModel && monsterModel.mixer && monster.moving) monsterModel.mixer.update(dt);
      if (distanceXZ(camera.position, monster.group.position) < CATCH_RADIUS) endRound(false);
      for (const bot of bots) {
        if (bot.alive && distanceXZ(monster.group.position, bot.group.position) < CATCH_RADIUS) eliminateBot(bot);
      }
    } else if (mode === 'monster') {
      for (const bot of bots) {
        if (bot.alive && distanceXZ(camera.position, bot.group.position) < CATCH_RADIUS) eliminateBot(bot);
      }
      if (survivorsLeft <= 0) endRound(true);
    }
    if (roundActive && roundTimeLeft <= 0) endRound(mode === 'survivor');
    if (roundActive) updateMatchHud();
  } else if (currentArea === 'lobby') {
    updateMatchHud(); // ticks the lobby map-vote countdown
    tickLobbyBots(dt, nowSec);
  }

  renderer.render(scene, camera);

  if (pendingPreviewCapture && Date.now() >= pendingPreviewCapture.atMs) {
    captureMapPreview(pendingPreviewCapture.mapId);
    pendingPreviewCapture = null;
  }
}

/* ================= boot sequence ================= */

ensureStarterMap();
ensureMinesMap();
ensureSewerMap();
ensureWinterRoomsMap();
buildLobby();
camera.position.copy(lobbySpawnPoint());
buildViewModel();
applyViewModelSkin();
updateCurrencyDisplay();
animate();

} // end boot()

// THREE is a static import above, so (unlike the old classic-script
// version) it's always already resolved by the time this module's own
// top-level code runs -- no need to poll for a global to show up.
boot();
