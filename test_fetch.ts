/**
 * test_fetch.ts — 动态内容获取测试脚本
 * 
 * 用法：npx tsx test_fetch.ts
 * 功能：独立测试 GitHub Trending 和 AI 资讯的数据获取，不依赖 Tauri 环境
 */

// ==================== 工具函数 ====================

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ==================== GitHub Trending ====================

async function fetchGitHubTrending(): Promise<string> {
  try {
    const sinceDate = daysAgo(7);
    const url = `https://api.github.com/search/repositories?q=pushed:>${sinceDate}&sort=stars&order=desc&per_page=5`;

    console.log(`[GitHub] 请求: ${url}\n`);

    const response = await fetch(url, {
      headers: {
        Accept: "application/vnd.github.v3+json",
        "User-Agent": "Janet-Test/1.0",
      },
    });

    if (!response.ok) {
      return `⚠️ GitHub API 返回 ${response.status}`;
    }

    const json = await response.json();
    const items = json.items;

    if (!items || items.length === 0) {
      return "⚠️ GitHub API 返回空结果";
    }

    const top5 = items.slice(0, 5);
    const lines: string[] = ["🔥 GitHub 今日热门 Top 5", ""];
    const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];

    for (let i = 0; i < top5.length; i++) {
      const repo = top5[i];
      const stars = repo.stargazers_count >= 1000
        ? `${(repo.stargazers_count / 1000).toFixed(repo.stargazers_count >= 10000 ? 0 : 1)}k`
        : String(repo.stargazers_count);
      const lang = repo.language ? ` ｜ ${repo.language}` : "";
      const desc = repo.description
        ? repo.description.length > 60
          ? repo.description.slice(0, 60) + "..."
          : repo.description
        : "暂无简介";

      lines.push(
        `${icons[i]} ${repo.full_name}`,
        `⭐ ${stars}${lang}`,
        `简介：${desc}`,
        `链接：${repo.html_url}`,
        ""
      );
    }

    return lines.join("\n");
  } catch (error) {
    return `❌ GitHub API 请求异常: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// ==================== RSS 解析 ====================

function parseRssXml(xml: string): { title: string; link: string }[] {
  const items: { title: string; link: string }[] = [];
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

// ==================== AI 资讯 ====================

const RSS_SOURCES = [
  "https://www.leiphone.com/rss",
  "https://www.jiqizhixin.com/rss",
  "https://rsshub.app/36kr/motif/ai",
];

async function fetchAiNews(): Promise<string> {
  for (const source of RSS_SOURCES) {
    try {
      console.log(`[RSS] 请求: ${source}\n`);

      const response = await fetch(source, {
        headers: { "User-Agent": "Janet-Test/1.0" },
      });

      if (!response.ok) {
        console.log(`[RSS] ${source} 返回 ${response.status}，尝试下一个源...`);
        continue;
      }

      const xml = await response.text();
      const items = parseRssXml(xml);

      if (items.length === 0) {
        console.log(`[RSS] ${source} 解析为空，尝试下一个源...`);
        continue;
      }

      const top5 = items.slice(0, 5);
      const lines: string[] = [`📰 AI 早报（来源：${source}）`, ""];
      const icons = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"];

      for (let i = 0; i < top5.length; i++) {
        const item = top5[i];
        const title = item.title.length > 50 ? item.title.slice(0, 50) + "..." : item.title;
        lines.push(`${icons[i]} ${title}`, `链接：${item.link}`, "");
      }

      return lines.join("\n");
    } catch (error) {
      console.log(`[RSS] ${source} 请求异常: ${error instanceof Error ? error.message : String(error)}，尝试下一个源...`);
      continue;
    }
  }

  return "❌ 所有 RSS 源均不可用";
}

// ==================== 主函数 ====================

async function main() {
  console.log("=".repeat(50));
  console.log("=== GitHub 热门测试 ===");
  console.log("=".repeat(50));
  console.log();
  const githubResult = await fetchGitHubTrending();
  console.log(githubResult);
  console.log();

  console.log("=".repeat(50));
  console.log("=== AI 资讯测试 ===");
  console.log("=".repeat(50));
  console.log();
  const aiNewsResult = await fetchAiNews();
  console.log(aiNewsResult);
  console.log();
  console.log("=".repeat(50));
  console.log("测试完成！");
  console.log("=".repeat(50));
}

main().catch(console.error);