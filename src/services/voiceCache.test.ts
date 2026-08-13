import { describe, expect, it } from "vitest";
import { createVoiceCacheKey } from "./voiceCache";

const config = {
  enabled: false,
  rootDir: "G:\\F\\f\\GPT-SoVITS",
  refAudio: "G:\\F\\f\\GPT-SoVITS\\reference.wav",
  promptText: "测试参考文本",
  promptLang: "zh",
  speed: 1,
};

describe("voice cache key", () => {
  it("is stable for the same reply and voice settings", async () => {
    await expect(createVoiceCacheKey("你好，Janet。", config)).resolves.toBe(
      await createVoiceCacheKey("你好，Janet。", config),
    );
  });

  it("changes when a setting that affects synthesized audio changes", async () => {
    const original = await createVoiceCacheKey("你好，Janet。", config);
    const changedSpeed = await createVoiceCacheKey("你好，Janet。", { ...config, speed: 1.2 });
    const changedReference = await createVoiceCacheKey("你好，Janet。", { ...config, promptText: "新的参考文本" });

    expect(changedSpeed).not.toBe(original);
    expect(changedReference).not.toBe(original);
  });
});
