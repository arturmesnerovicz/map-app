'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, Menu, session } = require('electron');

const title = 'Mapa de Clientes Studio';
const exportFormats = new Map([
  ['mapa-clientes.svg', { name: 'Imagem vetorial', extensions: ['svg'] }],
  ['mapa-clientes.png', { name: 'Imagem PNG', extensions: ['png'] }],
  ['projeto-mapa.json', { name: 'Projeto do Mapa de Clientes', extensions: ['json'] }]
]);

function createWindow() {
  const window = new BrowserWindow({
    title,
    icon: path.join(__dirname, 'assets', 'app.ico'),
    width: 1250,
    height: 850,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#101b19',
    show: false,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.once('ready-to-show', () => window.show());
  window.loadFile(path.join(__dirname, 'index.html')).catch(() => {
    dialog.showErrorBox(title, 'Não foi possível abrir o editor.');
    app.exit(1);
  });
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.mapaclientes.studio');
  Menu.setApplicationMenu(null);

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, respond) => respond(false));
  session.defaultSession.on('will-download', (_event, item) => {
    const filter = exportFormats.get(item.getFilename());
    if (filter) item.setSaveDialogOptions({ title: 'Salvar arquivo', filters: [filter] });
  });

  createWindow();
});

app.on('window-all-closed', () => app.quit());
