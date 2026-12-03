const { app, BrowserWindow, shell } = require('electron');

const APP_URL = process.env.DAVLABS_URL || 'https://davlabs-cms.vikasprasad888999.workers.dev';

function createWindow() {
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
  win.loadURL(APP_URL);

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('did-fail-load', () => {
    win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(`
        <html>
          <body style="font-family:Tahoma,sans-serif;font-size:13px;background:#D4D0C8;margin:40px;">
            <div style="border:2px outset #fff;padding:16px;max-width:420px;">
              <b>Unable to connect to DAVLABS CMS</b>
              <p>Please check your internet connection and click Retry.</p>
              <button onclick="location.href='${APP_URL}'" style="padding:4px 14px;font-family:Tahoma,sans-serif;">Retry</button>
            </div>
          </body>
        </html>
      `)}`
    );
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

