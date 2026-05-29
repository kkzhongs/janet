import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Calendar,
  Trash2,
  Check,
  X,
  ArrowLeft,
  Edit3,
  Clock,
  AlertTriangle,
} from "lucide-react";
import {
  loadSchedules,
  saveSchedules,
  deleteSchedule,
  updateSchedule,
  type ScheduleItem,
  generateScheduleId,
} from "@/services/scheduleManager";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function nowDateTimeStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())} ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

function todayStr(): string {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}

function formatDateLabel(date: string): string {
  const today = todayStr();
  const tomorrow = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();

  if (date === today) return "今天";
  if (date === tomorrow) return "明天";

  const parts = date.split("-");
  return `${parseInt(parts[1])}月${parseInt(parts[2])}日`;
}

function formatFullDate(date: string): string {
  const parts = date.split("-");
  const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  return `${parseInt(parts[1])}月${parseInt(parts[2])}日 ${weekdays[d.getDay()]}`;
}

interface EditFormState {
  title: string;
  date: string;
  time: string;
  content: string;
}

export default function SchedulePage() {
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditFormState>({
    title: "",
    date: "",
    time: "09:00",
    content: "",
  });
  const [newSchedule, setNewSchedule] = useState<{
    title: string;
    date: string;
    time: string;
    content: string;
  }>({
    title: "",
    date: todayStr(),
    time: "09:00",
    content: "",
  });

  const fetchSchedules = useCallback(async () => {
    setLoading(true);
    try {
      const list = await loadSchedules();
      setSchedules(list);
    } catch (e) {
      console.error("[SchedulePage] 加载日程失败:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const handleAddSchedule = async () => {
    if (!newSchedule.title || !newSchedule.date) return;
    const item: ScheduleItem = {
      id: generateScheduleId(),
      title: newSchedule.title,
      date: newSchedule.date,
      time: newSchedule.time || "09:00",
      content: newSchedule.content || `📅 日程提醒：${newSchedule.title}`,
      remindBefore: 0,
      reminded: false,
      done: false,
      createdAt: nowDateTimeStr(),
    };
    const updated = [...schedules, item];
    setSchedules(updated);
    await saveSchedules(updated);
    setShowAddForm(false);
    setNewSchedule({ title: "", date: todayStr(), time: "09:00", content: "" });
  };

  const handleToggleDone = async (id: string) => {
    const schedule = schedules.find((s) => s.id === id);
    if (!schedule) return;
    const newDone = !schedule.done;
    const updated = schedules.map((s) =>
      s.id === id ? { ...s, done: newDone } : s
    );
    setSchedules(updated);
    await updateSchedule(id, { done: newDone });
  };

  const handleDelete = async (id: string) => {
    const updated = schedules.filter((s) => s.id !== id);
    setSchedules(updated);
    await deleteSchedule(id);
  };

  const handleStartEdit = (schedule: ScheduleItem) => {
    setEditingId(schedule.id);
    setEditForm({
      title: schedule.title,
      date: schedule.date,
      time: schedule.time,
      content: schedule.content,
    });
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    const updated = schedules.map((s) =>
      s.id === editingId
        ? {
            ...s,
            title: editForm.title,
            date: editForm.date,
            time: editForm.time,
            content: editForm.content || `📅 日程提醒：${editForm.title}`,
          }
        : s
    );
    setSchedules(updated);
    await updateSchedule(editingId, {
      title: editForm.title,
      date: editForm.date,
      time: editForm.time,
      content: editForm.content || `📅 日程提醒：${editForm.title}`,
    });
    setEditingId(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
  };

  const today = todayStr();

  const upcomingSchedules = schedules
    .filter((s) => !s.done && s.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  const overdueSchedules = schedules
    .filter((s) => !s.done && s.date < today)
    .sort((a, b) => b.date.localeCompare(a.date));

  const doneSchedules = schedules
    .filter((s) => s.done)
    .sort((a, b) => b.date.localeCompare(a.date));

  const todayCount = upcomingSchedules.filter((s) => s.date === today).length;
  const overdueCount = overdueSchedules.length;

  const groupByDate = (items: ScheduleItem[]) => {
    const groups: Record<string, ScheduleItem[]> = {};
    for (const item of items) {
      if (!groups[item.date]) groups[item.date] = [];
      groups[item.date].push(item);
    }
    return groups;
  };

  const upcomingGroups = groupByDate(upcomingSchedules);

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <button
          onClick={() => window.history.back()}
          className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <ArrowLeft size={18} className="text-gray-500" />
        </button>
        <Calendar size={20} className="text-janet-500" />
        <h1 className="font-semibold text-gray-800">日程管理</h1>
        <div className="flex-1" />
        <button
          onClick={() => setShowAddForm(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
        >
          <Plus size={16} />
          新建
        </button>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="flex items-center gap-4 flex-wrap">
            {todayCount > 0 && (
              <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-lg text-sm">
                <Calendar size={14} />
                <span>今天 {todayCount} 条日程</span>
              </div>
            )}
            {upcomingSchedules.length > 0 && (
              <div className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg text-sm">
                <Clock size={14} />
                <span>{upcomingSchedules.length} 条待办</span>
              </div>
            )}
            {overdueCount > 0 && (
              <div className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-700 rounded-lg text-sm">
                <AlertTriangle size={14} />
                <span>{overdueCount} 条已过期</span>
              </div>
            )}
          </div>

          {loading ? (
            <div className="text-center py-8 text-gray-500">加载中...</div>
          ) : schedules.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
              <Calendar size={48} className="text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500 mb-2">还没有日程</p>
              <p className="text-sm text-gray-400 mb-4">
                点击右上角"新建"添加日程，或在对话中和我说
              </p>
              <p className="text-xs text-gray-400">
                例如："帮我记一下，6月1日提醒我带伞"
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.keys(upcomingGroups).length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-500 mb-3 flex items-center gap-2">
                    <Clock size={14} />
                    即将到来
                  </h3>
                  <div className="space-y-2">
                    {Object.entries(upcomingGroups).map(([date, items]) => (
                      <div key={date}>
                        <div className="text-xs font-medium text-gray-400 mb-1.5 px-1">
                          {formatFullDate(date)}
                          {date === today && (
                            <span className="ml-2 text-blue-500">今天</span>
                          )}
                        </div>
                        {items.map((schedule) => (
                          <div
                            key={schedule.id}
                            className={`flex items-center gap-3 p-4 rounded-xl border transition-colors mb-2 ${
                              schedule.date === today
                                ? "bg-blue-50/50 border-blue-200"
                                : "bg-white border-gray-200"
                            } ${editingId === schedule.id ? "ring-2 ring-janet-300" : ""}`}
                          >
                            <button
                              onClick={() => handleToggleDone(schedule.id)}
                              className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
                                schedule.done
                                  ? "bg-green-400 border-green-400"
                                  : "border-gray-300 hover:border-janet-400"
                              }`}
                            >
                              {schedule.done && <Check size={12} className="text-white" />}
                            </button>

                            {editingId === schedule.id ? (
                              <div className="flex-1 space-y-2">
                                <input
                                  type="text"
                                  value={editForm.title}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({ ...prev, title: e.target.value }))
                                  }
                                  className="w-full px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                                />
                                <div className="flex gap-2">
                                  <input
                                    type="date"
                                    value={editForm.date}
                                    onChange={(e) =>
                                      setEditForm((prev) => ({ ...prev, date: e.target.value }))
                                    }
                                    className="flex-1 px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                                  />
                                  <input
                                    type="time"
                                    value={editForm.time}
                                    onChange={(e) =>
                                      setEditForm((prev) => ({ ...prev, time: e.target.value }))
                                    }
                                    className="w-24 px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={editForm.content}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({ ...prev, content: e.target.value }))
                                  }
                                  className="w-full px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                                  placeholder="备注内容（可选）"
                                />
                                <div className="flex gap-2">
                                  <button
                                    onClick={handleSaveEdit}
                                    className="px-3 py-1 bg-janet-500 text-white text-xs rounded hover:bg-janet-600"
                                  >
                                    保存
                                  </button>
                                  <button
                                    onClick={handleCancelEdit}
                                    className="px-3 py-1 text-gray-500 text-xs rounded hover:bg-gray-100"
                                  >
                                    取消
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium text-sm text-gray-800">
                                      {schedule.title}
                                    </span>
                                    {schedule.date === today && (
                                      <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                                        今天
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-gray-500 mt-1">
                                    {formatDateLabel(schedule.date)} {schedule.time}
                                    {schedule.content && schedule.content !== `📅 日程提醒：${schedule.title}`
                                      ? ` · ${schedule.content.replace("📅 日程提醒：", "")}`
                                      : ""}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1 flex-shrink-0">
                                  <button
                                    onClick={() => handleStartEdit(schedule)}
                                    className="p-1.5 hover:bg-blue-50 text-gray-500 hover:text-blue-500 rounded-lg transition-colors"
                                    title="编辑"
                                  >
                                    <Edit3 size={14} />
                                  </button>
                                  <button
                                    onClick={() => handleDelete(schedule.id)}
                                    className="p-1.5 hover:bg-red-50 text-gray-500 hover:text-red-500 rounded-lg transition-colors"
                                    title="删除"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {overdueSchedules.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-red-400 mb-3 flex items-center gap-2">
                    <AlertTriangle size={14} />
                    已过期
                  </h3>
                  <div className="space-y-2">
                    {overdueSchedules.map((schedule) => (
                      <div
                        key={schedule.id}
                        className={`flex items-center gap-3 p-4 rounded-xl border transition-colors bg-red-50/30 border-red-200 ${
                          editingId === schedule.id ? "ring-2 ring-janet-300" : ""
                        }`}
                      >
                        <button
                          onClick={() => handleToggleDone(schedule.id)}
                          className="w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center border-gray-300 hover:border-janet-400"
                        >
                          {schedule.done && <Check size={12} className="text-white" />}
                        </button>

                        {editingId === schedule.id ? (
                          <div className="flex-1 space-y-2">
                            <input
                              type="text"
                              value={editForm.title}
                              onChange={(e) =>
                                setEditForm((prev) => ({ ...prev, title: e.target.value }))
                              }
                              className="w-full px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                            />
                            <div className="flex gap-2">
                              <input
                                type="date"
                                value={editForm.date}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, date: e.target.value }))
                                }
                                className="flex-1 px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                              />
                              <input
                                type="time"
                                value={editForm.time}
                                onChange={(e) =>
                                  setEditForm((prev) => ({ ...prev, time: e.target.value }))
                                }
                                className="w-24 px-2 py-1 border border-gray-200 rounded text-sm focus:outline-none focus:ring-1 focus:ring-janet-400"
                              />
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={handleSaveEdit}
                                className="px-3 py-1 bg-janet-500 text-white text-xs rounded hover:bg-janet-600"
                              >
                                保存
                              </button>
                              <button
                                onClick={handleCancelEdit}
                                className="px-3 py-1 text-gray-500 text-xs rounded hover:bg-gray-100"
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium text-sm text-red-700">
                                  {schedule.title}
                                </span>
                              </div>
                              <p className="text-xs text-red-400 mt-1">
                                {formatFullDate(schedule.date)} {schedule.time}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                onClick={() => handleStartEdit(schedule)}
                                className="p-1.5 hover:bg-blue-50 text-gray-500 hover:text-blue-500 rounded-lg transition-colors"
                                title="编辑"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                onClick={() => handleDelete(schedule.id)}
                                className="p-1.5 hover:bg-red-50 text-gray-500 hover:text-red-500 rounded-lg transition-colors"
                                title="删除"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {doneSchedules.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-gray-400 mb-3 flex items-center gap-2">
                    <Check size={14} />
                    已完成（{doneSchedules.length}）
                  </h3>
                  <div className="space-y-2">
                    {doneSchedules.slice(0, 10).map((schedule) => (
                      <div
                        key={schedule.id}
                        className="flex items-center gap-3 p-3 rounded-xl border bg-gray-50 border-gray-100"
                      >
                        <button
                          onClick={() => handleToggleDone(schedule.id)}
                          className="w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center bg-green-400 border-green-400"
                        >
                          <Check size={12} className="text-white" />
                        </button>
                        <div className="flex-1 min-w-0">
                          <span className="text-sm text-gray-400 line-through">
                            {schedule.title}
                          </span>
                          <p className="text-xs text-gray-300 mt-0.5">
                            {formatFullDate(schedule.date)} {schedule.time}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDelete(schedule.id)}
                          className="p-1.5 hover:bg-red-50 text-gray-400 hover:text-red-500 rounded-lg transition-colors"
                          title="删除"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {showAddForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[420px] max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-gray-800">新建日程</h2>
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
                  日程名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newSchedule.title}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, title: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="例如：带伞去公司"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    日期 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={newSchedule.date}
                    onChange={(e) =>
                      setNewSchedule((prev) => ({ ...prev, date: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    时间 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="time"
                    value={newSchedule.time}
                    onChange={(e) =>
                      setNewSchedule((prev) => ({ ...prev, time: e.target.value }))
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  备注
                </label>
                <input
                  type="text"
                  value={newSchedule.content}
                  onChange={(e) =>
                    setNewSchedule((prev) => ({ ...prev, content: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="可选，补充说明"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowAddForm(false)}
                  className="flex-1 px-4 py-2 border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  取消
                </button>
                <button
                  onClick={handleAddSchedule}
                  disabled={!newSchedule.title || !newSchedule.date}
                  className="flex-1 px-4 py-2 bg-janet-500 text-white rounded-lg hover:bg-janet-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  添加
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
