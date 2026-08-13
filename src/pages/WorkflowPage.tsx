import { useState } from "react";
import { useEffect } from "react";
import {
  GitBranch,
  Plus,
  Play,
  Pause,
  Trash2,
  Zap,
  Bot,
  GitFork,
  MousePointer,
  CheckCircle,
} from "lucide-react";
import { useWorkflowStore, WorkflowNode, type WorkflowTemplate } from "@/stores/workflowStore";
import { runReadOnlyWorkflow, type WorkflowRunResult } from "@/runtime/workflow/executor";
import { listWorkflowRuns, type StoredWorkflowRun } from "@/runtime/workflow/repository";
import { useNavigate } from "react-router-dom";

const nodeTypes = [
  { type: "trigger", icon: Zap, label: "触发器", color: "bg-yellow-100 text-yellow-700" },
  { type: "ai", icon: Bot, label: "AI 节点", color: "bg-blue-100 text-blue-700" },
  { type: "condition", icon: GitFork, label: "条件分支", color: "bg-purple-100 text-purple-700" },
  { type: "action", icon: MousePointer, label: "执行动作", color: "bg-green-100 text-green-700" },
  { type: "end", icon: CheckCircle, label: "结束", color: "bg-gray-100 text-gray-700" },
];

export default function WorkflowPage() {
  const navigate = useNavigate();
  const { workflows, createWorkflow, deleteWorkflow, toggleWorkflow } =
    useWorkflowStore();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWorkflowName, setNewWorkflowName] = useState("");
  const [newWorkflowDesc, setNewWorkflowDesc] = useState("");
  const [newWorkflowTemplate, setNewWorkflowTemplate] = useState<WorkflowTemplate>("system_info");
  const [selectedWorkflow, setSelectedWorkflow] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<WorkflowRunResult | null>(null);
  const [running, setRunning] = useState(false);
  const [recentRuns, setRecentRuns] = useState<StoredWorkflowRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);

  const handleCreateWorkflow = () => {
    if (!newWorkflowName.trim()) return;
    const id = createWorkflow(newWorkflowName, newWorkflowDesc, newWorkflowTemplate);
    setShowCreateModal(false);
    setNewWorkflowName("");
    setNewWorkflowDesc("");
    setNewWorkflowTemplate("system_info");
    setSelectedWorkflow(id);
  };

  const currentWorkflow = workflows.find((w) => w.id === selectedWorkflow);

  const loadRecentRuns = async (workflowId: string) => {
    setRunsLoading(true);
    try { setRecentRuns(await listWorkflowRuns(workflowId, 8)); }
    finally { setRunsLoading(false); }
  };

  useEffect(() => {
    if (!selectedWorkflow) { setRecentRuns([]); return; }
    void loadRecentRuns(selectedWorkflow);
  }, [selectedWorkflow]);

  const runWorkflow = async () => {
    if (!currentWorkflow) return;
    setRunning(true); setRunResult(null);
    try { setRunResult(await runReadOnlyWorkflow(currentWorkflow)); }
    finally { setRunning(false); }
    await loadRecentRuns(currentWorkflow.id);
  };

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-3 bg-white border-b border-gray-200">
        <div className="flex items-center gap-3">
          <GitBranch size={20} className="text-janet-500" />
          <h1 className="font-semibold text-gray-800">工作流</h1>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
        >
          <Plus size={16} />
          新建工作流
        </button>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* 左侧工作流列表 */}
        <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
          <div className="p-3">
            <h2 className="text-xs font-medium text-gray-500 mb-2">
              我的工作流 ({workflows.length})
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-3 space-y-2">
            {workflows.length === 0 && (
              <p className="text-sm text-gray-400 text-center py-4">
                还没有工作流
              </p>
            )}
            {workflows.map((workflow) => (
              <div
                key={workflow.id}
                onClick={() => setSelectedWorkflow(workflow.id)}
                className={`p-3 rounded-lg cursor-pointer transition-colors ${
                  selectedWorkflow === workflow.id
                    ? "bg-janet-50 border border-janet-200"
                    : "bg-gray-50 hover:bg-gray-100 border border-transparent"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-medium text-sm text-gray-800 truncate">
                    {workflow.name}
                  </h3>
                  {workflow.active ? (
                    <span className="w-2 h-2 bg-green-500 rounded-full" />
                  ) : (
                    <span className="w-2 h-2 bg-gray-300 rounded-full" />
                  )}
                </div>
                <p className="text-xs text-gray-500 mt-1 truncate">
                  {workflow.description || "无描述"}
                </p>
                <div className="flex items-center gap-1 mt-2">
                  <span className="text-xs text-gray-400">
                    {workflow.nodes.length} 个节点
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 右侧工作流编辑器 */}
        <div className="flex-1 bg-gray-50 flex flex-col">
          {currentWorkflow ? (
            <>
              {/* 工具栏 */}
              <div className="flex items-center justify-between px-4 py-2 bg-white border-b border-gray-200">
                <div className="flex items-center gap-2">
                  <h2 className="font-medium text-sm text-gray-800">
                    {currentWorkflow.name}
                  </h2>
                  <button
                    onClick={() => toggleWorkflow(currentWorkflow.id)}
                    className={`flex items-center gap-1 px-2 py-1 text-xs rounded-lg transition-colors ${
                      currentWorkflow.active
                        ? "bg-green-100 text-green-700"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {currentWorkflow.active ? (
                      <>
                        <Pause size={12} />
                        运行中
                      </>
                    ) : (
                      <>
                        <Play size={12} />
                        已暂停
                      </>
                    )}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={runWorkflow} disabled={running || !currentWorkflow.active} className="flex items-center gap-1 px-2 py-1 text-xs rounded-lg bg-janet-500 text-white disabled:opacity-50">
                    <Play size={12} /> {running ? "执行中" : "立即执行"}
                  </button>
                  <button
                    onClick={() => deleteWorkflow(currentWorkflow.id)}
                    className="p-1.5 hover:bg-red-50 text-red-500 rounded-lg transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {/* 画布区域 */}
              <div className="flex-1 relative overflow-auto p-6">
                {runResult && <div className={`mb-3 p-3 rounded-lg text-sm ${runResult.status === "succeeded" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                  <div className="font-medium">执行结果：{runResult.status}</div>
                  {runResult.steps.map((step) => <div key={step.nodeId}>{step.label} · {step.status} · {step.detail}</div>)}
                  {runResult.confirmationTaskId && <button onClick={() => navigate("/agent-tasks")} className="mt-2 rounded bg-amber-600 px-2 py-1 text-xs text-white">打开智能体任务并确认</button>}
                </div>}
                <section className="mb-3 rounded-xl border border-gray-200 bg-white p-3 text-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="font-medium text-gray-800">最近运行记录</h3>
                    <button onClick={() => void loadRecentRuns(currentWorkflow.id)} className="text-xs text-janet-600 hover:underline">
                      {runsLoading ? "加载中…" : "刷新"}
                    </button>
                  </div>
                  {recentRuns.length === 0 ? (
                    <p className="text-xs text-gray-500">尚无运行记录。每次执行都会保存节点状态和追踪信息。</p>
                  ) : (
                    <div className="space-y-2">
                      {recentRuns.map((run) => (
                        <div key={run.id} className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-medium">{run.status}</span>
                            <span>{new Date(run.startedAt).toLocaleString("zh-CN", { hour12: false })}</span>
                          </div>
                          <div className="mt-1 truncate">追踪：{run.traceId} · {run.steps.length} 个节点</div>
                          {run.confirmationTaskId && <button onClick={() => navigate("/agent-tasks")} className="mt-1 text-amber-700 hover:underline">打开待确认任务</button>}
                          {run.error && <div className="mt-1 text-red-600">{run.error}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <div className="min-w-[600px] min-h-[400px] bg-white rounded-xl border border-gray-200 relative">
                  {/* 节点工具栏 */}
                  <div className="absolute top-4 left-4 flex flex-col gap-2">
                    {nodeTypes.map((nodeType) => (
                      <div
                        key={nodeType.type}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-grab ${nodeType.color}`}
                        title={nodeType.label}
                      >
                        <nodeType.icon size={14} />
                        <span className="text-xs">{nodeType.label}</span>
                      </div>
                    ))}
                  </div>

                  {/* 节点渲染 */}
                  {currentWorkflow.nodes.map((node) => (
                    <WorkflowNodeComponent
                      key={node.id}
                      node={node}
                    />
                  ))}

                  {/* 连接线 */}
                  <svg className="absolute inset-0 w-full h-full pointer-events-none">
                    {currentWorkflow.edges.map((edge) => {
                      const source = currentWorkflow.nodes.find(
                        (n) => n.id === edge.source
                      );
                      const target = currentWorkflow.nodes.find(
                        (n) => n.id === edge.target
                      );
                      if (!source || !target) return null;
                      return (
                        <g key={edge.id}>
                          <line
                            x1={source.position.x + 60}
                            y1={source.position.y + 20}
                            x2={target.position.x + 60}
                            y2={target.position.y + 20}
                            stroke="#cbd5e1"
                            strokeWidth="2"
                            markerEnd="url(#arrowhead)"
                          />
                          {edge.label && (
                            <text
                              x={(source.position.x + target.position.x + 120) / 2}
                              y={(source.position.y + target.position.y + 32) / 2 - 6}
                              fill={edge.label === "true" ? "#15803d" : "#b91c1c"}
                              fontSize="12"
                              textAnchor="middle"
                            >
                              {edge.label === "true" ? "是" : edge.label === "false" ? "否" : edge.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    <defs>
                      <marker
                        id="arrowhead"
                        markerWidth="10"
                        markerHeight="7"
                        refX="9"
                        refY="3.5"
                        orient="auto"
                      >
                        <polygon
                          points="0 0, 10 3.5, 0 7"
                          fill="#cbd5e1"
                        />
                      </marker>
                    </defs>
                  </svg>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <GitBranch size={48} className="text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">选择一个工作流或创建新的工作流</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 创建弹窗 */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[400px] p-6">
            <h2 className="text-lg font-medium text-gray-800 mb-4">
              新建工作流
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  模板
                </label>
                <select
                  value={newWorkflowTemplate}
                  onChange={(event) => setNewWorkflowTemplate(event.target.value as WorkflowTemplate)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                >
                  <option value="system_info">只读示例：查看系统信息</option>
                  <option value="draft_confirmation">受控写入示例：创建草稿并等待确认</option>
                  <option value="ai_decision">AI 判断示例：按 true / false 分支</option>
                </select>
                <p className="mt-1 text-xs text-gray-500">
                  草稿会在已授权工作区内创建；执行后必须到“智能体任务”页确认。AI 节点只生成文本或布尔判断，不能直接调用工具。
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  名称
                </label>
                <input
                  type="text"
                  value={newWorkflowName}
                  onChange={(e) => setNewWorkflowName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="例如：日报自动生成"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  描述
                </label>
                <textarea
                  value={newWorkflowDesc}
                  onChange={(e) => setNewWorkflowDesc(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400 resize-none"
                  placeholder="描述这个工作流的作用..."
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  onClick={handleCreateWorkflow}
                  disabled={!newWorkflowName.trim()}
                  className="flex-1 py-2 bg-janet-500 text-white rounded-lg hover:bg-janet-600 disabled:opacity-50"
                >
                  创建
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function WorkflowNodeComponent({ node }: { node: WorkflowNode }) {
  const nodeType = nodeTypes.find((t) => t.type === node.type);

  return (
    <div
      className="absolute w-[120px] bg-white rounded-lg border-2 border-gray-200 shadow-sm p-3 cursor-move hover:border-janet-300 transition-colors"
      style={{
        left: node.position.x,
        top: node.position.y,
      }}
    >
      <div className="flex items-center gap-2">
        {nodeType && (
          <div className={`p-1 rounded ${nodeType.color}`}>
            <nodeType.icon size={12} />
          </div>
        )}
        <span className="text-xs font-medium text-gray-700 truncate">
          {node.label}
        </span>
      </div>
    </div>
  );
}
