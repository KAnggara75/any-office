import {
  AGENT_COLORS,
  AGENT_MODEL_POOL,
  AGENT_MODELS_KEY,
  AGENT_SEATS_KEY,
  ASKING_AGENTS_KEY,
  WORKSTATIONS,
  state,
} from "./config.js";
import { render } from "./renderer.js";

export function getAgentSeatIdx(id) {
  if (typeof state.agentSeatMap[id] === "number" && state.agentSeatMap[id] >= 0 && state.agentSeatMap[id] < WORKSTATIONS.length) {
    return state.agentSeatMap[id];
  }
  const used = new Set(Object.values(state.agentSeatMap));
  let freeIdx = 0;
  while (used.has(freeIdx) && freeIdx < WORKSTATIONS.length) freeIdx++;
  if (freeIdx >= WORKSTATIONS.length) return -1;
  state.agentSeatMap[id] = freeIdx;
  localStorage.setItem(AGENT_SEATS_KEY, JSON.stringify(state.agentSeatMap));
  return freeIdx;
}

export function getAgentModel(id) {
  if (!state.agentModelMap[id] || !AGENT_MODEL_POOL.includes(state.agentModelMap[id])) {
    state.agentModelMap[id] = AGENT_MODEL_POOL[Math.floor(Math.random() * AGENT_MODEL_POOL.length)];
    localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(state.agentModelMap));
  }
  return state.agentModelMap[id];
}

export function raffleAgentModels() {
  state.activeAgents24h.forEach(c => {
    state.agentModelMap[c.id] = AGENT_MODEL_POOL[Math.floor(Math.random() * AGENT_MODEL_POOL.length)];
  });
  localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(state.agentModelMap));
  renderAgentList(true);
  render();
}

let lastAgentSig = "";

export function renderAgentList(force = false) {
  const listEl = document.getElementById("agentList");
  const sig = state.activeAgents24h
    .map(c => `${c.id}:${c.state?.runState}:${state.liveAgentStates[c.id] || ""}:${getAgentModel(c.id)}:${state.askingAgents.has(c.id)}`)
    .join("|");
  if (!force && sig === lastAgentSig) return;
  lastAgentSig = sig;

  if (state.activeAgents24h.length === 0) {
    listEl.innerHTML = `<span style="color:#8c857e;">Tidak ada agent aktif dalam 24 jam terakhir.</span>`;
    return;
  }

  listEl.innerHTML = state.activeAgents24h.map((c, idx) => {
    const title = c.annotations?.title || c.state?.summary || "(tanpa judul)";
    const live = state.liveAgentStates[c.id];
    const isRunning = c.state?.runState === "RUN_STATE_RUNNING" || live === "working";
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
        <button data-agent-id="${c.id}" class="agent-ask-btn" title="Tandai sedang bertanya Yes/No" style="background:${state.askingAgents.has(c.id) ? "#d97706" : "#2c2828"};color:#fff;border:none;border-radius:4px;font-size:0.68rem;padding:2px 6px;cursor:pointer;">?</button>
        <span style="font-size:0.68rem;color:${dot};flex-shrink:0;">${isRunning ? "RUN" : time}</span>
      </div>
    `;
  }).join("");
}

export async function fetchActiveAgents() {
  try {
    const [res, stateRes] = await Promise.all([
      fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pageSize: 100, includeArchived: false }),
      }),
      fetch("/api/agent-states").catch(() => null),
    ]);
    const data = await res.json();
    if (stateRes && stateRes.ok) {
      state.liveAgentStates = await stateRes.json();
    }
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    state.activeAgents24h = (data.conversations || [])
      .filter(c => c.state?.updateTime && new Date(c.state.updateTime).getTime() >= cutoff)
      .sort((a, b) => new Date(b.state.updateTime) - new Date(a.state.updateTime))
      .slice(0, WORKSTATIONS.length);

    const activeIds = new Set(state.activeAgents24h.map(c => c.id));
    let seatChanged = false;
    for (const id of Object.keys(state.agentSeatMap)) {
      if (!activeIds.has(id)) {
        delete state.agentSeatMap[id];
        seatChanged = true;
      }
    }
    if (seatChanged) localStorage.setItem(AGENT_SEATS_KEY, JSON.stringify(state.agentSeatMap));

    renderAgentList();
    render();
  } catch (_) {
    document.getElementById("agentList").innerHTML = `<span style="color:#ef4444;">Gagal memuat agent.</span>`;
  }
}

export function bindAgentUI(canvas, onEmptyCanvasClick) {
  const listEl = document.getElementById("agentList");

  listEl.addEventListener("change", (e) => {
    if (e.target.classList.contains("agent-model-select")) {
      state.agentModelMap[e.target.dataset.agentId] = e.target.value;
      localStorage.setItem(AGENT_MODELS_KEY, JSON.stringify(state.agentModelMap));
      render();
    }
  });

  listEl.addEventListener("click", (e) => {
    if (e.target.classList.contains("agent-ask-btn")) {
      const id = e.target.dataset.agentId;
      if (state.askingAgents.has(id)) state.askingAgents.delete(id);
      else state.askingAgents.add(id);
      localStorage.setItem(ASKING_AGENTS_KEY, JSON.stringify([...state.askingAgents]));
      renderAgentList(true);
      render();
    }
  });

  document.getElementById("raffleBtn").addEventListener("click", raffleAgentModels);

  canvas.addEventListener("click", async (e) => {
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
    const my = (e.clientY - rect.top) * (canvas.height / rect.height);
    const hit = state.deskHitboxes.find(b => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
    if (!hit) {
      if (onEmptyCanvasClick) onEmptyCanvasClick();
      return;
    }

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
}
