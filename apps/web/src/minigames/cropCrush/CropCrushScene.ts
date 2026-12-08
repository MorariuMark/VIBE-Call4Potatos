import * as THREE from 'three';
import { createToonGradientMap, OutlineRegistry } from '../../scene/toonAndOutlines.js';
import {
  buildCropCrushEnvironment,
  type BuiltEnvironment,
  type CropCrushEnvironmentId,
} from './cropCrushEnvironments.js';
import {
  areAdjacent,
  CROP_CRUSH_COUNTDOWN_S,
  CROP_CRUSH_GRID_SIZE,
  CROP_CRUSH_ROUND_DURATION_S,
  findValidMoveHint,
  generateInitialBoard,
  hasValidMoves,
  resolveSwap,
  type CascadeStep,
  type CropTile,
  type GridPos,
} from './cropCrushLogic.js';
import {
  build3DVeggieMesh,
  disposeVeggieGroup,
  VEGGIE_COLORS,
} from './cropCrushVeggies.js';

export type CropCrushPhase = 'countdown' | 'playing' | 'finished';

export interface CropCrushCallbacks {
  onPhaseChange?: (phase: CropCrushPhase) => void;
  onCountdownTick?: (value: number) => void;
  onTimeUpdate?: (timeLeftS: number) => void;
  onScoreChange?: (score: number, combo: number, bestCombo: number) => void;
  onSelectTile?: () => void;
  onSwapTile?: () => void;
  onInvalidSwap?: () => void;
  onLineBlast?: () => void;
  onBombBlast?: () => void;
  onLand?: () => void;
  onMatch?: (
    combo: number,
    points: number,
    matchedCount: number,
    screenPos: { xPct: number; yPct: number },
  ) => void;
  onReshuffle?: () => void;
  onFinish?: (finalScore: number) => void;
}

interface VeggieVisual {
  group: THREE.Group;
  tile: CropTile;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  popping: boolean;
  isNewSpawn: boolean;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ShockwaveVfx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

type AnimState =
  | { kind: 'idle' }
  | { kind: 'swap_invalid'; a: GridPos; b: GridPos; elapsed: number; duration: number }
  | {
      kind: 'swap_valid';
      a: GridPos;
      b: GridPos;
      steps: CascadeStep[];
      totalPoints: number;
      elapsed: number;
      duration: number;
    }
  | {
      kind: 'cascade_pop';
      steps: CascadeStep[];
      stepIdx: number;
      totalPoints: number;
      elapsed: number;
      duration: number;
    }
  | {
      kind: 'cascade_fall';
      steps: CascadeStep[];
      stepIdx: number;
      totalPoints: number;
      elapsed: number;
      duration: number;
    };

const CELL_SPACING = 1.15;
const BASE_VEGGIE_Y = 0.22;

export class CropCrushScene {
  private container: HTMLElement;
  private callbacks: CropCrushCallbacks;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private gradientMap: THREE.DataTexture;
  private outlines: OutlineRegistry;
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private environment: BuiltEnvironment | null = null;

  private pedestalMeshes: THREE.Mesh[][] = [];
  private veggieVisuals = new Map<number, VeggieVisual>();
  private tileGroup = new THREE.Group();
  private vfxGroup = new THREE.Group();
  private particles: BurstParticle[] = [];
  private shockwaves: ShockwaveVfx[] = [];
  private selectionRing: THREE.Mesh;

  private board: CropTile[][] = [];
  private selected: GridPos | null = null;
  private dragStart: { pos: GridPos; clientX: number; clientY: number } | null = null;
  private animState: AnimState = { kind: 'idle' };

  private phase: CropCrushPhase = 'countdown';
  private countdownLeft = CROP_CRUSH_COUNTDOWN_S;
  private lastCountdownInt = CROP_CRUSH_COUNTDOWN_S;
  private timeLeft = CROP_CRUSH_ROUND_DURATION_S;
  private score = 0;
  private bestCombo = 1;
  private idleTime = 0;
  private hintPair: [GridPos, GridPos] | null = null;
  private shakeIntensity = 0;
  private baseCamY = 15.4;

  private rafId = 0;
  private lastTime = 0;
  private resizeObserver: ResizeObserver;
  private disposed = false;

  constructor(
    container: HTMLElement,
    callbacks: CropCrushCallbacks,
    initialEnv: CropCrushEnvironmentId = 'meadow',
  ) {
    this.container = container;
    this.callbacks = callbacks;

    this.gradientMap = createToonGradientMap();
    this.outlines = new OutlineRegistry(true);

    this.scene = new THREE.Scene();

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const aspect = w / h;
    this.baseCamY = aspect < 1 ? 15.4 / Math.max(0.72, aspect) : 15.4;

    this.camera = new THREE.PerspectiveCamera(34, aspect, 0.1, 100);
    this.camera.position.set(0, this.baseCamY, 0.4);
    this.camera.lookAt(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x3b7a57, 1.2);
    this.scene.add(this.hemiLight);
    this.dirLight = new THREE.DirectionalLight(0xfff3d1, 1.25);
    this.dirLight.position.set(4, 14, 5);
    this.scene.add(this.dirLight);

    // Build 3D recessed board pedestals
    this.buildBoardPedestals();

    // Build initial 3D environment diorama
    this.setEnvironment(initialEnv);

    // 3D selection ring
    const ringGeo = new THREE.RingGeometry(0.45, 0.56, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.scene.add(this.tileGroup);
    this.scene.add(this.vfxGroup);

    // Generate initial 6x6 board
    this.board = generateInitialBoard(CROP_CRUSH_GRID_SIZE);
    this.syncVeggiesInstant();

    // Pointer listeners (click-click + swipe-to-swap)
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.callbacks.onPhaseChange?.('countdown');
    this.callbacks.onCountdownTick?.(CROP_CRUSH_COUNTDOWN_S);
    this.loop(this.lastTime);
  }

  setEnvironment(envId: CropCrushEnvironmentId): void {
    if (this.environment) {
      this.scene.remove(this.environment.group);
      this.environment.dispose();
      this.environment = null;
    }
    const boardSpan = CROP_CRUSH_GRID_SIZE * CELL_SPACING;
    const env = buildCropCrushEnvironment(envId, boardSpan, this.gradientMap, this.outlines);
    this.environment = env;
    this.scene.add(env.group);
    this.scene.background = new THREE.Color(env.skyColor);
    this.hemiLight.color.setHex(env.lighting.hemiSky);
    this.hemiLight.groundColor.setHex(env.lighting.hemiGround);
    this.dirLight.color.setHex(env.lighting.dirColor);
    this.dirLight.intensity = env.lighting.dirIntensity;
  }

  private gridToWorld(row: number, col: number): { x: number; z: number } {
    const half = (CROP_CRUSH_GRID_SIZE - 1) / 2;
    return {
      x: (col - half) * CELL_SPACING,
      z: (row - half) * CELL_SPACING,
    };
  }

  private buildBoardPedestals(): void {
    const pedGeo = new THREE.BoxGeometry(1.06, 0.22, 1.06);
    for (let r = 0; r < CROP_CRUSH_GRID_SIZE; r++) {
      const rowMeshes: THREE.Mesh[] = [];
      for (let c = 0; c < CROP_CRUSH_GRID_SIZE; c++) {
        const isAlt = (r + c) % 2 === 0;
        const pedMat = new THREE.MeshToonMaterial({
          color: isAlt ? 0x5c3a21 : 0x4a2e1a,
          gradientMap: this.gradientMap,
        });
        const ped = new THREE.Mesh(pedGeo, pedMat);
        const { x, z } = this.gridToWorld(r, c);
        ped.position.set(x, 0.06, z);
        ped.userData = { row: r, col: c };
        this.scene.add(ped);
        rowMeshes.push(ped);
      }
      this.pedestalMeshes.push(rowMeshes);
    }
  }

  private syncVeggiesInstant(): void {
    for (const vis of this.veggieVisuals.values()) {
      this.tileGroup.remove(vis.group);
      disposeVeggieGroup(vis.group);
    }
    this.veggieVisuals.clear();

    for (let r = 0; r < CROP_CRUSH_GRID_SIZE; r++) {
      for (let c = 0; c < CROP_CRUSH_GRID_SIZE; c++) {
        const tile = this.board[r]![c]!;
        const { x, z } = this.gridToWorld(r, c);
        const group = build3DVeggieMesh(tile.kind, tile.special, this.gradientMap, this.outlines);
        group.position.set(x, BASE_VEGGIE_Y, z);
        this.tileGroup.add(group);
        this.veggieVisuals.set(tile.id, {
          group,
          tile,
          startX: x,
          startY: BASE_VEGGIE_Y,
          startZ: z,
          targetX: x,
          targetY: BASE_VEGGIE_Y,
          targetZ: z,
          popping: false,
          isNewSpawn: false,
        });
      }
    }
  }

  private hitTestCell(clientX: number, clientY: number): GridPos | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pedestalMeshes.flat(), false);
    if (hits.length === 0) return null;
    const data = hits[0]!.object.userData as Partial<GridPos>;
    if (typeof data.row !== 'number' || typeof data.col !== 'number') return null;
    return { row: data.row, col: data.col };
  }

  private handlePointerDown = (ev: PointerEvent): void => {
    if (this.phase !== 'playing' || this.animState.kind !== 'idle') return;
    this.idleTime = 0;
    this.hintPair = null;

    const clicked = this.hitTestCell(ev.clientX, ev.clientY);
    if (!clicked) return;

    this.dragStart = { pos: clicked, clientX: ev.clientX, clientY: ev.clientY };

    if (!this.selected) {
      this.selectCell(clicked);
      return;
    }

    if (this.selected.row === clicked.row && this.selected.col === clicked.col) {
      this.selected = null;
      this.selectionRing.visible = false;
      return;
    }

    if (!areAdjacent(this.selected, clicked)) {
      this.selectCell(clicked);
      return;
    }

    const first = this.selected;
    this.selected = null;
    this.selectionRing.visible = false;
    this.dragStart = null;
    this.startSwap(first, clicked);
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (!this.dragStart || this.phase !== 'playing' || this.animState.kind !== 'idle') return;
    const dx = ev.clientX - this.dragStart.clientX;
    const dy = ev.clientY - this.dragStart.clientY;
    if (Math.hypot(dx, dy) < 22) return;

    const start = this.dragStart.pos;
    this.dragStart = null;
    this.selected = null;
    this.selectionRing.visible = false;

    const target: GridPos =
      Math.abs(dx) > Math.abs(dy)
        ? { row: start.row, col: start.col + (dx > 0 ? 1 : -1) }
        : { row: start.row + (dy > 0 ? 1 : -1), col: start.col };

    if (
      target.row < 0 ||
      target.row >= CROP_CRUSH_GRID_SIZE ||
      target.col < 0 ||
      target.col >= CROP_CRUSH_GRID_SIZE
    ) {
      return;
    }
    this.startSwap(start, target);
  };

  private handlePointerUp = (): void => {
    this.dragStart = null;
  };

  private selectCell(pos: GridPos): void {
    this.selected = pos;
    const { x, z } = this.gridToWorld(pos.row, pos.col);
    this.selectionRing.position.set(x, 0.21, z);
    this.selectionRing.visible = true;
    this.callbacks.onSelectTile?.();
  }

  private startSwap(a: GridPos, b: GridPos): void {
    const tileA = this.board[a.row]?.[a.col];
    const tileB = this.board[b.row]?.[b.col];
    if (!tileA || !tileB) return;

    const visA = this.veggieVisuals.get(tileA.id);
    const visB = this.veggieVisuals.get(tileB.id);
    if (!visA || !visB) return;

    const posA = this.gridToWorld(a.row, a.col);
    const posB = this.gridToWorld(b.row, b.col);
    visA.startX = posA.x;
    visA.startZ = posA.z;
    visA.targetX = posB.x;
    visA.targetZ = posB.z;

    visB.startX = posB.x;
    visB.startZ = posB.z;
    visB.targetX = posA.x;
    visB.targetZ = posA.z;

    const result = resolveSwap(this.board, a, b);
    if (!result) {
      this.callbacks.onInvalidSwap?.();
      this.animState = {
        kind: 'swap_invalid',
        a,
        b,
        elapsed: 0,
        duration: 0.28,
      };
      return;
    }

    // Commit swapped references in this.board immediately so ids align during pop
    this.board[a.row]![a.col] = tileB;
    this.board[b.row]![b.col] = tileA;

    this.callbacks.onSwapTile?.();
    this.animState = {
      kind: 'swap_valid',
      a,
      b,
      steps: result.steps,
      totalPoints: result.totalPoints,
      elapsed: 0,
      duration: 0.14,
    };
  }

  private beginCascadePop(steps: CascadeStep[], stepIdx: number, totalPoints: number): void {
    const step = steps[stepIdx]!;
    let hasLine = false;
    let hasBomb = false;

    for (const sp of step.triggeredSpecials) {
      const { x, z } = this.gridToWorld(sp.row, sp.col);
      if (sp.special === 'row' || sp.special === 'col') {
        hasLine = true;
        this.spawnLineBeam(x, z, sp.special);
      } else if (sp.special === 'bomb') {
        hasBomb = true;
        this.spawnShockwave(x, z, 0xffea00, 3.6);
      }
    }

    if (hasBomb) this.callbacks.onBombBlast?.();
    else if (hasLine) this.callbacks.onLineBlast?.();

    // Mark matched tiles as popping + emit colored 3D juice bursts
    for (const pos of step.matched) {
      const t = this.board[pos.row]?.[pos.col];
      if (!t) continue;
      const vis = this.veggieVisuals.get(t.id);
      if (vis) vis.popping = true;
      const { x, z } = this.gridToWorld(pos.row, pos.col);
      this.spawnBurst(x, z, VEGGIE_COLORS[t.kind]);
    }

    const anchor = step.matched[0] ?? { row: 2, col: 2 };
    const anchorW = this.gridToWorld(anchor.row, anchor.col);
    this.spawnShockwave(anchorW.x, anchorW.z, step.combo > 1 ? 0xffd700 : 0xffffff, 1.8);

    const proj = new THREE.Vector3(anchorW.x, 0.5, anchorW.z).project(this.camera);
    const xPct = Math.min(86, Math.max(14, ((proj.x + 1) / 2) * 100));
    const yPct = Math.min(84, Math.max(16, ((-proj.y + 1) / 2) * 100));
    this.callbacks.onMatch?.(step.combo, step.points, step.matched.length, { xPct, yPct });

    this.score += step.points;
    this.bestCombo = Math.max(this.bestCombo, step.combo);
    this.callbacks.onScoreChange?.(this.score, step.combo, this.bestCombo);
    this.shakeIntensity = Math.min(0.28, 0.06 + step.combo * 0.04 + (hasBomb ? 0.12 : 0));

    this.animState = {
      kind: 'cascade_pop',
      steps,
      stepIdx,
      totalPoints,
      elapsed: 0,
      duration: 0.22,
    };
  }

  private beginCascadeFall(steps: CascadeStep[], stepIdx: number, totalPoints: number): void {
    const step = steps[stepIdx]!;
    this.board = step.boardAfter.map((row) => row.map((c) => ({ ...c })));

    const spawnedIds = new Set(step.spawned.map((s) => s.tile.id));
    const activeIds = new Set<number>();

    for (let r = 0; r < CROP_CRUSH_GRID_SIZE; r++) {
      for (let c = 0; c < CROP_CRUSH_GRID_SIZE; c++) {
        const tile = this.board[r]![c]!;
        activeIds.add(tile.id);
        const { x, z } = this.gridToWorld(r, c);
        const existing = this.veggieVisuals.get(tile.id);

        if (!existing) {
          const group = build3DVeggieMesh(tile.kind, tile.special, this.gradientMap, this.outlines);
          // New tiles slide down from off the top (-Z) of the board like top-down Candy Crush!
          const startZ = spawnedIds.has(tile.id) ? z - 4.2 : z;
          group.position.set(x, BASE_VEGGIE_Y, startZ);
          this.tileGroup.add(group);
          this.veggieVisuals.set(tile.id, {
            group,
            tile,
            startX: x,
            startY: BASE_VEGGIE_Y,
            startZ,
            targetX: x,
            targetY: BASE_VEGGIE_Y,
            targetZ: z,
            popping: false,
            isNewSpawn: spawnedIds.has(tile.id),
          });
        } else {
          existing.popping = false;
          existing.startX = existing.group.position.x;
          existing.startY = existing.group.position.y;
          existing.startZ = existing.group.position.z;
          existing.targetX = x;
          existing.targetY = BASE_VEGGIE_Y;
          existing.targetZ = z;
          existing.isNewSpawn = false;
        }
      }
    }

    // Dispose removed veggies
    for (const [id, vis] of this.veggieVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.tileGroup.remove(vis.group);
        disposeVeggieGroup(vis.group);
        this.veggieVisuals.delete(id);
      }
    }

    this.animState = {
      kind: 'cascade_fall',
      steps,
      stepIdx,
      totalPoints,
      elapsed: 0,
      duration: 0.24,
    };
  }

  private spawnBurst(x: number, z: number, colorHex: number): void {
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const mat = new THREE.MeshToonMaterial({ color: colorHex, gradientMap: this.gradientMap });
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, 0.45, z);
      mesh.userData.sharedGeo = i > 0;
      mesh.userData.sharedMat = i > 0;
      this.vfxGroup.add(mesh);
      const ang = (i / 7) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.0 + Math.random() * 2.2;
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 3.0 + Math.random() * 2.6,
        vz: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.18,
      });
    }
  }

  private spawnShockwave(x: number, z: number, colorHex: number, maxScale: number): void {
    const geo = new THREE.RingGeometry(0.25, 0.42, 24);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.3, z);
    this.vfxGroup.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.35, maxScale });
  }

  private spawnLineBeam(x: number, z: number, dir: 'row' | 'col'): void {
    const span = CROP_CRUSH_GRID_SIZE * CELL_SPACING;
    const geo = new THREE.BoxGeometry(dir === 'row' ? span : 0.35, 0.18, dir === 'row' ? 0.35 : span);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x00f5ff,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(dir === 'row' ? 0 : x, 0.48, dir === 'row' ? z : 0);
    this.vfxGroup.add(mesh);
    this.shockwaves.push({ mesh, life: 0, maxLife: 0.28, maxScale: 1.3 });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.baseCamY = aspect < 1 ? 15.4 / Math.max(0.72, aspect) : 15.4;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private stepAnimations(dt: number): void {
    const st = this.animState;
    if (st.kind === 'idle') return;

    st.elapsed += dt;
    const rawT = Math.min(1, st.elapsed / st.duration);

    if (st.kind === 'swap_invalid') {
      // Forward 0..0.5, bounce back 0.5..1
      const p = rawT < 0.5 ? rawT * 2 : (1 - rawT) * 2;
      const tileA = this.board[st.a.row]?.[st.a.col];
      const tileB = this.board[st.b.row]?.[st.b.col];
      const visA = tileA ? this.veggieVisuals.get(tileA.id) : undefined;
      const visB = tileB ? this.veggieVisuals.get(tileB.id) : undefined;
      if (visA) {
        visA.group.position.x = visA.startX + (visA.targetX - visA.startX) * p;
        visA.group.position.z = visA.startZ + (visA.targetZ - visA.startZ) * p;
      }
      if (visB) {
        visB.group.position.x = visB.startX + (visB.targetX - visB.startX) * p;
        visB.group.position.z = visB.startZ + (visB.targetZ - visB.startZ) * p;
      }
      if (rawT >= 1) {
        this.animState = { kind: 'idle' };
      }
      return;
    }

    if (st.kind === 'swap_valid') {
      const ease = 1 - Math.pow(1 - rawT, 3);
      for (const vis of this.veggieVisuals.values()) {
        vis.group.position.x = vis.startX + (vis.targetX - vis.startX) * ease;
        vis.group.position.z = vis.startZ + (vis.targetZ - vis.startZ) * ease;
      }
      if (rawT >= 1) {
        this.beginCascadePop(st.steps, 0, st.totalPoints);
      }
      return;
    }

    if (st.kind === 'cascade_pop') {
      // Swell to 1.3x in first 35%, then shrink to 0
      const scale = rawT < 0.35 ? 1 + (rawT / 0.35) * 0.32 : Math.max(0.01, 1.32 * (1 - (rawT - 0.35) / 0.65));
      for (const vis of this.veggieVisuals.values()) {
        if (vis.popping) {
          vis.group.scale.setScalar(scale);
          vis.group.rotation.y = rawT * 4;
        }
      }
      if (rawT >= 1) {
        this.beginCascadeFall(st.steps, st.stepIdx, st.totalPoints);
      }
      return;
    }

    if (st.kind === 'cascade_fall') {
      const ease = 1 - Math.pow(1 - rawT, 2.5);
      for (const vis of this.veggieVisuals.values()) {
        vis.group.position.x = vis.startX + (vis.targetX - vis.startX) * ease;
        vis.group.position.z = vis.startZ + (vis.targetZ - vis.startZ) * ease;
        // Squash-and-stretch pop on landing
        if (rawT > 0.78) {
          const landT = (rawT - 0.78) / 0.22;
          const squash = 1 + Math.sin(landT * Math.PI) * 0.12;
          vis.group.scale.set(squash, 1 / squash, squash);
        } else {
          vis.group.scale.setScalar(1);
        }
      }
      if (rawT >= 1) {
        for (const vis of this.veggieVisuals.values()) {
          vis.group.scale.setScalar(1);
        }
        this.callbacks.onLand?.();

        const nextIdx = st.stepIdx + 1;
        if (nextIdx < st.steps.length) {
          this.beginCascadePop(st.steps, nextIdx, st.totalPoints);
        } else {
          if (!hasValidMoves(this.board)) {
            this.board = generateInitialBoard(CROP_CRUSH_GRID_SIZE);
            this.syncVeggiesInstant();
            this.callbacks.onReshuffle?.();
          }
          this.animState = { kind: 'idle' };
        }
      }
    }
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const t = now * 0.001;

    if (this.phase === 'countdown') {
      this.countdownLeft -= dt;
      const ceil = Math.ceil(this.countdownLeft);
      if (ceil !== this.lastCountdownInt && ceil >= 0) {
        this.lastCountdownInt = ceil;
        this.callbacks.onCountdownTick?.(ceil);
      }
      if (this.countdownLeft <= 0) {
        this.phase = 'playing';
        this.callbacks.onPhaseChange?.('playing');
      }
    } else if (this.phase === 'playing') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      this.callbacks.onTimeUpdate?.(this.timeLeft);
      if (this.timeLeft <= 0) {
        this.phase = 'finished';
        this.selectionRing.visible = false;
        this.callbacks.onPhaseChange?.('finished');
        this.callbacks.onFinish?.(this.score);
      }
    }

    this.stepAnimations(dt);

    // Idle hint detection (4s)
    if (this.phase === 'playing' && this.animState.kind === 'idle') {
      this.idleTime += dt;
      if (this.idleTime >= 4 && !this.hintPair) {
        this.hintPair = findValidMoveHint(this.board);
      }
    }

    // Animate special icons + idle hint pulse + subtle bob
    const hintIds = new Set<number>();
    if (this.hintPair) {
      const tA = this.board[this.hintPair[0].row]?.[this.hintPair[0].col];
      const tB = this.board[this.hintPair[1].row]?.[this.hintPair[1].col];
      if (tA) hintIds.add(tA.id);
      if (tB) hintIds.add(tB.id);
    }

    for (const [id, vis] of this.veggieVisuals.entries()) {
      if (!vis.popping && this.animState.kind === 'idle') {
        if (hintIds.has(id)) {
          const s = 1 + Math.sin(t * 7) * 0.14;
          vis.group.scale.setScalar(s);
        } else {
          vis.group.scale.setScalar(1);
        }
      }
      vis.group.traverse((child) => {
        if (child.userData.spin) {
          child.rotation.y += dt * 3.5;
          child.rotation.z += dt * 1.5;
        }
        if (child.userData.pulse) {
          const s = 1 + Math.sin(t * 6) * 0.1;
          child.scale.setScalar(s);
        }
      });
    }

    // Selection ring pulse
    if (this.selectionRing.visible) {
      const s = 1 + Math.sin(t * 9) * 0.08;
      this.selectionRing.scale.set(s, s, 1);
    }

    // Environment diorama animation
    this.environment?.update(dt, t);

    // Camera shake
    if (this.shakeIntensity > 0.002) {
      this.camera.position.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        this.baseCamY,
        0.4 + (Math.random() - 0.5) * this.shakeIntensity,
      );
      this.shakeIntensity *= Math.pow(0.05, dt);
    } else {
      this.camera.position.set(0, this.baseCamY, 0.4);
    }
    this.camera.lookAt(0, 0, 0);

    // Update 3D burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.vfxGroup.remove(p.mesh);
        if (!p.mesh.userData.sharedGeo) p.mesh.geometry.dispose();
        if (!p.mesh.userData.sharedMat) (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 11 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 8;
      p.mesh.rotation.y += dt * 8;
      p.mesh.scale.setScalar(Math.max(0.01, 1 - p.life / p.maxLife));
    }

    // Update shockwaves & laser beams
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]!;
      sw.life += dt;
      if (sw.life >= sw.maxLife) {
        this.vfxGroup.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = sw.life / sw.maxLife;
      const sc = 1 + (sw.maxScale - 1) * p;
      sw.mesh.scale.setScalar(sc);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p;
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    for (const vis of this.veggieVisuals.values()) {
      disposeVeggieGroup(vis.group);
    }
    this.veggieVisuals.clear();

    this.environment?.dispose();
    this.environment = null;

    this.vfxGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });

    for (const row of this.pedestalMeshes) {
      for (const ped of row) {
        ped.geometry.dispose();
        (ped.material as THREE.Material).dispose();
      }
    }
    this.selectionRing.geometry.dispose();
    (this.selectionRing.material as THREE.Material).dispose();

    this.outlines.dispose();
    this.gradientMap.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
