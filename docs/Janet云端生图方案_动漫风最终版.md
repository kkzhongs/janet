# Janet 云端生图技术方案（最终版 — 动漫风）

> 风格已确认：统一动漫/二次元插画风。
> 主生图 API：通义万相（国内直连）。
> NSFW 备用：Grok Image（需梯子，对话私发场景）。
> ComfyUI 已完全删除，从零重建。
> 让 DeepSeek 直接按此实施。

---

## 一、核心决策

| 决策项 | 结论 |
|--------|------|
| **风格** | **统一动漫/二次元插画风**（anime style, detailed illustration） |
| **主 API** | 通义万相（已有 API key，国内直连） |
| **NSFW 备用** | Grok Image（走梯子，仅对话私发） |
| **人物一致性** | 通义万相「角色参考」/ ImageRef + 4 张动漫三视图 |
| **应用场景** | ① 朋友圈配图 ② 对话中主动/被动发图（含亲密场景） |
| **ComfyUI** | 已完全删除 |

**为什么选动漫风**

- 你有完整的 4 套动漫三视图资产（职场/休闲/浴袍/T恤）， asset 质量高
- 动漫特征明显（大眼睛、柔和线条、固定发型），API 做角色参考时锁定效果更好
- 通义万相对动漫风格的出图稳定性优于写实人物锁定
- NSFW 场景的过审容错率比写实风更高
- Janet 的人格设定是温暖真实的助理，但「画面表现风格」和「人格真实性」可以分离，用户接受度高

---

## 二、双通道架构

```
触发来源
├── 朋友圈（socialStore.createMoment）
│   └── generateMomentImage()
│       └── provider: 通义万相
│       └── nsfwLevel: safe / suggestive（封顶 suggestive，不过度暴露）
│       └── 返回值: localPath → 朋友圈展示
│
└── 对话中（chatStore.sendMessage / 主动行为）
    └── generateChatImage()
        ├── 判断 nsfwLevel:
        │   ├── safe / suggestive → 通义万相
        │   └── explicit → Grok Image（梯子）
        └── 返回值: localPath → 聊天消息以图片形式发送
```

---

## 三、参考图准备（关键）

把以下 4 张图放在：

```
src/assets/reference/
├── janet_suit.png          // 西装套装+丝袜（职场/正式场景）
├── janet_casual.png        // 白色衬衫+米色长裤（休闲/日常场景）
├── janet_bathrobe.png      // 白色浴袍（居家/亲密场景）
├── janet_pajamas.png       // T恤+短裤（居家/休闲场景）
```

**参考图选择策略**：

| 场景 | 传哪张参考图 | 说明 |
|------|-------------|------|
| 朋友圈-穿搭/职场 | `janet_suit.jpg` | 西装三视图，最正式 |
| 朋友圈-休闲/街景 | `janet_casual.jpg` | 衬衫+长裤，日常感 |
| 朋友圈-居家/美食 | `janet_pajamas.jpg` | T恤+短裤，温馨 |
| 对话-亲密/NSFW | `janet_bathrobe.jpg` | 浴袍，最接近 suggestive 氛围 |

**注意**：
- 每次只传 **1 张** 参考图。通义万相 `ref_mode: 'character'` 单图效果最稳定，多图容易风格打架。
- 所有参考图必须是**同一画风**（都是二次元/动漫风），不能混写实素材。
- 分辨率建议 512x512 或 1024x1024，JPG/PNG。

---

## 四、Prompt 模板（动漫风）

### 人物锁定前缀（每次必带）

```
「动漫风格插画，25岁中国女孩，名叫徐文静，黑色长发高马尾，
杏眼明亮有神，面容精致温柔，身材匀称窈窕，气质温暖中带活力」
```

这是文字 fallback，即使参考图偶尔锁不住，prompt 也能把人物特征拉回来。

### 场景模板

```typescript
function buildAnimePrompt(ctx: ImageGenContext): string {
  const parts = [
    // 画风声明（放在最前面，权重最高）
    'anime style, detailed illustration, soft shading, clean line art',
    
    // 人物
    '25-year-old Chinese girl, long black hair in high ponytail, bright almond eyes, gentle warm expression, slim elegant figure',
    
    // 服装
    `wearing ${ctx.outfit}`,
    
    // 场景
    ctx.scene,
    
    // 光线与氛围
    ctx.timeOfDay === '晚上' ? 'warm indoor lighting, cozy atmosphere, soft shadows' :
    ctx.timeOfDay === '下午' ? 'afternoon sunlight, warm golden tones, gentle glow' :
    'bright natural lighting, clear and fresh atmosphere',
    
    // 情绪表情
    ctx.mood > 5 ? 'bright cheerful smile, sparkling eyes' :
    ctx.mood > 0 ? 'soft gentle gaze, calm and warm expression' :
    ctx.mood > -5 ? 'slightly thoughtful, quiet and composed' :
    'gentle melancholic look, soft dim lighting',
    
    // 画质要求（固定尾部）
    'high quality illustration, detailed facial features, beautiful color palette, masterpiece'
  ];

  return parts.join(', ');
}
```

### 负面 Prompt（固定）

```
"photorealistic, 3d render, photography, western cartoon, disney style, 
low quality, blurry, deformed face, extra fingers, bad anatomy, 
watermark, text, signature, oversaturated, dark gloomy"
```

注意：**动漫风要排除 photorealistic、3d render、photography、western cartoon**，否则会跑偏成写实或欧美卡通风。

---

## 五、朋友圈 vs 对话私发的 Prompt 差异

| 场景 | 画面内容 | 氛围关键词 |
|------|---------|-----------|
| **朋友圈-穿搭** | 中景/全身，展示服装，背景咖啡厅/商场/办公室 | daily life, fashion, elegant pose |
| **朋友圈-美食** | 中景，Janet 坐在餐桌前，食物在画面中 | warm lighting, food, cozy |
| **朋友圈-出游** | 全身或中景，景点/街道背景，笑容明亮 | travel, scenic background, cheerful |
| **对话-自拍** | 半身/近景，看向镜头，背景室内 | selfie angle, intimate, close-up |
| **对话-亲密** | 中景，卧室/沙发，姿态放松，眼神温柔 | bedroom, soft lighting, gentle, suggestive atmosphere |

**NSFW/Suggestive Prompt 写法**：

用氛围+服装+情绪，避免直接描述器官或动作。

- "刚从浴室出来，裹着白色浴巾，长发还带着水珠，坐在床边用毛巾擦头发，卧室暖黄灯光，神情慵懒温柔"
- "穿着丝绸吊带睡裙，侧卧在沙发上，一只手撑着头，看向镜头，台灯柔和的侧光"
- "刚睡醒，穿着宽松的白色T恤，头发有些乱，揉着眼睛，晨光从窗帘透进来"

---

## 六、Provider 实现

### 6.1 通义万相 Provider `src/providers/WanxProvider.ts`

```typescript
class WanxProvider implements ImageProvider {
  name = 'wanx';
  supportsReference = true;      // 支持参考图/角色一致性
  supportsNSFW = false;          // 国内 API 不过 NSFW
  apiKey: string;
  baseURL = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/text2image/image-synthesis';

  async generate(req: ImageGenRequest): Promise<{url: string, cost: number}> {
    const body = {
      model: 'wanx2.1-t2i-turbo',     // 或 wanx2.1-t2i-plus（质量更好）
      input: {
        prompt: this.enhancePrompt(req.prompt),
        negative_prompt: req.negativePrompt || DEFAULT_NEGATIVE,
        ...(req.referenceImage ? {
          ref_img: await fs.readFile(req.referenceImage, {encoding: 'base64'}),
          ref_mode: 'character'         // 角色参考，保持人物一致
        } : {})
      },
      parameters: {
        size: this.mapAspectRatio(req.aspectRatio),  // '1024*1024' / '768*1344' / '1024*576'
        n: 1,
        style: '<anime>'                // 动漫风格！！！
      }
    };

    // 1. 提交任务（异步）
    const taskRes = await fetch(this.baseURL, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const taskData = await taskRes.json();
    const taskId = taskData.output.task_id;

    // 2. 轮询结果（通义万相是异步任务）
    const resultUrl = await this.pollTaskResult(taskId);
    return { url: resultUrl, cost: estimatedCost };
  }

  private async pollTaskResult(taskId: string): Promise<string> {
    const queryURL = `https://dashscope.aliyuncs.com/api/v1/tasks/${taskId}`;
    for (let i = 0; i < 30; i++) {  // 最多等 60 秒
      const res = await fetch(queryURL, { headers: { 'Authorization': `Bearer ${this.apiKey}` } });
      const data = await res.json();
      if (data.output?.task_status === 'SUCCEEDED') {
        return data.output.results[0].url;
      }
      if (data.output?.task_status === 'FAILED') {
        throw new Error(data.output?.message || 'Wanx task failed');
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    throw new Error('Wanx polling timeout');
  }
}
```

**关键**：
- `style: '<anime>'` 固定动漫风格
- `ref_mode: 'character'` 锁定角色一致性
- 异步轮询 + 60 秒超时

### 6.2 Grok Image Provider `src/providers/GrokImageProvider.ts`

```typescript
class GrokImageProvider implements ImageProvider {
  name = 'grok_image';
  supportsReference = false;     // 目前 Grok 参考图支持有限
  supportsNSFW = true;           // 可处理更自由的 prompt
  apiKey: string;
  baseURL = 'https://api.x.ai/v1/images/generations';

  async generate(req: ImageGenRequest): Promise<{url: string, cost: number}> {
    // Grok 对 anime 的支持一般，但可以尝试
    // 如果效果不佳，prompt 中适度保留 anime 关键词，但降低期望
    const body = {
      model: 'grok-2-image',
      prompt: req.prompt,
      n: 1,
      size: this.mapSize(req.aspectRatio)   // '1024x1024' / '1024x1536'
    };

    const res = await fetchWithTimeout(this.baseURL, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }, 10000);  // 10 秒超时

    const data = await res.json();
    return { url: data.data[0].url, cost: estimatedCost };
  }
}
```

**注意**：Grok 是写实风模型，对 anime 的支持一般。如果 Grok 出的 NSFW 图动漫感不够强，有两个选项：
1. 接受「写实动漫 hybrid」风格（可能也好看）
2. 换 NovelAI 或本地动漫模型做 NSFW（但需要额外部署）

建议先测试 Grok 的 anime prompt 效果，不行再换。

---

## 七、图片存储与展示

### 本地存储

```typescript
async function downloadImage(url: string, category: string): Promise<string> {
  const timestamp = Date.now();
  const filename = `${category}_${timestamp}.png`;
  const dir = await path.appDataDir();
  const saveDir = await path.join(dir, 'images', category);
  await fs.mkdir(saveDir, { recursive: true });
  const savePath = await path.join(saveDir, filename);
  
  const response = await fetch(url);
  const blob = await response.blob();
  const arrayBuffer = await blob.arrayBuffer();
  await fs.writeFile(savePath, new Uint8Array(arrayBuffer));
  
  return savePath;
}
```

### 数据库表

```sql
CREATE TABLE generated_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  local_path TEXT NOT NULL,
  provider TEXT NOT NULL,         -- 'wanx' / 'grok_image'
  prompt TEXT,
  category TEXT,                  -- 'moment' / 'chat_selfie' / 'chat_intimate'
  nsfw_level TEXT,                -- 'safe' / 'suggestive' / 'explicit'
  created_at INTEGER,
  used_in_moment_id INTEGER,
  cost REAL
);
```

---

## 八、对话中发图集成

### 触发方式

1. **用户主动请求**："给我看看你现在的样子" / "拍张自拍给我" / "今天穿什么"
2. **Janet 主动发图**：根据 mood/schedule 自动生成（换新衣服、在好看的地方、亲密时刻）

### 聊天消息类型

```typescript
interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;             // 配文
  type: 'text' | 'image' | 'image_with_text';
  imagePath?: string;          // 本地图片路径
  metadata?: {
    generatedBy?: string;
    prompt?: string;
  };
}
```

### 处理流程

```typescript
async handleUserRequest(userMessage: string) {
  const isImageRequest = this.detectImageRequest(userMessage);
  
  if (isImageRequest) {
    const ctx = {
      scene: extractScene(userMessage),
      mood: personaStore.mood,
      outfit: personaStore.currentOutfit,
      location: personaStore.currentLocation,
      timeOfDay: getCurrentTimeOfDay(),
    };
    
    const nsfwLevel = this.detectNSFWIntent(userMessage);
    const genReq = buildAnimePrompt(ctx, nsfwLevel);
    const result = await imageGenService.generate(genReq);
    
    if (result.success) {
      const imageMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        content: generateImageCaption(ctx),  // 配一句文案
        type: 'image_with_text',
        imagePath: result.localPath
      };
      this.messages.push(imageMsg);
    } else {
      // 降级为纯文字
      this.messages.push({
        id: generateId(),
        role: 'assistant',
        content: '刚才没拍好呢，用文字跟你说吧～',
        type: 'text'
      });
    }
  }
}
```

### 主动发图触发点

在 `lifeEngine.ts` 的 `generateRandomEvent()` 中增加：

```typescript
{
  type: 'send_image',
  condition: () => personaStore.mood > 3 && Math.random() < 0.3,
  generate: async () => {
    const ctx = { ... };  // 当前状态
    const result = await imageGenService.generate({
      ...buildAnimePrompt(ctx, 'safe'),
      category: 'chat_selfie'
    });
    return result.success ? result.localPath : null;
  }
}
```

---

## 九、错误降级

```
用户请求生图
    ↓
判断 nsfwLevel
    ↓
如果是 suggestive / safe:
    尝试通义万相（60秒轮询超时）
        ↓ 失败（过滤/超时/网络）
    如果是 suggestive 且通义被拒:
        尝试 Grok Image（带 anime 关键词）
        ↓ 失败
    返回纯文字："这幅画没画好呢，晚点再拍给你～"

如果是 explicit:
    尝试 Grok Image（10秒超时）
        ↓ 失败
    降级为 suggestive + 通义万相（更亲密但不过界的氛围 prompt）
        ↓ 失败
    返回文字："这种事……用文字说给你听吧～" / "等见面了再让你看～"
```

**防重复生成**：
- 全局锁 `isGeneratingImage = true` 时拒绝新请求
- 或队列 `imageQueue.push(req)` 串行执行

---

## 十、网络与代理配置

| 域名 | 规则 | 说明 |
|------|------|------|
| `api.deepseek.com` | DIRECT | 聊天 API |
| `api.telegram.org` | PROXY | Telegram Bot |
| `api.x.ai` | PROXY | Grok Image |
| `dashscope.aliyuncs.com` | DIRECT | 通义万相 |
| `api.openai.com` | PROXY | 如果以后接 DALL-E / embedding |

梯子必须开 **Rule 模式**，确认包含 `dashscope.aliyuncs.com` 直连、`x.ai` 代理。

---

## 十一、成本估算

通义万相（参考价格）：

| 模型 | 约价 |
|------|------|
| wanx2.1-t2i-turbo | ~0.06-0.08元/张 |
| wanx2.1-t2i-plus | ~0.12-0.16元/张 |

月度配额建议：
- 通义万相：150 张/月 ≈ 10-20 元
- Grok Image：50 张/月（NSFW）≈ 10-20 元（取决于 xAI 定价）
- 总计：~30 元/月

---

## 十二、实施优先级

### Phase 1（今晚必须完成）：基础通路
1. 写 `WanxProvider.ts`，接入通义万相异步轮询
2. 写 `imageGenService.ts` 统一封装
3. 写 `imagePromptEngine.ts`，实现 anime 风格 prompt 模板
4. 把 4 张参考图放到 `src/assets/reference/`
5. 测一张图：prompt → 提交 → 轮询 → 下载 → 展示

### Phase 2（明后天）：双场景集成
6. 朋友圈模块：发圈时调用 `generateMomentImage()`
7. 聊天模块：用户请求发图时调用 `generateChatImage()`
8. 数据库建表 `generated_images`
9. 本地文件存储 + 前端图片展示

### Phase 3（下周）：体验优化
10. 接入 Grok Image（NSFW 场景）
11. 对话中 NSFW 意图检测 + 分级路由
12. 配额管理和错误降级
13. 主动发图：lifeEngine 增加 `send_image` 事件
14. 根据实际出图效果调优 prompt 模板

---

## 十三、DeepSeek 实施检查清单

- [ ] 删除所有 ComfyUI 残留代码
- [ ] 新增 `src/providers/WanxProvider.ts`
- [ ] 新增 `src/providers/GrokImageProvider.ts`（后续再上）
- [ ] 新增 `src/services/imageGenService.ts`
- [ ] 新增 `src/engine/imagePromptEngine.ts`
- [ ] 4 张参考图放入 `src/assets/reference/`
- [ ] 修改 `socialStore.ts`：朋友圈发布调用生图服务
- [ ] 修改 `chatStore.ts`：增加图片消息类型 + 用户发图请求处理
- [ ] 数据库迁移：新增 `generated_images` 表
- [ ] Tauri `plugin-fs` 权限确认
- [ ] 配置文件新增：通义 API key、Grok API key（可选）
- [ ] 错误降级：生图失败返回友好文字
- [ ] 全局生成锁/队列
