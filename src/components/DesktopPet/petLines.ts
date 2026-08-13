import type { Outfit, PetMood } from "./petConfig";

export const PET_AUTONOMOUS_LINES = [
  "老板，我在这里。",
  "你先忙，我自己待一会儿也行。",
  "记得喝水。",
  "我会安静陪着你，不吵你。",
];

export const PET_CLICK_LINES = [
  "怎么啦？",
  "我在这里。",
  "今天也要加油。",
  "点我有什么事吗？",
];

export const PET_IDLE_LINES = [
  "...",
  "嗯？",
  "好安静啊。",
  "有点无聊。",
  "你在忙什么呢？",
];

export const PET_MENU_LABELS = {
  work: "工作",
  feed: "投喂",
  sleep: "休息",
  change: "换装",
  hide: "隐藏",
  chat: "对话",
  settings: "设置",
  outfit: "换装",
};

export const PET_BUBBLE_LINES = {
  weatherChanged: (label: string) => `天气变了，换上${label}。`,
  nightStart: "我先安静陪你待着。",
  nightStillHere: "有点困，不过我还在。",
  wakeUp: "睡醒了。",
  edgeRight: "我往右边走走。",
  edgeLeft: "我往左边走走。",
  edgeDown: "我往下走走。",
  almostFell: "差点掉下去了。",
  dragEnd: "放这里也行。",
  workStart: "进入工作模式。",
  workDone: "忙完了。",
  feedStart: "好，吃口东西再陪你。",
  feedDone: "我好啦。",
  sleepStart: "那我先打个盹。",
  outfitChanged: (label: string) => `换上${label}。`,
  settingsSoon: "设置面板下一步接上。",
  scaleChanged: (percent: number) => `大小调到 ${percent}%。`,
  scaleReset: "大小恢复默认。",
  positionReset: "我回到这里。",
};

export const PET_FALLBACK_FACE: Record<PetMood, string> = {
  idle: "^_^",
  happy: "^_^",
  sleepy: "-_-",
  work: "._.",
  feed: "^o^",
};

export const PET_OUTFIT_ORDER: Outfit[] = ["default", "casual", "sport", "pajamas", "bikini"];
