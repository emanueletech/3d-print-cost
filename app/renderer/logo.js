/*
 * Logo e icona di Costo Stampa 3D: Nozzy in 3D, lucido e sorridente; dal suo
 * ugello esce il filamento, che diventa la base del "3" e quindi la scritta "3D"
 * (3 e D uniti, una forma sola con una sola sfumatura azzurro → rosa → viola).
 * Niente parole e niente valuta: vale per tutte le lingue. Le lettere sono
 * tracciati, non un font.
 *
 * window.Logo.svg(layout, id) → SVG. layout:
 *   'h'      logo orizzontale (barra laterale, schermata di sblocco, README)
 *   'icon'   icona dell'app: fondo viola con gli angoli arrotondati
 *   'square' la stessa icona a tutto campo (avatar dei social, ritaglio tondo)
 * id fa da prefisso di gradienti, maschere e filtri: due loghi nella stessa
 * pagina devono averne uno diverso. scripts/make-logo.js ne ricava i file in
 * docs/logo e le icone dell'app; il Mac usa il PNG native/Logo/logo.png.
 */
(function () {
  let seq = 0;
  const R = (a) => (a * Math.PI) / 180;
  const rot = (x, y, cx, cy, deg) => {
    const t = R(deg), dx = x - cx, dy = y - cy;
    return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)];
  };
  const ANG = -9; // Nozzy leggermente inclinato
  // punta dell'ugello e direzione d'uscita del filamento, nelle coordinate di Nozzy (0..880)
  const TIP = rot(440, 792, 440, 520, ANG);
  const AXIS = [Math.sin(R(-ANG)), Math.cos(R(-ANG))];
  const smooth = (a) => a * a * (3 - 2 * a);

  // Nozzy: testa lucida, occhi ovali, sorriso e guance rosate, ugello in ottone
  function nozzy(p, shadow = true) {
    return `<g transform="rotate(${ANG} 440 520)">
    ${shadow ? `<rect x="200" y="300" width="500" height="440" rx="150" fill="#1a0f78" opacity=".5" filter="url(#${p}b30)" transform="translate(24 44)"/>` : ''}
    <rect x="388" y="700" width="104" height="38" rx="12" fill="url(#${p}brass)"/>
    <rect x="388" y="700" width="104" height="12" rx="6" fill="#fff" opacity=".25"/>
    <path d="M398 734 H482 L460 796 H420 Z" fill="url(#${p}brass)"/>
    <rect x="190" y="270" width="500" height="440" rx="150" fill="url(#${p}head)"/>
    <rect x="190" y="270" width="500" height="440" rx="150" fill="url(#${p}side)"/>
    <rect x="190" y="270" width="500" height="440" rx="150" fill="url(#${p}under)"/>
    <rect x="190" y="270" width="500" height="440" rx="150" fill="url(#${p}rim)"/>
    <path d="M300 300 Q440 282 580 300 Q600 304 596 318 Q440 302 286 322 Q282 306 300 300 Z" fill="#fff" opacity=".7" filter="url(#${p}b4)"/>
    <ellipse cx="352" cy="480" rx="45" ry="62" fill="url(#${p}eye)"/>
    <ellipse cx="528" cy="480" rx="45" ry="62" fill="url(#${p}eye)"/>
    <ellipse cx="336" cy="449" rx="15" ry="19" fill="#fff"/>
    <ellipse cx="512" cy="449" rx="15" ry="19" fill="#fff"/>
    <circle cx="367" cy="511" r="6.5" fill="#fff" opacity=".55"/>
    <circle cx="543" cy="511" r="6.5" fill="#fff" opacity=".55"/>
    <ellipse cx="290" cy="568" rx="40" ry="24" fill="#ff7eb0" opacity=".42" filter="url(#${p}b4)"/>
    <ellipse cx="590" cy="568" rx="40" ry="24" fill="#ff7eb0" opacity=".42" filter="url(#${p}b4)"/>
    <path d="M404 566 Q440 606 476 566 Q440 584 404 566 Z" fill="#241d4f" stroke="#241d4f" stroke-width="10" stroke-linejoin="round"/>
    <path d="M424 588 Q440 596 456 588 Q440 582 424 588 Z" fill="#ff6f9f" opacity=".85"/>
  </g>`;
  }

  // nastro a larghezza variabile lungo segmenti cubici [[p0, c1, c2, p1], ...]:
  // off sposta il nastro di una frazione della larghezza (verso l'alto se > 0), wk lo assottiglia
  function ribbon(segs, wAt, off = 0, wk = 1) {
    const pts = [];
    segs.forEach(([p0, c1, c2, p1], si) => {
      for (let i = si ? 1 : 0; i <= 40; i++) {
        const t = i / 40, u = 1 - t;
        const x = u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0];
        const y = u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1];
        const dx = 3 * u * u * (c1[0] - p0[0]) + 6 * u * t * (c2[0] - c1[0]) + 3 * t * t * (p1[0] - c2[0]);
        const dy = 3 * u * u * (c1[1] - p0[1]) + 6 * u * t * (c2[1] - c1[1]) + 3 * t * t * (p1[1] - c2[1]);
        const l = Math.hypot(dx, dy) || 1;
        pts.push({ x, y, nx: -dy / l, ny: dx / l });
      }
    });
    let len = 0; const acc = [0];
    for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); acc.push(len); }
    const A = [], B = [];
    pts.forEach((q, i) => {
      const w = wAt(acc[i] / len, acc[i]);
      const c = off * w, h = (w * wk) / 2, s = q.ny <= 0 ? 1 : -1;
      const ox = q.x + s * q.nx * c, oy = q.y + s * q.ny * c;
      A.push([ox + q.nx * h, oy + q.ny * h]); B.push([ox - q.nx * h, oy - q.ny * h]);
    });
    const f = (a) => a.map((v) => v.toFixed(1)).join(' ');
    return `M${f(A[0])} ` + A.slice(1).map((v) => `L${f(v)}`).join(' ') + ' ' + B.reverse().map((v) => `L${f(v)}`).join(' ') + ' Z';
  }

  const defs = (p) => `
  <linearGradient id="${p}head" x1="0" y1="0" x2=".12" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#f1edff"/><stop offset="1" stop-color="#c4b8f5"/></linearGradient>
  <linearGradient id="${p}side" x1="0" y1="0" x2="1" y2="0"><stop offset=".7" stop-color="#6f5cd0" stop-opacity="0"/><stop offset="1" stop-color="#6f5cd0" stop-opacity=".35"/></linearGradient>
  <linearGradient id="${p}under" x1="0" y1="0" x2="0" y2="1"><stop offset=".6" stop-color="#6f5cd0" stop-opacity="0"/><stop offset="1" stop-color="#6f5cd0" stop-opacity=".5"/></linearGradient>
  <radialGradient id="${p}rim" cx=".26" cy=".16" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="${p}eye" cx=".38" cy=".3" r=".75"><stop offset="0" stop-color="#3f3874"/><stop offset="1" stop-color="#0f0c24"/></radialGradient>
  <linearGradient id="${p}brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b0711c"/><stop offset=".36" stop-color="#ffe9ad"/><stop offset=".6" stop-color="#f1bd57"/><stop offset="1" stop-color="#94600f"/></linearGradient>
  <filter id="${p}b30" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="30"/></filter>
  <filter id="${p}b14" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="${p}b4" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter>`;

  // ---- icona: Nozzy grande su fondo viola, il filamento esce in diagonale ----
  function icon(p, rounded) {
    const S = 1.1, OX = 512 - 20 - 512 * S, OY = 512 - 30 - 512 * S;
    const M = ([x, y]) => [x * S + OX, y * S + OY];
    const t0 = M([TIP[0] - AXIS[0] * 14, TIP[1] - AXIS[1] * 14]); // parte dentro la punta
    const c1 = [t0[0] + AXIS[0] * 150, t0[1] + AXIS[1] * 150];
    const p1 = [790, t0[1] + 10], c2 = [650, t0[1] + 160];
    const segs = [[t0, c1, c2, p1], [p1, [2 * p1[0] - c2[0], 2 * p1[1] - c2[1]], [980, 380], [1130, 210]]];
    const wAt = (_, d) => 30 + 50 * smooth(Math.min(1, d / 230));
    const rib = (off, wk) => ribbon(segs, wAt, off, wk);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${defs(p)}
  <linearGradient id="${p}fil" gradientUnits="userSpaceOnUse" x1="${t0[0].toFixed(1)}" y1="${(t0[1] + 120).toFixed(1)}" x2="1040" y2="260"><stop offset="0" stop-color="#45d0ff"/><stop offset=".5" stop-color="#ff5c9f"/><stop offset="1" stop-color="#ffb23a"/></linearGradient>
  <linearGradient id="${p}bg" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#9575ff"/><stop offset="1" stop-color="#3b25d6"/></linearGradient>
  <radialGradient id="${p}bgl" cx=".2" cy=".1" r=".8"><stop offset="0" stop-color="#cbbcff" stop-opacity=".7"/><stop offset="1" stop-color="#cbbcff" stop-opacity="0"/></radialGradient>
  <clipPath id="${p}sq"><rect width="1024" height="1024" rx="${rounded ? 228 : 0}"/></clipPath></defs>
  <g clip-path="url(#${p}sq)">
    <rect width="1024" height="1024" fill="url(#${p}bg)"/><rect width="1024" height="1024" fill="url(#${p}bgl)"/>
    <g fill="none" stroke="#fff" stroke-opacity=".08" stroke-width="5">${[310, 430, 550, 670, 790].map((r) => `<circle cx="430" cy="520" r="${r}"/>`).join('')}</g>
    <path d="${rib(0, 1)}" fill="#1a0f78" opacity=".4" filter="url(#${p}b14)" transform="translate(10 28)"/>
    <path d="${rib(0, 1)}" fill="url(#${p}fil)"/>
    <path d="${rib(-0.22, 0.5)}" fill="#2a0e5a" opacity=".18" filter="url(#${p}b4)"/>
    <path d="${rib(0.24, 0.2)}" fill="#fff" opacity=".6" filter="url(#${p}b4)"/>
    <g transform="translate(${OX} ${OY}) scale(${S})">${nozzy(p)}</g>
  </g>
</svg>`;
  }

  // ---- logo orizzontale: Nozzy + "3D"; il filamento diventa la base del 3 ----
  // 3 e D uniti: la D si appoggia al bordo destro del 3
  const THREE_D = 'M8 22 C12 4 30 0 40 0 C58 0 70 10 70 26 C70 42 56 50 30 50 C58 50 72 60 72 76 C72 94 58 104 40 104 H22 M84 104 V0 H106 C136 0 154 22 154 52 C154 82 136 104 106 104 Z';
  function horizontal(p) {
    const K = 1.72, LX = 262, LY = 58, W = 29;
    const letters = (paint) => `<g transform="translate(${LX} ${LY}) scale(${K})"><path d="${THREE_D}" fill="none" stroke="${paint}" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    const NS = 0.34, NX = 0, NY = -42;
    const tip = [NX + TIP[0] * NS, NY + TIP[1] * NS], ax = AXIS;
    const t0 = [tip[0] - ax[0] * 5, tip[1] - ax[1] * 5];
    const end = [LX + 24 * K, LY + 104 * K]; // dentro la base del 3, nella stessa direzione
    const segs = [[t0, [t0[0] + ax[0] * 60, t0[1] + ax[1] * 60], [end[0] - 110, end[1]], end]];
    const WL = W * K; // il filamento si allarga fino allo spessore delle lettere
    const rib = ribbon(segs, (f) => (f < 0.5 ? 9 + 5 * (f / 0.5) : 14 + (WL - 14) * smooth((f - 0.5) / 0.5)));
    // lettere e filamento sono una forma sola: stesso volume, stessa luce
    const shape = (paint) => `${letters(paint)}<path d="${rib}" fill="${paint}"/>`;
    const top = LY - 24 * K, bot = LY + 130 * K, area = `x="40" y="${top.toFixed(1)}" width="560" height="${(bot - top).toFixed(1)}"`;
    // una sola sfumatura dall'ugello alla D: azzurro → rosa (base del 3) → viola
    const far = [LX + 160 * K, LY - 6 * K];
    const vx = far[0] - t0[0], vy = far[1] - t0[1];
    const pe = ((end[0] - t0[0]) * vx + (end[1] - t0[1]) * vy) / (vx * vx + vy * vy);
    const grad = (id, c) => `<linearGradient id="${p}${id}" gradientUnits="userSpaceOnUse" x1="${t0[0].toFixed(1)}" y1="${t0[1].toFixed(1)}" x2="${far[0].toFixed(1)}" y2="${far[1].toFixed(1)}">${
      [0, pe * 0.5, pe, pe + (1 - pe) * 0.4, 1].map((o, i) => `<stop offset="${o.toFixed(3)}" stop-color="${c[i]}"/>`).join('')}</linearGradient>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="36 18 532 286"><defs>${defs(p)}
  ${grad('face', ['#45d0ff', '#9d86ff', '#ff5c9f', '#b04cf5', '#5b36f2'])}
  ${grad('deep', ['#1f7fb0', '#5a45b8', '#a8226a', '#6a1fa8', '#2b1696'])}
  <linearGradient id="${p}light" gradientUnits="userSpaceOnUse" x1="0" y1="${top.toFixed(1)}" x2="0" y2="${bot.toFixed(1)}"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
  <mask id="${p}m">${shape('#fff')}</mask>
  <mask id="${p}mrim">${shape('#fff')}<g transform="translate(3 5)">${shape('#000')}</g></mask>
  <mask id="${p}mdark">${shape('#fff')}<g transform="translate(-3 -6)">${shape('#000')}</g></mask></defs>
  <g opacity=".35" filter="url(#${p}b14)" transform="translate(8 20)">${shape('#2a1a8f')}</g>
  ${[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((i) => `<g transform="translate(${(i * 0.5).toFixed(1)} ${(i * 1.05).toFixed(2)})"><rect ${area} fill="url(#${p}deep)" mask="url(#${p}m)"/></g>`).join('')}
  <rect ${area} fill="url(#${p}face)" mask="url(#${p}m)"/>
  <rect ${area} fill="url(#${p}light)" mask="url(#${p}m)"/>
  <rect ${area} fill="#fff" opacity=".5" mask="url(#${p}mrim)" filter="url(#${p}b4)"/>
  <rect ${area} fill="#1c0b50" opacity=".3" mask="url(#${p}mdark)"/>
  <g transform="translate(${NX} ${NY}) scale(${NS})">${nozzy(p)}</g>
</svg>`;
  }

  function svg(layout = 'h', id = `lg${++seq}`) {
    if (layout === 'icon') return icon(id, true);
    if (layout === 'square' || layout === 'avatar') return icon(id, false);
    return horizontal(id);
  }

  window.Logo = { svg };
})();
