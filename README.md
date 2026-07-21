# 🐾 虚拟桌宠一键生成器

> AI 桌面宠物一键生成工具 —— 导入角色图片，接入 LLM，让你的桌宠感知屏幕场景并实时吐槽。

## 功能

- 🖼️ **导入动作图片** — 支持 idle / walk / happy / angry / sleep 等任意动作
- 🤖 **LLM 驱动** — 接入 OpenAI 兼容 API（DeepSeek / OpenAI / 任意兼容接口）
- 👁️ **屏幕感知** — 实时监测活跃窗口标题，LLM 推理场景 → 切换动作 + 弹出吐槽气泡
- 💬 **玻璃态聊天窗** — 点击桌宠弹出聊天窗口，自由对话，持久化历史
- 🎨 **可定制** — 人设、行为触发条件、气泡颜色、轮询间隔全可配

## 技术栈

| 层 | 技术 |
|---|---|
| 框架 | Electron 34 |
| 窗口监测 | active-win |
| LLM | OpenAI 兼容 API（fetch 直调） |
| 配置持久化 | JSON（`app.getPath('userData')`） |

## 快速开始

### 1. 安装依赖

```bash
cd "虚拟桌宠一键生成器"
npm install
```

### 2. 启动

```bash
# 方式一：双击
启动桌宠.bat

# 方式二：命令行
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
```

> ⚠️ 如果父进程设置了 `ELECTRON_RUN_AS_NODE=1`，必须用 `env -u` 清除该变量，否则 Electron 会以纯 Node.js 模式运行。

### 3. 配置

1. 打开配置窗口（启动后自动弹出）
2. 填写 LLM API 地址、Key、模型（默认 DeepSeek）
3. 编写角色人设
4. 导入动作图片（idle / walk / happy / angry / sleep …）
5. （可选）为每个动作设置行为触发条件
6. 点击 **🚀 启动桌宠**

## 文件结构

```
├── package.json
├── main.js               # Electron 主进程：窗口管理 + IPC
├── preload.js            # contextBridge：安全暴露 IPC 给 renderer
├── config.html           # 配置页面：LLM + 人设 + 行为触发 + 动作图片
├── pet.html              # 桌宠窗口：动画 + LLM 轮询 + 气泡 + 右键菜单
├── chat.html             # 聊天窗口：玻璃态 UI + LLM 对话 + 历史管理
├── 启动桌宠.bat           # 一键启动脚本
└── README.md
```

## 核心流程

```
config.html                          pet.html
  │                                     │
  ├─ 导入图片                            │
  ├─ 配置 LLM + 人设 + 行为触发          │
  ├─ 点击"启动桌宠" ──IPC──→ main.js ──→ 创建透明窗口，加载 pet.html
  │                                     │
  │                              每 0.2s 监测窗口标题:
  │                                标题变了 → 立即调 LLM
  │                                标题没变 → 每 interval 秒调一次
  │                                LLM → { action, text }
  │                                → 切换动作动画 + 弹出气泡
  │                                → 气泡内容同步到聊天窗
  │                                左键点击 → 弹出聊天窗
```

## 动作动画

| 动作 | CSS 动画 | 说明 |
|------|---------|------|
| idle | 浮动 | 默认待机 |
| walk | 摇摆 | 左右晃动 |
| happy | 弹跳 | 高兴跳跃 |
| angry | 抖动 | 生气发抖 |
| sleep | 呼吸 | 缓慢缩放 |
| surprised | 跳跃 | 惊讶跳起 |
| thinking | 浮动慢板 | 思考中 |

## 拖拽与交互

- **拖拽**：OS 原生拖拽（`-webkit-app-region: drag`），拖拽条在桌宠顶部
- **点击**：点击桌宠身体 → 弹出玻璃态聊天窗
- **右键**：设置 / 退出菜单
- **聊天窗**：始终跟随在桌宠右侧 12px

## License

MIT
