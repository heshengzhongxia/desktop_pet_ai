# 虚拟桌宠一键生成器

## 目标

做一个 Electron 桌面应用，让用户**一键生成自己的 AI 桌宠**：

1. 用户导入角色的动作图片（idle、walk、happy、angry、sleep 等）
2. 配置 LLM API（OpenAI 兼容 / DeepSeek）+ 人设 + 行为触发条件
3. 桌宠运行时：透明置顶窗口，实时监测活跃窗口标题 → LLM 推理 → 切换动作动画 + 弹出吐槽气泡

## 技术栈

- **Electron**（透明无边框窗口 + alwaysOnTop + focusable:false）
- `active-win@8` — 获取当前活跃窗口标题
- LLM 调用：renderer 里直接 `fetch()` 调 OpenAI 兼容 API（默认 DeepSeek）
- 配置持久化：JSON 文件存在 `app.getPath('userData')`

## 文件结构

```
├── package.json
├── main.js               # Electron 主进程：窗口管理 + IPC
├── preload.js            # contextBridge：暴露 IPC 方法给 renderer
├── config.html           # 配置页面（内嵌 CSS + JS）：LLM + 人设 + 行为触发 + 气泡颜色 + 动作图片
├── pet.html              # 桌宠窗口（透明）：动画 + LLM 轮询 + 气泡 + 右键菜单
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
  │                                标题变了 → 立即调 LLM
  │                                标题没变 → 每 4s 调一次 LLM
  │                                LLM → { action, text }
  │                                setAction(action) → CSS 动画（不回退 idle）
  │                                showBubble(text) → 气泡弹出
```

## 关键实现细节

### 桌宠窗口（pet.html）
- `BrowserWindow`: `frame:false, transparent:true, alwaysOnTop:true, focusable:false, skipTaskbar:true`, 420×420
- 图片固定尺寸 200×260，`object-fit: contain`，切换动作大小不变
- 右键菜单：设置（打开 config 窗口）、退出
- CSS 动画预设：idle（浮动）、walk（摇摆）、happy（弹跳）、angry（抖动）、sleep（呼吸）、surprised（跳跃）、thinking（浮动慢板）
- 动作由 LLM 决定，**不自动回退 idle**
- 气泡 6 秒自动消失，点击可关闭
- 气泡颜色可自定义（CSS 变量 `--bubble-color`），纯色背景 + 三角箭头
- 左上角调试面板显示最近 5 条状态

### LLM 轮询逻辑
- 每 0.2s 检查活跃窗口标题
- 标题变化 → 立即调 LLM（清掉旧的 4s 定时器，重新计时）
- 同窗口稳定 → 每 4 秒调一次 LLM
- 过滤自身窗口标题（"桌宠"）避免自循环
- HTTP 非 200 / 非 JSON / 解析失败都有调试提示

### LLM prompt 结构
- 有行为触发条件时：列出每个动作的触发规则，LLM 按规则匹配
- 无行为触发条件时：只列动作名，LLM 根据窗口内容自行判断
- System: 人设 + 动作指南
- User: "当前活跃窗口: {title}"
- 期望输出: `{"action": "idle|walk|...", "text": "吐槽内容"}`
- 对非 JSON 输出做了容错（正则提取 `{...}`）

### 配置文件（config.json）结构
```json
{
  "llmEndpoint": "https://api.deepseek.com/v1/chat/completions",
  "llmKey": "sk-...",
  "model": "deepseek-chat",
  "persona": "你是一只傲娇的猫娘...",
  "actionTriggers": {
    "idle": "用户没有操作时",
    "happy": "用户打开了游戏或有趣内容"
  },
  "interval": 20,
  "bubbleColor": "#ff6b9d",
  "actions": {
    "idle": "data:image/png;base64,...",
    "walk": "data:image/png;base64,..."
  }
}
```

### 配置页（config.html）结构
- 🔗 LLM 设置：API 地址、Key、模型
- 🎭 人设：角色设定 + 气泡间隔 + 气泡颜色选择器
- 🎬 行为触发：自动根据导入的动作名生成输入框，填触发条件
- 🖼️ 动作图片：导入/预览/删除，默认动作名 idle/walk/happy/angry/sleep

## 当前状态

### ✅ 已完成
- 桌宠轮询：0.2s 窗口监测 + 窗口变化即时 LLM + 同窗口 4s 定时 LLM
- 动作不自动回退 idle，完全由 LLM 控制
- 气泡：纯色自定义颜色、三角箭头、弹出动画、z-index 正确显示
- 人设和行为触发分离，行为触发支持空配置（LLM 自行判断）
- 默认 API 改为 DeepSeek（`deepseek-chat`）
- 抠图功能已移除（`@imgly/background-removal` CDN 不可达）
- 启动脚本 `启动桌宠.bat`
- 调试面板始终可见

### 已删功能
- `@imgly/background-removal` 抠图 — CDN 不可达，依赖已从 package.json 移除

### ⚠️ 关键：ELECTRON_RUN_AS_NODE
此环境的父进程设置了 `ELECTRON_RUN_AS_NODE=1`，会导致 Electron 以纯 Node.js 模式运行。

### 启动命令
```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
# 或双击 启动桌宠.bat
```

## 待办

1. **测试完整流程**：导入图片 → 配置 LLM → 启动桌宠 → 验证窗口切换动作响应 → 验证气泡
2. **已知限制**：`active-win` 抓窗口标题在某些 UWP 应用上可能返回空
3. **可选增强**：GIF/WebM 动画支持、多宠物、好感度系统、窗口标题变化时显示过渡动画

## ponytail: full

最少文件、最少依赖、最短 diff。5 个文件搞定一切。
