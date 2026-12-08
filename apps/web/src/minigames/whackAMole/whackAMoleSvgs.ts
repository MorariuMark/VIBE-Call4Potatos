export type MolePose =
  | 'peek'
  | 'up'
  | 'taunt'
  | 'bonked'
  | 'goldenUp'
  | 'goldenBonked';

export type GardenPropKind = 'carrot' | 'cabbage' | 'sign';

const STICKER_DEFS = `
  <defs>
    <filter id="stickerOutline" x="-26%" y="-26%" width="152%" height="152%" color-interpolation-filters="sRGB">
      <feMorphology in="SourceAlpha" operator="dilate" radius="6" result="dilated"/>
      <feFlood flood-color="#ffffff" flood-opacity="1" result="whiteCol"/>
      <feComposite in="whiteCol" in2="dilated" operator="in" result="stickerBorder"/>
      <feDropShadow in="stickerBorder" dx="0" dy="3" stdDeviation="2.1" flood-color="#140d08" flood-opacity="0.45" result="stickerShadow"/>
      <feMerge>
        <feMergeNode in="stickerShadow"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>
`;

/**
 * Builds animated 2.5D white-sticker SVG frames for popping garden moles.
 */
export function buildMoleSvgMarkup(pose: MolePose): string {
  const isGolden = pose === 'goldenUp' || pose === 'goldenBonked';
  const isBonked = pose === 'bonked' || pose === 'goldenBonked';
  const isTaunt = pose === 'taunt';
  const isPeek = pose === 'peek';

  const furMain = isGolden ? '#f2b824' : '#7b5033';
  const furDark = isGolden ? '#c78512' : '#56341f';
  const furBelly = isGolden ? '#ffe58a' : '#c69a74';
  const snoutFill = isGolden ? '#ffd1a3' : '#f4a3a8';
  const pawFill = isGolden ? '#ffd86b' : '#9c6c4a';

  let bodyTilt = 0;
  let scaleX = 1;
  let scaleY = 1;
  let headDropY = 0;

  if (isTaunt) {
    bodyTilt = 5;
  } else if (isPeek) {
    scaleX = 0.94;
    scaleY = 0.88;
    headDropY = 18;
  } else if (isBonked) {
    scaleX = 1.1;
    scaleY = 0.82;
    headDropY = 14;
  }

  const eyeMarkup = isBonked
    ? `<g stroke="#121010" stroke-width="4" stroke-linecap="round">
         <line x1="88" y1="95" x2="102" y2="109"/>
         <line x1="102" y1="95" x2="88" y2="109"/>
         <line x1="154" y1="95" x2="168" y2="109"/>
         <line x1="168" y1="95" x2="154" y2="109"/>
       </g>`
    : isPeek
      ? `<g stroke="#121010" stroke-width="4" stroke-linecap="round" fill="none">
           <path d="M 86 105 Q 96 97 106 105"/>
           <path d="M 150 105 Q 160 97 170 105"/>
         </g>`
      : `<g>
           <circle cx="96" cy="102" r="10.5" fill="#ffffff" stroke="#121010" stroke-width="3.6"/>
           <circle cx="98" cy="101" r="5.2" fill="#121010"/>
           <circle cx="100" cy="98" r="2.2" fill="#ffffff"/>
           <circle cx="160" cy="102" r="10.5" fill="#ffffff" stroke="#121010" stroke-width="3.6"/>
           <circle cx="158" cy="101" r="5.2" fill="#121010"/>
           <circle cx="160" cy="98" r="2.2" fill="#ffffff"/>
           <path d="M 84 86 Q 97 80 108 87" fill="none" stroke="#121010" stroke-width="3.6" stroke-linecap="round"/>
           <path d="M 148 87 Q 159 80 172 86" fill="none" stroke="#121010" stroke-width="3.6" stroke-linecap="round"/>
         </g>`;

  const helmetOrTuft = isGolden
    ? `<g>
         <!-- Shiny gold miner helmet -->
         <path d="M 82 78 Q 128 36 174 78 Z" fill="#ffe14d" stroke="#121010" stroke-width="4.8" stroke-linejoin="round"/>
         <path d="M 74 78 Q 128 70 182 78 L 178 86 Q 128 79 78 86 Z" fill="#f59e0b" stroke="#121010" stroke-width="4" stroke-linejoin="round"/>
         <circle cx="128" cy="61" r="11" fill="#fff7b8" stroke="#121010" stroke-width="3.6"/>
         <circle cx="128" cy="61" r="5" fill="#ffae00"/>
       </g>`
    : `<path d="M 116 62 Q 112 45 123 54 Q 130 40 136 55 Q 146 46 142 63 Z" fill="${furDark}" stroke="#121010" stroke-width="4" stroke-linejoin="round"/>`;

  const bonkExtras = isBonked
    ? `<g>
         <!-- Cartoon head lump -->
         <path d="M 112 58 Q 128 28 144 58 Z" fill="#ff7474" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>
         <!-- Dizzy stars -->
         <polygon points="62,62 67,72 78,73 69,80 72,91 62,85 52,91 55,80 46,73 57,72" fill="#ffe047" stroke="#121010" stroke-width="3" stroke-linejoin="round"/>
         <polygon points="194,58 198,66 207,67 200,73 202,82 194,77 186,82 188,73 181,67 190,66" fill="#ffe047" stroke="#121010" stroke-width="3" stroke-linejoin="round"/>
         <path d="M 82 44 Q 128 32 174 44" fill="none" stroke="#ffd54f" stroke-width="4" stroke-dasharray="7 6" stroke-linecap="round"/>
       </g>`
    : '';

  const pawsMarkup = isTaunt
    ? `<g>
         <ellipse cx="70" cy="176" rx="20" ry="15" transform="rotate(-24 70 176)" fill="${pawFill}" stroke="#121010" stroke-width="4.5"/>
         <ellipse cx="186" cy="176" rx="20" ry="15" transform="rotate(24 186 176)" fill="${pawFill}" stroke="#121010" stroke-width="4.5"/>
         <path d="M 56 174 L 50 183 M 63 182 L 58 192 M 72 184 L 70 194" stroke="#f7ebd2" stroke-width="3.6" stroke-linecap="round"/>
         <path d="M 200 174 L 206 183 M 193 182 L 198 192 M 184 184 L 186 194" stroke="#f7ebd2" stroke-width="3.6" stroke-linecap="round"/>
       </g>`
    : `<g>
         <ellipse cx="78" cy="206" rx="22" ry="14" fill="${pawFill}" stroke="#121010" stroke-width="4.5"/>
         <ellipse cx="178" cy="206" rx="22" ry="14" fill="${pawFill}" stroke="#121010" stroke-width="4.5"/>
         <path d="M 66 213 L 66 222 M 78 215 L 78 224 M 90 213 L 90 222" stroke="#f7ebd2" stroke-width="3.6" stroke-linecap="round"/>
         <path d="M 166 213 L 166 222 M 178 215 L 178 224 M 190 213 L 190 222" stroke="#f7ebd2" stroke-width="3.6" stroke-linecap="round"/>
       </g>`;

  const mouthMarkup = isBonked
    ? `<ellipse cx="128" cy="148" rx="13" ry="9" fill="#3a1616" stroke="#121010" stroke-width="3.6"/>`
    : `<g>
         <path d="M 108 140 Q 128 156 148 140" fill="none" stroke="#121010" stroke-width="4.2" stroke-linecap="round"/>
         <rect x="119" y="143" width="8" height="10" rx="2" fill="#ffffff" stroke="#121010" stroke-width="2.8"/>
         <rect x="129" y="143" width="8" height="10" rx="2" fill="#ffffff" stroke="#121010" stroke-width="2.8"/>
       </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    ${STICKER_DEFS}
    <g filter="url(#stickerOutline)" transform="translate(128, 224) rotate(${bodyTilt}) scale(${scaleX}, ${scaleY}) translate(-128, -224)">
      <g transform="translate(0, ${headDropY})">
        <!-- Plump mole torso & head silhouette -->
        <path d="M 60 222 C 56 146 72 62 128 62 C 184 62 200 146 196 222 Z" fill="${furMain}" stroke="#121010" stroke-width="5.6" stroke-linejoin="round"/>

        <!-- Soft belly patch -->
        <ellipse cx="128" cy="186" rx="44" ry="34" fill="${furBelly}" opacity="0.92"/>

        <!-- Cheek highlights -->
        <circle cx="80" cy="126" r="11" fill="#ff9e9e" opacity="0.55"/>
        <circle cx="176" cy="126" r="11" fill="#ff9e9e" opacity="0.55"/>

        <!-- Tuft or golden helmet -->
        ${helmetOrTuft}

        <!-- Eyes -->
        ${eyeMarkup}

        <!-- Rosy snout & nose -->
        <ellipse cx="128" cy="126" rx="25" ry="17" fill="${snoutFill}" stroke="#121010" stroke-width="4.2"/>
        <ellipse cx="128" cy="119" rx="11" ry="7.5" fill="#e84f6e" stroke="#121010" stroke-width="3.6"/>
        <ellipse cx="125" cy="117" rx="3.5" ry="2" fill="#ffb8c6"/>

        <!-- Whiskers -->
        <g stroke="#121010" stroke-width="3.2" stroke-linecap="round">
          <line x1="66" y1="120" x2="96" y2="124"/>
          <line x1="64" y1="133" x2="96" y2="132"/>
          <line x1="160" y1="124" x2="190" y2="120"/>
          <line x1="160" y1="132" x2="192" y2="133"/>
        </g>

        <!-- Mouth & buck teeth -->
        ${mouthMarkup}

        <!-- Paws -->
        ${pawsMarkup}

        <!-- Bonked stars / lump -->
        ${bonkExtras}
      </g>
    </g>
  </svg>`;
}

/**
 * Builds 2.5D white-sticker SVG props placed around the 3D garden bed perimeter.
 */
export function buildGardenPropSvgMarkup(kind: GardenPropKind): string {
  if (kind === 'carrot') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
      ${STICKER_DEFS}
      <g filter="url(#stickerOutline)">
        <path d="M 96 78 Q 74 34 86 24 Q 100 44 102 74 Z" fill="#46a336" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>
        <path d="M 102 76 Q 106 24 120 26 Q 116 54 108 78 Z" fill="#5ec248" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>
        <path d="M 108 82 Q 134 40 140 54 Q 124 72 110 86 Z" fill="#46a336" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>
        <path d="M 74 86 Q 102 70 128 86 Q 122 152 100 176 Q 78 152 74 86 Z" fill="#ff7f24" stroke="#121010" stroke-width="5" stroke-linejoin="round"/>
        <path d="M 86 104 Q 102 108 112 103 M 88 126 Q 101 130 110 126" fill="none" stroke="#c9510c" stroke-width="3.8" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  if (kind === 'cabbage') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
      ${STICKER_DEFS}
      <g filter="url(#stickerOutline)">
        <ellipse cx="64" cy="128" rx="34" ry="26" transform="rotate(-24 64 128)" fill="#3b8d2f" stroke="#121010" stroke-width="4.5"/>
        <ellipse cx="136" cy="128" rx="34" ry="26" transform="rotate(24 136 128)" fill="#3b8d2f" stroke="#121010" stroke-width="4.5"/>
        <circle cx="100" cy="122" r="42" fill="#67c74a" stroke="#121010" stroke-width="5"/>
        <path d="M 74 108 Q 100 84 128 106 Q 114 140 84 138 Z" fill="#8ee067" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M 92 98 Q 102 114 98 134" fill="none" stroke="#4ba336" stroke-width="3.5" stroke-linecap="round"/>
      </g>
    </svg>`;
  }

  // Wooden "NO MOLES!" warning sign
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
    ${STICKER_DEFS}
    <g filter="url(#stickerOutline)">
      <rect x="91" y="108" width="18" height="72" rx="4" fill="#7c4b27" stroke="#121010" stroke-width="4.5"/>
      <rect x="34" y="48" width="132" height="72" rx="10" transform="rotate(-4 100 84)" fill="#c98849" stroke="#121010" stroke-width="5"/>
      <rect x="44" y="58" width="112" height="52" rx="6" transform="rotate(-4 100 84)" fill="#f2d199" stroke="#804b1e" stroke-width="3"/>
      <text x="100" y="81" text-anchor="middle" transform="rotate(-4 100 84)" font-family="sans-serif" font-weight="900" font-size="18" fill="#8c1d18">NO</text>
      <text x="100" y="102" text-anchor="middle" transform="rotate(-4 100 84)" font-family="sans-serif" font-weight="900" font-size="18" fill="#3d210f">MOLES!</text>
    </g>
  </svg>`;
}
