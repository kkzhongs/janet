import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SkillManifest } from "@/runtime/skill/manifest";

export interface Skill {
  id: string;
  name: string;
  description: string;
  icon: string;
  prompt: string;
  tools: string[];
  confirmBeforeRun: boolean;
  installed: boolean;
  category: string;
  version: string;
  author: string;
  manifest?: SkillManifest;
  source?: "built-in" | "local-package" | "plugin-package" | "custom";
  /** Absolute local package directory; never exposed as a model tool capability. */
  packagePath?: string;
}

interface SkillState {
  skills: Skill[];
  installedSkills: string[];

  // Actions
  installSkill: (skillId: string) => void;
  uninstallSkill: (skillId: string) => void;
  addCustomSkill: (skill: Omit<Skill, "id" | "installed">) => void;
  deleteSkill: (skillId: string) => void;
  upsertLocalPackageSkill: (skill: Skill) => void;
  removeLocalPackageSkill: (skillId: string) => void;
  replacePluginPackageSkills: (skills: Skill[]) => void;
  pendingDraftRequirement: string | null;
  setPendingDraftRequirement: (requirement: string | null) => void;
  getSkillById: (id: string) => Skill | undefined;
  getInstalledSkills: () => Skill[];
}

export const DEFAULT_SKILLS: Skill[] = [
  {
    id: "workspace-inspector",
    name: "工作区检查助手",
    description: "读取已授权工作区中的目录和文本文件，并给出简洁说明",
    icon: "🔎",
    prompt: "你是一个工作区检查助手。仅在用户给出的已授权工作区中列出目录或读取文本文件，先说明你将读取什么，再基于工具结果简洁回答。不要写入、移动、删除任何文件。",
    tools: ["list_dir", "read_file", "file_search"],
    confirmBeforeRun: false,
    installed: true,
    category: "效率",
    version: "1.0",
    author: "Janet",
  },
  {
    id: "file-organizer",
    name: "文件整理助手",
    description: "自动整理下载目录的文件，按类型分类归档",
    icon: "📁",
    prompt:
      "你是一个文件整理专家。请分析指定目录中的文件，根据文件类型（文档、图片、视频、音频、压缩包等）创建对应的子文件夹，并将文件移动到正确的位置。在操作前请先列出整理计划，等待用户确认。",
    // This Skill produces an inspectable organization plan. File moves remain
    // a separately confirmed agent task, never an implicit Skill capability.
    tools: ["read_directory"],
    confirmBeforeRun: true,
    installed: true,
    category: "效率",
    version: "1.0",
    author: "Janet",
  },
  {
    id: "email-writer",
    name: "邮件撰写助手",
    description: "根据要点生成正式商务邮件",
    icon: "✉️",
    prompt:
      "你是一个商务邮件撰写专家。根据用户提供的关键信息，生成专业、礼貌、清晰的商务邮件。邮件应包含恰当的称呼、正文和结尾。提供 A/B 两个版本供选择。",
    tools: [],
    confirmBeforeRun: false,
    installed: true,
    category: "办公",
    version: "1.0",
    author: "Janet",
  },
  {
    id: "code-reviewer",
    name: "代码审查助手",
    description: "检查代码问题并给出优化建议",
    icon: "💻",
    prompt:
      "你是一个资深代码审查专家。请仔细审查用户提供的代码，检查以下方面：\n1. 潜在 Bug 和错误处理\n2. 性能优化机会\n3. 代码风格和可读性\n4. 安全漏洞\n5. 最佳实践遵循情况\n\n对每处问题给出具体位置、问题描述和修改建议。",
    tools: ["read_file"],
    confirmBeforeRun: false,
    installed: false,
    category: "开发",
    version: "1.0",
    author: "Janet",
  },
  {
    id: "data-analyzer",
    name: "数据分析助手",
    description: "分析数据文件并生成可视化报告",
    icon: "📊",
    prompt:
      "你是一个数据分析专家。请读取用户提供的 CSV/Excel/JSON 数据文件，进行数据分析并生成洞察。包括：\n1. 数据概览和统计\n2. 趋势分析\n3. 异常检测\n4. 可视化建议\n\n如果数据量较大，先展示样本数据。",
    tools: ["read_file", "write_file"],
    confirmBeforeRun: true,
    installed: false,
    category: "效率",
    version: "1.0",
    author: "Janet",
  },
  {
    id: "meeting-notes",
    name: "会议记录助手",
    description: "整理会议录音或速记为结构化纪要",
    icon: "📝",
    prompt:
      "你是一个会议记录整理专家。请将用户提供的会议内容整理为结构化的会议纪要，包括：\n1. 会议基本信息（时间、参与人、主题）\n2. 讨论要点\n3. 决议事项\n4. 行动项（负责人 + 截止日期）\n5. 待跟进问题\n\n使用清晰的格式，便于阅读和后续跟踪。",
    tools: [],
    confirmBeforeRun: false,
    installed: false,
    category: "办公",
    version: "1.0",
    author: "Janet",
  },
];

export const useSkillStore = create<SkillState>()(
  persist(
    (set, get) => ({
      skills: DEFAULT_SKILLS,
      installedSkills: DEFAULT_SKILLS.filter((s) => s.installed).map(
        (s) => s.id
      ),

      installSkill: (skillId) =>
        set((state) => ({
          installedSkills: [...state.installedSkills, skillId],
          skills: state.skills.map((s) =>
            s.id === skillId ? { ...s, installed: true } : s
          ),
        })),

      uninstallSkill: (skillId) =>
        set((state) => ({
          installedSkills: state.installedSkills.filter((id) => id !== skillId),
          skills: state.skills.map((s) =>
            s.id === skillId ? { ...s, installed: false } : s
          ),
        })),

      addCustomSkill: (skill) =>
        set((state) => ({
          skills: [
            ...state.skills,
            {
              ...skill,
              id: `custom-${Date.now()}`,
              installed: true,
            },
          ],
          installedSkills: [...state.installedSkills, `custom-${Date.now()}`],
        })),

      deleteSkill: (skillId) =>
        set((state) => ({
          skills: state.skills.filter((s) => s.id !== skillId),
          installedSkills: state.installedSkills.filter(
            (id) => id !== skillId
          ),
        })),

      upsertLocalPackageSkill: (skill) => set((state) => {
        const current = state.skills.find((item) => item.id === skill.id);
        const skills = current
          ? state.skills.map((item) => item.id === skill.id ? skill : item)
          : [...state.skills, skill];
        const installedSkills = skill.installed
          ? Array.from(new Set([...state.installedSkills, skill.id]))
          : state.installedSkills.filter((id) => id !== skill.id);
        return { skills, installedSkills };
      }),

      removeLocalPackageSkill: (skillId) => set((state) => ({
        skills: state.skills.filter((skill) => !(skill.id === skillId && skill.source === "local-package")),
        installedSkills: state.installedSkills.filter((id) => id !== skillId),
      })),

      replacePluginPackageSkills: (pluginSkills) => set((state) => {
        const retained = state.skills.filter((skill) => skill.source !== "plugin-package");
        const ids = new Set(pluginSkills.filter((skill) => skill.installed).map((skill) => skill.id));
        return {
          skills: [...retained, ...pluginSkills],
          installedSkills: [
            ...state.installedSkills.filter((id) => !state.skills.some((skill) => skill.id === id && skill.source === "plugin-package")),
            ...ids,
          ],
        };
      }),

      pendingDraftRequirement: null,
      setPendingDraftRequirement: (requirement) => set({ pendingDraftRequirement: requirement }),

      getSkillById: (id) => {
        return get().skills.find((s) => s.id === id);
      },

      getInstalledSkills: () => {
        const state = get();
        return state.skills.filter((s) =>
          state.installedSkills.includes(s.id)
        );
      },
    }),
    {
      name: "janet-skills",
      merge: (persistedState, currentState) => {
        const persisted = (persistedState || {}) as Partial<SkillState>;
        const savedSkills = persisted.skills || [];
        const savedById = new Map(savedSkills.map((skill) => [skill.id, skill]));
        const defaultIds = new Set(DEFAULT_SKILLS.map((skill) => skill.id));
        const skills = [
          ...DEFAULT_SKILLS.map((skill) => ({ ...skill, ...savedById.get(skill.id) })),
          ...savedSkills.filter((skill) => !defaultIds.has(skill.id)),
        ];
        const savedInstalled = new Set(persisted.installedSkills || []);
        const installedSkills = Array.from(new Set([
          ...DEFAULT_SKILLS.filter((skill) => skill.installed && !savedById.has(skill.id)).map((skill) => skill.id),
          ...savedInstalled,
        ]));
        return { ...currentState, ...persisted, skills, installedSkills };
      },
    }
  )
);
