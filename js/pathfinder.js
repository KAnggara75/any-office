import { BLOCKED_WALLS, DOOR_OPENINGS, WORKSTATIONS, state } from "./config.js";

const cellCache = new Map();
const blockedCells = new Set();
const pathCache = new Map();

export function parseCellRef(ref) {
  const key = ref.trim().toUpperCase();
  if (cellCache.has(key)) return cellCache.get(key);
  const m = key.match(/^([A-Z]+)(\d+)$/);
  if (!m) {
    cellCache.set(key, null);
    return null;
  }
  let col = 0;
  for (let i = 0; i < m[1].length; i++) {
    col = col * 26 + (m[1].charCodeAt(i) - 64);
  }
  const pos = { x: col - 1, y: parseInt(m[2], 10) - 1 };
  cellCache.set(key, pos);
  return pos;
}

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

export function initBlockedCells() {
  blockedCells.clear();
  pathCache.clear();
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

const BLOCKED_HALF_X = [3.5, 11.5, 30.5, 40.4, 40.5];

export function isBlocked(gx, gy) {
  if (gy >= 11 && gy <= 15.5 && BLOCKED_HALF_X.some(bx => Math.abs(gx - bx) < 0.2)) {
    return true;
  }
  return blockedCells.has(`${Math.round(gx)},${Math.round(gy)}`);
}

export function findPath(startRef, endRef, maxCols = 55, maxRows = 36, seed = 0) {
  const s = typeof startRef === "string" ? parseCellRef(startRef) : startRef;
  const e = typeof endRef === "string" ? parseCellRef(endRef) : endRef;
  if (!s || !e) return [];

  const cacheKey = `${s.x},${s.y}->${e.x},${e.y}:${maxCols}x${maxRows}:${seed}`;
  if (pathCache.has(cacheKey)) return pathCache.get(cacheKey);

  const key = (x, y) => `${x},${y}`;
  const queue = [[s.x, s.y]];
  let head = 0;
  const parent = new Map([[key(s.x, s.y), null]]);
  const baseDirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  let rng = (seed * 9301 + 49297) % 233280;

  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    if (cx === e.x && cy === e.y) {
      const path = [];
      let cur = key(cx, cy);
      while (cur) {
        const [px, py] = cur.split(",").map(Number);
        path.unshift({ x: px, y: py });
        cur = parent.get(cur);
      }
      if (pathCache.size > 400) pathCache.clear();
      pathCache.set(cacheKey, path);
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
  pathCache.set(cacheKey, []);
  return [];
}

export function findNearbyHorizontalModel(selfName, gx, gy) {
  for (const [name, p] of Object.entries(state.walkerPosMap)) {
    if (name === selfName) continue;
    if (Math.abs(p.y - gy) <= 0.5 && Math.abs(p.x - gx) <= 2) return p;
  }
  return null;
}

export function isWalkerNearDoor(rangeExpr) {
  const [aRef, bRef] = rangeExpr.split(":");
  const a = parseCellRef(aRef);
  const b = parseCellRef(bRef || aRef);
  if (!a || !b) return false;
  const x0 = Math.min(a.x, b.x) - 0.5, x1 = Math.max(a.x, b.x) + 0.5;
  const y0 = Math.min(a.y, b.y) - 0.25, y1 = Math.max(a.y, b.y) + 0.25;
  return Object.entries(state.walkerPosMap).some(([name, p]) =>
    name !== "famaous" && name !== "anetta" &&
    p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1
  );
}
