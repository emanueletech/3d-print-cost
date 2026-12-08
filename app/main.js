'use strict';
/*
 * Processo principale — Windows / macOS / Linux.
 * Tutto ciò che tocca il disco, i processi esterni o il codice Pro vive qui:
 * il renderer parla solo tramite i canali IPC dichiarati in preload.js.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const store = require('./lib/store');
const i18n = require('./lib/i18n');
const community = require('./lib/community');
const threemf = require('./lib/threemf');
const slicer = require('./lib/slicer');
const pro = require('./lib/pro');
const license = require('./lib/license');
const github = require('./lib/github');
const { Author } = store;

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';

let win = null;
let state = null;
/** codice Pro arrivato dal link del bot prima che la finestra fosse pronta */
let pendingPro = false;
/** file .3mf da riga di comando / "Apri con" prima che il renderer fosse pronto */
let pendingFiles = [];

/* ---------- percorsi ---------- */

function resourcesDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'resources') : path.join(__dirname, 'resources');
}
function profilesDir() {
  return path.join(resourcesDir(), 'profiles');
}
function slicerOpts(printerName) {
  const printers = (state && state.printers) || [];
  // di norma comanda la stampante selezionata; il confronto (v1.3) ne indica un'altra
  const sel = printers.find((p) => p.name === (printerName || state.selPrinter)) || printers[0] || {};
  return {
    profilesDir: profilesDir(),
    bambuPath: state && state.bambuPath ? state.bambuPath : '',
    // stampante selezionata e setup di slicing (v1.2)
    spec: sel.slicing || null,
    nozzle: (state && state.nozzle) || 0.4,
    layerHeight: (state && state.layerHeight) || 0.2,
  };
}

/* ---------- stato ---------- */

function loadState() {
  store.init(app.getPath('userData'));
  state = store.load();
  return state;
}
function patchState(patch) {
  state = { ...state, ...patch };
  store.save(state);
  return state;
}

/* ---------- versione Pro ---------- */

const isPro = (s) => pro.validPro(s.pro) || license.hasKey(s.proKey) || github.has(s.proGitHub);
const platformName = () => (isMac ? 'macOS' : isWin ? 'Windows' : 'Linux');

/**
 * Pro da chiave di licenza Polar o da contributore GitHub: all'avvio la ricontrolla e
 * la toglie solo se Polar o GitHub dicono che non vale più (senza rete resta)
 */
async function recheckProKey() {
  const had = isPro(state);
  if (license.hasKey(state.proKey) && (await license.check(state.proKey)) === false) patchState({ proKey: null });
  if (github.has(state.proGitHub) && (await github.check(state.proGitHub)) === false) patchState({ proGitHub: null });
  if (had && !isPro(state) && win) win.webContents.send('pro-off');
}

/** accesso con GitHub in corso (device flow): uno alla volta */
let ghFlow = null;

/* ---------- deep link + file da riga di comando ---------- */

function collect3mf(argv) {
  return argv.filter((a) => typeof a === 'string' && /\.3mf$/i.test(a) && fs.existsSync(a));
}

/** printcost://pro?t=… dal bot dopo l'acquisto: preventivi senza filigrana né marchio */
function handleProURL(url) {
  const code = pro.proFromURL(url);
  if (!code) return false;
  patchState({ pro: code });
  if (win) win.webContents.send('pro');
  else pendingPro = true;
  return true;
}

function handleArgv(argv) {
  for (const a of argv) {
    if (typeof a === 'string' && a.toLowerCase().startsWith(`${Author.urlScheme}://`)) handleProURL(a);
  }
  const files = collect3mf(argv);
  if (!files.length) return;
  if (win) win.webContents.send('open-files', files);
  else pendingFiles.push(...files);
}

/* ---------- finestra ---------- */

/* Controllo aggiornamenti: confronta l'ultima release GitHub con la versione
   in esecuzione. Se la rete manca o la risposta è strana resta muto. */
function checkUpdate() {
  const https = require('https');
  const req = https.get(
    {
      host: 'api.github.com',
      path: '/repos/emanueletech/3d-print-cost/releases/latest',
      headers: { 'User-Agent': '3D-Print-Cost' },
      timeout: 8000,
    },
    (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        try {
          const tag = String(JSON.parse(body).tag_name || '');
          const num = (v) => v.replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
          const a = num(tag);
          const b = num(app.getVersion());
          let newer = false;
          for (let i = 0; i < Math.max(a.length, b.length); i++) {
            const x = a[i] || 0;
            const y = b[i] || 0;
            if (x !== y) {
              newer = x > y;
              break;
            }
          }
          if (newer && win) win.webContents.send('update-available', tag);
        } catch {
          /* risposta inattesa: nessun avviso */
        }
      });
    }
  );
  req.on('timeout', () => req.destroy());
  req.on('error', () => {});
}

/* Aggiornamento automatico (v1.4.5): con l'installer Windows e con AppImage/.deb su Linux
   la versione nuova si scarica da sola dalla release GitHub e si installa alla chiusura
   (o subito, con "Riavvia e aggiorna"). La versione portatile e l'avvio da sorgente non
   possono aggiornarsi da sole: lì resta l'avviso con il link alla pagina di download. */
function autoUpdateSupported() {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') return !process.env.PORTABLE_EXECUTABLE_DIR;
  if (process.platform === 'linux') {
    if (process.env.APPIMAGE) return true;
    try {
      return fs.readFileSync(path.join(process.resourcesPath, 'package-type'), 'utf8').trim() === 'deb';
    } catch {
      return false;
    }
  }
  return false;
}

let updater = null;
function startUpdates() {
  if (!autoUpdateSupported()) return checkUpdate();
  try {
    updater = require('electron-updater').autoUpdater;
  } catch {
    return checkUpdate();
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.logger = null;
  let fellBack = false;
  // qualcosa va storto (rete, permessi, file mancante): si torna al vecchio avviso, una volta sola
  const fallback = () => {
    if (fellBack) return;
    fellBack = true;
    checkUpdate();
  };
  updater.on('error', fallback);
  updater.on('update-downloaded', (info) => {
    if (win) win.webContents.send('update-ready', `v${String(info.version).replace(/^v/, '')}`);
  });
  updater.checkForUpdates().catch(fallback);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1020,
    minHeight: 680,
    show: false,
    backgroundColor: '#0f1420',
    icon: isWin ? path.join(__dirname, 'build', 'icon.ico') : path.join(__dirname, 'build', 'icon.png'),
    // su Windows la barra è nascosta ma i pulsanti restano nativi (overlay);
    // su macOS resta lo stile "hiddenInset" con la vibrancy di sistema
    titleBarStyle: isMac ? 'hiddenInset' : isWin ? 'hidden' : 'default',
    ...(isWin ? { titleBarOverlay: { color: '#12182a', symbolColor: '#dfe6f5', height: 42 } } : {}),
    ...(isMac
      ? { trafficLightPosition: { x: 18, y: 20 }, vibrancy: 'under-window', visualEffectState: 'active' }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    win = null;
  });

  // link esterni sempre nel browser di sistema, mai dentro una finestra Electron
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      openExternal(url);
    }
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function openExternal(url) {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url);
}

/* ---------- menu ---------- */

// voci del menu: chiavi "menu.*" dei file in data/i18n (lib/i18n.js), ripiego inglese

function buildMenu(lang) {
  const t = i18n.section('menu.', lang); // ripiego inglese per le lingue non tradotte
  const send = (msg) => () => win && win.webContents.send('menu', msg);
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: t.file,
      submenu: [
        { label: t.open, accelerator: 'CmdOrCtrl+O', click: send('open3mf') },
        { label: t.model, accelerator: 'CmdOrCtrl+Shift+O', click: send('openModel') },
        { type: 'separator' },
        { label: t.bambu, click: send('locateBambu') },
        { label: t.folder, click: () => shell.openPath(app.getPath('userData')) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { label: t.quit, role: 'quit' },
      ],
    },
    {
      label: t.edit,
      submenu: [
        { label: t.undo, role: 'undo' }, { label: t.redo, role: 'redo' }, { type: 'separator' },
        { label: t.cut, role: 'cut' }, { label: t.copy, role: 'copy' }, { label: t.paste, role: 'paste' },
        { label: t.selectAll, role: 'selectAll' },
      ],
    },
    {
      label: t.view,
      submenu: [
        { label: t.reload, role: 'reload' }, { type: 'separator' },
        { label: t.zoomReset, role: 'resetZoom' }, { label: t.zoomIn, role: 'zoomIn' }, { label: t.zoomOut, role: 'zoomOut' },
        { type: 'separator' },
        { label: t.fullscreen, role: 'togglefullscreen' },
        { label: t.devtools, role: 'toggleDevTools' },
      ],
    },
    {
      label: t.help,
      submenu: [
        { label: 'Instagram', click: () => openExternal(Author.instagram) },
        { label: 'Telegram', click: () => openExternal(Author.telegram) },
        { label: 'MakerWorld', click: () => openExternal(Author.makerworld) },
        { label: 'YouTube', click: () => openExternal(Author.youtube) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ---------- IPC ---------- */

function registerIPC() {
  // "Riavvia e aggiorna": chiude l'app, installa in silenzio e la riapre
  ipcMain.handle('update:install', () => {
    if (updater) setImmediate(() => updater.quitAndInstall(true, true));
  });
  ipcMain.handle('app:info', () => ({
    platform: process.platform,
    version: app.getVersion(),
    locale: app.getLocale(),
    bambu: slicer.findBambu(state.bambuPath) || '',
    userData: app.getPath('userData'),
    github: !!Author.githubClientId, // pulsante «Accedi con GitHub» per i contributori
  }));

  // il renderer segnala di essere pronto: gli si passa quanto arrivato prima
  ipcMain.handle('app:ready', () => {
    const out = { pro: pendingPro, files: pendingFiles.slice() };
    pendingPro = false;
    pendingFiles = [];
    return out;
  });

  // codice Pro e chiave di licenza restano nel processo principale: al renderer arriva
  // solo «Pro sì/no», e quello che il renderer salva non li tocca (incollare "pro": true
  // nello store non basta)
  const forRenderer = (st) => {
    const { proKey: _k, proGitHub: _g, ...s } = st;
    return { ...s, pro: isPro(st) };
  };
  ipcMain.handle('store:load', () => forRenderer(state));
  ipcMain.handle('store:save', (_e, patch) => {
    const { pro: _ignored, proKey: _ignored2, proGitHub: _ignored3, ...rest } = patch || {};
    return forRenderer(patchState(rest));
  });
  // liste di fabbrica: servono ai pulsanti "ripristina predefiniti" e ai preset materiali
  ipcMain.handle('store:defaults', () => ({
    materials: store.defaultMaterials(),
    printers: store.defaultPrinters(),
    presets: store.presets(),
  }));

  // lingue e testi per il renderer, letti da data/i18n: servono già mentre la pagina
  // carica i suoi script, per questo la richiesta è sincrona (vedi preload.js)
  ipcMain.on('i18n:data', (e) => {
    e.returnValue = i18n.get();
  });
  // contributori e watt misurati/stimati (ringraziamenti e inviti a contribuire)
  ipcMain.on('community:data', (e) => {
    e.returnValue = community.get();
  });

  ipcMain.handle('menu:lang', (_e, lang) => {
    buildMenu(lang);
    return true;
  });

  ipcMain.handle('files:pick3mf', async () => {
    const r = await dialog.showOpenDialog(win, {
      filters: [{ name: '3MF', extensions: ['3mf'] }],
      properties: ['openFile', 'multiSelections'],
    });
    return r.canceled ? [] : r.filePaths;
  });

  ipcMain.handle('files:pickModel', async () => {
    const r = await dialog.showOpenDialog(win, {
      filters: [{ name: 'STL · OBJ · STEP', extensions: ['stl', 'obj', 'step', 'stp'] }],
      properties: ['openFile'],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('files:locateBambu', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Bambu Studio',
      filters: isWin ? [{ name: 'Bambu Studio', extensions: ['exe'] }] : [],
      properties: ['openFile'],
    });
    if (!r.canceled && r.filePaths[0]) patchState({ bambuPath: r.filePaths[0] });
    return { bambu: slicer.findBambu(state.bambuPath) || '' };
  });

  ipcMain.handle('threemf:analyze', (_e, file) => threemf.analyze(file));
  ipcMain.handle('threemf:thumbnails', (_e, file) => threemf.thumbnails(file));
  ipcMain.handle('slicer:slice', (_e, file, plates, printerName) =>
    slicer.slice(file, {
      ...slicerOpts(typeof printerName === 'string' ? printerName : undefined),
      plates: Array.isArray(plates) ? plates : [],
      onProgress: (done, total) => { if (win) win.webContents.send('slice-progress', { done, total }); },
    }));
  ipcMain.handle('slicer:cancel', () => slicer.cancel());
  ipcMain.handle('slicer:status', () => ({ bambu: slicer.findBambu(state.bambuPath) || '' }));
  // apre il 3mf nello slicer della famiglia Orca indicato (flusso manuale U1/Elegoo)
  ipcMain.handle('slicer:openIn', (_e, engine, file) => {
    const isMacHere = process.platform === 'darwin';
    const CANDS = {
      elegoo: isMacHere
        ? ['/Applications/ElegooSlicer.app', '/Applications/Elegoo Slicer.app']
        : [path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'ELEGOOSlicer', 'elegoo-slicer.exe'),
           path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'ElegooSlicer', 'elegoo-slicer.exe')],
      snapmaker: isMacHere
        ? ['/Applications/Snapmaker Orca.app', '/Applications/Snapmaker_Orca.app']
        : [path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Snapmaker Orca', 'snapmaker-orca.exe')],
      orca: isMacHere
        ? ['/Applications/OrcaSlicer.app']
        : [path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'OrcaSlicer', 'orca-slicer.exe')],
    };
    const app2 = (CANDS[engine] || []).find((p) => fs.existsSync(p));
    if (!app2) return false;
    const { spawn } = require('child_process');
    if (isMacHere) spawn('open', ['-a', app2, file], { detached: true, stdio: 'ignore' }).unref();
    else spawn(app2, [file], { detached: true, stdio: 'ignore' }).unref();
    return true;
  });

  /** mesh dal disco: lo STEP passa da Bambu Studio, STL/OBJ si leggono diretti */
  ipcMain.handle('mesh:read', async (_e, file) => {
    const ext = path.extname(file).toLowerCase();
    let src = file;
    let tmpDir = null;
    if (ext === '.step' || ext === '.stp') {
      const stl = await slicer.stepToSTL(file, slicerOpts());
      if (!stl) return { error: slicer.findBambu(state.bambuPath) ? 'stepFail' : 'noBambu' };
      src = stl;
      tmpDir = path.dirname(stl);
    }
    try {
      const data = fs.readFileSync(src);
      return {
        name: path.basename(file),
        ext: path.extname(src).toLowerCase().replace('.', ''),
        buffer: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      };
    } catch {
      return { error: 'readFail' };
    } finally {
      if (tmpDir) slicer.cleanup(tmpDir);
    }
  });

  /** slicing della posa scelta: la mesh orientata arriva già in STL binario */
  ipcMain.handle('slicer:sliceSTL', async (_e, { name, buffer }) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'printcost-mesh-'));
    const file = path.join(dir, `${String(name || 'model').replace(/[^\w.-]+/g, '_')}.stl`);
    try {
      fs.writeFileSync(file, Buffer.from(buffer));
      return await slicer.sliceRaw(file, slicerOpts());
    } catch {
      return { error: 'sliceFail' };
    } finally {
      slicer.cleanup(dir);
    }
  });

  // codice Pro del bot (verifica offline) oppure chiave di licenza Polar (online)
  ipcMain.handle('pro:code', async (_e, code) => {
    if (pro.validPro(code)) {
      patchState({ pro: String(code).trim() });
      return { ok: true };
    }
    if (!license.isKey(code)) return { ok: false, reason: 'bad' };
    const r = await license.activate(code, `3D Print Cost · ${platformName()}`);
    if (r.ok) patchState({ proKey: r.proKey });
    return { ok: r.ok, reason: r.reason };
  });
  // contributori: accesso con GitHub. start chiede il codice da mostrare nella finestra,
  // copy e open sono i suoi pulsanti, wait aspetta l'autorizzazione e controlla l'elenco
  ipcMain.handle('pro:githubStart', async () => {
    if (ghFlow) ghFlow.cancelled = true;
    ghFlow = null;
    const flow = await github.start();
    if (flow.error) return { error: flow.error };
    ghFlow = flow;
    return { code: flow.code, url: flow.url };
  });
  ipcMain.handle('pro:githubCopy', () => {
    if (ghFlow) clipboard.writeText(ghFlow.code);
    return !!ghFlow;
  });
  ipcMain.handle('pro:githubOpen', () => {
    if (ghFlow) openExternal(ghFlow.url);
    return !!ghFlow;
  });
  ipcMain.handle('pro:githubCancel', () => {
    if (ghFlow) ghFlow.cancelled = true;
    ghFlow = null;
    return true;
  });
  ipcMain.handle('pro:githubWait', async () => {
    const flow = ghFlow;
    if (!flow) return { ok: false, reason: 'expired' };
    const r = await github.wait(flow, fetch, undefined, () => flow.cancelled);
    if (flow.cancelled) return { ok: false, reason: 'cancelled' };
    ghFlow = null;
    if (r.error) return { ok: false, reason: r.error };
    const c = await github.claim(r.token);
    if (c.ok) patchState({ proGitHub: c.proGitHub });
    return { ok: c.ok, reason: c.reason, login: c.login };
  });
  ipcMain.handle('pro:openBot', () => {
    openExternal(Author.telegramProBot);
    return true;
  });
  ipcMain.handle('pro:openCard', () => {
    openExternal(Author.proCardPage);
    return true;
  });

  ipcMain.handle('shell:open', (_e, url) => {
    openExternal(url);
    return true;
  });

  /** logo per il preventivo (v1.3): l'immagine diventa un data URL nello store,
      così il preventivo resta autonomo anche se il file originale sparisce */
  ipcMain.handle('quote:pickLogo', async () => {
    const r = await dialog.showOpenDialog(win, {
      filters: [{ name: 'PNG · JPG · SVG · WebP', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    try {
      const p = r.filePaths[0];
      const data = fs.readFileSync(p);
      if (data.length > 2 * 1024 * 1024) return { error: 'big' };
      const ext = path.extname(p).toLowerCase().replace('.', '');
      // l'SVG resta vettoriale e nitido anche nel PDF (in un <img> i suoi script non girano)
      const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' }[ext] || 'image/png';
      return `data:${mime};base64,${data.toString('base64')}`;
    } catch {
      return null;
    }
  });

  /** export PDF del preventivo (v1.3): l'HTML arriva pronto dal renderer e si
      stampa da una finestra nascosta, così la pagina dell'app non c'entra nulla */
  ipcMain.handle('quote:exportPDF', async (_e, name, html) => {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: String(name || 'preventivo.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return false;
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html)));
      const pdf = await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
      fs.writeFileSync(r.filePath, pdf);
      return true;
    } catch {
      return false;
    } finally {
      w.destroy();
    }
  });

  /** export CSV del registro costi (v1.3): il testo arriva pronto dal renderer */
  ipcMain.handle('history:exportCSV', async (_e, name, text) => {
    const r = await dialog.showSaveDialog(win, {
      defaultPath: String(name || 'storico.csv'),
      filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (r.canceled || !r.filePath) return false;
    try {
      // BOM: così Excel riconosce l'UTF-8 senza chiedere nulla
      fs.writeFileSync(r.filePath, '\uFEFF' + String(text), 'utf8');
      return true;
    } catch {
      return false;
    }
  });
}

/* ---------- avvio ---------- */

// una sola istanza: serve al deep-link del codice Pro e ai file aperti con l'app
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    handleArgv(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  // macOS consegna deep-link e file con eventi dedicati
  app.on('open-url', (e, url) => {
    e.preventDefault();
    handleProURL(url);
    if (win) win.focus();
  });
  app.on('open-file', (e, file) => {
    e.preventDefault();
    if (win) win.webContents.send('open-files', [file]);
    else pendingFiles.push(file);
  });

  app.whenReady().then(() => {
    nativeTheme.themeSource = 'dark'; // l'interfaccia è disegnata solo in scuro
    loadState();

    // protocollo printcost:// (l'installer NSIS lo registra anche a livello di sistema).
    // MAI su macOS: lì il gestore è l'app nativa e registrarsi qui glielo ruberebbe,
    // facendo aprire i link del codice Pro nell'app sbagliata.
    if (!isMac && !app.isDefaultProtocolClient(Author.urlScheme)) {
      if (isWin && !app.isPackaged && process.argv[1]) {
        app.setAsDefaultProtocolClient(Author.urlScheme, process.execPath, [path.resolve(process.argv[1])]);
      } else {
        app.setAsDefaultProtocolClient(Author.urlScheme);
      }
    }

    registerIPC();
    buildMenu(state.lang || (app.getLocale() || 'en').slice(0, 2));
    createWindow();
    handleArgv(process.argv.slice(1));
    startUpdates();
    setTimeout(recheckProKey, 4000);

    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });

  app.on('window-all-closed', () => app.quit());
  // uscendo durante uno slicing, Bambu Studio non resta acceso da solo in sottofondo
  app.on('before-quit', () => slicer.cancel());
}
