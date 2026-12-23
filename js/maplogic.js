/* Kakhulu Kakhulu -- pure map data model + pathfinding + role odds.
 *
 * Deliberately has ZERO dependency on THREE.js or the DOM (beyond an
 * optional storage object, defaulting to window.localStorage) so it can
 * be loaded and unit-tested on its own, in a plain browser page with no
 * 3D engine involved -- see tests.html. js/editor.js and js/game.js both
 * depend on this file (loaded before either, as a classic script that
 * exposes everything on window.KKMapLogic).
 *
 * Map schema (plain JSON-serializable object):
 *   {
 *     schemaVersion: 1,
 *     id: "map_...",
 *     name: "My Maze",
 *     width, height,            // grid dimensions, in cells
 *     vEdges: [][]               // (width+1) x height; vEdges[x][y] is the
 *                                 // edge to the LEFT of cell (x,y) -- x=0
 *                                 // and x=width are the outer boundary.
 *     hEdges: [][]               // width x (height+1); hEdges[x][y] is the
 *                                 // edge ABOVE cell (x,y) -- y=0 and
 *                                 // y=height are the outer boundary.
 *                                 // Edge values: 'wall' | 'open' | 'door'.
 *     survivorSpawns: [{x,y},...]
 *     monsterSpawns: [{x,y},...]
 *     lights: [{x,y,color,intensity},...]   // at most one per cell
 *     decor:  [{x,y,type},...]               // at most one per cell; type is one of DECOR_TYPES
 *   }
 */
(function (global) {
  'use strict';

  const EDGE_STATES = ['wall', 'open', 'door'];
  const DECOR_TYPES = ['barrel', 'crate', 'worklight'];
  const DEFAULT_LIGHT_COLOR = '#fff4d2';
  const DEFAULT_LIGHT_INTENSITY = 1.2;
  const MAPS_STORAGE_KEY = 'kakhuluKakhulu_maps_v1';
  const MIN_SIZE = 2, MAX_SIZE = 12;

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  function generateId() {
    return 'map_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function createEmptyMap(width, height, name) {
    width = clamp(width | 0, MIN_SIZE, MAX_SIZE);
    height = clamp(height | 0, MIN_SIZE, MAX_SIZE);
    const vEdges = [];
    for (let x = 0; x <= width; x++) {
      const col = [];
      for (let y = 0; y < height; y++) col.push('wall');
      vEdges.push(col);
    }
    const hEdges = [];
    for (let x = 0; x < width; x++) {
      const col = [];
      for (let y = 0; y <= height; y++) col.push('wall');
      hEdges.push(col);
    }
    return {
      schemaVersion: 1,
      id: generateId(),
      name: name || 'Untitled Map',
      width, height,
      vEdges, hEdges,
      survivorSpawns: [],
      monsterSpawns: [],
      lights: [],
      decor: [],
    };
  }

  function cloneMap(map) { return JSON.parse(JSON.stringify(map)); }

  function isInternalVEdge(map, x, y) { return x > 0 && x < map.width && y >= 0 && y < map.height; }
  function isInternalHEdge(map, x, y) { return y > 0 && y < map.height && x >= 0 && x < map.width; }

  function getEdge(map, kind, x, y) {
    return kind === 'v' ? map.vEdges[x][y] : map.hEdges[x][y];
  }
  function setEdge(map, kind, x, y, state) {
    if (EDGE_STATES.indexOf(state) === -1) return false;
    if (kind === 'v') {
      if (!isInternalVEdge(map, x, y)) return false;
      map.vEdges[x][y] = state;
    } else {
      if (!isInternalHEdge(map, x, y)) return false;
      map.hEdges[x][y] = state;
    }
    return true;
  }
  function cycleEdge(map, kind, x, y) {
    const cur = getEdge(map, kind, x, y);
    const idx = EDGE_STATES.indexOf(cur);
    const next = EDGE_STATES[(idx + 1) % EDGE_STATES.length];
    setEdge(map, kind, x, y, next);
    return next;
  }

  function findSpawnIndex(list, x, y) {
    return list.findIndex((s) => s.x === x && s.y === y);
  }
  function toggleSpawn(map, type, x, y) {
    const list = type === 'survivor' ? map.survivorSpawns : map.monsterSpawns;
    const idx = findSpawnIndex(list, x, y);
    if (idx >= 0) { list.splice(idx, 1); return false; }
    list.push({ x, y });
    return true;
  }
  function removeAnySpawnAt(map, x, y) {
    const si = findSpawnIndex(map.survivorSpawns, x, y);
    if (si >= 0) map.survivorSpawns.splice(si, 1);
    const mi = findSpawnIndex(map.monsterSpawns, x, y);
    if (mi >= 0) map.monsterSpawns.splice(mi, 1);
  }

  /* ---- lights (at most one per cell) ---- */

  function findLightIndex(map, x, y) {
    return (map.lights || []).findIndex((l) => l.x === x && l.y === y);
  }
  function toggleLight(map, x, y, color, intensity) {
    if (!map.lights) map.lights = [];
    const idx = findLightIndex(map, x, y);
    if (idx >= 0) { map.lights.splice(idx, 1); return false; }
    map.lights.push({ x, y, color: color || DEFAULT_LIGHT_COLOR, intensity: intensity != null ? intensity : DEFAULT_LIGHT_INTENSITY });
    return true;
  }
  function removeLightAt(map, x, y) {
    const idx = findLightIndex(map, x, y);
    if (idx >= 0) map.lights.splice(idx, 1);
  }

  /* ---- decor (at most one per cell; cycles through DECOR_TYPES then clears) ---- */

  function findDecorIndex(map, x, y) {
    return (map.decor || []).findIndex((d) => d.x === x && d.y === y);
  }
  function cycleDecorAt(map, x, y) {
    if (!map.decor) map.decor = [];
    const idx = findDecorIndex(map, x, y);
    if (idx < 0) { map.decor.push({ x, y, type: DECOR_TYPES[0] }); return DECOR_TYPES[0]; }
    const nextIdx = DECOR_TYPES.indexOf(map.decor[idx].type) + 1;
    if (nextIdx >= DECOR_TYPES.length) { map.decor.splice(idx, 1); return null; }
    map.decor[idx].type = DECOR_TYPES[nextIdx];
    return map.decor[idx].type;
  }
  function removeDecorAt(map, x, y) {
    const idx = findDecorIndex(map, x, y);
    if (idx >= 0) map.decor.splice(idx, 1);
  }

  // Clears everything placeable-via-tool at a cell (spawns, light, decor) --
  // used by the editor's Erase tool. Doesn't touch walls/doors, which are
  // edge-cycled independently of the current tool.
  function eraseAt(map, x, y) {
    removeAnySpawnAt(map, x, y);
    removeLightAt(map, x, y);
    removeDecorAt(map, x, y);
  }

  function resizeMap(map, newWidth, newHeight) {
    newWidth = clamp(newWidth | 0, MIN_SIZE, MAX_SIZE);
    newHeight = clamp(newHeight | 0, MIN_SIZE, MAX_SIZE);
    const fresh = createEmptyMap(newWidth, newHeight, map.name);
    fresh.id = map.id;
    const vxMax = Math.min(map.width, newWidth);
    const vyMax = Math.min(map.height, newHeight);
    for (let x = 0; x <= vxMax; x++) {
      for (let y = 0; y < vyMax; y++) {
        if (map.vEdges[x] && map.vEdges[x][y] !== undefined) fresh.vEdges[x][y] = map.vEdges[x][y];
      }
    }
    const hxMax = Math.min(map.width, newWidth);
    const hyMax = Math.min(map.height, newHeight);
    for (let x = 0; x < hxMax; x++) {
      for (let y = 0; y <= hyMax; y++) {
        if (map.hEdges[x] && map.hEdges[x][y] !== undefined) fresh.hEdges[x][y] = map.hEdges[x][y];
      }
    }
    fresh.survivorSpawns = map.survivorSpawns.filter((s) => s.x < newWidth && s.y < newHeight);
    fresh.monsterSpawns = map.monsterSpawns.filter((s) => s.x < newWidth && s.y < newHeight);
    fresh.lights = (map.lights || []).filter((l) => l.x < newWidth && l.y < newHeight).map((l) => ({ ...l }));
    fresh.decor = (map.decor || []).filter((d) => d.x < newWidth && d.y < newHeight).map((d) => ({ ...d }));
    return fresh;
  }

  function randomizeMaze(map, rng, doorChance) {
    rng = rng || Math.random;
    doorChance = doorChance === undefined ? 0.3 : doorChance;
    const { width, height } = map;
    for (let x = 0; x <= width; x++) for (let y = 0; y < height; y++) map.vEdges[x][y] = 'wall';
    for (let x = 0; x < width; x++) for (let y = 0; y <= height; y++) map.hEdges[x][y] = 'wall';
    const visited = [];
    for (let x = 0; x < width; x++) visited.push(new Array(height).fill(false));
    function neighborsShuffled(x, y) {
      const list = [];
      if (y > 0) list.push([x, y - 1, 'N']);
      if (y < height - 1) list.push([x, y + 1, 'S']);
      if (x > 0) list.push([x - 1, y, 'W']);
      if (x < width - 1) list.push([x + 1, y, 'E']);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
      }
      return list;
    }
    function carve(x, y) {
      visited[x][y] = true;
      for (const [nx, ny, dir] of neighborsShuffled(x, y)) {
        if (visited[nx][ny]) continue;
        const state = rng() < doorChance ? 'door' : 'open';
        if (dir === 'W') map.vEdges[x][y] = state;
        else if (dir === 'E') map.vEdges[x + 1][y] = state;
        else if (dir === 'N') map.hEdges[x][y] = state;
        else map.hEdges[x][y + 1] = state;
        carve(nx, ny);
      }
    }
    carve(Math.floor(rng() * width), Math.floor(rng() * height));
    map.survivorSpawns = [{ x: 0, y: 0 }];
    map.monsterSpawns = [{ x: width - 1, y: height - 1 }];
  }

  /* ---- adjacency graph + BFS (pure; door openness is injected) ---- */

  function cellKey(x, y) { return x + ',' + y; }

  function buildAdjacency(map) {
    const { width, height, vEdges, hEdges } = map;
    const adjacency = new Map();
    function ensure(x, y) {
      const k = cellKey(x, y);
      if (!adjacency.has(k)) adjacency.set(k, []);
      return adjacency.get(k);
    }
    for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) ensure(x, y);
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        if (x > 0) {
          const edgeType = vEdges[x][y];
          if (edgeType !== 'wall') {
            const edgeRef = { kind: 'v', x, y };
            ensure(x, y).push({ x: x - 1, y, edgeType, edgeRef });
            ensure(x - 1, y).push({ x, y, edgeType, edgeRef });
          }
        }
        if (y > 0) {
          const edgeType = hEdges[x][y];
          if (edgeType !== 'wall') {
            const edgeRef = { kind: 'h', x, y };
            ensure(x, y).push({ x, y: y - 1, edgeType, edgeRef });
            ensure(x, y - 1).push({ x, y, edgeType, edgeRef });
          }
        }
      }
    }
    return adjacency;
  }

  // isEdgeBlocked(neighborEntry) -> bool. Omit it to treat every non-wall
  // edge (including doors) as passable -- used for static validation.
  function bfsPath(adjacency, start, goal, isEdgeBlocked) {
    const startKey = cellKey(start.x, start.y), goalKey = cellKey(goal.x, goal.y);
    if (startKey === goalKey) return [];
    const visited = new Set([startKey]);
    const cameFrom = new Map();
    const queue = [[start.x, start.y]];
    while (queue.length) {
      const [cx, cy] = queue.shift();
      const neighbors = adjacency.get(cellKey(cx, cy)) || [];
      for (const n of neighbors) {
        if (isEdgeBlocked && isEdgeBlocked(n)) continue;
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

  function bfsDistanceField(adjacency, start, isEdgeBlocked) {
    const dist = new Map();
    const startKey = cellKey(start.x, start.y);
    dist.set(startKey, 0);
    const queue = [[start.x, start.y]];
    while (queue.length) {
      const [cx, cy] = queue.shift();
      const d = dist.get(cellKey(cx, cy));
      const neighbors = adjacency.get(cellKey(cx, cy)) || [];
      for (const n of neighbors) {
        if (isEdgeBlocked && isEdgeBlocked(n)) continue;
        const nk = cellKey(n.x, n.y);
        if (dist.has(nk)) continue;
        dist.set(nk, d + 1);
        queue.push([n.x, n.y]);
      }
    }
    return dist;
  }

  /* ---- validation ---- */

  function validateMap(map) {
    const errors = [];
    const warnings = [];
    if (!map.survivorSpawns || map.survivorSpawns.length === 0) errors.push('No survivor spawn placed.');
    if (!map.monsterSpawns || map.monsterSpawns.length === 0) errors.push('No monster spawn placed.');
    if (errors.length === 0) {
      const adjacency = buildAdjacency(map);
      const path = bfsPath(adjacency, map.survivorSpawns[0], map.monsterSpawns[0]);
      if (path === null) warnings.push('The monster spawn is not reachable from the first survivor spawn (treating every door as open).');
    }
    return { valid: errors.length === 0, errors, warnings };
  }

  /* ---- serialize / deserialize ---- */

  function serializeMap(map) { return JSON.stringify(map); }
  function deserializeMap(jsonStr) {
    const data = JSON.parse(jsonStr);
    if (!data || typeof data !== 'object') throw new Error('Invalid map JSON: not an object');
    if (!Array.isArray(data.vEdges) || !Array.isArray(data.hEdges)) throw new Error('Invalid map JSON: missing edge grids');
    data.width = data.width || data.vEdges.length - 1;
    data.height = data.height || (data.hEdges[0] ? data.hEdges[0].length - 1 : 0);
    data.name = data.name || 'Imported Map';
    data.id = data.id || generateId();
    data.survivorSpawns = data.survivorSpawns || [];
    data.monsterSpawns = data.monsterSpawns || [];
    data.lights = data.lights || [];
    data.decor = data.decor || [];
    data.schemaVersion = data.schemaVersion || 1;
    return data;
  }

  /* ---- storage ---- */

  function readMapsRaw(storage) {
    let raw;
    try { raw = JSON.parse(storage.getItem(MAPS_STORAGE_KEY)); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') raw = {};
    return raw;
  }
  function listMaps(storage) {
    storage = storage || global.localStorage;
    return Object.values(readMapsRaw(storage));
  }
  function getMap(storage, id) {
    storage = storage || global.localStorage;
    return readMapsRaw(storage)[id] || null;
  }
  function saveMap(storage, map) {
    storage = storage || global.localStorage;
    const raw = readMapsRaw(storage);
    raw[map.id] = map;
    storage.setItem(MAPS_STORAGE_KEY, JSON.stringify(raw));
  }
  function deleteMap(storage, id) {
    storage = storage || global.localStorage;
    const raw = readMapsRaw(storage);
    delete raw[id];
    storage.setItem(MAPS_STORAGE_KEY, JSON.stringify(raw));
  }

  /* ---- role odds ---- */

  // 1/lobbySize (4 players -> 25%, 10 players -> 10%, etc.), but capped so
  // the player is always more likely to be a Survivor than the Monster --
  // even at the smallest lobby size (2, which is 1/2 uncapped) this never
  // exceeds MAX_MONSTER_PROBABILITY.
  const MAX_MONSTER_PROBABILITY = 0.3;
  function monsterProbability(lobbySize) {
    lobbySize = Math.max(1, lobbySize | 0);
    return Math.min(1 / lobbySize, MAX_MONSTER_PROBABILITY);
  }
  function pickRole(lobbySize, rng) {
    rng = rng || Math.random;
    return rng() < monsterProbability(lobbySize) ? 'monster' : 'survivor';
  }

  // With N total simulated players and exactly 1 monster among them, the
  // other N-1 are survivors. If the real player IS the survivor, the
  // bots fill the remaining N-2 survivor slots; if the real player IS
  // the monster, the bots fill all N-1 survivor slots.
  function survivorBotCount(lobbySize, playerIsSurvivor) {
    lobbySize = Math.max(1, lobbySize | 0);
    return Math.max(0, playerIsSurvivor ? lobbySize - 2 : lobbySize - 1);
  }

  global.KKMapLogic = {
    EDGE_STATES, MIN_SIZE, MAX_SIZE, MAX_MONSTER_PROBABILITY, DECOR_TYPES,
    createEmptyMap, cloneMap, resizeMap,
    isInternalVEdge, isInternalHEdge, getEdge, setEdge, cycleEdge,
    findSpawnIndex, toggleSpawn, removeAnySpawnAt,
    findLightIndex, toggleLight, removeLightAt,
    findDecorIndex, cycleDecorAt, removeDecorAt,
    eraseAt,
    randomizeMaze,
    cellKey, buildAdjacency, bfsPath, bfsDistanceField,
    validateMap, serializeMap, deserializeMap,
    listMaps, getMap, saveMap, deleteMap,
    monsterProbability, pickRole, survivorBotCount,
    generateId,
  };
})(typeof window !== 'undefined' ? window : globalThis);
