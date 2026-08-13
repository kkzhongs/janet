import { useCallback, useEffect, useState } from "react";
import { Check, Pause, RefreshCw, X } from "lucide-react";
import { approveAndExecuteControlledConfirmation, approveAgentTaskConfirmation, cancelAgentTask, findPendingAgentTaskConfirmation, listAgentArtifacts, listAgentTasks, pauseAgentTask, rejectAgentTaskConfirmation, resumeReadOnlyAgentTask, type AgentArtifact, type AgentTask, type AgentTaskConfirmation } from "@/runtime/task";

type TaskCard = { task: AgentTask; confirmation: AgentTaskConfirmation | null };

export default function AgentTasksPage() {
  const [tasks, setTasks] = useState<TaskCard[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [artifacts, setArtifacts] = useState<AgentArtifact[]>([]);
  const refresh = useCallback(async () => {
    const loaded = await listAgentTasks();
    setTasks(await Promise.all(loaded.map(async (task) => {
      const step = task.steps.find((item) => item.status === "waiting_confirmation");
      return { task, confirmation: step ? await findPendingAgentTaskConfirmation(task.id, step.id) : null };
    })));
    setArtifacts(await listAgentArtifacts());
  }, []);
  useEffect(() => { refresh().catch((error) => setNotice(String(error))); }, [refresh]);
  async function perform(taskId: string, action: () => Promise<unknown>, message: string) {
    setBusyId(taskId);
    try { await action(); setNotice(message); await refresh(); }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setBusyId(null); }
  }
  return <div className="max-w-4xl mx-auto p-6 space-y-4">
    <div className="flex items-center justify-between"><div><h1 className="text-xl font-semibold text-gray-800">智能体任务</h1><p className="text-sm text-gray-500">查看计划、执行状态和需要你决定的操作。</p></div><button onClick={() => refresh().catch((error) => setNotice(String(error)))} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm"><RefreshCw size={15} />刷新</button></div>
    {notice && <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">{notice}</div>}
    {artifacts.length > 0 && <div className="rounded-xl border border-green-200 bg-green-50 p-4"><p className="text-sm font-medium text-green-900">已创建的草稿</p><ul className="mt-2 space-y-1 text-xs text-green-800">{artifacts.map((artifact) => <li key={artifact.stepId} className="break-all">{artifact.path}</li>)}</ul></div>}
    {tasks.length === 0 && <div className="rounded-xl border border-dashed border-gray-300 p-8 text-center text-gray-500">暂时没有智能体任务。</div>}
    {tasks.map(({ task, confirmation }) => {
      const waiting = task.steps.find((step) => step.status === "waiting_confirmation");
      const busy = busyId === task.id;
      return <section key={task.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-3"><div><p className="font-medium text-gray-800">{task.request}</p><p className="mt-1 text-xs text-gray-500">任务 {task.id} · 状态：{task.status}</p></div><span className="rounded-full bg-gray-100 px-2 py-1 text-xs text-gray-600">{task.steps.length} 步</span></div>
        <ol className="space-y-2 text-sm">{task.steps.map((step) => <li key={step.id} className="flex justify-between gap-4 rounded-lg bg-gray-50 px-3 py-2"><span>{step.sequence + 1}. {step.title}</span><span className="shrink-0 text-gray-500">{step.status}{step.requiresConfirmation ? step.status === "succeeded" ? " · 已确认执行" : step.status === "waiting_confirmation" ? " · 待确认" : " · 需确认" : ""}</span></li>)}</ol>
        {waiting && confirmation && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-sm font-medium text-amber-900">待确认：{waiting.title}</p><p className="mt-1 whitespace-pre-wrap text-xs text-amber-800">{confirmation.preview}</p><div className="mt-3 flex gap-2"><button disabled={busy} onClick={() => perform(task.id, () => ["write_draft", "create_schedule", "create_daily_report"].includes(waiting.toolName || "") ? approveAndExecuteControlledConfirmation(confirmation.id) : approveAgentTaskConfirmation(confirmation.id), waiting.toolName === "write_draft" ? "已按确认创建草稿。" : waiting.toolName === "create_schedule" ? "已按确认创建日程。" : waiting.toolName === "create_daily_report" ? "已按确认创建日报草稿。" : "已记录你的确认；该操作仍等待后续受控运行时。") } className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-sm text-white disabled:opacity-50"><Check size={15} />{waiting.toolName === "write_draft" ? "确认并创建草稿" : waiting.toolName === "create_schedule" ? "确认并创建日程" : waiting.toolName === "create_daily_report" ? "确认并创建日报" : "确认"}</button><button disabled={busy} onClick={() => perform(task.id, () => rejectAgentTaskConfirmation(confirmation.id), "已拒绝该步骤，并继续后续允许的只读步骤。") } className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-3 py-2 text-sm text-amber-900 disabled:opacity-50"><X size={15} />拒绝</button></div></div>}
        {["planning", "waiting_confirmation", "running"].includes(task.status) && <div className="flex gap-2"><button disabled={busy} onClick={() => perform(task.id, () => pauseAgentTask(task.id), "任务已暂停；不会再启动新的步骤。") } className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 disabled:opacity-50"><Pause size={15} />暂停</button><button disabled={busy} onClick={() => perform(task.id, () => cancelAgentTask(task.id), "任务已取消，待确认授权已失效。") } className="inline-flex items-center gap-1 rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 disabled:opacity-50"><X size={15} />取消任务</button></div>}
        {task.status === "paused" && <button disabled={busy} onClick={() => perform(task.id, () => resumeReadOnlyAgentTask(task.id), "已尝试恢复失败的只读步骤。") } className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 disabled:opacity-50"><Pause size={15} />恢复只读步骤</button>}
      </section>;
    })}
  </div>;
}
