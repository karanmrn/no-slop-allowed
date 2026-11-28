// Cut36 desktop shell. Starts the local server in-process and opens the studio window.
// Everything the app does (projects, renders, connectors) lives in the server; this file is only the frame.
const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const path = require('node:path');
const net = require('node:net');

// Wayland-native on Linux when available (Hyprland, GNOME, KDE); harmless elsewhere.
app.commandLine.appendSwitch('ozone-platform-hint', 'auto');
app.commandLine.appendSwitch('enable-features', 'WaylandWindowDecorations');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function freePort(preferred) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => { const t = net.createServer(); t.listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => resolve(p)); }); });
    s.listen(preferred, '127.0.0.1', () => s.close(() => resolve(preferred)));
  });
}

let win = null;
async function boot() {
  // Projects and renders live in the user's data folder when packaged, next to the repo in development.
  if (app.isPackaged && !process.env.CUT36_DATA) process.env.CUT36_DATA = path.join(app.getPath('userData'), 'data');
  const port = await freePort(Number(process.env.CUT36_PORT || 3636));
  process.env.CUT36_PORT = String(port);
  let url = `http://127.0.0.1:${port}`;
  try {
    const { startServer } = await import(path.join(__dirname, '..', 'server', 'index.js'));
    await startServer();
  } catch (e) {
    dialog.showErrorBox('Cut36 could not start', String((e && e.stack) || e));
    app.quit(); return;
  }
  win = new BrowserWindow({
    width: 1480, height: 940, minWidth: 1080, minHeight: 700, backgroundColor: '#09090B', title: 'Cut36', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });
  win.on('closed', () => { win = null; });
  await win.loadURL(url);
}

app.whenReady().then(boot);
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win) boot(); });
