#!/usr/bin/env node
/**
 * Build a signed Janet remote-plugin registry from immutable release folders.
 * Usage (PowerShell):
 *   $env:JANET_REGISTRY_PRIVATE_KEY_PEM = Get-Content .\publisher-private.pem -Raw
 *   node scripts/publish-plugin-registry.mjs --sourceId acme-plugins --name "Acme Plugins" --baseUrl https://example.com/plugins --input .\releases --output .\public\janet-plugin-registry.json
 *
 * Release layout: <input>/<plugin-id>/<version>/**
 * Every file is listed separately so Janet can hash-check it before review.
 */
import { createHash, sign } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).flatMap((part, index, all) => part.startsWith("--") ? [[part.slice(2), all[index + 1]]] : []));
for (const key of ["sourceId", "name", "baseUrl", "input", "output"]) if (!args[key]) throw new Error(`Missing --${key}`);
if (!/^https:\/\//.test(args.baseUrl)) throw new Error("--baseUrl must be HTTPS");
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.sourceId)) throw new Error("--sourceId must be lowercase kebab-case");
const privateKey = process.env.JANET_REGISTRY_PRIVATE_KEY_PEM;
const publicKey = process.env.JANET_REGISTRY_PUBLIC_KEY_BASE64;
const keyId = process.env.JANET_REGISTRY_KEY_ID;
if (!privateKey || !publicKey || !keyId) throw new Error("Set JANET_REGISTRY_PRIVATE_KEY_PEM, JANET_REGISTRY_PUBLIC_KEY_BASE64 and JANET_REGISTRY_KEY_ID");
const normalize = (value) => value.replaceAll(sep, "/");
const canonical = (value) => Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}` : JSON.stringify(value);
async function files(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true });
  return (await Promise.all(entries.map(async (entry) => entry.isDirectory() ? files(root, join(current, entry.name)) : [join(current, entry.name)]))).flat();
}
const plugins = [];
for (const pluginId of await readdir(args.input)) {
  const pluginRoot = join(args.input, pluginId);
  for (const version of await readdir(pluginRoot)) {
    const releaseRoot = join(pluginRoot, version);
    const releaseFiles = await files(releaseRoot);
    plugins.push({ id: pluginId, version, files: await Promise.all(releaseFiles.map(async (file) => {
      const bytes = await readFile(file); const path = normalize(relative(releaseRoot, file));
      return { path, url: `${args.baseUrl.replace(/\/$/, "")}/${encodeURIComponent(pluginId)}/${encodeURIComponent(version)}/${path.split("/").map(encodeURIComponent).join("/")}`, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
    })) });
  }
}
const registry = { schema: "janet-plugin-registry-v1", sourceId: args.sourceId, name: args.name, updatedAt: new Date().toISOString(), plugins, signature: { algorithm: "ed25519", keyId, publicKey, value: "" } };
const unsigned = structuredClone(registry); delete unsigned.signature;
registry.signature.value = sign(null, Buffer.from(canonical(unsigned)), privateKey).toString("base64");
await mkdir(dirname(args.output), { recursive: true });
await writeFile(args.output, `${JSON.stringify(registry, null, 2)}\n`);
console.log(`Published ${plugins.length} plugin release(s) to ${args.output}`);
