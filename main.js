const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const activeWin = require('active-win');

const getConfigPath = () => path.join(app.getPath('userData'), 'config.json');
const getAssetsDir = () => path.join(app.getPath('userData'), 'assets');

let configWindow = null;
let petWindow = null;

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
    width: 260, height: 420,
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

  petWindow.on('closed', () => { petWindow = null; });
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

// --- Lifecycle ---
app.whenReady().then(() => createConfigWindow());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => createConfigWindow());
