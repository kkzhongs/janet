#!/usr/bin/env node
/**
 * Sign a Janet Plugin package exactly as src-tauri verifies it.
 *
 * Usage:
 *   node scripts/sign-plugin-package.mjs --package plugin-registry/releases/my-plugin/1.0.0 --privateKey publisher-secrets/plugin-author/plugin-author-private.pem --publicKey publisher-secrets/plugin-author/plugin-author-public-key.base64 --keyId my-plugin-author-2026
 */
import { createHash, sign, verify } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).flatMap((part, index, all) => part.startsWith("--") ? [[part.slice(2), all[index + 1]]] : []));
for (const key of ["package", "privateKey", "publicKey", "keyId"]) if (!args[key]) throw new Error(`Missing --${key}`);
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(args.keyId)) throw new Error("--keyId must be lowercase kebab-case");
const normalize = (value) => value.replaceAll(sep, "/");
const canonical = (value) => Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}` : JSON.stringify(value);
async function files(root, current = root) {
  const entries = await readdir(current, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => entry.isDirectory() ? files(root, join(current, entry.name)) : [join(current, entry.name)]))).flat();
}

const packageRoot = args.package;
const manifestPath = ".codex-plugin/plugin.json";
const manifestFile = join(packageRoot, ".codex-plugin", "plugin.json");
const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
delete manifest.signature;
const packageFiles = await files(packageRoot);
const signedFiles = await Promise.all(packageFiles
  .map((file) => normalize(relative(packageRoot, file)))
  .filter((path) => path !== manifestPath)
  .sort()
  .map(async (path) => ({ path, sha256: createHash("sha256").update(await readFile(join(packageRoot, path.replaceAll("/", sep)))).digest("hex") })));
const payload = canonical({ schema: "janet-plugin-signature-v1", manifestPath, manifest, files: signedFiles });
const privateKey = await readFile(args.privateKey, "utf8");
const publicKey = (await readFile(args.publicKey, "utf8")).trim();
const value = sign(null, Buffer.from(payload), privateKey).toString("base64");
if (!verify(null, Buffer.from(payload), { key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(publicKey, "base64")]), format: "der", type: "spki" }, Buffer.from(value, "base64"))) throw new Error("Self-verification failed");
manifest.signature = { algorithm: "ed25519", keyId: args.keyId, publicKey, value };
await writeFile(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Signed ${manifest.name}@${manifest.version} with ${args.keyId}`);
