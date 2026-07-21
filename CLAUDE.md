# 虚拟桌宠一键生成器

## 目标

做一个 Electron 桌面应用，让用户**一键生成自己的 AI 桌宠**：

1. 用户导入角色的动作图片（idle、walk、happy、angry、sleep 等）
2. 配置 LLM API（OpenAI 兼容 / DeepSeek）+ 人设 + 行为触发条件
3. 桌宠运行时：透明置顶窗口，实时监测活跃窗口标题 → LLM 推理 → 切换动作动画 + 弹出吐槽气泡
4. 左键点击桌宠 → 弹出玻璃态聊天窗口，自由对话 + 持久化历史

## 技术栈

- **Electron 34**（透明无边框窗口 + alwaysOnTop + focusable:false）
- `active-win@8` — 获取当前活跃窗口标题
- LLM 调用：renderer 里直接 `fetch()` 调 OpenAI 兼容 API（默认 DeepSeek）
- 配置持久化：JSON 文件存在 `app.getPath('userData')`

## 文件结构

```
├── package.json
├── main.js               # Electron 主进程：窗口管理 + IPC（含聊天窗跟随）
├── preload.js            # contextBridge：暴露 IPC 方法给 renderer
├── config.html           # 配置页面（内嵌 CSS + JS）：LLM + 人设 + 行为触发 + 动作图片 + 持久化开关
├── pet.html              # 桌宠窗口（透明）：动画 + LLM 轮询 + 气泡 + 右键菜单 + 点击开聊天
├── chat.html             # 聊天窗口：玻璃态 UI + LLM 对话 + 历史记录管理
└── 启动桌宠.bat          # 一键启动脚本
```

## 核心流程

```
config.html                          pet.html
  │                                     │
  ├─ 导入图片 → 保存到 assets/          │
  ├─ 配置 LLM + 人设 + 行为触发 + 间隔  │
  ├─ 点击"启动桌宠" ──IPC──→ main.js ──→ 创建透明窗口，加载 pet.html
  │                                     │
  │                              每 0.2s 监测窗口标题:
  │                                标题变了 → 立即调 LLM（abort 上一个请求）
  │                                标题没变 → 每 interval 秒调一次 LLM
  │                                LLM → { action, text }
  │                                setAction(action) → CSS 动画（不回退 idle）
  │                                showBubble(text) → 气泡弹出
  │                                左键点击 → 弹出聊天窗
```

## 关键实现细节

### 桌宠窗口（pet.html）
- `BrowserWindow`: `frame:false, transparent:true, alwaysOnTop:true, focusable:false, skipTaskbar:true`, **130×210**
- 图片尺寸 100×130，`object-fit: contain`
- 右键菜单：设置（打开 config 窗口）、退出（通过原生 Menu IPC）
- CSS 动画预设：idle（浮动）、walk（摇摆）、happy（弹跳）、angry（抖动）、sleep（呼吸）、surprised（跳跃）、thinking（浮动慢板）
- 动作由 LLM 决定，**不自动回退 idle**
- 气泡 6 秒自动消失，点击可关闭
- 气泡 `max-width: 130px`，横向最多 8 个中文字，超出自动换行
- 气泡颜色可自定义（CSS 变量 `--bubble-color`），纯色背景 + 三角箭头
- 左上角调试面板显示最近 5 条状态

### 拖拽与点击（重要！）
- **拖拽**：纯 OS 原生拖拽，`-webkit-app-region: drag` 仅设置在 dragBar 上
  - `#dragBar` — 绝对定位顶部 50px 高全宽，`-webkit-app-region: drag`（红色半透明调试背景 `rgba(255,0,0,0.15)`，确认拖拽稳定后改透明）
  - `#container` — 无 `-webkit-app-region`（不参与拖拽）
  - **不用 JS 拖拽**：JS pointer + rAF + IPC 方案会导致异步 IPC 堆积、chatWindow 双重移动、与 OS 拖拽冲突，造成窗口异常放大/抖动
- **点击开聊天**：`#petArea` 设为 `-webkit-app-region: no-drag`，直接监听 `click` 事件
  - petArea 包围 petImg，点击宠物身上任意位置触发
- **聊天窗跟随**：main.js 中 `petWindow.on('move')` → 绝对定位 `chatX = petX + petWidth + 12`
  - 无状态，无 delta 累积，幂等——永不漂移
  - chatWindow `resizable: false`（frameless 透明窗口开启 resize 会触发 Windows 合成器异常）
  - 聊天窗始终在桌宠右侧 12px，不做屏幕边缘翻转
- **关键教训**：`-webkit-app-region: drag` 元素上 `click`/`dblclick`/`pointer` 事件均不触发。拖拽和点击必须在不同元素上分离（dragBar vs petArea）。绝不能混用 OS 原生拖拽和 JS pointer 拖拽。
- **`<img>` 标签必须加 `draggable="false"`**，否则浏览器默认的 HTML5 图片拖拽会启动

### LLM 轮询逻辑
- 每 0.2s 检查活跃窗口标题
- 标题变化 → 立即调 LLM（清掉旧定时器，AbortController abort 上一个未完成的请求）
- 同窗口稳定 → 每 `config.interval` 秒调一次 LLM（interval 默认 20s，最小 3s）
- 过滤自身窗口标题（"桌宠"）避免自循环
- HTTP 非 200 / 非 JSON / 解析失败都有调试提示
- AbortError 静默忽略（不打印到调试面板）

### 聊天窗口（chat.html）
- 320×440 玻璃态（`backdrop-filter: blur(28px)`），圆角 16px
- CSS 三级尺寸锁：`html,body` + `#app` 均设 `width/height: 320/440px` + `max/min` + `overflow: hidden`
- 用户消息右侧粉色气泡，宠物消息左侧半透明气泡
- 打字指示器（三个跳动圆点）
- 发送时带最近 20 条历史消息作为 LLM 上下文
- `chatPersist` 配置项控制持久化：关闭后不存也不读旧历史
- 聊天窗关闭再开，历史重新从文件加载
- 聊天窗始终在桌宠右侧 12px

### LLM prompt 结构
- 有行为触发条件时：列出每个动作的触发规则，LLM 按规则匹配
- 无行为触发条件时：只列动作名，LLM 根据窗口内容自行判断
- System: 人设 + 动作指南
- User: "当前活跃窗口: {title}"
- 期望输出: `{"action": "idle|walk|...", "text": "吐槽内容"}`（30 字以内）
- 对非 JSON 输出做了容错（正则提取 `{...}`）

### 配置文件（config.json）结构
```json
{
  "llmEndpoint": "https://api.deepseek.com/v1/chat/completions",
  "llmKey": "sk-...",
  "model": "deepseek-chat",
  "persona": "你是一只傲娇的猫娘...",
  "actionTriggers": { "idle": "...", "happy": "..." },
  "interval": 20,
  "bubbleColor": "#ff6b9d",
  "chatPersist": true,
  "actions": { "idle": "data:image/png;base64,...", "walk": "..." }
}
```

### 配置页（config.html）结构
- 🔗 LLM 设置：API 地址、Key、模型
- 🎭 人设：角色设定 + LLM 轮询间隔（3-300s）+ 气泡颜色选择器 + 聊天记录持久化开关
- 🎬 行为触发：自动根据导入的动作名生成输入框，填触发条件
- 🖼️ 动作图片：导入/预览/删除，默认动作名 idle/walk/happy/angry/sleep
- **saveCfg 带 300ms debounce**：输入事件用 `saveCfgDebounced`，直接调用（新增动作、启动桌宠）用原始 `saveCfg`

## 当前状态

### ✅ 已完成
- 桌宠轮询：0.2s 窗口监测 + 窗口变化即时 LLM + 同窗口按 interval 定时 LLM
- LLM 请求 AbortController 防竞态
- 动作不自动回退 idle，完全由 LLM 控制
- 气泡：纯色自定义颜色、三角箭头、弹出动画，max-width 130px（8 个中文字）
- 人设和行为触发分离，行为触发支持空配置
- 聊天窗口：玻璃态 UI、对话历史、持久化开关、CSS 尺寸锁定
- 聊天窗绝对定位跟随桌宠（`chatX = petX + petWidth + 12`），无漂移
- 拖拽与点击分离：dragBar（OS 原生 drag）+ petArea（no-drag → click）
- 右键菜单改为原生 IPC Menu
- 配置保存 300ms debounce，不每次按键写磁盘
- 聊天记录持久化开关关闭后也不加载旧历史
- 桌宠窗口 130×210（已修正）
- 默认 API 改为 DeepSeek（`deepseek-chat`）
- 抠图功能已移除（`@imgly/background-removal` CDN 不可达）
- 启动脚本 `启动桌宠.bat`
- 调试面板始终可见

### 🔴 待解决
- `active-win` 抓窗口标题在某些 UWP 应用上可能返回空
- dragBar 红色调试背景待确认拖拽可用后改为透明

### ⚠️ 关键：ELECTRON_RUN_AS_NODE
此环境的父进程设置了 `ELECTRON_RUN_AS_NODE=1`，会导致 Electron 以纯 Node.js 模式运行。

### 启动命令
```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
# 或双击 启动桌宠.bat
```

## ponytail: full

最少文件、最少依赖、最短 diff。6 个文件搞定一切。

---

## 🚨 拖拽调试 Postmortem（不要再犯）

以下是在拖拽功能调试中犯过的全部错误，每个都导致了程序异常（卡死/放大/漂移）。

### 错误 1：混用 OS 原生拖拽和 JS pointer 拖拽

**做了什么**：`#container` 用 `-webkit-app-region: drag`（OS 原生），同时 `#dragBar` 用 JS pointerdown/pointermove + IPC（JS 拖拽）。

**后果**：OS 和 JS 两个拖拽系统同时抢窗口位置 → 窗口异常抖动、放大。

**教训**：**二选一，绝不能混用**。`-webkit-app-region: drag` 由 Chromium compositor 在 OS 层处理 `WM_NCHITTEST`，JS pointer 事件通过 IPC → `setPosition` 在应用层移动窗口。两条路径同时激活 = 窗口在两个位置源之间振荡。

**正确做法**：只用 `-webkit-app-region: drag` 在 dragBar 上，container 不加 drag。

### 错误 2：在两个地方重复移动 chatWindow

**做了什么**：`moveWindow` IPC handler 调用 `chatWindow.setPosition()`，同时 `petWindow.on('move')` 事件也调用 `chatWindow.setPosition()`。

**调用链**：
```
moveWindow(dx) IPC
  → petWindow.setPosition(x+dx)       ← 触发 'move' 事件
    → 'move' 事件: chatWindow 移 dx    ← 第 1 次
  → chatWindow.setPosition(cx+dx)     ← 第 2 次！
```

**后果**：chatWindow 以 **2× 速度**漂移远离桌宠，看起来像"放大/飞走"。

**教训**：一个副作用只在一个地方处理。`petWindow.setPosition()` 会同步触发 `move` 事件——所有跟随逻辑只放 `move` 事件里，`moveWindow` IPC handler 只移动 pet。

**正确做法**：`moveWindow` IPC 只调 `petWindow.setPosition()`；chatWindow 跟随完全由 `move` 事件 handler 处理。

### 错误 3：在主进程使用 `requestAnimationFrame`

**做了什么**：在 `main.js`（Electron 主进程 = Node.js）中使用了 `requestAnimationFrame`。

**后果**：`ReferenceError: requestAnimationFrame is not defined` → 主进程崩溃/卡死。

**教训**：**`requestAnimationFrame` 只存在于浏览器/renderer 进程**。主进程是纯 Node.js，只能用：
- `setImmediate(cb)` — 下一个 event loop tick
- `process.nextTick(cb)` — 当前操作完成后立即执行（比 setImmediate 更早）
- `setTimeout(cb, 0)` — 最小延迟约 1-4ms

**正确做法**：主进程用 `setImmediate` 做批量 flush。

### 错误 4：frameless 透明窗口开启 `resizable: true`

**做了什么**：chatWindow 配置为 `frame: false, transparent: true, resizable: true`。

**后果**：Windows 对透明无边框窗口保留隐式 resize 处理。拖拽时频繁 `setPosition` 调用触发 Windows 合成器异常，窗口出现拉伸/放大伪影。

**教训**：frameless + transparent 的 overlay 窗口一律 `resizable: false`。

### 错误 5（根因）：delta 累积式跟随，非幂等

**做了什么**：chatWindow 跟随用 `dx = petX - lastPetX` + `chatWindow.setPosition(chatX + dx)`。

**为什么这是错的**：这是有状态、非幂等的设计。设 pet 从 200 移到 210（dx=10），chat 从 342 移到 352。如果 move 事件漏掉一次（dx=5 被跳过），chat 就永久偏移。更关键的是——任何代码路径意外多调一次 `setPosition`（比如 setImmediate 回调被重复触发、move 事件在 setImmediate 前又更新了 lastPetX），chat 就会多移一份 delta。这个设计对时序极其敏感，4 次"修复"都是治标不治本。

**正确做法**：**绝对定位**。`chatX = petX + petWidth + gap`。无状态，无 delta，幂等——无论 move 事件触发多少次、漏掉多少次、乱序多少次，chat 始终在 pet 右侧 12px。从架构上消除漂移的可能性。

```javascript
// 错：有状态 delta（会漂移）
let lastX = 200;
petWindow.on('move', () => {
  const dx = petWindow.getPosition()[0] - lastX;
  lastX = petWindow.getPosition()[0];
  chatWindow.setPosition(chatWindow.getPosition()[0] + dx, ...);
});

// 对：无状态绝对（永不漂移）
petWindow.on('move', () => {
  const [px, py] = petWindow.getPosition();
  chatWindow.setPosition(px + petWidth + gap, py);
});
```

### 底线规则

| 规则 | 说明 |
|------|------|
| 拖拽只用一种机制 | OS 原生 OR JS pointer，不混用 |
| 跟随用绝对定位 | `chatX = petX + offset`，不用 delta 累积 |
| 主进程 ≠ 浏览器 | 主进程没有 rAF、没有 DOM、没有 window 对象 |
| frameless + transparent = no resize | 透明无边框窗口永远 `resizable: false` |
