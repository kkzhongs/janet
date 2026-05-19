import { AIAPIClient } from "@/services/api/client";
import { useSettingsStore } from "@/stores/settingsStore";
import { upsertUserMemory, getAllUserMemories } from "@/services/db";
import { Message } from "@/services/api/types";

/**
 * 记忆提取器 (Memory Extractor)
 * 在后台静默运行，阅读最近的聊天记录，提取出关于老板的个人喜好、习惯、事件等。
 */
export async function extractMemoriesFromConversation(messages: Message[]) {
  // 我们不再强制只取最近 10 条，而是使用传入的“未提取过的消息列表”
  // 为了防止单次上下文过大，最大限制取最近的 40 条
  const recentMessages = messages.slice(-40);
  if (recentMessages.length === 0) return;

  const settings = useSettingsStore.getState();
  const config = settings.getActiveConfig();
  if (!config) return;

  // 如果没有配置API Key（且不是ollama），则不执行
  if (config.provider !== "ollama" && !config.apiKey) return;

  const client = new AIAPIClient(config);

  // 格式化对话记录供大模型阅读
  const chatHistory = recentMessages
    .map((m) => `${m.role === "user" ? "老板" : "Janet"}: ${m.content}`)
    .join("\n");

  // 获取现有的长期记忆作为参考
  let oldMemoriesContext = "暂无旧记忆。";
  try {
    const allMemories = await getAllUserMemories();
    const preferenceMemories = allMemories.filter((m) => !m.key.startsWith("daily_interaction_"));
    if (preferenceMemories.length > 0) {
      oldMemoriesContext = preferenceMemories
        .map((m) => `[${m.category}] ${m.key}: ${m.value}`)
        .join("\n");
    }
  } catch (error) {
    console.error("[MemoryEngine] 读取旧记忆失败:", error);
  }

  const extractionPrompt = `你是一个后台记忆整理引擎。
请阅读以下老板和Janet之间的最近聊天记录，并结合已经存在的旧记忆，提取和更新关于"老板"的重要个人档案。

请提取以下维度的信息（如果聊天记录中没有体现某维度，可以忽略）：
1. preferences: 个人喜好（饮食、颜色、物品等）
2. habits: 生活/工作习惯（作息、做事风格等）
3. events: 最近发生的重大事件
4. relationship: 对Janet的态度或特殊互动模式

要求：
1. 必须输出合法的 JSON 数组，每个元素包含 key, value, category。
2. value 必须是“一句完整的自然语言总结”，而不是简单的短语。例如：不要写“不吃香菜”，要写“饮食偏好上，老板明确表示过绝对不吃香菜”。
3. key 作为记忆的唯一标识。如果你认为某条新信息是对旧记忆的更新或补充，请使用与旧记忆相同的 key。如果是全新的记忆，请创建一个简短的英文或拼音 key（例如 "food_xiangcai"）。
4. 绝对不要输出解释、Markdown 代码块、<think> 等无关内容。

输出示例：
[
  {
    "key": "sleep_habit",
    "value": "作息习惯上，老板经常在凌晨两三点还在加班，习惯晚睡。",
    "category": "habits"
  }
]

已经存在的旧记忆（供你参考，避免重复提取，或者你可以决定更新它们）：
${oldMemoriesContext}

本次需要分析的聊天记录如下：
${chatHistory}`;

  try {
    console.log("[MemoryEngine] 开始提取记忆...");
    const resultTextRaw = await client.chatComplete({
      model: settings.activeModel,
      messages: [{ role: "user", content: extractionPrompt }],
      temperature: 0.1, // 低温度，保证输出JSON的稳定性
      max_tokens: 500,
      stream: false,
    });

    let resultText = resultTextRaw.trim();
    // 尝试清洗可能带有的 markdown 代码块
    if (resultText.startsWith("```json")) {
      resultText = resultText.substring(7);
    } else if (resultText.startsWith("```")) {
      resultText = resultText.substring(3);
    }
    if (resultText.endsWith("```")) {
      resultText = resultText.substring(0, resultText.length - 3);
    }
    resultText = resultText.trim();

    if (!resultText || resultText === "[]") {
      console.log("[MemoryEngine] 未提取到新记忆。");
      return;
    }

    const extractedMemories = JSON.parse(resultText);

    if (Array.isArray(extractedMemories) && extractedMemories.length > 0) {
      console.log("[MemoryEngine] 成功提取到新记忆:", extractedMemories);

      // 遍历保存到 SQLite 数据库中
      for (const mem of extractedMemories) {
        if (mem.key && mem.value) {
          await upsertUserMemory(mem.key, mem.value, mem.category || "general", {
            confidence: 0.8,
            sourceType: "chat_extraction",
          });
        }
      }
    }
  } catch (error) {
    console.error("[MemoryEngine] 记忆提取失败:", error);
  }
}
