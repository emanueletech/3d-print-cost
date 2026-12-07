/*
 * Ottimizza piatti: i pezzi di più piatti ci stanno davvero su uno solo?
 * Bambu Studio e OrcaSlicer salvano nel .3mf, per ogni piatto, il rettangolo che
 * il primo strato di ogni oggetto occupa sul piatto (Metadata/plate_N.json,
 * bbox_objects[].bbox, in mm). Qui quei rettangoli si dispongono a scaffali sul
 * piatto della stampante del file, con un margine per brim e distanza tra pezzi.
 * Modulo puro: lo usa il renderer (window.PlateFit) e gira sotto Node per i test.
 * La stessa logica è in native/Sources/App.swift (PlateFit).
 */
'use strict';

(() => {
  /** margine attorno a ogni pezzo, in mm: brim e distanza tra gli oggetti */
  const GAP = 8;

  /** piatto (mm, X × Y) per nome della stampante; il più specifico prima */
  const BEDS = [
    [/a1\s*mini/i, [180, 180]],
    [/\bh2s\b/i, [340, 320]],
    [/\bh2[cd]\b/i, [325, 320]],
    [/\b(a1|p1[ps]|p2s|x1[ce]?|x1e)\b/i, [256, 256]],
    [/k1\s*max/i, [300, 300]],
    [/\bk1c?\b/i, [220, 220]],
    [/centauri/i, [256, 256]],
    [/neptune\s*4\s*pro/i, [225, 225]],
    [/core\s*one/i, [250, 220]],
    [/\bmk[34]s?\b/i, [250, 210]],
    [/\bu1\b/i, [270, 270]],
  ];

  /** → { w, h, known } per il nome della stampante (sconosciuta: 256 × 256) */
  function bedFor(name) {
    for (const [re, [w, h]] of BEDS) if (re.test(String(name || ''))) return { w, h, known: true };
    return { w: 256, h: 256, known: false };
  }

  /** rettangoli [larghezza, profondità] dal plate_N.json; null se il file non li ha */
  function rectsFromJSON(text) {
    try {
      const j = typeof text === 'string' ? JSON.parse(text) : text;
      const objs = Array.isArray(j && j.bbox_objects) ? j.bbox_objects : [];
      const rects = objs
        .map((o) => (Array.isArray(o.bbox) && o.bbox.length >= 4 ? [o.bbox[2] - o.bbox[0], o.bbox[3] - o.bbox[1]] : null))
        .filter((r) => r && r[0] > 0 && r[1] > 0);
      return rects.length ? rects : null;
    } catch {
      return null;
    }
  }

  /**
   * Prova a mettere i rettangoli su un piatto già in parte occupato (scaffali).
   * shelves: [{y, h, x}] — non viene modificato; → nuovi scaffali o null se non ci stanno.
   */
  function place(shelves, rects, bed) {
    const W = bed.w + GAP;
    const H = bed.h + GAP;
    const out = shelves.map((s) => ({ ...s }));
    // il lato lungo in orizzontale, i più alti per primi
    const rs = rects
      .map(([a, b]) => [Math.max(a, b) + GAP, Math.min(a, b) + GAP])
      .sort((p, q) => q[1] - p[1] || q[0] - p[0]);
    for (const [w0, h0] of rs) {
      let done = false;
      for (const [w, h] of [[w0, h0], [h0, w0]]) {
        if (w > W || h > H) continue;
        const s = out.find((sh) => h <= sh.h && sh.x + w <= W);
        if (s) {
          s.x += w;
          done = true;
          break;
        }
        const top = out.reduce((y, sh) => Math.max(y, sh.y + sh.h), 0);
        if (top + h <= H) {
          out.push({ y: top, h, x: w });
          done = true;
          break;
        }
      }
      if (!done) return null;
    }
    return out;
  }

  /**
   * Quanti piatti servono per stampare insieme questi piatti (ognuno resta intero)?
   * plates: [{seconds, grams, rects:[[w,h]]}], bed: {w,h}, limits: {maxSeconds, maxGrams}
   * → numero di piatti, oppure null se a un piatto mancano i rettangoli.
   */
  function pack(plates, bed, limits) {
    if (!plates.length || plates.some((p) => !p.rects || !p.rects.length)) return null;
    const area = (p) => p.rects.reduce((s, [w, h]) => s + (w + GAP) * (h + GAP), 0);
    const bins = [];
    for (const p of [...plates].sort((a, b) => area(b) - area(a))) {
      let ok = false;
      for (const b of bins) {
        if (b.seconds + p.seconds > limits.maxSeconds || b.grams + p.grams > limits.maxGrams) continue;
        const next = place(b.shelves, p.rects, bed);
        if (next) {
          Object.assign(b, { shelves: next, seconds: b.seconds + p.seconds, grams: b.grams + p.grams });
          ok = true;
          break;
        }
      }
      // da solo resta sul suo piatto, anche se la disposizione a scaffali non lo ricostruisce
      if (!ok) bins.push({ shelves: place([], p.rects, bed) || [{ y: 0, h: bed.h + GAP, x: bed.w + GAP }], seconds: p.seconds, grams: p.grams });
    }
    return bins.length;
  }

  const api = { GAP, bedFor, rectsFromJSON, place, pack };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.PlateFit = api;
})();
