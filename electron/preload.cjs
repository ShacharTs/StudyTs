'use strict';

const { contextBridge, ipcRenderer, webFrame } = require('electron');

// The web app talks to the updater through these calls only; it never gets raw ipcRenderer access.
contextBridge.exposeInMainWorld('studytsDesktop', {
  isDesktop: true,
  platform: process.platform,
  copyText: (text) => ipcRenderer.invoke('clipboard:write-text', text),
  quit: () => ipcRenderer.invoke('app:quit'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  update: {
    getState: () => ipcRenderer.invoke('update:state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    installAndRestart: () => ipcRenderer.invoke('update:install'),
    openReleasePage: () => ipcRenderer.invoke('update:open-page'),
    onState: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on('update:state', listener);
      return () => ipcRenderer.removeListener('update:state', listener);
    },
  },
  mcp: {
    openFolder: () => ipcRenderer.invoke('mcp:open-folder'),
    saveConfig: (fileName, text) => ipcRenderer.invoke('mcp:save-config', fileName, text),
  },
  // Settings > UI scale zooms the whole page like Ctrl + does in a browser.
  zoom: {
    get: () => webFrame.getZoomFactor(),
    set: (factor) => webFrame.setZoomFactor(factor),
  },
  pdf: {
    preview: (title) => ipcRenderer.invoke('pdf:preview', title),
  },
});
