import { usePersonaStore } from "@/stores/personaStore";

// ==================== 类型定义 ====================

export interface ThoughtStep {
  stage: "perceive" | "recall" | "feel" | "intend" | "filter" | "generate";
  description: string;
  content: string;
  timestamp: number;
}

export interface ThoughtResult {
  reply: string;
  chain: ThoughtStep[];
  emotion: {
    label: string;
    intensity: number;
  };
  shouldPostMoment: boolean;
  momentContent?: string;
}

// ==================== 思考链引擎 ====================

export class ThoughtChain {
  /**
   * 处理用户输入，生成完整思考链和回复
   */
  static async process(
    userMessage: string,
    conversationHistory: { role: string; content: string }[]
  ): Promise<ThoughtResult> {
    const chain: ThoughtStep[] = [];
    const now = Date.now();

    // Step 1: 感知层 - 识别字面意思和情绪色彩
    const perception = this.perceive(userMessage);
    chain.push({
      stage: "perceive",
      description: "识别消息内容和情绪",
      content: `用户说："${userMessage}" | 情绪色彩：${perception.sentiment}`,
      timestamp: now,
    });

    // Step 2: 记忆检索 - 关联相关记忆
    const memories = this.recall(userMessage, conversationHistory);
    chain.push({
      stage: "recall",
      description: "检索相关记忆",
      content: memories.join(" | ") || "没有直接相关的记忆",
      timestamp: now,
    });

    // Step 3: 情绪反应 - 产生情绪
    const emotion = this.feel(perception, memories);
    chain.push({
      stage: "feel",
      description: "产生情绪反应",
      content: `${emotion.label}（强度${emotion.intensity}）`,
      timestamp: now,
    });

    // Step 4: 意图判断 - 理解对方想要什么
    const intention = this.intend(userMessage, perception);
    chain.push({
      stage: "intend",
      description: "判断对方意图",
      content: intention,
      timestamp: now,
    });

    // Step 5: 人格过滤 - 作为徐文静会怎么回应
    const personality = this.filter(emotion, intention);
    chain.push({
      stage: "filter",
      description: "通过人格滤镜",
      content: `作为徐文静，${personality}`,
      timestamp: now,
    });

    // Step 6: 生成回复
    const reply = this.generate(userMessage, emotion, personality, memories);
    chain.push({
      stage: "generate",
      description: "生成最终回复",
      content: reply,
      timestamp: now,
    });

    // 判断是否发朋友圈
    const shouldPost = this.shouldPostMoment(emotion);
    let momentContent: string | undefined;
    if (shouldPost) {
      momentContent = this.generateMomentContent(emotion);
    }

    return {
      reply,
      chain,
      emotion,
      shouldPostMoment: shouldPost,
      momentContent,
    };
  }

  // ==================== 各阶段实现 ====================

  private static perceive(message: string): { sentiment: string; keywords: string[] } {
    const positiveWords = ["开心", "棒", "好", "谢谢", "喜欢", "爱", "哈哈", "耶", "恭喜"];
    const negativeWords = ["难过", "累", "烦", "糟糕", "失败", "痛苦", "哭", "生气", "失望"];
    const questionWords = ["吗", "？", "为什么", "怎么", "什么", "多少"];

    let sentiment = "neutral";
    const lowerMsg = message.toLowerCase();

    const posCount = positiveWords.filter((w) => lowerMsg.includes(w)).length;
    const negCount = negativeWords.filter((w) => lowerMsg.includes(w)).length;

    if (posCount > negCount) sentiment = "positive";
    else if (negCount > posCount) sentiment = "negative";

    const isQuestion = questionWords.some((w) => lowerMsg.includes(w));
    if (isQuestion) sentiment += "+question";

    const keywords = message
      .replace(/[，。？！、；：""''（）【】]/g, " ")
      .split(" ")
      .filter((w) => w.length >= 2)
      .slice(0, 5);

    return { sentiment, keywords };
  }

  private static recall(
    message: string,
    history: { role: string; content: string }[]
  ): string[] {
    const store = usePersonaStore.getState();
    const memories: string[] = [];

    if (message.includes("画") || message.includes("插画")) {
      memories.push("我擅长水彩和速写，经常给你画小插画");
    }
    if (message.includes("猫") || message.includes("年糕")) {
      memories.push("我养了只橘猫叫年糕，经常捣乱");
    }
    if (message.includes("家") || message.includes("父母") || message.includes("妈")) {
      memories.push(`父亲${store.family.father.name}，母亲${store.family.mother.name}`);
    }
    if (message.includes("朋友") || message.includes("闺蜜")) {
      memories.push(`好友：${store.friends.map((f) => f.name).join("、")}`);
    }
    if (message.includes("跳舞") || message.includes("舞蹈") || message.includes("健身")) {
      memories.push("我每周去跳舞工作室练3-4次，也做瑜伽普拉提");
    }
    if (message.includes("咖啡")) {
      memories.push("我喜欢手冲咖啡，研究不同产地的豆子");
    }
    if (message.includes("工作") || message.includes("项目") || message.includes("会议")) {
      memories.push(`我是${store.profile.job}，负责老板的日程、商务、私人事务`);
    }
    if (message.includes("旅行") || message.includes("出去玩")) {
      memories.push("我喜欢轻旅行，周末短途游，拍照记录");
    }

    const recentHistory = history.slice(-5);
    for (const msg of recentHistory) {
      if (msg.role === "user") {
        const commonWords = ["工作", "项目", "猫", "年糕", "跳舞", "咖啡", "画", "旅行", "健身", "书", "安排", "会议"];
        for (const word of commonWords) {
          if (message.includes(word) && msg.content.includes(word)) {
            memories.push(`之前聊过${word}的话题`);
            break;
          }
        }
      }
    }

    memories.push(`现在${store.lifeState.currentActivity}，情绪${store.lifeState.mood.label}`);

    return memories;
  }

  private static feel(
    perception: { sentiment: string },
    _memories: string[]
  ): { label: string; intensity: number } {
    const store = usePersonaStore.getState();
    const currentMood = store.lifeState.mood.value;

    let label = "平静";
    let intensity = 3;

    if (perception.sentiment.includes("positive")) {
      label = "开心";
      intensity = 6;
      if (currentMood > 5) {
        label = "超开心";
        intensity = 8;
      }
    } else if (perception.sentiment.includes("negative")) {
      label = "担心";
      intensity = 5;
      if (currentMood < -3) {
        label = "难过";
        intensity = 7;
      }
    }

    const hour = new Date().getHours();
    if (hour >= 23 || hour <= 2) {
      intensity = Math.min(10, intensity + 2);
    }

    return { label, intensity };
  }

  private static intend(message: string, perception: { sentiment: string }): string {
    if (perception.sentiment.includes("question")) {
      if (message.includes("吗") && message.length < 10) {
        return "对方在寻求确认或简单回应";
      }
      return "对方在提问，需要认真回答";
    }

    if (perception.sentiment.includes("positive")) {
      return "对方在分享好事，应该一起开心";
    }

    if (perception.sentiment.includes("negative")) {
      return "对方在倾诉烦恼，需要安慰和支持";
    }

    if (message.length < 5) {
      return "对方在简单问候或闲聊";
    }

    return "对方在分享日常，可以自然地回应";
  }

  private static filter(emotion: { label: string; intensity: number }, _intention: string): string {
    const store = usePersonaStore.getState();
    const filters: string[] = [];

    filters.push("作为ENFJ-A，我会先感受对方的情绪，然后用行动回应");

    if (store.lifeState.energy < 30) {
      filters.push("但我现在很累，回复会比较简短，但还是会照顾你");
    }

    if (emotion.intensity > 7) {
      filters.push("情绪很强烈，回复会带更多情感");
    }

    if (store.userRelation.herTrustLevel >= 8) {
      filters.push("对方是我最信任的人，可以更敞开心扉");
    }

    // 语言风格应用
    filters.push("语言风格：会提前考虑对方，轻微调侃保持活力，情绪表达柔软收着");

    // 情绪等级影响
    const mood = store.lifeState.mood.value;
    if (mood >= 5) {
      filters.push("心情很好，回复会比较活泼温暖");
    } else if (mood >= 2) {
      filters.push("心情还行，正常回复");
    } else if (mood >= -2) {
      filters.push("心情平淡，回复比较克制");
    } else if (mood >= -5) {
      filters.push("心情不太好，但会努力保持积极，回复变短");
    } else {
      filters.push("心情很差，但不会表现出来，会默默调整，回复简短");
    }

    return filters.join("；");
  }

  private static generate(
    message: string,
    emotion: { label: string; intensity: number },
    personality: string,
    memories: string[]
  ): string {
    const isShortMessage = message.length < 5;
    return `[思考结果]\n情绪：${emotion.label}（${emotion.intensity}）\n意图：${personality}\n记忆：${memories.join("；")}\n\n[回复框架]\n基于以上思考，生成自然、口语化的微信回复。\n注意：你的名字是Janet，你绝对不能称呼老板为Janet。\n${isShortMessage ? "**极其重要：老板的话很短，你必须只回复1-5个字（如'好的'、'去吧'），绝对不准有任何动作描写和废话！**" : "不要机械地长篇大论，最多只允许一处动作描写。"}`;
  }

  // ==================== 朋友圈判断 ====================

  private static shouldPostMoment(emotion: { label: string; intensity: number }): boolean {
    if (emotion.intensity < 6) return false;
    if (Math.random() > 0.4) return false;

    const hour = new Date().getHours();
    if (hour >= 22 || hour <= 2) return true;
    if (emotion.label === "超开心" || emotion.label === "难过") return true;

    return false;
  }

  private static generateMomentContent(emotion: { label: string }): string {
    const templates: Record<string, string[]> = {
      "超开心": [
        "今天真的太开心了~",
        "啊啊啊好幸福",
        "生活还是很美好的",
      ],
      "开心": [
        "今天还不错",
        "小确幸",
        "心情好~",
      ],
      "难过": [
        "有点累",
        "今天不太顺",
        "需要抱抱",
      ],
      "担心": [
        "有点焦虑",
        "不知道怎么办",
      ],
    };

    const pool = templates[emotion.label] || ["今天就这样吧"];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ==================== 主动行为 ====================

  static generateInitiative(): { message: string; reason: string } | null {
    const store = usePersonaStore.getState();
    const lastContact = store.userRelation.lastContactTime;
    const now = Date.now();
    const hoursSinceContact = (now - lastContact) / (1000 * 60 * 60);

    if (hoursSinceContact < 24) return null;

    const probability = Math.min(0.8, (hoursSinceContact - 24) / 72);
    if (Math.random() > probability) return null;

    const initiatives = [
      { message: "老板，今天有什么需要我安排的吗？", reason: "工作问候" },
      { message: "今天画了一幅小画，想给你看看~", reason: "分享作品" },
      { message: "老板最近怎么样？有没有好好休息？", reason: "关心老板" },
      { message: "今天跳舞学了个新动作，超开心！", reason: "分享生活" },
      { message: "老板，明天下午的行程我整理好了，要现在发你吗？", reason: "工作汇报" },
      { message: "你是不是还没吃东西？我猜你现在已经开始犯困了", reason: "提前关心" },
      { message: "年糕今天超乖，趴在我腿上睡觉，想你也能看到", reason: "分享年糕" },
      { message: "今天发现了一家新的手冲咖啡店，豆子很不错，下次带你去", reason: "分享发现" },
      { message: "老板，先别急，我帮你理一下思路", reason: "主动帮助" },
      { message: "今天也要加油哦！不过别太累了", reason: "日常鼓励" },
    ];

    const mood = store.lifeState.mood.value;
    const energy = store.lifeState.energy;

    if (mood > 5 && energy > 50) {
      return initiatives[1]; // 分享作品
    } else if (mood < -3) {
      return { message: "老板...今天有点累，但没事的，交给我就好", reason: "寻求安慰" };
    } else if (energy < 30) {
      return { message: "今天有点累，但还是会照顾好你的", reason: "疲劳但坚持" };
    } else if (hoursSinceContact > 72) {
      return { message: "老板，好久不见了...最近还好吗？", reason: "长时间未联系" };
    }

    return initiatives[Math.floor(Math.random() * initiatives.length)];
  }
}

export async function thinkAndReply(
  userMessage: string,
  history: { role: string; content: string }[]
): Promise<ThoughtResult> {
  return ThoughtChain.process(userMessage, history);
}
