'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const ConfigStore = require('./configStore');
const StreamManager = require('./streamManager');
const { buildRtspUrl } = require('./rtsp');

let mainWindow = null;
let store = null;
const streams = new StreamManager();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#15171c',
    title: 'Security Camera Viewer',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.removeMenu();
  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(async () => {
  store = new ConfigStore(app.getPath('userData'));
  await streams.init();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  streams.stopAll();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => streams.stopAll());

// ---- IPC ----

ipcMain.handle('config:get', () => store.get());

ipcMain.handle('config:save', (_evt, data) => store.save(data));

/**
 * Resolve an RTSP url for a tile from the saved connection list, then prepare
 * a stream. Returns { port, token, rtsp } so the renderer can open the socket.
 */
ipcMain.handle('stream:prepare', (_evt, payload) => {
  const cfg = store.get();
  const conn = cfg.connections.find((c) => c.id === payload.connectionId);
  if (!conn) throw new Error('Connection not found for tile');

  const url = buildRtspUrl(conn, payload.channel, payload.stream);
  const transcode = payload.transcode ?? cfg.settings.transcode ?? false;
  const { port, token } = streams.prepare(url, { transcode });
  return { port, token };
});

ipcMain.handle('app:version', () => app.getVersion());
