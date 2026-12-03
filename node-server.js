const http = require("http");
const fs = require("fs");
const path = require("path");

const ID = process.env.NODE_ID;
const NAME = process.env.NODE_NAME;
const PORT = Number(process.env.NODE_PORT);
const NODES = JSON.parse(process.env.ALL_NODES || "[]");
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const stateFile = path.join(dataDir, `${ID}.json`);

const initial = {
  id: ID, name: NAME, online: true, logicalClock: 0, clockOffsetMs: Math.floor(Math.random() * 1800) - 900,
  inventory: { "A+": 8, "A-": 3, "B+": 7, "B-": 2, "AB+": 4, "AB-": 1, "O+": 10, "O-": 3 },
  prepared: {}, lock: null, leader: "BB3", term: 1, updatedAt: new Date().toISOString(), events: []
};
let state;
try { state = JSON.parse(fs.readFileSync(stateFile, "utf8")); }
catch { state = initial; persist(); }

function persist() {
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}
function tick() { state.logicalClock += 1; persist(); return state.logicalClock; }
function send(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" });
  res.end(JSON.stringify(data));
}
function body(req) {
  return new Promise(resolve => {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); } });
  });
}
function record(message) {
  state.events.unshift({ time: new Date(Date.now() + state.clockOffsetMs).toISOString(), message, logicalClock: state.logicalClock });
  state.events = state.events.slice(0, 30);
  persist();
}
const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 200, {});
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === "/health") return send(res, 200, { id: ID, name: NAME, online: state.online, port: PORT });
  if (!state.online && url.pathname !== "/admin/recover") return send(res, 503, { error: `${ID} is unavailable` });

  if (req.method === "GET" && url.pathname === "/state") {
    tick();
    return send(res, 200, { ...state, port: PORT, physicalTime: new Date(Date.now() + state.clockOffsetMs).toISOString() });
  }
  if (req.method === "GET" && url.pathname === "/files") {
    tick();
    return send(res, 200, { file: `${ID}.json`, contents: state, service: "Distributed file service" });
  }
  if (req.method === "POST" && url.pathname === "/rpc/inventory") {
    const b = await body(req); tick();
    return send(res, 200, { rpc: "getInventory()", node: ID, inventory: state.inventory, requestId: b.requestId || "local", logicalClock: state.logicalClock });
  }
  if (req.method === "POST" && url.pathname === "/lock/acquire") {
    const b = await body(req); tick();
    if (state.lock && state.lock.expiresAt > Date.now() && state.lock.owner !== b.owner)
      return send(res, 409, { granted: false, lock: state.lock, message: "Resource is locked by another request" });
    state.lock = { owner: b.owner, expiresAt: Date.now() + 12000 };
    record(`Distributed mutex acquired by ${b.owner}`);
    return send(res, 200, { granted: true, lock: state.lock });
  }
  if (req.method === "POST" && url.pathname === "/lock/release") {
    const b = await body(req); tick();
    if (state.lock && state.lock.owner === b.owner) state.lock = null;
    record(`Distributed mutex released by ${b.owner}`);
    return send(res, 200, { released: true });
  }
  if (req.method === "POST" && url.pathname === "/tx/prepare") {
    const b = await body(req); tick();
    if (state.prepared[b.txId]) return send(res, 200, { vote: "YES", duplicate: true });
    if ((state.inventory[b.bloodGroup] || 0) < b.units) return send(res, 200, { vote: "NO", reason: "Insufficient inventory" });
    state.prepared[b.txId] = { bloodGroup: b.bloodGroup, units: b.units, action: b.action || "debit" };
    record(`2PC PREPARE ${b.txId}: voted YES`);
    return send(res, 200, { vote: "YES", node: ID, txId: b.txId });
  }
  if (req.method === "POST" && url.pathname === "/tx/commit") {
    const b = await body(req); tick();
    const p = state.prepared[b.txId];
    if (p) {
      state.inventory[p.bloodGroup] = (state.inventory[p.bloodGroup] || 0) - p.units;
      delete state.prepared[b.txId];
      record(`2PC COMMIT ${b.txId}: ${p.units} ${p.bloodGroup} units deducted`);
    }
    persist();
    return send(res, 200, { committed: true, inventory: state.inventory });
  }
  if (req.method === "POST" && url.pathname === "/tx/abort") {
    const b = await body(req); tick(); delete state.prepared[b.txId];
    record(`2PC ABORT ${b.txId}`);
    return send(res, 200, { aborted: true });
  }
  if (req.method === "POST" && url.pathname === "/replicate") {
    const b = await body(req); tick();
    state.inventory = { ...b.inventory };
    record(`Inventory replicated from ${b.source || "coordinator"}`);
    return send(res, 200, { replicated: true, node: ID });
  }
  if (req.method === "POST" && url.pathname === "/clock/sync") {
    const b = await body(req); tick();
    const before = state.clockOffsetMs;
    state.clockOffsetMs = Math.round((state.clockOffsetMs + Number(b.targetOffsetMs || 0)) / 2);
    record(`Physical clock synchronized; offset ${before}ms -> ${state.clockOffsetMs}ms`);
    return send(res, 200, { before, after: state.clockOffsetMs, physicalTime: new Date(Date.now() + state.clockOffsetMs).toISOString() });
  }
  if (req.method === "POST" && url.pathname === "/election") {
    const b = await body(req); tick();
    const aliveIds = Array.isArray(b.aliveIds) ? b.aliveIds : NODES.map(n => n.id);
    const winner = aliveIds.slice().sort().at(-1) || ID;
    state.leader = winner; state.term = Math.max(state.term + 1, Number(b.term || 0) + 1);
    record(`Bully election completed; leader is ${winner}`);
    return send(res, 200, { algorithm: "Bully election", leader: winner, term: state.term, voters: aliveIds });
  }
  if (req.method === "POST" && url.pathname === "/admin/fail") {
    state.online = false; record("Node marked unavailable for failure simulation");
    return send(res, 200, { online: false });
  }
  if (req.method === "POST" && url.pathname === "/admin/recover") {
    state.online = true;
    try {
      const saved = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      state.inventory = saved.inventory || state.inventory;
      state.logicalClock = Math.max(state.logicalClock, saved.logicalClock || 0);
    } catch {}
    record("Node recovered from persistent state file");
    return send(res, 200, { online: true, recovered: true, inventory: state.inventory });
  }
  send(res, 404, { error: "Unknown node endpoint" });
});
server.listen(PORT, () => console.log(`${ID} (${NAME}) listening on http://localhost:${PORT}`));
