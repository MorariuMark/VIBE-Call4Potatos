import * as THREE from 'three';

export type CrowPose =
  | 'flapUp'
  | 'flapMid'
  | 'flapDown'
  | 'swoop'
  | 'carryUp'
  | 'carryDown'
  | 'hit';

export type PumpkinPose = 'idleA' | 'idleB' | 'carried' | 'landed';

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
 * Builds animated 2.5D white-sticker SVG frames for crows matching FarmerStickerAvatar.ts.
 */
export function buildCrowSvgMarkup(pose: CrowPose): string {
  const isHit = pose === 'hit';
  const isCarry = pose === 'carryUp' || pose === 'carryDown';
  const isSwoop = pose === 'swoop';

  let backWingPath = 'M 118 118 Q 76 62 34 74 Q 56 106 94 128 Z';
  let frontWingPath = 'M 122 124 Q 82 70 46 84 Q 70 118 106 136 Z';
  let frontFeatherHighlight = 'M 104 112 Q 78 88 58 92';
  let bodyTilt = 0;

  if (pose === 'flapMid' || pose === 'carryUp') {
    backWingPath = 'M 116 120 Q 70 112 30 122 Q 62 138 100 134 Z';
    frontWingPath = 'M 122 126 Q 74 120 40 132 Q 74 148 110 140 Z';
    frontFeatherHighlight = 'M 102 128 Q 76 126 52 131';
    bodyTilt = pose === 'carryUp' ? -8 : 0;
  } else if (pose === 'flapDown' || pose === 'carryDown') {
    backWingPath = 'M 116 126 Q 76 176 42 184 Q 68 156 102 140 Z';
    frontWingPath = 'M 124 132 Q 86 184 54 194 Q 82 162 114 144 Z';
    frontFeatherHighlight = 'M 106 146 Q 82 168 64 179';
    bodyTilt = pose === 'carryDown' ? -4 : 5;
  } else if (isSwoop) {
    backWingPath = 'M 114 118 Q 62 84 26 98 Q 58 118 96 128 Z';
    frontWingPath = 'M 122 124 Q 68 94 34 112 Q 70 130 108 136 Z';
    frontFeatherHighlight = 'M 102 116 Q 72 104 46 112';
    bodyTilt = 16;
  } else if (isHit) {
    backWingPath = 'M 116 120 Q 66 78 30 102 Q 62 124 98 132 Z';
    frontWingPath = 'M 124 128 Q 168 176 196 164 Q 168 142 134 136 Z';
    frontFeatherHighlight = 'M 142 144 Q 164 156 182 158';
    bodyTilt = -18;
  }

  // Talons: tucked back while flying fast, stretched downward when swooping or carrying
  const talonsMarkup =
    isSwoop || isCarry
      ? `<g stroke="#121010" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none">
           <path d="M 118 154 L 114 182 M 114 182 L 103 190 M 114 182 L 115 193 M 114 182 L 125 189" stroke="#ffb02e" stroke-width="4.4"/>
           <path d="M 118 154 L 114 182 M 114 182 L 103 190 M 114 182 L 115 193 M 114 182 L 125 189" stroke="#121010" stroke-width="1.6"/>
           <path d="M 136 154 L 138 182 M 138 182 L 128 190 M 138 182 L 140 193 M 138 182 L 150 189" stroke="#ffb02e" stroke-width="4.4"/>
           <path d="M 136 154 L 138 182 M 138 182 L 128 190 M 138 182 L 140 193 M 138 182 L 150 189" stroke="#121010" stroke-width="1.6"/>
         </g>`
      : `<g stroke="#121010" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none">
           <path d="M 114 154 L 98 168 L 90 166 M 98 168 L 94 176" stroke="#ffb02e" stroke-width="4"/>
           <path d="M 128 156 L 113 170 L 105 168 M 113 170 L 109 178" stroke="#ffb02e" stroke-width="4"/>
         </g>`;

  const eyeMarkup = isHit
    ? `<g stroke="#121010" stroke-width="3.6" stroke-linecap="round">
         <circle cx="168" cy="100" r="10.5" fill="#fff7dc" stroke="#121010" stroke-width="3.2"/>
         <line x1="163" y1="95" x2="173" y2="105"/>
         <line x1="173" y1="95" x2="163" y2="105"/>
       </g>`
    : `<g>
         <circle cx="168" cy="100" r="10" fill="#ffffff" stroke="#121010" stroke-width="3.2"/>
         <circle cx="171" cy="99" r="5" fill="#121010"/>
         <circle cx="173" cy="97" r="2" fill="#ffffff"/>
         <path d="M 157 88 Q 169 83 180 90" fill="none" stroke="#121010" stroke-width="3.4" stroke-linecap="round"/>
       </g>`;

  const burstExtras = isHit
    ? `<g>
         <path d="M 48 64 L 62 76 M 44 82 L 60 86 M 192 58 L 180 72" stroke="#ffd859" stroke-width="4.5" stroke-linecap="round"/>
         <ellipse cx="78" cy="54" rx="10" ry="4" transform="rotate(-28 78 54)" fill="#2b3044" stroke="#121010" stroke-width="2.6"/>
         <ellipse cx="198" cy="84" rx="9" ry="3.5" transform="rotate(35 198 84)" fill="#2b3044" stroke="#121010" stroke-width="2.6"/>
       </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    ${STICKER_DEFS}
    <g filter="url(#stickerOutline)" transform="translate(128, 128) rotate(${bodyTilt}) translate(-128, -128)">
      ${burstExtras}

      <!-- Back wing -->
      <path d="${backWingPath}" fill="#1c202e" stroke="#121010" stroke-width="4.8" stroke-linejoin="round"/>

      <!-- Fanned tail feathers -->
      <path d="M 82 138 L 42 152 L 50 162 L 86 146 Z" fill="#232838" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>
      <path d="M 86 144 L 48 168 L 58 176 L 92 152 Z" fill="#2d3348" stroke="#121010" stroke-width="4.2" stroke-linejoin="round"/>

      <!-- Talons -->
      ${talonsMarkup}

      <!-- Plump crow body -->
      <ellipse cx="128" cy="136" rx="44" ry="28" transform="rotate(-14 128 136)" fill="#25293a" stroke="#121010" stroke-width="5.2"/>
      <!-- Breast sheen -->
      <path d="M 102 146 Q 134 158 162 134 Q 146 164 106 156 Z" fill="#3a4159" opacity="0.75"/>

      <!-- Head & cheeky crest -->
      <path d="M 140 82 L 132 68 L 148 76 L 154 64 L 160 77 Z" fill="#25293a" stroke="#121010" stroke-width="3.8" stroke-linejoin="round"/>
      <circle cx="160" cy="104" r="27" fill="#2b3044" stroke="#121010" stroke-width="5"/>

      <!-- Hooked golden beak -->
      <path d="M 181 96 Q 214 96 226 112 Q 208 117 183 114 Z" fill="#ffb02e" stroke="#121010" stroke-width="4.5" stroke-linejoin="round"/>
      <path d="M 183 112 Q 204 114 214 121 Q 196 125 180 119 Z" fill="#e08414" stroke="#121010" stroke-width="4" stroke-linejoin="round"/>
      <circle cx="195" cy="103" r="2.2" fill="#121010"/>

      <!-- Expressive eye -->
      ${eyeMarkup}

      <!-- Front wing -->
      <path d="${frontWingPath}" fill="#32384f" stroke="#121010" stroke-width="5" stroke-linejoin="round"/>
      <path d="${frontFeatherHighlight}" fill="none" stroke="#596488" stroke-width="4.5" stroke-linecap="round"/>
    </g>
  </svg>`;
}

/**
 * Builds animated 2.5D white-sticker SVG frames for field pumpkins.
 */
export function buildPumpkinSvgMarkup(pose: PumpkinPose): string {
  let scaleX = 1;
  let scaleY = 1;
  let rot = 0;
  let faceMood: 'happy' | 'worried' | 'relieved' = 'happy';

  if (pose === 'idleB') {
    scaleX = 1.04;
    scaleY = 0.96;
  } else if (pose === 'carried') {
    scaleX = 0.96;
    scaleY = 1.06;
    rot = -8;
    faceMood = 'worried';
  } else if (pose === 'landed') {
    scaleX = 1.12;
    scaleY = 0.88;
    faceMood = 'relieved';
  }

  const sweatDrop =
    faceMood === 'worried'
      ? `<path d="M 164 76 Q 174 90 164 97 Q 154 90 164 76 Z" fill="#7ce0ff" stroke="#121010" stroke-width="3"/>`
      : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220">
    ${STICKER_DEFS}
    <g filter="url(#stickerOutline)" transform="translate(110, 178) rotate(${rot}) scale(${scaleX}, ${scaleY}) translate(-110, -178)">
      <!-- Curly vine & leaf -->
      <path d="M 118 56 Q 144 42 152 58 Q 160 70 144 74" fill="none" stroke="#121010" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M 118 56 Q 144 42 152 58 Q 160 70 144 74" fill="none" stroke="#6bbd3b" stroke-width="4" stroke-linecap="round"/>
      <path d="M 96 62 Q 72 44 64 62 Q 74 78 96 68 Z" fill="#5aa82e" stroke="#121010" stroke-width="4" stroke-linejoin="round"/>

      <!-- Stem -->
      <path d="M 98 76 Q 100 44 114 36 L 126 42 Q 118 56 120 76 Z" fill="#4b8f29" stroke="#121010" stroke-width="4.8" stroke-linejoin="round"/>

      <!-- Outer pumpkin ribs -->
      <ellipse cx="64" cy="126" rx="34" ry="48" fill="#d96214" stroke="#121010" stroke-width="5.2"/>
      <ellipse cx="156" cy="126" rx="34" ry="48" fill="#d96214" stroke="#121010" stroke-width="5.2"/>
      <!-- Mid ribs -->
      <ellipse cx="84" cy="128" rx="32" ry="52" fill="#f27b1d" stroke="#121010" stroke-width="5"/>
      <ellipse cx="136" cy="128" rx="32" ry="52" fill="#f27b1d" stroke="#121010" stroke-width="5"/>
      <!-- Center rib -->
      <ellipse cx="110" cy="129" rx="28" ry="54" fill="#ff9633" stroke="#121010" stroke-width="5"/>
      <!-- Gloss highlight -->
      <path d="M 95 92 Q 89 114 93 142" fill="none" stroke="#ffc678" stroke-width="7" stroke-linecap="round" opacity="0.8"/>

      ${sweatDrop}
    </g>
  </svg>`;
}

export interface BakedTextureAtlas<K extends string> {
  textures: Record<K, THREE.CanvasTexture>;
  dispose: () => void;
}

/**
 * Rasterizes a map of SVG strings into reusable GPU CanvasTextures once per game mount.
 */
export function bakeSvgFramesToTextures<K extends string>(
  entries: Array<[K, string]>,
  size: number,
): BakedTextureAtlas<K> {
  const textures = {} as Record<K, THREE.CanvasTexture>;
  const blobUrls: string[] = [];
  let disposed = false;

  for (const [key, svgStr] of entries) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    textures[key] = tex;

    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    blobUrls.push(url);

    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (disposed || !ctx) return;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
      tex.needsUpdate = true;
    };
    img.src = url;
  }

  return {
    textures,
    dispose: () => {
      disposed = true;
      for (const url of blobUrls) {
        URL.revokeObjectURL(url);
      }
      for (const key of Object.keys(textures) as K[]) {
        textures[key].dispose();
      }
    },
  };
}
