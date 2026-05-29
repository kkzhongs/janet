import { useState, useEffect, useCallback } from "react";
import {
  Grid3X3,
  Plus,
  ExternalLink,
  Trash2,
  Clock,
  Webhook,
  AppWindow,
  Wand2,
  Play,
  Pause,
  X,
} from "lucide-react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  loadTasks,
  saveTasks,
  typeToLabel,
  type TaskItem,
  type TaskType,
  generateTaskId,
} from "@/services/taskManager";

// 应用/集成定义
interface App {
  id: string;
  name: string;
  description: string;
  icon: string;
  type: "shortcut" | "webhook" | "schedule" | "generated";
  config: Record<string, string>;
  createdAt: number;
}

interface AppState {
  apps: App[];
  addApp: (app: Omit<App, "id" | "createdAt">) => void;
  deleteApp: (id: string) => void;
}

const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      apps: [
        {
          id: "shortcut-1",
          name: "打开下载文件夹",
          description: "一键打开系统下载目录",
          icon: "📂",
          type: "shortcut",
          config: { path: "~/Downloads", url: "" },
          createdAt: Date.now(),
        },
        {
          id: "webhook-1",
          name: "接收 GitHub 通知",
          description: "监听 GitHub Webhook 事件",
          icon: "🔗",
          type: "webhook",
          config: { url: "https://api.github.com/events", path: "" },
          createdAt: Date.now(),
        },
      ],
      addApp: (app) =>
        set((state) => ({
          apps: [
            ...state.apps,
            { ...app, id: `app-${Date.now()}`, createdAt: Date.now() },
          ],
        })),
      deleteApp: (id) =>
        set((state) => ({
          apps: state.apps.filter((a) => a.id !== id),
        })),
    }),
    { name: "janet-apps" }
  )
);

const appTypeConfig = {
  shortcut: { icon: AppWindow, label: "快捷方式", color: "bg-blue-100 text-blue-700" },
  webhook: { icon: Webhook, label: "Webhook", color: "bg-purple-100 text-purple-700" },
  schedule: { icon: Clock, label: "定时任务", color: "bg-green-100 text-green-700" },
  generated: { icon: Wand2, label: "生成应用", color: "bg-orange-100 text-orange-700" },
};

const taskTypeOptions: { value: TaskType; label: string }[] = [
  { value: "once", label: "一次性" },
  { value: "daily", label: "每天" },
  { value: "workday", label: "工作日" },
  { value: "holiday", label: "周末" },
  { value: "weekly", label: "每周" },
];

function nowDateTimeStr(): string {
  const n = new Date();
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

export default function AppsPage() {
  const { apps, addApp, deleteApp } = useAppStore();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newApp, setNewApp] = useState<Partial<App>>({
    name: "",
    description: "",
    icon: "🚀",
    type: "shortcut",
    config: {},
  });

  // 定时任务弹窗
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [showAddTaskForm, setShowAddTaskForm] = useState(false);
  const [newTask, setNewTask] = useState<{
    title: string;
    type: TaskType;
    time: string;
    content: string;
  }>({
    title: "",
    type: "daily",
    time: "09:00",
    content: "",
  });

  const fetchTasks = useCallback(async () => {
    setLoadingTasks(true);
    try {
      const list = await loadTasks();
      setTasks(list);
    } catch (e) {
      console.error("[AppsPage] 加载任务失败:", e);
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    if (showTaskModal) {
      fetchTasks();
    }
  }, [showTaskModal, fetchTasks]);

  const handleCreateApp = () => {
    if (!newApp.name) return;
    addApp(newApp as Omit<App, "id" | "createdAt">);
    setShowCreateModal(false);
    setNewApp({
      name: "",
      description: "",
      icon: "🚀",
      type: "shortcut",
      config: {},
    });
  };

  const handleAddTask = async () => {
    if (!newTask.title || !newTask.time) return;
    const task: TaskItem = {
      id: generateTaskId(),
      title: newTask.title,
      type: newTask.type,
      time: newTask.type === "once" ? newTask.time : newTask.time.slice(0, 5),
      content: newTask.content || newTask.title,
      source: "user",
      enabled: true,
      done: false,
      last_triggered: "",
      created_at: nowDateTimeStr(),
    };
    const updated = [...tasks, task];
    setTasks(updated);
    await saveTasks(updated);
    setShowAddTaskForm(false);
    setNewTask({ title: "", type: "daily", time: "09:00", content: "" });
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

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-3 bg-white border-b border-gray-200">
        <div className="flex items-center gap-3">
          <Grid3X3 size={20} className="text-janet-500" />
          <h1 className="font-semibold text-gray-800">应用中心</h1>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
        >
          <Plus size={16} />
          新建应用
        </button>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto">
          {/* 应用类型说明 */}
          <div className="grid grid-cols-4 gap-3 mb-6">
            {Object.entries(appTypeConfig).map(([key, config]) => (
              <div
                key={key}
                onClick={() => {
                  if (key === "schedule") {
                    setShowTaskModal(true);
                  }
                }}
                className={`bg-white rounded-xl border border-gray-200 p-4 text-center ${
                  key === "schedule"
                    ? "cursor-pointer hover:border-janet-400 hover:shadow-md transition-all"
                    : ""
                }`}
              >
                <div className={`inline-flex p-2 rounded-lg ${config.color} mb-2`}>
                  <config.icon size={18} />
                </div>
                <p className="text-sm font-medium text-gray-700">
                  {config.label}
                </p>
              </div>
            ))}
          </div>

          {/* 应用列表 */}
          <div className="space-y-3">
            {apps.length === 0 && (
              <div className="text-center py-12">
                <Grid3X3 size={48} className="text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">还没有应用</p>
              </div>
            )}
            {apps.map((app) => {
              const typeInfo = appTypeConfig[app.type];
              return (
                <div
                  key={app.id}
                  className="flex items-center gap-4 bg-white rounded-xl border border-gray-200 p-4 hover:border-janet-300 transition-colors"
                >
                  <div className="text-3xl">{app.icon}</div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium text-gray-800">{app.name}</h3>
                      <span
                        className={`px-2 py-0.5 text-xs rounded-full ${typeInfo.color}`}
                      >
                        {typeInfo.label}
                      </span>
                    </div>
                    <p className="text-sm text-gray-500 mt-0.5">
                      {app.description}
                    </p>
                    {Object.keys(app.config).length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        {Object.entries(app.config).map(([k, v]) => (
                          <span
                            key={k}
                            className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded"
                          >
                            {k}: {v}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors">
                      <ExternalLink size={16} />
                    </button>
                    <button
                      onClick={() => deleteApp(app.id)}
                      className="p-2 hover:bg-red-50 text-gray-500 hover:text-red-500 rounded-lg transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 创建应用弹窗 */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[450px] p-6">
            <h2 className="text-lg font-medium text-gray-800 mb-4">
              新建应用
            </h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  名称
                </label>
                <input
                  type="text"
                  value={newApp.name}
                  onChange={(e) =>
                    setNewApp((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="应用名称"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  描述
                </label>
                <input
                  type="text"
                  value={newApp.description}
                  onChange={(e) =>
                    setNewApp((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="应用描述"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  类型
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(appTypeConfig).map(([key, config]) => (
                    <button
                      key={key}
                      onClick={() =>
                        setNewApp((prev) => ({ ...prev, type: key as App["type"] }))
                      }
                      className={`flex items-center gap-2 p-2 rounded-lg border transition-colors ${
                        newApp.type === key
                          ? "border-janet-500 bg-janet-50"
                          : "border-gray-200 hover:bg-gray-50"
                      }`}
                    >
                      <config.icon size={14} />
                      <span className="text-sm">{config.label}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 py-2 border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  onClick={handleCreateApp}
                  disabled={!newApp.name}
                  className="flex-1 py-2 bg-janet-500 text-white rounded-lg hover:bg-janet-600 disabled:opacity-50"
                >
                  创建
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 定时任务管理弹窗 */}
      {showTaskModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[560px] max-h-[80vh] flex flex-col">
            {/* 弹窗头部 */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-green-100 text-green-700">
                  <Clock size={18} />
                </div>
                <div>
                  <h2 className="text-lg font-medium text-gray-800">定时任务</h2>
                  <p className="text-xs text-gray-500">
                    {tasks.filter((t) => t.enabled && !t.done).length} 个生效中
                    {tasks.filter((t) => !t.enabled && !t.done).length > 0
                      ? `，${tasks.filter((t) => !t.enabled && !t.done).length} 个已暂停`
                      : ""}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAddTaskForm(true)}
                  className="flex items-center gap-1 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
                >
                  <Plus size={14} />
                  新建
                </button>
                <button
                  onClick={() => setShowTaskModal(false)}
                  className="p-2 hover:bg-gray-100 rounded-lg text-gray-500 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* 弹窗内容 */}
            <div className="flex-1 overflow-y-auto p-6">
              {loadingTasks ? (
                <div className="text-center py-8 text-gray-500">加载中...</div>
              ) : tasks.length === 0 ? (
                <div className="text-center py-8">
                  <Clock size={48} className="text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500 mb-2">还没有定时任务</p>
                  <p className="text-sm text-gray-400">
                    点击右上角"新建"添加第一个任务
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {tasks
                    .filter((t) => !t.done)
                    .map((task) => (
                      <div
                        key={task.id}
                        className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                          task.enabled
                            ? "bg-white border-gray-200"
                            : "bg-gray-50 border-gray-100"
                        }`}
                      >
                        <div
                          className={`w-2 h-2 rounded-full flex-shrink-0 ${
                            task.enabled ? "bg-green-400" : "bg-gray-300"
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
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
                            className={`text-xs mt-0.5 ${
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
        </div>
      )}

      {/* 新建任务弹窗 */}
      {showAddTaskForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
          <div className="bg-white rounded-xl w-[420px] p-6">
            <h2 className="text-lg font-medium text-gray-800 mb-4">新建定时任务</h2>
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
                  onClick={() => setShowAddTaskForm(false)}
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
