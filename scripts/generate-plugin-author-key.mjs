#!/usr/bin/env node
/**
 * Generate an Ed25519 Plugin author key for signing release packages.
 * The output directory must remain ignored by Git.
 *
 * Usage:
 *   node scripts/generate-plugin-author-key.mjs --output publisher-secrets/plugin-author --keyId kkzhongs-plugin-2026
 */
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const args = Object.fromEntries(process.argv.slice(2).flatMap((part, index, all) => part.startsWith("--") ? [[part.slice(2), all[index + 1]]] : []));
const output = args.output;
const keyId = args.keyId;
if (!output) throw new Error("Pass an ignored --output directory");
if (!keyId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(keyId)) throw new Error("Pass a lowercase kebab-case --keyId");

const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const spki = publicKey.export({ format: "der", type: "spki" });
const publicKeyBase64 = spki.subarray(-32).toString("base64");
const fingerprint = createHash("sha256").update(Buffer.from(publicKeyBase64, "base64")).digest("hex");
await mkdir(output, { recursive: true });
await writeFile(join(output, "plugin-author-private.pem"), privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600 });
await writeFile(join(output, "plugin-author-public-key.base64"), `${publicKeyBase64}\n`, { mode: 0o600 });
await writeFile(join(output, "plugin-author-key-id.txt"), `${keyId}\n`, { mode: 0o600 });
console.log(`Created local Plugin author key: ${keyId}`);
console.log(`Public-key fingerprint (SHA-256): ${fingerprint}`);
console.log(`Private key location: ${join(output, "plugin-author-private.pem")}`);
