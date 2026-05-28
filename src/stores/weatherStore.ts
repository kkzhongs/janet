import { create } from "zustand";
import {
  WeatherData,
  getLocalWeather,
  getShanghaiWeather,
  getGreetingMessage,
  getCrossCityMessage,
  getWeatherActivity,
  getWeatherOutfitKey,
} from "@/services/weatherService";

interface WeatherState {
  localWeather: WeatherData | null;
  shanghaiWeather: WeatherData | null;
  loading: boolean;
  lastGreetingDate: string;
  lastCrossCityDate: string;

  fetchAllWeather: (forceRefresh?: boolean) => Promise<void>;
  refreshLocalWeather: () => Promise<void>;
  refreshShanghaiWeather: () => Promise<void>;
  getGreeting: () => string | null;
  getCrossCityGreeting: () => string | null;
  getWeatherBasedActivity: () => { location: string; activity: string };
  getOutfitKey: () => string;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export const useWeatherStore = create<WeatherState>()((set, get) => ({
  localWeather: null,
  shanghaiWeather: null,
  loading: false,
  lastGreetingDate: "",
  lastCrossCityDate: "",

  fetchAllWeather: async (forceRefresh = false) => {
    set({ loading: true });
    try {
      const [local, shanghai] = await Promise.all([
        getLocalWeather(forceRefresh),
        getShanghaiWeather(forceRefresh),
      ]);
      set({ localWeather: local, shanghaiWeather: shanghai, loading: false });
    } catch (error) {
      console.error("[WeatherStore] 获取天气失败:", error);
      set({ loading: false });
    }
  },

  refreshLocalWeather: async () => {
    try {
      const local = await getLocalWeather(true);
      if (local) set({ localWeather: local });
    } catch (error) {
      console.error("[WeatherStore] 刷新本地天气失败:", error);
    }
  },

  refreshShanghaiWeather: async () => {
    try {
      const shanghai = await getShanghaiWeather(true);
      if (shanghai) set({ shanghaiWeather: shanghai });
    } catch (error) {
      console.error("[WeatherStore] 刷新上海天气失败:", error);
    }
  },

  getGreeting: () => {
    const state = get();
    const today = todayStr();
    if (state.lastGreetingDate === today) return null;

    const hour = new Date().getHours();
    const greeting = getGreetingMessage(state.localWeather, hour);
    if (greeting) {
      set({ lastGreetingDate: today });
    }
    return greeting;
  },

  getCrossCityGreeting: () => {
    const state = get();
    const today = todayStr();
    if (state.lastCrossCityDate === today) return null;
    if (!state.localWeather || !state.shanghaiWeather) return null;

    const sameCity = state.localWeather.city === state.shanghaiWeather.city;
    if (sameCity) return null;

    const message = getCrossCityMessage(state.localWeather, state.shanghaiWeather);
    if (message) {
      set({ lastCrossCityDate: today });
    }
    return message;
  },

  getWeatherBasedActivity: () => {
    const state = get();
    if (!state.shanghaiWeather) {
      return { location: "🏢 公司", activity: "处理工作事务" };
    }
    return getWeatherActivity(state.shanghaiWeather);
  },

  getOutfitKey: () => {
    const state = get();
    if (!state.shanghaiWeather) return "default";
    return getWeatherOutfitKey(state.shanghaiWeather);
  },
}));
