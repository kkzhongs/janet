import { useEffect, useState } from "react";
import {
  Brain,
  User,
  Briefcase,
  PenTool,
  BookOpen,
  Plus,
  Trash2,
  Save,
} from "lucide-react";
import {
  deleteUserMemory,
  getIdentityProfile,
  getManagedUserMemories,
  IdentityProfileMemory,
  saveIdentityProfile,
  upsertUserMemory,
  UserMemoryRecord,
} from "@/services/db";

const categories = [
  { icon: User, key: "name", title: "老板名字", description: "例如：重" },
  { icon: User, key: "identity", title: "身份关系", description: "例如：老板、伴侣、同事" },
  { icon: Briefcase, key: "workStyle", title: "工作方式", description: "你的工作习惯和偏好" },
  { icon: PenTool, key: "writingStyle", title: "写作风格", description: "你喜欢的表达方式和语气" },
  { icon: BookOpen, key: "customInstructions", title: "用户指令", description: "你设定的特殊规则和偏好" },
];

const emptyIdentity: IdentityProfileMemory = {
  name: "",
  identity: "",
  workStyle: "",
  writingStyle: "",
  customInstructions: "",
};

const memoryCategoryOptions = [
  { value: "general", label: "通用" },
  { value: "preferences", label: "偏好" },
  { value: "habits", label: "习惯" },
  { value: "events", label: "事件" },
  { value: "relationship", label: "关系" },
];

function getCategoryLabel(category: string) {
  return (
    memoryCategoryOptions.find((item) => item.value === category)?.label ||
    category ||
    "通用"
  );
}

function formatMemoryKey(key: string) {
  return key.replace(/^manual\./, "").replace(/^legacy\./, "");
}

function normalizeLegacyCategory(category?: string) {
  switch (category) {
    case "偏好":
      return "preferences";
    case "工作":
      return "habits";
    case "生活":
      return "events";
    case "通用":
      return "general";
    default:
      return category || "general";
  }
}

export default function MemoryPage() {
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [identity, setIdentity] = useState<IdentityProfileMemory>(emptyIdentity);
  const [editForm, setEditForm] = useState<IdentityProfileMemory>(emptyIdentity);
  const [memories, setMemories] = useState<UserMemoryRecord[]>([]);
  const [newMemoryKey, setNewMemoryKey] = useState("");
  const [newMemoryValue, setNewMemoryValue] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] = useState("general");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusText, setStatusText] = useState("");

  async function loadMemoryData() {
    const [profile, userMemories] = await Promise.all([
      getIdentityProfile(),
      getManagedUserMemories(),
    ]);
    setIdentity(profile);
    setEditForm(profile);
    setMemories(userMemories);
  }

  async function migrateLegacyMemoryStore() {
    const migrationFlag = "janet-memory-migrated-to-sqlite";
    if (localStorage.getItem(migrationFlag) === "1") {
      return;
    }

    const raw = localStorage.getItem("janet-memory");
    if (!raw) {
      localStorage.setItem(migrationFlag, "1");
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      const legacyState = parsed?.state ?? {};
      const legacyIdentity = legacyState.identity ?? {};
      const legacySemanticMemories = Array.isArray(legacyState.semanticMemories)
        ? legacyState.semanticMemories
        : [];

      const hasIdentityData = Object.values(legacyIdentity).some(
        (value) => typeof value === "string" && value.trim()
      );

      if (hasIdentityData) {
        await saveIdentityProfile({
          name: legacyIdentity.name || "",
          identity: legacyIdentity.identity || "",
          workStyle: legacyIdentity.workStyle || "",
          writingStyle: legacyIdentity.writingStyle || "",
          customInstructions: legacyIdentity.customInstructions || "",
        });
      }

      for (const memory of legacySemanticMemories) {
        if (!memory?.content) continue;
        const memoryKey = memory.id ? `legacy.${memory.id}` : `legacy.${Date.now()}`;
        await upsertUserMemory(
          memoryKey,
          String(memory.content).trim(),
          normalizeLegacyCategory(memory.category)
        );
      }

      localStorage.setItem(migrationFlag, "1");
      if (hasIdentityData || legacySemanticMemories.length > 0) {
        setStatusText("已将旧记忆数据迁移到桌面版本地数据库。");
      }
    } catch (error) {
      console.error("迁移旧记忆数据失败:", error);
    }
  }

  useEffect(() => {
    const init = async () => {
      try {
        await migrateLegacyMemoryStore();
        await loadMemoryData();
      } catch (error) {
        console.error("加载记忆失败:", error);
        setStatusText("记忆加载失败，请稍后重试。");
      } finally {
        setIsLoading(false);
      }
    };

    init();
  }, []);

  const handleSaveIdentity = async () => {
    setIsSaving(true);
    try {
      await saveIdentityProfile(editForm);
      await loadMemoryData();
      setEditingIdentity(false);
      setStatusText("身份档案已保存到桌面版本地数据库。");
    } catch (error) {
      console.error("保存身份档案失败:", error);
      setStatusText("保存身份档案失败。");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddMemory = async () => {
    if (!newMemoryKey.trim() || !newMemoryValue.trim()) return;

    setIsSaving(true);
    try {
      await upsertUserMemory(
        `manual.${newMemoryKey.trim()}`,
        newMemoryValue.trim(),
        newMemoryCategory
      );
      await loadMemoryData();
      setNewMemoryKey("");
      setNewMemoryValue("");
      setStatusText("记忆已写入桌面版本地数据库。");
    } catch (error) {
      console.error("添加记忆失败:", error);
      setStatusText("添加记忆失败。");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteMemory = async (key: string) => {
    setIsSaving(true);
    try {
      await deleteUserMemory(key);
      await loadMemoryData();
      setStatusText("记忆已删除。");
    } catch (error) {
      console.error("删除记忆失败:", error);
      setStatusText("删除记忆失败。");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <Brain size={20} className="text-janet-500" />
        <h1 className="font-semibold text-gray-800">记忆管理</h1>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 text-sm text-blue-700">
            这里的内容现在全部以桌面版为准，直接保存在 Janet 的本地 SQLite 数据库中。
            聊天时真正注入给模型的长期记忆，就是这一份。
          </div>

          {statusText && (
            <div className="bg-white rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-600">
              {statusText}
            </div>
          )}

          {/* 身份档案 */}
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-janet-50 text-janet-600">
                  <User size={18} />
                </div>
                <div>
                  <h2 className="font-medium text-gray-800">身份档案</h2>
                  <p className="text-xs text-gray-500">
                    Janet 会记住这些信息，让对话更个性化
                  </p>
                </div>
              </div>
              {!editingIdentity ? (
                <button
                  onClick={() => {
                    setEditForm(identity);
                    setEditingIdentity(true);
                  }}
                  className="px-3 py-1.5 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                >
                  编辑
                </button>
              ) : (
                <button
                  onClick={handleSaveIdentity}
                  disabled={isSaving}
                  className="flex items-center gap-1 px-3 py-1.5 text-sm bg-janet-500 text-white rounded-lg hover:bg-janet-600"
                >
                  <Save size={14} />
                  {isSaving ? "保存中..." : "保存"}
                </button>
              )}
            </div>

            {editingIdentity ? (
              <div className="space-y-3">
                {categories.map((cat) => (
                  <div key={cat.key}>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {cat.title}
                    </label>
                    <input
                      type="text"
                      value={editForm[cat.key as keyof typeof editForm]}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          [cat.key]: e.target.value,
                        }))
                      }
                      placeholder={cat.description}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {categories.map((cat) => {
                  const value = identity[cat.key as keyof typeof identity];
                  return (
                    <div
                      key={cat.key}
                      className="flex items-center gap-3 px-3 py-2 bg-gray-50 rounded-lg"
                    >
                      <cat.icon size={16} className="text-gray-400" />
                      <div className="flex-1">
                        <span className="text-xs text-gray-500">
                          {cat.title}
                        </span>
                        <p className="text-sm text-gray-800">
                          {value || (
                            <span className="text-gray-400 italic">
                              未设置
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 语义记忆 */}
          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-purple-50 text-purple-600">
                <Brain size={18} />
              </div>
              <div>
                <h2 className="font-medium text-gray-800">长期记忆</h2>
                <p className="text-xs text-gray-500">
                  自动提取和手动添加的记忆都会统一保存在这里
                </p>
              </div>
            </div>

            {/* 添加新记忆 */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto_auto] gap-2 mb-4">
              <input
                type="text"
                value={newMemoryKey}
                onChange={(e) => setNewMemoryKey(e.target.value)}
                placeholder="记忆标签，如：饮食偏好"
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
              />
              <input
                type="text"
                value={newMemoryValue}
                onChange={(e) => setNewMemoryValue(e.target.value)}
                placeholder="具体内容，如：不喜欢吃香菜"
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
                onKeyDown={(e) => e.key === "Enter" && handleAddMemory()}
              />
              <select
                value={newMemoryCategory}
                onChange={(e) => setNewMemoryCategory(e.target.value)}
                className="px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
              >
                {memoryCategoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                onClick={handleAddMemory}
                disabled={isSaving}
                className="px-3 py-2 bg-janet-500 text-white rounded-lg hover:bg-janet-600"
              >
                <Plus size={16} />
              </button>
            </div>

            {/* 记忆列表 */}
            <div className="space-y-2">
              {!isLoading && memories.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-4">
                  还没有长期记忆，Janet 会在对话中自动学习，你也可以手动补充
                </p>
              )}
              {memories.map((memory) => (
                <div
                  key={memory.key}
                  className="flex items-center gap-3 px-3 py-2.5 bg-gray-50 rounded-lg group"
                >
                  <span className="px-2 py-0.5 text-xs bg-white border border-gray-200 rounded-full text-gray-600">
                    {getCategoryLabel(memory.category)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-800 font-medium break-words">
                      {formatMemoryKey(memory.key)}
                    </p>
                    <p className="text-sm text-gray-600 break-words">
                      {memory.value}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      更新于 {new Date(memory.updated_at).toLocaleString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDeleteMemory(memory.key)}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-100 hover:text-red-500 rounded transition-all"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
