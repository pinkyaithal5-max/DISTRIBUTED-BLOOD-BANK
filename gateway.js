const http = require("http");
const fs = require("fs");
const path = require("path");
const NODES = JSON.parse(process.env.ALL_NODES || "[]");
const PORT = 3000;
const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml" };

async function call(node, endpoint, method = "GET", data) {
  const r = await fetch(`http://localhost:${node.port}${endpoint}`, {
    method, headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined
  });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error || result.message || `Node returned ${r.status}`);
  return result;
}
function json(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise(resolve => { let s = ""; req.on("data", c => s += c); req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch { resolve({}); } }); });
}
async function status() {
  return Promise.all(NODES.map(async n => {
    try { const s = await call(n, "/state"); return { ...s, status: "Online" }; }
    catch { return { id: n.id, name: n.name, port: n.port, status: "Offline", online: false }; }
  }));
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" }); return res.end(); }
  try {
    if (url.pathname.startsWith("/api/")) {
      if (req.method === "GET" && url.pathname === "/api/dashboard") {
        const nodes = await status();
        return json(res, 200, { nodes, leader: nodes.filter(n => n.online).map(n => n.leader).find(Boolean) || "None", nameService: NODES.map(n => ({ name: n.name, id: n.id, address: `localhost:${n.port}` })) });
      }
      if (req.method === "GET" && url.pathname === "/api/inventory") {
        const nodes = await status();
        return json(res, 200, nodes.map(n => ({ id: n.id, name: n.name, status: n.status, inventory: n.inventory || {} })));
      }
      if (req.method === "POST" && url.pathname === "/api/request") {
        const b = await readBody(req);
        const source = NODES.find(n => n.id === b.node) || NODES[0];
        const txId = `TX-${Date.now()}`;
        const owner = txId;
        const lock = await call(source, "/lock/acquire", "POST", { owner });
        if (!lock.granted) throw new Error("Could not acquire distributed inventory lock");
        const participants = NODES.filter(n => n.id !== source.id);
        const votes = [];
        try {
          for (const n of [source, ...participants]) {
            try { votes.push({ node: n.id, ...(await call(n, "/tx/prepare", "POST", { txId, bloodGroup: b.bloodGroup, units: Number(b.units), action: "debit" })) }); }
            catch (e) { votes.push({ node: n.id, vote: "NO", reason: e.message }); }
          }
          const commit = votes.length === NODES.length && votes.every(v => v.vote === "YES");
          for (const n of NODES) {
            try { await call(n, commit ? "/tx/commit" : "/tx/abort", "POST", { txId }); } catch {}
          }
          if (!commit) throw new Error(`Transaction aborted. Votes: ${votes.map(v => `${v.node}=${v.vote}`).join(", ")}`);
          const fresh = await call(source, "/state");
          await Promise.all(NODES.filter(n => n.id !== source.id).map(n => call(n, "/replicate", "POST", { inventory: fresh.inventory, source: source.id }).catch(() => null)));
          return json(res, 200, { success: true, txId, votes, message: "Two-Phase Commit completed; inventory replicated to available nodes." });
        } finally { await call(source, "/lock/release", "POST", { owner }).catch(() => null); }
      }
      if (req.method === "POST" && url.pathname === "/api/election") {
        const alive = (await status()).filter(n => n.online);
        if (alive.length < Math.floor(NODES.length / 2) + 1) throw new Error("No majority quorum: at least 2 of 3 nodes must be online");
        const aliveIds = alive.map(n => n.id);
        const result = await call(alive[0], "/election", "POST", { aliveIds });
        await Promise.all(alive.map(n => call(n, "/election", "POST", { term: result.term, aliveIds }).catch(() => null)));
        return json(res, 200, { ...result, message: "Bully election run across reachable nodes. Highest node ID wins in this demo." });
      }
      if (req.method === "POST" && url.pathname === "/api/sync-clocks") {
        const results = await Promise.all(NODES.map(n => call(n, "/clock/sync", "POST", { targetOffsetMs: 0 }).catch(e => ({ node: n.id, error: e.message }))));
        return json(res, 200, { results });
      }
      const admin = url.pathname.match(/^\/api\/nodes\/(BB[123])\/(fail|recover|file)$/);
      if (admin) {
        const node = NODES.find(n => n.id === admin[1]);
        if (admin[2] === "file") return json(res, 200, await call(node, "/files"));
        return json(res, 200, await call(node, admin[2] === "fail" ? "/admin/fail" : "/admin/recover", "POST", {}));
      }
      return json(res, 404, { error: "API route not found" });
    }
    let pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
    const file = path.join(__dirname, "public", pathname);
    if (!file.startsWith(path.join(__dirname, "public"))) return json(res, 403, { error: "Forbidden" });
    fs.readFile(file, (err, data) => {
      if (err) return json(res, 404, { error: "File not found" });
      res.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" });
      res.end(data);
    });
  } catch (e) { json(res, 400, { error: e.message }); }
});
server.listen(PORT, () => console.log(`\nDistributed Blood Bank Network: http://localhost:${PORT}\n`));
