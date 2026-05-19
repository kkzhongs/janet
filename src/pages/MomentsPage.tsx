import { useEffect, useState } from "react";
import { Heart, MessageCircle, Share2, MoreHorizontal, Send, Loader2, ImageOff } from "lucide-react";
import { useSocialStore, Moment, FRIEND_PROFILES } from "@/stores/socialStore";
import { convertFileSrc } from "@tauri-apps/api/core";
import { isComfyUITempUrl, isLocalCachedPath } from "@/services/comfyui/imageCache";

const LIKE_NAME_MAP: Record<string, string> = {
  boss: "重",
  ...Object.fromEntries(FRIEND_PROFILES.map((f) => [f.id, f.name])),
};

function resolveAvatar(avatar: string): string {
  if (avatar.startsWith("F:") || avatar.startsWith("f:")) return convertFileSrc(avatar);
  if (avatar.startsWith("__FRIEND_AVATAR_")) return "";
  return avatar;
}

const DOCS_ASSETS_DIR = "F:\\janet\\janet\\docs\\assets";

function buildAssetPath(fileName: string): string {
  return `${DOCS_ASSETS_DIR}\\${fileName}`;
}

function resolveMomentImage(image: string): string {
  if (image.startsWith("F:") || image.startsWith("f:")) return convertFileSrc(image);
  if (isLocalCachedPath(image)) return convertFileSrc(image);
  return image;
}

function inferMomentImages(moment: Moment, allowFallback = true): string[] {
  if (moment.images.length > 0) {
    const validImages = moment.images.filter((img) => !isComfyUITempUrl(img));
    if (validImages.length > 0) return validImages;
  }

  if (!allowFallback) {
    return [];
  }

  if (moment.authorId !== "xuwenjing") {
    return [];
  }

  const content = moment.content;
  const location = moment.location || "";

  if (/(年糕|猫)/.test(content)) {
    return [buildAssetPath("橘猫年糕设定图.jpg")];
  }
  if (/(画|水彩|漫画|插画)/.test(content)) {
    return [buildAssetPath("手绘漫画.png")];
  }
  if (/(cos|约尔|自拍|照片)/i.test(content)) {
    return [buildAssetPath("Janet漫画.png")];
  }
  if (/(下班|散步|放松|江边|外面)/.test(content) || /(外面|公司)/.test(location)) {
    return [buildAssetPath("下班后江边放松.png")];
  }
  if (/(家里|今天不错|心情好|小确幸|不想说话)/.test(content) || location === "家里") {
    return [buildAssetPath("家里实拍.png")];
  }

  return [];
}

function AvatarImg({ avatar, name, size = "w-5 h-5" }: { avatar: string; name: string; size?: string }) {
  const src = resolveAvatar(avatar);
  if (!src) {
    const initial = name.charAt(0);
    const colors = ["bg-pink-400", "bg-purple-400", "bg-blue-400", "bg-green-400", "bg-orange-400"];
    const colorIdx = name.charCodeAt(0) % colors.length;
    return (
      <div className={`${size} rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 ${colors[colorIdx]}`}>
        {initial}
      </div>
    );
  }
  return <img src={src} className={`${size} rounded-full object-cover flex-shrink-0`} />;
}
export default function MomentsPage() {
  const {
    moments,
    likeMoment,
    unlikeMoment,
    addComment,
    myUserId,
    regenerateExistingMomentImages,
    regeneratingMomentIds,
    failedMomentImageIds,
  } = useSocialStore();
  const [commentInput, setCommentInput] = useState<Record<string, string>>({});
  const [showCommentInput, setShowCommentInput] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void regenerateExistingMomentImages(4);
  }, []);

  const formatTime = (timestamp: number) => {
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return "刚刚";
    if (minutes < 60) return `${minutes}分钟前`;
    if (hours < 24) return `${hours}小时前`;
    if (days < 7) return `${days}天前`;
    return new Date(timestamp).toLocaleDateString("zh-CN");
  };

  const handleLike = (momentId: string) => {
    const moment = moments.find((m) => m.id === momentId);
    if (!moment) return;
    if (moment.likes.includes(myUserId)) {
      unlikeMoment(momentId, myUserId);
    } else {
      likeMoment(momentId, myUserId);
    }
  };

  const handleComment = (momentId: string) => {
    const content = commentInput[momentId]?.trim();
    if (!content) return;
    
    // 解析回复对象
    let finalContent = content;
    let replyToId = undefined;
    
    const replyMatch = content.match(/^回复\s+([^：:]+)[：:]\s*(.*)$/);
    if (replyMatch) {
      const targetName = replyMatch[1].trim();
      const realContent = replyMatch[2].trim();
      
      // 在当前朋友圈的评论中寻找对应的 authorId
      const moment = moments.find(m => m.id === momentId);
      const targetComment = moment?.comments.find(c => c.authorName === targetName);
      
      if (targetComment) {
        replyToId = targetComment.id;
        finalContent = realContent;
      }
    }

    addComment(momentId, {
      authorId: myUserId,
      authorName: "重",
      authorAvatar: "/assets/我头像.png",
      content: finalContent,
      replyTo: replyToId,
    });
    setCommentInput((prev) => ({ ...prev, [momentId]: "" }));
    setShowCommentInput((prev) => ({ ...prev, [momentId]: false }));
  };

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-6 py-3 bg-white border-b border-gray-200">
        <MessageCircle size={20} className="text-janet-500" />
        <h1 className="font-semibold text-gray-800">朋友圈</h1>
      </header>

      <div className="flex-1 overflow-y-auto scrollbar-thin bg-gray-50">
        <div className="max-w-lg mx-auto py-4 space-y-3">
          {/* 发布框 */}
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full overflow-hidden">
                <img src="/assets/Janet头像.png" className="w-full h-full object-cover" />
              </div>
              <input
                type="text"
                placeholder="分享你的心情..."
                className="flex-1 px-4 py-2 bg-gray-100 rounded-full text-sm focus:outline-none focus:ring-2 focus:ring-janet-400"
              />
            </div>
          </div>

          {/* 朋友圈列表 */}
          {moments.filter((m) => !m.isDeleted).map((moment) => (
            <MomentCard
              key={moment.id}
              moment={moment}
              formatTime={formatTime}
              onLike={() => handleLike(moment.id)}
              isLiked={moment.likes.includes(myUserId)}
              showCommentInput={showCommentInput[moment.id] || false}
              onToggleComment={() =>
                setShowCommentInput((prev) => ({
                  ...prev,
                  [moment.id]: !prev[moment.id],
                }))
              }
              commentInput={commentInput[moment.id] || ""}
              onCommentChange={(value) =>
                setCommentInput((prev) => ({ ...prev, [moment.id]: value }))
              }
              onSubmitComment={() => handleComment(moment.id)}
              myUserId={myUserId}
              isRegeneratingImage={regeneratingMomentIds.includes(moment.id)}
              hasImageGenerationError={failedMomentImageIds.includes(moment.id)}
            />
          ))}

          {moments.filter((m) => !m.isDeleted).length === 0 && (
            <div className="text-center py-12">
              <MessageCircle size={48} className="text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">还没有朋友圈动态</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MomentCard({
  moment,
  formatTime,
  onLike,
  isLiked,
  showCommentInput,
  onToggleComment,
  commentInput,
  onCommentChange,
  onSubmitComment,
  myUserId,
  isRegeneratingImage,
  hasImageGenerationError,
}: {
  moment: Moment;
  formatTime: (t: number) => string;
  onLike: () => void;
  isLiked: boolean;
  showCommentInput: boolean;
  onToggleComment: () => void;
  commentInput: string;
  onCommentChange: (v: string) => void;
  onSubmitComment: () => void;
  myUserId: string;
  isRegeneratingImage: boolean;
  hasImageGenerationError: boolean;
}) {
  const displayImages = inferMomentImages(moment, !isRegeneratingImage && !hasImageGenerationError);

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4">
      {/* 头部 */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0">
          <AvatarImg avatar={moment.authorAvatar} name={moment.authorName} size="w-10 h-10" />
        </div>
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-gray-800">{moment.authorName}</h3>
            <button className="p-1 hover:bg-gray-100 rounded text-gray-400">
              <MoreHorizontal size={16} />
            </button>
          </div>
          <p className="text-xs text-gray-400">
            {formatTime(moment.createdAt)}
            {moment.location && ` · ${moment.location}`}
          </p>
        </div>
      </div>

      {/* 内容 */}
      <div className="mt-3">
        <p className="text-sm text-gray-700 whitespace-pre-wrap">{moment.content}</p>
      </div>

      {isRegeneratingImage && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-600">
          <Loader2 size={14} className="animate-spin" />
          <span>正在用 ComfyUI 补图...</span>
        </div>
      )}

      {!isRegeneratingImage && hasImageGenerationError && moment.images.length === 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          <ImageOff size={14} />
          <span>这条配图暂时生成失败了，下次进入朋友圈会继续重试。</span>
        </div>
      )}

      {/* 图片 */}
      {displayImages.length > 0 && (
        <div className={`mt-3 grid gap-2 ${displayImages.length === 1 ? "grid-cols-1" : "grid-cols-3"}`}>
          {displayImages.map((img, i) => (
            <div key={i} className="relative overflow-hidden rounded-lg bg-gray-100">
              <img
                src={resolveMomentImage(img)}
                alt={`${moment.authorName} 的朋友圈配图`}
                className={`w-full object-cover ${
                  displayImages.length === 1 ? "max-h-[420px]" : "aspect-square"
                }`}
                loading="lazy"
              />
              {isRegeneratingImage && (
                <div className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-1 text-[11px] text-white">
                  <Loader2 size={12} className="animate-spin" />
                  <span>重绘中</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {isRegeneratingImage && displayImages.length === 0 && (
        <div className="mt-3 flex h-40 flex-col items-center justify-center rounded-lg border border-dashed border-blue-200 bg-blue-50/60 text-blue-600">
          <Loader2 size={20} className="animate-spin" />
          <p className="mt-2 text-sm font-medium">旧朋友圈配图重绘中</p>
          <p className="mt-1 text-xs text-blue-500">文案和评论已经可以先看，图片稍后自动补上</p>
        </div>
      )}

      {/* 互动栏 */}
      <div className="flex items-center gap-4 mt-4 pt-3 border-t border-gray-100">
        <button
          onClick={onLike}
          className={`flex items-center gap-1 text-sm transition-colors ${
            isLiked ? "text-red-500" : "text-gray-500 hover:text-red-500"
          }`}
        >
          <Heart size={16} fill={isLiked ? "currentColor" : "none"} />
          <span>{moment.likes.length > 0 ? moment.likes.length : "赞"}</span>
        </button>
        <button
          onClick={onToggleComment}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-janet-500 transition-colors"
        >
          <MessageCircle size={16} />
          <span>{moment.comments.length > 0 ? moment.comments.length : "评论"}</span>
        </button>
        <button className="flex items-center gap-1 text-sm text-gray-500 hover:text-janet-500 transition-colors">
          <Share2 size={16} />
          <span>分享</span>
        </button>
      </div>

      {/* 点赞列表 */}
      {moment.likes.length > 0 && (
        <div className="mt-3 px-3 py-2 bg-gray-50 rounded-lg">
          <div className="flex items-center gap-1 text-sm text-gray-600">
            <Heart size={14} className="text-red-400" />
            <span>{moment.likes.map((id) => LIKE_NAME_MAP[id] || id).join("、")}觉得很赞</span>
          </div>
        </div>
      )}

      {/* 评论列表 */}
      {moment.comments.length > 0 && (
        <div className="mt-2 space-y-2">
          {moment.comments.map((comment) => {
            const replyToAuthor = comment.replyTo
              ? moment.comments.find((c) => c.id === comment.replyTo)?.authorName
              : null;
            return (
              <div key={comment.id} className="flex items-start gap-2 px-3 py-1.5 bg-gray-50 rounded-lg group">
                <AvatarImg avatar={comment.authorAvatar} name={comment.authorName} />
                <div className="flex-1">
                  <span className="text-sm font-medium text-gray-700">
                    {comment.authorName}
                  </span>
                  {replyToAuthor && (
                    <span className="text-xs text-gray-400"> 回复 </span>
                  )}
                  {replyToAuthor && (
                    <span className="text-xs font-medium text-gray-500">{replyToAuthor}</span>
                  )}
                  <span className="text-sm text-gray-600">：{comment.content}</span>
                </div>
                
                {/* 悬浮显示的回复按钮 */}
                {comment.authorId !== myUserId && (
                  <button 
                    onClick={() => {
                      onToggleComment();
                      onCommentChange(`回复 ${comment.authorName}：`);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-xs text-janet-500 hover:text-janet-600 transition-opacity whitespace-nowrap"
                  >
                    回复
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 评论输入 */}
      {showCommentInput && (
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={commentInput}
            onChange={(e) => onCommentChange(e.target.value)}
            placeholder="写评论..."
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-janet-400"
            onKeyDown={(e) => e.key === "Enter" && onSubmitComment()}
            autoFocus
          />
          <button
            onClick={onSubmitComment}
            disabled={!commentInput.trim()}
            className="px-3 py-2 bg-janet-500 text-white rounded-lg hover:bg-janet-600 disabled:opacity-50"
          >
            <Send size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
