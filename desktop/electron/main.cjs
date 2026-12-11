const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, screen, shell } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');

const startHidden = process.argv.includes('--background');
const CONFIG_DIR = path.join(os.homedir(), '.config', 'madeleine-assistant');
const CONFIG_PATH = path.join(CONFIG_DIR, 'config.json');

const DEFAULT_CONFIG = {
  enabled: true,
  wakePhrase: 'yo madeleine',
  whisperUrl: process.env.WHISPER_URL || 'http://localhost:8081/inference',
  overlayEnabled: true,
};

let mainWindow = null;
let overlayWindow = null;
let tray = null;
let wakeProcess = null;
let isQuitting = false;
let wakeConfig = loadConfig();

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
    }
  } catch (err) {
    console.warn('Failed to read config:', err.message);
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg) {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

const zlib = require('zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function resolveLogoPath() {
  const rendererLogo = path.join(__dirname, '..', 'renderer', 'madeleine-logo.png');
  if (fs.existsSync(rendererLogo)) return rendererLogo;
  const publicLogo = path.join(__dirname, '..', '..', 'frontend', 'public', 'madeleine-logo.png');
  if (fs.existsSync(publicLogo)) return publicLogo;
  return null;
}

function createTrayIcon() {
  const logoPath = resolveLogoPath();
  if (logoPath) {
    const img = nativeImage.createFromPath(logoPath);
    if (!img.isEmpty()) {
      return img.resize({ width: 32, height: 32 });
    }
  }
  const size = 32;
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = x - 15.5;
      const dy = y - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= 14.5) {
        const isRing = dist >= 12.2 || dist <= 5.5;
        raw[px] = isRing ? 255 : 10;
        raw[px + 1] = isRing ? 255 : 10;
        raw[px + 2] = isRing ? 255 : 12;
        raw[px + 3] = 255;
      } else {
        raw[px + 3] = 0;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return nativeImage.createFromBuffer(png);
}

function showWindow(triggerPayload = null) {
  if (!mainWindow) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.moveTop();
  mainWindow.focus();
  app.focus({ steal: true });
  if (triggerPayload && mainWindow.webContents) {
    mainWindow.webContents.send('wake-triggered', triggerPayload);
  }
}

function createOverlayWindow() {
  if (overlayWindow) return;
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = 330;
  const height = 430;
  const x = Math.max(workArea.x, workArea.x + workArea.width - width - 20);
  const y = Math.max(workArea.y, workArea.y + workArea.height - height - 20);

  overlayWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    title: 'Madeleine Companion',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  const rendererFile = path.join(__dirname, '..', 'renderer', 'index.html');
  if (devUrl) {
    const sep = devUrl.includes('?') ? '&' : '?';
    overlayWindow.loadURL(`${devUrl}${sep}mode=overlay`);
  } else if (fs.existsSync(rendererFile)) {
    overlayWindow.loadFile(rendererFile, { query: { mode: 'overlay' } });
  } else {
    overlayWindow.loadURL('http://localhost:3000/?mode=overlay');
  }

  overlayWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      overlayWindow.hide();
    }
  });
}

function showOverlay(triggerPayload = null) {
  if (!overlayWindow) createOverlayWindow();
  const sendTrigger = () => {
    if (triggerPayload && overlayWindow && overlayWindow.webContents) {
      overlayWindow.webContents.send('wake-triggered', triggerPayload);
    }
  };
  if (overlayWindow.webContents.isLoading()) {
    overlayWindow.webContents.once('did-finish-load', sendTrigger);
  } else {
    sendTrigger();
  }
  overlayWindow.show();
  overlayWindow.setAlwaysOnTop(true, 'floating');
  overlayWindow.moveTop();
  overlayWindow.focus();
}

function hideOverlay() {
  if (overlayWindow && overlayWindow.isVisible()) {
    overlayWindow.hide();
  }
}

function showWindowAndTrigger(payload = {}) {
  const mainVisible = mainWindow && mainWindow.isVisible() && !mainWindow.isMinimized();
  if (wakeConfig.overlayEnabled !== false && !mainVisible) {
    showOverlay(payload);
  } else {
    showWindow(payload);
  }
}

function openUrlInBrowser(url) {
  if (!url) return;
  const child = spawn('firefox', [url], { detached: true, stdio: 'ignore' });
  child.on('error', () => {
    void shell.openExternal(url);
  });
  child.unref();
}

const APP_MAP = {
  firefox: 'firefox',
  telegram: 'Telegram',
  'telegram-desktop': 'Telegram',
  thunar: 'thunar',
  'file manager': 'thunar',
  code: 'code',
  vscode: 'code',
  'vs code': 'code',
  'visual studio code': 'code',
  kitty: 'kitty',
  terminal: 'kitty',
  alacritty: 'alacritty',
  discord: 'discord',
  spotify: 'spotify',
  obsidian: 'obsidian',
  pavucontrol: 'pavucontrol',
  'volume control': 'pavucontrol',
};

function spawnDetached(bin, args = []) {
  const child = spawn(bin, args, { detached: true, stdio: 'ignore' });
  child.on('error', (err) => console.warn(`Host launch failed (${bin}):`, err.message));
  child.unref();
}

function executeHostAction({ command = '', workspace = '' } = {}) {
  const cmd = String(command).trim();
  const ws = String(workspace).trim().replace(/[^a-zA-Z0-9_:-]/g, '');

  if (cmd.startsWith('launch:')) {
    const rawApp = cmd.slice('launch:'.length).trim().toLowerCase();
    const bin = APP_MAP[rawApp];
    if (!bin) {
      console.warn(`Blocked unknown app launch: ${rawApp}`);
      return { ok: false, error: `Unknown app: ${rawApp}` };
    }
    if (ws) {
      const i3 = spawn('i3-msg', [`workspace ${ws}; exec ${bin}`], { stdio: 'ignore' });
      i3.on('error', () => spawnDetached(bin));
    } else {
      spawnDetached(bin);
    }
    return { ok: true, launched: bin, workspace: ws || null };
  }

  if (cmd === 'i3_workspace' && ws) {
    spawnDetached('i3-msg', [`workspace ${ws}`]);
    return { ok: true, workspace: ws };
  }

  if (cmd.startsWith('media:')) {
    const action = cmd.slice('media:'.length).trim();
    if (['play-pause', 'next', 'previous', 'stop'].includes(action)) {
      spawnDetached('playerctl', [action]);
      return { ok: true, media: action };
    }
  }

  if (cmd.startsWith('volume:')) {
    const action = cmd.slice('volume:'.length).trim().toLowerCase();
    if (action === 'up') spawnDetached('pactl', ['set-sink-volume', '@DEFAULT_SINK@', '+5%']);
    else if (action === 'down') spawnDetached('pactl', ['set-sink-volume', '@DEFAULT_SINK@', '-5%']);
    else if (action === 'mute' || action === 'toggle') spawnDetached('pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle']);
    return { ok: true, volume: action };
  }

  if (cmd === 'screenshot') {
    const fs = spawn('flameshot', ['gui'], { detached: true, stdio: 'ignore' });
    fs.on('error', () => spawnDetached('xfce4-screenshooter'));
    fs.unref();
    return { ok: true };
  }

  if (cmd === 'lock') {
    const i3l = spawn('i3lock', [], { detached: true, stdio: 'ignore' });
    i3l.on('error', () => spawnDetached('loginctl', ['lock-session']));
    i3l.unref();
    return { ok: true };
  }

  return { ok: false, error: `Unsupported host action: ${cmd}` };
}

function createWindow() {
  const logoPath = resolveLogoPath();
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    show: !startHidden,
    title: 'Madeleine',
    icon: logoPath || undefined,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openUrlInBrowser(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  const rendererFile = path.join(__dirname, '..', 'renderer', 'index.html');

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(rendererFile)) {
    mainWindow.loadFile(rendererFile);
  } else {
    mainWindow.loadURL('http://localhost:3000');
  }

  // Minimize to system tray instead of exiting when closed
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function resolvePythonBin() {
  const venvPython = path.join(__dirname, '..', '.venv', 'bin', 'python');
  if (fs.existsSync(venvPython)) return venvPython;
  const clientVenvPython = path.join(__dirname, '..', '..', 'client', '.venv', 'bin', 'python');
  if (fs.existsSync(clientVenvPython)) return clientVenvPython;
  return 'python3';
}

let ttsSpeaking = false;
let lastTtsEndedAt = 0;

function startWakeListener() {
  stopWakeListener();
  if (!wakeConfig.enabled) return;

  const scriptPath = path.join(__dirname, '..', 'wake_listener.py');
  const pythonBin = resolvePythonBin();

  const proc = spawn(
    pythonBin,
    [scriptPath, '--phrase', wakeConfig.wakePhrase, '--whisper-url', wakeConfig.whisperUrl],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  wakeProcess = proc;

  const rl = readline.createInterface({ input: proc.stdout });
  rl.on('line', (line) => {
    try {
      const msg = JSON.parse(line);
      if (msg.event === 'wake') {
        if (ttsSpeaking || Date.now() - lastTtsEndedAt < 2200) {
          return;
        }
        showWindowAndTrigger({ transcript: msg.transcript || '', command: msg.command || '' });
      }
    } catch {
      // Ignore non-JSON stdout lines
    }
  });

  proc.stderr.on('data', (chunk) => {
    process.stderr.write(`[wake] ${chunk.toString()}`);
  });

  proc.on('exit', (code) => {
    if (wakeProcess !== proc) return;
    wakeProcess = null;
    if (!isQuitting && wakeConfig.enabled && code !== 0) {
      setTimeout(startWakeListener, 3000);
    }
  });
}

function stopWakeListener() {
  if (wakeProcess) {
    const proc = wakeProcess;
    wakeProcess = null;
    try {
      proc.kill('SIGTERM');
    } catch {
      // Ignore
    }
    setTimeout(() => {
      try {
        if (!proc.killed) proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
    }, 400);
  }
}

function refreshTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Open & Listen (Ctrl+Shift+Space)', click: () => showWindowAndTrigger() },
    { label: 'Toggle Mini Companion', click: () => (overlayWindow?.isVisible() ? hideOverlay() : showOverlay()) },
    { label: 'Open Full Window', click: () => { hideOverlay(); showWindow(null); } },
    { type: 'separator' },
    {
      label: `Mini Companion on Wake: ${wakeConfig.overlayEnabled !== false ? 'On' : 'Off'}`,
      click: () => {
        wakeConfig = { ...wakeConfig, overlayEnabled: wakeConfig.overlayEnabled === false };
        saveConfig(wakeConfig);
        refreshTrayMenu();
      },
    },
    {
      label: `Wake Word ("${wakeConfig.wakePhrase}"): ${wakeConfig.enabled ? 'On' : 'Off'}`,
      click: () => {
        wakeConfig = { ...wakeConfig, enabled: !wakeConfig.enabled };
        saveConfig(wakeConfig);
        if (wakeConfig.enabled) startWakeListener();
        else stopWakeListener();
        refreshTrayMenu();
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Madeleine',
      click: () => {
        isQuitting = true;
        stopWakeListener();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

app.whenReady().then(() => {
  createWindow();
  createOverlayWindow();

  tray = new Tray(createTrayIcon());
  tray.setToolTip('Madeleine Voice Assistant');
  tray.on('click', () => showWindowAndTrigger());
  refreshTrayMenu();

  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    showWindowAndTrigger();
  });
  try {
    globalShortcut.register('Super+Space', () => {
      showWindowAndTrigger();
    });
  } catch {
    // Super+Space may be reserved by the window manager
  }

  ipcMain.handle('open-url', (_event, url) => openUrlInBrowser(url));
  ipcMain.handle('host-action', (_event, payload) => executeHostAction(payload));
  ipcMain.handle('overlay:show', () => showOverlay());
  ipcMain.handle('overlay:hide', () => hideOverlay());
  ipcMain.handle('overlay:expand', () => {
    hideOverlay();
    showWindow(null);
  });
  ipcMain.on('tts:speaking', (_event, isSpeaking) => {
    const next = Boolean(isSpeaking);
    if (ttsSpeaking && !next) {
      lastTtsEndedAt = Date.now();
    }
    ttsSpeaking = next;
  });

  ipcMain.handle('wake:get-config', () => wakeConfig);
  ipcMain.handle('wake:set-config', (_event, patch) => {
    wakeConfig = { ...wakeConfig, ...patch };
    saveConfig(wakeConfig);
    if (wakeConfig.enabled) startWakeListener();
    else stopWakeListener();
    refreshTrayMenu();
    return wakeConfig;
  });

  startWakeListener();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  stopWakeListener();
});

app.on('window-all-closed', (e) => {
  e.preventDefault();
});
