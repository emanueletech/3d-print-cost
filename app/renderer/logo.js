/*
 * Logo di Costo Stampa 3D: Nozzy, il filamento che esce dall'ugello e diventa
 * la scritta "3D" a strati, come un pezzo stampato. Niente parole e niente
 * valuta: vale per tutte le lingue. Le lettere sono tracciati, non un font.
 *
 * window.Logo.svg(layout, id) → SVG. layout: 'h' (orizzontale), 'square',
 * 'avatar' (fondo scuro, disegno dentro il cerchio dei social). Lo usano la
 * barra laterale e la schermata di sblocco; scripts/make-logo.js ne ricava i
 * file in docs/logo. Stesso disegno, in SwiftUI, in native/Sources/Nozzy.swift.
 * Richiede window.Nozzy (nozzy.js).
 */
(function () {
  const THREE_D = 'M8 22 C12 4 30 0 40 0 C58 0 70 10 70 26 C70 42 56 50 30 50 C58 50 72 60 72 76 C72 94 58 104 40 104 C26 104 12 98 6 84 M118 104 V0 H140 C170 0 188 22 188 52 C188 82 170 104 140 104 Z';
  let seq = 0;

  const nozzy = (x, y, s) => window.Nozzy.svg('happy')
    .replace(/class="[^"]*"/, '').replace(' aria-hidden="true"', '')
    .replace('<svg ', `<svg x="${x}" y="${y}" width="${s}" height="${s}" `);

  function mark({ id, vb, LX, LY, K, nz, fil, g1, g2, bg = '' }) {
    const letters = `<g transform="translate(${LX} ${LY}) scale(${K})"><path d="${THREE_D}" fill="none" stroke="#fff" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    const top = LY - 20 * K, bottom = LY + 130 * K, left = LX - 20 * K, width = 230 * K;
    const n = Math.ceil((bottom - top) / (4 * K));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">
  <defs>
    <linearGradient id="${id}f" gradientUnits="userSpaceOnUse" x1="${g1}" y1="0" x2="${g2}" y2="0"><stop offset="0" stop-color="#5fd0ff"/><stop offset=".5" stop-color="#ff6fa8"/><stop offset="1" stop-color="#ffb84d"/></linearGradient>
    <mask id="${id}m">${letters}</mask>
  </defs>${bg}
  <!-- spessore: la stessa scritta, spostata e scura, dà profondità -->
  <g transform="translate(${3 * K} ${4.6 * K})" opacity=".32">${letters.replace('stroke="#fff"', 'stroke="#3a2f9e"')}</g>
  <!-- il filamento esce dall'ugello e diventa la scritta -->
  <path d="${fil}" fill="none" stroke="url(#${id}f)" stroke-width="${8.7 * K}" stroke-linecap="round"/>
  <rect x="${left}" y="${top}" width="${width}" height="${bottom - top}" fill="url(#${id}f)" mask="url(#${id}m)"/>
  <!-- righe degli strati, come in un pezzo stampato -->
  <g mask="url(#${id}m)">${[...Array(n)].map((_, i) => `<rect x="${left}" y="${(top + i * 4 * K).toFixed(1)}" width="${width}" height="${(1.05 * K).toFixed(2)}" fill="#000" opacity=".14"/>`).join('')}</g>
  ${nozzy(nz[0], nz[1], nz[2])}
</svg>`;
  }

  function svg(layout = 'h', id = `lg${++seq}`) {
    if (layout === 'h') {
      const K = 1.72, LX = 262, LY = 58;
      return mark({ id, vb: '45 26 578 251', LX, LY, K, nz: [28, 24, 240],
        fil: `M148 206 C148 262 236 262 ${LX + 6 * K} ${LY + 84 * K + 2}`, g1: 236, g2: 620 });
    }
    const K = 1.45, LX = 196, LY = 243;
    const sq = mark({ id, vb: '0 0 520 520', LX, LY, K, nz: [-20, 76, 270],
      fil: `M115 296 C115 360 160 372 ${LX + 6 * K} ${LY + 84 * K + 2}`, g1: 150, g2: 490 });
    if (layout !== 'avatar') return sq;
    return sq.replace('viewBox="0 0 520 520">', 'viewBox="-60 -60 640 640">\n  <rect x="-60" y="-60" width="640" height="640" fill="#16142e"/><circle cx="260" cy="260" r="300" fill="#1f1b45"/>');
  }

  window.Logo = { svg };
})();
