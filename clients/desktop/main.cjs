const { app, BrowserWindow, Menu, shell, protocol, net, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { home, httpsUrl, inApp } = require('./navigation.cjs');

const offlinePage = 'hirlo-local://offline/';
protocol.registerSchemesAsPrivileged([{scheme: 'hirlo-local', privileges: {standard: true, secure: true}}]);

let window;
const open = url => window?.loadURL(url).catch(() => {});
function external(value) {
  const url = httpsUrl(value);
  if (url) void shell.openExternal(url.href).catch(() => {});
}

function createWindow() {
  window = new BrowserWindow({
    title: 'Hirlo',
    width: 1260,
    height: 820,
    minWidth: 360,
    minHeight: 560,
    backgroundColor: '#eff0ff',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  const contents = window.webContents;
  contents.on('will-navigate', (event, url) => {
    if (inApp(url) || url === offlinePage) return;
    event.preventDefault();
    external(url);
  });
  contents.on('will-redirect', (event, url, _inPlace, mainFrame) => {
    if (mainFrame && !inApp(url)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({url}) => {
    if (inApp(url)) void open(url);
    else external(url);
    return {action: 'deny'};
  });
  contents.on('did-fail-load', (_event, errorCode, _description, url, mainFrame) => {
    if (mainFrame && errorCode !== -3 && url !== offlinePage) void open(offlinePage);
  });
  window.on('closed', () => { window = null; });
  void open(home);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(() => {
    app.setAppUserModelId('work.hirlo.desktop');
    protocol.handle('hirlo-local', request => request.url === offlinePage
      ? net.fetch(pathToFileURL(path.join(__dirname, 'offline.html')).href)
      : new Response(null, {status: 404}));
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      ...(process.platform === 'darwin' ? [{role: 'appMenu'}] : []),
      {role: 'editMenu'},
      {label: 'Hirlo', submenu: [
        {label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: () => void open(home)},
        {label: 'Back', accelerator: 'CmdOrCtrl+[', click: () => {
          const history = window?.webContents.navigationHistory;
          if (history?.canGoBack()) history.goBack();
        }},
        {label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => window?.webContents.reload()},
        {role: 'togglefullscreen'}
      ]}
    ]));
    createWindow();
    app.on('activate', () => { if (!window) createWindow(); });
  }).catch(() => app.exit(1));
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
