import { useState } from "react";
import {
  Puzzle,
  Plus,
  Download,
  Trash2,
  Wrench,
  Shield,
  Sparkles,
  X,
} from "lucide-react";
import { useSkillStore, Skill } from "@/stores/skillStore";

export default function SkillsPage() {
  const {
    skills,
    installedSkills,
    installSkill,
    uninstallSkill,
    addCustomSkill,
  } = useSkillStore();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSkill, setNewSkill] = useState<Partial<Skill>>({
    name: "",
    description: "",
    prompt: "",
    icon: "🔧",
    tools: [],
    confirmBeforeRun: true,
    category: "自定义",
    version: "1.0",
    author: "用户",
  });

  const handleCreateSkill = () => {
    if (!newSkill.name || !newSkill.prompt) return;
    addCustomSkill(newSkill as Omit<Skill, "id" | "installed">);
    setShowCreateModal(false);
    setNewSkill({
      name: "",
      description: "",
      prompt: "",
      icon: "🔧",
      tools: [],
      confirmBeforeRun: true,
      category: "自定义",
      version: "1.0",
      author: "用户",
    });
  };

  // const categories = Array.from(new Set(skills.map((s) => s.category)));

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between px-6 py-3 bg-white border-b border-gray-200">
        <div className="flex items-center gap-3">
          <Puzzle size={20} className="text-janet-500" />
          <h1 className="font-semibold text-gray-800">技能中心</h1>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-janet-500 text-white text-sm rounded-lg hover:bg-janet-600 transition-colors"
        >
          <Plus size={16} />
          创建技能
        </button>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* 已安装技能 */}
          <div>
            <h2 className="text-sm font-medium text-gray-500 mb-3 flex items-center gap-2">
              <Sparkles size={14} />
              已安装 ({installedSkills.length})
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {skills
                .filter((s) => s.installed)
                .map((skill) => (
                  <SkillCard
                    key={skill.id}
                    skill={skill}
                    isInstalled={true}
                    onToggle={() => uninstallSkill(skill.id)}
                  />
                ))}
            </div>
          </div>

          {/* 可安装技能 */}
          <div>
            <h2 className="text-sm font-medium text-gray-500 mb-3">
              可安装 ({skills.filter((s) => !s.installed).length})
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {skills
                .filter((s) => !s.installed)
                .map((skill) => (
                  <SkillCard
                    key={skill.id}
                    skill={skill}
                    isInstalled={false}
                    onToggle={() => installSkill(skill.id)}
                  />
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* 创建技能弹窗 */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl w-[500px] max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-gray-800">创建新技能</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 hover:bg-gray-100 rounded"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  技能名称
                </label>
                <input
                  type="text"
                  value={newSkill.name}
                  onChange={(e) =>
                    setNewSkill((prev) => ({ ...prev, name: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="例如：周报生成器"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  描述
                </label>
                <input
                  type="text"
                  value={newSkill.description}
                  onChange={(e) =>
                    setNewSkill((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="简要描述这个技能的作用"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  图标
                </label>
                <input
                  type="text"
                  value={newSkill.icon}
                  onChange={(e) =>
                    setNewSkill((prev) => ({ ...prev, icon: e.target.value }))
                  }
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                  placeholder="Emoji 图标"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Prompt 模板
                </label>
                <textarea
                  value={newSkill.prompt}
                  onChange={(e) =>
                    setNewSkill((prev) => ({ ...prev, prompt: e.target.value }))
                  }
                  rows={6}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400 resize-none"
                  placeholder="定义这个技能的 AI 行为..."
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="confirm"
                  checked={newSkill.confirmBeforeRun}
                  onChange={(e) =>
                    setNewSkill((prev) => ({
                      ...prev,
                      confirmBeforeRun: e.target.checked,
                    }))
                  }
                  className="rounded"
                />
                <label htmlFor="confirm" className="text-sm text-gray-600">
                  执行前需要确认
                </label>
              </div>

              <button
                onClick={handleCreateSkill}
                disabled={!newSkill.name || !newSkill.prompt}
                className="w-full py-2.5 bg-janet-500 text-white rounded-lg hover:bg-janet-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                创建技能
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SkillCard({
  skill,
  isInstalled,
  onToggle,
}: {
  skill: Skill;
  isInstalled: boolean;
  onToggle: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 hover:border-janet-300 transition-colors">
      <div className="flex items-start gap-3">
        <div className="text-2xl">{skill.icon}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-gray-800">{skill.name}</h3>
            <button
              onClick={onToggle}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs rounded-lg transition-colors ${
                isInstalled
                  ? "bg-red-50 text-red-600 hover:bg-red-100"
                  : "bg-janet-50 text-janet-600 hover:bg-janet-100"
              }`}
            >
              {isInstalled ? (
                <>
                  <Trash2 size={12} />
                  卸载
                </>
              ) : (
                <>
                  <Download size={12} />
                  安装
                </>
              )}
            </button>
          </div>
          <p className="text-sm text-gray-500 mt-1">{skill.description}</p>

          <div className="flex items-center gap-2 mt-2">
            <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-600 rounded-full">
              {skill.category}
            </span>
            {skill.confirmBeforeRun && (
              <span className="flex items-center gap-0.5 px-2 py-0.5 text-xs bg-yellow-50 text-yellow-600 rounded-full">
                <Shield size={10} />
                需确认
              </span>
            )}
            {skill.tools.length > 0 && (
              <span className="flex items-center gap-0.5 px-2 py-0.5 text-xs bg-blue-50 text-blue-600 rounded-full">
                <Wrench size={10} />
                {skill.tools.length} 个工具
              </span>
            )}
          </div>

          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-janet-500 hover:text-janet-600 mt-2"
          >
            {expanded ? "收起" : "查看详情"}
          </button>

          {expanded && (
            <div className="mt-3 p-3 bg-gray-50 rounded-lg text-xs text-gray-600">
              <p className="font-medium mb-1">Prompt 模板：</p>
              <p className="whitespace-pre-wrap">{skill.prompt}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
