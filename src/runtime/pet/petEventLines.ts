export const PET_EVENT_LINES = {
  userMessage: "我看到你啦。",
  thinking: "我想一下。",
  done: "处理好了。",
  remembered: "我记住了。",
  taskStarted: (title?: string) => title ? `开始处理：${title}` : "我开始处理这件事。",
  taskDone: (title?: string) => title ? `${title} 做完了。` : "做完了。",
};
