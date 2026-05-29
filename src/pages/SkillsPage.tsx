import { useState, useEffect, useCallback } from "react";
import {
  Puzzle,
  Plus,
  Clock,
  Trash2,
  Play,
  Pause,
  X,
} from "lucide-react";
import {
  loadTasks,
  saveTasks,
  typeToLabel,
  type TaskItem,
  type TaskType,
  type ContentFormat,
  generateTaskId,
} from "@/services/taskManager";
import { type ContentProvider } from "@/services/dynamicContentService";

const taskTypeOptions: { value: TaskType; label: string }[] = [
  { value: "once", label: "一次性" },
  { value: "daily", label: "每天" },
  { value: "workday", label: "工作日" },
  { value: "holiday", label: "周末" },
  { value: "weekly", label: "每周" },
];

const providerOptions: {
  value: ContentProvider;
  label: string;
  icon: string;
  desc: string;
}[] = [
  { value: "ai_news", label: "AI 资讯", icon: "📰", desc: "昨天 AI 圈 3-5 条大事" },
  { value: "github_trending", label: "GitHub 热门", icon: "🔥", desc: "本周热门项目 Top 5" },
  { value: "weather", label: "天气简报", icon: "🌤️", desc: "本地+上海天气播报" },
];

function nowDateTimeStr(): string {
  const n = new Date();
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

export default function SkillsPage() {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTask, setNewTask] = useState<{
    title: string;
    type: TaskType;
    time: string;
    content: string;
    provider: ContentProvider | "";
    format: ContentFormat;
  }>({
    title: "",
    type: "daily",
    time: "09:00",
    content: "",
    provider: "",
    format: "detailed",
  });

  const fetchTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const list = await loadTasks();
      setTasks(list);
    } catch (e) {
      console.error("[SkillsPage] 加载任务失败:", e);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleAddTask = async () => {
    if (!newTask.title || !newTask.time) return;
    const task: TaskItem = {
      id: generateTaskId(),
      title: newTask.title,
      type: newTask.type,
      time: newTask.type === "once" ? newTask.time.replace("T", " ").slice(0, 16) : newTask.time.slice(0, 5),
      content: newTask.content || newTask.title,
      provider: newTask.provider || undefined,
      format: newTask.provider ? newTask.format : undefined,
      source: "user",
      enabled: true,
      done: false,
      last_triggered: "",
      created_at: nowDateTimeStr(),
    };
    const updated = [...tasks, task];
    setTasks(updated);
    await saveTasks(updated);
    setShowAddForm(false);
    setNewTask({ title: "", type: "daily", time: "09:00", content: "", provider: "", format: "detailed" });
  };

  const handleToggleTask = async (taskId: string) => {
    const updated = tasks.map((t) =>
      t.id === taskId ? { ...t, enabled: !t.enabled } : t
    );
    setTasks(updated);
    await saveTasks(updated);
  };

  const handleDeleteTask = async (taskId: string) => {
    const updated = tasks.filter((t) => t.id !== taskId);
    setTasks(updated);
    await saveTasks(updated);
  };

  const formatTaskTime = (task: TaskItem): string => {
    if (task.type === "once") {
      return task.time.replace(
        /(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/,
        (_, _y, m, d, h, min) => `${parseInt(m)}月${parseInt(d)}日 ${h}:${min}`
      );
    }
    return `${typeToLabel(task.type)} ${task.time}`;
  };

  const activeCount = tasks.filter((t) => t.enabled && !t.done).length;
  const pausedCount = tasks.filter((t) => !t.enabled && !t.done).length;

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-3 bg-white border-b border-gray-200">
        <div className="flex items-center gap-3">
          <Puzzle size={20} className="text-janet-500" />
          <h1 className="font-semibold text-gray-800">技能</h1>
        </div>
        <button
          onClick={() => setShowAddForm(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
        >
          <Plus size={16} />
          新建定时任务
        </button>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* 状态概览 */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg text-sm">
              <Clock size={14} />
              <span>{activeCount} 个生效中</span>
            </div>
            {pausedCount > 0 && (
              <div className="flex items-center gap-2 px-4 py-2 bg-yellow-50 text-yellow-700 rounded-lg text-sm">
                <Pause size={14} />
                <span>{pausedCount} 个已暂停</span>
              </div>
            )}
            <div className="flex items-center gap-2 px-4 py-2 bg-gray-50 text-gray-500 rounded-lg text-sm">
              <span>定时任务会在设定时间自动推送消息到程序内和 Telegram</span>
            </div>
          </div>

          {/* 任务列表 */}
          {loadingTasks ? (
            <div className="text-center py-8 text-gray-500">加载中...</div>
          ) : tasks.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
              <Clock size={48} className="text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500 mb-2">还没有定时任务</p>
              <p className="text-sm text-gray-400 mb-4">
                点击右上角"新建定时任务"添加第一个任务
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {tasks
                .filter((t) => !t.done)
                .map((task) => (
                  <div
                    key={task.id}
                    className={`flex items-center gap-3 p-4 rounded-xl border transition-colors ${
                      task.enabled
                        ? "bg-white border-gray-200"
                        : "bg-gray-50 border-gray-100"
                    }`}
                  >
                    <div
                      className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                        task.enabled ? "bg-green-400" : "bg-gray-300"
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`font-medium text-sm ${
                            task.enabled ? "text-gray-800" : "text-gray-400"
                          }`}
                        >
                          {task.title}
                        </span>
                        {task.provider === "github_trending" && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700">
                            🔥 GitHub
                          </span>
                        )}
                        {task.provider === "ai_news" && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                            📰 AI资讯
                          </span>
                        )}
                        {task.provider === "weather" && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-sky-100 text-sky-700">
                            🌤️ 天气
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs mt-1 ${
                          task.enabled ? "text-gray-500" : "text-gray-400"
                        }`}
                      >
                        {formatTaskTime(task)}
                        {task.content && task.content !== task.title
                          ? ` · ${task.content}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        onClick={() => handleToggleTask(task.id)}
                        className={`p-1.5 rounded-lg transition-colors ${
                          task.enabled
                            ? "hover:bg-yellow-50 text-gray-500 hover:text-yellow-600"
                            : "hover:bg-green-50 text-gray-500 hover:text-green-600"
                        }`}
                        title={task.enabled ? "暂停" : "恢复"}
                      >
                        {task.enabled ? (
                          <Pause size={14} />
                        ) : (
                          <Play size={14} />
                        )}
                      </button>
                      <button
                        onClick={() => handleDeleteTask(task.id)}
                        className="p-1.5 hover:bg-red-50 text-gray-500 hover:text-red-500 rounded-lg transition-colors"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* 新建任务弹窗 */}
      {showAddForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[420px] max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-gray-800">新建定时任务</h2>
              <button
                onClick={() => setShowAddForm(false)}
                className="p-1 hover:bg-gray-100 rounded"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  任务名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newTask.title}
                  onChange={(e) =>
                    setNewTask((prev) => ({ ...prev, title: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="例如：按时吃饭"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  周期类型 <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {taskTypeOptions.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() =>
                        setNewTask((prev) => ({ ...prev, type: opt.value }))
                      }
                      className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                        newTask.type === opt.value
                          ? "border-janet-500 bg-janet-50 text-janet-700"
                          : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  内容源
                </label>
                <p className="text-xs text-gray-400 mb-2">
                  选择后，推送时自动获取最新内容；不选则推送自定义内容
                </p>
                <div className="space-y-2">
                  {providerOptions.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() =>
                        setNewTask((prev) => ({
                          ...prev,
                          provider: prev.provider === opt.value ? "" : opt.value,
                        }))
                      }
                      className={`w-full flex items-center gap-3 p-3 rounded-lg border text-left transition-colors ${
                        newTask.provider === opt.value
                          ? "border-janet-500 bg-janet-50"
                          : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <span className="text-xl">{opt.icon}</span>
                      <div>
                        <div className="text-sm font-medium text-gray-800">{opt.label}</div>
                        <div className="text-xs text-gray-500">{opt.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
              {newTask.provider && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    推送格式
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setNewTask((prev) => ({ ...prev, format: "detailed" }))}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        newTask.format === "detailed"
                          ? "border-janet-500 bg-janet-50"
                          : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <div className="text-sm font-medium text-gray-800">详细版</div>
                      <div className="text-xs text-gray-500 mt-0.5">多行展示，带图标和分类信息</div>
                    </button>
                    <button
                      onClick={() => setNewTask((prev) => ({ ...prev, format: "compact" }))}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        newTask.format === "compact"
                          ? "border-janet-500 bg-janet-50"
                          : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <div className="text-sm font-medium text-gray-800">紧凑版</div>
                      <div className="text-xs text-gray-500 mt-0.5">单行条目，【名称】【简介】格式</div>
                    </button>
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  时间 <span className="text-red-500">*</span>
                </label>
                <input
                  type={newTask.type === "once" ? "datetime-local" : "time"}
                  value={newTask.time}
                  onChange={(e) =>
                    setNewTask((prev) => ({ ...prev, time: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                />
                {newTask.type === "once" && (
                  <p className="text-xs text-gray-400 mt-1">
                    一次性任务需要选择日期和时间
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  提醒内容
                </label>
                <input
                  type="text"
                  value={newTask.content}
                  onChange={(e) =>
                    setNewTask((prev) => ({ ...prev, content: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="推送时显示的内容（可选，默认同任务名称）"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowAddForm(false)}
                  className="flex-1 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  onClick={handleAddTask}
                  disabled={!newTask.title || !newTask.time}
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
