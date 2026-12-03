const path = require('node:path');
const { app, BrowserWindow, shell, dialog } = require('electron');
const { startLocalServer } = require('./bundle/server.cjs');

let localServer = null;

async function createWindow() {
  const bundleDir = path.join(__dirname, 'bundle');
  const dbPath = path.join(app.getPath('userData'), 'davlabs-cms.sqlite');

  localServer = await startLocalServer({
    dbPath,
    schemaPath: path.join(bundleDir, '0001_init.sql'),
    webRoot: path.join(bundleDir, 'web'),
    wasmPath: path.join(bundleDir, 'sql-wasm.wasm'),
  });

  const appUrl = `http://127.0.0.1:${localServer.port}`;

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'DAVLABS SOLUTIONS — Client Management Suite',
    autoHideMenuBar: true,
    backgroundColor: '#D4D0C8',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  win.maximize();
  win.loadURL(appUrl);

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(async () => {
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox('DAVLABS CMS Startup Error', err instanceof Error ? err.message : String(err));
    app.quit();
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow();
    }
  });
});

app.on('before-quit', async () => {
  if (localServer) {
    await localServer.close().catch(() => {});
    localServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
