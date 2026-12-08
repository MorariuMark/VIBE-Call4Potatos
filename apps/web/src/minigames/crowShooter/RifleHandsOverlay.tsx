import React from 'react';

interface RifleHandsOverlayProps {
  aimNormX: number; // -1 (left) .. 1 (right)
  aimNormY: number; // -1 (top) .. 1 (bottom)
  recoil: number; // 0..1
  muzzleFlash: boolean;
  reloading: boolean;
  reloadProgress: number; // 0..1
  timeS: number;
}

/**
 * First-person 2.5D animated white-sticker SVG farmer hands & classic bolt-action walnut rifle.
 * Anchored lower in the foreground so the pumpkin field stays clear and unobstructed.
 */
export const RifleHandsOverlay: React.FC<RifleHandsOverlayProps> = ({
  aimNormX,
  aimNormY,
  recoil,
  muzzleFlash,
  reloading,
  reloadProgress,
  timeS,
}) => {
  const idleBobY = Math.sin(timeS * 2.6) * 2.5;
  const idleBobX = Math.cos(timeS * 1.3) * 1.8;

  // Smooth aim pan + barrel swivel toward the crosshair
  const panX = aimNormX * 34 + idleBobX;
  const panY = aimNormY * 14 + idleBobY;
  const aimRot = aimNormX * 7.5 - aimNormY * 3.5;

  // Snappy recoil kickback & upward muzzle climb
  const kickY = recoil * 22;
  const kickRot = -recoil * 9.5;

  // Reload tilt-down animation + support hand shell-feeding motion
  let reloadDropY = 0;
  let reloadRot = 0;
  let supportHandDx = 0;
  let supportHandDy = 0;
  let shellLoadX = 0;
  let shellLoadY = 0;
  let showLoadingShell = false;

  if (reloading) {
    const swing = Math.sin(reloadProgress * Math.PI);
    reloadDropY = swing * 44;
    reloadRot = -swing * 19;
    const pumpCycle = Math.sin(reloadProgress * Math.PI * 3);
    supportHandDx = -swing * 16 + pumpCycle * 9;
    supportHandDy = swing * 10 - Math.abs(pumpCycle) * 12;
    showLoadingShell = reloadProgress > 0.14 && reloadProgress < 0.86;
    shellLoadX = (1 - reloadProgress) * -24;
    shellLoadY = Math.sin(reloadProgress * Math.PI * 2) * -15;
  }

  // Ejected brass shell spinning out of the receiver ejection port during recoil
  const showEjectShell = recoil > 0.14;
  const ejectProgress = 1 - recoil;
  const ejectX = 330 + ejectProgress * 66;
  const ejectY = 176 - Math.sin(ejectProgress * Math.PI) * 52 + ejectProgress * 26;
  const ejectRot = ejectProgress * 240;

  const totalTx = panX;
  const totalTy = panY + kickY + reloadDropY;
  const totalRot = aimRot + kickRot + reloadRot;

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-end overflow-hidden select-none">
      <svg
        viewBox="0 0 540 280"
        className="w-[280px] sm:w-[350px] md:w-[400px] h-auto drop-shadow-2xl -mr-2 -mb-7 sm:-mb-9"
        aria-hidden="true"
      >
        <defs>
          <filter
            id="fpsRifleSticker"
            x="-22%"
            y="-22%"
            width="144%"
            height="144%"
            colorInterpolationFilters="sRGB"
          >
            <feMorphology in="SourceAlpha" operator="dilate" radius="5.5" result="dilated" />
            <feFlood floodColor="#ffffff" floodOpacity="1" result="whiteCol" />
            <feComposite in="whiteCol" in2="dilated" operator="in" result="stickerBorder" />
            <feDropShadow
              in="stickerBorder"
              dx="0"
              dy="3"
              stdDeviation="2.5"
              floodColor="#140d08"
              floodOpacity="0.48"
              result="stickerShadow"
            />
            <feMerge>
              <feMergeNode in="stickerShadow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Bright comic muzzle flash aligned to the barrel tip (120, 62) */}
        {muzzleFlash && (
          <g transform={`translate(${(118 + totalTx * 0.72).toFixed(1)}, ${(60 + totalTy * 0.65).toFixed(1)})`}>
            <polygon
              points="0,-38 10,-12 38,-22 15,-2 42,10 12,13 22,38 2,16 -16,36 -10,9 -38,10 -14,-5 -30,-30 -5,-12"
              fill="#fff7a8"
              stroke="#ff8b1f"
              strokeWidth="3.8"
              strokeLinejoin="round"
            />
            <circle cx="0" cy="0" r="12" fill="#ffffff" />
          </g>
        )}

        <g
          filter="url(#fpsRifleSticker)"
          transform={`translate(360, 260) translate(${totalTx.toFixed(1)}, ${totalTy.toFixed(1)}) rotate(${totalRot.toFixed(1)}) translate(-360, -260)`}
        >
          {/* Left support forearm: sky-blue shirt sleeve + fold + stitched denim cuff */}
          <g transform={`translate(${supportHandDx.toFixed(1)}, ${supportHandDy.toFixed(1)})`}>
            <path
              d="M 104 292 L 160 184 L 214 198 L 168 298 Z"
              fill="#63c5f2"
              stroke="#121010"
              strokeWidth="5"
              strokeLinejoin="round"
            />
            <path
              d="M 142 260 Q 168 232 186 206"
              fill="none"
              stroke="#3b9cd1"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M 150 192 L 204 206 L 213 187 L 159 173 Z"
              fill="#3b6ca8"
              stroke="#121010"
              strokeWidth="4.4"
              strokeLinejoin="round"
            />
            <circle cx="196" cy="195" r="3.4" fill="#ffd54f" stroke="#121010" strokeWidth="2.2" />
          </g>

          {/* Tapered blued-steel barrel */}
          <path
            d="M 118 58 L 288 152 L 274 172 L 111 71 Z"
            fill="#424d5f"
            stroke="#121010"
            strokeWidth="4.8"
            strokeLinejoin="round"
          />
          {/* Mid steel tone & crisp top specular */}
          <path
            d="M 120 61 L 283 151 L 279 158 L 116 65 Z"
            fill="#66768c"
          />
          <line
            x1="122"
            y1="62"
            x2="278"
            y2="149"
            stroke="#b1c2d9"
            strokeWidth="3.6"
            strokeLinecap="round"
          />

          {/* Hooded brass front bead sight */}
          <path
            d="M 125 62 L 121 48 L 135 55 Z"
            fill="#ffd54f"
            stroke="#121010"
            strokeWidth="3.6"
            strokeLinejoin="round"
          />
          <circle cx="125" cy="52" r="2.5" fill="#fff8c9" />

          {/* Rear notch sight */}
          <path
            d="M 244 128 L 249 119 L 258 124 L 254 134 Z"
            fill="#303847"
            stroke="#121010"
            strokeWidth="3.4"
            strokeLinejoin="round"
          />

          {/* Contoured walnut stock & forend */}
          <path
            d="M 164 94 L 326 184 L 406 232 L 494 294 L 406 306 L 340 246 L 284 218 L 152 110 Z"
            fill="#9e5a2b"
            stroke="#121010"
            strokeWidth="5.2"
            strokeLinejoin="round"
          />
          {/* Lower wood shading */}
          <path
            d="M 156 108 L 284 214 L 342 242 L 408 302 L 444 300 L 352 224 L 166 101 Z"
            fill="#7a4019"
            opacity="0.7"
          />
          {/* Warm wood grain highlights */}
          <path
            d="M 184 114 L 278 176 M 346 218 L 434 282 M 362 242 L 414 286"
            stroke="#c97e42"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          {/* Subtle diamond forend checkering */}
          <path
            d="M 192 128 L 204 122 M 200 134 L 212 128 M 208 140 L 220 134 M 196 121 L 206 138 M 205 126 L 215 143"
            stroke="#592c0e"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Brass barrel band clamping barrel & forend */}
          <path
            d="M 168 85 L 180 92 L 166 116 L 154 109 Z"
            fill="#ffd54f"
            stroke="#121010"
            strokeWidth="3.8"
            strokeLinejoin="round"
          />

          {/* Steel receiver + dark recessed ejection port */}
          <path
            d="M 272 146 L 354 191 L 336 222 L 254 176 Z"
            fill="#66768c"
            stroke="#121010"
            strokeWidth="4.6"
            strokeLinejoin="round"
          />
          <path
            d="M 284 156 L 328 180 L 321 193 L 277 169 Z"
            fill="#232933"
            stroke="#121010"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* Curved chrome bolt handle */}
          <path
            d="M 326 178 Q 344 173 354 166"
            fill="none"
            stroke="#121010"
            strokeWidth="7.5"
            strokeLinecap="round"
          />
          <path
            d="M 326 178 Q 344 173 354 166"
            fill="none"
            stroke="#b1c2d9"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <circle cx="355" cy="165" r="6.5" fill="#d9e3f0" stroke="#121010" strokeWidth="3.5" />

          {/* Brass trigger guard & curved trigger */}
          <path
            d="M 312 211 Q 305 236 329 240 Q 342 236 342 219"
            fill="none"
            stroke="#121010"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M 312 211 Q 305 236 329 240 Q 342 236 342 219"
            fill="none"
            stroke="#ffd54f"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 326 213 Q 322 225 329 230"
            fill="none"
            stroke="#ffd54f"
            strokeWidth="3.4"
            strokeLinecap="round"
          />

          {/* Left Support Hand with anatomical thumb & curled fingers gripping the forend */}
          <g transform={`translate(${supportHandDx.toFixed(1)}, ${supportHandDy.toFixed(1)})`}>
            {/* Palm & base */}
            <ellipse
              cx="198"
              cy="154"
              rx="25"
              ry="19"
              transform="rotate(-26 198 154)"
              fill="#f5c592"
              stroke="#121010"
              strokeWidth="4.6"
            />
            {/* Palm shadow */}
            <path
              d="M 180 163 Q 198 172 216 156 Q 204 174 184 168 Z"
              fill="#e5af79"
            />
            {/* Wrapped thumb over top edge of forend */}
            <path
              d="M 176 144 Q 178 122 195 123 Q 204 126 199 138"
              fill="#f5c592"
              stroke="#121010"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* 3 curled gripping fingers with warm shading */}
            <rect
              x="184"
              y="129"
              width="12"
              height="21"
              rx="5.5"
              transform="rotate(-24 190 139)"
              fill="#ffe0ba"
              stroke="#121010"
              strokeWidth="3.6"
            />
            <rect
              x="194"
              y="135"
              width="12"
              height="21"
              rx="5.5"
              transform="rotate(-24 200 145)"
              fill="#f5c592"
              stroke="#121010"
              strokeWidth="3.6"
            />
            <rect
              x="204"
              y="141"
              width="11"
              height="19"
              rx="5"
              transform="rotate(-24 209 150)"
              fill="#e5af79"
              stroke="#121010"
              strokeWidth="3.6"
            />
          </g>

          {/* Reloading brass shell feeding into chamber */}
          {showLoadingShell && (
            <g
              transform={`translate(${(295 + shellLoadX).toFixed(1)}, ${(168 + shellLoadY).toFixed(1)}) rotate(-26)`}
            >
              <rect
                x="-12"
                y="-5"
                width="24"
                height="10"
                rx="3"
                fill="#ffd54f"
                stroke="#121010"
                strokeWidth="3"
              />
              <rect
                x="6"
                y="-5"
                width="7"
                height="10"
                rx="2"
                fill="#e08b26"
                stroke="#121010"
                strokeWidth="2.5"
              />
            </g>
          )}

          {/* Ejected brass shell */}
          {showEjectShell && (
            <g
              transform={`translate(${ejectX.toFixed(1)}, ${ejectY.toFixed(1)}) rotate(${ejectRot.toFixed(0)})`}
            >
              <rect
                x="-10"
                y="-4"
                width="20"
                height="8"
                rx="2"
                fill="#ffe066"
                stroke="#121010"
                strokeWidth="2.8"
              />
            </g>
          )}

          {/* Right Trigger Forearm, Denim Cuff & Sculpted Hand */}
          <path
            d="M 384 228 L 484 292 L 414 306 L 352 252 Z"
            fill="#63c5f2"
            stroke="#121010"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <path
            d="M 392 248 Q 422 268 446 288"
            fill="none"
            stroke="#3b9cd1"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M 362 219 L 394 239 L 380 259 L 348 238 Z"
            fill="#3b6ca8"
            stroke="#121010"
            strokeWidth="4.2"
            strokeLinejoin="round"
          />
          <circle cx="378" cy="240" r="3.4" fill="#ffd54f" stroke="#121010" strokeWidth="2.2" />

          {/* Right hand palm gripping wrist of stock */}
          <ellipse
            cx="352"
            cy="216"
            rx="25"
            ry="20"
            transform="rotate(22 352 216)"
            fill="#f5c592"
            stroke="#121010"
            strokeWidth="4.6"
          />
          <path
            d="M 338 228 Q 354 236 372 225 Q 358 238 340 232 Z"
            fill="#e5af79"
          />
          {/* Index trigger finger */}
          <path
            d="M 338 205 Q 320 214 328 229"
            fill="none"
            stroke="#121010"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 338 205 Q 320 214 328 229"
            fill="none"
            stroke="#ffe0ba"
            strokeWidth="5.2"
            strokeLinecap="round"
          />
          {/* Knuckles wrapping grip */}
          <path
            d="M 340 216 Q 348 224 342 232 M 350 220 Q 358 227 352 234"
            fill="none"
            stroke="#121010"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
};
