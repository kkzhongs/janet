import { ToolDefinition, ToolResult } from "../api/types";

export const getWeatherDefinition: ToolDefinition = {
  type: "function",
  function: {
    name: "get_weather",
    description:
      "查询指定城市的实时天气和温度。当用户询问天气、气温、穿衣建议、是否下雨等时使用。支持中文和英文城市名。",
    parameters: {
      type: "object",
      properties: {
        city: {
          type: "string",
          description: "城市名称，例如：上海、北京、武汉、Tokyo、New York",
        },
      },
      required: ["city"],
    },
  },
};

export async function getWeatherExecute(
  toolCallId: string,
  args: { city: string }
): Promise<ToolResult> {
  const { city } = args;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    // 1. 用 geocoding API 获取城市坐标
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=zh`;
    const geoRes = await fetch(geoUrl, { signal: controller.signal });
    if (!geoRes.ok) {
      return {
        tool_call_id: toolCallId,
        name: "get_weather",
        content: `地理编码请求失败: ${geoRes.status}`,
        error: true,
      };
    }

    const geoData = await geoRes.json();
    if (!geoData.results || geoData.results.length === 0) {
      return {
        tool_call_id: toolCallId,
        name: "get_weather",
        content: `未找到城市"${city}"的地理信息，请检查城市名是否正确。`,
        error: true,
      };
    }

    const location = geoData.results[0];
    const lat = location.latitude;
    const lon = location.longitude;
    const locationName = location.name;
    const country = location.country || "";

    // 2. 用 forecast API 获取天气
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m&timezone=auto`;
    const weatherRes = await fetch(weatherUrl, { signal: controller.signal });
    if (!weatherRes.ok) {
      return {
        tool_call_id: toolCallId,
        name: "get_weather",
        content: `天气请求失败: ${weatherRes.status}`,
        error: true,
      };
    }

    const weatherData = await weatherRes.json();
    const current = weatherData.current;

    const weatherCodes: Record<number, string> = {
      0: "晴朗", 1: "主要晴朗", 2: "部分多云", 3: "阴天",
      45: "雾", 48: "沉积雾",
      51: "毛毛雨", 53: "中度毛毛雨", 55: "密集毛毛雨",
      56: "冻毛毛雨", 57: "密集冻毛毛雨",
      61: "小雨", 63: "中雨", 65: "大雨",
      66: "冻雨", 67: "密集冻雨",
      71: "小雪", 73: "中雪", 75: "大雪",
      77: "雪粒",
      80: "小阵雨", 81: "中阵雨", 82: "强阵雨",
      85: "小阵雪", 86: "强阵雪",
      95: "雷雨", 96: "雷雨伴小冰雹", 99: "雷雨伴大冰雹",
    };

    const code = current.weather_code ?? 0;
    const weatherDesc = weatherCodes[code] || "未知天气";
    const temp = current.temperature_2m;
    const feelsLike = current.apparent_temperature;
    const humidity = current.relative_humidity_2m;
    const windSpeed = current.wind_speed_10m;
    const rain = current.rain ?? 0;
    const isDay = current.is_day === 1;

    const lines = [
      `📍 ${locationName}${country ? ` (${country})` : ""}`,
      `🌡️ 温度: ${temp}°C (体感 ${feelsLike}°C)`,
      `☁️ 天气: ${weatherDesc}`,
      `💧 湿度: ${humidity}%`,
      `💨 风速: ${windSpeed} km/h`,
      `${rain > 0 ? `🌧️ 降水量: ${rain} mm` : ""}`,
      `${isDay ? "☀️ 白天" : "🌙 夜晚"}`,
    ].filter(Boolean);

    return {
      tool_call_id: toolCallId,
      name: "get_weather",
      content: lines.join("\n"),
    };
  } catch (err) {
    if (controller.signal.aborted) {
      return {
        tool_call_id: toolCallId,
        name: "get_weather",
        content: "天气查询超时（10秒），请稍后重试。",
        error: true,
      };
    }
    return {
      tool_call_id: toolCallId,
      name: "get_weather",
      content: `天气查询失败: ${err instanceof Error ? err.message : String(err)}`,
      error: true,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}