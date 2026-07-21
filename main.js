const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const activeWin = require('active-win');

const getConfigPath = () => path.join(app.getPath('userData'), 'config.json');
const getAssetsDir = () => path.join(app.getPath('userData'), 'assets');
const getChatHistoryPath = () => path.join(app.getPath('userData'), 'chat-history.json');

let configWindow = null;
let petWindow = null;
let chatWindow = null;

// --- Config ---
function loadConfig() {
  try { return JSON.parse(fs.readFileSync(getConfigPath(), 'utf-8')); }
  catch { return null; }
}
function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify(cfg, null, 2));
}

// --- Windows ---
function createConfigWindow() {
  if (configWindow) { configWindow.focus(); return; }
  configWindow = new BrowserWindow({
    width: 640, height: 780,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
    title: '桌宠配置',
  });
  configWindow.loadFile('config.html');
  configWindow.on('closed', () => { configWindow = null; });
}

function createPetWindow() {
  if (petWindow) { petWindow.close(); petWindow = null; }
  const config = loadConfig();
  if (!config?.actions) return;

  petWindow = new BrowserWindow({
    width: 130, height: 210,
    x: 200, y: 200,
    frame: false, transparent: true, alwaysOnTop: true, focusable: false,
    skipTaskbar: true, resizable: false, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  });
  petWindow.setVisibleOnAllWorkspaces(true);
  petWindow.loadFile('pet.html');

  petWindow.webContents.on('did-finish-load', () => {
    petWindow.webContents.send('pet-config', config);
  });

  // Chat follows pet: always on the right
  petWindow.on('move', () => {
    if (!chatWindow || chatWindow.isDestroyed()) return;
    const [px, py] = petWindow.getPosition();
    chatWindow.setPosition(px + petWindow.getBounds().width + 12, py);
  });

  petWindow.on('closed', () => {
    if (chatWindow) { chatWindow.close(); chatWindow = null; }
    petWindow = null;
  });
}

function createChatWindow(petBounds) {
  if (chatWindow) { chatWindow.focus(); return; }
  const config = loadConfig();

  const chatW = 320, chatH = 440, gap = 12;
  const cx = petBounds.x + petBounds.width + gap;
  const cy = petBounds.y;

  chatWindow = new BrowserWindow({
    width: chatW, height: chatH,
    x: cx, y: cy,
    frame: false, transparent: true, alwaysOnTop: true,
    skipTaskbar: true, resizable: false, hasShadow: true,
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
      bubbleColor: config?.bubbleColor || '#ff6b9d',
      chatPersist: config?.chatPersist !== false,
    });
  });

  chatWindow.on('closed', () => { chatWindow = null; });
}

// --- IPC ---
ipcMain.handle('load-config', () => loadConfig());
ipcMain.handle('save-config', (_, cfg) => { saveConfig(cfg); });

ipcMain.handle('import-image', async (_, actionName) => {
  const result = await dialog.showOpenDialog(configWindow, {
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }],
    properties: ['openFile'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const src = result.filePaths[0];
  const ext = path.extname(src).slice(1);
  const buf = fs.readFileSync(src);
  const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[ext] || 'image/png';
  if (actionName) {
    fs.mkdirSync(getAssetsDir(), { recursive: true });
    const dest = path.join(getAssetsDir(), `${actionName}.${ext}`);
    fs.copyFileSync(src, dest);
  }
  return { path: src, dataUrl: `data:${mime};base64,${buf.toString('base64')}` };
});

ipcMain.handle('save-processed-image', (_, { actionName, dataUrl }) => {
  fs.mkdirSync(getAssetsDir(), { recursive: true });
  const dest = path.join(getAssetsDir(), `${actionName}.png`);
  const b64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
  fs.writeFileSync(dest, b64, 'base64');
  return dest;
});

ipcMain.handle('get-active-window', async () => {
  try { const w = await activeWin(); return w?.title || ''; }
  catch { return ''; }
});

ipcMain.handle('start-pet', () => createPetWindow());
ipcMain.handle('stop-pet', () => { if (petWindow) { petWindow.close(); petWindow = null; } });
ipcMain.handle('show-config', () => createConfigWindow());

ipcMain.handle('open-chat', () => {
  if (!petWindow) return;
  createChatWindow(petWindow.getBounds());
});

ipcMain.handle('move-window', (_, dx, dy) => {
  if (!petWindow) return;
  const [x, y] = petWindow.getPosition();
  petWindow.setPosition(x + dx, y + dy);
  // chatWindow sync is handled by petWindow.on('move')
});

ipcMain.handle('show-context-menu', () => {
  const menu = Menu.buildFromTemplate([
    { label: '⚙️ 设置', click: () => createConfigWindow() },
    { type: 'separator' },
    { label: '✕ 退出', click: () => { if (petWindow) { petWindow.close(); petWindow = null; } } },
  ]);
  menu.popup({ callback: () => { /* clean up */ } });
});

ipcMain.handle('get-chat-config', () => {
  const config = loadConfig();
  return {
    persona: config?.persona || '',
    llmEndpoint: config?.llmEndpoint || '',
    llmKey: config?.llmKey || '',
    model: config?.model || 'deepseek-chat',
    bubbleColor: config?.bubbleColor || '#ff6b9d',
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

// Forward bubble text from pet to chat window
ipcMain.handle('bubble-to-chat', (_, text) => {
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.webContents.send('bubble-message', text);
  }
});

// --- Lifecycle ---
app.whenReady().then(() => createConfigWindow());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => createConfigWindow());
