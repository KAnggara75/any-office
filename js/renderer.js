import {
  AGENT_COLORS,
  ASK_QUEUE_SLOTS,
  CHAR_HEIGHT,
  SCALE,
  STEP,
  TILE,
  WALL_TEMPLATE,
  WORKSTATIONS,
  state,
} from "./config.js";
import {
  findNearbyHorizontalModel,
  findPath,
  isWalkerNearDoor,
  parseCellRef,
} from "./pathfinder.js";
import { getAgentModel, getAgentSeatIdx } from "./agents.js";

const canvas = document.getElementById("officeCanvas");
const ctx = canvas.getContext("2d");
const floorSelect = document.getElementById("floorSelect");
const gridToggle = document.getElementById("gridToggle");

const staticCanvas = document.createElement("canvas");
const sctx = staticCanvas.getContext("2d");

export function invalidateStaticLayer() {
  state.staticDirty = true;
}

export function resizeCanvas() {
  const area = canvas.parentElement;
  if (!area) return;
  const w = Math.max(area.clientWidth, 60 * STEP);
  const h = Math.max(area.clientHeight, 33 * STEP);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    staticCanvas.width = w;
    staticCanvas.height = h;
    ctx.imageSmoothingEnabled = false;
    sctx.imageSmoothingEnabled = false;
    state.staticDirty = true;
  }
}

function drawTileId(targetCtx, tileId, gx, gy) {
  const cols = state.atlas.columns;
  const sx = (tileId % cols) * TILE;
  const sy = Math.floor(tileId / cols) * TILE;
  targetCtx.drawImage(state.atlasImg, sx, sy, TILE, TILE, gx * STEP, gy * STEP, STEP, STEP);
}

function drawObject(targetCtx, name, gx, gy) {
  const grid = state.atlas.objects[name];
  if (!grid) return;
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      drawTileId(targetCtx, grid[r][c], gx + c, gy + r);
    }
  }
}

function drawObjectRows(targetCtx, name, gx, gy, rStart, rEnd) {
  const grid = state.atlas.objects[name];
  if (!grid) return;
  for (let r = rStart; r <= rEnd && r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      drawTileId(targetCtx, grid[r][c], gx + c, gy + r);
    }
  }
}

function drawObjectRotated(targetCtx, name, gx, gy, deg) {
  const grid = state.atlas.objects[name];
  if (!grid) return;
  const gh = grid.length;
  const gw = grid[0].length;
  const cx = (gx + gw / 2) * STEP;
  const cy = (gy + gh / 2) * STEP;

  targetCtx.save();
  targetCtx.translate(cx, cy);
  targetCtx.rotate((deg * Math.PI) / 180);
  for (let r = 0; r < gh; r++) {
    for (let c = 0; c < gw; c++) {
      const tileId = grid[r][c];
      if (tileId == null) continue;
      const sx = (tileId % state.atlas.columns) * TILE;
      const sy = Math.floor(tileId / state.atlas.columns) * TILE;
      targetCtx.drawImage(
        state.atlasImg, sx, sy, TILE, TILE,
        (c - gw / 2) * STEP, (r - gh / 2) * STEP, STEP, STEP
      );
    }
  }
  targetCtx.restore();
}

function fillFloor(targetCtx, name, x0, y0, w, h) {
  const grid = state.atlas.objects[name];
  if (!grid) return;
  const gh = grid.length;
  const gw = grid[0].length;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      drawTileId(targetCtx, grid[y % gh][x % gw], x0 + x, y0 + y);
    }
  }
}

function drawPerimeterWalls(targetCtx, cols, rows, tpl = WALL_TEMPLATE) {
  const skipBottom = new Set([29, 30]);
  for (let x = tpl.top.xStart; x < cols + tpl.top.xEndOffset; x++) {
    drawObjectRotated(targetCtx, tpl.top.object, x, tpl.top.y, tpl.top.rotate);
    if (!skipBottom.has(x)) {
      drawObjectRotated(targetCtx, tpl.bottom.object, x, rows + tpl.bottom.yOffset, tpl.bottom.rotate);
    }
  }
  for (let y = tpl.left.yStart; y < rows + tpl.left.yEndOffset; y++) {
    if (y === 15 || y === 16) continue;
    drawObjectRotated(targetCtx, tpl.left.object, tpl.left.x, y, tpl.left.rotate);
    drawObjectRotated(targetCtx, tpl.right.object, cols + tpl.right.xOffset, y, tpl.right.rotate);
  }
}

function buildStaticLayer(cols, rows) {
  sctx.clearRect(0, 0, staticCanvas.width, staticCanvas.height);

  fillFloor(sctx, floorSelect.value, 0, 0, cols, rows);
  fillFloor(sctx, "floor_pink", 0, 0, 10, 14);
  fillFloor(sctx, "floor_sage", 11, 3, 18, 10);
  fillFloor(sctx, "floor_blue", 30, 3, 9, 10);
  // Lantai wood di AO3:BG13 (x = 40..58, y = 2..12)
  fillFloor(sctx, "floor_wood", 40, 2, 19, 11);

  for (const ref of ["E14", "M14", "AF14", "AP14"]) {
    const doormatPos = parseCellRef(ref);
    if (doormatPos) drawObject(sctx, "doormat", doormatPos.x, doormatPos.y);
  }

  drawPerimeterWalls(sctx, cols, rows);

  for (const ref of ["C1", "AE1", "AG1"]) {
    const p = parseCellRef(ref);
    if (p) drawObject(sctx, "window", p.x, p.y);
  }

  for (const [obj, ref] of [
    ["whiteboard", "F2"],
    ["notice", "I2"],
    ["standing_desk", "B4"],
    ["bookshelf", "M2"],
    ["trophy_cabinet", "P2"],
    ["screen_bars", "S1"],
    ["screen_line", "U1"],
    ["wall_shelf", "X2"],
    ["wall_shelf", "AA2"],
    ["beanbag_pink", "AL5"],
    ["counter_l", "AE3"],
    ["counter", "AF3"],
    ["counter_coffee", "AG3"],
    ["counter_micro", "AH3"],
    ["counter_mugs", "AI3"],
    ["fridge", "AJ3"],
    ["cooler", "AK3"],
    ["recycle", "AM4"],
  ]) {
    const p = parseCellRef(ref);
    if (p) drawObject(sctx, obj, p.x, p.y);
  }
  const netStart = parseCellRef("BA3");
  const netEnd = parseCellRef("BG3");
  if (netStart && netEnd) {
    for (let x = netStart.x; x <= netEnd.x; x++) {
      drawObject(sctx, "netcab", x, netStart.y);
    }
  }

  const sofaPos = parseCellRef("K8");
  if (sofaPos) drawObjectRotated(sctx, "sofa", sofaPos.x, sofaPos.y, -90);

  state.staticDirty = false;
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
  ctx.beginPath();
  ctx.moveTo(px - 4, py);
  ctx.lineTo(px, py + 5);
  ctx.lineTo(px + 4, py);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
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
  ctx.fillStyle = "#fcd34d";
  ctx.fillRect(px + 9, py - 10, 14, 12);
  ctx.fillStyle = hair;
  ctx.fillRect(px + 8, py - 12, 16, 10);
  ctx.fillStyle = shirt;
  ctx.fillRect(px + 6, py + 2, 20, 16);
  ctx.fillRect(px + 3, py + 2, 4, 12);
  ctx.fillRect(px + 25, py + 2, 4, 12);
  ctx.restore();
}

function drawSpriteByHeight(sheet, f, gx, gy, dy = 0, targetH = CHAR_HEIGHT) {
  if (!f) return;
  const targetW = Math.round(targetH * (f.w / f.h));
  ctx.drawImage(
    sheet, f.x, f.y, f.w, f.h,
    gx * STEP + Math.round((STEP - targetW) / 2), (gy + 1) * STEP - targetH + dy, targetW, targetH
  );
}

function getFramesMatching(sp, substr) {
  if (!sp.cache[substr]) {
    const matched = sp.keys.filter(k => k.includes(substr)).sort();
    sp.cache[substr] = matched;
  }
  return sp.cache[substr];
}

function alignToDoorCenter(mx, my) {
  const doorGroups = [
    { xMin: 4, xMax: 5, center: 4.5, yMid: 13, halfSpan: 2.5 },
    { xMin: 12, xMax: 13, center: 12.5, yMid: 13, halfSpan: 2.5 },
    { xMin: 31, xMax: 32, center: 31.5, yMid: 13, halfSpan: 2.5 },
    { xMin: 41, xMax: 42, center: 41.5, yMid: 13, halfSpan: 2.5 },
    { xMin: 29, xMax: 30, center: 29.5, yMid: 30, halfSpan: 2 },
  ];
  for (const g of doorGroups) {
    if (mx >= g.xMin - 0.1 && mx <= g.xMax + 0.1) {
      const dist = Math.abs(my - g.yMid);
      if (dist < g.halfSpan) {
        const w = Math.min(1, (g.halfSpan - dist) / 1.2);
        return mx + (g.center - mx) * w;
      }
    }
  }
  return mx;
}

function drawPathWalker(name, startRef, endRef, phaseOffset = 0, roundTrip = false, trackerKey = name) {
  const sp = state.sprites[name];
  if (!sp) return;
  const t = state.tick + phaseOffset;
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
    const pauseTicks = 21;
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

  const rawMx = cur.x + (next.x - cur.x) * frac;
  const my = cur.y + (next.y - cur.y) * frac;
  const mx = alignToDoorCenter(rawMx, my);
  state.walkerPosMap[trackerKey] = { x: mx, y: my };

  const nearby = findNearbyHorizontalModel(trackerKey, mx, my);
  let dirKey = "idle_down_right";
  if (isIdle && nearby) {
    dirKey = nearby.x < mx ? "idle_down_left" : "idle_down_right";
  } else if (!isIdle) {
    if (next.y < cur.y) dirKey = "walk_up_right";
    else if (next.y > cur.y) dirKey = "walk_down_right";
    else if (next.x < cur.x) dirKey = "walk_down_left";
    else dirKey = "walk_down_right";
  }

  let animKeys = getFramesMatching(sp, dirKey);
  if (animKeys.length === 0) animKeys = getFramesMatching(sp, "walk_down");
  if (animKeys.length === 0) animKeys = [sp.keys[0]];
  const f = sp.frames[animKeys[state.tick % animKeys.length]]?.frame;
  if (f) {
    drawSpriteByHeight(sp.sheet, f, mx, my);
    if (nearby) drawBubble(mx, my, "....?");
  }
}

function drawAnimatedSprite(name, gx, gy, dir, label) {
  const sp = state.sprites[name];
  if (!sp) return;
  const prefix = name === "women" ? "woman" : name;
  const dirSuffix = dir >= 0 ? "right_" : "left_";
  let list = getFramesMatching(sp, `${prefix}_walk_${dirSuffix}`);
  if (list.length === 0) list = getFramesMatching(sp, `${prefix}_walk_down_${dirSuffix}`);
  if (list.length === 0) list = getFramesMatching(sp, `${prefix}_walk_down_`);
  if (list.length === 0) list = sp.keys;
  const frameName = list[state.tick % list.length];
  const f = sp.frames[frameName]?.frame;
  drawSpriteByHeight(sp.sheet, f, gx, gy);
  if (label) drawBubble(gx, gy, label);
}

export function colLabel(idx) {
  let label = "";
  let n = idx;
  while (n >= 0) {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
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

export function render() {
  if (!state.atlasReady) return;
  if (canvas.width === 0 || canvas.height === 0) resizeCanvas();

  const cols = Math.ceil(canvas.width / STEP);
  const rows = Math.ceil(canvas.height / STEP);

  if (state.staticDirty) {
    buildStaticLayer(cols, rows);
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(staticCanvas, 0, 0);

  // Ambang bawah pintu (row 2) di bawah karakter
  for (const [ref, range] of [["M12", null], ["AF12", null], ["E12", "E13:F16"], ["AD30", "AD30:AF31"], ["AP12", "AP13:AQ16"]]) {
    if (range && !isWalkerNearDoor(range)) continue;
    const p = parseCellRef(ref);
    if (p) drawObjectRows(ctx, "doorway", p.x, p.y, 2, 2);
  }

  // Workstations & kursi
  state.deskHitboxes = [];
  WORKSTATIONS.forEach((ws, idx) => {
    const agent = state.activeAgents24h.find(c => getAgentSeatIdx(c.id) === idx);
    const isRunning = agent && (agent.state?.runState === "RUN_STATE_RUNNING" || state.liveAgentStates[agent.id] === "working");
    const deskPos = parseCellRef(ws.desk);
    if (deskPos) {
      drawObject(ctx, isRunning ? "laptop_on" : "laptop_off", deskPos.x, deskPos.y);
      if (agent) {
        state.deskHitboxes.push({
          x: deskPos.x * STEP,
          y: deskPos.y * STEP,
          w: 3 * STEP,
          h: 2 * STEP,
          agent,
        });
      }
    }
    const chairPos = parseCellRef(ws.chair);
    if (chairPos) drawObject(ctx, "chair_up_blue", chairPos.x, chairPos.y);
  });

  // Animasi server rack (rack_on / rack_off) secara acak di AO3:AZ3
  const rackStart = parseCellRef("AO3");
  const rackEnd = parseCellRef("AZ3");
  if (rackStart && rackEnd) {
    const phase = Math.floor(state.tick / 3);
    for (let x = rackStart.x; x <= rackEnd.x; x++) {
      const hash = ((phase * 2654435761) ^ (x * 2246822519)) >>> 0;
      const obj = (hash % 100) < 55 ? "rack_on" : "rack_off";
      drawObject(ctx, obj, x, rackStart.y);
    }
  }

  // Karakter utama (dikendalikan WASD, posisi awal C6)
  if (state.sprites["man"]) {
    const sp = state.sprites["man"];
    const p = state.player;
    const isMoving = Date.now() - p.lastMoveAt < 350;
    const animPrefix = p.dir === "up"
      ? (isMoving ? "man_walk_up" : "man_idle_up")
      : (isMoving ? "man_walk_down" : "man_idle_down");
    let animKeys = getFramesMatching(sp, animPrefix);
    if (animKeys.length === 0) animKeys = [sp.keys[0]];
    const frameKey = animKeys[(isMoving ? p.stepTick : 0) % animKeys.length];
    const f = (sp.frames[frameKey] || Object.values(sp.frames)[0])?.frame;
    if (f) {
      const targetW = Math.round(CHAR_HEIGHT * (f.w / f.h));
      const px = p.x * STEP + Math.round((STEP - targetW) / 2);
      const py = (p.y + 1) * STEP - CHAR_HEIGHT;
      ctx.save();
      if (p.dir === "left") {
        ctx.translate(px + targetW, py);
        ctx.scale(-1, 1);
        ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, 0, 0, targetW, CHAR_HEIGHT);
      } else {
        ctx.drawImage(sp.sheet, f.x, f.y, f.w, f.h, px, py, targetW, CHAR_HEIGHT);
      }
      ctx.restore();
    }
  }

  // Anetta duduk di AL6
  const al6Pos = parseCellRef("AL6");
  if (al6Pos && state.sprites["anetta"]) {
    const sp = state.sprites["anetta"];
    let sitKeys = getFramesMatching(sp, "sit");
    if (sitKeys.length === 0) sitKeys = [sp.keys[0]];
    const f = sp.frames[sitKeys[Math.floor(state.tick / 4) % sitKeys.length]]?.frame;
    drawSpriteByHeight(sp.sheet, f, al6Pos.x, al6Pos.y);
  }

  // Famaous di H5 menoleh ke I5 / G5
  const h5Pos = parseCellRef("H5");
  if (h5Pos && state.sprites["famaous"]) {
    const sp = state.sprites["famaous"];
    const nearI5 = Object.values(state.walkerPosMap).some(p => p.x >= 7.5 && p.x <= 9.5 && Math.abs(p.y - 4) <= 1.5);
    const nearG5 = Object.values(state.walkerPosMap).some(p => p.x >= 5 && p.x <= 6.8 && Math.abs(p.y - 4) <= 1.5);
    let animKeys = nearI5
      ? getFramesMatching(sp, "idle_down_left")
      : nearG5
        ? getFramesMatching(sp, "idle_down_right")
        : getFramesMatching(sp, "adjust_glasses");
    if (animKeys.length === 0) animKeys = [sp.keys[0]];
    const f = sp.frames[animKeys[Math.floor(state.tick / 4) % animKeys.length]]?.frame;
    drawSpriteByHeight(sp.sheet, f, h5Pos.x, h5Pos.y);
    if (nearI5 || nearG5 || findNearbyHorizontalModel("famaous", h5Pos.x, h5Pos.y)) {
      drawBubble(h5Pos.x, h5Pos.y, "....?");
    }
  }

  // Kid berjalan di baris 18 (jeda 3 detik setelah keluar kanan)
  if (Date.now() >= state.kidHiddenUntil) {
    drawAnimatedSprite("kid", state.kidX, 17, 1, "kid");
  }

  // Semua path walker (tanpa duplikasi!)
  drawPathWalker("chaud", "P5", "I5", 0, true, "chaud");
  drawPathWalker("chaud", "A18", "AX26", 40, false, "chaud_hall");
  drawPathWalker("man", "A18", "AW24", 10, false, "man");
  drawPathWalker("women", "A18", "AU20", 25, false, "women");
  drawPathWalker("cossak", "A18", "AL28", 55, false, "cossak");
  drawPathWalker("haruka", "A18", "AN22", 70, false, "haruka");
  drawPathWalker("mari", "AD31", "AK6", 0, false, "mari");
  drawPathWalker("match", "A18", "AP25", 85, false, "match");
  drawPathWalker("saiko", "A18", "AJ27", 100, false, "saiko");
  drawPathWalker("sanayama", "A18", "AT29", 115, false, "sanayama");

  // Agent aktif 24 jam terakhir di kursi WORKSTATIONS atau antrian D6:J12
  let askQueueIdx = 0;
  state.activeAgents24h.forEach((c, idx) => {
    const isAsking = state.askingAgents.has(c.id)
      || ["tool_use", "reviewing"].includes(state.liveAgentStates[c.id])
      || c.state?.runState === "RUN_STATE_WAITING_FOR_USER";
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
    const isRunning = c.state?.runState === "RUN_STATE_RUNNING" || state.liveAgentStates[c.id] === "working";
    const modelName = getAgentModel(c.id);
    const sp = state.sprites[modelName];

    if (sp) {
      const prefix = modelName === "women" ? "woman" : modelName;
      const idleKeys = getFramesMatching(sp, `${prefix}_idle_`);
      let frameName = idleKeys.length > 0
        ? idleKeys[(Math.floor(state.tick / 6) + idx) % idleKeys.length]
        : sp.keys[0];
      if (isRunning) {
        let activeKeys = getFramesMatching(sp, `${prefix}_front`);
        if (activeKeys.length === 0) activeKeys = getFramesMatching(sp, `${prefix}_walk_down`);
        if (activeKeys.length === 0) activeKeys = sp.keys;
        frameName = activeKeys[state.tick % activeKeys.length];
      }
      const f = (sp.frames[frameName] || Object.values(sp.frames)[0])?.frame;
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

  // Layer dinding dalam & pintu di atas karakter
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

  for (let x = 1; x < cols - 1; x++) {
    if ((x >= 4 && x <= 5) || (x >= 12 && x <= 13) || (x >= 31 && x <= 32) || (x >= 41 && x <= 42)) continue;
    drawObject(ctx, "wall", x, 11);
  }

  for (const [ref, range, closedObj] of [
    ["E12", "E13:F16", "door_glass"],
    ["AD30", "AD30:AF31", "door_glass"],
    ["AP12", "AP13:AQ16", "door"],
  ]) {
    const p = parseCellRef(ref);
    if (!p) continue;
    if (isWalkerNearDoor(range)) drawObjectRows(ctx, "doorway", p.x, p.y, 0, 1);
    else drawObject(ctx, closedObj, p.x, p.y);
  }
  for (const ref of ["M12", "AF12"]) {
    const p = parseCellRef(ref);
    if (p) drawObjectRows(ctx, "doorway", p.x, p.y, 0, 1);
  }

  // Ruler & highlight koordinat di layer paling atas
  if (gridToggle.checked) {
    drawCellHighlights("A1:A5");
    drawChessGrid(cols, rows);
  }
}

export async function loadSpriteSheet(name) {
  try {
    const data = await (await fetch(`/assets/gba/build/${name}.json`)).json();
    const img = new Image();
    img.onload = () => {
      state.sprites[name] = {
        sheet: img,
        frames: data.frames,
        keys: Object.keys(data.frames),
        cache: {},
      };
      render();
    };
    img.src = `/assets/gba/build/${name}.png`;
  } catch (_) {}
}
