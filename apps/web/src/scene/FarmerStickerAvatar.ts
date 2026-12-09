import type { TimeOfDay } from '@valleyyield/shared';
import * as THREE from 'three';

export type FarmerActionKind =
  | 'plant'
  | 'water'
  | 'harvest'
  | 'chop'
  | 'market'
  | 'open'
  | 'repair'
  | 'compost';

type FarmerPose = 'walk' | 'workUp' | 'workDown' | 'cheer';

export interface FarmerPalette {
  hatPrimaryHex: string;
  hatBandHex: string;
  shirtHex: string;
  overallHex: string;
}

const DEFAULT_FARMER_PALETTE: FarmerPalette = {
  hatPrimaryHex: '#f7d254',
  hatBandHex: '#d92b24',
  shirtHex: '#63c5f2',
  overallHex: '#3b6ca8',
};

function buildFarmerSvgMarkup(
  strideNorm: number,
  bobPx: number,
  blink: boolean,
  pose: FarmerPose = 'walk',
  palette: FarmerPalette = DEFAULT_FARMER_PALETTE,
): string {
  let frontLegRot = strideNorm * 26;
  let backLegRot = -strideNorm * 26;
  let frontArmRot = -strideNorm * 18;
  let backArmRot = strideNorm * 22;
  let headTilt = strideNorm * 2.5;
  let effectiveBob = bobPx;

  if (pose === 'workUp') {
    frontLegRot = 10;
    backLegRot = -10;
    frontArmRot = -68;
    backArmRot = -24;
    headTilt = -4;
    effectiveBob = -1.2;
  } else if (pose === 'workDown') {
    frontLegRot = 16;
    backLegRot = -16;
    frontArmRot = 36;
    backArmRot = 18;
    headTilt = 6;
    effectiveBob = 2.2;
  } else if (pose === 'cheer') {
    frontLegRot = 12;
    backLegRot = -12;
    frontArmRot = -55;
    backArmRot = -52;
    headTilt = -3;
    effectiveBob = -1.5;
  }

  const frontLegRotStr = frontLegRot.toFixed(1);
  const backLegRotStr = backLegRot.toFixed(1);
  const frontArmRotStr = frontArmRot.toFixed(1);
  const backArmRotStr = backArmRot.toFixed(1);
  const headTiltStr = headTilt.toFixed(1);
  const strawRot = (strideNorm * 5.0).toFixed(1);

  const eyesMarkup = blink
    ? `<path d="M 113 85 Q 120 88 127 85" fill="none" stroke="#121010" stroke-width="3.6" stroke-linecap="round"/>
       <path d="M 140 83 Q 147 86 154 83" fill="none" stroke="#121010" stroke-width="3.6" stroke-linecap="round"/>`
    : `<circle cx="120" cy="85" r="6.3" fill="#121010"/>
       <circle cx="147" cy="83" r="6.3" fill="#121010"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 256 296">
    <defs>
      <filter id="stickerOutline" x="-25%" y="-22%" width="150%" height="146%" color-interpolation-filters="sRGB">
        <feMorphology in="SourceAlpha" operator="dilate" radius="6.5" result="dilated"/>
        <feFlood flood-color="#ffffff" flood-opacity="1" result="whiteCol"/>
        <feComposite in="whiteCol" in2="dilated" operator="in" result="stickerBorder"/>
        <feDropShadow in="stickerBorder" dx="0" dy="3" stdDeviation="2.2" flood-color="#140d08" flood-opacity="0.45" result="stickerShadow"/>
        <feMerge>
          <feMergeNode in="stickerShadow"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
    </defs>

    <g filter="url(#stickerOutline)" transform="translate(8, 6)">
      <g transform="translate(96, 144) rotate(${backArmRotStr}) translate(-96, -144)">
        <path d="M 96 144 Q 76 164 65 184" fill="none" stroke="#121010" stroke-width="6.5" stroke-linecap="round"/>
        <circle cx="64" cy="185" r="4.5" fill="#f5c592" stroke="#121010" stroke-width="3.2"/>
      </g>

      <g transform="translate(103, 198) rotate(${backLegRotStr}) translate(-103, -198)">
        <path d="M 103 198 Q 98 228 97 254" fill="none" stroke="#121010" stroke-width="6.5" stroke-linecap="round"/>
        <rect x="90" y="232" width="14" height="10" rx="3" fill="${palette.overallHex}" stroke="#121010" stroke-width="3.2"/>
        <path d="M 90 242 L 105 242 L 107 253 Q 116 253 117 260 L 89 260 Q 88 251 90 242 Z" fill="#7a421d" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M 89 257 L 117 257" stroke="#3d1e0a" stroke-width="2.6" stroke-linecap="round"/>
      </g>

      <g transform="translate(135, 198) rotate(${frontLegRotStr}) translate(-135, -198)">
        <path d="M 134 198 Q 138 228 138 254" fill="none" stroke="#121010" stroke-width="6.5" stroke-linecap="round"/>
        <rect x="131" y="232" width="14" height="10" rx="3" fill="${palette.overallHex}" stroke="#121010" stroke-width="3.2"/>
        <path d="M 131 242 L 146 242 L 148 253 Q 157 253 158 260 L 130 260 Q 129 251 131 242 Z" fill="#8f4f24" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M 130 257 L 158 257" stroke="#3d1e0a" stroke-width="2.6" stroke-linecap="round"/>
      </g>

      <g transform="translate(0, ${(-effectiveBob * 3.5).toFixed(1)})">
        <path d="M 92 135 Q 118 140 144 135 L 150 198 Q 118 205 88 198 Z" fill="${palette.shirtHex}" stroke="#121010" stroke-width="5.5" stroke-linejoin="round"/>
        <path d="M 98 153 L 139 153 L 141 169 L 148 169 L 150 198 Q 118 205 88 198 L 90 169 L 97 169 Z" fill="${palette.overallHex}" stroke="#121010" stroke-width="4.5" stroke-linejoin="round"/>
        <path d="M 98 136 L 106 137 L 106 155 L 98 155 Z" fill="${palette.overallHex}" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M 130 137 L 138 136 L 138 155 L 130 155 Z" fill="${palette.overallHex}" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <path d="M 102 162 L 135 162 L 134 176 Q 118 180 103 176 Z" fill="${palette.overallHex}" stroke="#121010" stroke-width="3" stroke-linejoin="round"/>
        <line x1="118.5" y1="184" x2="118.5" y2="200" stroke="#234166" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="102" cy="153" r="3.4" fill="#ffd54f" stroke="#121010" stroke-width="2.2"/>
        <circle cx="134" cy="153" r="3.4" fill="#ffd54f" stroke="#121010" stroke-width="2.2"/>
        <path d="M 94 134 Q 118 144 142 134 L 136 146 L 118 154 L 101 146 Z" fill="#d92b24" stroke="#121010" stroke-width="3.8" stroke-linejoin="round"/>
        <circle cx="129" cy="144" r="4.2" fill="#b81d18" stroke="#121010" stroke-width="2.8"/>
        <circle cx="111" cy="143" r="1.4" fill="#fff5e6"/>
        <circle cx="118" cy="147" r="1.4" fill="#fff5e6"/>
        <circle cx="104" cy="140" r="1.2" fill="#fff5e6"/>
      </g>

      <g transform="translate(118, 128) rotate(${headTiltStr}) translate(-118, ${(-128 - effectiveBob * 4.5).toFixed(1)})">
        <ellipse cx="118" cy="94" rx="45" ry="43" fill="#f5c592" stroke="#121010" stroke-width="5.8"/>
        <path d="M 76 104 Q 118 134 160 104 Q 152 135 118 136 Q 84 135 76 104 Z" fill="#e5af79" opacity="0.55"/>
        <ellipse cx="118" cy="94" rx="45" ry="43" fill="none" stroke="#121010" stroke-width="5.8"/>
        <path d="M 111 71 Q 119 67 126 70" fill="none" stroke="#121010" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M 139 69 Q 147 67 154 71" fill="none" stroke="#121010" stroke-width="3.2" stroke-linecap="round"/>
        ${eyesMarkup}
        <path d="M 115 95 Q 133 98 150 93 Q 151 113 133 114 Q 115 114 115 95 Z" fill="#121010" stroke="#121010" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M 124 110 Q 133 106 142 110 Q 134 113 124 110 Z" fill="#c94a4a"/>
        <path d="M 130 118 Q 134 120 139 118" fill="none" stroke="#121010" stroke-width="2.6" stroke-linecap="round"/>
        <g transform="translate(147, 98) rotate(${strawRot}) translate(-147, -98)">
          <line x1="147" y1="98" x2="175" y2="91" stroke="#121010" stroke-width="4.4" stroke-linecap="round"/>
          <line x1="147" y1="98" x2="175" y2="91" stroke="#f7cf46" stroke-width="2.4" stroke-linecap="round"/>
          <ellipse cx="176" cy="90.5" rx="4.5" ry="2.2" transform="rotate(-14 176 90.5)" fill="#ffe47a" stroke="#121010" stroke-width="2"/>
        </g>
        <path d="M 55 64 Q 118 46 181 64 Q 173 73 118 67 Q 63 73 55 64 Z" fill="${palette.hatPrimaryHex}" stroke="#121010" stroke-width="4.6" stroke-linejoin="round"/>
        <path d="M 81 60 L 89 33 Q 118 26 147 33 L 155 60 Q 118 53 81 60 Z" fill="${palette.hatPrimaryHex}" stroke="#121010" stroke-width="4.6" stroke-linejoin="round"/>
        <path d="M 96 41 L 103 40 M 114 37 L 122 37 M 133 40 L 140 41 M 104 47 L 111 47 M 125 47 L 132 47" stroke="#c78b22" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M 83 54 Q 118 47 153 54 L 155 60 Q 118 53 81 60 Z" fill="${palette.hatBandHex}" stroke="#121010" stroke-width="3.2" stroke-linejoin="round"/>
      </g>

      <g transform="translate(142, 144) rotate(${frontArmRotStr}) translate(-142, -144)">
        <path d="M 142 144 Q 162 162 173 176" fill="none" stroke="#121010" stroke-width="6.5" stroke-linecap="round"/>
        <line x1="158" y1="224" x2="195" y2="114" stroke="#121010" stroke-width="8.5" stroke-linecap="round"/>
        <line x1="158" y1="224" x2="195" y2="114" stroke="#a66232" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M 183 110 L 212 120 L 208 132 L 196 125 L 193 118 L 181 115 Z" fill="#9aa6b5" stroke="#121010" stroke-width="3.6" stroke-linejoin="round"/>
        <rect x="190" y="114" width="9" height="8" rx="1.5" transform="rotate(18 194 118)" fill="#687382" stroke="#121010" stroke-width="2.6"/>
        <circle cx="174" cy="176" r="5" fill="#f5c592" stroke="#121010" stroke-width="3.4"/>
      </g>
    </g>
  </svg>`;
}

/**
 * Camera-facing 2.5D white-sticker SVG farmer avatar roaming the grid-aligned homestead.
 */
export class FarmerStickerAvatar {
  public readonly group = new THREE.Group();
  public readonly clickMesh: THREE.Mesh;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly texture: THREE.CanvasTexture;
  private readonly billboardMat: THREE.MeshBasicMaterial;
  private readonly planeGeo: THREE.PlaneGeometry;
  private readonly shadowDisc: THREE.Mesh;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly shadowMat: THREE.MeshBasicMaterial;

  private readonly frames: (HTMLImageElement | undefined)[] = [];
  private readonly path: THREE.CatmullRomCurve3;
  private readonly camRight = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();

  private hop = 0;
  private facingSign = 1;
  private lastFrameIdx = -1;
  private paletteKey = '';
  private palette: FarmerPalette = { ...DEFAULT_FARMER_PALETTE };
  private disposed = false;

  private mode: 'patrol' | 'rushing' | 'acting' | 'returning' = 'patrol';
  private readonly currentPos = new THREE.Vector3(-3.0, 0, -6.5);
  private readonly taskTarget = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  private actionKind: FarmerActionKind = 'open';
  private actionTimer = 0;
  private actionDuration = 0.9;
  private holdUntilReleased = false;
  private currentTargetId: string | null = null;
  private actionScaleY = 1.0;
  private actionTiltZ = 0;
  private onArriveCallback?: () => void;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 512;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;

    this.billboardMat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
    });

    this.planeGeo = new THREE.PlaneGeometry(2.85, 3.25);
    this.planeGeo.translate(0, 1.56, 0);
    this.clickMesh = new THREE.Mesh(this.planeGeo, this.billboardMat);
    this.clickMesh.userData = { clickType: 'farmer' };
    this.group.add(this.clickMesh);

    this.shadowGeo = new THREE.CircleGeometry(0.68, 16);
    this.shadowMat = new THREE.MeshBasicMaterial({
      color: 0x16120e,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.shadowDisc = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.04;
    this.group.add(this.shadowDisc);

    // Patrol route around the Farmhouse, Well, Starter Shed, 3 Starter Plots & Broken Barn
    this.path = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-3.0, 0, -6.5),
        new THREE.Vector3(0.0, 0, -2.5),
        new THREE.Vector3(-3.5, 0, 1.5),
        new THREE.Vector3(-12.0, 0, 5.2),
        new THREE.Vector3(-19.5, 0, 2.0),
        new THREE.Vector3(-19.5, 0, -3.5),
        new THREE.Vector3(-11.0, 0, -5.5),
        new THREE.Vector3(3.5, 0, -4.0),
      ],
      true,
    );

    this.loadFrames(this.palette);
  }

  setPalette(palette: FarmerPalette): void {
    const key = `${palette.hatPrimaryHex}|${palette.hatBandHex}|${palette.shirtHex}|${palette.overallHex}`;
    if (key === this.paletteKey) return;
    this.palette = { ...palette };
    this.loadFrames(this.palette);
  }

  private loadFrames(palette: FarmerPalette): void {
    this.paletteKey = `${palette.hatPrimaryHex}|${palette.hatBandHex}|${palette.shirtHex}|${palette.overallHex}`;
    this.lastFrameIdx = -1;
    const specs: Array<{ stride: number; bob: number; blink: boolean; pose?: FarmerPose }> = [
      { stride: 0.0, bob: 0.0, blink: false },
      { stride: 0.9, bob: 0.85, blink: false },
      { stride: 0.0, bob: 0.0, blink: false },
      { stride: -0.9, bob: 0.85, blink: false },
      { stride: 0.9, bob: 0.85, blink: true },
      { stride: 0.0, bob: 0.0, blink: false, pose: 'workUp' },
      { stride: 0.0, bob: 0.0, blink: false, pose: 'workDown' },
      { stride: 0.0, bob: 0.0, blink: false, pose: 'cheer' },
    ];

    specs.forEach((spec, idx) => {
      const svgStr = buildFarmerSvgMarkup(
        spec.stride,
        spec.bob,
        spec.blink,
        spec.pose ?? 'walk',
        palette,
      );
      const img = new Image();
      img.onload = () => {
        if (this.disposed) return;
        this.frames[idx] = img;
        if (idx === 0 && this.ctx) {
          this.ctx.clearRect(0, 0, 512, 512);
          this.ctx.drawImage(img, 0, 0, 512, 512);
          this.texture.needsUpdate = true;
        }
      };
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;
    });
  }

  triggerHop(): void {
    this.hop = 1.0;
  }

  rushToAction(
    targetWorldPos: THREE.Vector3,
    action: FarmerActionKind,
    onArrive?: () => void,
    holdUntilReleased = false,
    targetId?: string,
  ): void {
    this.lookTarget.set(targetWorldPos.x, 0, targetWorldPos.z);
    // Stand slightly in front/beside the target so the sticker doesn't clip inside buildings
    const dx = this.currentPos.x - targetWorldPos.x;
    const dz = this.currentPos.z - targetWorldPos.z;
    const dist = Math.hypot(dx, dz);
    const standOff = 1.85;
    if (dist > 0.05) {
      this.taskTarget.set(
        targetWorldPos.x + (dx / dist) * standOff,
        0,
        targetWorldPos.z + (dz / dist) * standOff,
      );
    } else {
      this.taskTarget.set(targetWorldPos.x, 0, targetWorldPos.z + standOff);
    }

    this.actionKind = action;
    this.onArriveCallback = onArrive;
    this.holdUntilReleased = holdUntilReleased;
    this.currentTargetId = targetId ?? null;
    this.actionScaleY = 1.0;
    this.actionTiltZ = 0;

    if (dist <= standOff + 0.5) {
      this.mode = 'acting';
      this.actionDuration = 0.95;
      this.actionTimer = this.actionDuration;
      this.onArriveCallback?.();
      this.onArriveCallback = undefined;
    } else {
      this.mode = 'rushing';
    }
  }

  releaseAction(onlyIfTargetId?: string): void {
    if (onlyIfTargetId && this.currentTargetId !== onlyIfTargetId) {
      return;
    }
    this.holdUntilReleased = false;
    this.currentTargetId = null;
    if (this.mode === 'acting' || this.mode === 'rushing') {
      this.mode = 'returning';
      this.actionScaleY = 1.0;
      this.actionTiltZ = 0;
      this.onArriveCallback = undefined;
    }
  }

  updateMovement(simTime: number, dt: number, camera: THREE.Camera): void {
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 2.5);
    }

    let hopHeight = Math.sin(this.hop * Math.PI) * 0.85;
    let walkBob = 0;
    this.camRight.setFromMatrixColumn(camera.matrixWorld, 0);

    if (this.mode === 'rushing') {
      const dx = this.taskTarget.x - this.currentPos.x;
      const dz = this.taskTarget.z - this.currentPos.z;
      const dist = Math.hypot(dx, dz);
      const rushSpeed = 17.5;
      const step = rushSpeed * dt;

      if (dist <= step + 0.25) {
        this.currentPos.copy(this.taskTarget);
        this.moveDir.subVectors(this.lookTarget, this.currentPos);
        const lookDot = this.moveDir.dot(this.camRight);
        if (Math.abs(lookDot) > 0.002) {
          this.facingSign = lookDot >= 0 ? 1 : -1;
        }
        this.mode = 'acting';
        this.actionDuration = 0.95;
        this.actionTimer = this.actionDuration;
        this.onArriveCallback?.();
        this.onArriveCallback = undefined;
      } else {
        this.currentPos.x += (dx / dist) * step;
        this.currentPos.z += (dz / dist) * step;
        walkBob = Math.abs(Math.sin(simTime * 16.0)) * 0.14;
        this.moveDir.set(dx, 0, dz);
        const screenRightDot = this.moveDir.dot(this.camRight);
        if (Math.abs(screenRightDot) > 0.002) {
          this.facingSign = screenRightDot >= 0 ? 1 : -1;
        }
      }
      this.actionScaleY = 1.0;
      this.actionTiltZ = 0;
    } else if (this.mode === 'acting') {
      this.actionTimer = Math.max(0, this.actionTimer - dt);
      const p = 1.0 - this.actionTimer / this.actionDuration;

      this.moveDir.subVectors(this.lookTarget, this.currentPos);
      const lookDot = this.moveDir.dot(this.camRight);
      if (Math.abs(lookDot) > 0.002) {
        this.facingSign = lookDot >= 0 ? 1 : -1;
      }

      if (this.actionKind === 'open' || this.actionKind === 'market') {
        hopHeight = Math.max(hopHeight, Math.abs(Math.sin(p * Math.PI * 2)) * 0.55);
        this.actionScaleY = 1.0 + Math.sin(p * Math.PI * 4) * 0.05;
        this.actionTiltZ = 0;
      } else if (this.actionKind === 'chop' || this.actionKind === 'repair') {
        const swing = Math.sin(p * Math.PI * 4);
        hopHeight = Math.max(hopHeight, Math.max(0, swing) * 0.22);
        this.actionScaleY = 1.0 - Math.max(0, -swing) * 0.1;
        this.actionTiltZ = -this.facingSign * swing * 0.14;
      } else {
        // plant, water, harvest, compost
        const bob = Math.abs(Math.sin(p * Math.PI * 3));
        hopHeight = Math.max(hopHeight, bob * 0.18);
        this.actionScaleY = 0.9 + (1 - bob) * 0.12;
        this.actionTiltZ = -this.facingSign * bob * 0.08;
      }

      if (this.actionTimer <= 0) {
        if (this.holdUntilReleased) {
          this.actionTimer = this.actionDuration;
        } else {
          this.mode = 'returning';
          this.currentTargetId = null;
          this.actionScaleY = 1.0;
          this.actionTiltZ = 0;
        }
      }
    } else if (this.mode === 'returning') {
      const fT = (simTime * 0.032) % 1.0;
      const fPos = this.path.getPoint(fT);
      walkBob = Math.abs(Math.sin(simTime * 7.5)) * 0.08;

      const dx = fPos.x - this.currentPos.x;
      const dz = fPos.z - this.currentPos.z;
      const dist = Math.hypot(dx, dz);
      const walkSpeed = 4.2;
      const step = walkSpeed * dt;

      if (dist <= step + 0.18) {
        this.currentPos.copy(fPos);
        this.mode = 'patrol';
      } else {
        this.currentPos.x += (dx / dist) * step;
        this.currentPos.z += (dz / dist) * step;
      }

      this.moveDir.set(dx, 0, dz);
      const screenRightDot = this.moveDir.dot(this.camRight);
      if (Math.abs(screenRightDot) > 0.002) {
        this.facingSign = screenRightDot >= 0 ? 1 : -1;
      }
      this.actionScaleY = 1.0;
      this.actionTiltZ = 0;
    } else {
      const fT = (simTime * 0.032) % 1.0;
      const fPos = this.path.getPoint(fT);
      const fNext = this.path.getPoint((fT + 0.008) % 1.0);
      walkBob = Math.abs(Math.sin(simTime * 7.5)) * 0.08;

      this.currentPos.copy(fPos);
      this.moveDir.subVectors(fNext, fPos);

      const screenRightDot = this.moveDir.dot(this.camRight);
      if (Math.abs(screenRightDot) > 0.002) {
        this.facingSign = screenRightDot >= 0 ? 1 : -1;
      }
      this.actionScaleY = 1.0;
      this.actionTiltZ = 0;
    }

    this.group.position.set(this.currentPos.x, hopHeight + walkBob, this.currentPos.z);
    this.shadowDisc.position.y = 0.04 - (hopHeight + walkBob);
    this.shadowDisc.scale.setScalar(Math.max(0.55, 1.0 - hopHeight * 0.35));
  }

  orientToCamera(simTime: number, camera: THREE.Camera, timeOfDay: TimeOfDay): void {
    this.clickMesh.quaternion.copy(camera.quaternion);
    if (this.actionTiltZ !== 0) {
      this.clickMesh.rotateZ(this.actionTiltZ);
    }
    this.clickMesh.scale.set(this.facingSign, this.actionScaleY, 1);

    if (timeOfDay === 'night') {
      this.billboardMat.color.setHex(0xb8c6e8);
    } else if (timeOfDay === 'sunset') {
      this.billboardMat.color.setHex(0xffd6b8);
    } else {
      this.billboardMat.color.setHex(0xffffff);
    }

    let frameIdx: number;
    if (this.mode === 'acting') {
      if (this.actionKind === 'open' || this.actionKind === 'market') {
        frameIdx = this.frames[7] ? 7 : 0;
      } else {
        const p = 1.0 - this.actionTimer / this.actionDuration;
        const swingUp = Math.sin(p * Math.PI * 4) >= 0;
        frameIdx = swingUp ? (this.frames[5] ? 5 : 1) : (this.frames[6] ? 6 : 3);
      }
    } else if (this.mode === 'rushing') {
      frameIdx = Math.floor(simTime * 16.0) % 4;
    } else {
      const isBlinking = simTime % 4.2 > 4.02;
      const walkStep = Math.floor(simTime * 7.5) % 4;
      frameIdx = isBlinking && walkStep === 1 && this.frames[4] ? 4 : walkStep;
    }

    const img = this.frames[frameIdx];
    if (img && frameIdx !== this.lastFrameIdx && this.ctx) {
      this.lastFrameIdx = frameIdx;
      this.ctx.clearRect(0, 0, 512, 512);
      this.ctx.drawImage(img, 0, 0, 512, 512);
      this.texture.needsUpdate = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.planeGeo.dispose();
    this.billboardMat.dispose();
    this.texture.dispose();
    this.shadowGeo.dispose();
    this.shadowMat.dispose();
  }
}
