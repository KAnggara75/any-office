const STORAGE_KEY = "any_office_floor";
const GRID_KEY = "any_office_grid";
const canvas = document.getElementById("officeCanvas");
const ctx = canvas.getContext("2d");
const floorSelect = document.getElementById("floorSelect");
const gridToggle = document.getElementById("gridToggle");

const TILE = 16;
const SCALE = 2;
const STEP = TILE * SCALE; // 32px

let atlas = null;
const atlasImg = new Image();
let atlasReady = false;
let sprites = {};
let tick = 0;
let kidX = 0, kidDir = 1, kidHiddenUntil = 0;
let manX = 46, manDir = -1;
let womenX = 12, womenDir = 1;
let naviX = 32, naviDir = -1;
const BLOCKED_WALLS = "K0:K14;AD0:AD14;AN0:AN14;A12:AX16";
const DOOR_OPENINGS = "E12:F16;M12:N16;AF12:AG16;AP12:AQ16;AD30:AE31";
const blockedCells = new Set();

function applyCellExpr(expr, fn) {
  for (const part of expr.split(";")) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes(":")) {
      const [a, b] = seg.split(":").map(parseCellRef);
      if (!a || !b) continue;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) fn(`${x},${y}`);
      }
    } else {
      const p = parseCellRef(seg);
      if (p) fn(`${p.x},${p.y}`);
    }
  }
}

function initBlockedCells() {
  blockedCells.clear();
  applyCellExpr(BLOCKED_WALLS, (k) => blockedCells.add(k));
  applyCellExpr(DOOR_OPENINGS, (k) => blockedCells.delete(k));
  for (const ws of WORKSTATIONS) {
    const d = parseCellRef(ws.desk);
    if (d) {
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 3; dx++) blockedCells.add(`${d.x + dx},${d.y + dy}`);
      }
    }
    const c = parseCellRef(ws.chair);
    if (c) blockedCells.add(`${c.x},${c.y}`);
    const s = parseCellRef(ws.seat);
    if (s) blockedCells.add(`${s.x},${s.y}`);
  }
}

function isBlocked(gx, gy) {
  return blockedCells.has(`${Math.round(gx)},${Math.round(gy)}`);
}

function findPath(startRef, endRef, maxCols = 55, maxRows = 36, seed = 0) {
  const s = typeof startRef === "string" ? parseCellRef(startRef) : startRef;
  const e = typeof endRef === "string" ? parseCellRef(endRef) : endRef;
  if (!s || !e) return [];

  const key = (x, y) => `${x},${y}`;
  const queue = [[s.x, s.y]];
  const parent = new Map([[key(s.x, s.y), null]]);
  const baseDirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  let rng = (seed * 9301 + 49297) % 233280;

  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    if (cx === e.x && cy === e.y) {
      const path = [];
      let cur = key(cx, cy);
      while (cur) {
        const [px, py] = cur.split(",").map(Number);
        path.unshift({ x: px, y: py });
        cur = parent.get(cur);
      }
      return path;
    }
    const dirs = [...baseDirs];
    for (let i = dirs.length - 1; i > 0; i--) {
      rng = (rng * 9301 + 49297) % 233280;
      const j = rng % (i + 1);
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= maxCols || ny >= maxRows) continue;
      const nk = key(nx, ny);
      if (parent.has(nk) || isBlocked(nx, ny)) continue;
      parent.set(nk, key(cx, cy));
      queue.push([nx, ny]);
    }
  }
  return [];
}

const AGENT_MODEL_POOL = [
  "navi", "man", "women", "anetta", "chaud", "cossak",
  "famaous", "haruka", "mari", "match", "saiko", "sanayama"
];
const AGENT_MODELS_KEY = "any_office_agent_models";
const AGENT_SEATS_KEY = "any_office_agent_seats";
const ASKING_AGENTS_KEY = "any_office_asking_agents";
let agentModelMap = {};
let agentSeatMap = {};
let askingAgents = new Set();
let liveAgentStates = {};
let deskHitboxes = [];
try {
  agentModelMap = JSON.parse(localStorage.getItem(AGENT_MODELS_KEY) || "{}");
  agentSeatMap = JSON.parse(localStorage.getItem(AGENT_SEATS_KEY) || "{}");
  askingAgents = new Set(JSON.parse(localStorage.getItem(ASKING_AGENTS_KEY) || "[]"));
} catch (_) { }

function getAgentSeatIdx(id) {
  if (typeof agentSeatMap[id] === "number" && agentSeatMap[id] >= 0 && agentSeatMap[id] < WORKSTATIONS.length) {
    return agentSeatMap[id];
  }
  const used = new Set(Object.values(agentSeatMap));
  let freeIdx = 0;
  while (used.has(freeIdx) && freeIdx < WORKSTATIONS.length) freeIdx++;
  if (freeIdx >= WORKSTATIONS.length) return -1;
  agentSeatMap[id] = freeIdx;
  localStorage.setItem(AGENT_SEATS_KEY, JSON.stringify(agentSeatMap));
  return freeIdx;
}

function getAgentModel(id) {
  if (!agentModelMap[id] || !AGENT_MODEL_POOL.includes(agentModelMap[id])) {
    agentModelMap[id] = AGENT_MODEL_POOL[Math.floor(Math.random() * AGENT_MODEL_POOL.length)];
    localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(agentModelMap));
  }
  return agentModelMap[id];
}

function raffleAgentModels() {
  activeAgents24h.forEach(c => {
    agentModelMap[c.id] = AGENT_MODEL_POOL[Math.floor(Math.random() * AGENT_MODEL_POOL.length)];
  });
  localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(agentModelMap));
  renderAgentList();
  render();
}

const WORKSTATIONS = [
  { desk: "L4", chair: "M6", seat: "M7" },
  { desk: "Q4", chair: "R6", seat: "R7" },
  { desk: "T4", chair: "U6", seat: "U7" },
  { desk: "X4", chair: "Y6", seat: "Y7" },
  { desk: "AA4", chair: "AB6", seat: "AB7" },
  { desk: "Q8", chair: "R10", seat: "R11" },
  { desk: "T8", chair: "U10", seat: "U11" },
  { desk: "X8", chair: "Y10", seat: "Y11" },
  { desk: "AA8", chair: "AB10", seat: "AB11" },
];
const NEW_MODELS = [];
let activeAgents24h = [];
const AGENT_COLORS = ["#3b82f6", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#eab308"];

const savedFloor = localStorage.getItem(STORAGE_KEY);
if (savedFloor && [...floorSelect.options].some(o => o.value === savedFloor)) {
  floorSelect.value = savedFloor;
}
const savedGrid = localStorage.getItem(GRID_KEY);
if (savedGrid !== null) {
  gridToggle.checked = savedGrid === "true";
}

function drawTileId(tileId, gx, gy) {
  const cols = atlas.columns;
  const sx = (tileId % cols) * TILE;
  const sy = Math.floor(tileId / cols) * TILE;
  ctx.drawImage(atlasImg, sx, sy, TILE, TILE, gx * STEP, gy * STEP, STEP, STEP);
}

function drawBubble(gx, gy, text) {
  const px = gx * STEP + STEP / 2;
  const py = gy * STEP - 56;
  const lines = String(text).split("\n");
  ctx.save();
  ctx.font = "bold 10px monospace";
  const maxW = Math.max(...lines.map(l => ctx.measureText(l).width));
  const w = Math.max(44, maxW + 14);
  const lineH = 13;
  const h = lines.length * lineH + 6;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#292524";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(px - w / 2, py - h, w, h, 5);
  ctx.fill();
  ctx.stroke();
  // Ekor bubble
  ctx.beginPath();
  ctx.moveTo(px - 4, py);
  ctx.lineTo(px, py + 5);
  ctx.lineTo(px + 4, py);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Teks multi-baris
  ctx.fillStyle = "#1c1917";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, px, py - h + 3 + lineH * (i + 0.5));
  });
  ctx.restore();
}

function drawCharacter(gx, gy, shirt = "#3b82f6", hair = "#292524") {
  const px = gx * STEP;
  const py = gy * STEP;
  ctx.save();
  // Karakter 1x2: kepala & bahu terlihat di atas kursi, badan hingga baris bawah
  // Kepala & rambut
  ctx.fillStyle = "#fcd34d";
  ctx.fillRect(px + 9, py - 10, 14, 12);
  ctx.fillStyle = hair;
  ctx.fillRect(px + 8, py - 12, 16, 10);
  // Bahu / baju
  ctx.fillStyle = shirt;
  ctx.fillRect(px + 6, py + 2, 20, 16);
  // Lengan
  ctx.fillRect(px + 3, py + 2, 4, 12);
  ctx.fillRect(px + 25, py + 2, 4, 12);
  ctx.restore();
}

function drawObject(name, gx, gy) {
  const grid = atlas.objects[name];
  if (!grid) return;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      drawTileId(grid[r][c], gx + c, gy + r);
    }
  }
}

function drawObjectRows(name, gx, gy, rStart, rEnd) {
  const grid = atlas.objects[name];
  if (!grid) return;
  for (let r = rStart; r <= rEnd && r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      drawTileId(grid[r][c], gx + c, gy + r);
    }
  }
}

function drawObjectRotated(name, gx, gy, deg) {
  const grid = atlas.objects[name];
  if (!grid) return;
  const gh = grid.length;
  const gw = grid[0].length;
  const cx = (gx + gw / 2) * STEP;
  const cy = (gy + gh / 2) * STEP;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((deg * Math.PI) / 180);
  for (let r = 0; r < gh; r++) {
    for (let c = 0; c < gw; c++) {
      const tileId = grid[r][c];
      if (tileId == null) continue;
      const sx = (tileId % atlas.columns) * TILE;
      const sy = Math.floor(tileId / atlas.columns) * TILE;
      ctx.drawImage(
        atlasImg, sx, sy, TILE, TILE,
        (c - gw / 2) * STEP, (r - gh / 2) * STEP, STEP, STEP
      );
    }
  }
  ctx.restore();
}

function fillFloor(name, x0, y0, w, h) {
  const grid = atlas.objects[name];
  if (!grid) return;
  const gh = grid.length;
  const gw = grid[0].length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      drawTileId(grid[y % gh][x % gw], x0 + x, y0 + y);
    }
  }
}

const WALL_TEMPLATE = {
  top: { object: "wall", y: 0, xStart: 0, xEndOffset: 0, rotate: 0 },
  bottom: { object: "wall", yOffset: -2, xStart: 0, xEndOffset: 0, rotate: 0 },
  left: { object: "wall", x: -1, yStart: 2, yEndOffset: -3, rotate: -90 },
  right: { object: "wall", xOffset: 0, yStart: 2, yEndOffset: -3, rotate: 90 },
};

function drawPerimeterWalls(cols, rows, tpl = WALL_TEMPLATE) {
  const skipBottom = new Set([29, 30]); // AD & AE terbuka tanpa dinding
  for (let x = tpl.top.xStart; x < cols + tpl.top.xEndOffset; x++) {
    drawObjectRotated(tpl.top.object, x, tpl.top.y, tpl.top.rotate);
    if (!skipBottom.has(x)) {
      drawObjectRotated(tpl.bottom.object, x, rows + tpl.bottom.yOffset, tpl.bottom.rotate);
    }
  }
  for (let y = tpl.left.yStart; y < rows + tpl.left.yEndOffset; y++) {
    if (y === 15 || y === 16) continue; // baris 16 & 17 terbuka
    drawObjectRotated(tpl.left.object, tpl.left.x, y, tpl.left.rotate);
    drawObjectRotated(tpl.right.object, cols + tpl.right.xOffset, y, tpl.right.rotate);
  }
}

function parseCellRef(ref) {
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  let col = 0;
  for (let i = 0; i < m[1].length; i++) {
    col = col * 26 + (m[1].charCodeAt(i) - 64);
  }
  return { x: col - 1, y: parseInt(m[2], 10) - 1 };
}

function drawObjectRange(name, expr) {
  const grid = atlas.objects[name];
  if (!grid) return;
  const gh = grid.length;
  const gw = grid[0].length;
  for (const part of expr.split(";")) {
    const seg = part.trim();
    if (!seg || !seg.includes(":")) continue;
    const [a, b] = seg.split(":").map(parseCellRef);
    if (!a || !b) continue;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    for (let y = y0; y <= y1; y++) {
      const r = y === y0 ? 0 : y === y1 ? gh - 1 : 1 % gh;
      for (let x = x0; x <= x1; x++) {
        const c = x === x0 ? 0 : x === x1 ? gw - 1 : 1 % gw;
        drawTileId(grid[r][c], x, y);
      }
    }
  }
}

function drawPartitionRange(expr) {
  for (const part of expr.split(";")) {
    const seg = part.trim();
    if (!seg || !seg.includes(":")) continue;
    const [a, b] = seg.split(":").map(parseCellRef);
    if (!a || !b) continue;
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
    if (x0 === x1) {
      // Vertikal: dinding tembok diputar 90°
      for (let y = y0; y <= y1; y++) {
        drawObjectRotated("wall", x0, y, 90);
      }
    } else {
      // Horizontal: dinding tembok
      for (let x = x0; x <= x1; x++) {
        drawObject("wall", x, y0);
      }
    }
  }
}

function drawCellHighlights(expr, color = "rgba(59, 130, 246, 0.45)") {
  ctx.save();
  ctx.fillStyle = color;
  for (const part of expr.split(";")) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes(":")) {
      const [a, b] = seg.split(":").map(parseCellRef);
      if (!a || !b) continue;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          ctx.fillRect(x * STEP, y * STEP, STEP, STEP);
        }
      }
    } else {
      const p = parseCellRef(seg);
      if (p) ctx.fillRect(p.x * STEP, p.y * STEP, STEP, STEP);
    }
  }
  ctx.restore();
}

function colLabel(idx) {
  let label = "";
  let n = idx;
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

function drawChessGrid(cols, rows) {
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= cols; x++) {
    ctx.beginPath();
    ctx.moveTo(x * STEP, 0);
    ctx.lineTo(x * STEP, rows * STEP);
    ctx.stroke();
  }
  for (let y = 0; y <= rows; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * STEP);
    ctx.lineTo(cols * STEP, y * STEP);
    ctx.stroke();
  }

  ctx.font = "bold 10px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let x = 0; x < cols; x++) {
    ctx.fillStyle = "rgba(17, 16, 16, 0.65)";
    ctx.fillRect(x * STEP + 4, 4, STEP - 8, 14);
    ctx.fillStyle = "#fbbf24";
    ctx.fillText(colLabel(x), x * STEP + STEP / 2, 11);
  }
  for (let y = 1; y < rows; y++) {
    ctx.fillStyle = "rgba(17, 16, 16, 0.65)";
    ctx.fillRect(4, y * STEP + 8, 22, 16);
    ctx.fillStyle = "#fbbf24";
    ctx.fillText(String(y + 1), 15, y * STEP + 16);
  }
  ctx.restore();
}

const CHAR_HEIGHT = Math.round(STEP * 2.5);

function drawSpriteByHeight(sheet, f, gx, gy, targetH = CHAR_HEIGHT) {
  if (!f) return;
  const targetW = Math.round(targetH * (f.w / f.h));
  ctx.drawImage(
    sheet, f.x, f.y, f.w, f.h,
    gx * STEP + Math.round((STEP - targetW) / 2), (gy + 1) * STEP - targetH, targetW, targetH
  );
}

const walkerPosMap = {
  famaous: { x: 7, y: 4 },
  anetta: { x: 37, y: 5 },
};

function findNearbyHorizontalModel(selfName, gx, gy) {
  for (const [name, p] of Object.entries(walkerPosMap)) {
    if (name === selfName) continue;
    if (Math.abs(p.y - gy) <= 0.5 && Math.abs(p.x - gx) <= 2) return p;
  }
  return null;
}

function isWalkerNearDoor(ref) {
  const d = parseCellRef(ref);
  if (!d) return false;
  return Object.entries(walkerPosMap).some(([name, p]) =>
    name !== "famaous" && name !== "anetta" &&
    p.x >= d.x - 1 && p.x <= d.x + 2 &&
    p.y >= d.y - 1 && p.y <= d.y + 3
  );
}

function drawPathWalker(name, startRef, endRef, label = "", phaseOffset = 0, roundTrip = false) {
  const sp = sprites[name];
  if (!sp) return;
  const t = tick + phaseOffset;
  const tripSeed = Math.floor((t * 0.25) / 40) + phaseOffset;
  const goPath = findPath(startRef, endRef, 55, 36, tripSeed);
  if (goPath.length === 0) return;

  let cur, next, frac, isIdle = false;
  if (!roundTrip) {
    const pos = (t * 0.25) % (goPath.length + 6);
    const idx = Math.min(Math.floor(pos), goPath.length - 1);
    const nextIdx = Math.min(idx + 1, goPath.length - 1);
    frac = idx < goPath.length - 1 ? pos - Math.floor(pos) : 0;
    cur = goPath[idx];
    next = goPath[nextIdx];
    isIdle = idx >= goPath.length - 1;
  } else {
    const retPath = [...goPath].reverse();
    const goTicks = (goPath.length - 1) / 0.25;
    const pauseTicks = 21; // ~5 detik (21 * 240ms)
    const retTicks = (retPath.length - 1) / (0.25 * 1.5);
    const cycle = goTicks + pauseTicks + retTicks + pauseTicks;
    const ct = t % cycle;
    if (ct < goTicks) {
      const pos = ct * 0.25;
      const idx = Math.floor(pos);
      frac = pos - idx;
      cur = goPath[idx];
      next = goPath[Math.min(idx + 1, goPath.length - 1)];
    } else if (ct < goTicks + pauseTicks) {
      cur = next = goPath[goPath.length - 1];
      frac = 0;
      isIdle = true;
    } else if (ct < goTicks + pauseTicks + retTicks) {
      const pos = (ct - goTicks - pauseTicks) * (0.25 * 1.5);
      const idx = Math.floor(pos);
      frac = pos - idx;
      cur = retPath[idx];
      next = retPath[Math.min(idx + 1, retPath.length - 1)];
    } else {
      cur = next = retPath[retPath.length - 1];
      frac = 0;
      isIdle = true;
    }
  }

  const mx = cur.x + (next.x - cur.x) * frac;
  const my = cur.y + (next.y - cur.y) * frac;
  walkerPosMap[name] = { x: mx, y: my };

  const nearby = findNearbyHorizontalModel(name, mx, my);
  let dirKey = "idle_down_right";
  if (isIdle && nearby) {
    dirKey = nearby.x < mx ? "idle_down_left" : "idle_down_right";
  } else if (!isIdle) {
    if (next.y < cur.y) dirKey = "walk_up_right";
    else if (next.y > cur.y) dirKey = "walk_down_right";
    else if (next.x < cur.x) dirKey = "walk_down_left";
    else dirKey = "walk_down_right";
  }

  const keys = Object.keys(sp.frames);
  let animKeys = keys.filter(k => k.includes(dirKey)).sort();
  if (animKeys.length === 0) animKeys = [keys[0]];
  const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
  if (f) {
    drawSpriteByHeight(sp.sheet, f, mx, my);
    if (nearby) drawBubble(mx, my, "....?");
  }
}

function drawAnimatedSprite(name, gx, gy, dir, label) {
  const sp = sprites[name];
  if (!sp) return;
  const prefix = name === "women" ? "woman" : name;
  const keys = Object.keys(sp.frames);
  const dirSuffix = dir >= 0 ? "right_" : "left_";
  let list = keys.filter(k => k.startsWith(`${prefix}_walk_${dirSuffix}`)).sort();
  if (list.length === 0) list = keys.filter(k => k.startsWith(`${prefix}_walk_down_${dirSuffix}`)).sort();
  if (list.length === 0) list = keys.filter(k => k.startsWith(`${prefix}_walk_down_`)).sort();
  if (list.length === 0) list = keys;
  const frameName = list[tick % list.length];
  const f = sp.frames[frameName].frame;
  drawSpriteByHeight(sp.sheet, f, gx, gy);
  if (label) drawBubble(gx, gy, label);
}

function render() {
  if (!atlasReady) return;
  const area = canvas.parentElement;
  canvas.width = area.clientWidth;
  canvas.height = area.clientHeight;
  ctx.imageSmoothingEnabled = false;

  const cols = Math.ceil(canvas.width / STEP);
  const rows = Math.ceil(canvas.height / STEP);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Lantai penuh
  fillFloor(floorSelect.value, 0, 0, cols, rows);

  // Lantai pink di A1:J14 (x = 0..9, y = 0..13)
  fillFloor("floor_pink", 0, 0, 10, 14);

  // Lantai sage di L4:AC13 (x = 11..28, y = 3..12)
  fillFloor("floor_sage", 11, 3, 18, 10);

  // Lantai blue di AE4:AM13 (x = 30..38, y = 3..12)
  fillFloor("floor_blue", 30, 3, 9, 10);

  // Lantai wood di AO4:AW13 (x = 40..48, y = 3..12)
  fillFloor("floor_wood", 40, 3, 9, 10);

  // Doormat di E11
  const doormatPos = parseCellRef("E11");
  if (doormatPos) drawObject("doormat", doormatPos.x, doormatPos.y);


  // Dinding keliling dari template
  drawPerimeterWalls(cols, rows);

  // Jendela di C1, AE1, AG1
  const winPos = parseCellRef("C1");
  if (winPos) drawObject("window", winPos.x, winPos.y);
  for (const ref of ["AE1", "AG1"]) {
    const wPos = parseCellRef(ref);
    if (wPos) drawObject("window", wPos.x, wPos.y);
  }

  // Whiteboard di F2 & Notice di I2
  const wbPos = parseCellRef("F2");
  if (wbPos) drawObject("whiteboard", wbPos.x, wbPos.y);
  const noticePos = parseCellRef("I2");
  if (noticePos) drawObject("notice", noticePos.x, noticePos.y);




  // Ambang bawah pintu (row 2) digambar di bawah karakter agar tidak terinjak
  for (const ref of ["M12", "AF12", "E12", "AD30", "AP12"]) {
    if ((ref === "E12" || ref === "AD30" || ref === "AP12") && !isWalkerNearDoor(ref)) continue;
    const p = parseCellRef(ref);
    if (p) drawObjectRows("doorway", p.x, p.y, 2, 2);
  }

  // Standing desk di B4 & bookshelf di L4
  const sdPos = parseCellRef("B4");
  if (sdPos) drawObject("standing_desk", sdPos.x, sdPos.y);
  const bsPos = parseCellRef("M2");
  if (bsPos) drawObject("bookshelf", bsPos.x, bsPos.y);
  const tcPos = parseCellRef("P2");
  if (tcPos) drawObject("trophy_cabinet", tcPos.x, tcPos.y);
  const sbPos = parseCellRef("S1");
  if (sbPos) drawObject("screen_bars", sbPos.x, sbPos.y);
  const slPos = parseCellRef("U1");
  if (slPos) drawObject("screen_line", slPos.x, slPos.y);
  const wsPos = parseCellRef("X2");
  if (wsPos) drawObject("wall_shelf", wsPos.x, wsPos.y);
  const ws2Pos = parseCellRef("AA2");
  if (ws2Pos) drawObject("wall_shelf", ws2Pos.x, ws2Pos.y);
  deskHitboxes = [];
  WORKSTATIONS.forEach((ws, idx) => {
    const agent = activeAgents24h.find(c => getAgentSeatIdx(c.id) === idx);
    const isRunning = agent && (agent.state?.runState === "RUN_STATE_RUNNING" || liveAgentStates[agent.id] === "working");
    const deskPos = parseCellRef(ws.desk);
    if (deskPos) {
      drawObject(isRunning ? "laptop_on" : "laptop_off", deskPos.x, deskPos.y);
      if (agent) {
        deskHitboxes.push({
          x: deskPos.x * STEP,
          y: deskPos.y * STEP,
          w: 3 * STEP,
          h: 2 * STEP,
          agent
        });
      }
    }
    const chairPos = parseCellRef(ws.chair);
    if (chairPos) drawObject("chair_up_blue", chairPos.x, chairPos.y);
  });
  const sofaPos = parseCellRef("K8");
  if (sofaPos) drawObjectRotated("sofa", sofaPos.x, sofaPos.y, -90);
  const bbPos = parseCellRef("AL5");
  if (bbPos) drawObject("beanbag_pink", bbPos.x, bbPos.y);
  for (const [obj, ref] of [
    ["counter_l", "AE3"],
    ["counter", "AF3"],
    ["counter_coffee", "AG3"],
    ["counter_micro", "AH3"],
    ["counter_mugs", "AI3"],
    ["fridge", "AJ3"],
    ["cooler", "AK3"],
    ["recycle", "AM4"],
    ["rack_off", "AO3"],
  ]) {
    const cPos = parseCellRef(ref);
    if (cPos) drawObject(obj, cPos.x, cPos.y);
  }
  const chairPos = parseCellRef("C6");
  if (chairPos) {
    const sp = sprites["man"];
    const slowTick = Math.floor(tick / 5);
    if (sp) {
      const f = (sp.frames["man_idle_up_0"] || Object.values(sp.frames)[0]).frame;
      const bob = slowTick % 2 === 0 ? 0 : -2;
      const targetW = Math.round(CHAR_HEIGHT * (f.w / f.h));
      ctx.drawImage(
        sp.sheet, f.x, f.y, f.w, f.h,
        chairPos.x * STEP + Math.round((STEP - targetW) / 2), (chairPos.y + 1) * STEP - CHAR_HEIGHT + bob, targetW, CHAR_HEIGHT
      );
    }
  }

  // kid.png (baris 18), man.png (baris 18), women.png (baris 20), serena (baris 22)
  if (Date.now() >= kidHiddenUntil) {
    drawAnimatedSprite("kid", kidX, 17, 1, "kid");
  }
  // anetta duduk di AL6
  if (sprites["anetta"]) {
    const sp = sprites["anetta"];
    const al6Pos = parseCellRef("AL6");
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("sit")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[Math.floor(tick / 4) % animKeys.length]]?.frame;
    if (f && al6Pos) drawSpriteByHeight(sp.sheet, f, al6Pos.x, al6Pos.y);
  }

  drawPathWalker("man", "A18", "AW24", "man", 10);
  drawPathWalker("women", "A18", "AU20", "women", 25);
  drawPathWalker("chaud", "A18", "AX26", "chaud", 40);
  drawPathWalker("cossak", "A18", "AL28", "cossak", 55);
  drawPathWalker("haruka", "A18", "AN22", "haruka", 70);
  drawPathWalker("mari", "AD31", "AK6", "mari", 0);
  drawPathWalker("match", "A18", "AP25", "match", 85);
  drawPathWalker("saiko", "A18", "AJ27", "saiko", 100);
  drawPathWalker("sanayama", "A18", "AT29", "sanayama", 115);

  // Dinding dalam 1x1 warna bata di K4:K12, AD4:AD11 & AN4:AN11
  ctx.save();
  ctx.fillStyle = "#a14a3b";
  ctx.strokeStyle = "#7c3327";
  for (let y = 3; y <= 11; y++) {
    ctx.fillRect(10 * STEP, y * STEP, STEP, STEP);
    ctx.strokeRect(10 * STEP + 0.5, y * STEP + 0.5, STEP - 1, STEP - 1);
  }
  for (let y = 3; y <= 10; y++) {
    ctx.fillRect(29 * STEP, y * STEP, STEP, STEP);
    ctx.strokeRect(29 * STEP + 0.5, y * STEP + 0.5, STEP - 1, STEP - 1);
    ctx.fillRect(39 * STEP, y * STEP, STEP, STEP);
    ctx.strokeRect(39 * STEP + 0.5, y * STEP + 0.5, STEP - 1, STEP - 1);
  }
  ctx.restore();

  // Dinding horizontal di baris 12 (y = 11), kolom E:F (4..5), M:N (12..13), AF:AG (31..32), AP:AQ (41..42) terbuka
  for (let x = 1; x < cols - 1; x++) {
    if ((x >= 4 && x <= 5) || (x >= 12 && x <= 13) || (x >= 31 && x <= 32) || (x >= 41 && x <= 42)) continue;
    drawObject("wall", x, 11);
  }

  // Pintu kaca di E12 & AD30, bagian atas pintu terbuka (row 0..1) di M12 & AF12, pintu di AP12
  // Otomatis berubah menjadi doorway jika ada objek yang melewatinya
  for (const [ref, closedObj] of [["E12", "door_glass"], ["AD30", "door_glass"], ["AP12", "door"]]) {
    const p = parseCellRef(ref);
    if (!p) continue;
    if (isWalkerNearDoor(ref)) drawObjectRows("doorway", p.x, p.y, 0, 1);
    else drawObject(closedObj, p.x, p.y);
  }
  const l12Pos = parseCellRef("M12");
  if (l12Pos) drawObjectRows("doorway", l12Pos.x, l12Pos.y, 0, 1);
  const af12Pos = parseCellRef("AF12");
  if (af12Pos) drawObjectRows("doorway", af12Pos.x, af12Pos.y, 0, 1);

  // Ruler & highlight koordinat (opsional)
  if (gridToggle.checked) {
    drawCellHighlights("A1:A5");
    drawChessGrid(cols, rows);
  }

  // chaud jalan pulang-pergi P5 <-> I5 (pulang 1.5x lebih cepat)
  drawPathWalker("chaud", "P5", "I5", "chaud", 0, true);

  // chaud berjalan kiri -> kanan di baris 18
  if (sprites["chaud"]) {
    const sp = sprites["chaud"];
    const cols18 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 6) % (cols18 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down_right")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "chaud");
    }
  }

  // cossak berjalan kiri -> kanan di baris 18
  if (sprites["cossak"]) {
    const sp = sprites["cossak"];
    const cols18 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 12) % (cols18 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "cossak");
    }
  }

  // famaous berdiri di H5 (x = 7, y = 4), menoleh ke I5 (kanan) atau G5 (kiri) jika ada model di sana
  if (sprites["famaous"]) {
    const sp = sprites["famaous"];
    const h6Pos = parseCellRef("H5");
    const keys = Object.keys(sp.frames);
    const nearI5 = Object.values(walkerPosMap).some(p => p.x >= 7.5 && p.x <= 9.5 && Math.abs(p.y - 4) <= 1.5);
    const nearG5 = Object.values(walkerPosMap).some(p => p.x >= 5 && p.x <= 6.8 && Math.abs(p.y - 4) <= 1.5);
    let animKeys = keys.filter(k => k.includes("adjust_glasses") || k.includes("idle_down_left")).sort();
    if (nearI5) animKeys = keys.filter(k => k.includes("idle_down_left")).sort();
    else if (nearG5) animKeys = keys.filter(k => k.includes("idle_down_right")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[Math.floor(tick / 4) % animKeys.length]]?.frame;
    if (f && h6Pos) {
      drawSpriteByHeight(sp.sheet, f, h6Pos.x, h6Pos.y);
      if (nearI5 || nearG5 || findNearbyHorizontalModel("famaous", h6Pos.x, h6Pos.y)) {
        drawBubble(h6Pos.x, h6Pos.y, "....?");
      }
    }
  }

  // haruka berjalan kiri -> kanan di baris 21
  if (sprites["haruka"]) {
    const sp = sprites["haruka"];
    const cols21 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 24) % (cols21 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down_right")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "haruka");
    }
  }

  // mari masuk dari AD31 -> AK6 menggunakan BFS wayfinder
  drawPathWalker("mari", "AD31", "AK6", "mari");

  // match berjalan kiri -> kanan di baris 24
  if (sprites["match"]) {
    const sp = sprites["match"];
    const cols24 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 36) % (cols24 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "match");
    }
  }

  // saiko berjalan kiri -> kanan di baris 26
  if (sprites["saiko"]) {
    const sp = sprites["saiko"];
    const cols26 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 42) % (cols26 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "saiko");
    }
  }

  // sanayama berjalan kiri -> kanan di baris 27
  if (sprites["sanayama"]) {
    const sp = sprites["sanayama"];
    const cols27 = Math.ceil((canvas.width || window.innerWidth) / STEP);
    const gx = ((tick * 0.25 + 48) % (cols27 + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const f = sp.frames[animKeys[tick % animKeys.length]]?.frame;
    if (f) {
      const targetH = CHAR_HEIGHT;
      const targetW = Math.round(targetH * (f.w / f.h));
      ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, gx * STEP + Math.round((STEP - targetW) / 2), 18 * STEP - targetH, targetW, targetH);
          drawBubble(gx, 17, "sanayama");
    }
  }

  // Model baru di baris 28 (B28..) jalan dari kiri ke kanan
  const colsNow = Math.ceil((canvas.width || window.innerWidth) / STEP);
  NEW_MODELS.forEach((mName, idx) => {
    const sp = sprites[mName];
    if (!sp) return;
    const gx = ((tick * 0.25 + idx * 4) % (colsNow + 2)) - 1;
    const keys = Object.keys(sp.frames);
    let animKeys = keys.filter(k => k.includes("walk_down_right")).sort();
    if (animKeys.length === 0) animKeys = keys.filter(k => k.includes("walk_right")).sort();
    if (animKeys.length === 0) animKeys = keys.filter(k => k.includes("idle_down_right")).sort();
    if (animKeys.length === 0) animKeys = [keys[0]];
    const frameKey = animKeys[tick % animKeys.length];
    const f = sp.frames[frameKey]?.frame;
    if (!f) return;
    const targetH = CHAR_HEIGHT;
    const targetW = Math.round(targetH * (f.w / f.h));
    ctx.drawImage(
      sp.sheet, f.x, f.y, f.w, f.h,
      gx * STEP + Math.round((STEP - targetW) / 2), 28 * STEP - targetH, targetW, targetH
    );
    ctx.save();
    ctx.font = "bold 9px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(17,16,16,0.8)";
    ctx.fillRect(gx * STEP - 4, 28 * STEP + 2, STEP + 8, 12);
    ctx.fillStyle = "#f3efe9";
    ctx.fillText(mName, gx * STEP + STEP / 2, 28 * STEP + 11);
    ctx.restore();
  });

  // Agent aktif 24 jam terakhir di kursi WORKSTATIONS tetap (atau masuk antrian D6:J12 jika sedang bertanya)
  const ASK_QUEUE_SLOTS = [
    "D6", "F6", "H6", "J6",
    "D9", "F9", "H9", "J9",
    "D12", "F12", "H12", "J12"
  ];
  let askQueueIdx = 0;
  activeAgents24h.forEach((c, idx) => {
    const isAsking = askingAgents.has(c.id) || ["tool_use", "reviewing"].includes(liveAgentStates[c.id]) || c.state?.runState === "RUN_STATE_WAITING_FOR_USER";
    const seatIdx = getAgentSeatIdx(c.id);
    if (!isAsking && seatIdx < 0) return;
    let targetRef = seatIdx >= 0 ? WORKSTATIONS[seatIdx].seat : "D6";
    if (isAsking) {
      targetRef = ASK_QUEUE_SLOTS[Math.min(askQueueIdx, ASK_QUEUE_SLOTS.length - 1)];
      askQueueIdx++;
    }
    const seatPos = parseCellRef(targetRef);
    if (!seatPos) return;
    const gx = seatPos.x;
    const gy = seatPos.y;
    const title = c.annotations?.title || c.state?.summary || "agent";
    const color = AGENT_COLORS[idx % AGENT_COLORS.length];
    const isRunning = c.state?.runState === "RUN_STATE_RUNNING";
    const modelName = getAgentModel(c.id);
    const sp = sprites[modelName];
    if (sp) {
      const prefix = modelName === "women" ? "woman" : modelName;
      const keys = Object.keys(sp.frames);
      const idleKeys = keys.filter(k => k.startsWith(`${prefix}_idle_`)).sort();
      let frameName = idleKeys.length > 0
        ? idleKeys[(Math.floor(tick / 6) + idx) % idleKeys.length]
        : keys[0];
      if (isRunning) {
        let activeKeys = keys.filter(k => k.startsWith(`${prefix}_front`) || k.startsWith(`${prefix}_walk_down`)).sort();
        if (activeKeys.length === 0) activeKeys = keys;
        frameName = activeKeys[tick % activeKeys.length];
      }
      const f = (sp.frames[frameName] || Object.values(sp.frames)[0]).frame;
      drawSpriteByHeight(sp.sheet, f, gx, gy);
    } else {
      drawCharacter(gx, gy, color);
    }
    const shortName = title.length > 7 ? title.slice(0, 6) + "…" : title;
    if (isAsking) {
      drawBubble(gx, gy, `${shortName}\nYes/no?`);
    } else {
      ctx.save();
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(17,16,16,0.8)";
      ctx.fillRect(gx * STEP - 4, (gy - 1) * STEP - 30, STEP + 8, 12);
      ctx.fillStyle = isRunning ? "#22c55e" : "#f3efe9";
      ctx.fillText(shortName, gx * STEP + STEP / 2, (gy - 1) * STEP - 21);
      ctx.restore();
    }
  });
}

floorSelect.addEventListener("change", () => {
  localStorage.setItem(STORAGE_KEY, floorSelect.value);
  render();
});
gridToggle.addEventListener("change", () => {
  localStorage.setItem(GRID_KEY, gridToggle.checked);
  render();
});

async function loadSpriteSheet(name) {
  try {
    const data = await (await fetch(`/assets/gba/build/${name}.json`)).json();
    const img = new Image();
    img.onload = () => {
      sprites[name] = { sheet: img, frames: data.frames };
      render();
    };
    img.src = `/assets/gba/build/${name}.png`;
  } catch (_) { }
}

async function init() {
  const res = await fetch("/assets/atlas.json");
  atlas = await res.json();
  atlasImg.onload = () => {
    atlasReady = true;
    render();
  };
  atlasImg.src = "/assets/atlas.png";
  loadSpriteSheet("kid");
  loadSpriteSheet("man");
  loadSpriteSheet("women");
  loadSpriteSheet("navi");
  loadSpriteSheet("anetta");
  loadSpriteSheet("chaud");
  loadSpriteSheet("cossak");
  loadSpriteSheet("famaous");
  loadSpriteSheet("haruka");
  loadSpriteSheet("mari");
  loadSpriteSheet("match");
  loadSpriteSheet("saiko");
  loadSpriteSheet("sanayama");
  NEW_MODELS.forEach(loadSpriteSheet);
}

document.getElementById("agentList").addEventListener("change", (e) => {
  if (e.target.classList.contains("agent-model-select")) {
    agentModelMap[e.target.dataset.agentId] = e.target.value;
    localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(agentModelMap));
    render();
  }
});

document.getElementById("agentList").addEventListener("click", (e) => {
  if (e.target.classList.contains("agent-ask-btn")) {
    const id = e.target.dataset.agentId;
    if (askingAgents.has(id)) askingAgents.delete(id);
    else askingAgents.add(id);
    localStorage.setItem(ASKING_AGENTS_KEY, JSON.stringify([...askingAgents]));
    renderAgentList(true);
    render();
  }
});

let lastAgentSig = "";
function renderAgentList(force = false) {
  const listEl = document.getElementById("agentList");
  const sig = activeAgents24h.map(c => `${c.id}:${c.state?.runState}:${getAgentModel(c.id)}:${askingAgents.has(c.id)}`).join("|");
  if (!force && sig === lastAgentSig) return;
  lastAgentSig = sig;

  if (activeAgents24h.length === 0) {
    listEl.innerHTML = `<span style="color:#8c857e;">Tidak ada agent aktif dalam 24 jam terakhir.</span>`;
    return;
  }
  listEl.innerHTML = activeAgents24h.map((c, idx) => {
    const title = c.annotations?.title || c.state?.summary || "(tanpa judul)";
    const isRunning = c.state?.runState === "RUN_STATE_RUNNING";
    const dot = isRunning ? "#22c55e" : "#78716c";
    const time = new Date(c.state.updateTime).toLocaleTimeString("id-ID");
    const color = AGENT_COLORS[idx % AGENT_COLORS.length];
    const model = getAgentModel(c.id);
    const opts = AGENT_MODEL_POOL.map(m => `<option value="${m}" ${m === model ? "selected" : ""}>${m}</option>`).join("");
    return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 8px;background:#181616;border-radius:6px;border:1px solid #2c2828;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
              <span style="width:8px;height:8px;border-radius:2px;background:${color};flex-shrink:0;"></span>
              <span style="color:#f3efe9;font-size:0.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</span>
            </div>
            <select data-agent-id="${c.id}" class="agent-model-select" style="background:#201d1d;color:#fbbf24;border:1px solid #332e29;border-radius:4px;font-size:0.7rem;padding:2px 4px;cursor:pointer;">
              ${opts}
            </select>
            <button data-agent-id="${c.id}" class="agent-ask-btn" title="Tandai sedang bertanya Yes/No" style="background:${askingAgents.has(c.id) ? "#d97706" : "#2c2828"};color:#fff;border:none;border-radius:4px;font-size:0.68rem;padding:2px 6px;cursor:pointer;">?</button>
            <span style="font-size:0.68rem;color:${dot};flex-shrink:0;">${isRunning ? "RUN" : time}</span>
          </div>
        `;
  }).join("");
}

async function fetchActiveAgents() {
  try {
    const [res, stateRes] = await Promise.all([
      fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageSize: 100, includeArchived: false })
      }),
      fetch("/api/agent-states").catch(() => null)
    ]);
    const data = await res.json();
    if (stateRes && stateRes.ok) {
      liveAgentStates = await stateRes.json();
    }
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    activeAgents24h = (data.conversations || [])
      .filter(c => c.state?.updateTime && new Date(c.state.updateTime).getTime() >= cutoff)
      .sort((a, b) => new Date(b.state.updateTime) - new Date(a.state.updateTime))
      .slice(0, WORKSTATIONS.length);

    // Bersihkan kursi dari agent yang sudah tidak aktif >24 jam
    const activeIds = new Set(activeAgents24h.map(c => c.id));
    let seatChanged = false;
    for (const id of Object.keys(agentSeatMap)) {
      if (!activeIds.has(id)) {
        delete agentSeatMap[id];
        seatChanged = true;
      }
    }
    if (seatChanged) localStorage.setItem(AGENT_SEATS_KEY, JSON.stringify(agentSeatMap));

    renderAgentList();
    render();
  } catch (e) {
    document.getElementById("agentList").innerHTML = `<span style="color:#ef4444;">Gagal memuat agent.</span>`;
  }
}

document.getElementById("raffleBtn").addEventListener("click", raffleAgentModels);

canvas.addEventListener("click", async (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
  const my = (e.clientY - rect.top) * (canvas.height / rect.height);
  const hit = deskHitboxes.find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  if (!hit) return;

  const box = document.getElementById("lastEntryBox");
  const contentEl = document.getElementById("lastEntryContent");
  box.style.display = "block";
  const title = hit.agent.annotations?.title || hit.agent.state?.summary || hit.agent.id;
  contentEl.textContent = `Memuat entri terakhir ${title}...`;

  try {
    const res = await fetch(`/api/last-entry?id=${encodeURIComponent(hit.agent.id)}`);
    const entry = await res.json();
    const raw = typeof entry.content === "string"
      ? entry.content
      : JSON.stringify(entry, null, 2);
    const text = raw
      .replace(/Created At:[^\n]*\n?/g, "")
      .replace(/Completed At:[^\n]*\n?/g, "")
      .replace(/Command exited with code \d+\.?\n?/g, "")
      .replace(/No output from the command\.?\n?/g, "")
      .trim();
    contentEl.textContent = `[${entry.type || "INFO"}] ${title}\n\n${text.slice(0, 500)}`;
  } catch (err) {
    contentEl.textContent = `Gagal memuat entri terakhir: ${err.message}`;
  }
});

window.addEventListener("resize", render);
initBlockedCells();
init();
fetchActiveAgents();
setInterval(fetchActiveAgents, 3000);
setInterval(() => {
  tick++;
  const cols = Math.ceil((canvas.width || window.innerWidth) / STEP);
  if (Date.now() >= kidHiddenUntil) {
    kidX += 0.25;
    if (kidX > cols) {
      kidHiddenUntil = Date.now() + 3000;
      kidX = 0;
    }
  }
  manX += 0.25;
  if (manX > cols) manX = 0;
  womenX += 0.25;
  if (womenX > cols) womenX = 0;
  naviX += naviDir * 0.25;
  if (naviX >= 46) { naviX = 46; naviDir = -1; }
  if (naviX <= 2) { naviX = 2; naviDir = 1; }
  render();
}, 240);

// Auto-reload saat index.html berubah
new EventSource("/api/reload").onmessage = (e) => {
  if (e.data === "reload") location.reload();
};
