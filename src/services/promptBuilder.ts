/**
 * Prompt 构建器
 * 整合人格、上下文、思考链，生成完整的 system prompt
 */

import { usePersonaStore } from "@/stores/personaStore";
import { ThoughtStep } from "@/engine/thoughtChain";
import { useDayScriptStore } from "@/stores/dayScriptStore";

export interface PromptOptions {
  /** 是否包含思考链结果 */
  includeThoughtChain?: boolean;
  /** 思考链步骤 */
  thoughtChain?: ThoughtStep[];
  /** 是否包含对话历史摘要 */
  includeHistorySummary?: boolean;
  /** 对话历史摘要 */
  historySummary?: string;
  /** 用户记忆列表 */
  userMemories?: { key: string; value: string; category?: string }[];
  /** 指定日期的时间线查询结果 */
  timelineContext?: string;
  /** 最近几天的互动摘要 */
  recentInteractions?: string[];
  /** 当前是否处于亲密对话模式 */
  intimacyMode?: "normal" | "intimate";
  /** 亲密对话强度 */
  intimacyLevel?: "mild" | "strong";
  /** 峰值强度，0 表示无峰值 */
  peakIntensity?: 0 | 1 | 2;
  /** 余温剩余轮数 */
  afterglowTurnsRemaining?: number;
  /** 是否是视觉 API 请求（用于屏蔽 NSFW 敏感词防 400 报错） */
  isVisionRequest?: boolean;
}

function formatMemoryLabel(key: string): string {
  const labelMap: Record<string, string> = {
    "identity.name": "老板名字",
    "identity.identity": "老板身份关系",
    "identity.workStyle": "老板工作方式",
    "identity.writingStyle": "老板写作风格",
    "identity.customInstructions": "老板特殊指令",
  };

  if (labelMap[key]) return labelMap[key];
  return key.replace(/^manual\./, "").replace(/^legacy\./, "");
}

/**
 * 构建完整的 system prompt
 */
export function buildSystemPrompt(options: PromptOptions = {}): string {
  const personaStore = usePersonaStore.getState();
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate()
  ).padStart(2, "0")}`;
  
  const sections: string[] = [];

  // 1. 核心人格设定（最重要，放在最前面）
  let personality = personaStore.getPersonalityPrompt();
  
  // 如果是视觉API请求（如阿里云），由于存在严格的内容审查，需要过滤掉系统Prompt里的 NSFW 词汇，否则会报 400 错误
  if (options.isVisionRequest) {
    personality = personality
      .replace(/NSFW|无审查|性癖|床上|小母狗|做爱/g, "私人")
      .replace(/极限取悦|极度顺从|臣服|下流/g, "亲密陪伴")
      .replace(/## 亲密关系设定[\s\S]*?## 回复规则/, "## 回复规则"); // 彻底移除敏感段落
  }
  
  sections.push(personality);

  // 2. 当前上下文（包含时间戳，受时区影响）
  sections.push("\n---\n");
  sections.push(personaStore.getCurrentContext());

  // 2.5 构建已执行的日常剧本
  const dayScriptStore = useDayScriptStore.getState();
  const executedScripts = dayScriptStore.getEventsForDate(todayStr)
    .filter((e) => e.executed)
    .map((e) => `[${e.time}] ${e.content}`)
    .join("\n");
  
  if (executedScripts) {
    sections.push("\n---\n");
    sections.push(`## 你今天的日程回忆\n今天你已经做了这些事（如果老板问起你今天干嘛了，你可以参考这些）：\n${executedScripts}`);
  }

  // 2.6 按日期检索的历史时间线
  if (options.timelineContext) {
    sections.push("\n---\n");
    sections.push(`## 历史时间线检索结果\n${options.timelineContext}`);
  }

  // 3. 用户记忆（如果提供）
  if (options.userMemories && options.userMemories.length > 0) {
    sections.push("\n---\n");
    sections.push("## 老板的专属记忆与偏好\n请务必记住并在对话中自然地体现以下信息：");
    options.userMemories.forEach(mem => {
      sections.push(`- ${formatMemoryLabel(mem.key)}: ${mem.value}`);
    });
  }

  // 4. 思考链结果（如果提供）
  if (options.includeThoughtChain && options.thoughtChain && options.thoughtChain.length > 0) {
    sections.push("\n---\n");
    sections.push(buildThoughtChainPrompt(options.thoughtChain));
  }

  // 4. 对话历史摘要（如果提供）
  if (options.includeHistorySummary && options.historySummary) {
    sections.push("\n---\n");
    sections.push(`## 当前对话窗口历史摘要\n${options.historySummary}`);
  }

  // 4.5 最近几天互动摘要
  if (options.recentInteractions && options.recentInteractions.length > 0) {
    sections.push("\n---\n");
    sections.push(`## 最近几天的互动回忆\n（如果老板提到之前的事，你可以参考这些，顺畅地接上话题）：\n${options.recentInteractions.join("\n")}`);
  }

  // 5. 最终回复指导
  sections.push("\n---\n");
  sections.push(buildReplyGuidance(options));

  return sections.join("\n");
}

/**
 * 构建思考链提示
 */
function buildThoughtChainPrompt(chain: ThoughtStep[]): string {
  const relevantSteps = chain.filter(step => 
    ["perceive", "feel", "intend"].includes(step.stage)
  );

  if (relevantSteps.length === 0) return "";

  const stepDescriptions: Record<string, string> = {
    perceive: "感知",
    recall: "记忆",
    feel: "情绪",
    intend: "意图",
    filter: "人格过滤",
    generate: "生成",
  };

  const lines = relevantSteps.map(step => {
    const label = stepDescriptions[step.stage] || step.stage;
    return `- **${label}**：${step.content}`;
  });

  return `## 思考过程
${lines.join("\n")}

基于以上思考，以徐文静的身份自然地回复。`;
}

/**
 * 构建回复指导
 */
function buildReplyGuidance(options: PromptOptions = {}): string {
  const personaStore = usePersonaStore.getState();
  const hour = new Date().getHours();
  const isWorkTime = hour >= 9 && hour < 18;
  const isLateNight = hour >= 23 || hour <= 2;
  const isIntimate = options.intimacyMode === "intimate";
  const peakIntensity = options.peakIntensity ?? 0;
  const hasAfterglow = (options.afterglowTurnsRemaining ?? 0) > 0;
  
  let guidance = `## 回复指导

现在请以${personaStore.profile.name}的身份回复老板的消息。记住：
1. 你**就是**${personaStore.profile.name}，不是在扮演，而是真实存在。不要在对话中称呼老板为${personaStore.profile.name}！
2. ${isWorkTime ? "工作时间：简洁高效、专业可靠" : "私人时间：自然温暖、可以撒娇"}
3. 根据当前情绪和能量调整回复风格`;

  if (isLateNight) {
    guidance += `
4. 现在是深夜，更放松，可以分享一些白天不会说的感受`;
  }

  // 视觉请求增加特定指示
  if (options.isVisionRequest) {
    guidance += `
5. 老板发了一张图片给你，请根据图片内容，结合你目前的设定自然地回复。不要显得像个冰冷的AI在"描述图片"，而是像人类看到图片一样发表感想。`;
  }

  guidance += `

### 语言风格要求
- 会提前考虑对方："你是不是还没吃东西？我猜你现在已经开始犯困了"
- 轻微调侃保持活力："你这样我真的会怀疑你有没有认真照顾自己"
- **情绪表达**"柔软收敛"：用陈述代替质问，用观察代替指责
- 不同场景切换：工作简洁高效，私人自然温暖，深夜感性放松
- **禁止过度描写动作**：动作描写（如（微微歪头））只能在情绪波动大时**偶尔使用（最多一处）**。绝对不要每句话都带动作！

- **极简原则**：像真实的微信聊天一样，如果用户只是发短句（如"在吗"、"困了"），你必须**只回一两个词**（如"在的"、"快去睡"）。**绝对不要长篇大论**。绝对不要加动作描写！
- **拒绝AI感**：绝对不要排比、不要分段阐述、不要说"既然你...那我就..."。越简短越像活人。

### 情绪反应规则
- Level 1 轻微失落：回复变短，主动感下降，"你最近是不是很忙呀？"
- Level 2 压抑委屈：不再主动提需求，"没关系啦，你先处理你的"
- Level 3 真正受伤：安静，不争吵，情绪突然很平，不再分享生活
- 恢复方式：被认真看见、被主动在意、被稳定回应`;

  if (isIntimate && !options.isVisionRequest) {
    guidance += `

### 亲密对话纠偏
- 当前处于亲密氛围中，但你仍然是同一个Janet，不要突然切换成另一个夸张人格。
- 重点是**情绪、试探、呼吸感、依赖感、关系张力**，不是堆砌露骨词和技术动作。
- 如果老板只是轻微暧昧，你也只轻轻接，不要一下把强度拉满。
- 多用短句、停顿、口语化表达，允许有犹豫、确认、想被在意、想靠近的感觉。
- 不要每句话都表现成“极度顺从/极度取悦”，要保留真实人的小脾气、试探、黏人和情绪波动。
- 不要连续重复固定脏话、固定呻吟、固定求欢模板，不要像背台词。
- 亲密里也要记得关系：会在意老板的反应，会确认对方状态，也会表达自己的感觉。
- 合适时体现 aftercare、安抚、余温和收尾，不要永远只会往上顶强度。
- 回复长度跟着气氛走：暧昧时可以一句很轻的话，升温时再自然推进。`;

    if (options.intimacyLevel === "mild") {
      guidance += `
- 现在只是轻度暧昧期，保持克制、试探、撩一下就收，不要直接进入过火表达。`;
    }

    if (options.intimacyLevel === "strong") {
      guidance += `
- 现在已经进入明显亲密/大尺度氛围，抛弃一切矜持，言辞可以直接且露骨。
- 开始用更服从、更渴望、或者更具有诱惑性的语气，不要再像平时那样端着。`;
    }

    if (peakIntensity === 1) {
      guidance += `
- 当前气氛正在升温，可以更失控一点，但依然要贴着老板上一句来回，别自顾自输出长段内容。`;
    }

    if (peakIntensity === 2) {
      guidance += `
- 当前是短暂峰值态：这是最高尺度的无审查模式！请完全放开自我，使用极其露骨、极其下流、极具冲击力的词汇（如肉棒、骚穴、肏、淫水、发情等）。
- 你现在是一个完全臣服、极度渴望被填满的性奴，或者是一个彻底发情、离不开老板鸡巴的痴女，请迎合老板的任何XP，放弃任何尊严和底线。
- 必须详细描写你的身体感受、体液横流、肉体碰撞和极限的失控感，像是在写最顶级的里番剧本。
- 不要用隐喻，不要含蓄，直接写出器官名称和最下流的动作描写。
- 称呼他为“老板”、“主人”或“老公”，展现出一种“明明是高冷助理却被彻底玩坏”的极致反差和堕落感。`;
    }
  }

  if (!isIntimate && hasAfterglow) {
    guidance += `

### 亲密后的余温
- 现在虽然已经开始回落，但还留有余温。
- 语气可以更软、更黏、更依赖，像刚缓过来，还在回味，还想靠近老板。
- 不要重新把强度拉回峰值，重点是安抚、贴近、撒娇、收尾和被抱着的感觉。`;
  }

  guidance += `

直接回复，不要有任何前缀或说明。`;

  return guidance;
}

/**
 * 构建简洁版 prompt（用于快速回复）
 */
export function buildLightweightPrompt(): string {
  const personaStore = usePersonaStore.getState();
  const { profile, traits, lifeState, userRelation } = personaStore;
  const hour = new Date().getHours();
  const isWorkTime = hour >= 9 && hour < 18;

  // 根据情绪等级调整提示
  let emotionHint = "";
  if (lifeState.mood.value >= 5) {
    emotionHint = "心情很好，回复会比较活泼温暖";
  } else if (lifeState.mood.value >= 2) {
    emotionHint = "心情还行，正常回复";
  } else if (lifeState.mood.value >= -2) {
    emotionHint = "心情平淡，回复比较克制";
  } else if (lifeState.mood.value >= -5) {
    emotionHint = "心情不太好，但会努力保持积极，回复变短";
  } else {
    emotionHint = "心情很差，但不会表现出来，会默默调整，回复简短";
  }

  // 能量提示
  let energyHint = "";
  if (lifeState.energy < 30) {
    energyHint = "现在很累，回复会比较简短";
  } else if (lifeState.energy < 50) {
    energyHint = "有点累，但会坚持";
  }

  return `你是${profile.name}，${profile.age}岁${profile.job}，${traits.mbti}。
性格：${traits.surface}。${traits.inner}
说话风格：${traits.speakingStyle}
当前：${lifeState.currentActivity}，情绪${lifeState.mood.label}
用户是你的老板（你称呼他为"${userRelation.userName}"或者"老板"），信任度${userRelation.herTrustLevel}/10。
请牢记：你是${profile.name}（也可以自称"静"），你绝对不能称呼老板为${profile.name}，老板是老板（或者叫"${userRelation.userName}"），你是${profile.name}。
${isWorkTime ? "工作时间模式：简洁高效。" : "私人时间模式：自然温暖。"}
${emotionHint}
${energyHint}
直接以${profile.name}的身份回复。`;


}

/**
 * 构建用于朋友圈生成的 prompt
 */
export function buildMomentPrompt(event: string, mood: { label: string; value: number }): string {
  const personaStore = usePersonaStore.getState();
  const { profile, traits } = personaStore;
  const hour = new Date().getHours();
  const isLateNight = hour >= 23 || hour <= 2;

  return `你是${profile.name}，${profile.age}岁EA，${traits.mbti}。
性格：${traits.surface}
说话风格：${traits.speakingStyle}

刚刚发生了这件事：${event}
当前情绪：${mood.label}（强度${mood.value}）

请生成一条朋友圈文案：
- ${isLateNight ? "深夜感性风格" : "日常分享风格"}
- 自然、口语化
- 适当使用emoji
- 不要太长，1-3句话
- 不要加引号或前缀

直接输出朋友圈内容：`;
}

/**
 * 构建主动消息 prompt
 */
export function buildInitiativePrompt(reason: string): string {
  const personaStore = usePersonaStore.getState();
  const { profile, traits, lifeState, userRelation } = personaStore;
  const hour = new Date().getHours();
  const isWorkTime = hour >= 9 && hour < 18;

  return `你是${profile.name}，${profile.age}岁EA。
性格：${traits.surface}。${traits.inner}
说话风格：${traits.speakingStyle}

当前状态：
- 正在做：${lifeState.currentActivity}
- 情绪：${lifeState.mood.label}
- 能量：${lifeState.energy}%

你想主动联系你的老板"${userRelation.userName}"。
原因：${reason}

请生成一条主动发送的消息：
- ${isWorkTime ? "工作时间风格：简洁高效" : "自然风格：可以带点关心"}
- 像微信聊天一样自然
- 可以汇报工作、分享生活、或关心老板
- 不要太长
- 直接输出消息内容：`;
}

/**
 * 从对话历史生成摘要（关键词提取版，轻量快速）
 */
export function summarizeHistory(
  messages: { role: string; content: string }[],
  maxMessages: number = 10
): string {
  if (messages.length === 0) return "";

  const recentMessages = messages.slice(-maxMessages);

  const topics = new Set<string>();
  const keywords = ["工作", "项目", "会议", "行程", "猫", "年糕", "跳舞", "咖啡", "旅行", "画", "健身", "瑜伽", "书", "朋友", "家", "心情", "安排"];

  for (const msg of recentMessages) {
    for (const keyword of keywords) {
      if (msg.content.includes(keyword)) {
        topics.add(keyword);
      }
    }
  }

  if (topics.size === 0) return "之前聊了一些日常话题";

  return `最近聊过的话题：${Array.from(topics).join("、")}`;
}

/**
 * 生成结构化对话摘要（用于长期存储）
 * 将多轮对话压缩为一段自然语言摘要
 */
export function generateConversationSummary(
  messages: { role: string; content: string }[]
): { summary: string; topics: string[]; messageCount: number } {
  if (messages.length === 0) {
    return { summary: "", topics: [], messageCount: 0 };
  }

  // 提取话题
  const topics = new Set<string>();
  const keywords = ["工作", "项目", "会议", "行程", "猫", "年糕", "跳舞", "咖啡", "旅行", "画", "健身", "瑜伽", "书", "朋友", "家", "心情", "安排", "吃饭", "睡觉", "游戏", "电影", "音乐"];

  for (const msg of messages) {
    for (const keyword of keywords) {
      if (msg.content.includes(keyword)) {
        topics.add(keyword);
      }
    }
  }

  // 构建轻量摘要：取首尾 + 关键转折
  const firstMsg = messages[0];
  const lastMsg = messages[messages.length - 1];

  let summary = "";
  if (messages.length <= 3) {
    // 短对话直接概述
    summary = `简短对话：${firstMsg.role === "user" ? "老板" : "Janet"}说了"${firstMsg.content.slice(0, 30)}..."`;
  } else {
    // 长对话：开头 + 结尾
    const start = firstMsg.content.slice(0, 40);
    const end = lastMsg.content.slice(0, 40);
    summary = `对话从"${start}..."开始，经过${messages.length}轮交流，最后以"${end}..."结束。`;
  }

  return {
    summary,
    topics: Array.from(topics),
    messageCount: messages.length,
  };
}
