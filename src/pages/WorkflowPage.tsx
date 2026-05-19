import { useState } from "react";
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
import { useWorkflowStore, WorkflowNode } from "@/stores/workflowStore";

const nodeTypes = [
  { type: "trigger", icon: Zap, label: "触发器", color: "bg-yellow-100 text-yellow-700" },
  { type: "ai", icon: Bot, label: "AI 节点", color: "bg-blue-100 text-blue-700" },
  { type: "condition", icon: GitFork, label: "条件分支", color: "bg-purple-100 text-purple-700" },
  { type: "action", icon: MousePointer, label: "执行动作", color: "bg-green-100 text-green-700" },
  { type: "end", icon: CheckCircle, label: "结束", color: "bg-gray-100 text-gray-700" },
];

export default function WorkflowPage() {
  const { workflows, createWorkflow, deleteWorkflow, toggleWorkflow } =
    useWorkflowStore();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWorkflowName, setNewWorkflowName] = useState("");
  const [newWorkflowDesc, setNewWorkflowDesc] = useState("");
  const [selectedWorkflow, setSelectedWorkflow] = useState<string | null>(null);

  const handleCreateWorkflow = () => {
    if (!newWorkflowName.trim()) return;
    const id = createWorkflow(newWorkflowName, newWorkflowDesc);
    setShowCreateModal(false);
    setNewWorkflowName("");
    setNewWorkflowDesc("");
    setSelectedWorkflow(id);
  };

  const currentWorkflow = workflows.find((w) => w.id === selectedWorkflow);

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
