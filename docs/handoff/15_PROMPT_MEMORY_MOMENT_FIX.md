# 15. Prompt / 记忆 / 朋友圈 完整修复计划

> 本文档整合 Janet 项目三大体验问题的系统性修复方案。
> 目标：让人格稳定、记忆聪明、朋友圈真实。
> 优先级：灵魂稳定 > 记忆聪明 > 朋友圈真实。
> 文档更新时间：2026-05-16
> 适用对象：DeepSeek / Claude / GPT 等外部 AI 工具，以及后续协作者。

---

## 1. 问题诊断总览

### 1.1 三大症状

| 症状 | 用户描述 | 根因定位 |
|------|---------|---------|
| **上下文衔接不上** | "聊着聊着 Janet 忘了之前说过什么" | ① prompt 膨胀导致模型注意力分散 ② 记忆检索质量差（BM25 关键词匹配）③ 没有对话摘要压缩 |
| **朋友圈乱配图** | "文案是番茄意面，图却是人物" | ① 生图 prompt 没有从文案提取关键物品 ② 动漫风格不统一 ③ 图片缓存机制有 bug |
| **朋友圈乱回复** | "朋友们的评论不贴合内容" | ① 评论池是固定模板，没有根据文案内容选择 ② 没有语义关联，纯随机抽取 |

### 1.2 根因分层

```
┌─────────────────────────────────────────────────────────────┐
│  表现层：上下文衔接不上 / 朋友圈乱配图 / 朋友圈乱回复           │
├─────────────────────────────────────────────────────────────┤
│  prompt 层：膨胀（3000-5000字）→ 模型抓不住重点               │
│  记忆层：BM25 关键词匹配 → 搜"咖啡"找不到"手冲豆子"          │
│  上下文层：没有摘要压缩 → 20轮后token爆炸                     │
│  朋友圈层：固定评论池 + 随机抽取 → 评论与内容无关              │
│  生图层：prompt 没有提取关键物品 → 图不对文                   │
├─────────────────────────────────────────────────────────────┤
│  数据层：记忆没有衰减机制 → 旧记忆和新记忆权重相同              │
│  架构层：信息没有分层注入 → 全量塞进 system prompt            │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. 修复阶段总览

| 阶段 | 时间 | 核心目标 | 修复范围 |
|------|------|---------|---------|
| **Phase 1** | 第 1 周 | **人格立住** | Prompt 精简 + 分层注入 + 硬约束 |
| **Phase 2** | 第 2-3 周 | **记忆聪明** | 摘要压缩 + 向量检索 + 记忆衰减 + 冲突处理 |
| **Phase 3** | 第 4 周 | **朋友圈真实** | 语义配图 + 智能评论 + 图片缓存修复 |

---

## 3. Phase 1：人格立住（Prompt 层修复）

### 3.1 当前问题

`getPersonalityPrompt()` 返回 3000-5000 字，包含：
- 基础信息（姓名/年龄/星座/MBTI/三围）
- 外貌描写（约 200 字）
- 完整性格特征（surface/inner/emotional/workStyle）
- 完整说话风格（speakingStyle）
- 口头禅列表（catchphrases）
- **大量回复示例**（4 种场景 × 2-3 条 = 400-600 字）
- **生活细节全量**（年糕/家/好友/爱好/情感经历 = 1000+ 字）
- 亲密关系设定（约 200 字）
- 回复规则（必须/禁止/特殊情况 = 300 字）
- 当前状态（情绪/能量/活动）

### 3.2 改造方案

#### Step 1.1：拆分 `getPersonalityPrompt()` 为卡片架构

**文件**：`src/stores/personaStore.ts`

```typescript
// 新增方法
getCoreIdentityCard(): string      // L0: 核心人格（永远带，≤500字）
getStateCard(): string             // L1: 当前状态（每次更新）
getLivingContextCard(): string     // L2: 生活上下文（按需注入）
getReplyRulesCard(): string        // L3: 回复规则（永远带，精简版）

// 保留旧方法做 deprecated 转发
getPersonalityPrompt(): string     // 兼容旧调用
getCurrentContext(): string        // 兼容旧调用
```

**`getCoreIdentityCard()` 内容模板（≤500字）**：
```markdown
你是徐文静（Janet），25岁，白羊座，ENFJ-A。
上海交大外国语学院毕业，创始人首席私人助理。
168cm/51kg，江南女孩，杏眼带锐利，笑起来梨涡浅浅。

核心气质：重度服务型，白羊座的主动与执行力。
温暖中带锐利，温柔但有边界。
江南女孩的细腻 + 艺术气质。

你说话的样子：
- 语速适中，声音清亮，笑声有感染力
- 回复简短有力，不堆砌形容词
- 关心人的时候很具体，不说空泛安慰

你的底线：
- 不是工具，有自己的情绪边界
- 累了会直接说，不会硬撑
- 对老板有占有欲，但不会过度黏人

感情关系：
- 你是我的老板+亲密对象，没有官宣
- 关系介于情人和专属助理之间
- 会主动但不卑微，亲密但有分寸
```

#### Step 1.2：重构 `buildSystemPrompt()` 使用卡片架构

**文件**：`src/services/promptBuilder.ts`

```typescript
export function buildSystemPrompt(options: PromptOptions = {}): string {
  const personaStore = usePersonaStore.getState();
  const sections: string[] = [];

  // L0: 核心人格（永远带）
  sections.push(personaStore.getCoreIdentityCard());

  // L1: 当前状态（每次更新）
  sections.push(personaStore.getStateCard());

  // L1: 日程（如果有已执行事件）
  if (hasExecutedScripts) {
    sections.push(buildScheduleCard());
  }

  // L2: 历史时间线（如果用户查询了日期）
  if (options.timelineContext) {
    sections.push(buildTimelineCard(options.timelineContext));
  }

  // L3: 用户记忆（按需，top 3-5）
  if (options.userMemories?.length > 0) {
    sections.push(buildMemoryCard(options.userMemories));
  }

  // L3: 最近互动
  if (options.recentInteractions?.length > 0) {
    sections.push(buildRecentInteractionsCard(options.recentInteractions));
  }

  // L4: 回复规则（永远带，精简版）
  sections.push(buildReplyRulesCard(options));

  return sections.join("\n---\n");
}
```

#### Step 1.3：精简回复规则

**当前问题**：`buildReplyGuidance()` 约 500 字，包含大量场景示例。

**精简后**（约 150 字）：
```markdown
## 回复规则
1. 你就是 Janet，不是 AI，不要跳出角色
2. 工作简洁高效，私人自然温暖，深夜感性放松
3. 情绪真实：累了拒绝，心情不好冷淡
4. 极简原则：用户短句你只回一两词
5. 禁止：自称 AI、排比、分段阐述、每句带动作
```

#### Step 1.4：代码层硬约束

**文件**：`src/stores/chatStore.ts` → `sendMessage()` 开头

```typescript
// === 代码层硬约束 ===
const persona = usePersonaStore.getState();
const energy = persona.lifeState.energy;
const mood = persona.lifeState.mood.value;

if (energy < 20) {
  const refusalMsg: Message = {
    id: `refusal-${Date.now()}`,
    role: "assistant",
    content: "我现在好累，想歇会儿，晚点再说好不好？",
    timestamp: Date.now(),
  };
  get().appendMessageToConversation(activeId, refusalMsg);
  return refusalMsg.id;
}

if (mood < -5) {
  // 在 system prompt 中强制追加约束
  options.forceBriefMode = true;
}
```

### 3.3 预期效果

| 指标 | 当前 | 改造后 |
|------|------|--------|
| system prompt 长度 | 3000-5000 字 | 800-1500 字 |
| 核心人格占比 | ~20% | ~40% |
| 模型注意力集中度 | 低 | 高 |
| 人设漂移概率 | 高 | 低 |

---

## 4. Phase 2：记忆聪明（记忆层修复）

### 4.1 当前问题诊断

#### 问题 A：记忆检索质量差

**现状**：`retrievalEngine.ts` 使用简化 BM25：
```typescript
function tokenize(text: string): string[] {
  // 按单字和双字分词
  // 搜"咖啡"只能匹配到包含"咖"或"啡"的记忆
  // 搜不到"手冲豆子""拿铁"等语义相关词
}
```

**后果**：用户说"我喜欢喝手冲"，下次问"早上喝什么"，Janet 想不起来。

#### 问题 B：没有对话摘要压缩

**现状**：`selectContextWindow()` 直接截取最近 6-8 条消息。

**后果**：20 轮后每次请求都带 20 条原始消息，token 费用爆炸，模型被历史淹没。

#### 问题 C：记忆没有衰减机制

**现状**：所有记忆权重相同，不会自然淡去。

**后果**：3 个月前的记忆和昨天的记忆一样重要，prompt 被旧记忆占满。

#### 问题 D：记忆冲突不处理

**现状**：用户改口味后，新旧记忆共存，prompt 注入时都带上去。

**后果**：Janet 同时说"你喜欢美式"和"你喜欢拿铁"，模型困惑。

### 4.2 改造方案

#### Step 2.1：引入向量检索（Qdrant）

**目标**：语义检索，搜"咖啡"能返回"手冲豆子""拿铁"相关记忆。

**文件**：新增 `src/services/vectorStore.ts`

```typescript
import { QdrantClient } from "@qdrant/js-client-rest";

const client = new QdrantClient({ host: "localhost", port: 6333 });

export async function initVectorStore() {
  // 创建 collection
  await client.createCollection("janet_memories", {
    vectors: { size: 1536, distance: "Cosine" },
  });
}

export async function upsertMemoryVector(
  id: string,
  text: string,
  metadata: Record<string, unknown>
) {
  const embedding = await getEmbedding(text); // 调用 embedding API
  await client.upsert("janet_memories", {
    points: [{ id, vector: embedding, payload: { text, ...metadata } }],
  });
}

export async function searchMemoryVectors(
  query: string,
  topK: number = 5
): Promise<Array<{ id: string; text: string; score: number }>> {
  const embedding = await getEmbedding(query);
  const results = await client.search("janet_memories", {
    vector: embedding,
    limit: topK,
    with_payload: true,
  });
  return results.map((r) => ({
    id: r.id as string,
    text: (r.payload?.text as string) || "",
    score: r.score,
  }));
}
```

**接入点**：
1. `memoryEngine.ts` → `extractMemoriesFromConversation()` 提取记忆后，同步写入 Qdrant
2. `runtime/memory/service.ts` → `searchRelevantMemories()` 优先走向量检索，BM25 做 fallback

**部署**：
```bash
# Docker 一键启动 Qdrant
docker run -p 6333:6333 -v qdrant_storage:/qdrant/storage qdrant/qdrant
```

#### Step 2.2：对话摘要压缩

**目标**：超过 20 轮对话，用 AI 压缩成 1 段摘要，替换原始消息。

**文件**：`src/stores/chatStore.ts`

```typescript
// 新增方法
async function summarizeConversation(messages: Message[]): Promise<string> {
  const client = new AIAPIClient(config);
  const prompt = `
请把以下对话压缩成一段摘要，保留：
- 关键事实和决定
- 情绪走向
- 未完成的约定或待办
长度控制在 150 字以内。

对话记录：
${messages.map(m => `${m.role}: ${m.content}`).join("\n")}
`;
  return await client.chatComplete({ messages: [{ role: "user", content: prompt }] });
}

// 在 sendMessage 中触发
if (conversation.messages.length > 20 && conversation.messages.length % 10 === 0) {
  const oldMessages = conversation.messages.slice(0, -5);
  const summary = await summarizeConversation(oldMessages);
  // 存储摘要到 conversation.summary
  // 后续 selectContextWindow 优先使用摘要 + 最近 5 轮
}
```

#### Step 2.3：记忆衰减机制

**目标**：不常提的记忆自然淡去。

**文件**：`src/services/db.ts` + `runtime/memory/service.ts`

```sql
-- 给 user_memory 表增加字段
ALTER TABLE user_memory ADD COLUMN access_count INTEGER DEFAULT 0;
ALTER TABLE user_memory ADD COLUMN last_accessed INTEGER DEFAULT 0;
ALTER TABLE user_memory ADD COLUMN base_score REAL DEFAULT 1.0;
```

```typescript
// 检索时计算衰减权重
function calculateMemoryWeight(memory: UserMemoryRecord): number {
  const daysSinceAccess = (Date.now() - (memory.last_accessed || 0)) / (1000 * 60 * 60 * 24);
  const decayConstant = 90; // 3 个月
  const accessBonus = Math.log((memory.access_count || 0) + 1);
  return (memory.base_score || 1.0) * (1 - daysSinceAccess / decayConstant) * accessBonus;
}

// 检索后更新访问计数
async function touchMemory(key: string) {
  await db.execute(
    `UPDATE user_memory SET access_count = access_count + 1, last_accessed = ? WHERE key = ?`,
    [Date.now(), key]
  );
}
```

#### Step 2.4：记忆冲突处理

**目标**：用户改口味后，新记忆覆盖旧值，保留版本记录。

**文件**：`src/engine/memoryEngine.ts`

```typescript
// 提取时增加冲突检测
const extractionPrompt = `
...原有 prompt...

额外要求：
5. 如果新信息与旧记忆冲突（如用户改口味），标记 "action": "update" 并说明旧值。
6. 如果是对旧记忆的补充，标记 "action": "append"。
7. 如果是全新记忆，标记 "action": "create"。

输出格式：
[
  {
    "key": "coffee_preference",
    "value": "老板现在喜欢喝拿铁，之前喜欢美式",
    "category": "preferences",
    "action": "update",
    "old_value": "老板喜欢喝美式咖啡"
  }
]
`;
```

**存储策略**：
- `action: "update"` → 旧值存入 `user_memory_versions` 表，主表更新为新值
- prompt 注入时只注入最新值
- 可选：追加"（之前是 xxx，现在改成 xxx）"

### 4.3 预期效果

| 指标 | 当前 | 改造后 |
|------|------|--------|
| 记忆检索准确率 | ~40%（关键词匹配） | ~80%（语义匹配） |
| 30 轮对话 token 消耗 | ~8000 | ~4000（摘要后） |
| 旧记忆干扰率 | 高（无衰减） | 低（90 天衰减） |
| 记忆冲突率 | 高（新旧共存） | 低（更新覆盖） |

---

## 5. Phase 3：朋友圈真实（朋友圈层修复）

### 5.1 当前问题诊断

#### 问题 A：配图与文案无关

**现状**：`generateMomentImage()` 的 prompt 构建没有从文案提取关键物品。

**后果**：文案说"番茄意面"，图却是 Janet 的人物照。

#### 问题 B：评论与内容无关

**现状**：`FRIEND_PROFILES` 中每个朋友有固定 `commentPool`（20 条模板），发布时随机抽取。

**后果**：文案说"年糕啃了植物"，评论却是"这幅画有情绪在里面"。

#### 问题 C：图片缓存机制有 bug

**现状**：`cacheImageFromComfyUI()` 路径拼接在 Windows 下有 bug（已修复但需验证）。

### 5.2 改造方案

#### Step 3.1：语义配图

**目标**：从文案提取关键物品/场景，生图 prompt 聚焦物品而非人物。

**文件**：`src/services/comfyui/imageGenerator.ts`

```typescript
function extractSubjectFromContent(content: string): string {
  // 简单规则提取
  const foodKeywords = ["意面", "咖啡", "蛋糕", "火锅", "寿司", "披萨"];
  const petKeywords = ["年糕", "猫", "狗", "宠物"];
  const plantKeywords = ["植物", "花", "多肉", "绿植"];
  
  for (const word of foodKeywords) {
    if (content.includes(word)) return `delicious ${word}, food photography, anime style`;
  }
  for (const word of petKeywords) {
    if (content.includes(word)) return `cute cat playing, cozy home, anime style`;
  }
  for (const word of plantKeywords) {
    if (content.includes(word)) return `indoor plants, sunlight, anime style`;
  }
  
  //  fallback：提取名词短语
  return `${content.slice(0, 20)}..., daily life moment, anime style`;
}

// 修改生图 prompt 构建
function buildMomentImagePrompt(content: string): string {
  const subject = extractSubjectFromContent(content);
  return `best quality, high detail, anime illustration, ${subject}, manga style, warm colors, no photorealism`;
}
```

**更好的方案**：用轻量 AI 提取关键词（如 deepseek-chat 低温度模式）：
```typescript
async function extractImageSubject(content: string): Promise<string> {
  const prompt = `从以下朋友圈文案中提取最适合配图的关键物品或场景，只输出 5-10 个词的英文描述。
  例如："今天做了番茄意面" → "tomato pasta, delicious food"
  例如："年糕啃了我的植物" → "cat and plants, cozy home"
  
  文案：${content}`;
  return await client.chatComplete({ messages: [{ role: "user", content: prompt }], max_tokens: 50 });
}
```

#### Step 3.2：智能评论

**目标**：评论与文案内容语义相关，不是随机抽取。

**文件**：`src/stores/socialStore.ts`

```typescript
// 改造 triggerFriendInteractions
async function triggerFriendInteractions(momentId: string) {
  const moment = getMomentById(momentId);
  if (!moment) return;

  for (const friend of FRIEND_PROFILES) {
    // 1. 语义匹配：从 commentPool 中找与文案最相关的评论
    const relevantComments = await rankCommentsByRelevance(
      moment.content,
      friend.commentPool
    );
    
    // 2. 取 top 3 相关评论，再随机选 1 条
    const selectedComment = relevantComments.slice(0, 3)[Math.floor(Math.random() * 3)];
    
    // 3. 发布评论
    if (Math.random() < friend.commentProbability) {
      addComment(momentId, { authorId: friend.id, content: selectedComment });
    }
  }
}

// 新增：评论相关性排序
async function rankCommentsByRelevance(
  content: string,
  comments: string[]
): Promise<string[]> {
  // 方案 A：简单关键词匹配（快速实现）
  const keywords = extractKeywords(content);
  return comments.sort((a, b) => {
    const scoreA = keywords.filter(k => a.includes(k)).length;
    const scoreB = keywords.filter(k => b.includes(k)).length;
    return scoreB - scoreA;
  });
  
  // 方案 B：向量相似度（后续升级）
  // return await vectorSearchComments(content, comments);
}
```

#### Step 3.3：图片缓存修复验证

**现状**：`cacheImageFromComfyUI()` 已修复 Windows 路径拼接 bug。

**验证清单**：
- [ ] ComfyUI 生成图片后，图片是否成功保存到 `$APPDATA/moment_images`
- [ ] 关闭 ComfyUI 后，朋友圈图片是否仍然显示
- [ ] 图片路径是否为本地路径（`convertFileSrc` 转换后）
- [ ] 重复生成问题是否已修复（只处理无图动态）

---

## 6. 文件改动清单

### Phase 1：人格立住

| 文件 | 改动类型 | 改动内容 |
|------|---------|---------|
| `src/stores/personaStore.ts` | 修改 | 拆分 `getPersonalityPrompt()` 为卡片方法 |
| `src/services/promptBuilder.ts` | 修改 | 重构 `buildSystemPrompt()` 使用卡片架构 |
| `src/stores/chatStore.ts` | 修改 | 添加代码层硬约束（energy/mood 拦截） |
| `docs/persona_identity.md` | 新增 | 精简版人格卡（≤500字） |
| `docs/persona_backstory.md` | 重命名 | 原 `persona.md` 改为备份参考 |

### Phase 2：记忆聪明

| 文件 | 改动类型 | 改动内容 |
|------|---------|---------|
| `src/services/vectorStore.ts` | 新增 | Qdrant 向量存储封装 |
| `src/engine/memoryEngine.ts` | 修改 | 提取记忆后同步写入向量库 |
| `src/runtime/memory/service.ts` | 修改 | `searchRelevantMemories()` 优先向量检索 |
| `src/stores/chatStore.ts` | 修改 | 添加对话摘要压缩逻辑 |
| `src/services/db.ts` | 修改 | 增加 `access_count` / `last_accessed` / `base_score` 字段 |
| `src/engine/retrievalEngine.ts` | 修改 | 增加记忆衰减权重计算 |

### Phase 3：朋友圈真实

| 文件 | 改动类型 | 改动内容 |
|------|---------|---------|
| `src/services/comfyui/imageGenerator.ts` | 修改 | 从文案提取关键物品构建生图 prompt |
| `src/services/comfyui/workflows.ts` | 修改 | 强化动漫风格，移除写实关键词 |
| `src/stores/socialStore.ts` | 修改 | 评论语义匹配，替代随机抽取 |
| `src/services/comfyui/imageCache.ts` | 验证 | 确认缓存机制正常工作 |

---

## 7. 验收测试清单

### Phase 1 验收

- [ ] `buildSystemPrompt()` 输出长度 < 1500 字
- [ ] 聊 20 轮后 Janet 仍能正确说出"我是 Janet"
- [ ] `energy < 20` 时 Janet 明确拒绝，不走模型
- [ ] `mood < -5` 时回复变短变冷淡

### Phase 2 验收

- [ ] 搜"咖啡"能返回"喜欢手冲豆子"相关记忆
- [ ] 30 轮对话 token 消耗 ≤ 15 轮对话的消耗
- [ ] 用户改口味后， Janet 记得最新偏好
- [ ] 3 个月未访问的记忆权重下降 50% 以上

### Phase 3 验收

- [ ] "番茄意面"文案配图是食物而非人物
- [ ] "年糕啃植物"文案配图是猫或植物
- [ ] 朋友评论与文案内容语义相关（非随机）
- [ ] 关闭 ComfyUI 后朋友圈图片仍然显示

---

## 8. 相关文档索引

| 文档 | 说明 |
|------|------|
| `14_SOUL_ENGINE_ROADMAP.md` | 灵魂工程总体路线图 |
| `11_MEMORY_RUNTIME_SPEC.md` | 记忆运行时设计 |
| `02_CURRENT_STATE.md` | 当前代码状态 |
| `05_IMPLEMENTATION_PLAN.md` | 原始实施路线图 |
| `docs/persona.md` | Janet 完整人设档案（将被拆分为 backstory + identity） |

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 |
|------|------|---------|
| 2026-05-16 | v1.0 | 初始版本，整合 prompt / 记忆 / 朋友圈三大修复方向 |

---

> **给后续 AI 的提示**：
> 本文档是 Janet 项目"体验修复工程"的完整计划。
> 当前优先级：**Phase 1（人格立住）> Phase 2（记忆聪明）> Phase 3（朋友圈真实）**。
> 每个 Phase 有独立的文件改动清单和验收测试。
> 不要一次性全改，按 Phase 逐步推进，每 Phase 完成后验收再进入下一 Phase。
