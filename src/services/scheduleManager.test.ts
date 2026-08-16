import { describe, expect, it } from "vitest";
import { detectScheduleIntent } from "./scheduleManager";

describe("schedule intent detection", () => {
  it("does not mistake meeting records with a weekday for a reminder", () => {
    expect(detectScheduleIntent("把这段会议记录整理成正式纪要，王明负责接口，周三完成。").isSchedule).toBe(false);
  });

  it("still recognises an explicit reminder with a weekday", () => {
    expect(detectScheduleIntent("提醒我周三上午十点开会").isSchedule).toBe(true);
  });
});
