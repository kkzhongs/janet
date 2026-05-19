import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface DayScriptEvent {
  id: string;
  time: string; // "HH:mm"
  type: "activity" | "message" | "moment";
  content: string; // The activity description, message text, or moment text
  executed: boolean;
}

export interface DayScriptRecord {
  date: string; // "YYYY-MM-DD"
  events: DayScriptEvent[];
  generatedAt: number;
  replayedAt?: number;
}

export interface DayScriptState {
  scriptsByDate: Record<string, DayScriptRecord>;
  lastCatchUpTime: number;
  lastOpenedDate: string;

  setScript: (date: string, events: DayScriptEvent[]) => void;
  getEventsForDate: (date: string) => DayScriptEvent[];
  markExecuted: (date: string, eventId: string) => void;
  markDateReplayed: (date: string, replayedAt?: number) => void;
  updateLastCatchUpTime: (timestamp?: number) => void;
  setLastOpenedDate: (date: string) => void;
}

export const useDayScriptStore = create<DayScriptState>()(
  persist(
    (set, get) => ({
      scriptsByDate: {},
      lastCatchUpTime: 0,
      lastOpenedDate: "",

      setScript: (date, events) =>
        set((state) => ({
          scriptsByDate: {
            ...state.scriptsByDate,
            [date]: {
              date,
              events,
              generatedAt: Date.now(),
              replayedAt: state.scriptsByDate[date]?.replayedAt,
            },
          },
        })),

      getEventsForDate: (date) => get().scriptsByDate[date]?.events || [],
      
      markExecuted: (date, eventId) =>
        set((state) => ({
          scriptsByDate: {
            ...state.scriptsByDate,
            [date]: state.scriptsByDate[date]
              ? {
                  ...state.scriptsByDate[date],
                  events: state.scriptsByDate[date].events.map((e) =>
                    e.id === eventId ? { ...e, executed: true } : e
                  ),
                }
              : state.scriptsByDate[date],
          },
        })),

      markDateReplayed: (date, replayedAt = Date.now()) =>
        set((state) => ({
          scriptsByDate: {
            ...state.scriptsByDate,
            [date]: state.scriptsByDate[date]
              ? {
                  ...state.scriptsByDate[date],
                  replayedAt,
                }
              : state.scriptsByDate[date],
          },
        })),

      updateLastCatchUpTime: (timestamp = Date.now()) =>
        set({ lastCatchUpTime: timestamp }),

      setLastOpenedDate: (date) => set({ lastOpenedDate: date }),
    }),
    {
      name: "janet-dayscript-storage",
      version: 2,
      migrate: (persistedState: any, version) => {
        if (!persistedState) return persistedState;
        if (version >= 2) return persistedState;

        const legacyDate = persistedState.date || "";
        const legacyEvents = Array.isArray(persistedState.events)
          ? persistedState.events
          : [];

        return {
          scriptsByDate: legacyDate
            ? {
                [legacyDate]: {
                  date: legacyDate,
                  events: legacyEvents,
                  generatedAt: Date.now(),
                },
              }
            : {},
          lastCatchUpTime: persistedState.lastCatchUpTime || 0,
          lastOpenedDate: legacyDate || "",
        };
      },
    }
  )
);
