'use strict';
/*
 * Ponte fra renderer e processo principale: solo i canali elencati qui,
 * niente Node dentro la pagina.
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  /* lingue e testi da data/i18n: chiesti subito, in modo sincrono, perché
     renderer/i18n.js li usa mentre la pagina carica i suoi script */
  i18n: ipcRenderer.sendSync('i18n:data'),
  // contributori e watt misurati/stimati, da data/ (vedi lib/community.js)
  community: ipcRenderer.sendSync('community:data'),

  /* stato & sistema */
  info: () => ipcRenderer.invoke('app:info'),
  ready: () => ipcRenderer.invoke('app:ready'),
  loadStore: () => ipcRenderer.invoke('store:load'),
  saveStore: (patch) => ipcRenderer.invoke('store:save', patch),
  defaults: () => ipcRenderer.invoke('store:defaults'),
  setMenuLang: (lang) => ipcRenderer.invoke('menu:lang', lang),

  /* file */
  pickFiles: () => ipcRenderer.invoke('files:pick3mf'),
  pickModel: () => ipcRenderer.invoke('files:pickModel'),
  locateBambu: () => ipcRenderer.invoke('files:locateBambu'),
  pathFor: (file) => webUtils.getPathForFile(file),

  /* 3mf & slicing */
  analyze: (p) => ipcRenderer.invoke('threemf:analyze', p),
  thumbnails: (p) => ipcRenderer.invoke('threemf:thumbnails', p),
  slice: (p, plates, printer) => ipcRenderer.invoke('slicer:slice', p, plates || [], printer || null),
  openInSlicer: (engine, p) => ipcRenderer.invoke('slicer:openIn', engine, p),
  slicerStatus: () => ipcRenderer.invoke('slicer:status'),
  sliceCancel: () => ipcRenderer.invoke('slicer:cancel'),

  /* mesh 3D */
  readMesh: (p) => ipcRenderer.invoke('mesh:read', p),
  sliceSTL: (name, buffer) => ipcRenderer.invoke('slicer:sliceSTL', { name, buffer }),

  /* versione Pro */
  proCode: (code) => ipcRenderer.invoke('pro:code', code),
  openProBot: () => ipcRenderer.invoke('pro:openBot'),
  openProCard: () => ipcRenderer.invoke('pro:openCard'),
  githubStart: () => ipcRenderer.invoke('pro:githubStart'),
  githubWait: () => ipcRenderer.invoke('pro:githubWait'),
  githubCopy: () => ipcRenderer.invoke('pro:githubCopy'),
  githubOpen: () => ipcRenderer.invoke('pro:githubOpen'),
  githubCancel: () => ipcRenderer.invoke('pro:githubCancel'),

  open: (url) => ipcRenderer.invoke('shell:open', url),

  /* registro costi & preventivo (v1.3) */
  exportCSV: (name, text) => ipcRenderer.invoke('history:exportCSV', name, text),
  exportQuotePDF: (name, html) => ipcRenderer.invoke('quote:exportPDF', name, html),
  pickQuoteLogo: () => ipcRenderer.invoke('quote:pickLogo'),

  /* eventi dal processo principale */
  onPro: (cb) => ipcRenderer.on('pro', () => cb()),
  onProOff: (cb) => ipcRenderer.on('pro-off', () => cb()),
  onOpenFiles: (cb) => ipcRenderer.on('open-files', (_e, files) => cb(files)),
  onUpdate: (cb) => ipcRenderer.on('update-available', (_e, tag) => cb(tag)),
  onUpdateReady: (cb) => ipcRenderer.on('update-ready', (_e, tag) => cb(tag)),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  onSliceProgress: (cb) => ipcRenderer.on('slice-progress', (_e, p) => cb(p)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action)),
});
