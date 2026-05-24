你不需要写代码，需要的是**用图片工具制作角色的动作帧 PNG**。我帮你梳理一下：

---

## 你现在有什么

已有的静态立绘在 [public/assets/pet/default/](file:///f:/janet/janet/public/assets/pet/default/) 里：

```
janet-idle.png     ← 站立
janet-happy.png    ← 开心
janet-sleepy.png   ← 困倦
janet-work.png     ← 工作
janet-feed.png     ← 吃饭
```

---

## 你要做什么

基于 `janet-idle.png`（站立态），在画图工具里做出以下 3 套 × 3 帧 = **9 张** PNG，放到同一个目录：

### 1. 眨眼（3 帧）
| 帧 | 文件名 | 画面描述 |
|----|--------|----------|
| 第1帧 | `janet-blink-1.png` | 眼睛半闭（上眼皮下垂到一半） |
| 第2帧 | `janet-blink-2.png` | 眼睛全闭 |
| 第3帧 | `janet-blink-3.png` | 眼睛半闭（回程，同第1帧或镜像） |

### 2. 伸懒腰（3 帧）
| 帧 | 文件名 | 画面描述 |
|----|--------|----------|
| 第1帧 | `janet-stretch-1.png` | 双手举过头顶，身体微微后仰 |
| 第2帧 | `janet-stretch-2.png` | 伸展到最高点，手臂完全伸直 |
| 第3帧 | `janet-stretch-3.png` | 放松回落，手臂放下 |

### 3. 转头（3 帧）
| 帧 | 文件名 | 画面描述 |
|----|--------|----------|
| 第1帧 | `janet-look-1.png` | 头微微偏向一侧 |
| 第2帧 | `janet-look-2.png` | 头完全转向一侧看 |
| 第3帧 | `janet-look-3.png` | 头转回来，回到正面 |

**最终目录结构**：
```
public/assets/pet/default/
├── janet-idle.png          ← 已有
├── janet-happy.png         ← 已有
├── janet-sleepy.png        ← 已有
├── janet-work.png          ← 已有
├── janet-feed.png          ← 已有
├── janet-blink-1.png       ← 新做
├── janet-blink-2.png       ← 新做
├── janet-blink-3.png       ← 新做
├── janet-stretch-1.png     ← 新做
├── janet-stretch-2.png     ← 新做
├── janet-stretch-3.png     ← 新做
├── janet-look-1.png        ← 新做
├── janet-look-2.png        ← 新做
└── janet-look-3.png        ← 新做
```

---

## 用什么工具做？

| 工具 | 适合场景 | 怎么操作 |
|------|----------|----------|
| **Photoshop** | 你有 PS 经验 | 打开 idle 图，用液化/变形工具微调五官和肢体，每帧另存为 |
| **Krita**（免费） | 想画逐帧动画 | 新建文件，画 3 个图层对应 3 帧，分别导出 PNG |
| **Aseprite**（像素风） | 角色是像素风 | 导入参考图，逐帧绘制，一键导出序列帧 |
| **AI 生图工具** | 没有绘画能力 | 用 idle 图作为参考图，prompt 描述「same character, eyes closed / stretching arms up / looking to the left」，生成后去底保存 |
| **Live2D / Spine** | 想做骨骼动画 | 这个需要重建整个渲染管线，不推荐 |

> 最省力的方案：用 **AI 图生图**（如 Stable Diffusion 的 img2img + ControlNet），拿 `janet-idle.png` 当底图，分别生成「闭眼」「举手伸懒腰」「转头」的变体，然后去底导出 PNG。

---

## 关键要点

- **画布尺寸保持一致**：所有帧和现有 idle.png 宽高一样大
- **角色位置对齐**：每帧里角色在画布上的位置不变，这样切换时才不会"跳"
- **透明底**：PNG 必须保留透明通道
- **文件名严格匹配**：代码里写死了文件名，必须一模一样

放进去之后，系统**自动生效**——有图片就播真实帧动画，没图片就回退 CSS 变形。你可以一帧帧放进去测试效果。