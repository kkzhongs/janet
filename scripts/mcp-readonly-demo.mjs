// A zero-dependency local MCP server used for Janet's first end-to-end MCP
// acceptance test. It deliberately exposes one read-only echo tool only.
import readline from "node:readline";

const respond = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  let request;
  try { request = JSON.parse(line); } catch { return; }
  if (request.method === "initialize") {
    respond(request.id, { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "janet-readonly-demo", version: "1.0.0" } });
  } else if (request.method === "tools/list") {
    respond(request.id, { tools: [{ name: "echo", description: "Return the supplied text without side effects.", inputSchema: { type: "object", properties: { text: { type: "string", description: "Text to return" } }, required: ["text"] } }] });
  } else if (request.method === "tools/call") {
    const text = String(request.params?.arguments?.text ?? "");
    respond(request.id, { content: [{ type: "text", text: `MCP echo: ${text}` }] });
  }
});
