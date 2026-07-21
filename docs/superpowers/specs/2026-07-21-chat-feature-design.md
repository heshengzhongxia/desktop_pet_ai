# 桌宠对话功能 — 设计文档

**日期**：2026-07-21
**状态**：待实现

## 需求

左键单击桌宠 → 在 pet 窗口旁边弹出一个独立的透明无边框聊天小窗口，用户可以和桌宠自由对话（LLM 实时回复），并查看历史聊天记录。右键保持现有菜单。

聊天记录持久化由用户在配置页选择（开关）。

## 架构

```
pet.html (左键点击)
    │
    ▼ IPC 'open-chat'
main.js
    │ 获取 pet 窗口位置 → 在旁边创建 chatWindow
    │ 加载 chat.html，注入 config
    ▼
chat.html
    │ 独立 renderer 进程
    │ fetch() → LLM API（对话）
    │ IPC → 加载/保存/清空聊天记录
    ▼
config.html
    │ 新增开关：「持久化聊天记录」
    ▼
userData/
    ├── config.json        ← 新增 chatPersist: true/false
    └── chat-history.json  ← 聊天记录
```

### 文件变更

| 文件 | 改动 |
|------|------|
| `chat.html` | **新增** — 聊天窗口 UI + LLM 对话逻辑 |
| `main.js` | 新增 `createChatWindow()` + 5 个 IPC handler |
| `preload.js` | 新增 5 个暴露方法 |
| `pet.html` | 左键点击改为 `openChat()` |
| `config.html` | 新增持久化开关 |

## 聊天窗口 UI

```
┌─────────────────────────┐
│  🐱 桌宠对话            │  ← 顶部标题栏（-webkit-app-region: drag 可拖拽移动）
│                    ✕   │  ← 关闭按钮
├─────────────────────────┤
│                         │
│  💬 嘿，又在写代码？    │  ← 消息列表（overflow-y: auto）
│  👤 帮我看看这个 bug    │    用户消息右对齐，宠物消息左对齐
│  💬 你自己不会 debug 吗 │    每条消息带时间戳
│                         │
├─────────────────────────┤
│ [输入框.........] [发送] │  ← 底部输入区
│  🗑️ 清空记录           │  ← 清空按钮
└─────────────────────────┘
```

- 窗口尺寸：300×400
- 透明无边框：`frame: false, transparent: true, alwaysOnTop: true`
- `focusable: true`（需要输入文字）
- 定位在 pet 窗口右侧（`petWindow.getBounds()` + offset）
- 关闭 chat 窗口不清空聊天记录，下次打开继续显示
- 标题栏 `-webkit-app-region: drag` 可拖拽

## 数据流

```
pet.html 左键点击
  → IPC 'open-chat'
  → main.js: 创建 chatWindow，定位在 pet 旁边，close 时 chatWindow=null

chat.html 加载
  → IPC 'load-chat-history'  ← main.js 读 chat-history.json
  → IPC 'get-chat-config'    ← 返回 { persona, llmEndpoint, llmKey, model, chatPersist }
  → 渲染历史消息

用户发送消息
  → 1. 立即追加到本地消息列表（乐观更新 UI）
  → 2. fetch() LLM API（和 pet.html 的 doLLMCall 同模式）
  → 3. 追加 LLM 回复到消息列表
  → 4. 如果 chatPersist=true → IPC 'save-chat-history' → main.js 写 chat-history.json

清空记录
  → IPC 'clear-chat-history' → main.js 删除 chat-history.json
  → 本地消息列表清空
```

## IPC 接口

### pet.html 触发

| Handle | 方向 | 用途 |
|--------|------|------|
| `open-chat` | renderer → main | 创建 chat 窗口 |

### chat.html 使用

| Handle | 方向 | 用途 |
|--------|------|------|
| `get-chat-config` | renderer → main | 返回 LLM 配置 + persona + chatPersist |
| `load-chat-history` | renderer → main | 读取 chat-history.json |
| `save-chat-history` | renderer → main | 写入 chat-history.json |
| `clear-chat-history` | renderer → main | 删除 chat-history.json |

### preload.js 新增

```js
openChat: () => ipcRenderer.invoke('open-chat'),
getChatConfig: () => ipcRenderer.invoke('get-chat-config'),
loadChatHistory: () => ipcRenderer.invoke('load-chat-history'),
saveChatHistory: (msgs) => ipcRenderer.invoke('save-chat-history', msgs),
clearChatHistory: () => ipcRenderer.invoke('clear-chat-history'),
```

## 存储格式

### config.json 新增字段

```json
{
  "chatPersist": true   // 默认 true
}
```

### chat-history.json

```json
[
  { "role": "user", "text": "帮我看看这个 bug", "time": 1753094400000 },
  { "role": "pet",  "text": "你自己不会 debug 吗", "time": 1753094402000 }
]
```

- `role`: `"user"` | `"pet"`
- `time`: 毫秒时间戳
- 简单数组，按时间顺序追加

## 配置页

在人设 section 底部新增一行：

```
[☑] 持久化聊天记录  小字提示：关闭后每次重启桌宠，聊天记录将清空
```

类型：checkbox，默认勾选。

## LLM 对话 prompt

和 pet.html 自动轮询不同，chat.html 是用户主动对话，prompt 结构：

- **System**：`config.persona`（与人设共用）
- **Messages**：最近 20 条历史消息 + 当前用户输入
- **Temperature**：1.0（对话比自动吐槽需要更多变化）
- **Max tokens**：200（对话回复可以比泡泡长）

期望输出：纯文本（不需要 JSON 结构，和自动吐槽不同）。

## pet.html 改动

最小改动，仅修改左右键行为：

- **左键单击 `#petArea`**：触发 `openChat()`（替换现有关闭气泡逻辑）
- **右键**：保持现有右键菜单
- 气泡关闭：点气泡自身可关闭，或 6 秒自动消失

## 边界情况

- **未配置 LLM Key**：chat 窗口打开但显示提示"请先配置 API Key"
- **LLM 超时/报错**：在聊天界面显示"回复失败，请重试"
- **重复打开 chat**：如果 chatWindow 已存在，focus 而不是新建
- **pet 窗口移动到屏幕边缘**：chat 窗口定位时做 bounds 检查，避免出屏
- **config 窗口关闭 pet 重启**：chat 窗口随之关闭（`petWindow.on('closed')` 中处理）
- **chatPersist 关闭后**：内存中保留当前会话消息，关闭窗口即丢弃；已存在的 chat-history.json 不自动删除（由用户通过"清空记录"手动删除）
