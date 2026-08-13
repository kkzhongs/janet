import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { cleanSpeakText } from "./voiceService";

describe("cleanSpeakText", () => {
  it("removes markdown images, tool summaries, links, and action descriptions", () => {
    expect(
      cleanSpeakText("🔧 工具调用成功\n\n你好，![照片](https://example.com/a.png)（轻轻挥手）\nhttps://example.com")
    ).toBe("你好，");
  });

  it("keeps ordinary reply text while removing markdown punctuation", () => {
    expect(cleanSpeakText("## Janet **说：** `你好`"))
      .toBe("Janet 说： 你好");
  });
});
