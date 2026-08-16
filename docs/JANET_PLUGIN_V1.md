# Janet Plugin v1

Plugin v1 is Janet's reviewed extension-package layer. It accepts a Codex-style `.codex-plugin/plugin.json` and Janet's optional `.janet-plugin/plugin.json` extension. A package may declare Skills, MCP, UI, scripts and permissions, but declarations do not automatically execute code or increase permissions.

## Package example

```text
workspace-notes-plugin/
├─ .codex-plugin/plugin.json
└─ skills/workspace-notes/SKILL.md
```

The repository contains a safe review fixture at `examples/janet-plugin-v1-sample`.

## Current lifecycle

1. Choose a folder in the **插件** page.
2. Janet reads the manifest, validates the normalized package id, inventories files and flags scripts/executables.
3. The user sees declared Skills, MCP/UI/script capability and requested permissions.
4. Only after explicit confirmation does Janet copy the package to `%APPDATA%\\com.janet.app\\janet-plugins`.
5. Enabled embedded `skills/.../SKILL.md` packages enter the existing Skill Runtime. Their declared `allowed-tools` are intersected with the Plugin permissions you reviewed (for example, `workspace.read` permits file listing/reading/searching but not draft creation). Disabling or deleting the Plugin removes them again.
6. A Plugin may declare a host-rendered UI shortcut in `ui`: its `skill` must name a declared embedded Skill, and it includes only title, description and prompt. Janet renders the button itself; clicking it explicitly opens chat and invokes that normal Skill.
7. An embedded MCP declaration is shown for review but remains inert. It starts only after a separate explicit approval, and is then registered through Janet's existing MCP allowlist and confirmation rules.
8. Enable, disable and delete are recorded in the local SQLite plugin audit log.
9. **审查更新**选择一个候选 Plugin 文件夹。Janet 只允许同一 `name` 的包覆盖当前安装项，并在确认前显示版本、文件增删与权限差异；确认后会先写入暂存目录，再替换并重新建立 SHA-256 完整性基线。

## Security rules

### Author signature and device trust

Plugin packages may include a `signature` object in their manifest:

```json
{
  "algorithm": "ed25519",
  "keyId": "publisher-key-1",
  "publicKey": "base64-encoded-32-byte-public-key",
  "value": "base64-encoded-64-byte-signature"
}
```

Janet verifies an Ed25519 signature over a canonical manifest without its
`signature` field plus the SHA-256 digest of every other package file. On first
use the user must review and explicitly trust the shown key fingerprint for the
specific Plugin id. A later signed update must use that same trusted key.
Unsigned legacy packages remain available only through the normal manual review
flow. Invalid, unsupported, or valid-but-untrusted signed packages are blocked
from running embedded Skills or starting MCP until the issue is resolved.

- An imported Plugin cannot create new tool permissions by declaring them.
- An embedded Skill cannot bypass its Plugin's reviewed permissions; unknown or ungranted tool names are removed before the Skill reaches chat.
- Scripts and executable files remain data; Janet does not run them automatically.
- Plugin MCP servers are never started by Plugin install or enable. Explicit activation uses the existing MCP registry; only declared allowlisted tools are exposed, and write-classified servers require confirmation for every tool call.
- Plugin UI is a limited host-defined shortcut only. It cannot inject frontend code, use arbitrary URLs, or execute a script; an undeclared Skill, invalid action id, or overlong prompt is rejected at manifest parsing.
- Plugin updates are never静默覆盖。候选包必须使用相同 Plugin 标识，且所有文件/权限变化会在确认前显示；替换失败会保留原安装目录。

## Deliberately deferred from v1 base

- Remote marketplace, signing and update workflow.
- Remote marketplace and author-signature trust workflow.

Those additions build on the installed-package registry rather than bypassing it.
