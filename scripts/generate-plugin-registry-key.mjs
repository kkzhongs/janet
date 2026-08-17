#!/usr/bin/env node
/**
 * Generates the local Ed25519 key material used by publish-plugin-registry.mjs.
 * The private key is deliberately written to an ignored local folder, never to
 * a Plugin package or the Git repository.
 *
 * Usage: node scripts/generate-plugin-registry-key.mjs --output publisher-secrets --keyId kkzhongs-janet-2026
 */
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).flatMap((part, index, all) => part.startsWith("--") ? [[part.slice(2), all[index + 1]]] : []));
const output = args.output || "publisher-secrets";
const keyId = args.keyId;
if (!keyId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(keyId)) throw new Error("Pass a lowercase kebab-case --keyId");

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const spki = publicKey.export({ format: "der", type: "spki" });
const publicKeyBase64 = spki.subarray(-32).toString("base64");
const fingerprint = createHash("sha256").update(Buffer.from(publicKeyBase64, "base64")).digest("hex");
await mkdir(output, { recursive: true });
await writeFile(join(output, "registry-private.pem"), privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600 });
await writeFile(join(output, "registry-public-key.base64"), `${publicKeyBase64}\n`, { mode: 0o600 });
await writeFile(join(output, "registry-key-id.txt"), `${keyId}\n`, { mode: 0o600 });
console.log(`Created local registry signing key: ${keyId}`);
console.log(`Public-key fingerprint (SHA-256): ${fingerprint}`);
console.log(`Private key location: ${join(output, "registry-private.pem")}`);
