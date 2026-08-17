import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Boxes, FileCode2, Power, RefreshCw, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import {
  deleteLocalPluginPackage,
  inspectExternalPluginPackage,
  installExternalPluginPackage,
  inspectPluginUpdate,
  listLocalPluginPackages,
  pluginMcpDeclarationToConfig,
  parsePluginReview,
  setLocalPluginEnabled,
  trustPluginSigner,
  updateExternalPluginPackage,
  verifyPluginSignature,
  verifyLocalPluginIntegrity,
  type LocalPluginPackage,
  type PluginIntegrityStatus,
  type PluginMcpDeclaration,
  type PluginPackageReview,
  type PluginSignatureStatus,
  type PluginUpdateReview,
} from "@/runtime/plugin/packageRepository";
import { recordPluginDeleted, recordPluginInstalled, recordPluginStatus, recordPluginUpdated } from "@/runtime/plugin/service";
import { syncPluginSkillsToRuntime } from "@/runtime/plugin/skillRuntime";
import { activatePluginMcp } from "@/runtime/plugin/mcpRuntime";
import { useChatStore } from "@/stores/chatStore";
import { useNavigate } from "react-router-dom";
import { downloadRemotePluginCandidate, inspectRemotePluginSource, trustRemotePluginSource, type RemoteSourceReview } from "@/runtime/plugin/remoteRepository";
import { savePluginRemoteGitHubToken } from "@/services/credentialStore";

export default function PluginsPage() {
  const navigate = useNavigate();
  const [packages, setPackages] = useState<LocalPluginPackage[]>([]);
  const [integrity, setIntegrity] = useState<Record<string, PluginIntegrityStatus>>({});
  const [review, setReview] = useState<PluginPackageReview | null>(null);
  const [updateReview, setUpdateReview] = useState<{ sourcePath: string; diff: PluginUpdateReview; review: PluginPackageReview } | null>(null);
  const [mcpReview, setMcpReview] = useState<{ plugin: LocalPluginPackage; declaration: PluginMcpDeclaration } | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [remoteUrl, setRemoteUrl] = useState("");
  const [remoteGitHubToken, setRemoteGitHubToken] = useState("");
  const [remoteSource, setRemoteSource] = useState<RemoteSourceReview | null>(null);

  const signatureLabel = (signature?: PluginSignatureStatus) => {
    if (!signature || signature.state === "unsigned") return "作者签名：未签名（仍需逐次人工审查）";
    if (signature.state === "trusted") return `作者签名：已验证且已信任（${signature.keyId} · ${signature.fingerprint?.slice(0, 12)}…）`;
    if (signature.state === "valid-untrusted") return `作者签名：有效但待信任（${signature.keyId} · ${signature.fingerprint?.slice(0, 12)}…）`;
    return `作者签名：不可用（${signature.message || signature.state}）`;
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const next = await listLocalPluginPackages();
      setPackages(next);
      setIntegrity(Object.fromEntries(await Promise.all(next.map(async (plugin) => [plugin.id, await verifyLocalPluginIntegrity(plugin)] as const))));
    }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, []);

  const chooseForReview = async () => {
    setNotice("");
    try {
      const source = await open({ directory: true, multiple: false, title: "选择包含 .codex-plugin/plugin.json 的 Plugin 文件夹" });
      if (!source || Array.isArray(source)) return;
      const next = await inspectExternalPluginPackage(source);
      next.signature = await verifyPluginSignature(next);
      setReview(next);
    } catch (error) { setNotice(`无法审查 Plugin：${error instanceof Error ? error.message : String(error)}`); }
  };

  const reviewRemoteSource = async () => {
    setNotice("");
    try { setRemoteSource(await inspectRemotePluginSource(remoteUrl)); }
    catch (error) { setNotice(`无法审查远程仓库：${error instanceof Error ? error.message : String(error)}`); }
  };
  const trustRemoteSource = async () => {
    if (!remoteSource) return;
    try { setRemoteSource(await trustRemotePluginSource(remoteSource)); setNotice("已信任仓库发布密钥；每次插件安装和更新仍需审核。"); }
    catch (error) { setNotice(`无法信任远程仓库：${error instanceof Error ? error.message : String(error)}`); }
  };
  const saveRemoteGitHubToken = async () => {
    try {
      await savePluginRemoteGitHubToken(remoteGitHubToken);
      setRemoteGitHubToken("");
      setNotice("已将 GitHub 只读访问令牌保存到系统凭据库；它只会发送给 GitHub 官方域名，不会写入仓库、插件或日志。");
    } catch (error) { setNotice(`无法保存 GitHub 访问令牌：${error instanceof Error ? error.message : String(error)}`); }
  };
  const reviewRemoteRelease = async (release: RemoteSourceReview["registry"]["plugins"][number]) => {
    if (!remoteSource) return;
    try {
      const candidate = await downloadRemotePluginCandidate(remoteSource, release);
      const installed = packages.find((item) => item.id === release.id);
      if (installed) setUpdateReview({ sourcePath: candidate.sourcePath, diff: await inspectPluginUpdate(installed, candidate.sourcePath), review: candidate.review });
      else setReview(candidate.review);
    } catch (error) { setNotice(`无法下载并审核远程插件：${error instanceof Error ? error.message : String(error)}`); }
  };

  const installReview = async () => {
    if (!review) return;
    try {
      const installed = await installExternalPluginPackage(review);
      await recordPluginInstalled(installed, review);
      await syncPluginSkillsToRuntime();
      setNotice(`已安装 ${installed.name}。它的声明已登记，但不会自动启动脚本、MCP 或 UI。`);
      setReview(null);
      await refresh();
    } catch (error) { setNotice(`安装失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const trustReviewerSigner = async () => {
    if (!review) return;
    try {
      const signature = await trustPluginSigner(review);
      setReview({ ...review, signature });
      setNotice(`已信任 ${signature.keyId} 的作者密钥；以后同一 Plugin 的签名包会要求使用此密钥。`);
    } catch (error) { setNotice(`无法信任作者密钥：${error instanceof Error ? error.message : String(error)}`); }
  };

  const chooseUpdate = async (plugin: LocalPluginPackage) => {
    setNotice("");
    try {
      const source = await open({ directory: true, multiple: false, title: "选择新版 Plugin 文件夹" });
      if (!source || Array.isArray(source)) return;
      const review = await inspectExternalPluginPackage(source);
      review.signature = await verifyPluginSignature(review);
      setUpdateReview({ sourcePath: source, diff: await inspectPluginUpdate(plugin, source), review });
    } catch (error) { setNotice(`无法审查更新：${error instanceof Error ? error.message : String(error)}`); }
  };

  const trustUpdateSigner = async () => {
    if (!updateReview) return;
    try {
      const signature = await trustPluginSigner(updateReview.review);
      setUpdateReview({ ...updateReview, review: { ...updateReview.review, signature }, diff: { ...updateReview.diff, signature } });
      setNotice(`已信任 ${signature.keyId} 的作者密钥；现在仍需确认本次文件和权限差异。`);
    } catch (error) { setNotice(`无法信任作者密钥：${error instanceof Error ? error.message : String(error)}`); }
  };

  const applyUpdate = async () => {
    if (!updateReview) return;
    try {
      const updated = await updateExternalPluginPackage(updateReview.diff, updateReview.sourcePath);
      await recordPluginUpdated(updated, updateReview.review, {
        fromVersion: updateReview.diff.current.version,
        addedFiles: updateReview.diff.addedFiles,
        removedFiles: updateReview.diff.removedFiles,
        changedFiles: updateReview.diff.changedFiles,
        addedPermissions: updateReview.diff.addedPermissions,
      });
      await syncPluginSkillsToRuntime();
      setNotice(`已更新 ${updated.name}：${updateReview.diff.current.version} → ${updated.version}`);
      setUpdateReview(null);
      await refresh();
    } catch (error) { setNotice(`更新失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const toggle = async (plugin: LocalPluginPackage) => {
    try {
      await setLocalPluginEnabled(plugin, !plugin.enabled);
      await recordPluginStatus(plugin, !plugin.enabled);
      await syncPluginSkillsToRuntime();
      setNotice(plugin.enabled ? `已停用 ${plugin.name}` : `已启用 ${plugin.name}`);
      await refresh();
    } catch (error) { setNotice(`状态更新失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const removePackage = async (plugin: LocalPluginPackage) => {
    if (!window.confirm(`删除 Plugin “${plugin.name}”？这会删除 Janet 的本地副本，不会删除原始文件夹。`)) return;
    try {
      await deleteLocalPluginPackage(plugin);
      await recordPluginDeleted(plugin);
      await syncPluginSkillsToRuntime();
      setNotice(`已删除 ${plugin.name}`);
      await refresh();
    } catch (error) { setNotice(`删除失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const activateReviewedMcp = async () => {
    if (!mcpReview) return;
    try {
      const tools = await activatePluginMcp(mcpReview.plugin, mcpReview.declaration);
      setNotice(`已启用 ${mcpReview.declaration.name}，当前发现 ${tools.length} 个允许调用的 MCP 工具。`);
      setMcpReview(null);
    } catch (error) {
      setNotice(`MCP 启用失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const runPluginShortcut = async (plugin: LocalPluginPackage, skillId: string, prompt: string) => {
    try {
      await syncPluginSkillsToRuntime();
      const chat = useChatStore.getState();
      if (!chat.getActiveConversation()) chat.createConversation();
      navigate("/");
      await useChatStore.getState().sendMessage(`使用技能 plugin-${plugin.id}-${skillId}：${prompt}`);
    } catch (error) {
      setNotice(`启动 Plugin 快捷操作失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return <div className="flex h-full flex-col">
    <header className="flex items-center gap-3 border-b border-gray-200 bg-white px-6 py-3">
      <Boxes size={20} className="text-janet-500" /><h1 className="font-semibold text-gray-800">插件</h1>
    </header>
    <main className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl">
        <p className="mb-6 text-sm text-gray-500">管理 Janet Plugin v1。兼容 Codex 风格 <code>.codex-plugin/plugin.json</code>；安装前必须审查，插件不能自行扩大权限。</p>
        <section className="mb-6 rounded-xl border border-violet-200 bg-violet-50 p-5">
          <h2 className="font-medium text-violet-950">可信远程仓库</h2>
          <p className="mt-1 text-xs text-violet-800">仅接受 HTTPS、带 Ed25519 签名的仓库索引。信任仓库只允许下载声明的字节；每个 Plugin 仍须验证作者签名并由你确认安装或更新。</p>
          <div className="mt-3 flex gap-2"><input value={remoteUrl} onChange={(event) => setRemoteUrl(event.target.value)} placeholder="https://example.com/janet-plugin-registry.json" className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-xs" /><button onClick={() => void reviewRemoteSource()} className="rounded-lg bg-violet-600 px-3 py-2 text-xs text-white">审查仓库</button></div>
          <div className="mt-2 flex gap-2"><input type="password" autoComplete="new-password" value={remoteGitHubToken} onChange={(event) => setRemoteGitHubToken(event.target.value)} placeholder="私有 GitHub 仓库：Fine-grained 只读访问令牌（Contents: Read-only）" className="min-w-0 flex-1 rounded-lg border border-violet-200 bg-white px-3 py-2 text-xs" /><button onClick={() => void saveRemoteGitHubToken()} className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-xs text-violet-800">保存令牌</button></div>
          <p className="mt-1 text-xs text-violet-700">仅在私有 GitHub 源需要时填写。令牌保存到 Windows 凭据管理器；留空并保存可移除它。Janet 仅会把它附加到 github.com、api.github.com 与 raw.githubusercontent.com 的下载请求。</p>
          {remoteSource && <div className="mt-3 rounded-lg border border-violet-200 bg-white p-3 text-xs text-violet-950"><div className="flex items-center justify-between gap-3"><div><b>{remoteSource.registry.name}</b> · {remoteSource.registry.sourceId}<br /><span className={remoteSource.signature.state === "trusted" ? "text-emerald-700" : "text-amber-800"}>仓库签名：{remoteSource.signature.state === "trusted" ? `已信任（${remoteSource.signature.keyId}）` : remoteSource.signature.state === "valid-untrusted" ? `有效但待信任（${remoteSource.signature.keyId}）` : `不可用（${remoteSource.signature.message || remoteSource.signature.state}）`}</span></div>{remoteSource.signature.state === "valid-untrusted" && <button onClick={() => void trustRemoteSource()} className="rounded bg-violet-600 px-2 py-1.5 text-white">信任仓库密钥</button>}</div><div className="mt-3 space-y-2">{remoteSource.registry.plugins.map((release) => <div key={`${release.id}-${release.version}`} className="flex items-center justify-between rounded bg-violet-50 px-2 py-2"><span>{release.id} · v{release.version} · {release.files.length} 文件</span><button disabled={remoteSource.signature.state !== "trusted"} onClick={() => void reviewRemoteRelease(release)} className="rounded border border-violet-300 bg-white px-2 py-1 text-violet-800 disabled:opacity-40">下载并审核{packages.some((item) => item.id === release.id) ? "更新" : "安装"}</button></div>)}</div></div>}
        </section>
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h2 className="flex items-center gap-2 font-medium text-gray-800"><FileCode2 size={17} className="text-janet-500" />本地 Plugin 仓库</h2><p className="mt-1 text-xs text-gray-500">Plugin 可声明 Skill、MCP 和 UI；本版本只安装、审查和管理声明，不自动执行任何代码。</p></div>
            <div className="flex gap-2"><button onClick={() => void chooseForReview()} className="inline-flex items-center gap-1 rounded-lg bg-janet-500 px-2.5 py-1.5 text-xs text-white hover:bg-janet-600"><Upload size={14} />导入 Plugin</button><button onClick={() => void refresh()} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50"><RefreshCw size={14} />{loading ? "扫描中" : "刷新"}</button></div>
          </div>
          {notice && <div className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">{notice}</div>}
          {review && (() => {
            const plugin = parsePluginReview(review);
            return <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 font-medium text-amber-950"><ShieldCheck size={17} />安装前审查：{plugin.name}</h3><p className="mt-1 text-xs text-amber-800">{plugin.manifestKind === "codex" ? "检测到 Codex Plugin manifest" : "检测到 Janet Plugin manifest"} · {plugin.version} · {review.files.length} 个文件 · {(review.totalBytes / 1024).toFixed(1)} KB</p></div><button onClick={() => setReview(null)} title="关闭审查" className="rounded p-1 text-amber-800 hover:bg-amber-100"><X size={16} /></button></div>
              <p className="mt-3 text-sm text-amber-950">{plugin.description}</p>
              <p className={`mt-2 text-xs ${review.signature?.state === "trusted" ? "text-emerald-800" : review.signature?.state === "valid-untrusted" ? "text-amber-900" : review.signature?.state === "invalid" || review.signature?.state === "unsupported" ? "text-red-800" : "text-amber-800"}`}>{signatureLabel(review.signature)}</p>
              <div className="mt-3 grid gap-2 text-xs text-amber-900 sm:grid-cols-3"><div><b>声明 Skill</b><br />{plugin.declaredSkills.join("、") || "无"}</div><div><b>声明能力</b><br />{[plugin.hasMcp && "MCP", plugin.hasUi && "UI", plugin.hasScripts && "脚本"].filter(Boolean).join("、") || "无"}</div><div><b>申请权限</b><br />{plugin.declaredPermissions.join("、") || "无"}</div></div>
              {(review.scriptPaths.length > 0 || review.executablePaths.length > 0) && <p className="mt-3 rounded-lg border border-orange-200 bg-orange-100 px-3 py-2 text-xs text-orange-900">检测到脚本/可执行文件：{[...new Set([...review.scriptPaths, ...review.executablePaths])].join("、")}。它们只会被保存，不会运行。</p>}
              <div className="mt-4 flex gap-2">{review.signature?.state === "valid-untrusted" && <button onClick={() => void trustReviewerSigner()} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700">信任此作者密钥</button>}<button onClick={() => void installReview()} disabled={review.signature?.state === "valid-untrusted" || review.signature?.state === "invalid" || review.signature?.state === "unsupported"} className="rounded-lg bg-amber-600 px-3 py-2 text-sm text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50">确认安装 Plugin</button></div>
            </div>;
          })()}
          {updateReview && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
            <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-violet-950">确认更新 Plugin：{updateReview.diff.current.name}</h3><p className="mt-1 text-xs text-violet-800">版本：{updateReview.diff.current.version} → {updateReview.diff.candidate.version}。更新会先替换为暂存副本；只有你确认后才修改本地安装项。</p></div><button onClick={() => setUpdateReview(null)} className="rounded p-1 text-violet-800 hover:bg-violet-100"><X size={16} /></button></div>
            <div className="mt-3 grid gap-2 text-xs text-violet-900 sm:grid-cols-2"><div><b>文件变化</b><br />新增 {updateReview.diff.addedFiles.length} · 删除 {updateReview.diff.removedFiles.length} · 大小变化 {updateReview.diff.changedFiles.length}</div><div><b>权限变化</b><br />新增 {updateReview.diff.addedPermissions.join("、") || "无"} · 移除 {updateReview.diff.removedPermissions.join("、") || "无"}</div></div>
            <p className={`mt-2 text-xs ${updateReview.diff.signature.state === "trusted" ? "text-emerald-800" : updateReview.diff.signature.state === "valid-untrusted" ? "text-violet-900" : updateReview.diff.signature.state === "unsigned" ? "text-violet-800" : "text-red-800"}`}>{signatureLabel(updateReview.diff.signature)}</p>
            {(updateReview.diff.addedPermissions.length > 0 || updateReview.diff.removedFiles.length > 0) && <p className="mt-3 rounded-lg border border-violet-200 bg-white px-3 py-2 text-xs text-violet-900">此更新涉及新增权限或删除文件，请逐项确认后再更新。</p>}
            <div className="mt-4 flex gap-2">{updateReview.diff.signature.state === "valid-untrusted" && <button onClick={() => void trustUpdateSigner()} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700">信任此作者密钥</button>}<button onClick={() => void applyUpdate()} disabled={updateReview.diff.signature.state === "valid-untrusted" || updateReview.diff.signature.state === "invalid" || updateReview.diff.signature.state === "unsupported"} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50">确认更新</button><button onClick={() => setUpdateReview(null)} className="rounded-lg border border-violet-200 px-3 py-2 text-sm text-violet-800 hover:bg-violet-100">取消</button></div>
          </div>}
          {mcpReview && <div className="mb-4 rounded-xl border border-orange-200 bg-orange-50 p-4">
            <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-orange-950">确认启用 Plugin MCP：{mcpReview.declaration.name}</h3><p className="mt-1 text-xs text-orange-800">这会启动该 Plugin 声明的本地 stdio Server 并发现工具；它不是安装或启用 Plugin 时自动发生的操作。</p></div><button onClick={() => setMcpReview(null)} title="关闭" className="rounded p-1 text-orange-800 hover:bg-orange-100"><X size={16} /></button></div>
            <div className="mt-3 grid gap-2 text-xs text-orange-900 sm:grid-cols-2"><div><b>实际命令</b><br />{(() => { const config = pluginMcpDeclarationToConfig(mcpReview.plugin, mcpReview.declaration); return `${config.command} ${config.args.join(" ")}`; })()}</div><div><b>风险与允许工具</b><br />{mcpReview.declaration.risk === "write" ? "写入（每次确认）" : "只读"} · {mcpReview.declaration.allowedTools.join("、") || "尚未声明允许工具"}</div></div>
            <div className="mt-4 flex gap-2"><button onClick={() => void activateReviewedMcp()} disabled={!mcpReview.declaration.allowedTools.length} className="rounded-lg bg-orange-600 px-3 py-2 text-sm text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50">确认启动并发现工具</button><button onClick={() => setMcpReview(null)} className="rounded-lg border border-orange-200 px-3 py-2 text-sm text-orange-800 hover:bg-orange-100">取消</button></div>
            {!mcpReview.declaration.allowedTools.length && <p className="mt-2 text-xs text-orange-800">未声明 allowlisted 工具，Janet 不会启动该 MCP。</p>}
          </div>}
          {packages.length === 0 ? <p className="text-sm text-gray-500">尚未安装 Plugin。</p> : <div className="space-y-3">{packages.map((plugin) => <div key={plugin.id} className="rounded-xl bg-gray-50 p-4">
            <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className="font-medium text-gray-800">{plugin.name}</h3><span className={`rounded-full px-2 py-0.5 text-xs ${plugin.enabled ? "bg-emerald-100 text-emerald-700" : "bg-gray-200 text-gray-600"}`}>{plugin.enabled ? "已启用" : "已停用"}</span></div><p className="mt-1 text-sm text-gray-600">{plugin.description}</p><p className="mt-2 text-xs text-gray-400 break-all">{plugin.manifestKind === "codex" ? ".codex-plugin/plugin.json" : ".janet-plugin/plugin.json"} · v{plugin.version} · {plugin.path}</p><p className="mt-1 text-xs text-gray-500">声明：{[plugin.declaredSkills.length && `${plugin.declaredSkills.length} 个 Skill`, plugin.hasMcp && "MCP", plugin.hasUi && "UI", plugin.hasScripts && "脚本"].filter(Boolean).join(" · ") || "无额外能力"}</p><p className="mt-1 text-xs text-gray-500">权限：{plugin.declaredPermissions.join("、") || "未声明"}</p>{(() => { const status = integrity[plugin.id]; if (!status) return null; if (status.state === "verified") return <p className="mt-1 text-xs text-emerald-700">完整性：已验证（SHA-256）</p>; if (status.state === "untracked") return <p className="mt-1 text-xs text-amber-700">完整性：旧安装，尚未建立校验基线</p>; if (status.state === "modified") return <p className="mt-1 text-xs text-red-700">完整性异常：改动 {status.changed.length}、缺失 {status.missing.length}、新增 {status.unexpected.length} 个文件；已阻止其 Skill 运行。</p>; return <p className="mt-1 text-xs text-red-700">完整性校验失败：{status.message || "无法读取安装包"}</p>; })()}<button onClick={() => void chooseUpdate(plugin)} className="mt-2 mr-2 rounded border border-violet-200 px-2 py-1 text-xs text-violet-800 hover:bg-violet-50">审查更新</button>{plugin.mcpDeclarations.map((declaration) => <button key={declaration.id} onClick={() => setMcpReview({ plugin, declaration })} disabled={!plugin.enabled} className="mt-2 mr-2 rounded border border-orange-200 px-2 py-1 text-xs text-orange-800 hover:bg-orange-50 disabled:cursor-not-allowed disabled:opacity-40">审核 MCP：{declaration.name}</button>)}</div><div className="flex gap-1"><button onClick={() => void toggle(plugin)} title={plugin.enabled ? "停用" : "启用"} className="rounded p-2 text-gray-600 hover:bg-white"><Power size={16} /></button><button onClick={() => void removePackage(plugin)} title="删除" className="rounded p-2 text-red-500 hover:bg-white"><Trash2 size={16} /></button></div></div>
            {plugin.uiDeclarations.length > 0 && <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3">
              <p className="text-xs font-medium text-sky-900">来自已启用 Plugin 的 Skill 快捷操作</p>
              <div className="mt-2 flex flex-wrap gap-2">{plugin.uiDeclarations.map((action) => <button key={action.id} onClick={() => void runPluginShortcut(plugin, action.skillId, action.prompt)} disabled={!plugin.enabled} className="rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-40" title={action.description || action.prompt}>打开：{action.title}</button>)}</div>
              <p className="mt-2 text-xs text-sky-700">点击后才会打开聊天并运行对应已获授权的 Skill；Plugin 不会注入或执行自己的前端代码。</p>
            </div>}
          </div>)}</div>}
        </section>
        <section className="mt-6 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900"><b>Plugin v1 的安全边界</b><p className="mt-1 text-xs">启用表示 Janet 可以识别该包；不表示自动启动其 MCP、脚本或 UI。下一步会把已审查的内置 Skill 与 MCP 声明接入现有运行时，并继续沿用工作区权限、确认与审计。</p></section>
      </div>
    </main>
  </div>;
}
