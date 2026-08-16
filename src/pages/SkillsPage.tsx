import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { open } from "@tauri-apps/plugin-dialog";
import { Puzzle, ChevronRight, Clock, Calendar, Power, RefreshCw, Trash2, Wrench, Upload, ShieldCheck, X } from "lucide-react";
import { loadTasks, type TaskItem } from "@/services/taskManager";
import { getScheduleStats } from "@/services/scheduleManager";
import { applyRemoteSkillUpdate, deleteLocalSkillPackage, inspectExternalSkillPackage, inspectGitHubSkillPackage, inspectRemoteSkillUpdate, installExternalSkillPackage, installGeneratedSkillPackage, installRemoteSkillPackage, linkLocalSkillGitHubSource, listLocalSkillPackages, localPackageToRuntimeSkill, parseSkillPackage, restoreLatestRemoteSkillBackup, setLocalSkillEnabled, type ExternalSkillReview, type LocalSkillPackage, type RemoteSkillReview, type RemoteSkillUpdateReview } from "@/runtime/skill/packageRepository";
import { useSkillStore } from "@/stores/skillStore";
import { useChatStore } from "@/stores/chatStore";
import { generateSkillDraft, validateGeneratedSkillDraft } from "@/runtime/skill/generator";
import { listEnabledPluginSkills, pluginEmbeddedSkillToRuntimeSkill, type PluginEmbeddedSkill } from "@/runtime/plugin/packageRepository";
import { syncPluginSkillsToRuntime } from "@/runtime/plugin/skillRuntime";
import type { Skill } from "@/stores/skillStore";

interface SkillCard {
  id: string;
  icon: string;
  title: string;
  desc: string;
  path: string;
  badge?: string;
  color: string;
}

export default function SkillsPage() {
  const navigate = useNavigate();
  const [taskCount, setTaskCount] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [scheduleStats, setScheduleStats] = useState({ total: 0, upcoming: 0, today: 0, overdue: 0 });
  const [packages, setPackages] = useState<LocalSkillPackage[]>([]);
  const [pluginSkills, setPluginSkills] = useState<PluginEmbeddedSkill[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [notice, setNotice] = useState("");
  const [review, setReview] = useState<ExternalSkillReview | null>(null);
  const [installing, setInstalling] = useState(false);
  const [runTarget, setRunTarget] = useState<LocalSkillPackage | Skill | null>(null);
  const [runRequest, setRunRequest] = useState("");
  const [generationRequest, setGenerationRequest] = useState("");
  const [generatedDraft, setGeneratedDraft] = useState("");
  const [generating, setGenerating] = useState(false);
  const [githubUrl, setGithubUrl] = useState("");
  const [remoteReview, setRemoteReview] = useState<RemoteSkillReview | null>(null);
  const [updateReview, setUpdateReview] = useState<RemoteSkillUpdateReview | null>(null);
  const [checkingUpdateId, setCheckingUpdateId] = useState<string | null>(null);
  const [linkTarget, setLinkTarget] = useState<LocalSkillPackage | null>(null);
  const [linkUrl, setLinkUrl] = useState("");
  const pendingDraftRequirement = useSkillStore((state) => state.pendingDraftRequirement);

  const refreshPackages = async () => {
    setLoadingPackages(true);
    try {
      const discovered = await listLocalSkillPackages();
      discovered.forEach((skill) => useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(skill)));
      setPackages(discovered);
      const discoveredPluginSkills = await listEnabledPluginSkills();
      setPluginSkills(discoveredPluginSkills);
      await syncPluginSkillsToRuntime();
    }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setLoadingPackages(false); }
  };

  useEffect(() => {
    loadTasks().then((tasks: TaskItem[]) => {
      setTaskCount(tasks.length);
      setActiveCount(tasks.filter((t) => t.enabled && !t.done).length);
    });
    getScheduleStats().then(setScheduleStats);
    void refreshPackages();
  }, []);

  const togglePackage = async (skill: LocalSkillPackage) => {
    try {
      await setLocalSkillEnabled(skill, !skill.enabled);
      setNotice(skill.enabled ? `已停用 ${skill.name}` : `已启用 ${skill.name}`);
      await refreshPackages();
    } catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
  };

  const removePackage = async (skill: LocalSkillPackage) => {
    if (!window.confirm(`删除本地 Skill 包“${skill.name}”？此操作只删除 Janet 的本地仓库副本。`)) return;
    try {
      await deleteLocalSkillPackage(skill);
      useSkillStore.getState().removeLocalPackageSkill(`local-${skill.id}`);
      setNotice(`已删除 ${skill.name}`);
      await refreshPackages();
    } catch (error) { setNotice(`删除失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const runPackage = async () => {
    if (!runTarget || !runRequest.trim()) return;
    const runtimeSkill = "raw" in runTarget ? localPackageToRuntimeSkill(runTarget) : runTarget;
    useSkillStore.getState().upsertLocalPackageSkill(runtimeSkill);
    setNotice(`正在运行 ${runTarget.name}；执行记录会保存到 Skill 审计日志。`);
    setRunTarget(null);
    const invocation = `使用技能 ${runtimeSkill.name}：${runRequest.trim()}`;
    setRunRequest("");
    navigate("/");
    await useChatStore.getState().sendMessage(invocation);
  };

  const createDraft = async (requirement = generationRequest) => {
    setGenerating(true);
    setNotice("");
    try {
      setGeneratedDraft(await generateSkillDraft(requirement));
      setNotice("已生成 Skill 草稿；请审查内容后再安装。它尚未写入本地仓库。 ");
    } catch (error) { setNotice(`生成失败：${error instanceof Error ? error.message : String(error)}`); }
    finally { setGenerating(false); }
  };

  useEffect(() => {
    if (!pendingDraftRequirement) return;
    useSkillStore.getState().setPendingDraftRequirement(null);
    setGenerationRequest(pendingDraftRequirement);
    void createDraft(pendingDraftRequirement);
  }, [pendingDraftRequirement]);

  const installGeneratedDraft = async () => {
    const issue = validateGeneratedSkillDraft(generatedDraft);
    if (issue) { setNotice(`草稿未通过审查：${issue}`); return; }
    try {
      const created = await installGeneratedSkillPackage(generatedDraft);
      useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(created));
      setNotice(`已安装生成的 Skill：${created.name}`);
      setGeneratedDraft("");
      setGenerationRequest("");
      await refreshPackages();
    } catch (error) { setNotice(`安装失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const inspectRemotePackage = async () => {
    try {
      setNotice("");
      setRemoteReview(await inspectGitHubSkillPackage(githubUrl));
    } catch (error) { setNotice(`在线审查失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const installRemotePackage = async () => {
    if (!remoteReview) return;
    try {
      const created = await installRemoteSkillPackage(remoteReview);
      useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(created));
      setNotice(`已从 GitHub 安装 ${created.name}；已保存 ${remoteReview.files.length} 个审查过的文件，脚本未执行。`);
      setRemoteReview(null);
      setGithubUrl("");
      await refreshPackages();
    } catch (error) { setNotice(`安装失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const inspectPackageUpdate = async (skill: LocalSkillPackage) => {
    setCheckingUpdateId(skill.id);
    setNotice("");
    try {
      const review = await inspectRemoteSkillUpdate(skill);
      if (!review.diff.added.length && !review.diff.removed.length && !review.diff.changed.length) {
        setNotice(`${skill.name} 已是最新版本。`);
      } else {
        setUpdateReview(review);
      }
    } catch (error) { setNotice(`检查更新失败：${error instanceof Error ? error.message : String(error)}`); }
    finally { setCheckingUpdateId(null); }
  };

  const applyPackageUpdate = async () => {
    if (!updateReview) return;
    try {
      const updated = await applyRemoteSkillUpdate(updateReview);
      useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(updated));
      setNotice(`已更新 ${updated.name}。更新前版本已本地备份，可恢复一次。`);
      setUpdateReview(null);
      await refreshPackages();
    } catch (error) { setNotice(`更新失败，原 Skill 已保留：${error instanceof Error ? error.message : String(error)}`); }
  };

  const restorePackageBackup = async (skill: LocalSkillPackage) => {
    if (!window.confirm(`恢复 ${skill.name} 的最新本地备份？当前版本将被替换。`)) return;
    try {
      const restored = await restoreLatestRemoteSkillBackup(skill);
      useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(restored));
      setNotice(`已恢复 ${restored.name} 的上一版本。`);
      await refreshPackages();
    } catch (error) { setNotice(`恢复失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const linkPackageSource = async () => {
    if (!linkTarget || !linkUrl.trim()) return;
    try {
      const linked = await linkLocalSkillGitHubSource(linkTarget, linkUrl.trim());
      useSkillStore.getState().upsertLocalPackageSkill(localPackageToRuntimeSkill(linked));
      setNotice(`已为 ${linked.name} 关联 GitHub 来源；现在可检查更新，尚未改动包内容。`);
      setLinkTarget(null);
      setLinkUrl("");
      await refreshPackages();
    } catch (error) { setNotice(`关联来源失败：${error instanceof Error ? error.message : String(error)}`); }
  };

  const choosePackageForReview = async () => {
    setNotice("");
    try {
      const selected = await open({ directory: true, multiple: false, title: "选择包含 SKILL.md 的 Skill 文件夹" });
      if (!selected || Array.isArray(selected)) return;
      setReview(await inspectExternalSkillPackage(selected));
    } catch (error) { setNotice(`无法审查 Skill：${error instanceof Error ? error.message : String(error)}`); }
  };

  const installReviewedPackage = async () => {
    if (!review) return;
    const manifest = parseSkillPackage(review.sourcePath, review.skillMd);
    setInstalling(true);
    try {
      await installExternalSkillPackage(review.sourcePath, manifest.id);
      setNotice(`已安装 ${manifest.name}。包内脚本不会自动执行。`);
      setReview(null);
      await refreshPackages();
    } catch (error) { setNotice(`安装失败：${error instanceof Error ? error.message : String(error)}`); }
    finally { setInstalling(false); }
  };

  const skills: SkillCard[] = [
    {
      id: "scheduled-tasks",
      icon: "⏰",
      title: "定时任务",
      desc: taskCount > 0
        ? `${activeCount} 个生效中，共 ${taskCount} 个任务`
        : "设定时间自动推送消息",
      path: "/skills/tasks",
      badge: taskCount > 0 ? String(activeCount) : undefined,
      color: "from-amber-50 to-orange-50 border-amber-200",
    },
    {
      id: "schedule",
      icon: "📅",
      title: "日程管理",
      desc: scheduleStats.total > 0
        ? `${scheduleStats.today > 0 ? `今天${scheduleStats.today}条，` : ""}共 ${scheduleStats.total} 条日程`
        : "对话中记录日程，到时提醒",
      path: "/skills/schedule",
      badge: scheduleStats.total > 0 ? String(scheduleStats.total) : undefined,
      color: "from-blue-50 to-indigo-50 border-blue-200",
    },
  ];

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <Puzzle size={20} className="text-janet-500" />
        <h1 className="font-semibold text-gray-800">技能</h1>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto">
          <p className="text-sm text-gray-500 mb-6">
            管理 Janet 的本地 Skill 包；已启用的包可独立运行，仍需遵守工具权限与确认规则。
          </p>

          <section className="mb-8 rounded-xl border border-gray-200 bg-white p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div><h2 className="flex items-center gap-2 font-medium text-gray-800"><Wrench size={17} className="text-janet-500" />本地 Skill 仓库</h2><p className="mt-1 text-xs text-gray-500">兼容 `SKILL.md` 目录包。扫描只读取包内容，不会自动执行脚本。</p></div>
              <div className="flex gap-2"><button onClick={() => void choosePackageForReview()} className="inline-flex items-center gap-1 rounded-lg bg-janet-500 px-2.5 py-1.5 text-xs text-white hover:bg-janet-600"><Upload size={14} />导入 Skill</button><button onClick={() => void refreshPackages()} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50"><RefreshCw size={14} />{loadingPackages ? "扫描中" : "刷新"}</button></div>
            </div>
            {notice && <div className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">{notice}</div>}
            {review && (() => {
              const manifest = parseSkillPackage(review.sourcePath, review.skillMd);
              return <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <div className="flex items-start justify-between gap-3"><div><h3 className="flex items-center gap-2 font-medium text-amber-950"><ShieldCheck size={17} />导入前审查：{manifest.name}</h3><p className="mt-1 text-xs text-amber-800">已只读检查 {review.files.length} 个文件，共 {(review.totalBytes / 1024).toFixed(1)} KB；尚未复制或执行任何内容。</p></div><button onClick={() => setReview(null)} title="关闭审查" className="rounded p-1 text-amber-800 hover:bg-amber-100"><X size={16} /></button></div>
                <p className="mt-3 text-sm text-amber-950">{manifest.description}</p>
                <div className="mt-3 text-xs text-amber-900"><span className="font-medium">申请工具：</span>{manifest.allowedTools.length ? manifest.allowedTools.join("、") : "未声明（安装后默认不授予工具）"}</div>
                <div className="mt-2 text-xs text-amber-900"><span className="font-medium">文件：</span>{review.files.map((file) => file.path).join("、")}</div>
                {(review.scriptPaths.length > 0 || review.executablePaths.length > 0) && <div className="mt-3 rounded-lg border border-orange-200 bg-orange-100 px-3 py-2 text-xs text-orange-900">检测到脚本/可执行文件：{[...new Set([...review.scriptPaths, ...review.executablePaths])].join("、")}。它们只会被保留，不会自动执行，也不会获得工具权限。</div>}
                <div className="mt-4 flex items-center gap-2"><button onClick={() => void installReviewedPackage()} disabled={installing} className="rounded-lg bg-amber-600 px-3 py-2 text-sm text-white hover:bg-amber-700 disabled:opacity-60">{installing ? "安装中…" : "确认安装到 Janet"}</button><span className="text-xs text-amber-800">安装后仍须在对话中明确调用，且受 Janet 工具权限与确认规则限制。</span></div>
              </div>;
            })()}
            {updateReview && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-violet-950">审查更新：{updateReview.current.name}</h3><p className="mt-1 text-xs text-violet-800">此时尚未改动任何内容；请先审查文件差异。</p></div><button onClick={() => setUpdateReview(null)} title="关闭更新审查" className="rounded p-1 text-violet-800 hover:bg-violet-100"><X size={16} /></button></div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs"><div className="rounded bg-emerald-100 p-2 text-emerald-900"><b>新增</b><br />{updateReview.diff.added.join(", ") || "无"}</div><div className="rounded bg-amber-100 p-2 text-amber-900"><b>变更</b><br />{updateReview.diff.changed.join(", ") || "无"}</div><div className="rounded bg-rose-100 p-2 text-rose-900"><b>移除</b><br />{updateReview.diff.removed.join(", ") || "无"}</div></div>
              <p className="mt-3 text-xs text-violet-900">来源：{updateReview.remote.sourceUrl}。更新时脚本仍只保存，绝不自动执行。</p>
              <div className="mt-4 flex gap-2"><button onClick={() => void applyPackageUpdate()} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700">确认更新并创建备份</button><button onClick={() => setUpdateReview(null)} className="rounded-lg border border-violet-200 px-3 py-2 text-sm text-violet-800 hover:bg-violet-100">取消</button></div>
            </div>}
            {linkTarget && <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-sky-950">关联 GitHub 来源：{linkTarget.name}</h3><p className="mt-1 text-xs text-sky-800">Janet 会先下载并校验远端 Skill 身份一致；此步骤不会更新任何文件。</p></div><button onClick={() => setLinkTarget(null)} title="关闭" className="rounded p-1 text-sky-800 hover:bg-sky-100"><X size={16} /></button></div>
              <div className="mt-3 flex gap-2"><input value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://github.com/owner/repo/tree/main/skill-folder" className="min-w-0 flex-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-sky-500" /><button disabled={!linkUrl.trim()} onClick={() => void linkPackageSource()} className="shrink-0 rounded-lg bg-sky-600 px-3 py-1.5 text-xs text-white hover:bg-sky-700 disabled:opacity-50">校验并关联</button></div>
            </div>}
            {runTarget && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-start justify-between gap-3"><div><h3 className="font-medium text-emerald-950">运行 Skill：{runTarget.name}</h3><p className="mt-1 text-xs text-emerald-800">将创建一条独立的 Skill 执行记录；只向模型暴露此 Skill 声明的工具。</p></div><button onClick={() => setRunTarget(null)} title="取消" className="rounded p-1 text-emerald-800 hover:bg-emerald-100"><X size={16} /></button></div>
              <textarea value={runRequest} onChange={(event) => setRunRequest(event.target.value)} autoFocus placeholder="填写本次要完成的事，例如：列出当前授权工作区中的 Markdown 文件" className="mt-3 min-h-20 w-full rounded-lg border border-emerald-200 bg-white p-2 text-sm outline-none focus:border-emerald-500" />
              <div className="mt-3 flex gap-2"><button disabled={!runRequest.trim()} onClick={() => void runPackage()} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white hover:bg-emerald-700 disabled:opacity-50">开始运行</button><button onClick={() => setRunTarget(null)} className="rounded-lg border border-emerald-200 px-3 py-2 text-sm text-emerald-800 hover:bg-emerald-100">取消</button></div>
            </div>}
            <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 p-3">
              <div className="text-sm font-medium text-sky-950">从 GitHub 在线导入</div><p className="mt-1 text-xs text-sky-800">粘贴公开 Skill 文件夹链接；Janet 审查 `SKILL.md` 及其中明确引用的 resources/scripts，脚本绝不自动执行。</p>
              <div className="mt-2 flex gap-2"><input value={githubUrl} onChange={(event) => setGithubUrl(event.target.value)} placeholder="https://github.com/owner/repo/tree/main/skill-folder" className="min-w-0 flex-1 rounded-lg border border-sky-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-sky-500" /><button disabled={!githubUrl.trim()} onClick={() => void inspectRemotePackage()} className="shrink-0 rounded-lg border border-sky-300 px-2.5 py-1.5 text-xs text-sky-800 hover:bg-sky-100 disabled:opacity-50">在线审查</button></div>
              {remoteReview && (() => { const skill = parseSkillPackage("github", remoteReview.skillMd); return <div className="mt-3 rounded-lg border border-sky-200 bg-white p-3"><div className="flex justify-between gap-2"><div><div className="font-medium text-sky-950">{skill.name}</div><div className="mt-1 text-xs text-gray-500 break-all">来源：{remoteReview.sourceUrl}</div></div><button onClick={() => setRemoteReview(null)} title="关闭" className="text-sky-800"><X size={16} /></button></div><p className="mt-2 text-sm text-gray-700">{skill.description}</p><p className="mt-2 text-xs text-sky-900">申请工具：{skill.allowedTools.length ? skill.allowedTools.join("、") : "未声明"}</p><p className="mt-1 text-xs text-sky-900">本次导入文件：{remoteReview.files.join("、")}</p>{remoteReview.unavailableResources.length > 0 && <p className="mt-1 text-xs text-amber-800">未找到的示例/引用路径，已跳过：{remoteReview.unavailableResources.join("、")}</p>}{remoteReview.resources.some((item) => item.kind === "script") && <p className="mt-1 text-xs text-orange-800">检测到脚本：仅保存供审查，Janet 不会自动执行。</p>}<button onClick={() => void installRemotePackage()} className="mt-3 rounded-lg bg-sky-600 px-3 py-2 text-sm text-white hover:bg-sky-700">确认安装到 Janet</button></div>; })()}
            </div>
            {packages.length === 0 ? <p className="text-sm text-gray-500">尚未发现 Skill 包。</p> : <div className="space-y-3">
              {packages.map((skill) => <article key={skill.path} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className="font-medium text-gray-800">{skill.name}</h3><span className={`rounded-full px-2 py-0.5 text-xs ${skill.enabled ? "bg-emerald-100 text-emerald-700" : "bg-gray-200 text-gray-600"}`}>{skill.enabled ? "已启用" : "已停用"}</span></div><p className="mt-1 text-sm text-gray-600">{skill.description}</p><p className="mt-2 break-all text-xs text-gray-400">{skill.path}\SKILL.md</p><div className="mt-2 flex flex-wrap gap-1">{skill.allowedTools.length ? skill.allowedTools.map((tool) => <span key={tool} className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{tool}</span>) : <span className="text-xs text-gray-400">未声明工具</span>}{skill.hasScripts && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700">含脚本说明</span>}{skill.hasReferences && <span className="rounded bg-purple-50 px-1.5 py-0.5 text-xs text-purple-700">含参考资料</span>}</div></div>
                  <div className="flex shrink-0 items-start gap-1">{skill.sourceUrl ? <button disabled={checkingUpdateId === skill.id} onClick={() => void inspectPackageUpdate(skill)} title="检查 GitHub 更新" className="rounded border border-violet-200 px-2 py-1 text-xs text-violet-700 hover:bg-violet-50 disabled:opacity-50">{checkingUpdateId === skill.id ? "检查中…" : "检查更新"}</button> : <button onClick={() => { setLinkTarget(skill); setLinkUrl(""); }} title="关联 GitHub 来源以检查更新" className="rounded border border-sky-200 px-2 py-1 text-xs text-sky-700 hover:bg-sky-50">关联来源</button>}{skill.lastBackupId && <button onClick={() => void restorePackageBackup(skill)} title="恢复最新备份" className="rounded border border-amber-200 px-2 py-1 text-xs text-amber-800 hover:bg-amber-50">恢复备份</button>}<button disabled={!skill.enabled} onClick={() => { setRunTarget(skill); setRunRequest(""); }} title={skill.enabled ? "运行 Skill" : "请先启用"} className="rounded border border-emerald-200 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40">运行</button><button onClick={() => void togglePackage(skill)} title={skill.enabled ? "停用" : "启用"} className="rounded p-2 text-gray-600 hover:bg-white"><Power size={16} /></button><button onClick={() => void removePackage(skill)} title="删除" className="rounded p-2 text-red-500 hover:bg-white"><Trash2 size={16} /></button></div></div>
              </article>)}
            </div>}
          </section>

          {pluginSkills.length > 0 && <section className="mb-8 rounded-xl border border-cyan-200 bg-cyan-50 p-5">
            <h2 className="flex items-center gap-2 font-medium text-cyan-950"><Puzzle size={17} />来自已启用 Plugin 的 Skill</h2>
            <p className="mt-1 text-xs text-cyan-800">这些 Skill 随 Plugin 的启用状态同步；停用或删除 Plugin 后会自动从运行时移除。</p>
            <div className="mt-3 space-y-3">{pluginSkills.map((item) => {
              const runtimeSkill = pluginEmbeddedSkillToRuntimeSkill(item);
              return <article key={`${item.plugin.id}-${item.skill.id}`} className="rounded-lg border border-cyan-100 bg-white p-3">
                <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h3 className="font-medium text-gray-800">{item.skill.name}</h3><span className="rounded-full bg-cyan-100 px-2 py-0.5 text-xs text-cyan-700">Plugin：{item.plugin.name}</span></div><p className="mt-1 text-sm text-gray-600">{item.skill.description}</p><p className="mt-2 break-all text-xs text-gray-400">{item.skill.path}\\SKILL.md</p><div className="mt-2 flex flex-wrap gap-1">{item.skill.allowedTools.length ? item.skill.allowedTools.map((tool) => <span key={tool} className="rounded bg-blue-50 px-1.5 py-0.5 text-xs text-blue-700">{tool}</span>) : <span className="text-xs text-gray-400">未声明工具</span>}</div></div><button onClick={() => { setRunTarget(runtimeSkill); setRunRequest(""); }} className="shrink-0 rounded border border-emerald-200 px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50">运行</button></div>
              </article>;
            })}</div>
          </section>}

          <section className="mb-8 rounded-xl border border-violet-200 bg-violet-50 p-5">
            <h2 className="flex items-center gap-2 font-medium text-violet-950"><Puzzle size={17} />自然语言创建 Skill</h2>
            <p className="mt-1 text-xs text-violet-800">描述你想反复完成的工作。Janet 只会生成 `SKILL.md` 草稿，必须经过你的审查和安装才会生效。</p>
            <textarea value={generationRequest} onChange={(event) => setGenerationRequest(event.target.value)} placeholder="例如：创建一个只读的项目文档检查 Skill，列出 Markdown 文件并找出包含 TODO 的文件。" className="mt-3 min-h-20 w-full rounded-lg border border-violet-200 bg-white p-2 text-sm outline-none focus:border-violet-500" />
            <button disabled={generating || generationRequest.trim().length < 4} onClick={() => void createDraft()} className="mt-3 rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700 disabled:opacity-50">{generating ? "正在生成草稿…" : "生成 Skill 草稿"}</button>
            {generatedDraft && <div className="mt-4 rounded-lg border border-violet-200 bg-white p-3"><div className="mb-2 text-sm font-medium text-violet-950">待审查草稿</div><textarea value={generatedDraft} onChange={(event) => setGeneratedDraft(event.target.value)} className="min-h-72 w-full rounded border border-gray-200 p-2 font-mono text-xs outline-none focus:border-violet-500" /><div className="mt-3 flex items-center gap-2"><button onClick={() => void installGeneratedDraft()} className="rounded-lg bg-violet-600 px-3 py-2 text-sm text-white hover:bg-violet-700">确认安装此草稿</button><button onClick={() => setGeneratedDraft("")} className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">丢弃</button></div></div>}
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {skills.map((skill) => (
              <button
                key={skill.id}
                onClick={() => navigate(skill.path)}
                className={`group relative flex items-start gap-4 p-5 rounded-xl border bg-gradient-to-br ${skill.color} text-left transition-all hover:shadow-md hover:scale-[1.02] active:scale-[0.98]`}
              >
                <span className="text-3xl mt-0.5">{skill.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-800">{skill.title}</span>
                    {skill.badge && (
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-janet-500 text-white font-medium">
                        {skill.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-500 mt-1">{skill.desc}</p>
                </div>
                <ChevronRight
                  size={18}
                  className="text-gray-400 mt-1 transition-transform group-hover:translate-x-1"
                />
              </button>
            ))}

            {/* 更多技能占位 */}
            <div className="flex items-start gap-4 p-5 rounded-xl border-2 border-dashed border-gray-200 text-left opacity-50">
              <span className="text-3xl mt-0.5">🧩</span>
              <div>
                <span className="font-medium text-gray-400">更多技能</span>
                <p className="text-sm text-gray-400 mt-1">持续开发中...</p>
              </div>
            </div>
          </div>

          {taskCount === 0 && scheduleStats.total === 0 && (
            <div className="mt-8 p-4 bg-blue-50 border border-blue-200 rounded-xl">
              <div className="flex items-center gap-2 mb-1">
                <Clock size={16} className="text-blue-500" />
                <span className="text-sm font-medium text-blue-700">快速开始</span>
              </div>
              <p className="text-sm text-blue-600">
                点击「定时任务」创建你的第一个定时推送，比如每天早上 9 点收到 AI 资讯摘要
              </p>
              <div className="flex items-center gap-2 mb-1 mt-3">
                <Calendar size={16} className="text-blue-500" />
                <span className="text-sm font-medium text-blue-700">日程管理</span>
              </div>
              <p className="text-sm text-blue-600">
                在对话中和 Janet 说"帮我记一下，6月1日提醒我带伞"即可自动记录日程
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
