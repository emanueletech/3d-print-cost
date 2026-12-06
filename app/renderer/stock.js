/*
 * Magazzino delle bobine (v1.4.4): la colonna "Scorta kg" dei Materiali.
 * Modulo puro: lo usa il renderer (window.StockLib) e gira anche sotto Node per i test.
 *
 *  - need():    quanto filamento serve al progetto rispetto alla scorta, e quante
 *               bobine comprare davvero (chi non ha impostato la scorta compra come prima);
 *  - consume(): salvando una stampa nello Storico, i grammi usati escono dalla scorta;
 *  - restore(): cancellando quella voce dallo Storico, tornano indietro.
 */
'use strict';

(() => {
  /** sotto questa soglia la bobina è "quasi finita" */
  const LOW_KG = 0.25;

  const hasStock = (m) => !!m && typeof m.stockKg === 'number' && Number.isFinite(m.stockKg);
  const isLow = (m) => hasStock(m) && m.stockKg < LOW_KG;

  /** chiave stabile di un materiale, per ritrovarlo anche se l'elenco cambia ordine */
  const key = (m) => [m.brand || '', m.type, m.name, String(m.colorHex).toUpperCase()].join('|');

  /**
   * rows: [{hex, type, grams}] (colori del progetto); matFor(hex, type) → materiale o null.
   * Più colori possono finire sullo stesso materiale: la scorta si consuma in ordine.
   * → [{...row, mat, stockG (null = scorta non impostata), shortG, spools}]
   */
  function need(rows, matFor) {
    const left = new Map();
    return rows.map((r) => {
      const mat = matFor(r.hex, r.type);
      if (!hasStock(mat)) return { ...r, mat, stockG: null, shortG: 0, spools: Math.max(1, Math.ceil(r.grams / 1000)) };
      const k = key(mat);
      const stockG = left.has(k) ? left.get(k) : Math.max(0, mat.stockKg * 1000);
      const shortG = Math.max(0, r.grams - stockG);
      left.set(k, Math.max(0, stockG - r.grams));
      return { ...r, mat, stockG, shortG, spools: Math.ceil(shortG / 1000) };
    });
  }

  const round3 = (v) => Math.round(v * 1000) / 1000;

  /**
   * Toglie dalla scorta i grammi di perColor ({"#HEX|Tipo": g}); tocca solo i materiali
   * con la scorta impostata e non scende sotto zero.
   * → [{key, kg}] da salvare nella voce dello Storico, per poterla restituire.
   */
  function consume(perColor, matFor) {
    const used = new Map();
    for (const [k, g] of Object.entries(perColor || {})) {
      const [hex, type = 'PLA Basic'] = k.split('|');
      const mat = matFor(hex, type);
      if (!hasStock(mat) || !(g > 0)) continue;
      const kg = Math.min(mat.stockKg, g / 1000);
      if (!(kg > 0)) continue;
      mat.stockKg = round3(mat.stockKg - kg);
      const mk = key(mat);
      used.set(mk, round3((used.get(mk) || 0) + kg));
    }
    return [...used].map(([k, kg]) => ({ key: k, kg }));
  }

  /** rimette in scorta quanto consume() aveva tolto (se il materiale c'è ancora) */
  function restore(materials, used) {
    for (const u of used || []) {
      const mat = materials.find((m) => hasStock(m) && key(m) === u.key);
      if (mat && u.kg > 0) mat.stockKg = round3(mat.stockKg + u.kg);
    }
  }

  const api = { LOW_KG, hasStock, isLow, key, need, consume, restore };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.StockLib = api;
})();
