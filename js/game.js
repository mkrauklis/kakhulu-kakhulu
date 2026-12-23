/* Kakhulu Kakhulu -- single-player browser version. Classic (non-module)
 * script, same reason as hollowtread (same author/site convention): ES
 * modules are blocked entirely over file://, which would break
 * double-clicking index.html.
 *
 * Originally scoped as a Roblox multiplayer game (a real human monster,
 * real survivor players), then redirected to a single-player browser
 * build. There's no backend/matchmaking here, so "every round a monster
 * is chosen" becomes a mode choice instead: play as the Survivor (an AI
 * monster hunts you) or as the Monster (AI survivor bots flee you) --
 * that's what keeps both of the original reward amounts (10 for a
 * survivor win, 20 for a monster win) meaningful in single player.
 */

function boot() {

const scene = new THREE.Scene();
scene.background = makeSkyGradientTexture('#05060a', '#14151c');

const EYE_H = 1.65;
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 150);
let yaw = 0, pitch = 0;
camera.position.set(0, EYE_H, 2);
camera.rotation.order = 'YXZ';
scene.add(camera); // so attached view-model hands (camera.add(...)) actually render

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
scene.add(sun);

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

/* ================= procedural canvas textures ================= */
// No external image assets -- same "no build step" convention as the
// sky gradient above, just for wall/floor/ceiling/door materials too.

function makeMottledTexture(baseHex, opts) {
  opts = opts || {};
  const size = opts.size || 256;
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

function makeFloorTexture(baseHex, tilesPerTexture) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 3000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const dark = Math.random() < 0.6;
    ctx.fillStyle = dark ? `rgba(0,0,0,${0.04 + Math.random() * 0.14})` : `rgba(255,255,255,${0.03 + Math.random() * 0.08})`;
    ctx.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = 2;
  const n = tilesPerTexture || 4;
  for (let i = 0; i <= n; i++) {
    const p = (i * size) / n;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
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

/* ================= persistence (localStorage) ================= */

const STORAGE_KEY = 'kakhuluKakhulu_save_v1';
function loadSave() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { data = null; }
  if (!data || typeof data !== 'object') data = {};
  data.currency = data.currency || 0;
  data.ownedHazmatSkins = data.ownedHazmatSkins || {};
  data.ownedHazmatSkins.usual = true;
  data.equippedHazmatSkin = data.equippedHazmatSkin || 'usual';
  data.ownedMonsterSkins = data.ownedMonsterSkins || {};
  data.ownedMonsterSkins.wretch = true;
  data.equippedMonsterSkin = data.equippedMonsterSkin || 'wretch';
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
  document.getElementById('currency-display').textContent = save.currency + ' Currency';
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

function openShopModal() {
  controlsLocked = true;
  document.exitPointerLock();
  shopModal.hidden = false;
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
function formatOdds(definitions) {
  const pool = definitions.filter(isAvailable);
  const total = pool.reduce((s, d) => s + d.weight, 0);
  return pool.map((d) => {
    const pct = total > 0 ? ((d.weight / total) * 100).toFixed(1) : '0.0';
    return `${d.name} (${d.rarity}): ${pct}%${d.seasonal ? '  [Holiday]' : ''}`;
  }).join('\n');
}
function renderWardrobe(containerId, definitions, owned, equippedId, onEquip) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  for (const def of definitions) {
    const isOwned = !!owned[def.id];
    const isEquipped = equippedId === def.id;
    const row = document.createElement('div');
    row.className = 'wardrobe-row ' + (isEquipped ? 'equipped' : isOwned ? 'owned' : 'locked');
    const swatch = document.createElement('span');
    swatch.className = 'wardrobe-swatch';
    swatch.style.background = hexToCss(def.color);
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
  });
  renderWardrobe('monster-wardrobe', MONSTER_SKINS, save.ownedMonsterSkins, save.equippedMonsterSkin, (id) => {
    save.equippedMonsterSkin = id;
    saveGame();
    applyViewModelSkin();
    refreshShopUI();
  });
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

/* ================= first-person view-model hands ================= */

let viewModelGroup;
function buildViewModel() {
  viewModelGroup = new THREE.Group();
  camera.add(viewModelGroup);
  const handGeo = new THREE.BoxGeometry(0.14, 0.14, 0.42);
  const leftHand = new THREE.Mesh(handGeo, new THREE.MeshStandardMaterial({ color: 0xebc828 }));
  leftHand.position.set(-0.22, -0.32, -0.55);
  const rightHand = new THREE.Mesh(handGeo.clone(), new THREE.MeshStandardMaterial({ color: 0xebc828 }));
  rightHand.position.set(0.22, -0.32, -0.55);
  viewModelGroup.add(leftHand, rightHand);
  viewModelGroup.userData.leftHand = leftHand;
  viewModelGroup.userData.rightHand = rightHand;
}
function applyViewModelSkin() {
  const def = mode === 'monster'
    ? (MONSTER_BY_ID[save.equippedMonsterSkin] || MONSTER_SKINS[0])
    : (HAZMAT_BY_ID[save.equippedHazmatSkin] || HAZMAT_SKINS[0]);
  viewModelGroup.userData.leftHand.material.color.setHex(def.color);
  viewModelGroup.userData.rightHand.material.color.setHex(def.color);
}

/* ================= character meshes ================= */

function buildMonsterMesh(skinDef) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: skinDef.color, roughness: 0.85 });
  const headScale = skinDef.headScale || 1;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.1, 0.35), bodyMat);
  torso.position.y = 0.95;
  group.add(torso);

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
  return group;
}

function buildHazmatBotMesh() {
  const group = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: 0xebc828, roughness: 0.75 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.35), suitMat);
  torso.position.y = 0.95;
  group.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), suitMat);
  head.position.y = 1.58;
  group.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.08), new THREE.MeshStandardMaterial({ color: 0x15151a, transparent: true, opacity: 0.85 }));
  visor.position.set(0, 1.56, -0.19);
  group.add(visor);
  return group;
}

/* ================= real-time wall mirror (lobby) ================= */
// Hand-rolled planar reflection (same technique as three.js's Reflector
// example, not available here since that's an ES-module example file and
// this project is a classic script). Simplified for a mirror whose plane
// is axis-aligned and faces +Z, which is all the lobby needs -- that
// lets the camera-reflection math skip general plane/matrix algebra.
function createWallMirror(x, y, z, width, height) {
  const rtHeight = Math.round(512 * (height / width));
  const renderTarget = new THREE.WebGLRenderTarget(512, rtHeight);
  const virtualCamera = new THREE.PerspectiveCamera(70, width / height, 0.1, 150);

  const texture = renderTarget.texture;
  // Mirrors are horizontally flipped relative to a naive render -- this
  // is the standard UV fix for that (repeat -1 + offset 1).
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.x = -1;
  texture.offset.x = 1;

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture }));
  mesh.position.set(x, y, z);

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

function movePlayer(dt) {
  const speed = mode === 'monster' ? MONSTER_SPEED : (keys.shift ? RUN_SPEED : WALK_SPEED);
  let mx = 0, mz = 0;
  if (keys.w) mz -= 1;
  if (keys.s) mz += 1;
  if (keys.a) mx -= 1;
  if (keys.d) mx += 1;
  if (mx || mz) {
    const len = Math.hypot(mx, mz); mx /= len; mz /= len;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const wx = mx * c + mz * s, wz = -mx * s + mz * c;
    const stepX = camera.position.x + wx * speed * dt;
    if (!isBlocked(stepX, camera.position.z)) camera.position.x = stepX;
    const stepZ = camera.position.z + wz * speed * dt;
    if (!isBlocked(camera.position.x, stepZ)) camera.position.z = stepZ;
  }
}

const blocker = document.getElementById('blocker');
let gameStarted = false;
function startGame() {
  gameStarted = true;
  blocker.style.display = 'none';
  const p = renderer.domElement.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}
blocker.addEventListener('click', startGame);
document.addEventListener('pointerlockchange', () => {
  if (isLocked()) blocker.style.display = 'none';
  else if (gameStarted && !controlsLocked && shopModal.hidden) blocker.style.display = 'flex';
});

document.addEventListener('keydown', (e) => {
  switch (e.code) {
    case 'KeyW': keys.w = true; break;
    case 'KeyS': keys.s = true; break;
    case 'KeyA': keys.a = true; break;
    case 'KeyD': keys.d = true; break;
    case 'ShiftLeft': case 'ShiftRight': keys.shift = true; break;
    case 'KeyE': tryInteract(); break;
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
let interactables = [];

function lobbySpawnPoint() { return new THREE.Vector3(0, EYE_H, 2); }

function buildLobby() {
  const lobbyGroup = new THREE.Group();
  scene.add(lobbyGroup);

  const lobbyFloorTex = makeFloorTexture('#4c4c50', 4);
  lobbyFloorTex.repeat.set(LOBBY_SIZE.x / 4, LOBBY_SIZE.z / 4);
  const floorMat = new THREE.MeshStandardMaterial({ map: lobbyFloorTex, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(LOBBY_SIZE.x, LOBBY_SIZE.z), floorMat);
  floor.rotation.x = -Math.PI / 2;
  lobbyGroup.add(floor);

  const lobbyCeilingTex = makeMottledTexture('#201f22', { speckles: 1600, streaks: 18 });
  lobbyCeilingTex.repeat.set(LOBBY_SIZE.x / 5, LOBBY_SIZE.z / 5);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(LOBBY_SIZE.x, LOBBY_SIZE.z), new THREE.MeshStandardMaterial({ map: lobbyCeilingTex, roughness: 1 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = WALL_HEIGHT * 1.4;
  lobbyGroup.add(ceiling);

  const lobbyWallTex = makeMottledTexture('#847e72', { speckles: 2400, streaks: 12 });
  lobbyWallTex.repeat.set(LOBBY_SIZE.x / 3, (WALL_HEIGHT * 1.4) / 2.2);
  const wallMat = new THREE.MeshStandardMaterial({ map: lobbyWallTex, roughness: 0.9 });
  const lobbyBaseboardMat = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.8 });
  function wall(cx, cz, sizeX, sizeZ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, WALL_HEIGHT * 1.4, sizeZ), wallMat);
    mesh.position.set(cx, (WALL_HEIGHT * 1.4) / 2, cz);
    lobbyGroup.add(mesh);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(sizeX + 0.04, 0.3, sizeZ + 0.04), lobbyBaseboardMat);
    baseboard.position.set(cx, 0.15, cz);
    lobbyGroup.add(baseboard);
    lobbyColliders.push({ minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 });
  }
  wall(0, -LOBBY_SIZE.z / 2, LOBBY_SIZE.x, 0.4);
  wall(0, LOBBY_SIZE.z / 2, LOBBY_SIZE.x, 0.4);
  wall(-LOBBY_SIZE.x / 2, 0, 0.4, LOBBY_SIZE.z);
  wall(LOBBY_SIZE.x / 2, 0, 0.4, LOBBY_SIZE.z);

  // Red rusty barrels, scattered (kept clear of the center).
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x782819, roughness: 0.6, metalness: 0.3 });
  for (let i = 0; i < 10; i++) {
    let x, z;
    do {
      x = (Math.random() - 0.5) * (LOBBY_SIZE.x - 4);
      z = (Math.random() - 0.5) * (LOBBY_SIZE.z - 4);
    } while (Math.hypot(x, z) < 4);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14), barrelMat);
    barrel.position.set(x, 0.7, z);
    lobbyGroup.add(barrel);
  }

  // Overhead lights.
  for (const lx of [-9, 0, 9]) {
    const light = new THREE.PointLight(0xfff4d2, 1.4, 20);
    light.position.set(lx, WALL_HEIGHT * 1.2, 0);
    lobbyGroup.add(light);
  }

  // Shop kiosk.
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 2), new THREE.MeshStandardMaterial({ color: 0x326e5a, roughness: 0.5, metalness: 0.4 }));
  kiosk.position.set(-LOBBY_SIZE.x / 2 + 3, 1.1, 0);
  lobbyGroup.add(kiosk);
  interactables.push({ position: kiosk.position.clone(), radius: 3.2, hint: 'Press E to open the Shop', onInteract: openShopModal });

  // Mode portals.
  function buildPortal(x, z, color, hint, onInteract) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.2, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.6 }));
    frame.position.set(x, 1.6, z);
    lobbyGroup.add(frame);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 0.4 }));
    panel.position.set(x, 1.6, z + 0.2);
    lobbyGroup.add(panel);
    const light = new THREE.PointLight(color, 1.2, 7);
    light.position.set(x, 1.6, z + 1.2);
    lobbyGroup.add(light);
    interactables.push({ position: new THREE.Vector3(x, 1.6, z), radius: 3.2, hint, onInteract });
  }
  buildPortal(LOBBY_SIZE.x / 2 - 3, -4, 0x2a9fd6, 'Press E to play as Survivor', startSurvivorRound);
  buildPortal(LOBBY_SIZE.x / 2 - 3, 4, 0xaa2a2a, 'Press E to play as Monster', startMonsterRound);

  // Real-time wall mirror, mounted on the north wall facing into the room.
  lobbyGroup.add(createWallMirror(0, 1.6, -LOBBY_SIZE.z / 2 + 0.22, 3, 2.2));
}

/* ================= facility (procedural maze + doors) ================= */

const GRID = 5;
const CELL_SIZE = 7;
const WALL_THICKNESS = 0.4;
const DOOR_CHANCE = 0.35;
const DOOR_CLOSED_DURATION = 5;
const DOOR_COOLDOWN_DURATION = 10;
const DOOR_INTERACT_RADIUS = 3;
const FACILITY_CENTER = { x: 0, z: 300 };
const BASE_X = FACILITY_CENTER.x - (CELL_SIZE * GRID) / 2;
const BASE_Z = FACILITY_CENTER.z - (CELL_SIZE * GRID) / 2;

function cellCenter(x, y) {
  return { x: BASE_X + x * CELL_SIZE + CELL_SIZE / 2, z: BASE_Z + y * CELL_SIZE + CELL_SIZE / 2 };
}
function cellKey(x, y) { return x + ',' + y; }
function worldToCell(x, z) {
  const cx = Math.round((x - BASE_X - CELL_SIZE / 2) / CELL_SIZE);
  const cy = Math.round((z - BASE_Z - CELL_SIZE / 2) / CELL_SIZE);
  return [Math.max(0, Math.min(GRID - 1, cx)), Math.max(0, Math.min(GRID - 1, cy))];
}

let facilityGroup = null;
let doors = [];
let cellNeighbors = new Map();
let facilityLights = [];

function buildFacility() {
  if (facilityGroup) scene.remove(facilityGroup);
  facilityGroup = new THREE.Group();
  scene.add(facilityGroup);
  facilityColliders = [];
  doors = [];
  cellNeighbors = new Map();
  facilityLights = [];
  scene.fog = new THREE.Fog(0x08090c, 10, 65);

  const facilitySpan = CELL_SIZE * GRID;
  const floorTex = makeFloorTexture('#35353a', 4);
  floorTex.repeat.set((facilitySpan + 4) / 4, (facilitySpan + 4) / 4);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.95 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(facilitySpan + 4, facilitySpan + 4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(FACILITY_CENTER.x, 0, FACILITY_CENTER.z);
  facilityGroup.add(floor);

  const ceilingTex = makeMottledTexture('#28282c', { speckles: 1800, streaks: 20 });
  ceilingTex.repeat.set(facilitySpan / 5, facilitySpan / 5);
  const ceilingMat = new THREE.MeshStandardMaterial({ map: ceilingTex, roughness: 1 });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(facilitySpan + 4, facilitySpan + 4), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(FACILITY_CENTER.x, WALL_HEIGHT, FACILITY_CENTER.z);
  facilityGroup.add(ceiling);

  const wallTex = makeMottledTexture('#716c62', { speckles: 2600, streaks: 16 });
  wallTex.repeat.set(CELL_SIZE / 2.2, WALL_HEIGHT / 2.2);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.92 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x1c1b19, roughness: 0.8 });
  function buildWallSegment(cx, cz, orientation) {
    const sizeX = orientation === 'vertical' ? WALL_THICKNESS : CELL_SIZE;
    const sizeZ = orientation === 'vertical' ? CELL_SIZE : WALL_THICKNESS;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, WALL_HEIGHT, sizeZ), wallMat);
    mesh.position.set(cx, WALL_HEIGHT / 2, cz);
    facilityGroup.add(mesh);
    const baseboard = new THREE.Mesh(new THREE.BoxGeometry(sizeX + 0.04, 0.26, sizeZ + 0.04), baseboardMat);
    baseboard.position.set(cx, 0.13, cz);
    facilityGroup.add(baseboard);
    facilityColliders.push({ minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 });
  }
  const doorTex = makeHazardStripeTexture();
  function doorMaterialFor(sizeX, sizeZ) {
    const tex = doorTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(sizeX, sizeZ) / 1.4, WALL_HEIGHT / 1.4);
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.5 });
  }
  function buildDoor(cx, cz, orientation) {
    const sizeX = orientation === 'vertical' ? WALL_THICKNESS : CELL_SIZE - 0.6;
    const sizeZ = orientation === 'vertical' ? CELL_SIZE - 0.6 : WALL_THICKNESS;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, WALL_HEIGHT, sizeZ), doorMaterialFor(sizeX, sizeZ));
    mesh.position.set(cx, WALL_HEIGHT * 1.5, cz); // starts open: tucked up out of the doorway
    facilityGroup.add(mesh);
    const door = {
      mesh, cx, cz,
      rect: { minX: cx - sizeX / 2, maxX: cx + sizeX / 2, minZ: cz - sizeZ / 2, maxZ: cz + sizeZ / 2 },
      state: 'open', timer: 0,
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
  function maybeDoor(cx, cz, orientation, ax, ay, bx, by) {
    if (Math.random() < DOOR_CHANCE) {
      addEdge(ax, ay, bx, by, buildDoor(cx, cz, orientation));
    } else {
      addEdge(ax, ay, bx, by, null);
    }
  }

  // Recursive-backtracker maze generation (regenerated fresh every round).
  const visited = [];
  const open = []; // open[x][y] = { N, S, E, W }
  for (let x = 0; x < GRID; x++) {
    visited.push(new Array(GRID).fill(false));
    const row = [];
    for (let y = 0; y < GRID; y++) row.push({});
    open.push(row);
  }
  function shuffledNeighbors(x, y) {
    const list = [];
    if (y > 0) list.push([x, y - 1, 'N', 'S']);
    if (y < GRID - 1) list.push([x, y + 1, 'S', 'N']);
    if (x > 0) list.push([x - 1, y, 'W', 'E']);
    if (x < GRID - 1) list.push([x + 1, y, 'E', 'W']);
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function carve(x, y) {
    visited[x][y] = true;
    for (const [nx, ny, dir, opp] of shuffledNeighbors(x, y)) {
      if (!visited[nx][ny]) {
        open[x][y][dir] = true;
        open[nx][ny][opp] = true;
        carve(nx, ny);
      }
    }
  }
  carve(Math.floor(Math.random() * GRID), Math.floor(Math.random() * GRID));

  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) {
      const { x: cx, z: cz } = cellCenter(x, y);
      const hasOpeningW = x > 0 && open[x][y].W;
      if (!hasOpeningW) buildWallSegment(cx - CELL_SIZE / 2, cz, 'vertical');
      else maybeDoor(cx - CELL_SIZE / 2, cz, 'vertical', x, y, x - 1, y);

      const hasOpeningN = y > 0 && open[x][y].N;
      if (!hasOpeningN) buildWallSegment(cx, cz - CELL_SIZE / 2, 'horizontal');
      else maybeDoor(cx, cz - CELL_SIZE / 2, 'horizontal', x, y, x, y - 1);
    }
  }
  for (let y = 0; y < GRID; y++) {
    const { z: cz } = cellCenter(GRID - 1, y);
    buildWallSegment(BASE_X + GRID * CELL_SIZE, cz, 'vertical');
  }
  for (let x = 0; x < GRID; x++) {
    const { x: cx } = cellCenter(x, GRID - 1);
    buildWallSegment(cx, BASE_Z + GRID * CELL_SIZE, 'horizontal');
  }

  // Flickering corridor lights (with a visible fixture, not a bare point
  // light), ceiling conduit pipes, and scattered debris crates -- all to
  // reinforce the enclosed-hallway feel alongside the ceiling above.
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });
  const fixtureMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xfff0c8, emissiveIntensity: 1.2, roughness: 0.6 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x484c50, roughness: 0.5, metalness: 0.7 });
  for (let x = 0; x < GRID; x++) {
    for (let y = 0; y < GRID; y++) {
      const { x: cx, z: cz } = cellCenter(x, y);
      if (Math.random() < 0.6) {
        const fixture = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.3), fixtureMat);
        fixture.position.set(cx, WALL_HEIGHT - 0.08, cz);
        facilityGroup.add(fixture);
        const light = new THREE.PointLight(0xfff0c8, 1.1, 14);
        light.position.set(cx, WALL_HEIGHT - 0.5, cz);
        facilityGroup.add(light);
        facilityLights.push({ light, base: 1.1, seed: Math.random() * 100 });
      }
      if (Math.random() < 0.55) {
        const alongX = Math.random() < 0.5;
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, CELL_SIZE * 0.9, 8), pipeMat);
        pipe.position.set(cx, WALL_HEIGHT - 0.3, cz);
        if (alongX) pipe.rotation.z = Math.PI / 2;
        else pipe.rotation.x = Math.PI / 2;
        facilityGroup.add(pipe);
      }
      if (Math.random() < 0.3) {
        const size = 0.6 + Math.random() * 0.8;
        const ox = cx + (Math.random() - 0.5) * (CELL_SIZE - 3);
        const oz = cz + (Math.random() - 0.5) * (CELL_SIZE - 3);
        const crate = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMat);
        crate.position.set(ox, size / 2, oz);
        crate.rotation.y = Math.random() * Math.PI * 2;
        facilityGroup.add(crate);
        facilityColliders.push({ minX: ox - size / 2, maxX: ox + size / 2, minZ: oz - size / 2, maxZ: oz + size / 2 });
      }
    }
  }
}

function closeDoor(door) {
  if (door.state !== 'open') return;
  door.state = 'closed';
  door.timer = DOOR_CLOSED_DURATION;
}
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
    door.mesh.position.y += (targetY - door.mesh.position.y) * Math.min(1, dt * 6);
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

/* ================= round state ================= */

const ROUND_DURATION = 300;
const TARGET_SURVIVOR_COUNT = 4;
const CATCH_RADIUS = 1.6;
const MONSTER_REPATH_INTERVAL = 0.5;
const BOT_DECISION_INTERVAL = 0.6;
const WAYPOINT_ARRIVE_DIST = 0.6;
const DOOR_CLOSE_ALERT_RADIUS = 10;
const SURVIVOR_WIN_REWARD = 10;
const MONSTER_WIN_REWARD = 20;

let mode = null; // 'survivor' | 'monster' | null (in the lobby)
let roundActive = false;
let roundTimeLeft = 0;
let monster = null;
let bots = [];
let survivorsLeft = 0;

function survivorSpawnCellFor(i) {
  const offsets = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2]];
  const o = offsets[i % offsets.length];
  return [Math.min(GRID - 1, o[0]), Math.min(GRID - 1, o[1])];
}

function tickMonsterAI(dt, nowSec) {
  const playerCell = worldToCell(camera.position.x, camera.position.z);
  const monsterCell = worldToCell(monster.group.position.x, monster.group.position.z);

  if (nowSec - monster.lastRepath > MONSTER_REPATH_INTERVAL) {
    monster.lastRepath = nowSec;
    const path = bfsPath(monsterCell[0], monsterCell[1], playerCell[0], playerCell[1]);
    monster.waypoints = (path || []).map(([x, y]) => cellCenter(x, y));
  }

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
    }
  }
  monster.group.position.y = Math.sin(nowSec * 6) * 0.05;
}

function tickBotsAI(dt, nowSec) {
  const monsterCell = worldToCell(camera.position.x, camera.position.z); // the player IS the monster in this mode
  const distField = bfsDistanceField(monsterCell[0], monsterCell[1]);

  for (const bot of bots) {
    if (!bot.alive) continue;
    if (!bot.waypoint || nowSec - bot.lastDecision > BOT_DECISION_INTERVAL) {
      bot.lastDecision = nowSec;
      const curCell = worldToCell(bot.group.position.x, bot.group.position.z);
      const neighbors = (cellNeighbors.get(cellKey(curCell[0], curCell[1])) || []).filter((n) => !(n.door && n.door.state === 'closed'));
      if (neighbors.length > 0) {
        let best = neighbors[0], bestDist = -1;
        for (const n of neighbors) {
          const d = distField.has(cellKey(n.x, n.y)) ? distField.get(cellKey(n.x, n.y)) : -1;
          if (d > bestDist) { bestDist = d; best = n; }
        }
        bot.waypoint = { target: cellCenter(best.x, best.y), doorCrossed: best.door };
      }
    }
    if (bot.waypoint) {
      const target = bot.waypoint.target;
      const dx = target.x - bot.group.position.x, dz = target.z - bot.group.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < WAYPOINT_ARRIVE_DIST) {
        if (bot.waypoint.doorCrossed && bot.waypoint.doorCrossed.state === 'open') {
          if (distanceXZ(camera.position, { x: bot.waypoint.doorCrossed.cx, z: bot.waypoint.doorCrossed.cz }) < DOOR_CLOSE_ALERT_RADIUS) {
            closeDoor(bot.waypoint.doorCrossed);
          }
        }
        bot.waypoint = null;
      } else {
        const nx = dx / dist, nz = dz / dist;
        bot.group.position.x += nx * WALK_SPEED * dt;
        bot.group.position.z += nz * WALK_SPEED * dt;
        bot.group.rotation.y = Math.atan2(nx, nz);
      }
    }
    bot.group.position.y = Math.sin(nowSec * 6 + bot.seed) * 0.05;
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
function formatTime(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60), sec = s % 60;
  return m + ':' + String(sec).padStart(2, '0');
}
function updateMatchHud() {
  if (!roundActive) { matchTimerEl.textContent = ''; matchStatusEl.textContent = ''; survivorsLeftEl.textContent = ''; return; }
  matchTimerEl.textContent = formatTime(roundTimeLeft);
  matchStatusEl.textContent = mode === 'survivor' ? 'SURVIVE THE MONSTER' : 'HUNT THE SURVIVORS';
  survivorsLeftEl.textContent = mode === 'monster' ? (survivorsLeft + ' Survivors Left') : '';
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
  function tick() {
    const t = (performance.now() - t0) / 1000;
    if (t < 0.5) {
      fadeOverlay.classList.add('show');
    } else if (t < 0.55) {
      setupFn();
      showTitleCard(title, subtitle);
    } else if (t < 2.3) {
      // hold
    } else if (t < 2.4) {
      hideTitleCard();
      fadeOverlay.classList.remove('show');
    } else if (t < 3.2) {
      // fading back in
    } else {
      controlsLocked = false;
      return;
    }
    requestAnimationFrame(tick);
  }
  tick();
}

/* ================= round start/end ================= */

function startSurvivorRound() {
  playTransition(() => {
    mode = 'survivor';
    buildFacility();
    currentArea = 'facility';
    const spawn = cellCenter(0, 0);
    camera.position.set(spawn.x, EYE_H, spawn.z);
    yaw = 0; pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');

    const skinDef = pickRandomUnlockedMonsterSkin();
    const mCell = cellCenter(GRID - 1, GRID - 1);
    monster = { group: buildMonsterMesh(skinDef), waypoints: [], lastRepath: -999 };
    monster.group.position.set(mCell.x, 0, mCell.z);
    facilityGroup.add(monster.group);

    roundTimeLeft = ROUND_DURATION;
    roundActive = true;
    applyViewModelSkin();
    updateMatchHud();
  }, 'SURVIVOR MODE', 'Survive 5 minutes. Close doors to slow it down.');
}

function startMonsterRound() {
  playTransition(() => {
    mode = 'monster';
    buildFacility();
    currentArea = 'facility';
    const spawn = cellCenter(GRID - 1, GRID - 1);
    camera.position.set(spawn.x, EYE_H, spawn.z);
    yaw = 0; pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');

    bots = [];
    for (let i = 0; i < TARGET_SURVIVOR_COUNT; i++) {
      const cell = survivorSpawnCellFor(i);
      const pos = cellCenter(cell[0], cell[1]);
      const bot = { group: buildHazmatBotMesh(), seed: Math.random() * 100, alive: true, waypoint: null, lastDecision: -999 };
      bot.group.position.set(pos.x, 0, pos.z);
      facilityGroup.add(bot.group);
      bots.push(bot);
    }
    survivorsLeft = bots.length;

    roundTimeLeft = ROUND_DURATION;
    roundActive = true;
    applyViewModelSkin();
    updateMatchHud();
  }, 'MONSTER MODE', 'Catch every survivor before time runs out.');
}

function returnToLobby() {
  mode = null;
  currentArea = 'lobby';
  scene.fog = null;
  if (monster) { facilityGroup.remove(monster.group); monster = null; }
  for (const bot of bots) if (bot.alive) facilityGroup.remove(bot.group);
  bots = [];
  const spawn = lobbySpawnPoint();
  camera.position.copy(spawn);
  yaw = 0; pitch = 0; camera.rotation.set(pitch, yaw, 0, 'YXZ');
  applyViewModelSkin();
  updateMatchHud();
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
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const nowSec = now / 1000;

  const playing = gameStarted && !controlsLocked && blocker.style.display === 'none' && shopModal.hidden;

  if (playing) {
    movePlayer(dt);

    let hintText = null;
    if (currentArea === 'lobby') {
      for (const it of interactables) {
        if (distanceXZ(camera.position, it.position) < it.radius) { hintText = it.hint; break; }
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
    for (const fl of facilityLights) {
      fl.light.intensity = fl.base * (0.85 + 0.15 * Math.sin(nowSec * 3 + fl.seed));
    }
  }

  if (roundActive) {
    roundTimeLeft -= dt;
    if (mode === 'survivor') {
      tickMonsterAI(dt, nowSec);
      if (distanceXZ(camera.position, monster.group.position) < CATCH_RADIUS) endRound(false);
    } else if (mode === 'monster') {
      tickBotsAI(dt, nowSec);
      for (const bot of bots) {
        if (bot.alive && distanceXZ(camera.position, bot.group.position) < CATCH_RADIUS) eliminateBot(bot);
      }
      if (survivorsLeft <= 0) endRound(true);
    }
    if (roundActive && roundTimeLeft <= 0) endRound(mode === 'survivor');
    if (roundActive) updateMatchHud();
  }

  renderer.render(scene, camera);
}

/* ================= boot sequence ================= */

buildLobby();
camera.position.copy(lobbySpawnPoint());
buildViewModel();
applyViewModelSkin();
updateCurrencyDisplay();
animate();

} // end boot()

function waitForThreeThenBoot() {
  if (typeof THREE !== 'undefined') boot();
  else setTimeout(waitForThreeThenBoot, 10);
}
waitForThreeThenBoot();
