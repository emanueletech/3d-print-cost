/*
 * Costo Stampa 3D — renderer.
 * Stesso modello di costo e stesse sezioni dell'app macOS (App.swift/Views.swift),
 * riscritte per Electron così girano identiche su Windows.
 */
'use strict';

// racchiuso in una funzione: nel renderer gli script condividono lo scope globale
// (window.api e window.MeshLib sono già lì e i nomi si scontrerebbero)
(() => {

  const { tr, fmt, LANGS } = window.I18N;
  const api = window.api;
  const $ = (sel, root = document) => root.querySelector(sel);

  /* ---------- costanti ---------- */

  const CURRENCIES = {
    eur: { symbol: '€', code: 'EUR', locale: 'it-IT', rate: 1.0 },
    gbp: { symbol: '£', code: 'GBP', locale: 'en-GB', rate: 0.8532 },
    usd: { symbol: '$', code: 'USD', locale: 'en-US', rate: 1.1392 },
    chf: { symbol: 'CHF', code: 'CHF', locale: 'de-CH', rate: 0.9295 },
  };

  const SECTIONS = [
    { id: 'overview', key: 'nOverview', icon: '▦', group: 'project' },
    { id: 'files', key: 'nFiles', icon: '🗂', group: 'project' },
    { id: 'orient', key: 'nOrient', icon: '🧭', group: 'project' },
    { id: 'colors', key: 'nColors', icon: '🎨', group: 'project' },
    { id: 'plates', key: 'nPlates', icon: '🧩', group: 'project' },
    { id: 'history', key: 'nHistory', icon: '📒', group: 'project' },
    { id: 'quote', key: 'nQuote', icon: '🧾', group: 'project' },
    { id: 'materials', key: 'nMaterials', icon: '🧵', group: 'settings' },
    { id: 'printers', key: 'nPrinters', icon: '🖨', group: 'settings' },
    { id: 'setup', key: 'nSetup', icon: '⚙️', group: 'settings' },
  ];

  const AUTHOR = {
    instagram: 'https://www.instagram.com/emanuele_tech',
    telegram: 'https://t.me/emanueletech',
    makerworld: 'https://makerworld.com/en/@Emanuele_tech',
    youtube: 'https://youtube.com/@emanuele_tech',
  };
  const AMAZON_TAG = 'emanueleesp-21';

  /* contribuire ai dati con una pull request: le sezioni della guida CONTRIBUTING.md,
     in italiano per chi usa l'app in italiano (come Community in native/Sources/Community.swift) */
  const REPO = 'https://github.com/emanueletech/3d-print-cost';
  const guide = (it, en) => `${REPO}/blob/main/CONTRIBUTING.md#${M.lang === 'it' ? it : en}`;
  const GUIDE = {
    printer: () => guide('aggiungi-la-tua-stampante-in-5-minuti', 'add-your-printer-in-5-minutes'),
    watts: () => guide('correggere-un-valore-che-cè-già', 'fixing-a-value-thats-already-there'),
    brand: () => guide('aggiungere-o-correggere-una-marca-di-filamento', 'add-or-fix-a-filament-brand'),
    lang: () => guide('tradurre-lapp', 'translate-the-app'),
    home: () => guide('-italiano', '-english'),
  };
  // chi ha contribuito e quali watt sono misurati (lib/community.js)
  const COMMUNITY = (window.api && window.api.community) || { printers: {}, filaments: {}, languages: {} };
  const SETUP_MIN = 8; // minuti di riscaldamento/calibrazione risparmiati per avvio evitato
  // un piatto accorpato non dovrebbe superare queste soglie (oltre, i pezzi difficilmente ci stanno)
  const MERGE_MAX_H = 8;
  const MERGE_MAX_G = 400;

  /* ---------- stato ---------- */

  const M = {
    section: 'overview',
    lang: 'it',
    store: null,
    files: [],
    busy: null,
    bambu: '',
    // orientamento 3D
    meshName: null,
    baseMesh: null,
    mesh: null,
    poses: [],
    chosenPose: null,
    supportThreshold: 45,
    // preventivo (v1.3): il cliente è per-preventivo, non si salva nello store
    quoteClient: '',
    // nome dell'oggetto nel preventivo: vale solo per i file per cui è stato scritto
    quoteObject: '',
    quoteObjectFor: '',
  };

  let viewer = null;
  let seq = 0;

  /* ---------- utilità ---------- */

  const t = (k) => tr(k, M.lang);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function hms(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
  }

  /** formatta un importo in EUR nella valuta scelta (i prezzi interni restano in euro) */
  function eur(v) {
    const c = CURRENCIES[M.store.currency] || CURRENCIES.eur;
    const rate = Number(M.store.eurRate) || 1;
    try {
      return new Intl.NumberFormat(c.locale, { style: 'currency', currency: c.code }).format(v * rate);
    } catch {
      return `${c.symbol}${(v * rate).toFixed(2)}`;
    }
  }

  function num(v, fallback = 0) {
    const n = parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  }

  // palette ufficiale Bambu (data/filaments/bambu-lab.json): dà il nome commerciale a partire dall'esadecimale
  function filamentName(hex, type) {
    const kind = /matte/i.test(type) ? 'PLA Matte' : 'PLA Basic';
    const h = String(hex).toUpperCase();
    const p = (window.PRESETS || []).find((x) => x.brand === 'Bambu Lab' && x.type === kind && x.hex === h);
    return p ? p.colorName : hex;
  }

  function amazonURL(query) {
    const u = new URL('https://www.amazon.it/s');
    u.searchParams.set('k', query);
    u.searchParams.set('tag', AMAZON_TAG);
    return u.toString();
  }

  let persistTimer = null;
  function persist() {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => api.saveStore(M.store), 250);
  }

  /** avviso in basso; `mood` mette Nozzy accanto al testo (happy, sad...) */
  function toast(msg, spin = false) {
    const el = $('#toast');
    el.innerHTML = (spin ? '<span class="spin"></span>' : '') + esc(msg);
    el.hidden = false;
    clearTimeout(toast.timer);
    if (!spin) toast.timer = setTimeout(() => (el.hidden = true), 4000);
  }

  /* ---------- Nozzy in primo piano ----------
   * Quando Nozzy fa qualcosa (lavora, festeggia, si rattrista) sale al centro
   * della finestra e il resto dell'app si sfoca dietro di lui. */
  const stage = { mood: null, hide: 0, delay: 0 };
  function showStage(mood, title, sub = '', ms = 0) {
    const el = $('#stage');
    if (stage.mood !== mood) el.querySelector('.stage-nozzy').innerHTML = Nozzy.svg(mood);
    stage.mood = mood;
    el.querySelector('.stage-title').textContent = title;
    el.querySelector('.stage-sub').textContent = sub;
    el.className = `stage stage-${mood}`;
    // slicing in corso: tempo trascorso e «Annulla» (vedi sliceRun)
    if (mood === 'work' && M.slicing) sliceTick();
    else $('#stageCancel').hidden = true;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('on'));
    clearTimeout(stage.hide);
    if (ms) stage.hide = setTimeout(hideStage, ms);
  }
  function hideStage() {
    const el = $('#stage');
    clearTimeout(stage.hide);
    stage.mood = null;
    el.classList.remove('on');
    setTimeout(() => { if (!stage.mood) el.hidden = true; }, 220);
  }

  /** lavoro in corso: Nozzy stampa in primo piano (dopo un attimo, così i caricamenti lampo non lampeggiano) */
  function setBusy(text) {
    M.busy = text;
    clearTimeout(stage.delay);
    if (!text) {
      if (stage.mood === 'work') hideStage();
      return;
    }
    if (stage.mood === 'work') showStage('work', text);
    else stage.delay = setTimeout(() => M.busy && showStage('work', M.busy), 250);
  }

  /* ---------- slicing con Bambu Studio: tempo trascorso e «Annulla» ---------- */

  function sliceTick() {
    const sl = M.slicing;
    if (!sl || stage.mood !== 'work') return;
    const s = Math.floor((Date.now() - sl.start) / 1000);
    const clock = `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    $('#stage .stage-sub').textContent = sl.plates > 1 ? `${fmt(t('busyPlates'), sl.plates)} · ${clock}` : clock;
    const btn = $('#stageCancel');
    btn.textContent = t(sl.cancelling ? 'sliceCancelling' : 'sliceCancel');
    btn.disabled = !!sl.cancelling;
    btn.hidden = false;
  }
  /** esegue uno slicing mostrando Nozzy al lavoro, il tempo che passa e «Annulla» */
  async function sliceRun(label, plates, fn) {
    M.busyBase = label;
    M.slicing = { start: Date.now(), plates, timer: setInterval(sliceTick, 1000) };
    setBusy(label);
    try {
      return await fn();
    } finally {
      clearInterval(M.slicing.timer);
      M.slicing = null;
      M.busyBase = null;
      setBusy(null);
    }
  }
  /** esiti dello slicing che non sono un errore del file: true se già gestiti */
  function sliceStopped(res, name) {
    if (res.error === 'cancelled') { toast(t('sliceCancelled')); return true; }
    if (res.error === 'sliceTimeout') { oops(fmt(t('errSliceTimeout'), name)); return true; }
    return false;
  }

  /** errori: Nozzy è triste */
  const oops = (msg) => showStage('sad', msg, t('nozzyTap'), 4500);
  /** costo pronto: Nozzy festeggia */
  const cheer = (what) => showStage('happy', fmt(t('nozzyCost'), eur(costBreakdown().total)), what, 2600);
  /** schermata vuota con Nozzy */
  const emptyNozzy = (text) => `<div class="empty"><div class="nozzy-empty">${Nozzy.svg('idle')}</div>${esc(text)}</div>`;

  /* ---------- modello di costo ---------- */

  const loadedFiles = () => M.files.filter((f) => f.analysis);
  const includedPlates = () =>
    loadedFiles().flatMap((f) => f.analysis.plates.filter((p) => !f.excluded.has(p.index)));

  const totalSeconds = () => includedPlates().reduce((s, p) => s + p.seconds, 0);
  const totalGrams = () => includedPlates().reduce((s, p) => s + p.grams, 0);
  const totalPlates = () => includedPlates().length;
  const totalHours = () => totalSeconds() / 3600;

  const perColorOf = (plates) => {
    const per = {};
    for (const p of plates)
      for (const [k, g] of Object.entries(p.colorGrams || {})) per[k] = (per[k] || 0) + g;
    return per;
  };

  /** colori del progetto; le bobine da comprare tengono conto della scorta (StockLib) */
  function colorRows() {
    const rows = Object.entries(perColorOf(includedPlates()))
      .map(([k, grams]) => {
        const [hex, type = 'PLA Basic'] = k.split('|');
        return { hex, type, grams, name: filamentName(hex, type) };
      })
      .sort((a, b) => b.grams - a.grams);
    return StockLib.need(rows, materialFor);
  }

  const totalSpools = () => colorRows().reduce((s, r) => s + r.spools, 0);

  /** prezzo per bobina: gli sconti quantità Bambu scattano sul totale bobine */
  function unitPrice() {
    const s = M.store;
    const tier = () => {
      const n = totalSpools();
      if (n >= 10) return [0.5, t('t10')];
      if (n >= 6) return [0.55, t('t6')];
      if (n >= 4) return [0.65, t('t4')];
      return [1.0, t('full')];
    };
    if (s.source === 'other') return { price: num(s.otherPrice), label: s.otherBrand || t('srcOther') };
    const [mult, label] = tier();
    const base = s.source === 'bambuSpool' ? num(s.spoolPrice) : num(s.msrp);
    return { price: base * mult, label: `${s.source === 'bambuSpool' ? t('srcSpool') : t('srcRefill')} · ${label}` };
  }

  const filamentCost = () => totalSpools() * unitPrice().price;
  const kWhUsed = () => (totalSeconds() / 3600) * selectedPrinter().watts / 1000;
  const energyCost = () => kWhUsed() * num(M.store.kwh);

  function selectedPrinter() {
    const list = M.store.printers;
    return list.find((p) => p.name === M.store.selPrinter) || list[0] || { name: '—', watts: 120, wearPerHour: 0, setupCost: 0 };
  }

  function hexToRGB(hex) {
    let s = String(hex).replace('#', '').trim();
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    if (s.length !== 6) return null;
    const v = parseInt(s, 16);
    return Number.isFinite(v) ? [(v >> 16) & 255, (v >> 8) & 255, v & 255] : null;
  }

  /**
   * Materiale abbinato a un colore del progetto: match esatto sull'esadecimale,
   * altrimenti il colore più vicino (preferendo lo stesso tipo) entro una soglia.
   */
  function materialFor(hex, type) {
    const up = String(hex).toUpperCase();
    const mats = M.store.materials;
    const exact = mats.find((m) => m.colorHex.toUpperCase() === up && m.type === type);
    if (exact) return exact;
    const sameHex = mats.find((m) => m.colorHex.toUpperCase() === up);
    if (sameHex) return sameHex;

    const c = hexToRGB(up);
    if (!c) return null;
    let best = null;
    for (const m of mats) {
      const mc = hexToRGB(m.colorHex);
      if (!mc) continue;
      let d = (c[0] - mc[0]) ** 2 + (c[1] - mc[1]) ** 2 + (c[2] - mc[2]) ** 2;
      if (m.type !== type) d += 1200; // penalità per tipo diverso
      if (!best || d < best.d) best = { m, d };
    }
    return best && best.d < 4800 ? best.m : null;
  }

  function effectiveCostPerKg(m) {
    const sale = num(m.salePrice, 0);
    const list = num(m.costPerKg, 0);
    return sale > 0 && sale < list ? sale : list;
  }
  const onSale = (m) => num(m.salePrice, 0) > 0 && num(m.salePrice, 0) < num(m.costPerKg, 0);

  function fallbackCostPerKg() {
    const s = M.store;
    if (s.source === 'bambuSpool') return num(s.spoolPrice);
    if (s.source === 'other') return num(s.otherPrice);
    return num(s.msrp);
  }

  /** Costo reale della stampa: materiale consumato + energia + usura + setup + fallimenti. */
  function costBreakdown() {
    const b = { material: 0, energy: 0, wear: 0, setup: 0, failure: 0, spools: 0 };
    for (const r of colorRows()) {
      const m = materialFor(r.hex, r.type);
      b.material += (r.grams / 1000) * (m ? effectiveCostPerKg(m) : fallbackCostPerKg());
    }
    b.energy = energyCost();
    const p = selectedPrinter();
    b.wear = totalHours() * num(p.wearPerHour);
    b.setup = totalPlates() * num(p.setupCost);
    b.base = b.material + b.energy + b.wear + b.setup;
    b.failure = (b.base * num(M.store.failurePct)) / 100;
    b.total = b.base + b.failure;
    b.spools = filamentCost();
    return b;
  }

  /**
   * piatti leggeri dello stesso colore accorpabili su un piatto: se il file dice quanto
   * spazio occupano i pezzi (plate_N.json) si dispongono davvero sul piatto della sua
   * stampante (PlateFit); altrimenti la stima di prima, ~3 piatti piccoli per piatto.
   */
  function mergeAdvice() {
    const out = [];
    const limits = { maxSeconds: MERGE_MAX_H * 3600, maxGrams: MERGE_MAX_G };
    for (const f of loadedFiles()) {
      const bed = window.PlateFit.bedFor(f.analysis.printer || selectedPrinter().name);
      const groups = {};
      for (const p of f.analysis.plates) {
        if (f.excluded.has(p.index)) continue;
        if (p.seconds > MERGE_MAX_H * 3600 * 0.75 || p.grams > MERGE_MAX_G * 0.75) continue; // piatto già pieno
        const key = Object.keys(p.colorGrams).sort().join('+') || 'x';
        (groups[key] = groups[key] || []).push(p);
      }
      for (const [key, plates] of Object.entries(groups)) {
        if (plates.length < 2) continue;
        const secs = plates.reduce((s, p) => s + p.seconds, 0);
        const grams = plates.reduce((s, p) => s + p.grams, 0);
        const packed = window.PlateFit.pack(plates, bed, limits);
        const target = packed != null ? packed
          : Math.max(1, Math.ceil(plates.length / 3), Math.ceil(secs / limits.maxSeconds), Math.ceil(grams / MERGE_MAX_G));
        if (target >= plates.length) continue;
        out.push({
          file: f.name.replace(/\.3mf$/i, ''),
          colors: key === 'x' ? [] : key.split('+'),
          from: plates.map((p) => p.index),
          to: target,
          saved: (plates.length - target) * SETUP_MIN,
          bed: packed != null ? bed : null, // spazio controllato su questo piatto
        });
      }
    }
    return out.sort((a, b) => b.saved - a.saved);
  }

  /* ---------- caricamento file ---------- */

  async function addPaths(paths) {
    for (const p of paths) {
      if (!/\.3mf$/i.test(p)) continue;
      const name = p.split(/[\\/]/).pop();
      if (M.files.some((f) => f.path === p)) {
        toast(fmt(t('errAlready'), name));
        continue;
      }
      const res = await api.analyze(p);
      if (res.error === 'not3mf') {
        oops(fmt(t('errNot3mf'), name));
        continue;
      }
      const file = {
        id: ++seq,
        name,
        path: p,
        analysis: res.error ? null : res,
        excluded: new Set(),
        toSlice: new Set(),
        thumbs: [],
      };
      M.files.push(file);
      if (res.error === 'notSliced') toast(fmt(t('errNotSliced'), name));
      else cheer(name);
      // un file nuovo porta dritti dove si lavora: File & Slicing
      setSection('files');
      // le anteprime dei piatti arrivano dopo, senza bloccare l'interfaccia
      api.thumbnails(p).then((thumbs) => {
        file.thumbs = thumbs || [];
        if (M.section === 'files') render();
      });
      M.store.starLoads = (M.store.starLoads || 0) + 1;
      persist();
    }
    maybeAskStar();
  }

  /* ---------- stella su GitHub: una richiesta sola, dopo qualche progetto ---------- */

  const STAR_AFTER = 5; // file caricati prima di chiedere
  const STAR_LATER = 10; // con «Più tardi» si richiede dopo altri 10 file
  function maybeAskStar() {
    const st = M.store;
    if (st.starDone || M.gh || M.star) return;
    if ((st.starLoads || 0) < (st.starAskAt || STAR_AFTER)) return;
    // dopo che il file è sullo schermo, non sopra il caricamento
    setTimeout(() => {
      if (M.gh || M.star || M.store.starDone) return;
      M.star = true;
      renderStar();
    }, 1600);
  }
  function renderStar() {
    const el = $('#starsheet');
    el.innerHTML = `<div class="ghbox" role="dialog" aria-modal="true" aria-label="${esc(t('starTitle'))}">
      <div class="ghtalk"><div class="ghnozzy">${Nozzy.svg('happy')}</div><div class="ghsay">${esc(t('starSay'))}</div></div>
      <div class="ghcard starcard">
        <div class="ghhead"><span class="ghmark">${BRAND_ICONS.github}</span><div>
          <div class="ghtitle">${esc(t('starTitle'))}</div></div></div>
        <p class="ghresult">${esc(t('starText'))}</p>
        <div class="ghbuttons">
          <button class="btn linkish" data-act="starNever">${esc(t('starNever'))}</button>
          <button class="btn" data-act="starLater">${esc(t('starLater'))}</button>
          <button class="btn primary" data-act="starGo">⭐ ${esc(t('starGo'))}</button>
        </div>
      </div></div>`;
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('on'));
  }
  /** chiude la richiesta: `done` = non chiedere più, altrimenti si richiede più avanti */
  function starClose(done) {
    if (!M.star) return;
    M.star = false;
    if (done) M.store.starDone = true;
    else M.store.starAskAt = (M.store.starLoads || 0) + STAR_LATER;
    persist();
    const el = $('#starsheet');
    el.classList.remove('on');
    setTimeout(() => { if (!M.star) el.hidden = true; }, 220);
  }

  async function sliceFile(file, fresh = false) {
    // file già slicato → giro incrementale: si aggiungono i piatti scelti tra quelli spenti.
    // `fresh` rislica tutto da capo coi parametri attuali (stampante/ugello/layer).
    const incremental = !fresh && !!file.analysis;
    let sel;
    if (incremental) {
      sel = [...(file.toSlice || [])].sort((a, b) => a - b);
      if (!sel.length) return;
    } else {
      // si slicano solo i piatti selezionati tra le anteprime (tutti, se tutti spuntati)
      sel = [];
      for (let i = 1; i <= file.thumbs.length; i++) if (!file.excluded.has(i)) sel.push(i);
    }
    // stampante non Bambu selezionata: i numeri escono comunque dal profilo H2C — dirlo subito
    const spSpec = selectedPrinter().slicing;
    if (spSpec && spSpec.engine !== 'bambu')
      toast(fmt(t('sliceOtherNote'), selectedPrinter().name, slicerAppName(spSpec.engine)));
    const nPlates = sel.length || (file.analysis ? 0 : file.thumbs.length);
    const res = await sliceRun(fmt(t('busy'), file.name), nPlates, () => api.slice(file.path, sel));
    if (sliceStopped(res, file.name)) return;
    if (res.error === 'noBambu') return oops(t('bambuMissing'));
    if (res.error) return oops(fmt(t('errSliceFail'), file.name));
    if (incremental) {
      file.toSlice = new Set();
      const cur = file.analysis;
      cur.plates = cur.plates.concat(res.plates).sort((a, b) => a.index - b.index);
      cur.seconds += res.seconds;
      cur.grams += res.grams;
      for (const [k, g] of Object.entries(res.perColor)) cur.perColor[k] = (cur.perColor[k] || 0) + g;
      const okIdx = new Set(res.plates.map((p) => p.index));
      cur.failed = [...new Set([...(cur.failed || []).filter((n) => !okIdx.has(n)), ...(res.failed || [])])].sort((a, b) => a - b);
    } else {
      file.analysis = res;
    }
    if (res.failed && res.failed.length) oops(fmt(t('platesFailed'), res.failed.join(', ')));
    else cheer(fmt(t('okSliced'), file.name));
    render();
  }

  /* ---------- confronto stampanti (v1.3) ---------- */

  /** stampanti Bambu proponibili come secondo termine di confronto */
  const compareTargets = () =>
    M.store.printers.filter((p) => p.slicing && p.slicing.engine === 'bambu' && p.name !== selectedPrinter().name);

  /** scelta della stampante con cui confrontare il file */
  function showComparePicker(file) {
    const targets = compareTargets();
    if (!targets.length) return;
    const ov = document.createElement('div');
    ov.className = 'pop-overlay';
    ov.innerHTML = `<div class="pop-card cmp-pick">
      <div class="k">⇄ ${esc(t('cmpTitle'))}</div>
      <div class="note">${esc(fmt(t('cmpHint'), selectedPrinter().name))}</div>
      <label class="field"><span>${esc(t('cmpWith'))}</span>
        <select id="cmpSel">${targets.map((p) => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select></label>
      <button class="btn primary" id="cmpGo">${esc(t('cmpRun'))}</button></div>`;
    ov.addEventListener('click', (e) => {
      if (e.target === ov) ov.remove();
    });
    $('#cmpGo', ov).addEventListener('click', () => {
      const name = $('#cmpSel', ov).value;
      ov.remove();
      runCompare(file, name);
    });
    document.body.appendChild(ov);
  }

  /** slice del file con i profili dell'altra stampante, poi tabella comparativa */
  async function runCompare(file, targetName) {
    const target = M.store.printers.find((p) => p.name === targetName);
    if (!target || !file.analysis) return;
    // stessi piatti dei numeri correnti: quelli con dati, non esclusi
    const sel = file.analysis.plates.filter((p) => !file.excluded.has(p.index)).map((p) => p.index);
    if (!sel.length) return;
    const res = await sliceRun(fmt(t('cmpBusy'), file.name, target.name), sel.length,
      () => api.slice(file.path, sel, target.name));
    if (sliceStopped(res, file.name)) return;
    if (res.error === 'noBambu') return oops(t('bambuMissing'));
    if (res.error || !res.plates || !res.plates.length) return oops(fmt(t('cmpFail'), target.name));
    showCompareResult(file, target, res);
  }

  /** costo dei piatti dati coi parametri di UNA stampante (kwh/fallimenti globali) */
  function sideBreakdown(plates, printer) {
    return window.CostLib.breakdown(plates, {
      watts: num(printer.watts),
      wearPerHour: num(printer.wearPerHour),
      setupCost: num(printer.setupCost),
      kwh: num(M.store.kwh),
      failurePct: num(M.store.failurePct),
      perKg: (hex, type) => {
        const m = materialFor(hex, type);
        return m ? effectiveCostPerKg(m) : fallbackCostPerKg();
      },
    });
  }

  function showCompareResult(file, target, res) {
    const cur = selectedPrinter();
    const a = sideBreakdown(file.analysis.plates.filter((p) => !file.excluded.has(p.index)), cur);
    const b = sideBreakdown(res.plates, target);

    const row = (k, va, vb, cls = '') =>
      `<tr class="${cls}"><td>${esc(t(k))}</td><td class="n">${esc(va)}</td><td class="n">${esc(vb)}</td></tr>`;
    const d = a.total - b.total;
    const even = Math.abs(d) < 0.005;
    const winA = !even && d < 0;
    const winB = !even && d > 0;

    const rows =
      row('thTime', hms(a.seconds), hms(b.seconds)) +
      row('thGrams', `${Math.round(a.grams)} g`, `${Math.round(b.grams)} g`) +
      row('kEnergy', `${a.kWh.toFixed(2)} kWh`, `${b.kWh.toFixed(2)} kWh`) +
      row('cMaterial', eur(a.material), eur(b.material)) +
      row('cEnergy', eur(a.energy), eur(b.energy)) +
      row('cWear', eur(a.wear), eur(b.wear)) +
      row('cSetup', eur(a.setup), eur(b.setup)) +
      row('cFailure', eur(a.failure), eur(b.failure)) +
      `<tr class="tot"><td><b>${esc(t('cTotal'))}</b></td>
        <td class="n b${winA ? ' green' : ''}">${esc(eur(a.total))}</td>
        <td class="n b${winB ? ' green' : ''}">${esc(eur(b.total))}</td></tr>`;

    // frase finale: chi fa risparmiare e quanto (percentuale sul totale più caro)
    let verdict;
    if (even) verdict = t('cmpEqual');
    else {
      const winner = winB ? target.name : cur.name;
      const pct = ((Math.abs(d) / Math.max(a.total, b.total)) * 100).toFixed(0);
      verdict = fmt(t('cmpSaves'), winner, eur(Math.abs(d)), pct);
    }
    const failNote = res.failed && res.failed.length
      ? `<div class="note warn">⚠️ ${esc(fmt(t('cmpFailed'), target.name, res.failed.join(', ')))}</div>`
      : '';

    const ov = document.createElement('div');
    ov.className = 'pop-overlay';
    ov.innerHTML = `<div class="pop-card cmp-card">
      <div class="k">⇄ ${esc(t('cmpTitle'))} — ${esc(file.name)}</div>
      <table class="tbl cmp"><thead><tr><th></th>
        <th class="n">${esc(cur.name)} <span class="dim">· ${esc(t('cmpCur'))}</span></th>
        <th class="n">${esc(target.name)}</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <div class="note verdict">${esc(verdict)}</div>${failNote}</div>`;
    ov.addEventListener('click', (e) => {
      if (e.target === ov) ov.remove();
    });
    document.body.appendChild(ov);
  }

  /* ---------- storico & registro costi (v1.3) ---------- */

  const locale = () => (LANGS.find((l) => l.id === M.lang) || {}).locale || 'en-US';
  // numeri brevi nel formato della lingua (0,75 in italiano, 0.75 in inglese)
  const nf = (v) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(v);

  /** salva nel registro i piatti dati (costo con la stampante selezionata) */
  function logEntry(name, plates) {
    if (!plates.length) return;
    const p = selectedPrinter();
    const b = sideBreakdown(plates, p);
    M.store.history.unshift({
      date: new Date().toISOString(),
      name,
      printer: p.name,
      plates: b.plates,
      grams: b.grams,
      seconds: b.seconds,
      material: b.material,
      energy: b.energy,
      wear: b.wear,
      setup: b.setup,
      failure: b.failure,
      total: b.total,
      // magazzino: i grammi escono dalla scorta; cancellando la voce tornano indietro
      stock: StockLib.consume(perColorOf(plates), materialFor),
    });
    persist();
    const out = M.store.history[0].stock.reduce((s, u) => s + u.kg, 0);
    toast(out > 0 ? fmt(t('histSavedStock'), `${Math.round(out * 1000)} g`) : t('histSaved'));
    render();
  }

  /** un'unica voce per tutto il progetto caricato (tutti i file, piatti inclusi) */
  function logProject() {
    const names = loadedFiles().map((f) => f.name.replace(/\.3mf$/i, ''));
    if (!names.length) return;
    const name = names.length <= 2 ? names.join(' + ') : `${names[0]} +${names.length - 1}`;
    logEntry(name, includedPlates());
  }

  /** registro → CSV (separatore ;, decimali col punto, intestazione localizzata) */
  function historyCSV() {
    const head = [t('thDate'), t('thFile'), t('pName'), t('thPlates'), t('hHours'), t('thGrams'),
      t('cMaterial'), t('cEnergy'), t('cWear'), t('cSetup'), t('cFailure'), t('cTotal')].join(';');
    const cell = (s) => String(s).replace(/;/g, ',');
    const rows = M.store.history.map((e) => [
      e.date.slice(0, 10), cell(e.name), cell(e.printer), e.plates,
      (e.seconds / 3600).toFixed(2), Math.round(e.grams),
      e.material.toFixed(2), e.energy.toFixed(2), e.wear.toFixed(2),
      e.setup.toFixed(2), e.failure.toFixed(2), e.total.toFixed(2),
    ].join(';'));
    return [head, ...rows].join('\n') + '\n';
  }

  async function exportHistory() {
    if (!M.store.history.length) return;
    const ok = await api.exportCSV(`${t('nHistory').toLowerCase().replace(/\s+/g, '-')}.csv`, historyCSV());
    if (ok) toast(t('histExported'));
  }

  function viewHistory() {
    const H = M.store.history;
    const toolbar = `<div class="toolbar">
      <button class="btn small primary" data-act="histSaveProj" ${loadedFiles().length ? '' : 'disabled'}>💾 ${esc(t('histSaveProj'))}</button>
      <button class="btn small" data-act="histExport" ${H.length ? '' : 'disabled'}>⇩ ${esc(t('histExport'))}</button>
    </div>`;
    if (!H.length)
      return `<div class="sub">${esc(t('sHistory'))}</div>${toolbar}${card(emptyNozzy(t('histEmpty')))}`;

    // totali per mese (chiave AAAA-MM, dal più recente)
    const months = new Map();
    for (const e of H) {
      const k = e.date.slice(0, 7);
      const mo = months.get(k) || { n: 0, seconds: 0, grams: 0, total: 0 };
      mo.n += 1; mo.seconds += e.seconds; mo.grams += e.grams; mo.total += e.total;
      months.set(k, mo);
    }
    const monthName = (k) => {
      const s = new Date(`${k}-01T12:00:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    };
    const monthRows = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0]))
      .map(([k, mo]) => `<tr><td>${esc(monthName(k))}</td><td class="n">${mo.n}</td>
        <td class="n">${(mo.seconds / 3600).toFixed(1)} h</td>
        <td class="n">${(mo.grams / 1000).toFixed(2)} kg</td>
        <td class="n b green">${esc(eur(mo.total))}</td></tr>`)
      .join('');

    const dateFmt = (iso) =>
      new Date(iso).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
    const entryRows = H.map((e, i) => `<tr>
        <td class="dim">${esc(dateFmt(e.date))}</td><td>${esc(e.name)}</td><td class="dim">${esc(e.printer)}</td>
        <td class="n">${e.plates}</td><td class="n">${esc(hms(e.seconds))}</td>
        <td class="n">${Math.round(e.grams)}</td><td class="n b">${esc(eur(e.total))}</td>
        <td class="n"><button class="x" data-histdel="${i}">✕</button></td></tr>`)
      .join('');

    return `<div class="sub">${esc(t('sHistory'))}</div>${toolbar}
      ${card(`<table class="tbl"><thead><tr><th>${esc(t('hMonth'))}</th><th class="n">${esc(t('hPrints'))}</th>
        <th class="n">${esc(t('thTime'))}</th><th class="n">${esc(t('thGrams'))}</th><th class="n">${esc(t('cTotal'))}</th></tr></thead>
        <tbody>${monthRows}</tbody></table>`, 'pad0')}
      ${card(`<table class="tbl"><thead><tr><th>${esc(t('thDate'))}</th><th>${esc(t('thFile'))}</th><th>${esc(t('pName'))}</th>
        <th class="n">${esc(t('thPlates'))}</th><th class="n">${esc(t('thTime'))}</th><th class="n">${esc(t('thGrams'))}</th>
        <th class="n">${esc(t('cTotal'))}</th><th></th></tr></thead>
        <tbody>${entryRows}</tbody></table>`, 'pad0')}`;
  }

  /* ---------- preventivo per clienti (v1.3) ---------- */

  /** prezzo del preventivo: il progetto caricato è un pezzo (calcolo in renderer/quote.js) */
  const quoteNumbers = () => QuoteLib.compute(M.store.quote, costBreakdown().total);

  /** nomi dei file caricati (senza .3mf): il nome dell'oggetto se non lo si cambia */
  const fileNames = () => loadedFiles().map((f) => f.name.replace(/\.3mf$/i, '')).join(', ');
  /** nome scritto nel preventivo, finché i file sono gli stessi; altrimenti i nomi dei file */
  const quoteObjectName = () => {
    const files = fileNames();
    return M.quoteObject.trim() && M.quoteObjectFor === files ? M.quoteObject.trim() : files;
  };

  /** corpo del preventivo: lo stesso markup fa da anteprima e da pagina PDF */
  function quoteInner() {
    const q = M.store.quote;
    const n = quoteNumbers();
    const names = quoteObjectName();
    const today = new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    const until = new Date(Date.now() + Math.max(1, num(q.validity, 30)) * 86400e3)
      .toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    const spec = (k, v) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`;
    const line = (k, v) => `<div class="qp-line"><span>${esc(k)}</span><b>${v < 0 ? '− ' : ''}${esc(eur(Math.abs(v)))}</b></div>`;

    // aspetto: grandezza e posizione del logo, colore di nome, righe e totale
    const accent = /^#[0-9a-f]{6}$/i.test(q.accent) ? q.accent : QP_ACCENT;
    const custom = accent.toLowerCase() !== QP_ACCENT;
    const size = Math.min(140, Math.max(28, num(q.logoSize, 52)));
    const pos = ['left', 'top', 'right'].includes(q.logoPos) ? q.logoPos : 'left';
    const logo = q.logo
      ? `<img class="qp-logo" src="${esc(q.logo)}" alt="" style="height:${size}px;max-width:${size * 3}px">` : '';
    const ident = `<div>
            <div class="qp-biz">${esc(q.biz || t('qBizPlaceholder'))}</div>
            ${q.contact ? `<div class="qp-contact">${esc(q.contact)}</div>` : ''}
          </div>`;
    const doc = `<div class="qp-doc"${custom ? ` style="color:${accent}"` : ''}>${esc(t('qTitle').toUpperCase())}</div>`;
    const head = pos === 'top'
      ? `${logo ? `<div class="qp-logo-top">${logo}</div>` : ''}<div class="qp-head"><div class="qp-ident">${ident}</div>${doc}</div>`
      : pos === 'right'
        ? `<div class="qp-head"><div class="qp-ident">${ident}</div><div class="qp-right">${logo}${doc}</div></div>`
        : `<div class="qp-head"><div class="qp-ident">${logo}${ident}</div>${doc}</div>`;

    return `<div class="qp${M.store.pro ? '' : ' wm'}" style="--qa:${accent}">
      ${head}
      <div class="qp-meta">${esc(t('thDate'))}: ${esc(today)} · ${esc(fmt(t('qValidUntil'), until))}${M.quoteClient ? ` · ${esc(t('qFor'))}: ${esc(M.quoteClient)}` : ''}</div>
      <table class="qp-specs">
        ${spec(t('qProject'), names || '—')}
        ${spec(t('thPlates'), String(totalPlates()))}
        ${spec(t('kTime'), hms(totalSeconds()))}
        ${spec(t('kMat'), `${Math.round(totalGrams())} g`)}
        ${n.qty > 1 ? spec(t('qPieces'), String(n.qty)) : ''}
      </table>
      ${q.detail
        ? line(t('qProduction'), n.production) +
          (n.labor > 0 ? line(fmt(t('qLaborLine'), `${nf(n.laborHours * n.qty)} h`), n.labor) : '') +
          (n.extra > 0 ? line(t('qExtraLine'), n.extra) : '') +
          // con la manodopera su una riga sua, il margine resta solo margine
          line(t(n.labor > 0 ? 'qMarginOnly' : 'qMarginLine'), n.margin) +
          (n.discount > 0 ? line(fmt(t('qDiscountLine'), nf(n.discountPct)), -n.discount) : '')
        : n.qty > 1 ? line(fmt(t('qPiecesLine'), String(n.qty), eur(n.perPiece)), n.perPiece * n.qty) : ''}
      ${n.shipping > 0 ? line(t('qShippingLine'), n.shipping) : ''}
      ${n.vatPct > 0 ? `<div class="qp-line qp-sub">${`<span>${esc(t('qNet'))}</span><b>${esc(eur(n.net))}</b>`}</div>` + line(fmt(t('qVatLine'), nf(n.vatPct)), n.vat) : ''}
      <div class="qp-total"><span>${esc(t('qTotal'))}</span><b>${esc(eur(n.final))}</b></div>
      ${n.qty > 1 ? `<div class="qp-per">${esc(fmt(t('qPerPiece'), eur(n.perPiece)))}${n.vatPct > 0 ? ` + ${esc(fmt(t('qVatLine'), nf(n.vatPct)))}` : ''}</div>` : ''}
      ${q.notes ? `<div class="qp-notes">${esc(q.notes)}</div>` : ''}
      ${M.store.pro ? '' : `<div class="qp-foot"><span class="qp-mark" aria-hidden="true">${QP_MARK}</span><span>${fmt(esc(t('qMadeWith')), '<b>3D Print Cost</b>')}</span></div>`}
    </div>`;
  }

  // marchio in fondo al preventivo: l'icona dell'app e «Generato con 3D Print Cost»
  const QP_MARK = window.Logo ? Logo.svg('icon', 'qpmark') : '';
  // filigrana: il logo, tenue, al centro del foglio, dietro alle cifre. Il marchio in
  // fondo si toglie ritagliando; questa no, senza tagliare via anche il preventivo
  const QP_WM = window.Logo
    ? `url("data:image/svg+xml,${encodeURIComponent(Logo.svg('h', 'qpwm').replace('</defs>', '</defs><g opacity=".07">').replace(/<\/svg>\s*$/, '</g></svg>'))}")`
    : 'none';
  const QP_ACCENT = '#22242b'; // colore predefinito del documento (lo stesso del testo)
  const QP_CSS = `
    .qp { background: #ffffff; color: #22242b; border-radius: 10px; padding: 34px 38px;
          font-family: "Segoe UI", -apple-system, Helvetica, Arial, sans-serif; font-size: 13px; }
    .qp.wm { background: #ffffff ${QP_WM} center 56% / 80% auto no-repeat; }
    .qp-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
    .qp-ident { display: flex; align-items: flex-start; gap: 14px; }
    .qp-logo { height: 52px; max-width: 150px; object-fit: contain; }
    .qp-logo-top { text-align: center; margin-bottom: 18px; }
    .qp-right { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
    .qp-biz { font-family: Georgia, "Times New Roman", serif; font-size: 21px; font-weight: 700; color: var(--qa); }
    .qp-contact { color: #6a7183; font-size: 11px; margin-top: 3px; white-space: pre-wrap; }
    .qp-doc { color: #9aa1b3; font-size: 12px; letter-spacing: 2.5px; font-weight: 600; }
    .qp-meta { color: #6a7183; font-size: 11px; margin: 14px 0 18px; border-top: 2px solid var(--qa); padding-top: 10px; }
    .qp-specs { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    .qp-specs td { padding: 6px 0; border-bottom: 1px solid #e6e8ee; }
    .qp-specs td:first-child { color: #6a7183; width: 40%; }
    .qp-line { display: flex; justify-content: space-between; padding: 6px 0; }
    .qp-line b { font-variant-numeric: tabular-nums; font-weight: 600; }
    .qp-total { display: flex; justify-content: space-between; align-items: baseline; margin-top: 8px;
                padding-top: 12px; border-top: 2px solid var(--qa); font-size: 16px; font-weight: 700; }
    .qp-total b { font-size: 22px; font-variant-numeric: tabular-nums; color: var(--qa); }
    .qp-sub { border-top: 1px solid #e6e8ee; margin-top: 6px; padding-top: 10px; }
    .qp-per { text-align: right; color: #6a7183; font-size: 11px; margin-top: 4px; }
    .qp-notes { margin-top: 20px; color: #6a7183; font-size: 11px; white-space: pre-wrap; }
    .qp-foot { margin-top: 26px; display: flex; align-items: center; gap: 7px; color: #9aa1b0; font-size: 10px; }
    .qp-foot b { color: #5b36f2; font-weight: 600; }
    .qp-mark svg { display: block; width: 16px; height: 16px; }`;

  /** pagina completa per la stampa in PDF (A4, sfondo bianco pieno) */
  function quoteDocHTML() {
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      html, body { margin: 0; padding: 0; background: #ffffff; }
      ${QP_CSS}
      .qp { border-radius: 0; padding: 52px 58px; }
    </style></head><body>${quoteInner()}</body></html>`;
  }

  async function exportQuote() {
    if (!loadedFiles().length) return;
    const ok = await api.exportQuotePDF(`${t('qTitle').toLowerCase()}.pdf`, quoteDocHTML());
    if (ok) toast(t('qExported'));
  }

  function viewQuote() {
    const q = M.store.quote;
    const seg = (mode, key) =>
      `<button class="seg${q.mode === mode ? ' on' : ''}" data-qmode="${mode}">${esc(t(key))}</button>`;
    // logo: caricato una volta, resta nello store come data URL
    const logoRow = q.logo
      ? `<div class="field"><span>${esc(t('qLogo'))}</span>
          <div class="logorow"><img class="logothumb" src="${esc(q.logo)}" alt="">
          <button class="x" data-act="quoteLogoDel" title="${esc(t('qLogoDel'))}">✕</button></div></div>`
      : `<div class="field"><span>${esc(t('qLogo'))}</span>
          <div><button class="btn small" data-act="quoteLogoPick">🖼 ${esc(t('qLogoPick'))}</button></div></div>`;
    // aspetto del documento: grandezza e posizione del logo (solo se c'è), colore
    const posSeg = (p, key) =>
      `<button class="seg${(q.logoPos || 'left') === p ? ' on' : ''}" data-qlogopos="${p}">${esc(t(key))}</button>`;
    const accent = /^#[0-9a-f]{6}$/i.test(q.accent) ? q.accent : QP_ACCENT;
    const looks = `${q.logo ? `
      <div class="field"><span>${esc(t('qLogoSize'))}</span>
        <div class="slider"><input type="range" min="28" max="140" step="2" data-quote="logoSize" data-num="1" value="${esc(q.logoSize)}"></div></div>
      <div class="field"><span>${esc(t('qLogoPos'))}</span>
        <div class="segbar">${posSeg('left', 'qPosLeft')}${posSeg('top', 'qPosTop')}${posSeg('right', 'qPosRight')}</div></div>` : ''}
      <div class="field"><span>${esc(t('qAccent'))}</span>
        <div class="qrow"><input type="color" data-quote="accent" value="${esc(accent)}">
        ${accent.toLowerCase() !== QP_ACCENT ? `<button class="btn small" data-act="quoteAccentReset">${esc(t('qAccentReset'))}</button>` : ''}</div></div>`;
    // marchio 3D Print Cost: filigrana e «Generato con» finché non c'è la versione Pro
    const pro = M.store.pro
      ? `<div class="field"><span>${esc(t('qProTitle'))}</span><div class="qpro on">✓ ${esc(t('qProOn'))}</div></div>`
      : `<div class="field"><span>${esc(t('qProTitle'))}</span><div class="qpro">
          <p>${esc(t('qProText'))}</p>
          <div class="qrow"><button class="btn small primary" data-act="proBuy">⭐ ${esc(t('qProStars'))}</button>
            <button class="btn small primary" data-act="proCard">💳 ${esc(t('qProCard'))}</button></div>
          <p class="hint">${esc(t('qProHint'))}</p>
          ${M.github ? `<button class="btn small ghbtn" data-act="proGitHub"><span class="ghmark">${BRAND_ICONS.github}</span> ${esc(t('qProGitHub'))}</button>` : ''}
          <div class="qrow"><input type="text" id="proCode" placeholder="${esc(t('qProCode'))}" autocomplete="off" spellcheck="false">
            <button class="btn small" data-act="proCode">${esc(t('qProActivate'))}</button></div>
          <div class="err" id="proErr" hidden>${esc(t('qProBad'))}</div></div></div>`;
    // schede del modulo: Prezzo · Intestazione · Aspetto, a sinistra; l'anteprima a destra
    const tab = M.quoteTab || 'price';
    const tabBtn = (id, key) => `<button class="seg${tab === id ? ' on' : ''}" data-qtab="${id}">${esc(t(key))}</button>`;
    const panes = {
      price: `
      <div class="field"><span>${esc(t('qMargin'))}</span>
        <div class="row qrow">
          <div class="segbar">${seg('pct', 'qModePct')}${seg('flat', 'qModeFlat')}</div>
          ${q.mode === 'flat'
            ? `<input type="number" step="1" class="w80" data-quote="flat" data-num="1" value="${esc(q.flat)}"> €`
            : `<input type="number" step="1" class="w80" data-quote="pct" data-num="1" value="${esc(q.pct)}"> %`}
        </div></div>
      <div class="row">
        <label class="field"><span>${esc(t('qQty'))}</span><input type="number" min="1" step="1" class="w80" data-quote="qty" data-num="1" value="${esc(q.qty)}"></label>
        <label class="field"><span>${esc(t('qValidity'))}</span><input type="number" step="1" class="w80" data-quote="validity" data-num="1" value="${esc(q.validity)}"></label>
      </div>
      <div class="field"><span>${esc(t('qLabor'))}</span>
        <div class="row qrow"><input type="number" min="0" step="0.25" class="w80" data-quote="laborH" data-num="1" value="${esc(q.laborH)}"> h ×
          <input type="number" min="0" step="1" class="w80" data-quote="laborRate" data-num="1" value="${esc(q.laborRate)}"> €/h</div></div>
      <div class="row">
        <label class="field"><span>${esc(t('qExtraPiece'))}</span><div class="qrow"><input type="number" min="0" step="0.1" class="w80" data-quote="extraPiece" data-num="1" value="${esc(q.extraPiece)}"> €</div></label>
        <label class="field"><span>${esc(t('qShipping'))}</span><div class="qrow"><input type="number" min="0" step="0.5" class="w80" data-quote="shipping" data-num="1" value="${esc(q.shipping)}"> €</div></label>
      </div>
      <div class="field"><span>${esc(t('qDiscount'))}</span>
        <div class="row qrow"><input type="number" min="0" max="100" step="1" class="w80" data-quote="discountPct" data-num="1" value="${esc(q.discountPct)}"> %
          ${esc(t('qDiscountFrom'))} <input type="number" min="2" step="1" class="w80" data-quote="discountFrom" data-num="1" value="${esc(q.discountFrom)}"> ${esc(t('qPiecesShort'))}</div></div>
      <div class="row qrow">
        <label class="check"><input type="checkbox" data-qvat ${q.vat ? 'checked' : ''}> ${esc(t('qVat'))}</label>
        <input type="number" min="0" step="1" class="w80" data-quote="vatPct" data-num="1" value="${esc(q.vatPct)}"> %</div>
      <label class="check"><input type="checkbox" data-qdetail ${q.detail ? 'checked' : ''}> ${esc(t('qDetail'))}</label>`,
      head: `
      <label class="field"><span>${esc(t('qBiz'))}</span><input type="text" data-quote="biz" value="${esc(q.biz)}"></label>
      <label class="field"><span>${esc(t('qContact'))}</span><textarea rows="2" data-quote="contact">${esc(q.contact)}</textarea></label>
      <label class="field"><span>${esc(t('qObject'))}</span><input type="text" data-quote="object" placeholder="${esc(fileNames())}" value="${esc(M.quoteObjectFor === fileNames() ? M.quoteObject : '')}"></label>
      <label class="field"><span>${esc(t('qClient'))}</span><input type="text" data-quote="client" value="${esc(M.quoteClient || '')}"></label>
      <label class="field"><span>${esc(t('qNotes'))}</span><textarea rows="3" data-quote="notes">${esc(q.notes)}</textarea></label>`,
      look: `
      ${logoRow}
      ${looks}
      ${pro}`,
    };
    const form = card(`
      <div class="segbar qtabs">${tabBtn('price', 'qTabPrice')}${tabBtn('head', 'qTabHead')}${tabBtn('look', 'qTabLook')}</div>
      ${panes[tab]}`, 'qform');

    // «Esporta PDF» in alto a destra, sulla riga del sottotitolo: così modulo e anteprima
    // partono alla stessa altezza
    const preview = loadedFiles().length
      ? `<div class="qside">
          <div id="qprev"><style>${QP_CSS}</style>${quoteInner()}</div>
          ${M.store.pro ? '' : `<button class="qpronudge" data-qtab="look">✨ ${esc(t('qProNudge'))} →</button>`}</div>`
      : card(emptyNozzy(t('qEmpty')));

    const exportBtn = loadedFiles().length
      ? `<button class="btn primary big" data-act="quoteExport">🧾 ${esc(t('qExport'))}</button>` : '';
    return `<div class="qhead"><div class="sub">${esc(t('sQuote'))}</div>${exportBtn}</div>
      <div class="quotegrid">${form}${preview}</div>`;
  }

  /* ---------- viste ---------- */

  function card(inner, cls = '', attrs = '') {
    return `<div class="card ${cls}" ${attrs}>${inner}</div>`;
  }

  /** Nozzy chiede una mano: testo, e un pulsante che apre il modulo su GitHub */
  function askNozzy(text, btn, url, mood = 'wave', cls = '') {
    return `<div class="ask ${cls}"><span class="ask-nozzy">${Nozzy.svg(mood)}</span>
      <span class="ask-text">${esc(text)}</span>
      ${btn ? `<button class="btn small" data-open="${esc(url)}">${esc(btn)} ↗</button>` : ''}</div>`;
  }

  /** magazzino: Nozzy avvisa se per il progetto la scorta non basta */
  function shortAsk(rows) {
    const short = rows.filter((r) => r.stockG != null && r.shortG > 0);
    if (!short.length) return '';
    const list = short.map((r) => `${r.type} ${r.name} (${fmt(t('stockShortG'), `${Math.round(r.shortG)} g`)})`).join(', ');
    return `<div class="ask short-ask"><span class="ask-nozzy">${Nozzy.svg('sad')}</span>
      <span class="ask-text">${esc(fmt(t('stockShortAsk'), list))}</span>
      <button class="btn small" data-goto="colors">${esc(t('nColors'))} →</button></div>`;
  }

  /** riquadro sui watt della stampante scelta: stimati → chiede la misura; misurati → ringrazia */
  function wattsAsk() {
    const p = selectedPrinter();
    const c = COMMUNITY.printers[p.name];
    if (!c) return askNozzy(t('askCustom'), t('btnAdd'), GUIDE.printer(), 'wave', 'inline');
    if (!c.measured) return askNozzy(fmt(t('askMeasure'), p.name), t('btnMeasure'), GUIDE.watts(), 'wave', 'inline');
    const who = c.contributors.map((u) => '@' + u.replace(/-/g, '\u2011')).join(', '); // trattini che non vanno a capo
    return askNozzy(who ? fmt(t('measuredBy'), p.name, who) : fmt(t('measuredOk'), p.name), '', '', 'happy', 'inline');
  }

  /** ringraziamenti: chi ha aggiunto stampanti, marche di filamento e traduzioni */
  function creditsCard() {
    const people = new Map();
    const add = (users, what) => {
      for (const u of users) {
        const k = u.toLowerCase();
        if (!people.has(k)) people.set(k, { user: u, what: [] });
        people.get(k).what.push(what);
      }
    };
    for (const [name, c] of Object.entries(COMMUNITY.printers)) add(c.contributors, `${name} (${t('creditPrinter')})`);
    for (const [brand, users] of Object.entries(COMMUNITY.filaments)) add(users, `${brand} (${t('creditBrand')})`);
    for (const l of LANGS) add(COMMUNITY.languages[l.id] || [], `${l.label} (${t('creditLang')})`);
    const list = [...people.values()]
      .map((p) => `<button class="credit" data-open="https://github.com/${esc(p.user)}"><b>@${esc(p.user)}</b><span>${esc(p.what.join(' · '))}</span></button>`)
      .join('');
    return card(`<div class="k">♥ ${esc(t('creditsTitle'))}</div>
      ${list ? `<div class="credits-list">${list}</div>` : `<div class="note">${esc(t('creditsEmpty'))}</div>`}
      <button class="btn small" data-open="${GUIDE.home()}">${esc(t('creditsHow'))} ↗</button>`);
  }

  function statCard({ icon, tint, k, v, d = '', goto = null, pop = null }) {
    const act = pop ? `data-pop="${pop}"` : goto ? `data-goto="${goto}"` : 'disabled';
    return `<button class="card stat${pop || goto ? ' link' : ''}" ${act}>
      <div class="stat-top"><span class="pill" style="--tint:${tint}">${icon}</span>${pop || goto ? '<span class="chev">›</span>' : ''}</div>
      <div class="k">${esc(k)}</div><div class="v">${esc(v)}</div>
      ${d ? `<div class="d" style="color:${tint}">${esc(d)}</div>` : ''}
    </button>`;
  }

  /** Dettaglio per colore delle schede Materiale: grammi esatti o spesa esatta. */
  function showStatPop(kind) {
    const items = colorRows()
      .map((r) => {
        let val;
        if (kind === 'grams') val = r.grams < 1000 ? `${Math.round(r.grams)} g` : `${(r.grams / 1000).toFixed(3)} kg`;
        else {
          const m = materialFor(r.hex, r.type);
          val = eur((r.grams / 1000) * (m ? effectiveCostPerKg(m) : fallbackCostPerKg()));
        }
        return `<div class="pop-row"><i style="background:${r.hex}"></i><span>${esc(r.name)}</span><b>${esc(val)}</b></div>`;
      })
      .join('');
    const ov = document.createElement('div');
    ov.className = 'pop-overlay';
    ov.innerHTML = `<div class="pop-card"><div class="k">${esc(kind === 'grams' ? t('kMat') : t('matReal'))}</div>${items}</div>`;
    ov.addEventListener('click', (e) => {
      if (e.target === ov) ov.remove();
    });
    document.body.appendChild(ov);
  }

  function viewOverview() {
    const loaded = loadedFiles();
    const rows = colorRows();
    const c = costBreakdown();
    const sub = loaded.length
      ? `${loaded.length} ${t(loaded.length === 1 ? 'fileOne' : 'files')} · ${totalPlates()} ${t(totalPlates() === 1 ? 'plateOne' : 'plateMany')} · ${esc(selectedPrinter().name)}`
      : t('dropStart');
    const dash = loaded.length ? null : '—';
    const printDays = () => Math.ceil(totalSeconds() / 86400);

    const cards = [
      statCard({ icon: '⏱', tint: '#4aa3ff', k: t('kTime'), v: dash || `${Math.floor(totalSeconds() / 3600)} h`,
        d: loaded.length ? `≈ ${printDays()} ${t(printDays() === 1 ? 'day' : 'days')}` : '', goto: loaded.length ? 'plates' : null }),
      statCard({ icon: '🧱', tint: '#b48cff', k: t('kMat'), v: dash || `${(totalGrams() / 1000).toFixed(1)} kg`,
        d: rows.length ? `${rows.length} ${t('colors')}` : '', pop: loaded.length ? 'grams' : null }),
      statCard({ icon: '💶', tint: '#43d17a', k: t('matReal'), v: dash || eur(c.material),
        d: loaded.length ? t('matUsed') : '', pop: loaded.length ? 'cost' : null }),
      statCard({ icon: '🧻', tint: '#2fd4c8', k: t('kSpools'), v: dash || String(totalSpools()),
        d: loaded.length ? `${eur(filamentCost())} · ${t('ifBuy')}` : '', goto: loaded.length ? 'colors' : null }),
      statCard({ icon: '⚡️', tint: '#ff9a4a', k: t('kEnergy'), v: dash || eur(energyCost()),
        d: loaded.length ? `${kWhUsed().toFixed(1)} kWh` : '', goto: loaded.length ? 'setup' : null }),
      statCard({ icon: '▦', tint: '#ff77c2', k: t('kPlates'), v: dash || String(totalPlates()),
        d: loaded.length ? t('nFiles') : '', goto: loaded.length ? 'files' : null }),
    ].join('');

    if (!loaded.length)
      return `<button class="nozzy-hero" data-act="pick3mf"><span class="nozzy-box">${Nozzy.svg('wave')}</span><span><b>${esc(t('nozzyHello'))}</b><small>${esc(t('dropHere'))}</small></span></button><div class="grid3">${cards}</div>`;

    const total = totalGrams() || 1;
    let acc = 0;
    const stops = rows
      .map((r) => {
        const from = (acc / total) * 100;
        acc += r.grams;
        return `${r.hex} ${from.toFixed(1)}% ${((acc / total) * 100).toFixed(1)}%`;
      })
      .join(',');

    const secs = loaded
      .map((f) => ({ f, s: f.analysis.plates.filter((p) => !f.excluded.has(p.index)).reduce((a, p) => a + p.seconds, 0) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const maxS = secs[0] ? secs[0].s : 1;

    const costRow = (key, v, tint) => `<div class="cost-row">
        <span class="dot" style="background:${tint}"></span><span class="lbl">${esc(t(key))}</span>
        <span class="bar"><i style="width:${Math.min(100, (v / Math.max(c.total, 0.01)) * 100).toFixed(1)}%;background:${tint}"></i></span>
        <span class="val">${esc(eur(v))}</span></div>`;

    return `<div class="sub">${esc(sub)}</div>
    <div class="grid3">${cards}</div>${shortAsk(rows)}
    <div class="grid2 gap">
      ${card(`<div class="k">${esc(t('kByColor'))}</div>
        <div class="donut-wrap"><div class="donut" style="background:conic-gradient(${stops})"></div>
        <div class="donut-hole">${(totalGrams() / 1000).toFixed(1)} kg</div></div>
        <div class="legend">${rows.slice(0, 8).map((r) => `<span><i style="background:${r.hex}"></i>${esc(r.name)}</span>`).join('')}</div>`,
        'link', 'data-goto="colors"')}
      ${card(`<div class="k">${esc(t('kHours'))}</div>
        <div class="spark">${secs.map((x) => `<div class="bar" title="${esc(x.f.name)} — ${hms(x.s)}"><em>${Math.round(x.s / 3600)}h</em><i style="height:${Math.max(4, (x.s / maxS) * 100)}%"></i></div>`).join('')}</div>`,
        'link', 'data-goto="files"')}
    </div>
    ${card(`<div class="k">${esc(t('realCost'))}</div>
      <div class="cost">
        <div class="cost-rows">
          ${costRow('cMaterial', c.material, '#b48cff')}
          ${costRow('cEnergy', c.energy, '#ff9a4a')}
          ${costRow('cWear', c.wear, '#4aa3ff')}
          ${costRow('cSetup', c.setup, '#2fd4c8')}
          ${costRow('cFailure', c.failure, '#ff6b6b')}
        </div>
        <div class="cost-total">
          <div class="k">${esc(t('cTotal'))}</div>
          <div class="big green">${esc(eur(c.total))}</div>
          <div class="k small">${esc(t('cUpfront'))}</div>
          <div class="mid">${esc(eur(c.spools))}</div>
        </div>
      </div>`, 'link', 'data-goto="setup"')}`;
  }

  /** tempo compatto per i badge dei piatti: "45m", "3h20", "12h" */
  function shortTime(secs) {
    if (secs < 3600) return `${Math.max(1, Math.round(secs / 60))}m`;
    const h = Math.floor(secs / 3600);
    const m = Math.round((secs % 3600) / 60);
    return h >= 10 || m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
  }

  /* nome dell'app slicer per un motore della famiglia Orca (v1.2) */
  function slicerAppName(engine) {
    return { bambu: 'Bambu Studio', elegoo: 'ElegooSlicer', snapmaker: 'Snapmaker Orca', orca: 'OrcaSlicer' }[engine] || '—';
  }
  const LAYERS_BY_NOZZLE = {
    0.2: [0.06, 0.08, 0.1, 0.12, 0.14],
    0.4: [0.08, 0.12, 0.16, 0.2, 0.24, 0.28],
    0.6: [0.18, 0.24, 0.3, 0.36, 0.42],
    0.8: [0.24, 0.32, 0.4, 0.48, 0.56],
  };
  const DEFAULT_LAYER = { 0.2: 0.1, 0.4: 0.2, 0.6: 0.3, 0.8: 0.4 };

  function viewFiles() {
    const banner = M.bambu
      ? ''
      : `<div class="warn">⚠️ ${esc(t('bambuMissing'))}
          <button class="btn small" data-act="locateBambu">${esc(t('locateBambu'))}</button></div>`;

    const cards = M.files.length
      ? M.files.map(fileCard).join('')
      : card(emptyNozzy(t('noFiles')));

    // testo e comandi seguono la stampante selezionata (v1.2)
    const spec = selectedPrinter().slicing;
    const isBambu = !spec || spec.engine === 'bambu';
    let sub;
    let cfg = '';
    if (isBambu) {
      sub = fmt(t('sFilesBambu'), M.store.nozzle.toFixed(1), M.store.layerHeight.toFixed(2));
      const opt = (vals, cur, fix) => vals.map((v) => `<option value="${v}"${v === cur ? ' selected' : ''}>${v.toFixed(fix)} mm</option>`).join('');
      cfg = `<div class="toolbar slcfg">
        <label>${esc(t('lblNozzle'))} <select data-slcfg="nozzle">${opt([0.2, 0.4, 0.6, 0.8], M.store.nozzle, 1)}</select></label>
        <label>${esc(t('lblLayer'))} <select data-slcfg="layerHeight">${opt(LAYERS_BY_NOZZLE[M.store.nozzle] || LAYERS_BY_NOZZLE[0.4], M.store.layerHeight, 2)}</select></label>
      </div>`;
    } else {
      sub = fmt(t('sFilesExport'), selectedPrinter().name, slicerAppName(spec.engine));
    }

    return `<div class="sub">${esc(sub)}</div>${cfg}
      ${banner}
      <button class="drop" data-act="pick3mf">⬇︎ ${esc(t('dropHere'))}</button>
      <div class="stack">${cards}</div>`;
  }

  function fileCard(f) {
    const head = f.analysis
      ? (() => {
          const inc = f.analysis.plates.filter((p) => !f.excluded.has(p.index));
          const secs = inc.reduce((s, p) => s + p.seconds, 0);
          const g = inc.reduce((s, p) => s + p.grams, 0);
          const stat = (v, k) => `<div class="fstat"><b>${esc(v)}</b><span>${esc(k)}</span></div>`;
          return (
            stat(`${inc.length}/${f.analysis.plates.length}`, t('thPlates')) +
            stat(hms(secs), t('thTime')) +
            stat(`${Math.round(g)} g`, t('thGrams')) +
            stat(eur((secs / 3600) * selectedPrinter().watts / 1000 * num(M.store.kwh)), t('thEnergy'))
          );
        })()
      : (() => {
          // stampante con slicer proprio (U1/Elegoo): la via maestra è slicare lì
          const spSpec = selectedPrinter().slicing;
          const openBtn = spSpec && spSpec.engine !== 'bambu'
            ? `<button class="btn small primary" data-openin="${f.id}">${esc(fmt(t('openIn'), slicerAppName(spSpec.engine)))}</button> `
            : '';
          const cls = openBtn ? 'btn small' : 'btn small primary';
          return `${openBtn}<button class="${cls}" data-slice="${f.id}">${esc(t('slice'))}</button>`;
        })();
    // giro incrementale: piatti spenti selezionati e pronti da slicare
    const more = f.analysis && f.toSlice && f.toSlice.size
      ? `<button class="btn small primary" data-slice="${f.id}">${esc(t('slice'))} (${f.toSlice.size})</button>`
      : '';

    // nei file già slicati contano solo i piatti con dati: le altre anteprime
    // restano spente ma cliccabili, per slicarle in un secondo momento
    const dataIdx = f.analysis ? new Set(f.analysis.plates.map((p) => p.index)) : null;
    const hasMore = dataIdx && f.thumbs.length > dataIdx.size;
    const totSecs = f.analysis ? f.analysis.plates.reduce((s, p) => s + p.seconds, 0) : 0;
    const thumbs = f.thumbs.length
      ? `<div class="thumbs">${f.thumbs
          .map((src, i) => {
            if (dataIdx && !dataIdx.has(i + 1)) {
              const pick = f.toSlice && f.toSlice.has(i + 1);
              return `<button class="thumb none${pick ? ' pick' : ''}" data-more="${f.id}:${i + 1}">
                <img src="${src}" alt=""><span class="tick">${pick ? '+' : ''}</span><span class="idx">${i + 1}</span></button>`;
            }
            const on = !f.excluded.has(i + 1);
            // sui piatti con dati la spunta lascia il posto al tempo di stampa del piatto
            let badge = `<span class="tick">${on ? '✓' : ''}</span>`;
            if (dataIdx) {
              const p = f.analysis.plates.find((x) => x.index === i + 1);
              badge = `<span class="pct${on ? '' : ' off'}">${shortTime(p.seconds)}</span>`;
            }
            return `<button class="thumb${on ? ' on' : ''}" data-plate="${f.id}:${i + 1}">
              <img src="${src}" alt="">${badge}<span class="idx">${i + 1}</span></button>`;
          })
          .join('')}</div>
        <div class="hint hintrow">${esc(t(hasMore ? 'plateMoreHint' : 'plateHint'))}
          <span class="hspace"></span>
          <button class="lnk" data-selall="${f.id}">${esc(t('selAll'))}</button> ·
          <button class="lnk" data-selnone="${f.id}">${esc(t('selNone'))}</button></div>`
      : '';

    // confronto con un'altra stampante Bambu: solo su file con dati e con Bambu Studio presente
    // (data-tip = etichetta immediata al passaggio del mouse, il title di sistema tarda)
    const cmp = f.analysis && M.bambu && compareTargets().length
      ? `<button class="x tip" data-compare="${f.id}" data-tip="${esc(t('cmpTip'))}">⇄</button>`
      : '';
    // registro costi: salva i numeri di questo file com'è adesso (v1.3)
    const log = f.analysis
      ? `<button class="x tip" data-log="${f.id}" data-tip="${esc(t('histSave'))}">💾</button>`
      : '';
    return card(`<div class="frow">
        <span class="fname">📄 ${esc(f.name)}</span>
        <div class="fstats">${head}${more}</div>
        ${log}${cmp}
        ${f.analysis ? `<button class="x tip" data-reslice="${f.id}" data-tip="${esc(t('reslice'))}">⟳</button>` : ''}
        <button class="x" data-del="${f.id}">✕</button>
      </div>${thumbs}`, 'file');
  }

  function sourcePicker() {
    const s = M.store;
    const seg = ['bambuRefill', 'bambuSpool', 'other']
      .map((v) => `<button class="seg${s.source === v ? ' on' : ''}" data-source="${v}">${esc(t(v === 'bambuRefill' ? 'srcRefill' : v === 'bambuSpool' ? 'srcSpool' : 'srcOther'))}</button>`)
      .join('');

    let body;
    if (s.source === 'other') {
      body = `<div class="row">
        <label class="field"><span>${esc(t('fOtherBrand'))}</span><input type="text" data-store="otherBrand" value="${esc(s.otherBrand)}"></label>
        <label class="field"><span>${esc(t('fOtherPrice'))}</span><input type="number" step="0.5" data-store="otherPrice" data-num="1" value="${esc(s.otherPrice)}"></label>
      </div><div class="note">${esc(t('otherNote'))}</div>`;
    } else {
      const key = s.source === 'bambuSpool' ? 'spoolPrice' : 'msrp';
      body = `<label class="field"><span>${esc(t(s.source === 'bambuSpool' ? 'fSpoolPrice' : 'fMsrp'))}</span>
        <input type="number" step="0.5" data-store="${key}" data-num="1" value="${esc(s[key])}"></label>
        <div class="note">${esc(t('tierNote'))}</div>`;
    }
    return card(`<div class="segbar">${seg}</div>${body}`);
  }

  function viewColors() {
    return `<div class="sub">${esc(t('sColors'))}</div>${sourcePicker()}
      ${card(`<table class="tbl">
        <thead><tr><th>${esc(t('thSpool'))}</th><th class="n">${esc(t('thGrams'))}</th><th class="n">${esc(t('thUsed'))}</th>
        <th class="n">${esc(t('thStock'))}</th><th class="n">${esc(t('thQty'))}</th><th class="n">${esc(t('thUnit'))}</th><th class="n">${esc(t('thTot'))}</th></tr></thead>
        <tbody id="colorsBody">${colorsBody()}</tbody></table>`, 'pad0')}
      <div class="note" style="margin-top:8px">${esc(t('stockColorsNote'))}</div>`;
  }

  /** scorta del materiale abbinato al colore: in arancione se non basta */
  function stockCell(r) {
    if (r.stockG == null) return `<td class="n dim" title="${esc(t('stockUnset'))}">—</td>`;
    const kg = `${(r.stockG / 1000).toFixed(2)} kg`;
    return r.shortG > 0
      ? `<td class="n short" title="${esc(fmt(t('stockShortG'), `${Math.round(r.shortG)} g`))}">${esc(kg)}</td>`
      : `<td class="n green">${esc(kg)}</td>`;
  }

  function colorsBody() {
    const rows = colorRows();
    if (!rows.length) return `<tr><td colspan="7" class="empty">${esc(t('noColors'))}</td></tr>`;
    const u = unitPrice();
    const usedCost = (r) => {
      const mat = materialFor(r.hex, r.type);
      return (r.grams / 1000) * (mat ? effectiveCostPerKg(mat) : fallbackCostPerKg());
    };
    return (
      rows
        .map(
          (r) => `<tr><td><span class="sw" style="background:${esc(r.hex)}"></span>${esc(r.type)} ${esc(r.name)}</td>
        <td class="n">${Math.round(r.grams)}</td><td class="n dim">${esc(eur(usedCost(r)))}</td>${stockCell(r)}<td class="n">${r.spools}</td>
        <td class="n">${esc(eur(u.price))}</td><td class="n b">${esc(eur(r.spools * u.price))}</td></tr>`
        )
        .join('') +
      `<tr class="tot"><td><b>${esc(t('total'))}</b></td><td class="n b">${Math.round(totalGrams())}</td>
        <td class="n b">${esc(eur(costBreakdown().material))}</td><td></td>
        <td class="n b">${totalSpools()}</td><td class="n dim">${esc(u.label)}</td><td class="n b green">${esc(eur(filamentCost()))}</td></tr>`
    );
  }

  function viewPlates() {
    const advice = mergeAdvice();
    const body = advice.length
      ? advice
          .map(
            (a) => `<div class="merge">
          <span class="chip">${a.colors.map((k) => `<i class="sw" style="background:${esc(k.split('|')[0])}"></i>`).join('')}${esc(a.file)}</span>
          <span class="chip">${esc(t('thPlates'))} ${a.from.join(', ')}</span><span class="arrow">→</span>
          <span class="chip green">${a.to} ${esc(t(a.to === 1 ? 'plateOne' : 'plateMany'))}</span>
          ${a.bed ? `<span class="chip fit" title="${esc(t('fitOk'))}">📐 ${a.bed.w / 10} × ${a.bed.h / 10} cm</span>` : ''}<span class="gain">−${a.saved} min</span></div>`
          )
          .join('') +
        `<div class="hint">💡 ${esc(t('rule'))} <b>${(advice.reduce((s, a) => s + a.saved, 0) / 60).toFixed(1)} ${esc(t('hours'))}</b></div>` +
        (advice.some((a) => a.bed) ? `<div class="hint">📐 ${esc(t('fitOk'))}</div>` : '') +
        (advice.some((a) => !a.bed) ? `<div class="hint">${esc(t('fitUnknown'))}</div>` : '')
      : emptyNozzy(t(loadedFiles().length ? 'noMerge' : 'noPlates'));
    return `<div class="sub">${esc(t('sPlates'))}</div>${card(body, 'pad0 merges')}`;
  }

  function viewMaterials() {
    const brands = [...new Set(window.PRESETS.map((p) => p.brand))];
    const brand = M.presetBrand || brands[0];
    const types = [...new Set(window.PRESETS.filter((p) => p.brand === brand).map((p) => p.type))];
    const type = types.includes(M.presetType) ? M.presetType : types[0];
    const items = window.PRESETS.filter((p) => p.brand === brand && p.type === type);

    const sel = (id, values, current) =>
      `<select data-preset="${id}">${values.map((v) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>`;

    const rows = M.store.materials
      .map(
        (m, i) => `<tr>
        <td><input type="color" data-mat="${i}:colorHex" value="${esc(/^#[0-9a-f]{6}$/i.test(m.colorHex) ? m.colorHex : '#8E9089')}"></td>
        <td><input type="text" class="w90" placeholder="—" data-mat="${i}:brand" value="${esc(m.brand || '')}"></td>
        <td><input type="text" class="wname" data-mat="${i}:name" value="${esc(m.name)}"></td>
        <td><input type="text" class="w90" data-mat="${i}:type" value="${esc(m.type)}"></td>
        <td class="n"><input type="number" step="0.5" class="w70 r" data-mat="${i}:costPerKg" value="${esc(m.costPerKg)}"></td>
        <td class="n sale">${onSale(m) ? `<span class="badge green">${esc(t('onSaleBadge'))}</span>` : ''}
          <input type="number" step="0.5" class="w60 r" placeholder="—" data-mat="${i}:salePrice" value="${m.salePrice != null && m.salePrice > 0 ? esc(m.salePrice) : ''}"></td>
        <td class="n"><input type="number" step="0.01" class="w70 r" data-mat="${i}:densityGcm3" value="${esc(m.densityGcm3)}"></td>
        <td class="n"><input type="number" step="0.1" class="w60 r${StockLib.isLow(m) ? ' low' : ''}" title="${esc(StockLib.isLow(m) ? t('stockLow') : '')}" data-mat="${i}:stockKg" value="${m.stockKg != null ? esc(m.stockKg) : ''}"></td>
        <td class="n"><button class="x cart" data-buy="${i}" title="${esc(t('amazonSearch'))}">🛒</button>
          <button class="x" data-matdel="${i}">✕</button></td></tr>`
      )
      .join('');

    // colori davvero usati nei file caricati: sotto mano, sopra il database
    const used = colorRows();
    const usedBar = used.length
      ? card(
          `<div class="k">${esc(t('usedColors'))}</div><div class="usedchips">${used
            .map((r) => {
              const mat = materialFor(r.hex, r.type);
              const price = (mat ? esc(eur(effectiveCostPerKg(mat))) : '≈ ' + esc(eur(fallbackCostPerKg()))) + '/kg';
              return `<span class="uchip"><i class="sw" style="background:${esc(r.hex)}"></i>${esc(r.type)} ${esc(r.name)} · ${Math.round(r.grams)} g · <b${mat ? '' : ' class="warn"'}>${price}</b></span>`;
            })
            .join('')}</div>`
        )
      : '';

    return `<div class="sub">${esc(t('sMaterials'))}</div>${usedBar}
      <div class="toolbar">
        ${sel('brand', brands, brand)}${sel('type', types, type)}
        <select data-preset="item">${items.map((p, i) => `<option value="${i}">${esc(p.colorName)} · ${p.costPerKg.toFixed(2)} €/kg</option>`).join('')}</select>
        <button class="btn small primary" data-act="addPreset">+ ${esc(t('addMaterial'))}</button>
        <button class="btn small" data-act="addBlank">${esc(t('blankMaterial'))}</button>
        <button class="btn small" data-act="resetMaterials">↺ ${esc(t('resetDefaults'))}</button>
        <span class="spacer"></span>
        <button class="btn small" data-open="https://eu.store.bambulab.com/collections/pla">🏷 Bambu Store</button>
        <button class="btn small" data-open="${esc(amazonURL('filamento stampa 3d 1kg'))}">🏷 ${esc(t('checkOffers'))}</button>
      </div>
      ${card(`<table class="tbl edit mats"><thead><tr>
        <th>${esc(t('mColor'))}</th><th>${esc(t('mBrand'))}</th><th>${esc(t('mName'))}</th><th>${esc(t('mType'))}</th>
        <th class="n">${esc(t('mCost'))}</th><th class="n">${esc(t('mSale'))}</th>
        <th class="n">${esc(t('mDensity'))}</th><th class="n">${esc(t('mStock'))}</th><th></th>
      </tr></thead><tbody>${rows}</tbody></table>`, 'pad0')}
      <div class="note">${esc(t('offersNote'))}</div>
      <div class="note" style="margin-top:6px">📦 ${esc(t('stockNote'))}</div>
      <div class="note dim">ⓘ ${esc(t('affiliate'))}</div>
      ${askNozzy(t('askAddBrand'), t('btnAdd'), GUIDE.brand())}`;
  }

  function viewPrinters() {
    const rows = M.store.printers
      .map(
        (p, i) => `<tr>
        <td><button class="radio${M.store.selPrinter === p.name ? ' on' : ''}" data-selprinter="${i}" title="${esc(t('selected'))}"></button></td>
        <td><input type="text" data-prn="${i}:name" value="${esc(p.name)}"></td>
        <td class="dim">${p.slicing ? esc(p.slicing.engine === 'bambu' ? slicerAppName(p.slicing.engine) : `${slicerAppName(p.slicing.engine)} · ${t('expOnly')}`) : '—'}</td>
        <td class="n"><input type="number" step="5" class="w80 r" data-prn="${i}:watts" data-num="1" value="${esc(p.watts)}"></td>
        <td class="n"><input type="number" step="0.01" class="w80 r" data-prn="${i}:wearPerHour" data-num="1" value="${esc(p.wearPerHour)}"></td>
        <td class="n"><input type="number" step="0.05" class="w80 r" data-prn="${i}:setupCost" data-num="1" value="${esc(p.setupCost)}"></td>
        <td class="n"><button class="x" data-prndel="${i}">✕</button></td></tr>`
      )
      .join('');

    return `<div class="sub">${esc(t('sPrinters'))}</div>
      <div class="toolbar">
        <button class="btn small primary" data-act="addPrinter">+ ${esc(t('addPrinter'))}</button>
        <button class="btn small" data-act="resetPrinters">↺ ${esc(t('resetDefaults'))}</button>
        <span class="spacer"></span><span class="note">${esc(t('wearHint'))}</span>
      </div>
      ${card(`<table class="tbl edit"><thead><tr><th></th><th>${esc(t('pName'))}</th>
        <th>${esc(t('pSlicer'))}</th>
        <th class="n">${esc(t('pWatts'))}</th><th class="n">${esc(t('pWear'))}</th>
        <th class="n">${esc(t('pSetup'))}</th><th></th></tr></thead><tbody>${rows}</tbody></table>`, 'pad0')}
      ${askNozzy(t('askAddPrinter'), t('btnAdd'), GUIDE.printer())}`;
  }

  function viewSetup() {
    const s = M.store;
    const printers = s.printers
      .map((p) => `<option value="${esc(p.name)}"${p.name === selectedPrinter().name ? ' selected' : ''}>${esc(p.name)} · ${Math.round(p.watts)} W</option>`)
      .join('');
    const currencies = Object.entries(CURRENCIES)
      .map(([id, c]) => `<option value="${id}"${s.currency === id ? ' selected' : ''}>${c.symbol} ${c.code}</option>`)
      .join('');

    const slicerCard = card(`<div class="k">${esc(t('slicer'))}</div>
      <div class="note">${M.bambu ? `✓ ${esc(t('bambuOk'))}<div class="path">${esc(M.bambu)}</div>` : `⚠️ ${esc(t('bambuMissing'))}`}</div>
      <button class="btn small" data-act="locateBambu">${esc(t('locateBambu'))}</button>`);

    // lingua: sta qui nelle impostazioni, non in bella vista nella barra laterale
    const langs = LANGS.map((l) => `<button class="lang${M.lang === l.id ? ' on' : ''}" data-lang="${l.id}">${l.flag} ${esc(l.label)}</button>`).join('');

    return `<div class="sub">${esc(t('sSetup'))}</div>
    <div class="grid2 gap">
      ${card(`
        <div class="field"><span>${esc(t('fLang'))}</span><div class="langs">${langs}</div>
          <button class="lnk" data-open="${GUIDE.lang()}">${esc(t('askTranslate'))} ↗</button></div>
        <hr>
        <label class="field"><span>${esc(t('fPrinter'))}</span><select data-act="selPrinter">${printers}</select></label>
        ${wattsAsk()}
        <label class="field"><span>${esc(t('fKwh'))}</span><input type="number" step="0.001" data-store="kwh" data-num="1" value="${esc(s.kwh)}"></label>
        <label class="field"><span>${esc(t('fFailure'))}</span>
          <span class="slider"><input type="range" min="0" max="30" step="1" data-store="failurePct" data-num="1" value="${esc(s.failurePct)}">
          <b id="failLbl">${Math.round(s.failurePct)} %</b></span></label>
        <div class="note">${esc(t('failureNote'))}</div>
        <hr>
        <div class="row">
          <label class="field"><span>${esc(t('fCurrency'))}</span><select data-act="currency">${currencies}</select></label>
          <label class="field"><span>${esc(t('fRate'))}</span><input type="number" step="0.0001" data-store="eurRate" data-num="1" value="${esc(s.eurRate)}"></label>
        </div>
        <div class="note">${esc(t('currencyNote'))}</div>`)}
      <div class="stack">
        <div class="k">${esc(t('fSource'))}</div>${sourcePicker()}${slicerCard}${creditsCard()}
      </div>
    </div>`;
  }

  function viewOrient() {
    const head = `<div class="sub">${esc(t('sOrient'))}</div>
      <div class="toolbar"><button class="btn primary" data-act="pickModel">⬇︎ ${esc(t('loadModel'))}</button>
      ${M.meshName ? `<span class="note">${esc(M.meshName)}</span>` : ''}</div>`;

    if (!M.mesh) return `${head}${card(emptyNozzy(t('noModel')))}`;

    const poses = M.poses
      .map(
        (p, i) => `<button class="pose${M.chosenPose === p.id ? ' on' : ''}" data-pose="${i}">
        <span class="pname">${i === 0 ? `<b class="badge green">${esc(t('poseBest'))}</b>` : ''}${esc(window.I18N.LOC[`pose.${p.id}`] ? t(`pose.${p.id}`) : p.id)}</span>
        <span class="n">${p.height.toFixed(0)} mm</span>
        <span class="n${p.supportArea < 1 ? ' green' : ''}">${p.supportArea.toFixed(0)} mm²</span></button>`
      )
      .join('');

    return `${head}
    <div class="orient">
      ${card(`<canvas id="viewer"></canvas><div class="hint">${esc(t('viewerHint'))}</div>`, 'viewer')}
      <div class="stack">
        ${card(`<div class="k">${esc(t('threshold'))}</div>
          <span class="slider"><input type="range" min="20" max="70" step="5" data-act="threshold" value="${M.supportThreshold}">
          <b id="thrLbl">${M.supportThreshold}°</b></span>
          <div class="note">${esc(t('orientHint'))}</div>`)}
        ${card(`<div class="poses"><div class="phead"><span>${esc(t('poseName'))}</span><span class="n">${esc(t('poseHeight'))}</span><span class="n">${esc(t('poseSupport'))}</span></div>${poses}</div>`, 'pad0')}
        <button class="btn primary big" data-act="sliceOriented">${esc(t('sliceOriented'))}</button>
      </div>
    </div>`;
  }

  /* ---------- render ---------- */

  // logo nella barra laterale: generato una volta sola (la barra si ridisegna spesso)
  const SIDE_LOGO = window.Logo ? Logo.svg('h', 'side') : '';

  function renderSidebar() {
    const group = (title, ids) => `<div class="navgrp"><div class="grptitle">${esc(title)}</div>${ids
      .map((s) => `<button class="nav${M.section === s.id ? ' on' : ''}" data-nav="${s.id}"><span>${s.icon}</span>${esc(t(s.key))}</button>`)
      .join('')}</div>`;

    $('#sidebar').innerHTML = `
      <div class="brand"><div class="brand-logo" aria-hidden="true">${SIDE_LOGO}</div>${esc(t('brand'))}</div>
      ${group(t('grpProject'), SECTIONS.filter((s) => s.group === 'project'))}
      ${group(t('grpSettings'), SECTIONS.filter((s) => s.group === 'settings'))}
      <div class="spacer"></div>
      <div class="credits">
        <div class="note">${esc(t('followFree'))}</div>
        <button class="starbtn" data-act="starSide">⭐ ${esc(t('starBtn'))}</button>
        <div class="crow"><b>${esc(t('madeBy'))} Emanuele</b>
          <button data-open="${AUTHOR.instagram}" title="Instagram">${BRAND_ICONS.instagram}</button>
          <button data-open="${AUTHOR.telegram}" title="Telegram">${BRAND_ICONS.telegram}</button>
          <button data-open="${AUTHOR.makerworld}" title="MakerWorld">${BRAND_ICONS.makerworld}</button>
        </div>
      </div>`;
  }

  const VIEWS = {
    overview: viewOverview,
    files: viewFiles,
    orient: viewOrient,
    colors: viewColors,
    materials: viewMaterials,
    printers: viewPrinters,
    plates: viewPlates,
    history: viewHistory,
    quote: viewQuote,
    setup: viewSetup,
  };

  function render() {
    renderSidebar();
    const section = SECTIONS.find((s) => s.id === M.section);
    $('#main').innerHTML = `<h1>${esc(t(section.key))}</h1>${VIEWS[M.section]()}`;
    $('#main').scrollTop = 0;
    if (M.section === 'orient' && M.mesh) mountViewer();
  }

  function mountViewer() {
    const canvas = $('#viewer');
    if (!canvas) return;
    if (viewer) viewer.destroy();
    viewer = new window.Viewer(canvas);
    viewer.setMesh(M.mesh, M.supportThreshold);
  }

  /* ---------- azioni ---------- */

  function setSection(id) {
    M.section = id;
    render();
  }

  function setLang(lang) {
    M.lang = lang;
    M.store.lang = lang;
    // come sull'app macOS: cambiando lingua si allinea anche la valuta
    const def = (LANGS.find((l) => l.id === lang) || LANGS[0]).currency;
    M.store.currency = def;
    M.store.eurRate = CURRENCIES[def].rate;
    persist();
    api.setMenuLang(lang);
    document.documentElement.lang = lang;
    render();
  }

  function addPreset() {
    const brands = [...new Set(window.PRESETS.map((p) => p.brand))];
    const brand = M.presetBrand || brands[0];
    const types = [...new Set(window.PRESETS.filter((p) => p.brand === brand).map((p) => p.type))];
    const type = types.includes(M.presetType) ? M.presetType : types[0];
    const items = window.PRESETS.filter((p) => p.brand === brand && p.type === type);
    const p = items[M.presetItem || 0] || items[0];
    if (!p) return;
    M.store.materials.unshift({
      brand: p.brand,
      name: p.colorName,
      type: p.type,
      colorHex: p.hex,
      costPerKg: p.costPerKg,
      densityGcm3: p.density,
      stockKg: null,
      salePrice: null,
    });
    persist();
    render();
  }

  async function loadModel(path) {
    setBusy(fmt(t('loadingMesh'), path.split(/[\\/]/).pop()));
    const res = await api.readMesh(path);
    setBusy(null);
    if (res.error === 'noBambu') return oops(t('bambuMissing'));
    if (res.error === 'stepFail') return oops(t('errStep'));
    if (res.error) return oops(t('errMesh'));

    const verts = window.MeshLib.parse(res.buffer, res.ext);
    if (!verts) return oops(t('errMesh'));
    M.baseMesh = verts;
    M.meshName = res.name;
    M.mesh = window.MeshLib.place(verts, null);
    M.poses = window.MeshLib.candidates(verts, M.supportThreshold);
    M.chosenPose = 'orig';
    setSection('orient');
  }

  async function sliceOriented() {
    if (!M.mesh || !M.meshName) return;
    const stl = window.MeshLib.exportSTL(M.mesh);
    const res = await sliceRun(fmt(t('busy'), M.meshName), 1,
      () => api.sliceSTL(M.meshName.replace(/\.[^.]+$/, ''), stl));
    if (sliceStopped(res, M.meshName)) return;
    if (res.error === 'noBambu') return oops(t('bambuMissing'));
    if (res.error) return oops(fmt(t('errSliceFail'), M.meshName));
    M.files.push({
      id: ++seq,
      name: M.meshName,
      path: `mesh:${M.meshName}:${seq}`,
      analysis: res,
      excluded: new Set(),
      thumbs: [],
    });
    toast(fmt(t('okSliced'), M.meshName));
    setSection('overview');
  }

  async function locateBambu() {
    const r = await api.locateBambu();
    M.bambu = r.bambu || '';
    toast(M.bambu ? t('bambuOk') : t('bambuMissing'));
    render();
  }

  async function submitPro() {
    const input = $('#proCode');
    if (!input) return;
    const btn = $('[data-act="proCode"]');
    if (btn) btn.disabled = true; // la chiave di licenza va verificata online: qualche secondo
    const r = await api.proCode(input.value);
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      const err = $('#proErr');
      err.textContent = t({ limit: 'qProLimit', net: 'qProNet', off: 'qProOff' }[r && r.reason] || 'qProBad');
      err.hidden = false;
      input.classList.add('wrong');
      return;
    }
    proOn();
  }
  // contributori: accesso con GitHub (device flow), poi controllo dell'elenco su GitHub
  /* ---------- contributori: finestra «Accedi con GitHub» ----------
   * In primo piano con l'app sfocata dietro, come Nozzy: tre passaggi (copia il codice,
   * apri GitHub, autorizza) e Nozzy che cambia faccia a ogni passo. */
  async function proGitHub() {
    const run = (M.ghRun = (M.ghRun || 0) + 1);
    M.gh = { step: 'start' };
    renderGh();
    const s = await api.githubStart();
    if (run !== M.ghRun) return;
    if (s.error) {
      M.gh = { step: 'fail', err: t(s.error === 'off' ? 'qProGhFail' : 'ghNet') };
      return renderGh();
    }
    M.gh = { step: 'code', code: s.code, copied: false, opened: false };
    renderGh();
    const r = await api.githubWait();
    if (run !== M.ghRun || r.reason === 'cancelled') return;
    if (r.ok) {
      M.gh = { step: 'ok', login: r.login || '' };
      M.store.pro = true;
      render();
    } else if (r.reason === 'notContributor') {
      M.gh = { step: 'not', login: r.login || '' };
    } else {
      M.gh = { step: 'fail', err: t(r.reason === 'net' ? 'ghNet' : 'qProGhFail') };
    }
    renderGh();
  }
  function ghClose() {
    M.ghRun = (M.ghRun || 0) + 1;
    if (M.gh && (M.gh.step === 'start' || M.gh.step === 'code')) api.githubCancel();
    M.gh = null;
    const el = $('#ghsheet');
    el.classList.remove('on');
    setTimeout(() => { if (!M.gh) el.hidden = true; }, 220);
  }
  function renderGh() {
    const el = $('#ghsheet');
    const g = M.gh;
    if (!g) return;
    const waiting = g.step === 'code' && g.opened;
    const [mood, say] = {
      start: ['work', t('ghStarting')],
      code: g.opened ? ['idle', t('ghSay3')] : g.copied ? ['excited', t('ghSay2')] : ['wave', t('ghSay1')],
      ok: ['happy', t('qProThanks')],
      not: ['sad', t('ghSayNot')],
      fail: ['sad', t('ghSayFail')],
    }[g.step];
    const gh = `<span class="ghmark">${BRAND_ICONS.github}</span>`;
    const step = (n, done, active, title, extra = '') => `
      <div class="ghstep${done ? ' done' : ''}${active ? ' active' : ''}">
        <span class="ghnum">${done ? '✓' : n}</span>
        <div class="ghstep-body"><div class="ghstep-title">${esc(title)}</div>${extra}</div></div>`;
    let body = '';
    if (g.step === 'start') {
      body = `<div class="ghwait"><span class="spin"></span>${esc(t('ghStarting'))}</div>`;
    } else if (g.step === 'code') {
      body = step(1, g.copied, !g.copied, t('ghStep1'), `<div class="ghcoderow">
          <code class="ghcode">${esc(g.code)}</code>
          <button class="btn ${g.copied ? '' : 'primary'}" data-act="ghCopy">${g.copied ? '✓ ' + esc(t('ghCopied')) : '📋 ' + esc(t('ghCopy'))}</button></div>`)
        + step(2, g.opened, g.copied && !g.opened, t('ghStep2'),
          `<button class="btn ghbtn ${g.copied && !g.opened ? 'primary' : ''}" data-act="ghOpen">${gh} ${esc(t('ghOpen'))}</button>`)
        + step(3, false, waiting, t('ghStep3'), waiting ? `<div class="ghwait"><span class="spin"></span>${esc(t('ghWaiting'))}</div>` : '');
    } else {
      const text = g.step === 'ok' ? fmt(esc(t('ghOk')), `<b>${esc(g.login)}</b>`)
        : g.step === 'not' ? fmt(esc(t('qProGhNot')), `<b>${esc(g.login)}</b>`)
        : esc(g.err);
      body = `<p class="ghresult">${text}</p>`;
    }
    const buttons = g.step === 'ok' ? `<button class="btn primary" data-act="ghClose">${esc(t('ghClose'))}</button>`
      : g.step === 'not' ? `<button class="btn" data-open="${esc(GUIDE.home())}">${esc(t('ghHowTo'))}</button><button class="btn primary" data-act="ghClose">${esc(t('ghClose'))}</button>`
      : g.step === 'fail' ? `<button class="btn" data-act="ghClose">${esc(t('ghClose'))}</button><button class="btn primary" data-act="proGitHub">${esc(t('ghRetry'))}</button>`
      : `<button class="btn" data-act="ghClose">${esc(t('ghCancel'))}</button>`;
    el.innerHTML = `<div class="ghbox" role="dialog" aria-modal="true" aria-label="${esc(t('ghTitle'))}">
      <div class="ghtalk"><div class="ghnozzy">${Nozzy.svg(mood)}</div><div class="ghsay">${esc(say)}</div></div>
      <div class="ghcard ghcard-${g.step}">
        <div class="ghhead">${gh}<div><div class="ghtitle">${esc(t('ghTitle'))}</div><div class="ghsub">${esc(t('ghNoPerm'))}</div></div></div>
        <div class="ghsteps">${body}</div>
        <div class="ghbuttons">${buttons}</div>
      </div></div>`;
    if (el.hidden) {
      el.hidden = false;
      requestAnimationFrame(() => el.classList.add('on'));
    }
  }
  function proOn() {
    M.store.pro = true;
    render();
    showStage('happy', t('qProThanks'), '', 2600);
  }

  /* ---------- eventi ---------- */

  function bindEvents() {
    document.addEventListener('click', async (e) => {
      const hit = (attr) => e.target.closest(`[${attr}]`);

      const open = hit('data-open');
      if (open) return api.open(open.getAttribute('data-open'));

      const nav = hit('data-nav');
      if (nav) return setSection(nav.getAttribute('data-nav'));

      const lang = hit('data-lang');
      if (lang) return setLang(lang.getAttribute('data-lang'));

      const pop = hit('data-pop');
      if (pop) return showStatPop(pop.getAttribute('data-pop'));

      const goto = hit('data-goto');
      if (goto) return setSection(goto.getAttribute('data-goto'));

      const del = hit('data-del');
      if (del) {
        M.files = M.files.filter((f) => f.id !== +del.getAttribute('data-del'));
        return render();
      }

      const sl = hit('data-slice');
      if (sl) {
        const f = M.files.find((x) => x.id === +sl.getAttribute('data-slice'));
        return f && sliceFile(f);
      }

      const rsl = hit('data-reslice');
      if (rsl) {
        const f = M.files.find((x) => x.id === +rsl.getAttribute('data-reslice'));
        return f && sliceFile(f, true);
      }

      const cmp = hit('data-compare');
      if (cmp) {
        const f = M.files.find((x) => x.id === +cmp.getAttribute('data-compare'));
        return f && showComparePicker(f);
      }

      const log = hit('data-log');
      if (log) {
        const f = M.files.find((x) => x.id === +log.getAttribute('data-log'));
        return f && f.analysis && logEntry(
          f.name.replace(/\.3mf$/i, ''),
          f.analysis.plates.filter((p) => !f.excluded.has(p.index))
        );
      }

      const hdel = hit('data-histdel');
      if (hdel) {
        const [gone] = M.store.history.splice(+hdel.getAttribute('data-histdel'), 1);
        if (gone && gone.stock) StockLib.restore(M.store.materials, gone.stock);
        persist();
        return render();
      }

      const opin = hit('data-openin');
      if (opin) {
        const f = M.files.find((x) => x.id === +opin.getAttribute('data-openin'));
        const spSpec = selectedPrinter().slicing;
        if (f && spSpec) {
          api.openInSlicer(spSpec.engine, f.path).then((ok) => {
            if (!ok) toast(fmt(t('slicerNotFound'), slicerAppName(spSpec.engine)));
          });
        }
        return;
      }

      const selAll = hit('data-selall');
      const selNone = hit('data-selnone');
      if (selAll || selNone) {
        const el = selAll || selNone;
        const f = M.files.find((x) => x.id === +el.getAttribute(selAll ? 'data-selall' : 'data-selnone'));
        if (f) {
          if (!f.toSlice) f.toSlice = new Set();
          if (selAll) {
            f.excluded = new Set();
            if (f.analysis) {
              const have = new Set(f.analysis.plates.map((p) => p.index));
              f.toSlice = new Set(Array.from({ length: f.thumbs.length }, (_, i) => i + 1).filter((n) => !have.has(n)));
            }
          } else {
            f.excluded = f.analysis
              ? new Set(f.analysis.plates.map((p) => p.index))
              : new Set(Array.from({ length: f.thumbs.length }, (_, i) => i + 1));
            f.toSlice = new Set();
          }
          render();
        }
        return;
      }

      const morePick = hit('data-more');
      if (morePick) {
        const [id, idx] = morePick.getAttribute('data-more').split(':').map(Number);
        const f = M.files.find((x) => x.id === id);
        if (f) {
          if (!f.toSlice) f.toSlice = new Set();
          if (f.toSlice.has(idx)) f.toSlice.delete(idx);
          else f.toSlice.add(idx);
          render();
        }
        return;
      }

      const plate = hit('data-plate');
      if (plate) {
        const [id, idx] = plate.getAttribute('data-plate').split(':').map(Number);
        const f = M.files.find((x) => x.id === id);
        if (f) {
          if (f.excluded.has(idx)) f.excluded.delete(idx);
          else f.excluded.add(idx);
          render();
        }
        return;
      }

      const source = hit('data-source');
      if (source) {
        M.store.source = source.getAttribute('data-source');
        persist();
        return render();
      }

      const qpos = hit('data-qlogopos');
      if (qpos) {
        M.store.quote.logoPos = qpos.getAttribute('data-qlogopos');
        persist();
        return render();
      }

      const qtab = hit('data-qtab');
      if (qtab) {
        M.quoteTab = qtab.getAttribute('data-qtab');
        return render();
      }

      const qmode = hit('data-qmode');
      if (qmode) {
        M.store.quote.mode = qmode.getAttribute('data-qmode');
        persist();
        return render();
      }

      const buy = hit('data-buy');
      if (buy) {
        const m = M.store.materials[+buy.getAttribute('data-buy')];
        return m && api.open(amazonURL(`${m.brand ? m.brand + ' ' : ''}${m.type} ${m.name} filamento 1kg`));
      }

      const matdel = hit('data-matdel');
      if (matdel) {
        M.store.materials.splice(+matdel.getAttribute('data-matdel'), 1);
        persist();
        return render();
      }

      const prndel = hit('data-prndel');
      if (prndel) {
        M.store.printers.splice(+prndel.getAttribute('data-prndel'), 1);
        persist();
        return render();
      }

      const selprn = hit('data-selprinter');
      if (selprn) {
        const p = M.store.printers[+selprn.getAttribute('data-selprinter')];
        if (p) {
          M.store.selPrinter = p.name;
          persist();
          render();
        }
        return;
      }

      const pose = hit('data-pose');
      if (pose) {
        const p = M.poses[+pose.getAttribute('data-pose')];
        if (p && M.baseMesh) {
          M.chosenPose = p.id;
          M.mesh = window.MeshLib.place(M.baseMesh, p.rot);
          render();
        }
        return;
      }

      const act = hit('data-act');
      if (!act) return;
      switch (act.getAttribute('data-act')) {
        case 'pick3mf':
          return addPaths(await api.pickFiles());
        case 'pickModel': {
          const p = await api.pickModel();
          return p && loadModel(p);
        }
        case 'locateBambu':
          return locateBambu();
        case 'histSaveProj':
          return logProject();
        case 'histExport':
          return exportHistory();
        case 'quoteExport':
          return exportQuote();
        case 'quoteAccentReset':
          M.store.quote.accent = QP_ACCENT;
          persist();
          return render();
        case 'quoteLogoPick': {
          const r = await api.pickQuoteLogo();
          if (r && r.error) return toast(t('qLogoBig'));
          if (typeof r === 'string' && r) {
            M.store.quote.logo = r;
            persist();
            render();
          }
          return;
        }
        case 'quoteLogoDel':
          M.store.quote.logo = '';
          persist();
          return render();
        case 'addPreset':
          return addPreset();
        case 'addBlank':
          M.store.materials.unshift({ brand: '', name: 'Nuovo', type: 'PLA Basic', colorHex: '#8E9089', costPerKg: 22.99, densityGcm3: 1.24, stockKg: null, salePrice: null });
          persist();
          return render();
        case 'resetMaterials':
          M.store.materials = window.DEFAULTS.materials.map((m) => ({ ...m }));
          persist();
          return render();
        case 'addPrinter':
          M.store.printers.unshift({ name: 'Nuova', watts: 120, wearPerHour: 0.08, setupCost: 0.15 });
          persist();
          return render();
        case 'resetPrinters':
          M.store.printers = window.DEFAULTS.printers.map((p) => ({ ...p }));
          M.store.selPrinter = M.store.printers[0].name;
          persist();
          return render();
        case 'sliceOriented':
          return sliceOriented();
        case 'proBuy':
          return api.openProBot();
        case 'proCard':
          return api.openProCard();
        case 'proGitHub':
          return proGitHub();
        case 'ghCopy':
          await api.githubCopy();
          if (M.gh) { M.gh.copied = true; renderGh(); }
          return;
        case 'ghOpen':
          await api.githubOpen();
          if (M.gh) { M.gh.opened = true; renderGh(); }
          return;
        case 'ghClose':
          return ghClose();
        case 'sliceCancel':
          if (!M.slicing || M.slicing.cancelling) return;
          M.slicing.cancelling = true;
          sliceTick();
          return api.sliceCancel();
        case 'starGo':
          api.open(REPO);
          starClose(true);
          return showStage('happy', t('starThanks'), '', 2600);
        case 'starSide':
          // chi la lascia dal pulsante non riceve più la richiesta
          api.open(REPO);
          M.store.starDone = true;
          persist();
          return;
        case 'starLater':
          return starClose(false);
        case 'starNever':
          return starClose(true);
        case 'proCode':
          return submitPro();
        default:
          return;
      }
    });

    // campi di testo/numero: aggiornano il modello senza ridisegnare (non si perde il fuoco)
    document.addEventListener('input', (e) => {
      const el = e.target;

      // campi del preventivo: si salvano e aggiornano l'anteprima senza rifare la pagina
      const qf = el.getAttribute('data-quote');
      if (qf) {
        if (qf === 'client') M.quoteClient = el.value;
        else if (qf === 'object') {
          M.quoteObject = el.value;
          M.quoteObjectFor = fileNames();
        }
        else {
          M.store.quote[qf] = el.dataset.num ? num(el.value) : el.value;
          persist();
        }
        const prev = $('#qprev');
        if (prev) prev.innerHTML = `<style>${QP_CSS}</style>` + quoteInner();
        return;
      }

      const store = el.getAttribute('data-store');
      if (store) {
        M.store[store] = el.dataset.num ? num(el.value) : el.value;
        persist();
        if (store === 'failurePct') $('#failLbl').textContent = `${Math.round(num(el.value))} %`;
        if (['msrp', 'spoolPrice', 'otherPrice'].includes(store) && M.section === 'colors') {
          $('#colorsBody').innerHTML = colorsBody();
        }
        return;
      }

      const mat = el.getAttribute('data-mat');
      if (mat) {
        const [i, field] = mat.split(':');
        const m = M.store.materials[+i];
        if (!m) return;
        if (field === 'brand' || field === 'name' || field === 'type' || field === 'colorHex') m[field] = el.value;
        else if (field === 'salePrice' || field === 'stockKg') m[field] = el.value === '' ? null : num(el.value);
        if (field === 'stockKg') el.classList.toggle('low', StockLib.isLow(m));
        else m[field] = num(el.value);
        // il badge "offerta" è l'unica cosa che cambia nella riga: si aggiorna a mano
        if (field === 'salePrice' || field === 'costPerKg') {
          const cell = el.closest('td');
          const badge = cell.querySelector('.badge');
          if (onSale(m) && !badge) cell.insertAdjacentHTML('afterbegin', `<span class="badge green">${esc(t('onSaleBadge'))}</span>`);
          if (!onSale(m) && badge) badge.remove();
        }
        persist();
        return;
      }

      const prn = el.getAttribute('data-prn');
      if (prn) {
        const [i, field] = prn.split(':');
        const p = M.store.printers[+i];
        if (!p) return;
        const wasSelected = M.store.selPrinter === p.name;
        p[field] = el.dataset.num ? num(el.value) : el.value;
        if (field === 'name' && wasSelected) M.store.selPrinter = p.name;
        persist();
        return;
      }

      if (el.getAttribute('data-act') === 'threshold') {
        M.supportThreshold = num(el.value, 45);
        $('#thrLbl').textContent = `${M.supportThreshold}°`;
        if (viewer) viewer.setThreshold(M.supportThreshold);
        return;
      }

      if (el.id === 'proCode') { $('#proErr').hidden = true; el.classList.remove('wrong'); }
    });

    document.addEventListener('change', (e) => {
      const el = e.target;

      // scomposizione visibile nel preventivo (v1.3)
      if (el.hasAttribute('data-qdetail') || el.hasAttribute('data-qvat')) {
        M.store.quote[el.hasAttribute('data-qvat') ? 'vat' : 'detail'] = el.checked;
        persist();
        const prev = $('#qprev');
        if (prev) prev.innerHTML = `<style>${QP_CSS}</style>` + quoteInner();
        return;
      }

      // selettore ugello/layer dello slicing integrato (v1.2)
      const slcfg = el.getAttribute('data-slcfg');
      if (slcfg) {
        M.store[slcfg] = parseFloat(el.value);
        if (slcfg === 'nozzle') {
          const layers = LAYERS_BY_NOZZLE[M.store.nozzle] || LAYERS_BY_NOZZLE[0.4];
          if (!layers.includes(M.store.layerHeight)) M.store.layerHeight = DEFAULT_LAYER[M.store.nozzle] || 0.2;
        }
        persist();
        return render();
      }

      const preset = el.getAttribute('data-preset');
      if (preset) {
        if (preset === 'brand') {
          M.presetBrand = el.value;
          M.presetType = null;
          M.presetItem = 0;
          return render();
        }
        if (preset === 'type') {
          M.presetType = el.value;
          M.presetItem = 0;
          return render();
        }
        M.presetItem = +el.value;
        return;
      }

      const act = el.getAttribute('data-act');
      if (act === 'selPrinter') {
        M.store.selPrinter = el.value;
        persist();
        return render();
      }
      if (act === 'currency') {
        M.store.currency = el.value;
        M.store.eurRate = CURRENCIES[el.value].rate;
        persist();
        return render();
      }
      // le pose si ricalcolano solo al rilascio dello slider: è l'operazione più pesante
      if (act === 'threshold' && M.baseMesh) {
        M.poses = window.MeshLib.candidates(M.baseMesh, M.supportThreshold);
        render();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && M.gh) return ghClose();
      if (e.key === 'Escape' && M.star) return starClose(false);
      if (e.key === 'Enter' && e.target.id === 'proCode') submitPro();
    });

    /* Nozzy in primo piano: un clic lo rimanda via (tranne mentre lavora) */
    $('#stage').addEventListener('click', () => {
      if (stage.mood && stage.mood !== 'work') hideStage();
    });

    /* logo del preventivo trascinato sulla finestra: stesso formato e limite del pulsante */
    const IMAGE_RE = /\.(png|jpe?g|svg|webp)$/i;
    const setQuoteLogo = (file) => {
      if (file.size > 2 * 1024 * 1024) return oops(t('qLogoBig'));
      const reader = new FileReader();
      reader.onload = () => {
        // alcuni sistemi non danno il tipo dell'SVG: senza, il browser non lo mostrerebbe
        M.store.quote.logo = /\.svg$/i.test(file.name)
          ? String(reader.result).replace(/^data:[^;,]*/, 'data:image/svg+xml')
          : String(reader.result);
        persist();
        setSection('quote');
        // Nozzy festeggia il logo nuovo, come quando un costo è pronto
        showStage('happy', t('qLogoSet'), file.name, 2600);
      };
      reader.readAsDataURL(file);
    };

    /* trascinamento dei file sulla finestra */
    const dropzone = $('#drag');
    dropzone.innerHTML = `<div class="nozzy-drag">${Nozzy.svg('excited')}</div>`;
    const over = (on) => dropzone.classList.toggle('on', on);
    document.addEventListener('dragover', (e) => {
      e.preventDefault();
      over(true);
    });
    document.addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) over(false);
    });
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      over(false);
      const dropped = [...e.dataTransfer.files];
      // un'immagine trascinata diventa il logo del preventivo
      const image = dropped.find((f) => IMAGE_RE.test(f.name));
      if (image) setQuoteLogo(image);
      const paths = dropped.filter((f) => f !== image).map((f) => api.pathFor(f)).filter(Boolean);
      const models = paths.filter((p) => /\.(stl|obj|step|stp)$/i.test(p));
      addPaths(paths);
      if (models.length && !paths.some((p) => /\.3mf$/i.test(p))) loadModel(models[0]);
      // niente di leggibile (es. G-code puro): avvisa invece di restare muti
      else if (paths.length && !models.length && !paths.some((p) => /\.3mf$/i.test(p))) oops(t('errGcode'));
    });

    /* eventi dal processo principale */
    api.onOpenFiles((files) => addPaths(files));
    // avanzamento piatto per piatto nella barra di lavoro
    api.onSliceProgress(({ done, total }) => {
      if (!M.busyBase) return;
      const pct = Math.round(((done - 1) / total) * 100);
      setBusy(`${M.busyBase}  ·  ${done}/${total} · ${pct}%`);
    });
    const updateBar = (html) => {
      document.querySelectorAll('.update-bar').forEach((b) => b.remove());
      const bar = document.createElement('div');
      bar.className = 'update-bar';
      bar.innerHTML = `${html}<button class="x" data-dismiss="1">✕</button>`;
      bar.addEventListener('click', (e) => {
        if (e.target.closest('[data-dismiss]')) bar.remove();
        if (e.target.closest('[data-install]')) {
          e.target.closest('[data-install]').disabled = true;
          api.installUpdate();
        }
      });
      document.body.appendChild(bar);
    };
    // versioni che non si aggiornano da sole (portatile): avviso con il link
    api.onUpdate((tag) =>
      updateBar(`<span>⬆︎ ${esc(fmt(t('updateAvail'), tag))}</span>
        <button class="btn small primary" data-open="https://github.com/emanueletech/3d-print-cost/releases/latest">${esc(t('updateGet'))}</button>`)
    );
    // installer Windows, AppImage e .deb: la versione nuova è già scaricata
    api.onUpdateReady((tag) =>
      updateBar(`<span>⬆︎ ${esc(fmt(t('updateReady'), tag))}</span>
        <button class="btn small primary" data-install="1">${esc(t('updateRestart'))}</button>`)
    );
    api.onPro(proOn);
    api.onProOff(() => {
      M.store.pro = false;
      render();
    });
    api.onMenu(async (action) => {
      if (action === 'open3mf') return addPaths(await api.pickFiles());
      if (action === 'openModel') {
        const p = await api.pickModel();
        return p && loadModel(p);
      }
      if (action === 'locateBambu') return locateBambu();
    });
  }

  /* ---------- avvio ---------- */

  async function start() {
    const [store, info, defaults] = await Promise.all([api.loadStore(), api.info(), api.defaults()]);
    M.store = store;
    M.bambu = info.bambu;
    M.github = !!info.github;
    // lingua: scelta salvata → lingua di sistema → inglese (per i sistemi non IT/EN/ES/FR)
    M.lang = store.lang
      || (LANGS.find((l) => l.id === (info.locale || 'en').slice(0, 2)) || LANGS.find((l) => l.id === 'en')).id;
    if (!store.selPrinter && store.printers.length) M.store.selPrinter = store.printers[0].name;
    document.documentElement.lang = M.lang;

    // i default servono ai pulsanti "ripristina" e al menu dei preset
    window.DEFAULTS = { materials: defaults.materials, printers: defaults.printers };
    window.PRESETS = defaults.presets;

    api.setMenuLang(M.lang);
    bindEvents();
    render();

    const pending = await api.ready();
    if (pending.pro) proOn();
    if (pending.files.length) addPaths(pending.files);
  }

  /** un errore all'avvio non deve lasciare una finestra vuota e muta */
  function fatal(err) {
    console.error(err);
    document.getElementById('main').innerHTML =
      `<h1>⚠️</h1><div class="card"><div class="empty">${esc(String((err && err.message) || err))}</div></div>`;
  }

  window.addEventListener('error', (e) => console.error(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => console.error(e.reason));

  start().catch(fatal);
})();
