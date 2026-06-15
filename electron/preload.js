'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (data) => ipcRenderer.invoke('config:save', data),
  prepareStream: (payload) => ipcRenderer.invoke('stream:prepare', payload),
  getVersion: () => ipcRenderer.invoke('app:version')
});
