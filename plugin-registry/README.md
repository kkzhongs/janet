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
2. Never alter a version folder after its index has been committed.
3. On the publisher computer, generate a local signing key once:

   ```powershell
   node scripts/generate-plugin-registry-key.mjs --output publisher-secrets --keyId kkzhongs-janet-2026
   ```

4. Build the index. The ignored `publisher-secrets/` folder contains the
   private key and must never be committed or shared.

   ```powershell
   $env:JANET_REGISTRY_PRIVATE_KEY_PEM = Get-Content .\publisher-secrets\registry-private.pem -Raw
   $env:JANET_REGISTRY_PUBLIC_KEY_BASE64 = (Get-Content .\publisher-secrets\registry-public-key.base64 -Raw).Trim()
   $env:JANET_REGISTRY_KEY_ID = (Get-Content .\publisher-secrets\registry-key-id.txt -Raw).Trim()
   node scripts/publish-plugin-registry.mjs --sourceId kkzhongs-janet --name "kkzhongs Janet Plugins" --baseUrl https://raw.githubusercontent.com/kkzhongs/janet/main/plugin-registry/releases --input plugin-registry/releases --output plugin-registry/janet-plugin-registry.json
   ```

5. Review the generated index, commit the new release folder and index, then
   push `main`. Janet will ask to trust the public registry key on first use.
