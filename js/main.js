import { AGENT_MODEL_POOL, GRID_KEY, STEP, STORAGE_KEY, state } from "./config.js";
import { initBlockedCells } from "./pathfinder.js";
import { invalidateStaticLayer, loadSpriteSheet, render, resizeCanvas } from "./renderer.js";
import { bindAgentUI, fetchActiveAgents } from "./agents.js";

const canvas = document.getElementById("officeCanvas");
const floorSelect = document.getElementById("floorSelect");
const gridToggle = document.getElementById("gridToggle");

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

async function init() {
  initBlockedCells();
  resizeCanvas();
  bindAgentUI(canvas);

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
