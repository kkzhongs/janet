import { generateImage } from "@/services/imageGenService";
import { insertNsfwBankRecord, getNsfwBankByCategory, incrementNsfwUseCount, getNsfwBankCountByCategory } from "@/services/imageStorageService";

export type NsfwCategory = "lingerie" | "swimsuit" | "bathtub" | "embrace" | "bdsm";

const NSFW_SCENE_PROMPTS: Record<NsfwCategory, string[]> = {
  lingerie: [
    "Janet 在卧室试穿黑色蕾丝内衣，站在落地镜前，侧身回眸",
    "Janet 刚洗完澡只穿一件丝绸吊带睡裙，坐在床边梳理长发",
    "Janet 在卧室里穿着半透明黑色薄纱睡裙，靠在窗边月光洒进来",
    "Janet 身穿酒红色蕾丝内衣套装，慵懒地靠在丝绒沙发上",
    "Janet 穿着白色丝质吊带短裙，赤脚站在毛绒地毯上",
    "Janet 在试衣间对镜自拍，身穿深蓝色蕾丝内衣",
    "Janet 穿一件黑色镂空蕾丝连体衣，手轻搭在腰间",
  ],
  swimsuit: [
    "Janet 在泳池边穿着白色比基尼，身体沾着水珠，侧身坐在躺椅上",
    "Janet 在海边穿黑色比基尼，夕阳下的剪影，海水没过脚踝",
    "Janet 穿红色比基尼在无边泳池边，手拿着一杯果汁饮料",
    "Janet 穿一件牛油果绿连体泳衣，在沙滩上散步",
    "Janet 穿着蓝色比基尼在泳池里，只露出肩膀以上，水面波光粼粼",
    "Janet 在海边穿着印花比基尼，坐在沙滩毛巾上看海",
  ],
  bathtub: [
    "Janet 躺在充满泡沫的白色浴缸里，只露出肩膀和脸，闭眼放松",
    "Janet 在浴室里准备泡澡，穿着浴袍站在浴缸边，蒸汽朦胧",
    "Janet 在温泉池里，水面没过胸口，周围是石头和竹林",
    "Janet 躺在浴缸里，头发盘起，几缕湿发贴在脸颊旁",
    "Janet 在日式木桶浴缸里，水面飘着花瓣，表情惬意放松",
    "Janet 穿着白色浴袍坐在浴室台阶上，身后是冒着热气的浴缸",
  ],
  embrace: [
    "Janet 从背后温柔拥抱的姿势，脸贴着你后背微笑",
    "Janet 侧卧在床上，面向镜头微笑，一只手伸出来像是要拥抱",
    "Janet 坐在沙发角落张开双臂，迎接拥抱的姿势，笑容温暖",
    "Janet 把脸埋在枕头里，侧身躺在床上，手臂伸向镜头方向",
    "Janet 坐在地毯上靠着沙发，双手环抱膝盖，微笑看着镜头",
    "Janet 躺在床上，被子盖到胸口，一只手轻拍旁边空位邀请",
  ],
  bdsm: [
    "Janet 手腕被红色丝带轻绑，眼神深情注视镜头",
    "Janet 戴着黑色蕾丝眼罩，穿着黑色皮衣风的连衣裙",
    "Janet 脖子上系着一条细黑皮带项圈，跪坐在地毯上抬头看",
    "Janet 双手被一条丝绸围巾松松地束在身后，侧脸看向镜头",
    "Janet 穿着黑色紧身皮裙和过膝长靴，手拿一条细鞭子",
    "Janet 被黑色皮带束缚在椅背上，穿着暗红色丝质吊带，眼神迷离",
  ],
};

export function getNsfwCategoryFromScene(text: string): NsfwCategory | null {
  const s = text.toLowerCase();
  if (/(内衣|蕾丝|吊带|睡裙|镂空|薄纱)/.test(s)) return "lingerie";
  if (/(泳池|海边|比基尼|泳装|沙滩|游泳|海岛)/.test(s)) return "swimsuit";
  if (/(洗澡|浴缸|泡澡|浴室|浴袍|温泉|蒸汽)/.test(s)) return "bathtub";
  if (/(拥抱|抱抱|贴贴|贴近|依偎|怀抱|亲密倚靠)/.test(s)) return "embrace";
  if (/(束缚|绑住|项圈|皮衣|皮裙|bdsm|调教|手铐|脚镣)/.test(s)) return "bdsm";
  return null;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateOneWithRetry(
  scene: string,
  maxRetries = 3
): Promise<{ success: boolean; localPath?: string; error?: string }> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await delay(4000);
    }
    try {
      const result = await generateImage({
        ctx: { scene, timeOfDay: "晚上", mood: 4 },
      });
      if (result.success && result.localPath) {
        return { success: true, localPath: result.localPath };
      }
      const isNetworkError = result.error?.includes("error sending request");
      if (!isNetworkError) {
        return { success: false, error: result.error };
      }
      console.warn(`[nsfwBank] network error, retry ${attempt}/${maxRetries}`);
    } catch {
      console.warn(`[nsfwBank] exception, retry ${attempt}/${maxRetries}`);
    }
  }
  return { success: false, error: "all retries exhausted" };
}

export async function prebuildNsfwBank(countPerCategory = 5): Promise<{ category: string; generated: number; errors: number }[]> {
  const results: { category: string; generated: number; errors: number }[] = [];

  for (const [cat, prompts] of Object.entries(NSFW_SCENE_PROMPTS) as [NsfwCategory, string[]][]) {
    let generated = 0;
    let errors = 0;

    const shuffled = [...prompts].sort(() => Math.random() - 0.5);
    const selected = shuffled.slice(0, countPerCategory);

    for (const scene of selected) {
      const result = await generateOneWithRetry(scene);

      if (result.success && result.localPath) {
        await insertNsfwBankRecord({
          category: cat,
          local_path: result.localPath,
          prompt_hash: hashString(scene),
        });
        generated++;
      } else {
        console.warn(`[nsfwBank] ${cat} FAIL:`, result.error?.slice(0, 80), "|", scene.slice(0, 50));
        errors++;
      }

      await delay(3000);
    }

    results.push({ category: cat, generated, errors });
    console.log(`[nsfwBank] ${cat}: generated ${generated}, errors ${errors}`);
  }

  return results;
}

export async function acquireNsfwImage(category: NsfwCategory): Promise<string | null> {
  const records = await getNsfwBankByCategory(category, "least_used");
  if (records.length === 0) return null;

  const record = records[0];
  await incrementNsfwUseCount(record.id);

  const count = await getNsfwBankCountByCategory(category);
  if (count < 2) {
    replenishNsfwCategory(category, 3).catch((err) =>
      console.error(`[nsfwBank] replenish ${category} failed:`, err)
    );
  }

  return record.local_path;
}

async function replenishNsfwCategory(category: NsfwCategory, count: number): Promise<void> {
  console.log(`[nsfwBank] replenishing ${category}, target: ${count}`);

  const prompts = NSFW_SCENE_PROMPTS[category];
  if (!prompts || prompts.length === 0) return;

  const shuffled = [...prompts].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, count);

  for (const scene of selected) {
    const result = await generateOneWithRetry(scene, 2);
    if (result.success && result.localPath) {
      await insertNsfwBankRecord({
        category,
        local_path: result.localPath,
        prompt_hash: hashString(scene),
      });
    }
    await delay(3000);
  }
}

function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}

export function getNsfwPromptSuggestions(category: NsfwCategory): string[] {
  return NSFW_SCENE_PROMPTS[category] || [];
}
