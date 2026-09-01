#!/usr/bin/env node
/**
 * Offline release-artifact smoke test for Janet's signed Plugin registry.
 * It verifies the checked-in registry signature, every declared file hash and
 * byte count, and every Plugin author signature using the same canonical JSON
 * payload shape verified by the Rust host.
 *
 * Usage: node scripts/smoke-plugin-registry.mjs [--registry plugin-registry/janet-plugin-registry.json]
 */
import { createHash, verify } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).flatMap((part, index, all) => part.startsWith("--") ? [[part.slice(2), all[index + 1]]] : []));
const registryPath = resolve(args.registry || "plugin-registry/janet-plugin-registry.json");
const canonical = (value) => Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : value && typeof value === "object" ? `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}` : JSON.stringify(value);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const ed25519PublicKey = (base64) => ({
  key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(base64, "base64")]),
  format: "der",
  type: "spki",
});
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const raw = await readFile(registryPath, "utf8");
const registry = JSON.parse(raw);
assert(registry.schema === "janet-plugin-registry-v1", "Unexpected registry schema");
assert(registry.signature?.algorithm === "ed25519", "Registry must use ed25519");
const unsignedRegistry = structuredClone(registry);
delete unsignedRegistry.signature;
assert(verify(null, Buffer.from(canonical(unsignedRegistry)), ed25519PublicKey(registry.signature.publicKey), Buffer.from(registry.signature.value, "base64")), "Registry signature verification failed");

const releasesRoot = join(dirname(registryPath), "releases");
for (const release of registry.plugins) {
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(release.id), `Invalid Plugin id: ${release.id}`);
  assert(typeof release.version === "string" && release.version.length > 0, `Invalid version for ${release.id}`);
  const releaseRoot = join(releasesRoot, release.id, release.version);
  const files = new Map();
  for (const file of release.files) {
    assert(typeof file.path === "string" && !file.path.startsWith("/") && !file.path.split("/").some((part) => !part || part === "." || part === ".."), `Unsafe path in ${release.id}@${release.version}`);
    const bytes = await readFile(join(releaseRoot, ...file.path.split("/")));
    assert(bytes.byteLength === file.bytes, `Byte count mismatch: ${release.id}@${release.version}/${file.path}`);
    assert(sha256(bytes) === file.sha256, `SHA-256 mismatch: ${release.id}@${release.version}/${file.path}`);
    files.set(file.path, bytes);
  }
  const manifestPath = ".codex-plugin/plugin.json";
  const manifestBytes = files.get(manifestPath);
  assert(manifestBytes, `Missing manifest: ${release.id}@${release.version}`);
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  assert(manifest.name === release.id && manifest.version === release.version, `Manifest identity mismatch: ${release.id}@${release.version}`);
  const signature = manifest.signature;
  assert(signature?.algorithm === "ed25519" && signature.keyId && signature.publicKey && signature.value, `Missing author signature: ${release.id}@${release.version}`);
  delete manifest.signature;
  const signedFiles = [...files.entries()]
    .filter(([path]) => path !== manifestPath)
    .map(([path, bytes]) => ({ path, sha256: sha256(bytes) }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const payload = canonical({ schema: "janet-plugin-signature-v1", manifestPath, manifest, files: signedFiles });
  assert(verify(null, Buffer.from(payload), ed25519PublicKey(signature.publicKey), Buffer.from(signature.value, "base64")), `Author signature verification failed: ${release.id}@${release.version}`);
  console.log(`PASS: ${release.id}@${release.version} (${release.files.length} files, hashes and author signature verified)`);
}
console.log(`PASS: Registry signature verified for ${registry.plugins.length} release(s): ${registryPath}`);
