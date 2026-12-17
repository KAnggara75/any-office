import { AGENT_MODEL_POOL, GRID_KEY, STEP, STORAGE_KEY, state } from "./config.js";
import { initBlockedCells, isBlocked } from "./pathfinder.js";
import { colLabel, invalidateStaticLayer, loadSpriteSheet, render, resizeCanvas } from "./renderer.js";
import { bindAgentUI, fetchActiveAgents } from "./agents.js";

const canvas = document.getElementById("officeCanvas");
const floorSelect = document.getElementById("floorSelect");
const gridToggle = document.getElementById("gridToggle");
const sidePanel = document.getElementById("sidePanel");
const hidePanelBtn = document.getElementById("hidePanelBtn");
const showPanelBtn = document.getElementById("showPanelBtn");
const PANEL_HIDDEN_KEY = "any_office_panel_hidden";

function setPanelHidden(hidden) {
  sidePanel.classList.toggle("hidden", hidden);
  showPanelBtn.classList.toggle("visible", hidden);
  localStorage.setItem(PANEL_HIDDEN_KEY, String(hidden));
  resizeCanvas();
  render();
}

if (localStorage.getItem(PANEL_HIDDEN_KEY) === "true") {
  sidePanel.classList.add("hidden");
  showPanelBtn.classList.add("visible");
}

hidePanelBtn.addEventListener("click", () => setPanelHidden(true));
showPanelBtn.addEventListener("click", () => setPanelHidden(false));

const savedFloor = localStorage.getItem(STORAGE_KEY);
if (savedFloor && [...floorSelect.options].some(o => o.value === savedFloor)) {
  floorSelect.value = savedFloor;
}
const savedGrid = localStorage.getItem(GRID_KEY);
if (savedGrid !== null) {
  gridToggle.checked = savedGrid === "true";
}

floorSelect.addEventListener("change", () => {
  localStorage.setItem(STORAGE_KEY, floorSelect.value);
  invalidateStaticLayer();
  render();
});

gridToggle.addEventListener("change", () => {
  localStorage.setItem(GRID_KEY, gridToggle.checked);
  render();
});

window.addEventListener("resize", () => {
  resizeCanvas();
  render();
});

window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

  const key = e.key.toLowerCase();
  const moves = {
    w: [0, -0.5, "up"],
    s: [0, 0.5, "down"],
    a: [-0.5, 0, "left"],
    d: [0.5, 0, "right"],
    i: [0, -0.5, "up"],
    k: [0, 0.5, "down"],
    j: [-0.5, 0, "left"],
    l: [0.5, 0, "right"],
  };
  const m = moves[key];
  if (!m) return;
  e.preventDefault();

  const [dx, dy, dir] = m;
  const cols = Math.ceil((canvas.width || window.innerWidth) / STEP);
  const rows = Math.ceil((canvas.height || window.innerHeight) / STEP);
  const nx = Math.max(1, Math.min(cols - 2, state.player.x + dx));
  const ny = Math.max(2, Math.min(rows - 3, state.player.y + dy));

  state.player.dir = dir;
  if (!isBlocked(nx, ny)) {
    state.player.x = nx;
    state.player.y = ny;
    state.walkerPosMap.player = { x: nx, y: ny };
    const cell = `${colLabel(Math.round(nx))}${Math.round(ny) + 1}`;
    console.log(`[player] ${cell} (x=${nx}, y=${ny}, dir=${dir})`);
  } else {
    const blockedCell = `${colLabel(Math.round(nx))}${Math.round(ny) + 1}`;
    console.log(`[player] blocked at ${blockedCell} (x=${nx}, y=${ny})`);
  }
  state.player.stepTick++;
  state.player.lastMoveAt = Date.now();
  render();
});

async function init() {
  initBlockedCells();
  resizeCanvas();
  bindAgentUI(canvas, () => setPanelHidden(true));

  const res = await fetch("/assets/atlas.json");
  state.atlas = await res.json();
  state.atlasImg.onload = () => {
    state.atlasReady = true;
    invalidateStaticLayer();
    render();
  };
  state.atlasImg.src = "/assets/atlas.png";

  for (const name of [...AGENT_MODEL_POOL, "kid"]) {
    loadSpriteSheet(name);
  }

  fetchActiveAgents();
  setInterval(fetchActiveAgents, 3000);
  setInterval(() => {
    state.tick++;
    const cols = Math.ceil((canvas.width || window.innerWidth) / STEP);
    if (Date.now() >= state.kidHiddenUntil) {
      state.kidX += 0.25;
      if (state.kidX > cols) {
        state.kidHiddenUntil = Date.now() + 3000;
        state.kidX = 0;
      }
    }
    render();
  }, 240);

  new EventSource("/api/reload").onmessage = (e) => {
    if (e.data === "reload") location.reload();
  };
}

init();
