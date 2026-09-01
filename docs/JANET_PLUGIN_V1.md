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
specific Plugin id. A later update signed with that same trusted key can proceed
to its normal content and permission review. A valid update signed by a new key
is shown as valid-but-untrusted and requires a separate explicit trust decision;
it is never trusted merely because an older key was trusted. Unsigned legacy
packages remain available only through the normal manual review flow. Invalid,
unsupported, or valid-but-untrusted signed packages are blocked from running
embedded Skills or starting MCP until the issue is resolved.

- An imported Plugin cannot create new tool permissions by declaring them.
- An embedded Skill cannot bypass its Plugin's reviewed permissions; unknown or ungranted tool names are removed before the Skill reaches chat.
- Scripts and executable files remain data; Janet does not run them automatically.
- Plugin MCP servers are never started by Plugin install or enable. Explicit activation uses the existing MCP registry; only declared allowlisted tools are exposed, and write-classified servers require confirmation for every tool call.
- Plugin UI is a limited host-defined shortcut only. It cannot inject frontend code, use arbitrary URLs, or execute a script; an undeclared Skill, invalid action id, or overlong prompt is rejected at manifest parsing.
- Plugin updates are never静默覆盖。候选包必须使用相同 Plugin 标识，且所有文件/权限变化会在确认前显示；替换失败会保留原安装目录。

# 可信远程仓库（v1）

远程发布不等于远程执行。Janet 只接受 HTTPS 的 `janet-plugin-registry-v1`
索引，索引必须使用 Ed25519 签名；用户首次看到发布者密钥指纹时需要手动
信任。索引每个版本声明精确文件 URL、大小和 SHA-256。下载后 Janet 会逐个
校验这些字节，再执行普通 Plugin 的作者签名审核、权限差异审核和手动安装/更新。

发布者应提供如下结构（顶层 `signature` 不参与签名；其余 JSON 以键排序的
canonical JSON 作为 Ed25519 消息）：

```json
{
  "schema": "janet-plugin-registry-v1",
  "sourceId": "example-publisher",
  "name": "Example Janet Plugins",
  "updatedAt": "2026-08-16T00:00:00Z",
  "plugins": [{
    "id": "workspace-notes-plugin",
    "version": "0.2.0",
    "files": [{
      "path": ".codex-plugin/plugin.json",
      "url": "https://publisher.example/plugins/workspace-notes-plugin/0.2.0/.codex-plugin/plugin.json",
      "sha256": "lowercase hex sha256",
      "bytes": 123
    }]
  }],
  "signature": { "algorithm": "ed25519", "keyId": "publisher-2026", "publicKey": "base64", "value": "base64" }
}
```

限制：HTTPS only、每个包最多 200 文件/5MB、禁止路径穿越、每个文件必须同时匹配
声明的大小与 SHA-256。远程仓库密钥与 Plugin 作者密钥是两层独立信任：信任仓库
只能允许下载审核材料，不能绕过 Plugin 作者签名、权限确认、MCP 启动确认或本地
完整性校验。要发布到 GitHub Pages/对象存储时，先生成并签署索引，再把所有文件
以不可变版本 URL 发布；不要覆盖已发布版本。

Janet 已支持私有 GitHub 仓库作为这类受信任来源：用户把 Fine-grained
`Contents: Read-only` 令牌保存到 Windows 凭据管理器后，客户端只向 GitHub 官方
域名发起下载请求。令牌不会写入仓库、Plugin 文件或应用日志。远程下载始终先进行
索引签名、文件 SHA-256、作者签名与权限审查；信任仓库来源不等于自动安装或自动
信任 Plugin 作者。
