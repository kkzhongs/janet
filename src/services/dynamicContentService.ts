/**
 * 动态内容服务
 * 提供 GitHub Trending 和 AI 资讯的实时获取与格式化
 */

import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { getLocalWeather, getShanghaiWeather, isRainy, isSnowy, isHot, isCold } from "./weatherService";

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

const GITHUB_API_CACHE: { data: string | null; timestamp: number } = {
  data: null,
  timestamp: 0,
};

export async function fetchGitHubTrending(): Promise<string> {
  const now = Date.now();
  if (GITHUB_API_CACHE.data && now - GITHUB_API_CACHE.timestamp < 300000) {
    return GITHUB_API_CACHE.data;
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
      return fallbackGitHub();
    }

    const json = await response.json();
    const items: GitHubRepo[] = json.items;

    if (!items || items.length === 0) {
      return fallbackGitHub();
    }

    const top5 = items.slice(0, 5);
    const lines: string[] = ["🔥 **GitHub 今日热门 Top 5**", ""];

    const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];

    for (let i = 0; i < top5.length; i++) {
      const repo = top5[i];
      const stars = formatStarCount(repo.stargazers_count);
      const lang = repo.language ? ` ｜ ${repo.language}` : "";
      const desc = repo.description
        ? repo.description.length > 60
          ? repo.description.slice(0, 60) + "..."
          : repo.description
        : "暂无简介";

      lines.push(
        `${icons[i]} **${repo.full_name}**`,
        `⭐ ${stars}${lang}`,
        `简介：${desc}`,
        `链接：${repo.html_url}`,
        ""
      );
    }

    GITHUB_API_CACHE.data = lines.join("\n") + JANET_SIGNATURE;
    GITHUB_API_CACHE.timestamp = now;
    return GITHUB_API_CACHE.data;
  } catch (error) {
    console.error("[DynamicContent] GitHub API 请求异常:", error);
    return fallbackGitHub();
  }
}

function fallbackGitHub(): string {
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

const RSS_CACHE: { data: string | null; timestamp: number } = {
  data: null,
  timestamp: 0,
};

const RSS_SOURCES = [
  "https://www.leiphone.com/rss",
  "https://www.jiqizhixin.com/rss",
  "https://rsshub.app/36kr/motif/ai",
];

export async function fetchAiNews(): Promise<string> {
  const now = Date.now();
  if (RSS_CACHE.data && now - RSS_CACHE.timestamp < 300000) {
    return RSS_CACHE.data;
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
      const lines: string[] = ["📰 **AI 早报**", ""];

      const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];

      for (let i = 0; i < top5.length; i++) {
        const item = top5[i];
        const title = item.title.length > 50 ? item.title.slice(0, 50) + "..." : item.title;
        lines.push(`${icons[i]} 标题：${title}`, `链接：${item.link}`, "");
      }

      RSS_CACHE.data = lines.join("\n") + JANET_SIGNATURE;
      RSS_CACHE.timestamp = now;
      return RSS_CACHE.data;
    } catch (error) {
      console.warn(`[DynamicContent] RSS ${source} 请求异常:`, error);
      lastError = String(error);
      continue;
    }
  }

  console.error("[DynamicContent] 所有 RSS 源均失败:", lastError);
  RSS_CACHE.data = fallbackAiNews();
  RSS_CACHE.timestamp = now;
  return RSS_CACHE.data!;
}

function fallbackAiNews(): string {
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

export async function fetchDynamicContent(provider: ContentProvider): Promise<string> {
  switch (provider) {
    case "github_trending":
      return fetchGitHubTrending();
    case "ai_news":
      return fetchAiNews();
    case "weather":
      return fetchWeatherReport();
    default:
      return "未知内容源" + JANET_SIGNATURE;
  }
}