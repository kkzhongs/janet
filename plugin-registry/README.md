# kkzhongs Janet private Plugin registry

This folder is the publish surface for Janet's **可信远程仓库** feature.  It is
kept in the private `kkzhongs/janet` repository and is read by Janet only with
the user's GitHub fine-grained, `Contents: Read-only` token.

`janet-plugin-registry.json` is a signed download manifest.  It lists the
immutable bytes under `releases/`; it does not grant runtime permissions or
execute a Plugin. Every listed Plugin still goes through its own author
signature, permission review, and explicit installation flow in Janet.

## Publishing an update

1. Add a new immutable folder: `releases/<plugin-id>/<version>/`.
2. Sign the package with an author key. The package signature is distinct from
   the registry signature, so Janet can require explicit trust for both.

   ```powershell
   node scripts/generate-plugin-author-key.mjs --output publisher-secrets/plugin-author --keyId kkzhongs-plugin-2026
   node scripts/sign-plugin-package.mjs --package plugin-registry/releases/<plugin-id>/<version> --privateKey publisher-secrets/plugin-author/plugin-author-private.pem --publicKey publisher-secrets/plugin-author/plugin-author-public-key.base64 --keyId kkzhongs-plugin-2026
   ```

3. Never alter a version folder after its index has been committed.
4. On the publisher computer, generate a local registry signing key once:

   ```powershell
   node scripts/generate-plugin-registry-key.mjs --output publisher-secrets --keyId kkzhongs-janet-2026
   ```

5. Build the index. The ignored `publisher-secrets/` folder contains the
   private key and must never be committed or shared.

   ```powershell
   $env:JANET_REGISTRY_PRIVATE_KEY_PEM = Get-Content .\publisher-secrets\registry-private.pem -Raw
   $env:JANET_REGISTRY_PUBLIC_KEY_BASE64 = (Get-Content .\publisher-secrets\registry-public-key.base64 -Raw).Trim()
   $env:JANET_REGISTRY_KEY_ID = (Get-Content .\publisher-secrets\registry-key-id.txt -Raw).Trim()
   node scripts/publish-plugin-registry.mjs --sourceId kkzhongs-janet --name "kkzhongs Janet Plugins" --baseUrl https://raw.githubusercontent.com/kkzhongs/janet/main/plugin-registry/releases --input plugin-registry/releases --output plugin-registry/janet-plugin-registry.json
   ```

6. Review the generated index, commit the new release folder and index, then
   push `main`. Janet will ask to trust the public registry key on first use.

7. Before each push, run the offline release-artifact smoke test. It validates
   the registry signature, every listed file's byte count and SHA-256, and each
   Plugin author signature without accessing GitHub or using a token:

   ```powershell
   npm run test:plugin-registry
   ```
