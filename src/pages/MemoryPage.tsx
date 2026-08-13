import { useEffect, useState } from "react";
import {
  Brain,
  User,
  Briefcase,
  PenTool,
  BookOpen,
  Save,
} from "lucide-react";
import {
  getIdentityProfile,
  IdentityProfileMemory,
  saveIdentityProfile,
} from "@/services/db";
import { emitPetEvent } from "@/runtime/pet/petEventBus";
import { forgetMemory, listMemoryItems, listRecentMemoryRecalls, listRecentMemoryRevisions } from "@/runtime/memory/repository";
import type { MemoryItem } from "@/runtime/memory/runtimeTypes";
import { getBuiltinMemoryDocuments, rebuildBuiltinMemoryDocuments, type BuiltinMemoryDocument } from "@/runtime/memory/hermesMemory";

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

export default function MemoryPage() {
  const [editingIdentity, setEditingIdentity] = useState(false);
  const [identity, setIdentity] = useState<IdentityProfileMemory>(emptyIdentity);
  const [editForm, setEditForm] = useState<IdentityProfileMemory>(emptyIdentity);
  const [runtimeMemories, setRuntimeMemories] = useState<MemoryItem[]>([]);
  const [recentRevisions, setRecentRevisions] = useState<Array<{ memoryId: string; reason: string; actor: string; createdAt: number }>>([]);
  const [recentRecalls, setRecentRecalls] = useState<Array<{ memoryId: string; retrievalReason: string; createdAt: number }>>([]);
  const [builtinDocuments, setBuiltinDocuments] = useState<{ user: BuiltinMemoryDocument; agent: BuiltinMemoryDocument } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [statusText, setStatusText] = useState("");

  async function loadMemoryData() {
    const [profile, activeRuntimeMemories, revisions, recalls, builtin] = await Promise.all([
      getIdentityProfile(),
      listMemoryItems({ status: "active", limit: 100 }),
      listRecentMemoryRevisions(),
      listRecentMemoryRecalls(),
      getBuiltinMemoryDocuments(),
    ]);
    setIdentity(profile);
    setEditForm(profile);
    setRuntimeMemories(activeRuntimeMemories);
    setRecentRevisions(revisions);
    setRecentRecalls(recalls);
    setBuiltinDocuments(builtin);
  }

  useEffect(() => {
    const init = async () => {
      try {
        const currentBuiltin = await getBuiltinMemoryDocuments();
        if (!currentBuiltin.user.content && !currentBuiltin.agent.content) {
          await rebuildBuiltinMemoryDocuments();
        }
        await loadMemoryData();
      } catch (error) {
        console.error("加载记忆失败:", error);
        setStatusText("记忆加载失败，请稍后重试。");
      } finally {
      }
    };

    init();
  }, []);

  const handleSaveIdentity = async () => {
    setIsSaving(true);
    try {
      await saveIdentityProfile(editForm);
      await emitPetEvent({ type: "memory:new_memory", text: "身份档案已更新" }).catch(console.error);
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


  const handleForgetRuntimeMemory = async (memory: MemoryItem) => {
    setIsSaving(true);
    try {
      await forgetMemory(memory.id, "User chose to forget this memory.");
      await loadMemoryData();
      setStatusText("记忆已遗忘：不会再注入对话，但保留版本记录。");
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

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center gap-3 mb-3"><div className="p-2 rounded-lg bg-blue-50 text-blue-600"><Brain size={18} /></div><div><h2 className="font-medium text-gray-800">Hermes 常驻记忆</h2><p className="text-xs text-gray-500">新会话开始时冻结注入；本次会话中更新的内容将在下一次新会话生效。</p></div></div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="rounded-lg bg-gray-50 p-3"><p className="font-medium text-gray-800">用户档案（USER.md）</p><p className="text-xs text-gray-500 mt-1">{builtinDocuments ? `${builtinDocuments.user.content.length}/${builtinDocuments.user.charLimit} 字符 · 版本 ${builtinDocuments.user.revision}` : "正在加载…"}</p></div>
              <div className="rounded-lg bg-gray-50 p-3"><p className="font-medium text-gray-800">Janet 工作记忆（MEMORY.md）</p><p className="text-xs text-gray-500 mt-1">{builtinDocuments ? `${builtinDocuments.agent.content.length}/${builtinDocuments.agent.charLimit} 字符 · 版本 ${builtinDocuments.agent.revision}` : "正在加载…"}</p></div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-5">
            <div className="flex items-center gap-3 mb-4"><div className="p-2 rounded-lg bg-emerald-50 text-emerald-600"><Brain size={18} /></div><div><h2 className="font-medium text-gray-800">正式记忆库</h2><p className="text-xs text-gray-500">自动沉淀或批准后可参与对话召回；“遗忘”可随时撤销其使用资格。</p></div></div>
            <div className="space-y-2">
              {runtimeMemories.length === 0 ? <p className="text-sm text-gray-400">还没有正式记忆。</p> : runtimeMemories.map((memory) => <div key={memory.id} className="flex gap-3 p-3 bg-gray-50 rounded-lg"><div className="flex-1"><p className="text-sm font-medium text-gray-800">{memory.title}</p><p className="text-sm text-gray-600">{memory.content}</p><p className="text-xs text-gray-400 mt-1">已保存 · 可参与对话</p></div><button disabled={isSaving} onClick={() => handleForgetRuntimeMemory(memory)} className="self-start px-2 py-1 text-xs text-red-600 border border-red-200 rounded">遗忘</button></div>)}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-gray-200 p-4"><h2 className="font-medium text-gray-800 mb-2">最近版本</h2>{recentRevisions.length === 0 ? <p className="text-sm text-gray-400">暂无变更。</p> : recentRevisions.map((item, index) => <p key={`${item.memoryId}-${index}`} className="text-xs text-gray-600 py-1">{item.actor} · {item.reason}</p>)}</div>
            <div className="bg-white rounded-xl border border-gray-200 p-4"><h2 className="font-medium text-gray-800 mb-2">最近召回</h2>{recentRecalls.length === 0 ? <p className="text-sm text-gray-400">暂无召回。</p> : recentRecalls.map((item, index) => <p key={`${item.memoryId}-${index}`} className="text-xs text-gray-600 py-1">{item.retrievalReason} · {new Date(item.createdAt).toLocaleString()}</p>)}</div>
          </div>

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

        </div>
      </div>
    </div>
  );
}
