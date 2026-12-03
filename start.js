const { spawn } = require("child_process");
const path = require("path");
const http = require("http");

const nodes = [
  { id: "BB1", name: "Coastal Blood Bank", port: 4101 },
  { id: "BB2", name: "City Blood Bank", port: 4102 },
  { id: "BB3", name: "Hillview Blood Bank", port: 4103 }
];

const children = nodes.map(n => {
  const child = spawn(process.execPath, [path.join(__dirname, "node-server.js")], {
    env: { ...process.env, NODE_ID: n.id, NODE_NAME: n.name, NODE_PORT: String(n.port), ALL_NODES: JSON.stringify(nodes) },
    stdio: "inherit"
  });
  child.on("exit", code => console.log(`${n.id} stopped (${code})`));
  return child;
});

const gateway = spawn(process.execPath, [path.join(__dirname, "gateway.js")], {
  env: { ...process.env, ALL_NODES: JSON.stringify(nodes) },
  stdio: "inherit"
});

function shutdown() {
  children.forEach(c => c.kill());
  gateway.kill();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
