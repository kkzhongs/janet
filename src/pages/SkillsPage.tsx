import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Puzzle, ChevronRight, Clock, Calendar } from "lucide-react";
import { loadTasks, type TaskItem } from "@/services/taskManager";
import { getScheduleStats } from "@/services/scheduleManager";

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

  useEffect(() => {
    loadTasks().then((tasks: TaskItem[]) => {
      setTaskCount(tasks.length);
      setActiveCount(tasks.filter((t) => t.enabled && !t.done).length);
    });
    getScheduleStats().then(setScheduleStats);
  }, []);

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
            选择一个技能，让 Janet 为你做更多事
          </p>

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
