'use strict';
/*
 * Nozzy, la mascotte: un ugello di stampante con la faccia.
 * Nozzy.svg(umore) restituisce il disegno come SVG in linea; le animazioni sono in
 * style.css (classi .nozzy-*). Umori:
 *   idle     sorride e sbatte le palpebre (schermate vuote)
 *   wave     fa l'occhiolino e saluta dondolando (sblocco, panoramica vuota)
 *   excited  occhi grandi e bocca aperta (file trascinato sulla finestra)
 *   work     guarda in basso ed estrude filamento (slicing in corso)
 *   happy    occhi chiusi dalla gioia e saltella (costo pronto)
 *   sad      occhi bassi e una lacrima (errori)
 * Lo stesso disegno, in SwiftUI, è in native/Sources/Nozzy.swift.
 */
(function () {
  let seq = 0;

  const EYES = {
    wink: (id) => `
      <path d="M68 76 Q78 66 88 76" fill="none" stroke="#2a2450" stroke-width="5" stroke-linecap="round"/>
      <g class="eyes">
        <ellipse cx="122" cy="74" rx="11" ry="14" fill="url(#ue${id})"/>
        <circle cx="118" cy="68" r="4.2" fill="#fff"/>
      </g>`,
    open: (id) => `
      <g class="eyes">
        <ellipse cx="78" cy="74" rx="11" ry="14" fill="url(#ue${id})"/>
        <ellipse cx="122" cy="74" rx="11" ry="14" fill="url(#ue${id})"/>
        <circle cx="74" cy="68" r="4.2" fill="#fff"/><circle cx="118" cy="68" r="4.2" fill="#fff"/>
        <circle cx="82" cy="79" r="2" fill="#fff" opacity=".8"/><circle cx="126" cy="79" r="2" fill="#fff" opacity=".8"/>
      </g>`,
    big: (id) => `
      <g class="eyes">
        <ellipse cx="78" cy="72" rx="13" ry="16.5" fill="url(#ue${id})"/>
        <ellipse cx="122" cy="72" rx="13" ry="16.5" fill="url(#ue${id})"/>
        <circle cx="73" cy="65" r="5.2" fill="#fff"/><circle cx="117" cy="65" r="5.2" fill="#fff"/>
        <circle cx="83" cy="78" r="2.4" fill="#fff" opacity=".85"/><circle cx="127" cy="78" r="2.4" fill="#fff" opacity=".85"/>
      </g>`,
    down: (id) => `
      <g class="eyes">
        <ellipse cx="78" cy="78" rx="11" ry="12" fill="url(#ue${id})"/>
        <ellipse cx="122" cy="78" rx="11" ry="12" fill="url(#ue${id})"/>
        <circle cx="76" cy="81" r="3.6" fill="#fff"/><circle cx="120" cy="81" r="3.6" fill="#fff"/>
      </g>`,
    closed: () => `
      <g fill="none" stroke="#2a2450" stroke-width="5" stroke-linecap="round">
        <path d="M68 77 Q78 64 88 77"/><path d="M112 77 Q122 64 132 77"/>
      </g>`,
    sad: (id) => `
      <g class="eyes">
        <ellipse cx="78" cy="79" rx="10" ry="12" fill="url(#ue${id})"/>
        <ellipse cx="122" cy="79" rx="10" ry="12" fill="url(#ue${id})"/>
        <circle cx="75" cy="75" r="3.6" fill="#fff"/><circle cx="119" cy="75" r="3.6" fill="#fff"/>
      </g>
      <g fill="none" stroke="#9d94c7" stroke-width="4" stroke-linecap="round">
        <path d="M66 62 L86 58"/><path d="M114 58 L134 62"/>
      </g>`,
  };

  const MOUTH = {
    smile: '<path d="M90 100 Q100 110 110 100" fill="none" stroke="#2a2450" stroke-width="4.5" stroke-linecap="round"/>',
    open: '<path d="M88 97 Q100 99 112 97 Q110 116 100 116 Q90 116 88 97 Z" fill="#2a2450"/><path d="M93 110 Q100 106 107 110 Q104 115 100 115 Q96 115 93 110 Z" fill="#ff7aa8"/>',
    grin: '<path d="M86 97 Q100 102 114 97 Q112 113 100 113 Q88 113 86 97 Z" fill="#2a2450"/>',
    o: '<ellipse cx="100" cy="104" rx="5" ry="5.5" fill="#2a2450"/>',
    frown: '<path d="M90 108 Q100 99 110 108" fill="none" stroke="#2a2450" stroke-width="4.5" stroke-linecap="round"/>',
  };

  const LOOK = {
    idle: { eyes: 'open', mouth: 'smile' },
    wave: { eyes: 'wink', mouth: 'open' },
    excited: { eyes: 'big', mouth: 'open' },
    work: { eyes: 'down', mouth: 'o' },
    happy: { eyes: 'closed', mouth: 'grin' },
    sad: { eyes: 'sad', mouth: 'frown' },
  };

  function svg(mood = 'idle', cls = '') {
    const id = ++seq;
    const l = LOOK[mood] || LOOK.idle;
    // il filamento esce da dentro l'ugello: va disegnato prima, dietro all'ottone
    const behind = mood === 'work'
      ? `<path class="fil" d="M100 144 V198" stroke="url(#uf${id})" stroke-width="7" fill="none"/>`
      : '';
    const extra = {
      happy: '<g class="spark" fill="#ffd86b"><path d="M30 24 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z"/><path d="M170 18 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4z"/></g>',
      excited: '<g class="spark" fill="#fff"><path d="M176 30 l2.4 6 6 2.4 -6 2.4 -2.4 6 -2.4 -6 -6 -2.4 6 -2.4z"/></g>',
      sad: '<path class="tear" d="M134 88 Q140 98 134 102 Q128 98 134 88 Z" fill="#7cc8ff"/>',
    }[mood] || '';
    return `<svg class="nozzy nozzy-${mood} ${cls}" viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="ub${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#e8e4f8"/><stop offset="1" stop-color="#cbc4ec"/></linearGradient>
    <radialGradient id="uh${id}" cx=".3" cy=".2" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <linearGradient id="un${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c98a2c"/><stop offset=".4" stop-color="#ffe09a"/><stop offset="1" stop-color="#b57a22"/></linearGradient>
    <radialGradient id="ue${id}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#3b3466"/><stop offset="1" stop-color="#151229"/></radialGradient>
    <linearGradient id="uf${id}" gradientUnits="userSpaceOnUse" x1="0" y1="144" x2="0" y2="198"><stop offset="0" stop-color="#5fd0ff"/><stop offset=".5" stop-color="#ff6fa8"/><stop offset="1" stop-color="#ffb84d"/></linearGradient>
  </defs>
  <g class="nozzy-body">
    ${behind}
    <rect x="84" y="129" width="32" height="10" rx="3" fill="url(#un${id})"/>
    <path d="M86 137 H114 L105 152 H95 Z" fill="url(#un${id})"/>
    <rect x="36" y="24" width="128" height="108" rx="34" fill="url(#ub${id})"/>
    <rect x="36" y="24" width="128" height="108" rx="34" fill="url(#uh${id})"/>
    <rect x="78" y="31" width="44" height="6" rx="3" fill="#d4cdef"/>
    <ellipse cx="60" cy="97" rx="10" ry="6" fill="#ff8fb8" opacity=".55"/>
    <ellipse cx="140" cy="97" rx="10" ry="6" fill="#ff8fb8" opacity=".55"/>
    ${EYES[l.eyes](id)}
    ${MOUTH[l.mouth]}
    ${extra}
  </g>
</svg>`;
  }

  window.Nozzy = { svg };
})();
