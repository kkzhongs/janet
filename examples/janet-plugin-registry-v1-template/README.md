# Janet Plugin Registry v1

This folder documents the publish layout consumed by Janet's **可信远程仓库**.

```text
releases/
  workspace-notes-plugin/
    0.2.0/
      .codex-plugin/plugin.json
      skills/workspace-notes/SKILL.md
public/
  janet-plugin-registry.json
```

Publish immutable version folders to HTTPS hosting (GitHub Pages, an object
store, or a release CDN). Then run `scripts/publish-plugin-registry.mjs` from
the Janet repository. The resulting index is signed and contains every file's
SHA-256. Never overwrite a version folder after publication; create `0.2.1`.

The remote source signature approves only the download manifest. Each Plugin
must also retain its own author signature and goes through Janet's normal
permission, file-diff, install/update, MCP, and integrity checks.
