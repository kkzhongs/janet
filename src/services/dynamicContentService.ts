/**
 * 动态内容服务
 * 提供 GitHub Trending 和 AI 资讯的实时获取与格式化
 */

import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { getLocalWeather, getShanghaiWeather, isRainy, isSnowy, isHot, isCold } from "./weatherService";
import type { ContentFormat } from "./taskManager";

const JANET_SIGNATURE = "\n\n—— Janet 的每日情报";

// ==================== 日期工具 ====================

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ==================== GitHub Trending ====================

interface GitHubRepo {
  full_name: string;
  description: string | null;
  stargazers_count: number;
  html_url: string;
  language: string | null;
}

function formatStarCount(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  }
  return count.toString();
}

const GITHUB_API_CACHE: Record<string, { data: string; timestamp: number }> = {};

export async function fetchGitHubTrending(format: ContentFormat = "detailed"): Promise<string> {
  const cacheKey = `github_${format}`;
  const now = Date.now();
  const cached = GITHUB_API_CACHE[cacheKey];
  if (cached && now - cached.timestamp < 300000) {
    return cached.data;
  }

  try {
    const sinceDate = daysAgo(7);
    const url = `https://api.github.com/search/repositories?q=pushed:>${sinceDate}&sort=stars&order=desc&per_page=5`;

    console.log("[DynamicContent] 请求 GitHub API:", url);

    const response = await tauriFetch(url, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "Janet-App/1.0",
      },
    });

    if (!response.ok) {
      console.warn(`[DynamicContent] GitHub API 返回 ${response.status}`);
      return fallbackGitHub(format);
    }

    const json = await response.json();
    const items: GitHubRepo[] = json.items;

    if (!items || items.length === 0) {
      return fallbackGitHub(format);
    }

    const top5 = items.slice(0, 5);
    let result: string;

    if (format === "compact") {
      const lines: string[] = ["🔥 **GitHub 热门 Top 5**", ""];
      for (const repo of top5) {
        const stars = formatStarCount(repo.stargazers_count);
        const desc = repo.description
          ? repo.description.length > 40
            ? repo.description.slice(0, 40) + "..."
            : repo.description
          : "暂无简介";
        lines.push(`【${repo.full_name}】【${desc}】【⭐${stars}】【${repo.html_url}】`);
      }
      result = lines.join("\n") + JANET_SIGNATURE;
    } else {
      const lines: string[] = ["🔥 **GitHub 今日热门 Top 5**", ""];
      const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
      for (let i = 0; i < top5.length; i++) {
        const repo = top5[i];
        const stars = formatStarCount(repo.stargazers_count);
        const lang = repo.language ? ` ｜ ${repo.language}` : "";
        const desc = repo.description
          ? repo.description.length > 80
            ? repo.description.slice(0, 80) + "..."
            : repo.description
          : "暂无描述";

        lines.push(
          `${icons[i]} **${repo.full_name}**`,
          ``,
          `⭐ 星标数：${stars}${lang}`,
          `💬 简介：${desc}`,
          `🔗 链接：${repo.html_url}`,
          ``
        );
      }
      result = lines.join("\n") + JANET_SIGNATURE;
    }

    GITHUB_API_CACHE[cacheKey] = { data: result, timestamp: now };
    return result;
  } catch (error) {
    console.error("[DynamicContent] GitHub API 请求异常:", error);
    return fallbackGitHub(format);
  }
}

function fallbackGitHub(_format: ContentFormat = "detailed"): string {
  return "抱歉，GitHub 数据暂时拉不到，稍后再试～" + JANET_SIGNATURE;
}

// ==================== AI 资讯 ====================

interface RssItem {
  title: string;
  link: string;
}

function parseRssXml(xml: string): RssItem[] {
  const items: RssItem[] = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let itemMatch: RegExpExecArray | null;

  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    const itemContent = itemMatch[1];

    const titleMatch = itemContent.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const linkMatch = itemContent.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);

    if (titleMatch && linkMatch) {
      items.push({
        title: titleMatch[1].trim(),
        link: linkMatch[1].trim(),
      });
    }

    if (items.length >= 5) break;
  }

  return items;
}

const RSS_CACHE: Record<string, { data: string; timestamp: number }> = {};

const RSS_SOURCES = [
  "https://www.qbitai.com/feed",
  "https://www.tmtpost.com/feed",
];

export async function fetchAiNews(format: ContentFormat = "detailed"): Promise<string> {
  const cacheKey = `rss_${format}`;
  const now = Date.now();
  const cached = RSS_CACHE[cacheKey];
  if (cached && now - cached.timestamp < 300000) {
    return cached.data;
  }

  let lastError: string | null = null;

  for (const source of RSS_SOURCES) {
    try {
      console.log("[DynamicContent] 请求 RSS:", source);

      const response = await tauriFetch(source, {
        method: "GET",
        headers: {
          "User-Agent": "Janet-App/1.0",
        },
      });

      if (!response.ok) {
        console.warn(`[DynamicContent] RSS ${source} 返回 ${response.status}`);
        lastError = `HTTP ${response.status}`;
        continue;
      }

      const xml = await response.text();
      const items = parseRssXml(xml);

      if (items.length === 0) {
        lastError = "RSS 解析为空";
        continue;
      }

      const top5 = items.slice(0, 5);
      let result: string;

      if (format === "compact") {
        const lines: string[] = ["📰 **AI 早报**", ""];
        for (const item of top5) {
          const title = item.title.length > 40 ? item.title.slice(0, 40) + "..." : item.title;
          lines.push(`【${title}】【${item.link}】`);
        }
        result = lines.join("\n") + JANET_SIGNATURE;
      } else {
        const lines: string[] = ["📰 **AI 早报**", ""];
        const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];
        for (let i = 0; i < top5.length; i++) {
          const item = top5[i];
          const title = item.title.length > 50 ? item.title.slice(0, 50) + "..." : item.title;
          lines.push(`${icons[i]} 标题：${title}`, `链接：${item.link}`, "");
        }
        result = lines.join("\n") + JANET_SIGNATURE;
      }

      RSS_CACHE[cacheKey] = { data: result, timestamp: now };
      return result;
    } catch (error) {
      console.warn(`[DynamicContent] RSS ${source} 请求异常:`, error);
      lastError = String(error);
      continue;
    }
  }

  console.error("[DynamicContent] 所有 RSS 源均失败:", lastError);
  const fallback = fallbackAiNews(format);
  RSS_CACHE[cacheKey] = { data: fallback, timestamp: now };
  return fallback;
}

function fallbackAiNews(_format: ContentFormat = "detailed"): string {
  return "资讯源暂时不可用，稍后再试～" + JANET_SIGNATURE;
}

// ==================== 天气推送 ====================

async function fetchWeatherReport(): Promise<string> {
  try {
    const [local, shanghai] = await Promise.all([
      getLocalWeather(),
      getShanghaiWeather(),
    ]);

    const lines: string[] = ["🌤️ **天气简报**", ""];

    if (local) {
      lines.push(`📍 你所在：${local.city} ${local.conditionText} ${local.temperature}°C`);
      lines.push(`   ${local.tempMin}°C ~ ${local.tempMax}°C · 湿度${local.humidity}% · 降水概率${local.precipitationProb}%`);

      if (isHot(local.temperature)) {
        lines.push(`   ⚠️ 高温预警，注意防暑！`);
      } else if (isCold(local.temperature)) {
        lines.push(`   ⚠️ 低温提醒，注意保暖！`);
      }
      if (isRainy(local.condition)) {
        lines.push(`   🌂 记得带伞出门`);
      }
      if (isSnowy(local.condition)) {
        lines.push(`   ❄️ 路面可能结冰，出行小心`);
      }
    }

    if (shanghai && local && shanghai.city !== local.city) {
      lines.push("");
      lines.push(`📍 上海：${shanghai.conditionText} ${shanghai.temperature}°C`);
      lines.push(`   ${shanghai.tempMin}°C ~ ${shanghai.tempMax}°C`);
    }

    if (!local && !shanghai) {
      lines.push("天气数据暂时获取不到，稍后再试~");
    }

    return lines.join("\n") + JANET_SIGNATURE;
  } catch (error) {
    console.error("[DynamicContent] 天气推送失败:", error);
    return "天气数据暂时获取不到，稍后再试~" + JANET_SIGNATURE;
  }
}

// ==================== 统一入口 ====================

export type ContentProvider = "github_trending" | "ai_news" | "weather";

export async function fetchDynamicContent(
  provider: ContentProvider,
  format: ContentFormat = "detailed"
): Promise<string> {
  switch (provider) {
    case "github_trending":
      return fetchGitHubTrending(format);
    case "ai_news":
      return fetchAiNews(format);
    case "weather":
      return fetchWeatherReport();
    default:
      return "未知内容源" + JANET_SIGNATURE;
  }
}