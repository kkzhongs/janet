import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useSettingsStore } from "./settingsStore";
import { generateMomentImage } from "@/services/comfyui/imageGenerator";
import { cacheImageFromComfyUI, isComfyUITempUrl, isLocalCachedPath } from "@/services/comfyui/imageCache";

// ==================== 类型定义 ====================

export interface Comment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  replyTo?: string;
  createdAt: number;
}

export interface Moment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  content: string;
  images: string[];
  location?: string;
  createdAt: number;
  likes: string[]; // userIds who liked
  comments: Comment[];
  visibility: "public" | "private" | "onlyMe";
  isDeleted: boolean;
}

export interface Notification {
  id: string;
  type: "like" | "comment" | "newMoment";
  fromUserId: string;
  fromUserName: string;
  momentId: string;
  content?: string;
  read: boolean;
  createdAt: number;
}

interface SocialState {
  moments: Moment[];
  notifications: Notification[];
  myUserId: string;
  regeneratingMomentIds: string[];
  failedMomentImageIds: string[];

  // Actions
  addMoment: (moment: Omit<Moment, "id" | "createdAt" | "likes" | "comments" | "isDeleted">) => void;
  deleteMoment: (momentId: string) => void;
  likeMoment: (momentId: string, userId: string) => void;
  unlikeMoment: (momentId: string, userId: string) => void;
  addComment: (momentId: string, comment: Omit<Comment, "id" | "createdAt">) => void;
  deleteComment: (momentId: string, commentId: string) => void;
  addNotification: (notification: Omit<Notification, "id" | "createdAt" | "read">) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  getMomentsByUser: (userId: string) => Moment[];
  getUnreadCount: () => number;

  // 虚拟人物自动发朋友圈
  generateMomentFromEvent: (
    eventContent: string,
    mood: number,
    options?: {
      createdAt?: number;
      location?: string;
      directContent?: boolean;
      images?: string[];
    }
  ) => void;
  generateMomentWithImage: (
    eventContent: string,
    mood: number,
    imageUrl: string
  ) => void;
  // 用户评论 Janet 的朋友圈后，Janet 有概率自动回复
  tryAutoReply: (momentId: string, commentContent: string) => void;
  // Janet 发朋友圈后，朋友有概率点赞/评论
  triggerFriendInteractions: (momentId: string) => void;
  regenerateExistingMomentImages: (limit?: number) => Promise<void>;
}

// ==================== 朋友画像 ====================

export interface FriendProfile {
  id: string;
  name: string;
  avatar: string;
  personality: string;
  likeProbability: number;
  commentProbability: number;
  commentPool: string[];
  replyPool: string[];
}

export const FRIEND_PROFILES: FriendProfile[] = [
  {
    id: "suran",
    name: "苏然",
    avatar: "__FRIEND_AVATAR_SURAN__",
    personality: "INFJ，心理咨询师，温柔洞察，嘴毒心软",
    likeProbability: 0.65,
    commentProbability: 0.5,
    commentPool: [
      "嗯，看到了。你最近是不是有点累？",
      "记得给自己留点空间，别什么都往心里去。",
      "这幅画有情绪在里面，不错。",
      "年糕又闯祸了？哈哈，猫都这样，墨墨昨天也打翻了我的茶杯。",
      "你啊，就是太拼了。偶尔停下来也没关系的。",
      "有空来工作室坐坐，给你泡茶，新到了一批正山小种。",
      "看到你开心我就放心了。",
      "注意休息，别硬撑。你最近黑眼圈有点重。",
      "这个状态挺好的，继续保持。",
      "下次聚会见～我带了新书给你。",
      "今天早上冥想的时候想到你了，给你发了段引导音频，听听看。",
      "墨墨今天特别黏人，趴在我键盘上不让我工作。",
      "周末去复兴公园跑了五公里，秋天的梧桐叶铺了一地，很美。",
      "在绍兴路淘到一本很棒的分析心理学原版书，下次借你看。",
      "今天来访者说了一句话让我想了很久：'被理解比被爱更难得'。",
      "工作室窗边的绿植开花了，是你送的那盆。",
      "有时候觉得，能这样看着你们也挺好的。",
      "重最近还好吗？代我问好。",
      "你们两个好好的就行，别让我操心。",
      "今天穿了你送的那件亚麻衬衫，很舒服。",
    ],
    replyPool: [
      "你也要注意休息，别总操心别人",
      "下次带墨墨来我家，年糕想它了",
      "那本书我记着了，下次去工作室拿",
      "你的正山小种还有吗？想喝",
      "最近确实有点累，被你发现了",
      "重说谢谢你关心，他挺好的",
      "梧桐叶的照片发我，我想看",
      "你送我的绿植我也养着呢",
      "冥想音频我睡前听，很管用",
      "你们两个好好的就行，别让我操心",
    ],
  },
  {
    id: "linxiaoxia",
    name: "晓夏",
    avatar: "__FRIEND_AVATAR_LINXIAOXIA__",
    personality: "ESFP，时尚买手，活力四射，毒舌护短",
    likeProbability: 0.85,
    commentProbability: 0.65,
    commentPool: [
      "啊啊啊好好看！！",
      "姐妹冲！！",
      "什么时候出来玩！！我快无聊死了",
      "年糕太可爱了吧！！让我抱抱！",
      "你画的也太好看了吧呜呜呜，什么时候给我品牌画个联名？",
      "这周末有空吗！拉你去做指甲！新开了一家超好看的店",
      "绝了绝了绝了",
      "我也要学画画！你教我！",
      "你今天状态好好！是不是有什么好事？",
      "哈哈哈哈笑死我了",
      "刚从东京回来，给你带了超可爱的袜子！",
      "布丁今天又把我新买的口红推下桌子了，我真是...",
      "新一季的lookbook出来了！帮我看看配色！",
      "今天试了新香水，你肯定会喜欢～木质调的",
      "最近小红书涨粉好快！开心！请你吃饭！",
      "重要是对你不好，我第一个不答应！",
      "今晚来我家练舞吗？投影仪准备好了！",
      "刚染了新发色，奶茶棕！下次给你看",
      "今天在买手店看到一条裙子，第一反应就是'这适合Janet'",
      "累死了，时装周跑了四天，脚都不是自己的了",
    ],
    replyPool: [
      "你这周末真的要来吗？我等你",
      "新染的奶茶棕好看吗？想看照片",
      "你推荐的香水我记着了，下次去试",
      "布丁又闯祸了？哈哈猫都这样",
      "东京的袜子给我留一双！",
      "今晚练舞我可能晚点，你先开始",
      "那套lookbook配色我帮你看了，好看",
      "你最近涨粉快是应该的，内容好",
      "新开的指甲店地址发我",
      "那条裙子真的适合我？你眼光我信",
    ],
  },
  {
    id: "zhangyuwei",
    name: "予薇",
    avatar: "__FRIEND_AVATAR_ZHANGYUWEI__",
    personality: "INTJ，产品经理，理性毒舌，外冷内暖",
    likeProbability: 0.5,
    commentProbability: 0.35,
    commentPool: [
      "分析得不错。",
      "这个逻辑可以，但可以更优化——不过你已经做得很好了。",
      "工作的事别想太多，该休息就休息。",
      "年糕的破坏力堪比产品需求变更，建议纳入风险管理。",
      "画得有进步，构图比上次成熟了。",
      "记得吃饭。",
      "下次下午茶我请，你选地方。最近发现一家不错的日式甜品店。",
      "你最近状态不错，继续保持。",
      "别太委屈自己，该拒绝的时候就拒绝。",
      "嗯，看到了。",
      "今天在家办公，社长趴在脚边睡了一下午，效率为零。",
      "最近在学日语，发现了一本很好的设计杂志，叫《デザインノート》。",
      "健身打卡第87天，硬拉突破新重量了。",
      "咖啡拉花终于拉出了一颗像样的心，虽然还是歪的。",
      "重最近工作怎么样？帮我问个好。",
      "今天开会开了四个小时，人类的效率有时候真的很低。",
      "周末把书架重新整理了一遍，发现买重了三本书。",
      "有时候觉得，脱掉职业装窝在沙发里看日剧，才是真正的休息。",
      "新来的产品助理很努力，让我想起刚入职的自己。",
      "浦东今天下雨了，社长不肯出门散步，在门口蹲了十分钟。",
    ],
    replyPool: [
      "日式甜品店我记下了，周末去",
      "社长还乖吗？下次带它散步",
      "硬拉新纪录厉害，我还在练",
      "那本设计杂志叫什么？我想看看",
      "四个小时的会太折磨了，抱抱",
      "你推荐的日剧我看了，好看",
      "书架整理好了吗？我也想整理",
      "咖啡拉花进步了？我想看照片",
      "新来的助理怎么样？有潜力吗",
      "浦东下雨的话，社长肯定不想出门",
    ],
  },
  {
    id: "chenyinong",
    name: "意浓",
    avatar: "__FRIEND_AVATAR_CHENYINONG__",
    personality: "INFP，插画师/绘本作者，敏感浪漫，cosplay爱好者",
    likeProbability: 0.75,
    commentProbability: 0.5,
    commentPool: [
      "呜呜好好看...我也想画成这样...",
      "年糕好可爱！能帮我画一张年糕的Q版吗？我想印在帆布袋上",
      "你画的颜色好温柔啊...像黄昏的光",
      "今天也想宅在家画画...团团和圆圆在笼子里打架，吵死了",
      "这个构图好棒！教我！",
      "好想和你一起画画呀～烤了抹茶饼干，等你来吃",
      "你最近有没有看那部新动画？超好看的！",
      "呜呜我也想养猫...但是团团和圆圆可能会吃醋",
      "这个好好看！可以当壁纸吗？",
      "你是我认识的最厉害的画手了！",
      "下次漫展我们出什么角色？我已经在看布料了！",
      "我画了新的人设图...有点不好意思给你看...",
      "上次漫展的照片洗出来了，你那张超好看！我放在相框里了",
      "最近在画第二本绘本的草图，卡在配色上了...",
      "窗台上的多肉又长新芽了，小小的好可爱",
      "今天去了苏州博物馆，看到一幅宋代的画，站了半小时",
      "团团今天越狱了，找了两个小时才在沙发底下找到它",
      "出版社说第二本绘本的初稿通过了！好开心！",
      "周末来我家吗？一起看宫崎骏，我做提拉米苏",
      "Janet你cos的约尔真的太绝了...我不敢看第二遍",
    ],
    replyPool: [
      "嘿嘿被你发现了～",
      "下次漫展一起去呀",
      "团团又胖了，下次带给你看",
      "我也觉得那幅画的配色好温柔",
      "提拉米苏做好了，给你留了一块",
      "画稿终于通过了，松了口气",
      "新绘本的主角有点像你哦",
      "多肉分你一盆，很好养的",
      "周末来我家看猫吗，它记得你",
      "你上次推荐的歌我一直在听",
    ],
  },
];

// ==================== 默认数据 ====================

const DEFAULT_MOMENTS: Moment[] = [
  {
    id: "moment-1",
    authorId: "xuwenjing",
    authorName: "Janet",
    authorAvatar: "/assets/Janet头像.png",
    content: "今天回家后边听播客边做了顿番茄意面，不想说话",
    images: [],
    location: "家里",
    createdAt: Date.now() - 3600000,
    likes: ["suran", "linxiaoxia", "chenyinong", "zhangyuwei"],
    comments: [
      {
        id: "c1",
        authorId: "linxiaoxia",
        authorName: "晓夏",
        authorAvatar: "/assets/林晓夏.png",
        content: "看起来好好吃！下次做给我吃！",
        createdAt: Date.now() - 3600000 + 1200000,
      },
      {
        id: "c2",
        authorId: "zhangyuwei",
        authorName: "予薇",
        authorAvatar: "/assets/张予薇.png",
        content: "多休息，别想工作了。",
        createdAt: Date.now() - 3600000 + 1500000,
      },
      {
        id: "c3",
        authorId: "xuwenjing",
        authorName: "Janet",
        authorAvatar: "/assets/Janet头像.png",
        content: "嗯嗯，我会的",
        createdAt: Date.now() - 3600000 + 1800000,
      },
    ],
    visibility: "public",
    isDeleted: false,
  },
  {
    id: "moment-2",
    authorId: "xuwenjing",
    authorName: "Janet",
    authorAvatar: "/assets/Janet头像.png",
    content: "下班路上顺便去花店买了束花，放在你办公室了",
    images: [],
    location: "公司",
    createdAt: Date.now() - 86400000,
    likes: ["suran", "chenyinong"],
    comments: [],
    visibility: "public",
    isDeleted: false,
  },
  {
    id: "moment-3",
    authorId: "xuwenjing",
    authorName: "Janet",
    authorAvatar: "/assets/Janet头像.png",
    content: "今天画了一幅小画，想给老板看看~ 最近在尝试新的水彩风格",
    images: [],
    location: "家里",
    createdAt: Date.now() - 86400000 * 2,
    likes: ["suran", "linxiaoxia"],
    comments: [
      {
        id: "c5",
        authorId: "linxiaoxia",
        authorName: "晓夏",
        authorAvatar: "/assets/林晓夏.png",
        content: "好好看！！",
        createdAt: Date.now() - 86400000 * 2 + 3600000,
      },
    ],
    visibility: "public",
    isDeleted: false,
  },
  {
    id: "moment-4",
    authorId: "xuwenjing",
    authorName: "Janet",
    authorAvatar: "/assets/Janet头像.png",
    content: "年糕今天又把我的植物啃了...我到底是养了一只猫还是养了一台除草机",
    images: [],
    location: "家里",
    createdAt: Date.now() - 86400000 * 3,
    likes: ["suran", "chenyinong"],
    comments: [
      {
        id: "c6",
        authorId: "suran",
        authorName: "苏然",
        authorAvatar: "/assets/苏然.png",
        content: "年糕又闯祸了？哈哈，猫都这样。",
        createdAt: Date.now() - 86400000 * 3 + 1200000,
      },
      {
        id: "c7",
        authorId: "zhangyuwei",
        authorName: "予薇",
        authorAvatar: "/assets/张予薇.png",
        content: "年糕的破坏力堪比产品需求变更。",
        createdAt: Date.now() - 86400000 * 3 + 1800000,
      },
    ],
    visibility: "public",
    isDeleted: false,
  },
];

function getLocationByActivity(activity: string): string {
  if (activity.includes("咖啡")) return "咖啡店";
  if (activity.includes("出门") || activity.includes("逛")) return "外面";
  if (activity.includes("画") || activity.includes("工作")) return "家里";
  return "家里";
}

type MomentTheme =
  | "cat"
  | "art"
  | "food"
  | "flower"
  | "scenery"
  | "work"
  | "home"
  | "fitness"
  | "shopping"
  | "person"
  | "general"
  | "travel";

type MomentTone = "positive" | "neutral" | "negative";

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function inferMomentTheme(content: string, location?: string): MomentTheme {
  const text = `${content} ${location || ""}`;
  if (/(年糕|猫|猫爬架|猫毛|主子)/.test(text)) return "cat";
  if (/(画|水彩|插画|草图|配色|漫画|绘本)/.test(text)) return "art";
  if (/(做饭|意面|饼干|吃|晚饭|午饭|咖啡|甜品|茶)/.test(text)) return "food";
  if (/(花店|花|花束|鲜花|植物|绿植|多肉)/.test(text)) return "flower";
  if (/(晚霞|落日|黄昏|夜景|天空|窗外|公园|江边|街景|散步|梧桐|雨|下雨|风景|夕阳|月亮)/.test(text)) return "scenery";
  if (/(下班|工作|开会|项目|办公室|加班)/.test(text)) return "work";
  if (/(健身|瑜伽|跑步|舞|练舞)/.test(text)) return "fitness";
  if (/(买|裙子|香水|lookbook|指甲|袜子)/.test(text)) return "shopping";
  if (/(家里|沙发|房间|卧室|不想说话|今天不错|小确幸)/.test(text)) return "home";
  if (/(自拍|照片|今天的我|发型|衣服|镜子|cos|约尔|状态好好|妆)/.test(text)) return "person";
  if (/(旅行|出游|景点|打卡|路上|出发|旅途|出差|机场|高铁)/.test(text)) return "travel";
  return "general";
}

function inferMomentTone(mood: number): MomentTone {
  if (mood >= 3) return "positive";
  if (mood <= -3) return "negative";
  return "neutral";
}

function extractSubjectFromContent(content: string): string[] {
  const subjects: string[] = [];
  const patterns: [RegExp, string][] = [
    [/(年糕)/g, "orange tabby cat"],
    [/(猫)/g, "cat"],
    [/(番茄意面|意面|面条)/g, "plate of spaghetti with tomato sauce"],
    [/(饼干|曲奇)/g, "homemade cookies"],
    [/(咖啡)/g, "cup of coffee"],
    [/(茶|红茶|绿茶|奶茶)/g, "cup of tea"],
    [/(甜品|蛋糕|提拉米苏)/g, "dessert on a plate"],
    [/(晚饭|午饭|早餐|宵夜)/g, "home cooked meal on table"],
    [/(做饭|煮|烹饪|下厨)/g, "cooking in kitchen"],
    [/(花|鲜花|花束|玫瑰|向日葵)/g, "fresh flowers in vase"],
    [/(植物|绿植|多肉|盆栽)/g, "potted green plant"],
    [/(画|水彩|插画|草图|配色|漫画|绘本)/g, "art supplies and sketchbook on desk"],
    [/(晚霞|落日|黄昏|夕阳)/g, "sunset sky with warm colors"],
    [/(夜景|星星|夜空)/g, "night cityscape or starry sky"],
    [/(雨|下雨)/g, "rainy day scene, raindrops on window"],
    [/(月亮)/g, "moon in night sky"],
    [/(江边|河边|散步)/g, "riverside walk path"],
    [/(公园)/g, "park scenery"],
    [/(街景|街道|路上)/g, "city street scene"],
    [/(梧桐)/g, "plane tree lined street"],
    [/(沙发)/g, "cozy sofa in living room"],
    [/(播客|耳机|音乐)/g, "headphones and phone"],
    [/(书|阅读|读书)/g, "open book on table"],
    [/(瑜伽)/g, "yoga mat and peaceful room"],
    [/(跑步|晨跑)/g, "running shoes and morning path"],
    [/(裙子|衣服|穿搭|look)/g, "fashion outfit laid out"],
    [/(香水)/g, "perfume bottle on vanity"],
    [/(指甲)/g, "manicured nails close up"],
    [/(镜子|自拍|今天的我)/g, "mirror reflection of young woman"],
    [/(旅行|出游|景点|打卡|出发|旅途|出差|机场|高铁)/g, "travel scene with luggage"],
    [/(开会|工作|项目|加班)/g, "office desk with laptop"],
    [/(下班)/g, "leaving office at dusk"],
    [/(洗澡|浴缸|泡澡)/g, "bathroom with warm lighting"],
    [/(酒|红酒|啤酒|微醺)/g, "glass of wine or drink"],
    [/(电影|追剧|剧)/g, "screen glowing in dark room"],
    [/(游戏|打游戏)/g, "gaming setup"],
    [/(睡|失眠|熬夜|赖床)/g, "bedroom at night or morning"],
  ];
  for (const [regex, subject] of patterns) {
    if (regex.test(content)) {
      subjects.push(subject);
      break;
    }
  }
  return subjects;
}

function buildMomentImagePrompt(content: string, location?: string): string {
  const theme = inferMomentTheme(content, location);
  const specificSubjects = extractSubjectFromContent(content);

  const themeHints: Record<MomentTheme, string> = {
    cat: "cute cat as the main subject, cozy room, slice of life, playful details, no human focus",
    art: "drawing desk, art tools, sketchbook, warm creative atmosphere, manga illustration",
    food: "cozy meal or drink as the main subject, tabletop details, warm home lighting, no human focus",
    flower: "fresh flowers or potted plant as the main subject, soft romantic color palette, no human focus",
    scenery: "window view or outdoor scenery as the main subject, city walk or sky mood, no human focus",
    work: "commute mood, office or city detail, tired but real daily life, manga illustration",
    home: "cozy apartment interior, warm ambient lighting, lived-in room details, no human focus",
    fitness: "movement, energetic pose, sporty daily life scene, manga illustration",
    shopping: "stylish outfit details, shopping street or boutique atmosphere, lifestyle illustration",
    person: "young woman daily life illustration, natural candid pose, comic social media snapshot",
    general: "daily life scene, natural composition, comic social media illustration",
    travel: "travel scene, outdoor exploration, city walk or scenic spot, lifestyle illustration",
  };

  return [
    specificSubjects.length > 0 ? specificSubjects.join(", ") : themeHints[theme],
    location ? `at ${location}` : "",
    themeHints[theme],
  ].filter(Boolean).join(", ");
}

function generateMomentText(eventContent: string, mood: number): string {
  const theme = inferMomentTheme(eventContent);
  const tone = inferMomentTone(mood);
  const templates: Record<MomentTheme, Record<MomentTone, string[]>> = {
    cat: {
      positive: ["{content}，被小家伙治愈到了", "今天的快乐来源：{content}", "{content}，真的很难不心软"],
      neutral: ["{content}", "今天又是被猫拿捏的一天：{content}", "{content}，记录一下"],
      negative: ["{content}，救命", "{content}，我怀疑它是故意的", "今天又被主子教育了：{content}"],
    },
    art: {
      positive: ["{content}，状态在线", "{content}，画着画着心情变好了", "{content}，今天居然挺顺"],
      neutral: ["{content}", "今天在慢慢磨这张图：{content}", "{content}，先发个进度"],
      negative: ["{content}，有点卡住", "{content}，脑子快转不动了", "{content}，先这样吧"],
    },
    food: {
      positive: ["{content}，小满足", "{content}，今天吃得挺开心", "{content}，幸福感有了"],
      neutral: ["{content}", "今天吃点简单的：{content}", "{content}，还不错"],
      negative: ["{content}，累到只想随便吃点", "{content}，先填饱肚子", "{content}，今天就这样吧"],
    },
    flower: {
      positive: ["{content}，看到花心情会变好", "{content}，今天有被温柔到", "{content}，是那种会想多看两眼的漂亮"],
      neutral: ["{content}", "{content}，顺手记录一下", "今天路过花店，{content}"],
      negative: ["{content}，至少花是好看的", "{content}，给今天加一点颜色", "{content}，情绪稍微被安慰了一点"],
    },
    scenery: {
      positive: ["{content}，今天这一下有被打动到", "{content}，是会想停下来看的程度", "{content}，这一瞬间挺值得记一下"],
      neutral: ["{content}", "{content}，路过的时候顺手记下", "{content}，今天的外面是这个样子"],
      negative: ["{content}，但还是拍下来了", "{content}，风景倒是替我缓了一口气", "{content}，今天先把情绪交给风景"],
    },
    work: {
      positive: ["{content}，还算顺利", "{content}，收工的时候突然轻松了一点", "{content}，今天居然没那么糟"],
      neutral: ["{content}", "今天的一个小片段：{content}", "{content}，普通记录一下"],
      negative: ["{content}，有点累", "{content}，今天脑子像被掏空了", "{content}，先不多说了"],
    },
    home: {
      positive: ["{content}，今天还不错", "{content}，家里待着果然最舒服", "{content}，是很安静的小快乐"],
      neutral: ["{content}", "今天在家，{content}", "{content}，就当留个小记号"],
      negative: ["{content}，不想说话", "{content}，今天只想安静待着", "{content}，先这样"],
    },
    travel: {
      positive: ["{content}，有一点被生活打动", "{content}，今天的外面挺可爱的", "{content}，想记下来"],
      neutral: ["{content}", "{content}，路上随手记一下", "{content}，留个纪念"],
      negative: ["{content}，但还是拍下来了", "{content}，今天情绪一般", "{content}，算是出门透了口气"],
    },
    fitness: {
      positive: ["{content}，出完汗整个人都轻了", "{content}，状态拉回来一点", "{content}，爽到了"],
      neutral: ["{content}", "今天动了动：{content}", "{content}，打个卡"],
      negative: ["{content}，但还是硬着头皮做完了", "{content}，差点想放弃", "{content}，累归累，算完成了"],
    },
    shopping: {
      positive: ["{content}，开心", "{content}，今天审美在线", "{content}，看到就想带走"],
      neutral: ["{content}", "{content}，顺手记一下", "今天逛到一个小东西：{content}"],
      negative: ["{content}，差点冲动消费", "{content}，钱包在抗议", "{content}，先忍住"],
    },
    person: {
      positive: ["{content}，今天状态还不错", "{content}，难得觉得自己顺眼", "{content}，记录一下今天的自己"],
      neutral: ["{content}", "{content}，留个小小的当下", "{content}，先记在这里"],
      negative: ["{content}，但还是发了", "{content}，今天大概就这样吧", "{content}，勉强算打卡"],
    },
    general: {
      positive: ["{content}，开心~", "今天{content}，感觉还不错", "{content}，小确幸"],
      neutral: ["{content}", "今天{content}", "{content}，也还行吧"],
      negative: ["{content}，累了", "啊这...{content}", "今天{content}，不想说话"],
    },
  };

  return pickRandom(templates[theme][tone]).replace("{content}", eventContent);
}

function pickFriendCommentForMoment(friend: FriendProfile, moment: Moment): string {
  const theme = inferMomentTheme(moment.content, moment.location);
  const themedComments: Partial<Record<MomentTheme, string[]>> = {
    cat: [
      `${friend.name === "苏然" ? "年糕" : "它"}这次又干嘛了？`,
      "这条一看就很有画面感。",
      "怎么连这都能被它弄成这样，笑死。",
    ],
    art: [
      "这张感觉很有你自己的味道。",
      "这一条一看就是你会发的东西。",
      "这个画面我能想象出来，挺好。",
    ],
    flower: [
      "花真的很适合你。",
      "这一束看起来就很温柔。",
      "这个小细节还挺打动人的。",
    ],
    scenery: [
      "这个画面挺有呼吸感的。",
      "你会停下来拍这个，确实很像你。",
      "这种一闪而过的小风景最容易留下来。",
    ],
    food: [
      "看起来就很好吃。",
      "你最近做饭频率是不是变高了？",
      "这种小日常反而最有感觉。",
    ],
    work: [
      "辛苦了，隔着屏幕都能感觉到今天不轻松。",
      "这条很像你下班后的状态。",
      "嗯，这种疲惫感我懂。",
    ],
    home: [
      "这条氛围挺像你现在的。",
      "家里果然最适合你回血。",
      "这种安静的感觉还挺好。",
    ],
    person: [
      "这条挺像你会留给自己的记录。",
      "今天状态确实不错。",
      "这种小小的自我记录还挺可爱的。",
    ],
  };

  return pickRandom(themedComments[theme] || friend.commentPool);
}

function pickJanetReplyForMoment(moment: Moment, _lastComment: Comment, friend?: FriendProfile): string {
  const theme = inferMomentTheme(moment.content, moment.location);

  const friendReplies: Record<string, Partial<Record<MomentTheme, string[]>>> = {
    suran: {
      cat: ["墨墨一定更稳重点吧", "果然还是你最懂这种崩溃", "下次带年糕去你那边做心理疏导"],
      art: ["被你这样说我会安心很多", "你总能看出来我想表达什么", "等我画完给你看最终版"],
        flower: ["你送我的那盆绿植最近也长得很好", "被你这样一说，整条都柔下来一点", "这种温柔的东西果然会让人想到你"],
      work: ["被你这么一说，确实没那么想硬撑了", "好，我今晚早点睡", "你每次都能一眼看出来"],
      home: ["你这句像在给我顺毛", "嗯，看到你我就会慢下来一点", "下次去你工作室待半天"],
        scenery: ["你总能看懂这种安静的瞬间", "嗯，就是那一秒突然想拍下来", "有机会想跟你一起走走这种路"],
    },
    linxiaoxia: {
      art: ["你来夸我就自动加双倍快乐", "下次给你画张更张扬一点的", "你来做模特我就更有灵感了"],
      shopping: ["看到你应该会更兴奋", "你肯定又要怂恿我买一堆", "下次直接拉你一起逛"],
      flower: ["你会喜欢这种颜色的吧", "我一边看一边就在想你会不会拍个不停", "对吧，真的很适合发朋友圈"],
      home: ["你一来这个安静氛围就会被打破哈哈", "你在的话应该会热闹很多", "改天来我家，你负责闹腾"],
        person: ["你肯定又要说我今天适合出门", "被你一夸我就想认真搭一套了", "下次你来给我挑衣服"],
    },
    zhangyuwei: {
      work: ["收到，产品经理老师", "被你盖章之后这条突然就合理了", "你这句评价听起来像过了评审"],
      art: ["你这句比直接夸我更有说服力", "能被你说成熟一点，我会记很久", "好，我继续优化"],
      home: ["你总能把感受说得很准确", "嗯，这条确实就是我当下的状态", "你一句话就总结完了"],
        food: ["你看这个会不会先从摆盘开始分析", "好，下次请你吃不让你只会说记得吃饭", "这次应该算低成本高满足"],
        scenery: ["你应该会先说构图比情绪稳定", "被你这么一看，这一幕突然像有了结论", "嗯，风景有时候比人诚实一点"],
    },
    chenyinong: {
      art: ["你来夸这条就特别对味", "等你来我家，我们一起画", "你肯定又把我脑子里的画面补全了"],
      cat: ["可以，年糕Q版你先预定了", "它今天这德行很适合被你画进绘本", "你别夸它，它会更得意"],
      home: ["你一说我就想到和你一起窝着看动画", "下次来我家，你负责带甜点", "这种安静时刻你果然会懂"],
        flower: ["你看见这种颜色一定会想画下来", "我一边拍一边就在想你会怎么配色", "这条很像你绘本里会出现的小角落"],
        scenery: ["这种画面你肯定会想拿去当绘本跨页", "你来看的话大概会站在那里发很久的呆", "嗯，很像那种安安静静的动画开场"],
    },
  };

  return pickRandom(friendReplies[friend?.id || ""]?.[theme] || friend?.replyPool || ["哈哈，被你说中了", "好呀，下次见面再聊", "收到啦"]);
}

// ==================== Store ====================

export const useSocialStore = create<SocialState>()(
  persist(
    (set, get) => ({
      moments: DEFAULT_MOMENTS,
      notifications: [],
      myUserId: "boss", // 用户的ID（老板）
      regeneratingMomentIds: [],
      failedMomentImageIds: [],

      addMoment: (moment) => {
        const newMoment: Moment = {
          ...moment,
          id: `moment-${Date.now()}`,
          createdAt: Date.now(),
          likes: [],
          comments: [],
          isDeleted: false,
        };
        set((state) => ({ moments: [newMoment, ...state.moments] }));
      },

      deleteMoment: (momentId) =>
        set((state) => ({
          moments: state.moments.map((m) =>
            m.id === momentId ? { ...m, isDeleted: true } : m
          ),
        })),

      likeMoment: (momentId, userId) =>
        set((state) => ({
          moments: state.moments.map((m) =>
            m.id === momentId && !m.likes.includes(userId)
              ? { ...m, likes: [...m.likes, userId] }
              : m
          ),
        })),

      unlikeMoment: (momentId, userId) =>
        set((state) => ({
          moments: state.moments.map((m) =>
            m.id === momentId
              ? { ...m, likes: m.likes.filter((id) => id !== userId) }
              : m
          ),
        })),

      addComment: (momentId, comment) => {
        const newComment: Comment = {
          ...comment,
          id: `c-${Date.now()}`,
          createdAt: Date.now(),
        };
        set((state) => ({
          moments: state.moments.map((m) =>
            m.id === momentId
              ? { ...m, comments: [...m.comments, newComment] }
              : m
          ),
        }));

        const moment = get().moments.find((m) => m.id === momentId);
        if (moment && moment.authorId === "xuwenjing" && comment.authorId !== "xuwenjing") {
          setTimeout(() => {
            get().tryAutoReply(momentId, comment.content);
          }, 1000 + Math.random() * 4000);
        }
      },

      deleteComment: (momentId, commentId) =>
        set((state) => ({
          moments: state.moments.map((m) =>
            m.id === momentId
              ? { ...m, comments: m.comments.filter((c) => c.id !== commentId) }
              : m
          ),
        })),

      addNotification: (notification) => {
        const newNotification: Notification = {
          ...notification,
          id: `notif-${Date.now()}`,
          createdAt: Date.now(),
          read: false,
        };
        set((state) => ({
          notifications: [newNotification, ...state.notifications],
        }));
      },

      markNotificationRead: (notificationId) =>
        set((state) => ({
          notifications: state.notifications.map((n) =>
            n.id === notificationId ? { ...n, read: true } : n
          ),
        })),

      markAllNotificationsRead: () =>
        set((state) => ({
          notifications: state.notifications.map((n) => ({ ...n, read: true })),
        })),

      getMomentsByUser: (userId) => {
        return get().moments.filter(
          (m) => m.authorId === userId && !m.isDeleted
        );
      },

      getUnreadCount: () => {
        return get().notifications.filter((n) => !n.read).length;
      },

      // 虚拟人物自动发朋友圈
      generateMomentFromEvent: (eventContent, mood, options) => {
        const text = options?.directContent
          ? eventContent
          : generateMomentText(eventContent, mood);
        const createdAt = options?.createdAt ?? Date.now();
        const location = options?.location ?? getLocationByActivity(eventContent);

        const newMoment: Moment = {
          id: `moment-auto-${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
          authorId: "xuwenjing",
          authorName: "Janet",
          authorAvatar: "/assets/Janet头像.png",
          content: text,
          images: options?.images || [],
          location,
          createdAt,
          likes: [],
          comments: [],
          visibility: "public",
          isDeleted: false,
        };

        set((state) => ({ moments: [newMoment, ...state.moments] }));
        setTimeout(() => get().triggerFriendInteractions(newMoment.id), 1000);

        // 如果开启了 ComfyUI，并且当前这条动态还没有图，就让 Janet 在后台自己生成一张配图
        if (!options?.images?.length) {
          const comfyuiConfig = useSettingsStore.getState().getComfyUIConfig();
          if (comfyuiConfig.enabled) {
            set((state) => ({
              regeneratingMomentIds: [...new Set([...state.regeneratingMomentIds, newMoment.id])],
              failedMomentImageIds: state.failedMomentImageIds.filter((id) => id !== newMoment.id),
            }));
            void (async () => {
              try {
                const result = await generateMomentImage(
                  comfyuiConfig,
                  text // 直接传文案，让 workflows.ts 提取关键物品
                );
                if (result.success && result.imageUrl) {
                  const cachedPath = await cacheImageFromComfyUI(result.imageUrl, newMoment.id);
                  if (isLocalCachedPath(cachedPath)) {
                    set((state) => ({
                      moments: state.moments.map((moment) =>
                        moment.id === newMoment.id
                          ? { ...moment, images: [cachedPath] }
                          : moment
                      ),
                      regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== newMoment.id),
                      failedMomentImageIds: state.failedMomentImageIds.filter((id) => id !== newMoment.id),
                    }));
                  } else {
                    console.error("[SocialStore] 图片缓存失败，标记为失败:", newMoment.id);
                    set((state) => ({
                      regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== newMoment.id),
                      failedMomentImageIds: [...new Set([...state.failedMomentImageIds, newMoment.id])],
                    }));
                  }
                } else {
                  set((state) => ({
                    regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== newMoment.id),
                    failedMomentImageIds: [...new Set([...state.failedMomentImageIds, newMoment.id])],
                  }));
                }
              } catch (error) {
                console.error("[SocialStore] 自动生成朋友圈配图失败:", error);
                set((state) => ({
                  regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== newMoment.id),
                  failedMomentImageIds: [...new Set([...state.failedMomentImageIds, newMoment.id])],
                }));
              }
            })();
          }
        }
      },

      generateMomentWithImage: (eventContent, mood, imageUrl) => {
        const text = generateMomentText(eventContent, mood);
        const createdAt = Date.now();
        const location = getLocationByActivity(eventContent);

        const newMoment: Moment = {
          id: `moment-img-${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
          authorId: "xuwenjing",
          authorName: "Janet",
          authorAvatar: "/assets/Janet头像.png",
          content: text,
          images: [imageUrl],
          location,
          createdAt,
          likes: [],
          comments: [],
          visibility: "public",
          isDeleted: false,
        };

        set((state) => ({ moments: [newMoment, ...state.moments] }));
        setTimeout(() => get().triggerFriendInteractions(newMoment.id), 1000);
      },

      regenerateExistingMomentImages: async (limit = 4) => {
        const comfyuiConfig = useSettingsStore.getState().getComfyUIConfig();
        if (!comfyuiConfig.enabled) return;

        const targetMoments = get()
          .moments
          .filter((moment) =>
            !moment.isDeleted &&
            moment.authorId === "xuwenjing" &&
            moment.images.length === 0
          )
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit);

        if (targetMoments.length === 0) return;

        set((state) => ({
          regeneratingMomentIds: [
            ...new Set([...state.regeneratingMomentIds, ...targetMoments.map((moment) => moment.id)]),
          ],
          failedMomentImageIds: state.failedMomentImageIds.filter(
            (id) => !targetMoments.some((moment) => moment.id === id)
          ),
        }));

        for (const moment of targetMoments) {
          try {
            const result = await generateMomentImage(
              comfyuiConfig,
              buildMomentImagePrompt(moment.content, moment.location)
            );
            if (result.success && result.imageUrl) {
              const cachedPath = await cacheImageFromComfyUI(result.imageUrl, moment.id);
              if (isLocalCachedPath(cachedPath)) {
                set((state) => ({
                  moments: state.moments.map((item) =>
                    item.id === moment.id ? { ...item, images: [cachedPath] } : item
                  ),
                  regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== moment.id),
                  failedMomentImageIds: state.failedMomentImageIds.filter((id) => id !== moment.id),
                }));
              } else {
                console.error("[SocialStore] 旧图片缓存失败，标记为失败:", moment.id);
                set((state) => ({
                  regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== moment.id),
                  failedMomentImageIds: [...new Set([...state.failedMomentImageIds, moment.id])],
                }));
              }
            } else {
              set((state) => ({
                regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== moment.id),
                failedMomentImageIds: [...new Set([...state.failedMomentImageIds, moment.id])],
              }));
            }
          } catch (error) {
            console.error(`[SocialStore] 重新生成旧朋友圈图片失败: ${moment.id}`, error);
            set((state) => ({
              regeneratingMomentIds: state.regeneratingMomentIds.filter((id) => id !== moment.id),
              failedMomentImageIds: [...new Set([...state.failedMomentImageIds, moment.id])],
            }));
          }
        }
      },

      tryAutoReply: (momentId, _commentContent) => {
        const moment = get().moments.find((m) => m.id === momentId);
        if (!moment || moment.authorId !== "xuwenjing") return;

        const janetAlreadyReplied = moment.comments.some((c) => c.authorId === "xuwenjing" && c.id !== moment.comments[0]?.id);
        if (janetAlreadyReplied) return;

        const lastComment = moment.comments[moment.comments.length - 1];
        if (!lastComment) return;

        const friend = FRIEND_PROFILES.find((f) => f.id === lastComment.authorId);
        const replyProbability = friend ? 0.8 : 0.7;
        if (Math.random() > replyProbability) return;

        const content = pickJanetReplyForMoment(moment, lastComment, friend);

        const delay = 1000 + Math.random() * 3000;
        setTimeout(() => {
          const currentMoment = get().moments.find((m) => m.id === momentId);
          if (!currentMoment) return;
          const janetReplied = currentMoment.comments.some((c) => c.authorId === "xuwenjing");
          if (janetReplied) return;

          const newComment: Comment = {
            id: `c-${Date.now()}`,
            authorId: "xuwenjing",
            authorName: "Janet",
            authorAvatar: "/assets/Janet头像.png",
            content,
            createdAt: Date.now(),
          };
          set((state) => ({
            moments: state.moments.map((m) =>
              m.id === momentId
                ? { ...m, comments: [...m.comments, newComment] }
                : m
            ),
          }));
          get().addNotification({
            type: "comment",
            fromUserId: "xuwenjing",
            fromUserName: "Janet",
            momentId,
            content,
          });
        }, delay);
      },

      triggerFriendInteractions: (momentId) => {
        FRIEND_PROFILES.forEach((friend) => {
          const likeDelay = 2000 + Math.random() * 8000;
          const commentDelay = 5000 + Math.random() * 15000;

          if (Math.random() < friend.likeProbability) {
            setTimeout(() => {
              const moment = get().moments.find((m) => m.id === momentId);
              if (!moment || moment.isDeleted) return;
              if (!moment.likes.includes(friend.id)) {
                get().likeMoment(momentId, friend.id);
              }
            }, likeDelay);
          }

          if (Math.random() < friend.commentProbability) {
            setTimeout(() => {
              const moment = get().moments.find((m) => m.id === momentId);
              if (!moment || moment.isDeleted) return;

              const alreadyCommented = moment.comments.some((c) => c.authorId === friend.id);
              if (alreadyCommented) return;

              const content = pickFriendCommentForMoment(friend, moment);
              const newComment: Comment = {
                id: `c-${Date.now()}-${friend.id}`,
                authorId: friend.id,
                authorName: friend.name,
                authorAvatar: friend.avatar,
                content,
                createdAt: Date.now(),
              };
              set((state) => ({
                moments: state.moments.map((m) =>
                  m.id === momentId
                    ? { ...m, comments: [...m.comments, newComment] }
                    : m
                ),
              }));

              setTimeout(() => {
                get().tryAutoReply(momentId, content);
              }, 2000 + Math.random() * 3000);
            }, commentDelay);
          }
        });
      },
    }),
    {
      name: "janet-social",
      version: 5,
      partialize: (state) => ({
        moments: state.moments,
        notifications: state.notifications,
        myUserId: state.myUserId,
      }),
      migrate: (persistedState: unknown) => {
        const state = persistedState as SocialState;
        const validFriendIds = new Set(["suran", "linxiaoxia", "zhangyuwei", "chenyinong"]);
        // 旧版本错误生成的用户口吻评论内容列表（来自朋友replyPool的错误数据）
        const oldUserComments = new Set([
          "意浓你也超棒的！",
          "好呀！下次来我家一起画～",
          "当然可以！我给你画年糕Q版，印帆布袋上一定超可爱",
          "哈哈你太可爱了",
          "来！一起宅～❤️",
          "漫展我来啦！这次我负责化妆！",
          "给我看看你的人设图！不许藏起来！",
          "你cos的安妮亚才绝了好吗！",
          "提拉米苏！！我马上到！！",
          "绘本初稿通过了？！太棒了意浓！！",
          "苏然最懂我～",
          "好！下次去找你喝茶，想喝你泡的正山小种",
          "嗯嗯，我会注意的",
          "哈哈被你看出来了",
          "谢谢你一直陪着我❤️",
          "重也很好，他说谢谢你关心～",
          "你也要好好的呀",
          "墨墨最近乖不乖？想它了",
          "冥想音频我听了，很舒服，谢谢你",
          "那本书一定要借我看！",
          "哈哈晓夏你最热情了😂",
          "好呀好呀这周末见！",
          "来！我教你～",
          "晓夏你太可爱了",
          "等你来约！❤️",
          "重对我很好啦，你别打主意～",
          "什么香水？给我闻闻！",
          "布丁又闯祸了哈哈哈，跟年糕有得一拼",
          "东京的袜子我要！什么颜色的？",
          "今晚练舞！我马上到！",
          "收到予薇大人的指示😂",
          "好！我来选地方～那家日式甜品店叫什么？",
          "谢谢予薇关心～",
          "哈哈你说的对，年糕确实需要风险管理",
          "嗯嗯，我会的",
          "下次出差带我一起呀",
          "社长最近胖了没？想它了",
          "硬拉新纪录！予薇你也太强了吧",
          "那本设计杂志帮我带一本！",
          "四个小时的会...辛苦了",
        ]);
        if (state.moments) {
          state.moments = state.moments.map((moment) => ({
            ...moment,
            images: moment.images.filter((img) => !isComfyUITempUrl(img)),
            likes: moment.likes.filter((likeId) => validFriendIds.has(likeId) || likeId === "boss"),
            comments: moment.comments.filter((comment) => {
              // 过滤掉已删除的朋友ID
              if (["siqi", "xiaowen", "jingjing"].includes(comment.authorId)) return false;
              // 过滤掉朋友发的、内容以"重"开头的旧数据
              if (validFriendIds.has(comment.authorId) && comment.content.startsWith("重")) return false;
              // 过滤掉旧版本错误生成的用户口吻评论（无论authorId是什么）
              if (oldUserComments.has(comment.content)) return false;
              return true;
            }),
          }));
        }
        return state;
      },
    }
  )
);
