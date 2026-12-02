const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  scanFolders: (folders) => ipcRenderer.invoke('scan-folders', folders),
  getCachedLibrary: () => ipcRenderer.invoke('get-cached-library'),
  onScanProgress: (cb) => ipcRenderer.on('scan-progress', (_e, data) => cb(data)),
  
  getProgress: () => ipcRenderer.invoke('get-progress'),
  saveProgress: (key, time, duration) => ipcRenderer.invoke('save-progress', key, time, duration),
  videoUrl: (filePath) => ipcRenderer.invoke('video-url', filePath),
  
  setFullscreen: (on) => ipcRenderer.invoke('set-fullscreen', on),
  getFullscreen: () => ipcRenderer.invoke('get-fullscreen'),
  
  getSubtitles: (videoPath) => ipcRenderer.invoke('get-subtitles', videoPath),
  pickSubtitleFile: () => ipcRenderer.invoke('pick-subtitle-file'),
  
  getSeasonDetails: (tmdbId, seasonNum) => ipcRenderer.invoke('get-season-details', tmdbId, seasonNum),
  searchDownload: (query) => ipcRenderer.invoke('search-download', query)
});