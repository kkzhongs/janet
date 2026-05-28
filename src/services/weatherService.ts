import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

async function safeFetch(url: string, options?: RequestInit): Promise<Response> {
  try {
    return await tauriFetch(url, options);
  } catch (e) {
    console.warn("[Weather] tauriFetch失败，尝试原生fetch:", url, e);
    return await fetch(url, options);
  }
}

// ==================== 类型定义 ====================

export type WeatherCondition = "clear" | "partly_cloudy" | "cloudy" | "fog" | "drizzle" | "rain" | "heavy_rain" | "snow" | "thunderstorm";

export interface WeatherData {
  city: string;
  temperature: number;
  condition: WeatherCondition;
  conditionText: string;
  humidity: number;
  windSpeed: number;
  tempMax: number;
  tempMin: number;
  precipitationProb: number;
  updatedAt: number;
}

export interface GeoLocation {
  city: string;
  latitude: number;
  longitude: number;
  country: string;
}

// ==================== 常量 ====================

const CACHE_DURATION = 30 * 60 * 1000;

const SHANGHAI_GEO: GeoLocation = {
  city: "上海",
  latitude: 31.23,
  longitude: 121.47,
  country: "China",
};

const WEATHER_CONDITION_MAP: Record<WeatherCondition, string> = {
  clear: "☀️ 晴",
  partly_cloudy: "⛅ 多云",
  cloudy: "🌥️ 阴",
  fog: "🌫️ 雾",
  drizzle: "🌦️ 小雨",
  rain: "🌧️ 雨",
  heavy_rain: "⛈️ 大雨",
  snow: "❄️ 雪",
  thunderstorm: "🌩️ 雷暴",
};

// ==================== 缓存 ====================

interface WeatherCache {
  local: WeatherData | null;
  shanghai: WeatherData | null;
  geo: GeoLocation | null;
  lastGeoTime: number;
  lastLocalTime: number;
  lastShanghaiTime: number;
}

const cache: WeatherCache = {
  local: null,
  shanghai: null,
  geo: null,
  lastGeoTime: 0,
  lastLocalTime: 0,
  lastShanghaiTime: 0,
};

// ==================== WMO 天气代码转条件 ====================

function wmoToCondition(code: number): WeatherCondition {
  if (code <= 3) return "clear";
  if (code <= 48) return "fog";
  if (code <= 57) return "drizzle";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "heavy_rain";
  if (code <= 86) return "snow";
  if (code <= 99) return "thunderstorm";
  return "cloudy";
}

function isRainy(condition: WeatherCondition): boolean {
  return ["drizzle", "rain", "heavy_rain", "thunderstorm"].includes(condition);
}

function isSnowy(condition: WeatherCondition): boolean {
  return condition === "snow";
}

function isSunny(condition: WeatherCondition): boolean {
  return ["clear", "partly_cloudy"].includes(condition);
}

function isCloudy(condition: WeatherCondition): boolean {
  return condition === "cloudy";
}

function isHot(temp: number): boolean {
  return temp > 30;
}

function isCold(temp: number): boolean {
  return temp < 5;
}

export { isRainy, isSnowy, isSunny, isCloudy, isHot, isCold };

// ==================== IP 定位 ====================

async function fetchGeoByIP(): Promise<GeoLocation | null> {
  const apis: Array<{ name: string; fn: () => Promise<GeoLocation | null> }> = [
    {
      name: "ip-api.com",
      fn: async () => {
        try {
          const response = await safeFetch("http://ip-api.com/json/?lang=zh-CN", {
            method: "GET",
          });
          if (!response.ok) {
            console.warn("[Weather] ip-api.com返回状态:", response.status);
            return null;
          }
          const data = await response.json();
          if (data.status !== "success" || !data.lat || !data.lon) {
            console.warn("[Weather] ip-api.com数据异常:", JSON.stringify(data).substring(0, 200));
            return null;
          }
          return {
            city: data.city || "未知城市",
            latitude: data.lat,
            longitude: data.lon,
            country: data.country || "Unknown",
          };
        } catch (e) {
          console.warn("[Weather] ip-api.com请求失败:", e);
          return null;
        }
      },
    },
    {
      name: "ipapi.co",
      fn: async () => {
        try {
          const response = await safeFetch("https://ipapi.co/json/", {
            method: "GET",
            headers: { "User-Agent": "Janet-App/1.0" },
          });
          if (!response.ok) {
            console.warn("[Weather] ipapi.co返回状态:", response.status);
            return null;
          }
          const data = await response.json();
          if (!data.latitude || !data.longitude) {
            console.warn("[Weather] ipapi.co数据异常:", JSON.stringify(data).substring(0, 200));
            return null;
          }
          return {
            city: data.city || data.region || "未知城市",
            latitude: data.latitude,
            longitude: data.longitude,
            country: data.country_name || "Unknown",
          };
        } catch (e) {
          console.warn("[Weather] ipapi.co请求失败:", e);
          return null;
        }
      },
    },
    {
      name: "ipwho.is",
      fn: async () => {
        try {
          const response = await safeFetch("https://ipwho.is/", {
            method: "GET",
          });
          if (!response.ok) {
            console.warn("[Weather] ipwho.is返回状态:", response.status);
            return null;
          }
          const data = await response.json();
          if (!data.success || !data.latitude || !data.longitude) {
            console.warn("[Weather] ipwho.is数据异常:", JSON.stringify(data).substring(0, 200));
            return null;
          }
          return {
            city: data.city || "未知城市",
            latitude: data.latitude,
            longitude: data.longitude,
            country: data.country || "Unknown",
          };
        } catch (e) {
          console.warn("[Weather] ipwho.is请求失败:", e);
          return null;
        }
      },
    },
  ];

  for (const api of apis) {
    console.log("[Weather] 尝试定位API:", api.name);
    const result = await api.fn();
    if (result) {
      console.log("[Weather] IP定位成功:", result.city, result.latitude, result.longitude);
      return result;
    }
  }

  console.error("[Weather] 所有IP定位API均失败");
  return null;
}

export async function getGeoLocation(forceRefresh = false): Promise<GeoLocation | null> {
  const now = Date.now();
  if (!forceRefresh && cache.geo && now - cache.lastGeoTime < CACHE_DURATION) {
    return cache.geo;
  }

  const geo = await fetchGeoByIP();
  if (geo) {
    cache.geo = geo;
    cache.lastGeoTime = now;
  }
  return geo || cache.geo;
}

// ==================== Open-Meteo 天气获取 ====================

async function fetchWeatherFromAPI(lat: number, lng: number): Promise<Omit<WeatherData, "city" | "updatedAt"> | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast`
      + `?latitude=${lat}&longitude=${lng}`
      + `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m`
      + `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weathercode`
      + `&timezone=auto&forecast_days=1`;

    const response = await safeFetch(url, { method: "GET" });

    if (!response.ok) {
      console.warn("[Weather] Open-Meteo返回", response.status);
      return null;
    }

    const json = await response.json();
    const current = json.current;
    const daily = json.daily;

    const condition = wmoToCondition(current.weather_code);

    return {
      temperature: Math.round(current.temperature_2m),
      condition,
      conditionText: WEATHER_CONDITION_MAP[condition] || "🌥️ 未知",
      humidity: current.relative_humidity_2m,
      windSpeed: Math.round(current.wind_speed_10m),
      tempMax: Math.round(daily.temperature_2m_max[0]),
      tempMin: Math.round(daily.temperature_2m_min[0]),
      precipitationProb: daily.precipitation_probability_max[0] ?? 0,
    };
  } catch (error) {
    console.error("[Weather] 天气API请求失败:", error);
    return null;
  }
}

// ==================== 公开接口 ====================

export async function getLocalWeather(forceRefresh = false): Promise<WeatherData | null> {
  const now = Date.now();
  if (!forceRefresh && cache.local && now - cache.lastLocalTime < CACHE_DURATION) {
    return cache.local;
  }

  const geo = await getGeoLocation(forceRefresh);
  if (!geo) return cache.local;

  const data = await fetchWeatherFromAPI(geo.latitude, geo.longitude);
  if (!data) return cache.local;

  cache.local = { ...data, city: geo.city, updatedAt: now };
  cache.lastLocalTime = now;
  return cache.local;
}

export async function getShanghaiWeather(forceRefresh = false): Promise<WeatherData | null> {
  const now = Date.now();
  if (!forceRefresh && cache.shanghai && now - cache.lastShanghaiTime < CACHE_DURATION) {
    return cache.shanghai;
  }

  const data = await fetchWeatherFromAPI(SHANGHAI_GEO.latitude, SHANGHAI_GEO.longitude);
  if (!data) return cache.shanghai;

  cache.shanghai = { ...data, city: "上海", updatedAt: now };
  cache.lastShanghaiTime = now;
  return cache.shanghai;
}

export async function getAllWeather(forceRefresh = false): Promise<{ local: WeatherData | null; shanghai: WeatherData | null }> {
  const [local, shanghai] = await Promise.all([
    getLocalWeather(forceRefresh),
    getShanghaiWeather(forceRefresh),
  ]);
  return { local, shanghai };
}

export function getWeatherDisplayText(weather: WeatherData | null): string {
  if (!weather) return "定位中...";
  return `${weather.conditionText} ${weather.city} ${weather.temperature}°C`;
}

export function getWeatherOutfitKey(weather: WeatherData): string {
  const { condition, temperature } = weather;

  if (isSnowy(condition) || isCold(temperature)) return "winter";
  if (isRainy(condition)) return "rainy";
  if (isCloudy(condition)) return "cloudy";
  if (isHot(temperature)) return "summer_hot";
  if (temperature > 25) return "summer";
  if (temperature >= 15) return "mild";
  return "winter";
}

export function getWeatherActivity(weather: WeatherData): { location: string; activity: string } {
  const { condition, temperature } = weather;

  if (isSnowy(condition)) {
    const options = [
      { location: "🏠 家里", activity: "煮热茶看雪景" },
      { location: "🏠 家里", activity: "整理年末总结" },
      { location: "🏠 家里", activity: "窝在沙发上追剧" },
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isRainy(condition)) {
    const options = [
      { location: "🏠 家里", activity: "在家里办公" },
      { location: "🏠 家里", activity: "在家整理资料" },
      { location: "🏠 家里", activity: "雨天适合窝在家里看书" },
      { location: "🏠 家里", activity: "听着雨声处理邮件" },
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isHot(temperature)) {
    const options = [
      { location: "🏠 家里", activity: "在空调房里办公" },
      { location: "🏠 家里", activity: "在家避暑处理邮件" },
      { location: "☕ 咖啡厅", activity: "在咖啡厅吹空调赶工作" },
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isSunny(condition)) {
    const options = [
      { location: "🏢 外出", activity: "外出见客户" },
      { location: "☕ 咖啡厅", activity: "在咖啡厅处理工作" },
      { location: "🏢 外出", activity: "外出逛街" },
      { location: "🏢 公司", activity: "在公司处理项目" },
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isCloudy(condition)) {
    const options = [
      { location: "☕ 咖啡厅", activity: "在咖啡厅办公" },
      { location: "🏢 公司", activity: "在公司整理文件" },
      { location: "🏠 家里", activity: "在家处理工作" },
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  return { location: "🏢 公司", activity: "处理工作事务" };
}

export function getGreetingMessage(weather: WeatherData | null, hour: number): string | null {
  if (!weather) return null;

  if (Math.random() > 0.7) return null;

  const { condition, temperature } = weather;
  const isMorning = hour >= 5 && hour < 12;
  const isAfternoon = hour >= 12 && hour < 18;

  if (isSnowy(condition)) {
    const options = ["下雪了！好漂亮，可惜我只能隔着屏幕看"];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isCold(temperature)) {
    const options = ["今天好冷，多穿点，别感冒了"];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isHot(temperature)) {
    const options = ["今天好热，注意防暑，多喝水"];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isMorning && isSunny(condition)) {
    const options = [
      "早上好呀，今天天气不错，适合出门走走～",
      "早安！今天阳光很好，心情也跟着好了",
      "早上好～天气这么好，感觉今天会很顺利",
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isMorning && isRainy(condition)) {
    const options = [
      "早呀，外面在下雨呢，出门记得带伞哦",
      "早安～下雨天，路上小心",
      "早上好，今天有雨，记得带伞出门",
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isAfternoon && isSunny(condition)) {
    const options = [
      "今天阳光很好呢，心情也跟着变好了",
      "下午好～天气这么好，适合出去走走",
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (isAfternoon && isRainy(condition)) {
    const options = [
      "雨一直下的话，待在家里也不错，我陪你",
      "下雨天适合窝着，我陪你聊天吧",
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (!isMorning && !isAfternoon && isRainy(condition)) {
    const options = ["下雨的夜晚，适合安静地待着"];
    return options[Math.floor(Math.random() * options.length)];
  }

  return null;
}

export function getCrossCityMessage(local: WeatherData, shanghai: WeatherData): string | null {
  if (Math.random() > 0.5) return null;

  const localCity = local.city;
  const localSunny = isSunny(local.condition);
  const localRainy = isRainy(local.condition);
  const localSnowy = isSnowy(local.condition);
  const localHot = isHot(local.temperature);
  const shSunny = isSunny(shanghai.condition);
  const shRainy = isRainy(shanghai.condition);

  if (shSunny && localRainy) {
    const options = [
      `上海今天晴，适合出门。你那边${localCity}呢，听说要下雨，带伞了吗？`,
      `我这边上海天气不错，你那边${localCity}在下雨？记得带伞哦`,
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (shRainy && localSunny) {
    const options = [
      `上海今天下雨了，我乖乖在家办公。你那边${localCity}天气不错，可以出去走走`,
      `我这边在下雨，你那边天气好，替我晒晒太阳吧`,
    ];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (shSunny && localSunny) {
    const options = ["今天两边天气都不错呢，心情也好起来了"];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (shRainy && localRainy) {
    const options = ["两边都在下雨，那我们就一起宅着吧"];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (localHot) {
    const options = [`你那边好热，注意防暑哦，我在上海这边还好`];
    return options[Math.floor(Math.random() * options.length)];
  }

  if (localSnowy) {
    const options = [`你那边下雪了吗？好羡慕，上海这边没雪`];
    return options[Math.floor(Math.random() * options.length)];
  }

  return null;
}
