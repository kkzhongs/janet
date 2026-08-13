import { describe, expect, it } from "vitest";
import { buildDailyReport, defaultDailyReportPath, detectDailyReportIntent } from "./dailyReport";

describe("daily report request", () => {
  const now = new Date("2026-08-13T12:00:00");

  it("recognizes today, yesterday, and explicit dates", () => {
    expect(detectDailyReportIntent("生成今日日报", now)).toEqual({ date: "2026-08-13" });
    expect(detectDailyReportIntent("帮我生成昨天的日报", now)).toEqual({ date: "2026-08-12" });
    expect(detectDailyReportIntent("生成 2026-08-01 日报", now)).toEqual({ date: "2026-08-01" });
    expect(detectDailyReportIntent("今天的天气如何", now)).toBeNull();
  });

  it("builds a bounded local markdown report", () => {
    const content = buildDailyReport("2026-08-13", [
      { id: "1", conversation_id: "c", role: "user", content: "完成日报测试", timestamp: now.getTime() },
    ], [
      { id: "e", timestamp: now.getTime(), type: "chat", content: "用户完成日报测试", location: "办公室", mood_impact: 0 },
    ], now);
    expect(content).toContain("# 日报 · 2026-08-13");
    expect(content).toContain("完成日报测试");
    expect(defaultDailyReportPath("G:\\F\\janet\\test\\", "2026-08-13")).toBe("G:\\F\\janet\\test\\daily-report-2026-08-13.md");
    expect(defaultDailyReportPath("\\\\?\\G:\\F\\janet\\test", "2026-08-13")).toBe("G:\\F\\janet\\test\\daily-report-2026-08-13.md");
  });
});
