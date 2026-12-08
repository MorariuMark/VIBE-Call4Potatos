import type { FarmCardKind } from './farmMemoryLogic.js';

export type MemoryCardFaceKey = FarmCardKind | 'back';

const CARD_BASE_DEFS = `
  <defs>
    <linearGradient id="cardCream" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#fffaf0"/>
      <stop offset="100%" stop-color="#f5e3be"/>
    </linearGradient>
    <linearGradient id="barnRedGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#b83226"/>
      <stop offset="100%" stop-color="#7c1e16"/>
    </linearGradient>
    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#2a1608" flood-opacity="0.28"/>
    </filter>
  </defs>
`;

const ILLUSTRATION_BY_KIND: Record<FarmCardKind, { label: string; bg: string; art: string }> = {
  wheat: {
    label: 'WHEAT',
    bg: '#e8f4d4',
    art: `
      <g filter="url(#softShadow)">
        <path d="M 128 210 L 128 74" stroke="#c78a24" stroke-width="8" stroke-linecap="round"/>
        <path d="M 128 210 Q 102 150 92 88" fill="none" stroke="#d49b2a" stroke-width="7" stroke-linecap="round"/>
        <path d="M 128 210 Q 154 150 164 88" fill="none" stroke="#d49b2a" stroke-width="7" stroke-linecap="round"/>
        <!-- Wheat grains -->
        <g fill="#f7c844" stroke="#6b3e11" stroke-width="3">
          <ellipse cx="128" cy="70" rx="10" ry="16"/>
          <ellipse cx="114" cy="92" rx="9" ry="14" transform="rotate(-24 114 92)"/>
          <ellipse cx="142" cy="92" rx="9" ry="14" transform="rotate(24 142 92)"/>
          <ellipse cx="112" cy="116" rx="9" ry="14" transform="rotate(-28 112 116)"/>
          <ellipse cx="144" cy="116" rx="9" ry="14" transform="rotate(28 144 116)"/>
          <ellipse cx="114" cy="140" rx="9" ry="13" transform="rotate(-24 114 140)"/>
          <ellipse cx="142" cy="140" rx="9" ry="13" transform="rotate(24 142 140)"/>
          <ellipse cx="90" cy="84" rx="8" ry="13" transform="rotate(-18 90 84)"/>
          <ellipse cx="166" cy="84" rx="8" ry="13" transform="rotate(18 166 84)"/>
        </g>
        <!-- Red harvest ribbon -->
        <rect x="108" y="166" width="40" height="14" rx="5" fill="#d93829" stroke="#4a140d" stroke-width="3"/>
        <path d="M 118 180 L 106 202 L 120 196 Z" fill="#b8271b" stroke="#4a140d" stroke-width="2.5"/>
        <path d="M 138 180 L 150 202 L 136 196 Z" fill="#b8271b" stroke="#4a140d" stroke-width="2.5"/>
      </g>
    `,
  },
  barn: {
    label: 'RED BARN',
    bg: '#dff1ff',
    art: `
      <g filter="url(#softShadow)">
        <!-- Silo -->
        <rect x="172" y="102" width="30" height="94" fill="#d4dde6" stroke="#2d1a0d" stroke-width="3.5"/>
        <path d="M 170 102 Q 187 74 204 102 Z" fill="#92a4b8" stroke="#2d1a0d" stroke-width="3.5"/>
        <!-- Barn body -->
        <polygon points="54,196 54,122 80,82 128,62 176,82 176,196" fill="#cf382b" stroke="#2d1a0d" stroke-width="4"/>
        <!-- Roof trim -->
        <polyline points="46,126 78,80 128,58 178,80 184,126" fill="none" stroke="#fff4dc" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="46,126 78,80 128,58 178,80 184,126" fill="none" stroke="#2d1a0d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Loft window -->
        <rect x="114" y="88" width="28" height="24" rx="3" fill="#ffe17d" stroke="#2d1a0d" stroke-width="3"/>
        <line x1="128" y1="88" x2="128" y2="112" stroke="#2d1a0d" stroke-width="2.5"/>
        <line x1="114" y1="100" x2="142" y2="100" stroke="#2d1a0d" stroke-width="2.5"/>
        <!-- Double barn doors with white X -->
        <rect x="92" y="132" width="72" height="64" fill="#8f2419" stroke="#2d1a0d" stroke-width="3.5"/>
        <rect x="96" y="136" width="31" height="56" fill="#b32f22" stroke="#fff4dc" stroke-width="3"/>
        <rect x="129" y="136" width="31" height="56" fill="#b32f22" stroke="#fff4dc" stroke-width="3"/>
        <line x1="98" y1="138" x2="125" y2="190" stroke="#fff4dc" stroke-width="3"/>
        <line x1="125" y1="138" x2="98" y2="190" stroke="#fff4dc" stroke-width="3"/>
        <line x1="131" y1="138" x2="158" y2="190" stroke="#fff4dc" stroke-width="3"/>
        <line x1="158" y1="138" x2="131" y2="190" stroke="#fff4dc" stroke-width="3"/>
      </g>
    `,
  },
  tractor: {
    label: 'TRACTOR',
    bg: '#e5f2d8',
    art: `
      <g filter="url(#softShadow)">
        <!-- Exhaust pipe -->
        <rect x="154" y="74" width="10" height="36" rx="3" fill="#4f5866" stroke="#1f150e" stroke-width="3"/>
        <circle cx="159" cy="64" r="7" fill="#e6edf5" opacity="0.85"/>
        <circle cx="169" cy="54" r="9" fill="#e6edf5" opacity="0.65"/>
        <!-- Cabin -->
        <rect x="64" y="84" width="54" height="54" rx="6" fill="#44a348" stroke="#1f150e" stroke-width="3.5"/>
        <rect x="74" y="92" width="34" height="28" rx="4" fill="#9fe0ff" stroke="#1f150e" stroke-width="3"/>
        <!-- Hood -->
        <rect x="116" y="108" width="68" height="38" rx="8" fill="#4fbf53" stroke="#1f150e" stroke-width="3.5"/>
        <rect x="126" y="118" width="46" height="8" rx="3" fill="#f7c844" stroke="#1f150e" stroke-width="2.5"/>
        <!-- Rear big wheel -->
        <circle cx="88" cy="164" r="34" fill="#2b2e38" stroke="#141110" stroke-width="4"/>
        <circle cx="88" cy="164" r="17" fill="#f7c844" stroke="#141110" stroke-width="3.5"/>
        <circle cx="88" cy="164" r="6" fill="#2b2e38"/>
        <!-- Front wheel -->
        <circle cx="170" cy="176" r="22" fill="#2b2e38" stroke="#141110" stroke-width="4"/>
        <circle cx="170" cy="176" r="10" fill="#f7c844" stroke="#141110" stroke-width="3"/>
      </g>
    `,
  },
  pumpkin: {
    label: 'PUMPKIN',
    bg: '#fdecd2',
    art: `
      <g filter="url(#softShadow)">
        <!-- Stem & leaf -->
        <path d="M 122 86 Q 126 56 144 54 Q 140 72 136 88 Z" fill="#5e8c31" stroke="#263814" stroke-width="3.5"/>
        <path d="M 118 76 Q 94 64 88 80 Q 106 88 120 84 Z" fill="#77b33d" stroke="#263814" stroke-width="3"/>
        <!-- Pumpkin ribs -->
        <ellipse cx="90" cy="142" rx="36" ry="52" fill="#df6b1d" stroke="#3b1b08" stroke-width="3.5"/>
        <ellipse cx="166" cy="142" rx="36" ry="52" fill="#df6b1d" stroke="#3b1b08" stroke-width="3.5"/>
        <ellipse cx="108" cy="142" rx="34" ry="56" fill="#f27f24" stroke="#3b1b08" stroke-width="3.5"/>
        <ellipse cx="148" cy="142" rx="34" ry="56" fill="#f27f24" stroke="#3b1b08" stroke-width="3.5"/>
        <ellipse cx="128" cy="142" rx="28" ry="58" fill="#ff9838" stroke="#3b1b08" stroke-width="3.5"/>
        <!-- Highlight -->
        <path d="M 114 106 Q 108 134 114 168" fill="none" stroke="#ffd28a" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
      </g>
    `,
  },
  cow: {
    label: 'DAIRY COW',
    bg: '#e8f5e9',
    art: `
      <g filter="url(#softShadow)">
        <!-- Ears & horns -->
        <ellipse cx="70" cy="108" rx="22" ry="12" transform="rotate(-18 70 108)" fill="#fff8f0" stroke="#241610" stroke-width="3.5"/>
        <ellipse cx="186" cy="108" rx="22" ry="12" transform="rotate(18 186 108)" fill="#2e2a28" stroke="#241610" stroke-width="3.5"/>
        <path d="M 88 86 Q 78 62 96 68" fill="#e6cfa3" stroke="#241610" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M 168 86 Q 178 62 160 68" fill="#e6cfa3" stroke="#241610" stroke-width="3.5" stroke-linecap="round"/>
        <!-- Head -->
        <rect x="82" y="82" width="92" height="96" rx="36" fill="#fffaf2" stroke="#241610" stroke-width="4"/>
        <!-- Cow spot -->
        <path d="M 134 83 Q 172 86 173 122 Q 148 130 138 110 Q 124 98 134 83 Z" fill="#2e2a28"/>
        <!-- Eyes -->
        <circle cx="106" cy="120" r="7" fill="#1b1412"/>
        <circle cx="108" cy="118" r="2.5" fill="#ffffff"/>
        <circle cx="150" cy="120" r="7" fill="#1b1412"/>
        <circle cx="152" cy="118" r="2.5" fill="#ffffff"/>
        <!-- Pink snout -->
        <rect x="86" y="138" width="84" height="44" rx="22" fill="#f7a8b8" stroke="#241610" stroke-width="3.5"/>
        <circle cx="110" cy="158" r="5.5" fill="#8f3d4f"/>
        <circle cx="146" cy="158" r="5.5" fill="#8f3d4f"/>
        <!-- Cowbell -->
        <path d="M 116 184 L 140 184 L 146 204 L 110 204 Z" fill="#f7c844" stroke="#241610" stroke-width="3"/>
        <circle cx="128" cy="206" r="4" fill="#b88414" stroke="#241610" stroke-width="2"/>
      </g>
    `,
  },
  chicken: {
    label: 'HEN',
    bg: '#fff3d6',
    art: `
      <g filter="url(#softShadow)">
        <!-- Legs -->
        <path d="M 114 176 L 114 198 M 104 198 L 122 198" stroke="#f09b22" stroke-width="5" stroke-linecap="round"/>
        <path d="M 142 176 L 142 198 M 132 198 L 150 198" stroke="#f09b22" stroke-width="5" stroke-linecap="round"/>
        <!-- Red comb -->
        <path d="M 104 78 Q 108 54 124 66 Q 134 48 144 68 Q 158 58 154 82 Z" fill="#e03b2b" stroke="#2b140d" stroke-width="3.5"/>
        <!-- Plump body -->
        <ellipse cx="128" cy="134" rx="52" ry="48" fill="#fffaf0" stroke="#2b140d" stroke-width="4"/>
        <!-- Wing -->
        <ellipse cx="116" cy="140" rx="26" ry="18" transform="rotate(-12 116 140)" fill="#f2dfc2" stroke="#2b140d" stroke-width="3"/>
        <!-- Beak & wattle -->
        <polygon points="170,114 194,122 170,130" fill="#ffb02e" stroke="#2b140d" stroke-width="3"/>
        <ellipse cx="170" cy="136" rx="7" ry="10" fill="#e03b2b" stroke="#2b140d" stroke-width="2.5"/>
        <!-- Eye -->
        <circle cx="154" cy="110" r="6.5" fill="#1b1412"/>
        <circle cx="156" cy="108" r="2.2" fill="#ffffff"/>
      </g>
    `,
  },
};

export function buildCardFrontSvgMarkup(kind: FarmCardKind): string {
  const item = ILLUSTRATION_BY_KIND[kind];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    ${CARD_BASE_DEFS}
    <!-- Outer card -->
    <rect x="8" y="8" width="240" height="240" rx="22" fill="url(#cardCream)" stroke="#4a2610" stroke-width="8"/>
    <rect x="18" y="18" width="220" height="220" rx="16" fill="${item.bg}" stroke="#c78936" stroke-width="4"/>
    <!-- Illustration -->
    ${item.art}
    <!-- Bottom label banner -->
    <rect x="34" y="206" width="188" height="26" rx="8" fill="#4a2610" stroke="#f7c844" stroke-width="2.5"/>
    <text x="128" y="224" text-anchor="middle" font-family="monospace" font-size="16" font-weight="bold" fill="#fff6dc" letter-spacing="1.5">${item.label}</text>
  </svg>`;
}

export function buildCardBackSvgMarkup(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    ${CARD_BASE_DEFS}
    <rect x="8" y="8" width="240" height="240" rx="22" fill="url(#barnRedGrad)" stroke="#3d1d0c" stroke-width="8"/>
    <rect x="20" y="20" width="216" height="216" rx="14" fill="none" stroke="#f7c844" stroke-width="4" stroke-dasharray="10 6"/>
    <!-- Diagonal wood/barn crossbeams -->
    <line x1="34" y1="34" x2="222" y2="222" stroke="#5e140e" stroke-width="8" opacity="0.45"/>
    <line x1="222" y1="34" x2="34" y2="222" stroke="#5e140e" stroke-width="8" opacity="0.45"/>
    <!-- Center emblem -->
    <circle cx="128" cy="128" r="46" fill="#fff4d6" stroke="#3d1d0c" stroke-width="5"/>
    <circle cx="128" cy="128" r="37" fill="#f7c844" stroke="#a66814" stroke-width="3"/>
    <!-- Star / Wheat crest -->
    <polygon points="128,96 136,116 158,118 141,132 146,154 128,142 110,154 115,132 98,118 120,116" fill="#fff8e3" stroke="#5e3414" stroke-width="3" stroke-linejoin="round"/>
  </svg>`;
}
