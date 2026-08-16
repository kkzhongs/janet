import { NavLink } from "react-router-dom";
import {
  MessageSquare,
  MessageCircle,
  BookText,
  Brain,
  Puzzle,
  Settings,
  Sparkles,
  Cat,
  ListChecks,
  GitBranch,
  Boxes,
} from "lucide-react";
import { togglePetWindow } from "@/services/petBridge";
import { useSettingsStore } from "@/stores/settingsStore";

const navItems = [
  { path: "/", icon: MessageSquare, label: "对话" },
  { path: "/moments", icon: MessageCircle, label: "朋友圈" },
  { path: "/diary", icon: BookText, label: "日记" },
  { path: "/memory", icon: Brain, label: "记忆" },
  { path: "/skills", icon: Puzzle, label: "技能" },
  { path: "/settings", icon: Settings, label: "设置" },
  { path: "/agent-tasks", icon: ListChecks, label: "智能体任务" },
  { path: "/workflows", icon: GitBranch, label: "工作流" },
  { path: "/plugins", icon: Boxes, label: "插件" },
];

export default function Sidebar() {
  const desktopPetEnabled = useSettingsStore((s) => s.desktopPetEnabled);
  const setDesktopPetEnabled = useSettingsStore((s) => s.setDesktopPetEnabled);

  async function handleOpenDesktopPet() {
    try {
      await togglePetWindow();
      setDesktopPetEnabled(!desktopPetEnabled);
    } catch (err) {
      console.error("[Sidebar] toggle pet failed", err);
    }
  }

  return (
    <aside className="w-16 flex flex-col items-center py-4 bg-white border-r border-gray-200">
      <div className="mb-6 p-2 rounded-xl bg-janet-500 text-white">
        <Sparkles size={24} />
      </div>

      <nav className="flex-1 flex flex-col gap-2">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `p-3 rounded-xl transition-colors ${
                isActive
                  ? "bg-janet-100 text-janet-600"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-700"
              }`
            }
            title={item.label}
          >
            <item.icon size={20} />
          </NavLink>
        ))}
      </nav>

      <button
        onClick={handleOpenDesktopPet}
        className={`p-3 rounded-xl transition-colors ${
          desktopPetEnabled
            ? "bg-janet-100 text-janet-600"
            : "text-gray-500 hover:bg-janet-50 hover:text-janet-500"
        }`}
        title={desktopPetEnabled ? "隐藏桌面宠物" : "显示桌面宠物"}
      >
        <Cat size={20} />
      </button>
    </aside>
  );
}
