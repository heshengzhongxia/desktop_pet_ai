# 桌宠对话功能 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 左键单击桌宠 → 弹出独立透明聊天窗口，用户可与 LLM 驱动的桌宠自由对话并查看/持久化聊天历史。

**Architecture:** 新增 `chat.html`（独立 BrowserWindow，内嵌 CSS+JS），通过 5 个新 IPC 通道与 main 进程通信。pet.html 左键改为触发 `open-chat`。config.html 新增持久化开关。

**Tech Stack:** Electron (BrowserWindow transparent), vanilla HTML/CSS/JS, fetch() → OpenAI 兼容 API

## Global Constraints

- ponytail: full — 最少文件、最少依赖、最短 diff，不新建不必要的抽象
- 所有 HTML 文件内嵌 CSS + JS，和现有 3 个文件风格一致
- 聊天窗口 UI 使用 frontend-design skill 做玻璃态 (glassmorphism) 美化
- 不新增 npm 依赖

## File Structure

| 文件 | 职责 |
|------|------|
| `chat.html` (**新增**) | 聊天窗口 UI（玻璃态透明设计）+ LLM 对话逻辑 + 历史管理 |
| `main.js` (**修改**) | `createChatWindow()` + 5 个新 IPC handler |
| `preload.js` (**修改**) | 暴露 5 个新 IPC 方法给 renderer |
| `config.html` (**修改**) | 新增 `chatPersist` checkbox |
| `pet.html` (**修改**) | 左键点击 → `openChat()` |

---

### Task 1: preload.js — 新增 IPC 暴露方法

**Files:**
- Modify: `preload.js` (追加 5 行)

**Interfaces:**
- Produces: `window.electronAPI.openChat()`, `getChatConfig()`, `loadChatHistory()`, `saveChatHistory(messages)`, `clearChatHistory()`

- [ ] **Step 1: 在 preload.js 的 `contextBridge.exposeInMainWorld` 对象中追加 5 个方法**

当前 `preload.js` 末尾的 `});` 之前，追加：

```js
  openChat: () => ipcRenderer.invoke('open-chat'),
  getChatConfig: () => ipcRenderer.invoke('get-chat-config'),
  loadChatHistory: () => ipcRenderer.invoke('load-chat-history'),
  saveChatHistory: (msgs) => ipcRenderer.invoke('save-chat-history', msgs),
  clearChatHistory: () => ipcRenderer.invoke('clear-chat-history'),
```

改动后 `preload.js` 完整内容：

```js
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  importImage: (name) => ipcRenderer.invoke('import-image', name),
  saveProcessedImage: (data) => ipcRenderer.invoke('save-processed-image', data),
  getActiveWindow: () => ipcRenderer.invoke('get-active-window'),
  startPet: () => ipcRenderer.invoke('start-pet'),
  stopPet: () => ipcRenderer.invoke('stop-pet'),
  showConfig: () => ipcRenderer.invoke('show-config'),
  onPetConfig: (cb) => ipcRenderer.on('pet-config', (_, cfg) => cb(cfg)),
  onChatConfig: (cb) => ipcRenderer.on('chat-config', (_, cfg) => cb(cfg)),
  openChat: () => ipcRenderer.invoke('open-chat'),
  getChatConfig: () => ipcRenderer.invoke('get-chat-config'),
  loadChatHistory: () => ipcRenderer.invoke('load-chat-history'),
  saveChatHistory: (msgs) => ipcRenderer.invoke('save-chat-history', msgs),
  clearChatHistory: () => ipcRenderer.invoke('clear-chat-history'),
});
```

- [ ] **Step 2: 验证 — 启动应用不报错**

```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
```

- [ ] **Step 3: Commit**

```bash
git add preload.js
git commit -m "feat: add chat IPC methods to preload"
```

---

### Task 2: main.js — 聊天窗口创建 + IPC handlers

**Files:**
- Modify: `main.js`

**Interfaces:**
- Consumes: preload.js 中暴露的 5 个方法名
- Produces: `chatWindow` 变量, `createChatWindow()`, `getChatHistoryPath()`

- [ ] **Step 1: 在 main.js 顶部添加 `chatWindow` 变量和 `getChatHistoryPath` 辅助函数**

在 `let petWindow = null;` 后添加：

```js
let chatWindow = null;
```

在 `getAssetsDir` 后添加：

```js
const getChatHistoryPath = () => path.join(app.getPath('userData'), 'chat-history.json');
```

- [ ] **Step 2: 添加 `createChatWindow()` 函数**

在 `createPetWindow()` 函数之后添加：

```js
function createChatWindow(petBounds) {
  if (chatWindow) { chatWindow.focus(); return; }
  const config = loadConfig();

  const chatW = 320, chatH = 440, gap = 12;
  let cx = petBounds.x + petBounds.width + gap;
  let cy = petBounds.y;
  // Bounds check
  const { screen } = require('electron');
  const display = screen.getDisplayNearestPoint({ x: petBounds.x, y: petBounds.y });
  const { x: sx, y: sy, width: sw, height: sh } = display.workArea;
  if (cx + chatW > sx + sw) cx = petBounds.x - chatW - gap;
  if (cy + chatH > sy + sh) cy = sy + sh - chatH;
  if (cx < sx) cx = sx + 4;

  chatWindow = new BrowserWindow({
    width: chatW, height: chatH,
    x: cx, y: cy,
    frame: false, transparent: true, alwaysOnTop: true,
    skipTaskbar: true, resizable: true, hasShadow: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  chatWindow.setVisibleOnAllWorkspaces(true);
  chatWindow.loadFile('chat.html');

  chatWindow.webContents.on('did-finish-load', () => {
    chatWindow.webContents.send('chat-config', {
      persona: config?.persona || '',
      llmEndpoint: config?.llmEndpoint || '',
      llmKey: config?.llmKey || '',
      model: config?.model || 'deepseek-chat',
      chatPersist: config?.chatPersist !== false,
    });
  });

  chatWindow.on('closed', () => { chatWindow = null; });
}
```

- [ ] **Step 3: 添加 5 个 IPC handler**

在现有 IPC handler 区域（`ipcMain.handle('show-config', ...)` 之后）追加：

```js
ipcMain.handle('open-chat', () => {
  if (!petWindow) return;
  createChatWindow(petWindow.getBounds());
});

ipcMain.handle('get-chat-config', () => {
  const config = loadConfig();
  return {
    persona: config?.persona || '',
    llmEndpoint: config?.llmEndpoint || '',
    llmKey: config?.llmKey || '',
    model: config?.model || 'deepseek-chat',
    chatPersist: config?.chatPersist !== false,
  };
});

ipcMain.handle('load-chat-history', () => {
  try { return JSON.parse(fs.readFileSync(getChatHistoryPath(), 'utf-8')); }
  catch { return []; }
});

ipcMain.handle('save-chat-history', (_, messages) => {
  fs.writeFileSync(getChatHistoryPath(), JSON.stringify(messages, null, 2));
});

ipcMain.handle('clear-chat-history', () => {
  try { fs.unlinkSync(getChatHistoryPath()); } catch {}
});
```

- [ ] **Step 4: pet 窗口关闭时同步关闭 chat 窗口**

在 `createPetWindow()` 中找到 `petWindow.on('closed', ...)`，改为：

```js
  petWindow.on('closed', () => {
    if (chatWindow) { chatWindow.close(); chatWindow = null; }
    petWindow = null;
  });
```

- [ ] **Step 5: 验证 — 启动应用，配置页正常打开不报错**

```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
```

- [ ] **Step 6: Commit**

```bash
git add main.js
git commit -m "feat: add chat window creation and IPC handlers"
```

---

### Task 3: chat.html — 聊天窗口 UI + LLM 对话逻辑

**前置要求:** 实现此任务前，先调用 frontend-design skill 获取玻璃态聊天 UI 设计指导。

**Files:**
- Create: `chat.html`

**Interfaces:**
- Consumes: `window.electronAPI.onChatConfig(cb)`, `getChatConfig()`, `loadChatHistory()`, `saveChatHistory(messages)`, `clearChatHistory()`

- [ ] **Step 1: 调取 frontend-design skill 获取设计方向**

调用 `frontend-design` skill，输入：玻璃态透明聊天窗口，漂浮在桌面上，暗色主题，与桌宠气泡（圆角有色气泡）风格协调。获取设计 tokens。

- [ ] **Step 2: 创建 chat.html**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>桌宠对话</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; background: transparent; font-family: 'Microsoft YaHei', -apple-system, sans-serif; }
  #app { width: 100%; height: 100%; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: rgba(18, 18, 36, 0.92); backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 8px 40px rgba(0,0,0,0.5); }

  /* Header */
  #header { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; -webkit-app-region: drag; border-bottom: 1px solid rgba(255,255,255,0.06); flex-shrink: 0; }
  #header .title { font-size: 13px; color: rgba(255,255,255,0.7); font-weight: 600; letter-spacing: 0.5px; }
  #closeBtn { -webkit-app-region: no-drag; width: 26px; height: 26px; border-radius: 50%; border: none; background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.5); font-size: 14px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: all 0.15s; }
  #closeBtn:hover { background: rgba(233, 69, 96, 0.6); color: #fff; }

  /* Messages */
  #messages { flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
  #messages::-webkit-scrollbar { width: 4px; }
  #messages::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
  .msg { max-width: 82%; padding: 8px 12px; border-radius: 14px; font-size: 13px; line-height: 1.5; word-break: break-word; animation: msgIn 0.2s ease-out; }
  @keyframes msgIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
  .msg.pet { align-self: flex-start; background: rgba(255,255,255,0.08); color: #e0e0e0; border-bottom-left-radius: 4px; }
  .msg.user { align-self: flex-end; background: var(--accent, #e94560); color: #fff; border-bottom-right-radius: 4px; }
  .msg .time { font-size: 10px; opacity: 0.45; margin-top: 3px; display: block; }
  .msg.user .time { text-align: right; }
  .empty-hint { text-align: center; color: rgba(255,255,255,0.25); font-size: 13px; margin-top: 40px; }

  /* Input */
  #inputArea { display: flex; gap: 8px; padding: 10px 14px; border-top: 1px solid rgba(255,255,255,0.06); flex-shrink: 0; }
  #inputArea input { flex: 1; padding: 8px 12px; border-radius: 20px; border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.05); color: #e0e0e0; font-size: 13px; outline: none; font-family: inherit; transition: border-color 0.15s; }
  #inputArea input:focus { border-color: var(--accent, #e94560); }
  #inputArea input::placeholder { color: rgba(255,255,255,0.2); }
  .btn { padding: 8px 14px; border-radius: 20px; border: none; cursor: pointer; font-size: 12px; font-weight: 600; transition: opacity 0.15s; white-space: nowrap; }
  .btn:hover { opacity: 0.85; }
  .btn-send { background: var(--accent, #e94560); color: #fff; }
  .btn-clear { background: transparent; color: rgba(255,255,255,0.3); font-size: 11px; padding: 4px 0; align-self: center; }
  .btn-clear:hover { color: rgba(255,255,255,0.6); }

  /* Loading */
  .typing-indicator { align-self: flex-start; padding: 8px 14px; border-radius: 14px; background: rgba(255,255,255,0.06); display: flex; gap: 4px; }
  .typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.3); animation: dotBounce 1.2s infinite; }
  .typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
  .typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes dotBounce { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-6px); } }

  .error-msg { align-self: center; color: rgba(255,255,255,0.3); font-size: 12px; font-style: italic; }
</style>
</head>
<body>

<div id="app">
  <div id="header">
    <span class="title">💬 桌宠对话</span>
    <button id="closeBtn">✕</button>
  </div>
  <div id="messages">
    <div class="empty-hint">和桌宠打个招呼吧 👋</div>
  </div>
  <div style="text-align:center">
    <button class="btn btn-clear" id="clearBtn">🗑️ 清空记录</button>
  </div>
  <div id="inputArea">
    <input id="msgInput" type="text" placeholder="输入消息..." maxlength="500">
    <button class="btn btn-send" id="sendBtn">发送</button>
  </div>
</div>

<script>
  let chatConfig = null;
  let messages = [];
  let loading = false;

  const $ = (s) => document.getElementById(s);
  const msgContainer = $('messages');
  const input = $('msgInput');

  window.electronAPI.onChatConfig(async (cfg) => {
    chatConfig = cfg;
    document.documentElement.style.setProperty('--accent', cfg.bubbleColor || '#e94560');

    // Load history
    const history = await window.electronAPI.loadChatHistory();
    if (history && history.length) {
      messages = history;
      renderMessages();
    }

    // Focus input
    setTimeout(() => input.focus(), 200);

    // If no LLM key configured, show hint
    if (!cfg.llmKey) {
      addSystemMsg('⚠️ 请先在设置中配置 LLM API Key');
    }
  });

  function renderMessages() {
    msgContainer.innerHTML = '';
    if (!messages.length) {
      msgContainer.innerHTML = '<div class="empty-hint">和桌宠打个招呼吧 👋</div>';
      return;
    }
    messages.forEach(m => appendMsgEl(m.role, m.text, m.time));
    msgContainer.scrollTop = msgContainer.scrollHeight;
  }

  function appendMsgEl(role, text, time) {
    const div = document.createElement('div');
    div.className = `msg ${role}`;
    const t = time ? new Date(time) : new Date();
    const ts = `${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}`;
    div.innerHTML = `${text}<span class="time">${ts}</span>`;
    msgContainer.appendChild(div);
    msgContainer.scrollTop = msgContainer.scrollHeight;
    // Remove empty hint if present
    const hint = msgContainer.querySelector('.empty-hint');
    if (hint) hint.remove();
  }

  function addSystemMsg(text) {
    const div = document.createElement('div');
    div.className = 'error-msg';
    div.textContent = text;
    msgContainer.appendChild(div);
    msgContainer.scrollTop = msgContainer.scrollHeight;
  }

  function showTyping() {
    const div = document.createElement('div');
    div.className = 'typing-indicator';
    div.id = 'typingDots';
    div.innerHTML = '<span></span><span></span><span></span>';
    msgContainer.appendChild(div);
    msgContainer.scrollTop = msgContainer.scrollHeight;
  }

  function hideTyping() {
    const el = document.getElementById('typingDots');
    if (el) el.remove();
  }

  async function sendMessage() {
    const text = input.value.trim();
    if (!text || loading) return;
    if (!chatConfig?.llmKey) {
      addSystemMsg('⚠️ 请先在设置中配置 LLM API Key');
      return;
    }

    input.value = '';
    loading = true;

    // Add user message
    const userMsg = { role: 'user', text, time: Date.now() };
    messages.push(userMsg);
    appendMsgEl('user', text, userMsg.time);
    await persist();

    showTyping();

    // Build LLM messages: system + last 20 history + current
    const llmMessages = [{ role: 'system', content: chatConfig.persona || '你是一只可爱的桌宠。' }];
    const recent = messages.slice(-21, -1); // exclude the just-added user msg (it's in messages already, but we want history before it)
    recent.forEach(m => {
      llmMessages.push({ role: m.role === 'pet' ? 'assistant' : 'user', content: m.text });
    });
    llmMessages.push({ role: 'user', content: text });

    try {
      const res = await fetch(chatConfig.llmEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${chatConfig.llmKey}` },
        body: JSON.stringify({
          model: chatConfig.model || 'deepseek-chat',
          messages: llmMessages,
          temperature: 1.0,
          max_tokens: 200,
        }),
      });

      hideTyping();

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        addSystemMsg(`回复失败 (HTTP ${res.status})`);
        console.error('Chat LLM error:', res.status, errText.slice(0, 100));
      } else {
        const data = await res.json().catch(() => null);
        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (reply) {
          const petMsg = { role: 'pet', text: reply, time: Date.now() };
          messages.push(petMsg);
          appendMsgEl('pet', reply, petMsg.time);
          await persist();
        } else {
          addSystemMsg('回复为空，请重试');
        }
      }
    } catch (err) {
      hideTyping();
      addSystemMsg(`网络错误: ${err.message.slice(0, 30)}`);
    }

    loading = false;
    input.focus();
  }

  async function persist() {
    if (!chatConfig?.chatPersist) return;
    try { await window.electronAPI.saveChatHistory(messages); } catch {}
  }

  async function clearHistory() {
    messages = [];
    await window.electronAPI.clearChatHistory();
    renderMessages();
  }

  // Events
  $('sendBtn').addEventListener('click', sendMessage);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendMessage(); });
  $('closeBtn').addEventListener('click', () => window.close());
  $('clearBtn').addEventListener('click', async () => {
    if (messages.length && confirm('确定清空所有聊天记录？')) clearHistory();
  });

  // Focus input on click anywhere
  document.addEventListener('click', (e) => {
    if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'BUTTON') input.focus();
  });
</script>
</body>
</html>
```

- [ ] **Step 3: 验证 — 视觉检查**

启动应用：
```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
```

观察点：配置页无报错，启动桌宠后左键点击能否弹出聊天窗口，窗口是否在 pet 旁边，视觉是否好看。

- [ ] **Step 4: Commit**

```bash
git add chat.html preload.js
git commit -m "feat: add chat window with glassmorphism UI and LLM chat"
```

---

### Task 4: config.html — 新增持久化开关

**Files:**
- Modify: `config.html`

**Interfaces:**
- Consumes: config.json 中的 `chatPersist` 字段
- Produces: UI checkbox，保存时写回 `config.chatPersist`

- [ ] **Step 1: 在人设 section 末尾（气泡颜色后面）添加 checkbox**

在 `config.html` 中找到气泡颜色 input 行：

```html
  <label>气泡颜色</label>
  <input id="bubbleColor" type="color" value="#ff6b9d" style="width:60px;height:32px;padding:2px;cursor:pointer">
```

在其后追加：

```html
  <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:8px">
    <input id="chatPersist" type="checkbox" checked style="width:auto;flex-shrink:0">
    <span>持久化聊天记录</span>
    <span style="font-size:10px;color:var(--muted);font-weight:normal">关闭后重启桌宠，聊天记录将清空</span>
  </label>
```

- [ ] **Step 2: 在 init() 中恢复开关状态**

在 `init()` 函数中现有的 `document.getElementById('bubbleColor').value = ...` 之后添加：

```js
    document.getElementById('chatPersist').checked = config.chatPersist !== false;
```

- [ ] **Step 3: 在 saveCfg() 中保存开关状态**

在 `saveCfg()` 函数中已有的 `config.bubbleColor = ...` 之后添加：

```js
    config.chatPersist = document.getElementById('chatPersist').checked;
```

- [ ] **Step 4: 验证**

启动应用，确认配置页出现持久化开关 checkbox，勾选/取消后重启生效。

- [ ] **Step 5: Commit**

```bash
git add config.html
git commit -m "feat: add chat persist toggle to config page"
```

---

### Task 5: pet.html — 左键点击改为打开聊天

**Files:**
- Modify: `pet.html`

**Interfaces:**
- Consumes: `window.electronAPI.openChat()`

- [ ] **Step 1: 修改 petArea 点击事件**

找到 pet.html 中的这段代码：

```js
  // Hide bubble on click
  document.getElementById('petArea').addEventListener('click', () => {
    document.getElementById('bubble').classList.remove('show');
  });
```

替换为：

```js
  // Left click: open chat window
  document.getElementById('petArea').addEventListener('click', (e) => {
    window.electronAPI.openChat();
  });
```

气泡仍可通过 6 秒自动消失关闭，或在 pet.html 的 bubble 元素上额外加一个点击关闭（bubble 自身点击关闭已在 HTML 中通过 `pointer-events: none` 限制，需要改为 bubble 自身点得到）。

检查 bubble 的 CSS：当前 `#bubble` 有 `pointer-events: none`，所以气泡无法被点击关闭。改为：默认 `pointer-events: none`，展开时 `pointer-events: auto`。在 `<style>` 中修改 bubble 样式：

找 `#bubble` 的 `pointer-events: none;` → 保留不变（隐藏时不可点）。在 `#bubble.show` 样式中追加 `pointer-events: auto;`。

然后在新点击处理中加回气泡关闭逻辑（仅关闭气泡，同时打开聊天）：

```js
  // Left click: close bubble + open chat
  document.getElementById('petArea').addEventListener('click', () => {
    document.getElementById('bubble').classList.remove('show');
    window.electronAPI.openChat();
  });
```

- [ ] **Step 2: 修改 bubble CSS — show 状态时允许点击**

在 `<style>` 中找到 `#bubble.show`：

```css
  #bubble.show { opacity: 1; animation: bubblePop 0.25s ease-out; }
```

改为：

```css
  #bubble.show { opacity: 1; animation: bubblePop 0.25s ease-out; pointer-events: auto; }
```

这样气泡显示期间用户可以直接点气泡关闭它。

- [ ] **Step 3: 验证**

启动应用，启动桌宠 → 左键点击桌宠 → 应弹出聊天窗口且气泡消失。右键仍显示菜单。

- [ ] **Step 4: Commit**

```bash
git add pet.html
git commit -m "feat: left click pet opens chat window"
```

---

### Task 6: 端到端验证

**Files:** 无新文件，全流程验证

- [ ] **Step 1: 清理旧数据启动**

```bash
cd "d:/github/虚拟桌宠一键生成器"
env -u ELECTRON_RUN_AS_NODE ./node_modules/electron/dist/electron.exe .
```

- [ ] **Step 2: 配置页验证**
  - [ ] 持久化开关 checkbox 可见，默认勾选 ✔
  - [ ] 填入 LLM Key
  - [ ] 导入至少 idle 图片
  - [ ] 点击「启动桌宠」

- [ ] **Step 3: 桌宠验证**
  - [ ] pet 窗口出现，图片正常显示
  - [ ] 左键点击 pet → 聊天窗口弹出在 pet 旁边 ✓
  - [ ] 聊天窗口玻璃态外观好看 ✓
  - [ ] 右键 → 设置/退出菜单正常 ✓

- [ ] **Step 4: 聊天功能验证**
  - [ ] 输入消息 → 发送 → LLM 回复正常 ✓
  - [ ] 用户消息右对齐（红色气泡），宠物消息左对齐（暗色气泡）✓
  - [ ] 关闭聊天窗口 → 再次点击 pet → 历史消息还在 ✓
  - [ ] 点「清空记录」→ 确认 → 消息清空 ✓

- [ ] **Step 5: 持久化验证**
  - [ ] 发几条消息 → 关闭桌宠 → 重新启动 → 打开聊天 → 历史还在 ✓
  - [ ] 去配置页取消「持久化聊天记录」→ 重启桌宠 → 打开聊天 → 历史清空 ✓

- [ ] **Step 6: 边界情况**
  - [ ] pet 窗口贴屏幕右边缘 → 打开聊天 → 聊天窗口出现在左侧 ✓
  - [ ] 再次点击 pet → 聊天窗口 focus 而不是新建 ✓
  - [ ] 关闭 pet 窗口 → 聊天窗口同步关闭 ✓
  - [ ] 未配置 API Key 时打开聊天 → 显示提示信息 ✓

- [ ] **Step 7: Commit（如有修复）**

```bash
git add -A
git commit -m "fix: edge cases from integration testing"
```
