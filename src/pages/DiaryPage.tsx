import { useEffect, useState } from "react";
import { BookText, RefreshCcw, Heart } from "lucide-react";
import { DiaryEntryRecord, getRecentDiaryEntries } from "@/services/db";
import { generateYesterdayDiaryDraft } from "@/engine/diaryEngine";

function moodLabel(score: number) {
  if (score >= 6) return "很开心";
  if (score >= 2) return "心情不错";
  if (score >= -1) return "平静";
  if (score >= -5) return "有点低落";
  return "很难过";
}

function moodColor(score: number) {
  if (score >= 6) return "text-rose-500 bg-rose-50";
  if (score >= 2) return "text-emerald-600 bg-emerald-50";
  if (score >= -1) return "text-slate-600 bg-slate-100";
  if (score >= -5) return "text-amber-600 bg-amber-50";
  return "text-violet-600 bg-violet-50";
}

export default function DiaryPage() {
  const [entries, setEntries] = useState<DiaryEntryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBackfillingYesterday, setIsBackfillingYesterday] = useState(false);

  async function loadEntries() {
    setIsLoading(true);
    try {
      const rows = await getRecentDiaryEntries(60);
      setEntries(rows);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadEntries();
  }, []);

  async function handleBackfillYesterday() {
    setIsBackfillingYesterday(true);
    try {
      await generateYesterdayDiaryDraft();
      await loadEntries();
    } finally {
      setIsBackfillingYesterday(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center justify-between gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <div className="flex items-center gap-3">
          <BookText size={20} className="text-janet-500" />
          <div>
            <h1 className="font-semibold text-gray-800">日记</h1>
            <p className="text-xs text-gray-500">Janet 根据真实事件流生成的每日情感记录</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadEntries}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
          >
            <RefreshCcw size={14} />
            刷新
          </button>
          <button
            onClick={handleBackfillYesterday}
            disabled={isBackfillingYesterday}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm text-white bg-janet-500 rounded-lg hover:bg-janet-600 disabled:opacity-60"
          >
            <BookText size={14} />
            {isBackfillingYesterday ? "正在补昨天日记..." : "补昨天日记"}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin bg-gray-50">
        <div className="max-w-3xl mx-auto p-6 space-y-4">
          {isLoading && (
            <div className="bg-white rounded-xl border border-gray-200 p-6 text-sm text-gray-500">
              正在读取日记...
            </div>
          )}

          {!isLoading && entries.length === 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">
              还没有日记内容。等 Janet 累积到足够的事件流后，这里会出现她的每日记录。
            </div>
          )}

          {entries.map((entry) => (
            <article key={entry.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-gray-400 mb-2">{entry.date}</p>
                  <h2 className="text-lg font-semibold text-gray-800">{entry.title}</h2>
                  {entry.summary && (
                    <p className="text-sm text-gray-500 mt-1">{entry.summary}</p>
                  )}
                </div>
                <div className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs ${moodColor(entry.mood_score)}`}>
                  <Heart size={12} />
                  {moodLabel(entry.mood_score)}
                </div>
              </div>

              <div className="mt-4 whitespace-pre-wrap text-sm leading-7 text-gray-700">
                {entry.content}
              </div>

              <div className="mt-4 pt-3 border-t border-gray-100 text-xs text-gray-400 flex items-center justify-between">
                <span>情绪分数：{entry.mood_score}</span>
                <span>来源事件：{entry.source_event_count} 条</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
