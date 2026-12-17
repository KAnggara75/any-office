export const STORAGE_KEY = "any_office_floor";
export const GRID_KEY = "any_office_grid";
export const AGENT_MODELS_KEY = "any_office_agent_models";
export const AGENT_SEATS_KEY = "any_office_agent_seats";
export const ASKING_AGENTS_KEY = "any_office_asking_agents";

export const TILE = 16;
export const SCALE = 2;
export const STEP = TILE * SCALE; // 32px
export const CHAR_HEIGHT = Math.round(STEP * 2.5);

export const BLOCKED_WALLS = "A1:AX4;K0:K14;AD0:AD14;AN0:AN14;A13:AX16";
export const DOOR_OPENINGS = "E12:F16;M12:N16;AF12:AG16;AP12:AQ16;AD30:AE31";

export const WALL_TEMPLATE = {
  top: { object: "wall", y: 0, xStart: 0, xEndOffset: 0, rotate: 0 },
  bottom: { object: "wall", yOffset: -2, xStart: 0, xEndOffset: 0, rotate: 0 },
  left: { object: "wall", x: -1, yStart: 2, yEndOffset: -3, rotate: -90 },
  right: { object: "wall", xOffset: 0, yStart: 2, yEndOffset: -3, rotate: 90 },
};

export const WORKSTATIONS = [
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

export const ASK_QUEUE_SLOTS = [
  "D6", "F6", "H6", "J6",
  "D9", "F9", "H9", "J9",
  "D12", "F12", "H12", "J12",
];

export const AGENT_MODEL_POOL = [
  "navi", "man", "women", "anetta", "chaud", "cossak",
  "famaous", "haruka", "mari", "match", "saiko", "sanayama",
];

export const AGENT_COLORS = ["#3b82f6", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#eab308"];

export const state = {
  atlas: null,
  atlasImg: new Image(),
  atlasReady: false,
  staticDirty: true,
  sprites: {},
  tick: 0,
  kidX: 0,
  kidHiddenUntil: 0,
  activeAgents24h: [],
  liveAgentStates: {},
  deskHitboxes: [],
  agentModelMap: {},
  agentSeatMap: {},
  askingAgents: new Set(),
  walkerPosMap: {
    famaous: { x: 7, y: 4 },
    anetta: { x: 37, y: 5 },
    player: { x: 2, y: 5 },
  },
  player: {
    x: 2,
    y: 5,
    dir: "up",
    stepTick: 0,
    lastMoveAt: 0,
  },
};

try {
  state.agentModelMap = JSON.parse(localStorage.getItem(AGENT_MODELS_KEY) || "{}");
  state.agentSeatMap = JSON.parse(localStorage.getItem(AGENT_SEATS_KEY) || "{}");
  state.askingAgents = new Set(JSON.parse(localStorage.getItem(ASKING_AGENTS_KEY) || "[]"));
} catch (_) {}
