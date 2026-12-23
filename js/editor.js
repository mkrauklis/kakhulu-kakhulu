/* Kakhulu Kakhulu -- top-down 2D map editor. Plain HTML5 Canvas 2D, no
 * THREE.js dependency, so it works regardless of whether the 3D CDN
 * script has finished loading. Depends only on js/maplogic.js (loaded
 * before this file) and the #editor-screen markup in index.html.
 *
 * Exposes window.KKEditor = { open(mapId, onClose), close() } for
 * js/game.js to call from the lobby's Editor Console.
 */
(function () {
  'use strict';
  const K = window.KKMapLogic;

  const CELL_PX = 84;
  const PAD = 28;
  const EDGE_TOL = 15;

  const TOOL_HINTS = {
    walls: 'Click near a cell\u2019s edge to cycle it: wall \u2192 open \u2192 door (gold).',
    survivor: 'Click a cell to place or remove a survivor spawn (blue S).',
    monster: 'Click a cell to place or remove a monster spawn (red M).',
    light: 'Click a cell to toggle a light there.',
    decor: 'Click a cell to cycle its decor: barrel \u2192 crate \u2192 work light \u2192 none.',
    erase: 'Click a cell to clear its spawn, light, and decor.',
  };

  const editorScreen = document.getElementById('editor-screen');
  const canvas = document.getElementById('editor-canvas');
  const ctx = canvas.getContext('2d');

  const nameInput = document.getElementById('ed-name');
  const widthInput = document.getElementById('ed-width');
  const heightInput = document.getElementById('ed-height');
  const resizeBtn = document.getElementById('ed-resize');
  const newBtn = document.getElementById('ed-new');
  const loadSelect = document.getElementById('ed-load');
  const randomizeBtn = document.getElementById('ed-randomize');
  const saveBtn = document.getElementById('ed-save');
  const exportBtn = document.getElementById('ed-export');
  const importBtn = document.getElementById('ed-import');
  const importFile = document.getElementById('ed-import-file');
  const deleteBtn = document.getElementById('ed-delete');
  const backBtn = document.getElementById('ed-back');
  const messagesEl = document.getElementById('ed-messages');
  const toolHintEl = document.getElementById('ed-tool-hint');
  const toolButtons = Array.prototype.slice.call(document.querySelectorAll('.ed-tool'));

  let currentMap = K.createEmptyMap(20, 20, 'Untitled Map');
  let currentTool = 'walls';
  let hoverCell = null;
  let onCloseCallback = null;

  function showMessage(text, isError) {
    const validation = K.validateMap(currentMap);
    const parts = [];
    if (text) parts.push(text);
    for (const e of validation.errors) parts.push('Error: ' + e);
    for (const w of validation.warnings) parts.push('Warning: ' + w);
    messagesEl.textContent = parts.join('   |   ');
    messagesEl.style.color = isError || validation.errors.length ? '#ff6b6b'
      : validation.warnings.length ? '#e6b428' : '#6fdc6f';
  }

  function syncInputsFromMap() {
    nameInput.value = currentMap.name;
    widthInput.value = currentMap.width;
    heightInput.value = currentMap.height;
  }

  function refreshLoadDropdown() {
    loadSelect.innerHTML = '<option value="">Load existing map...</option>';
    for (const m of K.listMaps(window.localStorage)) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      loadSelect.appendChild(opt);
    }
  }

  function edgeColor(state) {
    if (state === 'wall') return '#e8e8ec';
    if (state === 'door') return '#e6b428';
    return 'rgba(255,255,255,0.18)';
  }
  function edgeWidth(state) {
    return state === 'open' ? 2 : 5;
  }

  // Rough preview of in-game lighting, so an author can see which corridors
  // will read as black and which will be lit without having to hop into 3D
  // to check. Modeled on how js/game.js's buildFacility actually places
  // lights: every map.lights entry and 'worklight' decor becomes a
  // THREE.PointLight with a falloff distance of 14 (lights) or 16
  // (worklights) world units, and CELL_SIZE is 7 world units/cell, so those
  // become a ~2 / ~2.3 cell radius here. This intentionally ignores walls
  // (no line-of-sight check) and the random ambient corridor fixtures
  // buildFacility also scatters (60% chance per cell, not part of the map
  // data, so not something an author placed or can rely on) -- it's a
  // design-time guide to the lights *you* control, not an exact render.
  const AMBIENT_FLOOR = 0.05;
  const BASE_DARK = { r: 8, g: 8, b: 10 };
  function hexToRgb(hex) {
    hex = (hex || '#fff4d2').replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const num = parseInt(hex, 16) || 0xfff4d2;
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }
  function cellBrightness(map, x, y) {
    let total = AMBIENT_FLOOR;
    let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
    function addSource(lx, ly, intensity, color, radiusCells) {
      const dist = Math.hypot(lx - x, ly - y);
      const falloff = Math.max(0, 1 - dist / radiusCells);
      if (falloff <= 0) return;
      const weight = falloff * (intensity / 1.2);
      total += weight;
      const rgb = hexToRgb(color);
      rSum += rgb.r * weight; gSum += rgb.g * weight; bSum += rgb.b * weight; wSum += weight;
    }
    for (const l of map.lights || []) addSource(l.x, l.y, l.intensity != null ? l.intensity : 1.2, l.color, 2.0);
    for (const d of map.decor || []) if (d.type === 'worklight') addSource(d.x, d.y, 1.6, '#fff6d8', 2.29);
    return {
      brightness: Math.min(1, total),
      color: wSum > 0 ? { r: rSum / wSum, g: gSum / wSum, b: bSum / wSum } : { r: 0xff, g: 0xf4, b: 0xd2 },
    };
  }

  function render() {
    const map = currentMap;
    const w = map.width, h = map.height;
    canvas.width = w * CELL_PX + PAD * 2;
    canvas.height = h * CELL_PX + PAD * 2;

    ctx.fillStyle = '#0e0e12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        const px = PAD + x * CELL_PX, py = PAD + y * CELL_PX;
        const { brightness, color } = cellBrightness(map, x, y);
        const r = Math.round(BASE_DARK.r + (color.r - BASE_DARK.r) * brightness);
        const g = Math.round(BASE_DARK.g + (color.g - BASE_DARK.g) * brightness);
        const b = Math.round(BASE_DARK.b + (color.b - BASE_DARK.b) * brightness);
        ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
        ctx.fillRect(px + 2, py + 2, CELL_PX - 4, CELL_PX - 4);
        if (hoverCell && hoverCell[0] === x && hoverCell[1] === y) {
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(px + 2, py + 2, CELL_PX - 4, CELL_PX - 4);
        }
      }
    }

    for (const s of map.survivorSpawns) drawSpawnIcon(s.x, s.y, '#2a9fd6', 'S');
    for (const s of map.monsterSpawns) drawSpawnIcon(s.x, s.y, '#c23a3a', 'M');
    for (const l of map.lights || []) drawLightIcon(l.x, l.y, l.color);
    for (const d of map.decor || []) drawDecorIcon(d.x, d.y, d.type);

    ctx.lineCap = 'round';
    for (let x = 0; x <= w; x++) {
      for (let y = 0; y < h; y++) {
        const state = map.vEdges[x][y];
        const px = PAD + x * CELL_PX;
        const py0 = PAD + y * CELL_PX, py1 = py0 + CELL_PX;
        ctx.strokeStyle = edgeColor(state);
        ctx.lineWidth = edgeWidth(state);
        ctx.beginPath(); ctx.moveTo(px, py0); ctx.lineTo(px, py1); ctx.stroke();
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y <= h; y++) {
        const state = map.hEdges[x][y];
        const py = PAD + y * CELL_PX;
        const px0 = PAD + x * CELL_PX, px1 = px0 + CELL_PX;
        ctx.strokeStyle = edgeColor(state);
        ctx.lineWidth = edgeWidth(state);
        ctx.beginPath(); ctx.moveTo(px0, py); ctx.lineTo(px1, py); ctx.stroke();
      }
    }
  }

  function drawSpawnIcon(x, y, color, label) {
    const cx = PAD + x * CELL_PX + CELL_PX / 2, cy = PAD + y * CELL_PX + CELL_PX / 2;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, CELL_PX * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.round(CELL_PX * 0.32) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy + 1);
  }

  function drawLightIcon(x, y, color) {
    // Small glowing marker in the cell's top-left corner, so it doesn't
    // fully overlap a spawn icon (centered) or a decor icon (bottom-right).
    const cx = PAD + x * CELL_PX + CELL_PX * 0.24, cy = PAD + y * CELL_PX + CELL_PX * 0.24;
    const r = CELL_PX * 0.13;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.4);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  }

  const DECOR_COLORS = { barrel: '#9a4a2a', crate: '#8a7250', worklight: '#cfcfcf' };
  function drawDecorIcon(x, y, type) {
    // Small square marker in the cell's bottom-right corner.
    const size = CELL_PX * 0.3;
    const cx = PAD + x * CELL_PX + CELL_PX - size * 0.7, cy = PAD + y * CELL_PX + CELL_PX - size * 0.7;
    ctx.fillStyle = DECOR_COLORS[type] || '#8a7250';
    ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.round(size * 0.7) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(type.charAt(0).toUpperCase(), cx, cy + 1);
  }

  function cellFromEvent(e) {
    const mx = e.offsetX - PAD, my = e.offsetY - PAD;
    const cellX = Math.floor(mx / CELL_PX), cellY = Math.floor(my / CELL_PX);
    if (mx < 0 || my < 0 || cellX >= currentMap.width || cellY >= currentMap.height) return null;
    return { cellX, cellY, localX: mx - cellX * CELL_PX, localY: my - cellY * CELL_PX };
  }

  canvas.addEventListener('mousemove', (e) => {
    const hit = cellFromEvent(e);
    const next = hit ? [hit.cellX, hit.cellY] : null;
    const changed = (!hoverCell && next) || (hoverCell && !next) ||
      (hoverCell && next && (hoverCell[0] !== next[0] || hoverCell[1] !== next[1]));
    if (changed) { hoverCell = next; render(); }
  });
  canvas.addEventListener('mouseleave', () => { if (hoverCell) { hoverCell = null; render(); } });

  canvas.addEventListener('click', (e) => {
    const hit = cellFromEvent(e);
    if (!hit) return;
    const { cellX, cellY, localX, localY } = hit;
    let handledEdge = false;
    if (localX < EDGE_TOL && cellX > 0) { K.cycleEdge(currentMap, 'v', cellX, cellY); handledEdge = true; }
    else if (localX > CELL_PX - EDGE_TOL && cellX < currentMap.width - 1) { K.cycleEdge(currentMap, 'v', cellX + 1, cellY); handledEdge = true; }
    else if (localY < EDGE_TOL && cellY > 0) { K.cycleEdge(currentMap, 'h', cellX, cellY); handledEdge = true; }
    else if (localY > CELL_PX - EDGE_TOL && cellY < currentMap.height - 1) { K.cycleEdge(currentMap, 'h', cellX, cellY + 1); handledEdge = true; }

    if (!handledEdge) {
      if (currentTool === 'survivor') K.toggleSpawn(currentMap, 'survivor', cellX, cellY);
      else if (currentTool === 'monster') K.toggleSpawn(currentMap, 'monster', cellX, cellY);
      else if (currentTool === 'light') K.toggleLight(currentMap, cellX, cellY);
      else if (currentTool === 'decor') K.cycleDecorAt(currentMap, cellX, cellY);
      else if (currentTool === 'erase') K.eraseAt(currentMap, cellX, cellY);
    }
    render();
    showMessage();
  });

  function setTool(tool) {
    currentTool = tool;
    toolButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.tool === tool));
    toolHintEl.textContent = TOOL_HINTS[tool] || '';
  }
  toolButtons.forEach((btn) => btn.addEventListener('click', () => setTool(btn.dataset.tool)));

  nameInput.addEventListener('change', () => { currentMap.name = nameInput.value.trim() || 'Untitled Map'; });

  resizeBtn.addEventListener('click', () => {
    const w = parseInt(widthInput.value, 10), h = parseInt(heightInput.value, 10);
    currentMap = K.resizeMap(currentMap, w, h);
    syncInputsFromMap();
    render();
    showMessage('Resized.');
  });

  newBtn.addEventListener('click', () => {
    if (!window.confirm('Start a new blank map? Unsaved changes to the current one will be lost.')) return;
    currentMap = K.createEmptyMap(20, 20, 'Untitled Map');
    syncInputsFromMap();
    render();
    showMessage();
  });

  randomizeBtn.addEventListener('click', () => {
    K.randomizeMaze(currentMap, Math.random);
    render();
    showMessage('Randomized a fresh maze.');
  });

  saveBtn.addEventListener('click', () => {
    currentMap.name = nameInput.value.trim() || 'Untitled Map';
    K.saveMap(window.localStorage, currentMap);
    refreshLoadDropdown();
    showMessage('Saved "' + currentMap.name + '".');
  });

  exportBtn.addEventListener('click', () => {
    currentMap.name = nameInput.value.trim() || 'Untitled Map';
    const json = K.serializeMap(currentMap);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentMap.name.replace(/[^a-z0-9_-]+/gi, '_') + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  importBtn.addEventListener('click', () => importFile.click());
  importFile.addEventListener('change', () => {
    const file = importFile.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        currentMap = K.deserializeMap(reader.result);
        syncInputsFromMap();
        render();
        showMessage('Imported "' + currentMap.name + '".');
      } catch (e) {
        showMessage('Import failed: ' + e.message, true);
      }
    };
    reader.readAsText(file);
    importFile.value = '';
  });

  loadSelect.addEventListener('change', () => {
    const id = loadSelect.value;
    if (!id) return;
    const m = K.getMap(window.localStorage, id);
    if (m) {
      currentMap = m;
      syncInputsFromMap();
      render();
      showMessage('Loaded "' + currentMap.name + '".');
    }
    loadSelect.value = '';
  });

  deleteBtn.addEventListener('click', () => {
    if (!K.getMap(window.localStorage, currentMap.id)) { showMessage('This map has not been saved yet, so there is nothing to delete.'); return; }
    if (!window.confirm('Delete "' + currentMap.name + '" permanently?')) return;
    K.deleteMap(window.localStorage, currentMap.id);
    refreshLoadDropdown();
    currentMap = K.createEmptyMap(20, 20, 'Untitled Map');
    syncInputsFromMap();
    render();
    showMessage('Deleted.');
  });

  backBtn.addEventListener('click', () => { closeEditor(); });

  function openEditor(mapId, onClose) {
    onCloseCallback = onClose || null;
    currentMap = mapId ? (K.getMap(window.localStorage, mapId) || K.createEmptyMap(20, 20, 'Untitled Map')) : K.createEmptyMap(20, 20, 'Untitled Map');
    syncInputsFromMap();
    refreshLoadDropdown();
    setTool('walls');
    editorScreen.hidden = false;
    render();
    showMessage();
  }
  function closeEditor() {
    editorScreen.hidden = true;
    const cb = onCloseCallback;
    onCloseCallback = null;
    if (cb) cb();
  }

  window.KKEditor = { open: openEditor, close: closeEditor };
})();
