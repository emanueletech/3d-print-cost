/*
 * Prezzo del preventivo (v1.4.5). Modulo puro: lo usa il renderer (window.QuoteLib)
 * e gira anche sotto Node per i test. L'app macOS fa lo stesso conto in App.swift.
 *
 * Il progetto caricato è UN pezzo. Per pezzo:
 *   produzione (costo reale) + manodopera (ore × tariffa) + extra (viti, inserti…)
 *   + margine (percentuale su questa somma, oppure importo fisso)
 *   − sconto quantità (se i pezzi arrivano alla soglia)
 * Poi × pezzi, + imballaggio e spedizione (una volta per ordine), + IVA se attiva.
 */
'use strict';

(() => {
  const n = (v, d = 0) => {
    const x = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
    return Number.isFinite(x) ? x : d;
  };
  const pos = (v, d = 0) => Math.max(0, n(v, d));

  /** q: impostazioni del preventivo (store.quote); cost: costo reale di un pezzo */
  function compute(q, cost) {
    const qty = Math.max(1, Math.round(n(q.qty, 1)));
    const production = pos(cost);
    const laborHours = pos(q.laborH);
    const labor = laborHours * pos(q.laborRate);
    const extra = pos(q.extraPiece);
    const base = production + labor + extra;
    const margin = q.mode === 'flat' ? pos(q.flat) : (base * pos(q.pct)) / 100;
    const discountPct = qty >= Math.max(2, Math.round(n(q.discountFrom, 10))) ? Math.min(100, pos(q.discountPct)) : 0;
    const discount = ((base + margin) * discountPct) / 100;
    const perPiece = base + margin - discount;
    const shipping = pos(q.shipping);
    const net = perPiece * qty + shipping;
    const vatPct = q.vat ? pos(q.vatPct, 22) : 0;
    const vat = (net * vatPct) / 100;
    return {
      qty, laborHours, vatPct, discountPct,
      // importi già moltiplicati per i pezzi, come compaiono nel documento
      production: production * qty,
      labor: labor * qty,
      extra: extra * qty,
      margin: margin * qty,
      discount: discount * qty,
      shipping, perPiece, net, vat,
      final: net + vat,
    };
  }

  const api = { compute };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.QuoteLib = api;
})();
