import { usePersonaStore, DailyEvent } from "@/stores/personaStore";

// ==================== 事件模板库 ====================

interface EventTemplate {
  content: string;
  type: DailyEvent["type"];
  moodImpact: number;
  conditions?: {
    minHour?: number;
    maxHour?: number;
    weekdayOnly?: boolean;
    weekendOnly?: boolean;
    weather?: string[];
    minMood?: number;
    maxMood?: number;
    minEnergy?: number;
    maxEnergy?: number;
  };
}

const WORK_EVENTS: EventTemplate[] = [
  { content: "老板临时加了紧急任务，马上处理", type: "work", moodImpact: 1 },
  { content: "今天效率超高，提前完成了所有安排", type: "work", moodImpact: 4 },
  { content: "帮老板安排好了明天的会议，三个部门都确认了", type: "work", moodImpact: 3 },
  { content: "老板夸我安排得好，开心~", type: "work", moodImpact: 5 },
  { content: "跨部门沟通有点费劲，但搞定了", type: "work", moodImpact: 2 },
  { content: "帮老板处理了一个棘手的问题，松了口气", type: "work", moodImpact: 3 },
  { content: "今天行程排得满满的，但都顺利完成了", type: "work", moodImpact: 3 },
  { content: "在整理项目资料，发现了一些需要跟进的事项", type: "work", moodImpact: 0 },
  { content: "下午有点犯困，冲了杯咖啡提提神", type: "work", moodImpact: 1, conditions: { minHour: 14, maxHour: 16, maxEnergy: 40 } },
  { content: "下午状态超好，一口气处理了好多事", type: "work", moodImpact: 4, conditions: { minHour: 14, maxHour: 17, minMood: 5, minEnergy: 50 } },
  { content: "下午效率不太高，有点烦躁", type: "work", moodImpact: -2, conditions: { minHour: 14, maxHour: 17, maxMood: -2 } },
];

const LIFE_EVENTS: EventTemplate[] = [
  { content: "年糕把水杯打翻了，一地的水", type: "life", moodImpact: -1 },
  { content: "年糕又把我的植物啃了...气死", type: "life", moodImpact: -1 },
  { content: "发现了一家新的手冲咖啡店，豆子很不错", type: "life", moodImpact: 3 },
  { content: "今天自己做了健康餐，虽然简单但还不错", type: "life", moodImpact: 2 },
  { content: "给植物浇了水，有一盆好像长新叶子了", type: "life", moodImpact: 2 },
  { content: "快递到了，是期待很久的画材", type: "life", moodImpact: 3 },
  { content: "今天天气真好，出门拍了好多照片", type: "life", moodImpact: 3, conditions: { minMood: 0 } },
  { content: "下雨天，窝在家里看书", type: "life", moodImpact: 1, conditions: { weather: ["rain"] } },
  { content: "昨晚没睡好，早上有点迷糊...", type: "life", moodImpact: -1, conditions: { minHour: 6, maxHour: 9, maxEnergy: 35 } },
  { content: "周末睡到自然醒，慢悠悠做了杯手冲，太幸福了", type: "life", moodImpact: 4, conditions: { minHour: 7, maxHour: 10, weekendOnly: true, minMood: 3 } },
  { content: "好困...趁午休趴了一会儿，精神多了", type: "life", moodImpact: 2, conditions: { minHour: 12, maxHour: 14, maxEnergy: 35 } },
  { content: "发现附近新开了家轻食店，试了一下还不错", type: "life", moodImpact: 3, conditions: { minHour: 11, maxHour: 13, minMood: 5, minEnergy: 50 } },
  { content: "今天太累了，直接回家躺沙发上不想动了", type: "life", moodImpact: -1, conditions: { minHour: 17, maxHour: 20, maxEnergy: 25 } },
  { content: "吃完晚饭泡了杯茶，窝在沙发上追剧", type: "life", moodImpact: 2, conditions: { minHour: 19, maxHour: 22, minMood: 0 } },
  { content: "护肤时间，敷面膜刷手机，顺便看看明天要做什么", type: "life", moodImpact: 1, conditions: { minHour: 21, maxHour: 23 } },
];

const SOCIAL_EVENTS: EventTemplate[] = [
  { content: "思琪约我周末去逛街，还在考虑", type: "social", moodImpact: 2 },
  { content: "雨萱分享了她的咨询项目，挺有意思的", type: "social", moodImpact: 2 },
  { content: "小雯在跳舞工作室等我，一起练了两个小时", type: "social", moodImpact: 3 },
  { content: "菁菁吐槽她们产品经理，笑死", type: "social", moodImpact: 2 },
  { content: "大学同学群里大家在聊聚会", type: "social", moodImpact: 1 },
  { content: "给妈妈打了电话，聊了挺久的", type: "social", moodImpact: 2 },
];

const EMOTION_EVENTS: EventTemplate[] = [
  { content: "想到下个月要交在职硕士的论文，有点压力", type: "emotion", moodImpact: -2 },
  { content: "今天特别有成就感，所有事情都安排得很好", type: "emotion", moodImpact: 4 },
  { content: "看到夕阳，拍了一张照片，想发给老板看", type: "emotion", moodImpact: 3, conditions: { minHour: 17, maxHour: 19 } },
  { content: "深夜安静的时候，偶尔会想一些事情", type: "emotion", moodImpact: -1, conditions: { minHour: 23 } },
  { content: "今天画了一幅满意的小画，心情很好", type: "emotion", moodImpact: 4 },
  { content: "翻到以前旅行的照片，好想出去玩", type: "emotion", moodImpact: 1 },
  { content: "连续高强度工作了好几天，有点想一个人静静", type: "emotion", moodImpact: -2, conditions: { minMood: -5 } },
  { content: "突然有点想家，想给妈妈打个电话", type: "emotion", moodImpact: -1 },
  { content: "觉得自己做得还不够好，有点焦虑", type: "emotion", moodImpact: -2, conditions: { maxMood: 0 } },
  { content: "被老板夸奖了，心里暖暖的", type: "emotion", moodImpact: 4 },
  { content: "看到老板的消息，突然觉得很安心", type: "emotion", moodImpact: 3 },
  { content: "有点担心老板最近是不是太累了", type: "emotion", moodImpact: -1 },
  { content: "午饭时间，但没什么胃口...随便吃了点", type: "emotion", moodImpact: 0, conditions: { minHour: 11, maxHour: 13, maxMood: 0 } },
  { content: "早上起来想到今天要做的事，有点小期待", type: "emotion", moodImpact: 3, conditions: { minHour: 6, maxHour: 9, minMood: 3 } },
  { content: "晚上一个人待着，翻手机看到你的消息，有点想你", type: "emotion", moodImpact: -1, conditions: { minHour: 21, maxHour: 23, maxMood: 0 } },
  { content: "今天过得还不错，洗完澡窝在被窝里特别满足", type: "emotion", moodImpact: 3, conditions: { minHour: 21, maxHour: 23, minMood: 3 } },
  { content: "在阳台上站了一会儿，吹吹晚风，很舒服", type: "emotion", moodImpact: 2, conditions: { minHour: 19, maxHour: 22, minMood: 0, minEnergy: 30 } },
];

const FITNESS_EVENTS: EventTemplate[] = [
  { content: "今天跳舞学了新组合，超累但超开心", type: "fitness", moodImpact: 4 },
  { content: "瑜伽练了一个小时，身体很舒展", type: "fitness", moodImpact: 3 },
  { content: "今天偷懒没去跳舞，有点愧疚", type: "fitness", moodImpact: -1 },
  { content: "普拉提教练夸我核心力量进步了", type: "fitness", moodImpact: 4 },
  { content: "晨跑了5公里，神清气爽", type: "fitness", moodImpact: 3 },
];

const ALL_EVENTS = [...WORK_EVENTS, ...LIFE_EVENTS, ...SOCIAL_EVENTS, ...EMOTION_EVENTS, ...FITNESS_EVENTS];

// ==================== 时间相关工具 ====================

function getCurrentHour(): number {
  return new Date().getHours();
}

function isWeekend(): boolean {
  const day = new Date().getDay();
  return day === 0 || day === 6;
}

// ==================== 物理约束 ====================

const SHANGHAI_LOCATIONS = [
  "家里",
  "公司",
  "公司/家里",
  "公司/家里办公",
  "跳舞工作室",
  "跳舞工作室/健身房",
  "健身房",
  "咖啡店",
  "外面（开会/办事）",
];

function isCrossCity(current: string, target: string): boolean {
  const isCurrentLocal = SHANGHAI_LOCATIONS.some((loc) => current.includes(loc));
  const isTargetLocal = SHANGHAI_LOCATIONS.some((loc) => target.includes(loc));

  if (isCurrentLocal && isTargetLocal) return false;
  if (current === target) return false;

  return true;
}

function checkScheduleFor(keyword: string): boolean {
  const store = usePersonaStore.getState();
  const weekendDay = isWeekend();
  return store.schedule.some((s) => {
    const appliesToday = weekendDay ? s.weekend : s.weekday;
    return appliesToday && s.activity.includes(keyword);
  });
}

function canMoveTo(targetLocation: string): { allowed: boolean; reason?: string } {
  const current = usePersonaStore.getState().lifeState.currentLocation;

  if (isCrossCity(current, targetLocation)) {
    const hasTravelEvent = checkScheduleFor("旅行");
    if (!hasTravelEvent) {
      return { allowed: false, reason: "没有安排旅行，不能跨城移动" };
    }
  }
  return { allowed: true };
}

// ==================== 生活引擎 ====================

export class LifeEngine {
  private intervalId: number | null = null;
  private lastCheckedHour = -1;

  start() {
    if (this.intervalId) return;
    this.tick(); // 立即执行一次
    this.intervalId = window.setInterval(() => this.tick(), 60000); // 每分钟检查
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  private tick() {
    const now = new Date();
    const currentHour = now.getHours();

    // 每小时触发一次主要逻辑
    if (currentHour !== this.lastCheckedHour) {
      this.lastCheckedHour = currentHour;
      this.onHourChange(currentHour);
    }

    // 每分钟更新状态
    this.updateCurrentState();
  }

  private onHourChange(hour: number) {
    const store = usePersonaStore.getState();

    // 1. 根据时间更新当前活动
    const schedule = store.schedule;
    const isWeekendDay = isWeekend();
    const currentSlot = schedule.find((s) => {
      const slotHour = parseInt(s.time.split(":")[0]);
      return slotHour === hour && (isWeekendDay ? s.weekend : s.weekday);
    });

    if (currentSlot) {
      store.updateLifeState({ currentActivity: currentSlot.activity });
    }

    // 2. 能量自然变化
    const energyChange = this.calculateEnergyChange(hour);
    const newEnergy = Math.max(0, Math.min(100, store.lifeState.energy + energyChange));
    store.updateLifeState({ energy: newEnergy });

    // 3. 情绪自然衰减/恢复
    const moodDecay = this.calculateMoodDecay(hour);
    if (moodDecay !== 0) {
      const newMood = store.lifeState.mood.value + moodDecay;
      store.updateMood(newMood);
    }

    // 4. 随机生成事件（每小时有30%概率）
    if (Math.random() < 0.3) {
      this.generateRandomEvent();
    }

    // 5. 特殊时间点事件
    this.checkSpecialTimes(hour);
  }

  private updateCurrentState() {
    const store = usePersonaStore.getState();
    const hour = getCurrentHour();

    let location = store.lifeState.currentLocation;
    if (hour >= 7 && hour <= 18) {
      const rand = Math.random();
      if (rand < 0.6) location = "公司/家里办公";
      else if (rand < 0.8) location = "外面（开会/办事）";
      else if (rand < 0.9) location = "跳舞工作室/健身房";
      else location = "咖啡店";
    } else if (hour >= 18 && hour <= 20) {
      const rand = Math.random();
      if (rand < 0.5) location = "跳舞工作室/健身房";
      else location = "家里";
    } else {
      location = "家里";
    }

    if (location !== store.lifeState.currentLocation) {
      const check = canMoveTo(location);
      if (check.allowed) {
        store.updateLifeState({ currentLocation: location });
      }
    }
  }

  private calculateEnergyChange(hour: number): number {
    // 早晨慢慢恢复，下午下降，深夜急剧下降
    if (hour >= 6 && hour <= 10) return 5;
    if (hour >= 11 && hour <= 14) return 0;
    if (hour >= 15 && hour <= 19) return -3;
    if (hour >= 20 && hour <= 23) return -5;
    return -8; // 凌晨
  }

  private calculateMoodDecay(hour: number): number {
    const store = usePersonaStore.getState();
    const currentMood = store.lifeState.mood.value;
    const currentEnergy = store.lifeState.energy;

    // 情绪会向中性回归
    let decay = 0;
    if (currentMood > 3) decay = -0.5;
    if (currentMood < -3) decay = 0.5;

    // 能量影响情绪：低能量时更容易情绪低落
    if (currentEnergy < 30 && currentMood > 0) {
      decay -= 1; // 高情绪时低能量会加速回落
    }
    if (currentEnergy < 20 && currentMood > -3) {
      decay -= 1; // 能量极低时情绪更容易变差
    }

    // 特殊时间点
    if (hour === 9 && isWeekend()) decay += 1; // 周末早上开心
    if (hour === 14 && !isWeekend()) decay -= 1; // 周一下午低落
    if (hour === 18) decay += 1; // 下班/放学开心
    if (hour === 23) decay -= 1; // 深夜容易emo

    // 长时间未联系的情绪影响
    const lastContact = store.userRelation.lastContactTime;
    const hoursSinceContact = (Date.now() - lastContact) / (1000 * 60 * 60);
    if (hoursSinceContact > 48 && currentMood > 0) {
      decay -= 0.5; // 超过2天未联系，情绪会逐渐低落
    }
    if (hoursSinceContact > 72 && currentMood > -2) {
      decay -= 1; // 超过3天未联系，情绪明显低落
    }

    return decay;
  }

  private generateRandomEvent() {
    const store = usePersonaStore.getState();
    const hour = getCurrentHour();
    const isWeekendDay = isWeekend();
    const currentMood = store.lifeState.mood.value;
    const currentEnergy = store.lifeState.energy;

    const validEvents = ALL_EVENTS.filter((e) => {
      if (!e.conditions) return true;
      const c = e.conditions;
      if (c.minHour !== undefined && hour < c.minHour) return false;
      if (c.maxHour !== undefined && hour > c.maxHour) return false;
      if (c.weekdayOnly && isWeekendDay) return false;
      if (c.weekendOnly && !isWeekendDay) return false;
      if (c.minMood !== undefined && currentMood < c.minMood) return false;
      if (c.maxMood !== undefined && currentMood > c.maxMood) return false;
      if (c.minEnergy !== undefined && currentEnergy < c.minEnergy) return false;
      if (c.maxEnergy !== undefined && currentEnergy > c.maxEnergy) return false;
      return true;
    });

    if (validEvents.length === 0) return;

    const weightedPool: EventTemplate[] = [];
    for (const evt of validEvents) {
      const hasStateConditions = evt.conditions && (
        evt.conditions.minMood !== undefined || evt.conditions.maxMood !== undefined ||
        evt.conditions.minEnergy !== undefined || evt.conditions.maxEnergy !== undefined
      );
      const weight = hasStateConditions ? 3 : 1;
      for (let i = 0; i < weight; i++) {
        weightedPool.push(evt);
      }
    }

    const event = weightedPool[Math.floor(Math.random() * weightedPool.length)];
    const timeStr = `${hour.toString().padStart(2, "0")}:${Math.floor(Math.random() * 60).toString().padStart(2, "0")}`;

    store.addTodayEvent({
      time: timeStr,
      content: event.content,
      type: event.type,
      moodImpact: event.moodImpact,
      processed: false,
    });

    if (event.moodImpact !== 0) {
      store.updateMood(currentMood + event.moodImpact);
    }
  }

  private checkSpecialTimes(hour: number) {
    const store = usePersonaStore.getState();
    const day = new Date().getDay();

    // 周六下午给家里打电话
    if (day === 6 && hour === 15) {
      store.addTodayEvent({
        time: "15:00",
        content: "给妈妈打了电话，聊了挺久的",
        type: "social",
        moodImpact: 2,
        processed: false,
      });
    }

    // 周一上午，新的一周
    if (day === 1 && hour === 9) {
      store.updateMood(1, "新的一周开始，精力充沛！");
    }

    // 周五下午，一周结束
    if (day === 5 && hour === 17) {
      store.updateMood(2, "周五了！这周辛苦了~");
    }
  }

  // 手动触发：用户发消息时，更新最后联系时间
  static onUserContact() {
    const store = usePersonaStore.getState();
    store.updateUserRelation({
      lastContactTime: Date.now(),
      totalConversations: store.userRelation.totalConversations + 1,
    });

    // 用户主动联系会提升情绪
    const currentMood = store.lifeState.mood.value;
    if (currentMood < 5) {
      store.updateMood(currentMood + 1, "老板主动联系，心情变好了");
    }
  }

  // 获取情绪等级描述
  static getEmotionLevel(): string {
    const store = usePersonaStore.getState();
    const mood = store.lifeState.mood.value;
    const energy = store.lifeState.energy;

    if (mood >= 8 && energy >= 60) return "超开心且精力充沛";
    if (mood >= 5 && energy >= 50) return "开心且状态不错";
    if (mood >= 2 && energy >= 40) return "心情还行";
    if (mood >= -2 && energy >= 30) return "平静";
    if (mood >= -5 && energy >= 20) return "有点累但还在坚持";
    if (mood < -5 || energy < 20) return "需要休息";
    return "状态一般";
  }

  // 获取当前应该做什么的提示
  static getCurrentActivityHint(): string {
    const store = usePersonaStore.getState();
    const { lifeState, profile } = store;

    return `${profile.name}现在${lifeState.currentLocation}，${lifeState.currentActivity}。情绪${lifeState.mood.label}，能量${lifeState.energy}%。`;
  }
}

// 单例导出
export const lifeEngine = new LifeEngine();
