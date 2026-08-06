import { HashRouter, Routes, Route, useNavigate } from "react-router-dom";
import { useEffect, useRef } from "react";
import Layout from "./components/Layout";
import ChatPage from "./pages/ChatPage";
import MomentsPage from "./pages/MomentsPage";
import DiaryPage from "./pages/DiaryPage";
import MemoryPage from "./pages/MemoryPage";
import SkillsPage from "./pages/SkillsPage";
import ScheduledTasksPage from "./pages/ScheduledTasksPage";
import SchedulePage from "./pages/SchedulePage";
import SettingsPage from "./pages/SettingsPage";
import AgentTasksPage from "./pages/AgentTasksPage";
import { executeCatchUp } from "./engine/dayScriptEngine";
import { startTelegramPolling, stopTelegramPolling } from "./services/telegramBridge";
import { startTaskTimer, stopTaskTimer } from "./services/taskManager";
import { startScheduleTimer, stopScheduleTimer } from "./services/scheduleManager";
import {
  generateDiaryForDate,
  generateMissingDiaries,
  generateTodayDiaryDraft,
} from "./engine/diaryEngine";

import { useChatStore, initChatStore } from "./stores/chatStore";
import { useSettingsStore } from "./stores/settingsStore";
import { recoverAgentTasksAfterRestart } from "./runtime/task";
import { restoreAuthorizedWorkspace } from "./runtime/workspace";

function getDateStr(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function MainShell() {
  const navigate = useNavigate();

  useEffect(() => {
    const unlisten = import("@tauri-apps/api/event").then(({ listen }) => {
      return listen("navigate-to-settings", () => {
        navigate("/settings");
      });
    });

    return () => {
      unlisten.then((fn) => fn());
    };
  }, [navigate]);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<ChatPage />} />
        <Route path="/moments" element={<MomentsPage />} />
        <Route path="/diary" element={<DiaryPage />} />
        <Route path="/memory" element={<MemoryPage />} />
        <Route path="/skills" element={<SkillsPage />} />
        <Route path="/skills/tasks" element={<ScheduledTasksPage />} />
        <Route path="/skills/schedule" element={<SchedulePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/agent-tasks" element={<AgentTasksPage />} />
      </Routes>
    </Layout>
  );
}

function App() {
  const currentDateRef = useRef(getDateStr(new Date()));

  useEffect(() => {
    initChatStore().then(async () => {
      await useSettingsStore.getState().hydrateSecrets();
      await restoreAuthorizedWorkspace().catch(console.warn);
      const { refreshMcpToolRegistry } = await import("./runtime/mcp");
      await refreshMcpToolRegistry().catch(console.warn);
      await recoverAgentTasksAfterRestart().catch(console.error);
      executeCatchUp().then(() => {
        generateMissingDiaries().catch(console.error);
      });
    });

    // 订阅 settings 的变化，动态启停 Telegram
    const unsubscribeSettings = useSettingsStore.subscribe(
      (state, prevState) => {
        if (state.telegramBotEnabled !== prevState.telegramBotEnabled) {
          if (state.telegramBotEnabled) {
            startTelegramPolling();
          } else {
            stopTelegramPolling();
          }
        }
        if (state.desktopPetEnabled !== prevState.desktopPetEnabled) {
          if (state.desktopPetEnabled) {
            import("./services/petBridge").then(({ openDesktopPetWindow }) => {
              openDesktopPetWindow().catch(console.error);
            });
          } else {
            import("./services/petBridge").then(({ hidePetWindow }) => {
              hidePetWindow().catch(console.error);
            });
          }
        }
      }
    );

    // 启动定时任务轮询（独立于 Telegram）
    startTaskTimer();
    startScheduleTimer();

    if (useSettingsStore.getState().telegramBotEnabled) {
      startTelegramPolling();
    }

    // 之后每分钟检查一次，看看有没有到点该执行的日程
    const interval = setInterval(() => {
      executeCatchUp();

      const now = new Date();
      const nextDate = getDateStr(now);
      if (nextDate !== currentDateRef.current) {
        const previousDate = currentDateRef.current;
        currentDateRef.current = nextDate;
        generateDiaryForDate(previousDate, true).catch(console.error);
      }

      // 检查空闲记忆提取 (30分钟无对话则提取)
      const chatStore = useChatStore.getState();
      const activeConv = chatStore.getActiveConversation();
      if (activeConv) {
        const timeSinceLastUpdate = now.getTime() - activeConv.updatedAt;
        const unextractedCount = activeConv.messages.length - (activeConv.lastExtractedLength || 0);
        
        // 30分钟 = 30 * 60 * 1000 毫秒
        if (unextractedCount > 0 && timeSinceLastUpdate >= 30 * 60 * 1000) {
          console.log("[MemoryEngine] 检测到用户离开超过30分钟，触发静默记忆提取");
          chatStore.triggerMemoryExtraction();
        }
      }

    }, 60 * 1000);

    const handleBeforeUnload = () => {
      generateTodayDiaryDraft().catch(console.error);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      clearInterval(interval);
      unsubscribeSettings();
      stopTelegramPolling();
      stopTaskTimer();
      stopScheduleTimer();
    };
  }, []);

  return (
    <HashRouter>
      <Routes>
        <Route path="/*" element={<MainShell />} />
      </Routes>
    </HashRouter>
  );
}

export default App;
