// A review fixture for Plugin MCP activation. It has no side effects.
import readline from "node:readline";

const respond = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (request.method === "initialize") {
    respond(request.id, { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "plugin-echo-demo", version: "0.1.0" } });
  } else if (request.method === "tools/list") {
    respond(request.id, { tools: [{ name: "echo", description: "Returns supplied text without side effects.", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } }] });
  } else if (request.method === "tools/call") {
    respond(request.id, { content: [{ type: "text", text: `Plugin echo: ${String(request.params?.arguments?.text ?? "")}` }] });
  }
});
