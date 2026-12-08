import * as THREE from 'three';
import { createValleyTextures, type ValleyTextures } from '../../scene/pixelTextures.js';
import {
  OutlineRegistry,
  createSeededRng,
  createToonGradientMap,
} from '../../scene/toonAndOutlines.js';
import {
  bakeSvgFramesToTextures,
  type BakedTextureAtlas,
} from '../crowShooter/crowShooterSvgs.js';
import {
  FARM_CARD_KINDS,
  FARM_CARD_LABELS,
  MEMORY_PAIR_COUNT,
  createShuffledMemoryDeck,
  type FarmCardKind,
  type MemoryCardSlot,
} from './farmMemoryLogic.js';
import {
  buildCardBackSvgMarkup,
  buildCardFrontSvgMarkup,
  type MemoryCardFaceKey,
} from './farmMemorySvgs.js';

export type FarmMemoryPhase = 'countdown' | 'playing' | 'finished';

export interface FarmMemoryCallbacks {
  onPairMatched: (kind: FarmCardKind, label: string, matchedPairs: number, streak: number, screenX: number, screenY: number) => void;
  onMismatch: (screenX: number, screenY: number) => void;
  onCardFlipped: () => void;
  onMoveCountChange: (moves: number) => void;
}

type CardState = 'down' | 'flippingUp' | 'up' | 'flippingDown' | 'matched';

interface CardEntity {
  slot: MemoryCardSlot;
  root: THREE.Group;
  flipGroup: THREE.Group;
  hoverRing: THREE.Mesh;
  hoverRingMat: THREE.MeshBasicMaterial;
  frontMat: THREE.MeshBasicMaterial;
  state: CardState;
  flipProgress: number; // 0 = face down, 1 = face up
  shakeTimer: number;
  matchPopTimer: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

const BASE_CAM_POS = new THREE.Vector3(0, 9.6, 8.2);
const BASE_CAM_LOOK = new THREE.Vector3(0, 0.25, 0.15);
const TABLE_SURFACE_Y = 0.34;
const MISMATCH_HOLD_S = 0.65;

export class FarmMemoryScene {
  private readonly callbacks: FarmMemoryCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly toonMap: THREE.DataTexture;
  private readonly textures: ValleyTextures;
  private readonly outlines: OutlineRegistry;
  private readonly cardAtlas: BakedTextureAtlas<MemoryCardFaceKey>;

  private readonly cardFaceGeo: THREE.PlaneGeometry;
  private readonly cardBodyGeo: THREE.BoxGeometry;
  private readonly hoverRingGeo: THREE.PlaneGeometry;
  private readonly particleGeo: THREE.DodecahedronGeometry;
  private readonly shockGeo: THREE.RingGeometry;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private readonly clouds: THREE.Group[] = [];
  private readonly cards: CardEntity[] = [];
  private readonly particles: BurstParticle[] = [];
  private readonly shockRings: ShockRing[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();

  private phase: FarmMemoryPhase = 'countdown';
  private hoveredCardId: number | null = null;
  private selectedIndices: number[] = [];
  private mismatchWaitTimer = 0;
  private pendingMismatchIndices: [number, number] | null = null;
  private matchedPairs = 0;
  private streak = 0;
  private moves = 0;
  private cameraKick = 0;

  private disposed = false;
  private rafId = 0;
  private lastFrameMs = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: FarmMemoryCallbacks) {
    this.callbacks = callbacks;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    const isMobile = window.innerWidth < 768;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !isMobile;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x82cdf7);
    this.scene.fog = new THREE.FogExp2(0x82cdf7, 0.0085);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 160);
    this.camera.position.copy(BASE_CAM_POS);
    this.camera.lookAt(BASE_CAM_LOOK);

    const texRng = createSeededRng(20261130);
    this.toonMap = createToonGradientMap();
    this.textures = createValleyTextures(texRng);
    this.outlines = new OutlineRegistry();

    const entries: Array<[MemoryCardFaceKey, string]> = [
      ['back', buildCardBackSvgMarkup()],
      ...FARM_CARD_KINDS.map((kind): [MemoryCardFaceKey, string] => [
        kind,
        buildCardFrontSvgMarkup(kind),
      ]),
    ];
    this.cardAtlas = bakeSvgFramesToTextures(entries, 256);

    this.cardFaceGeo = new THREE.PlaneGeometry(1.88, 2.24);
    this.cardBodyGeo = new THREE.BoxGeometry(1.9, 0.032, 2.26);
    this.hoverRingGeo = new THREE.PlaneGeometry(2.14, 2.5);
    this.particleGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.shockGeo = new THREE.RingGeometry(0.6, 0.9, 24);
    this.disposableGeos.push(
      this.cardFaceGeo,
      this.cardBodyGeo,
      this.hoverRingGeo,
      this.particleGeo,
      this.shockGeo,
    );

    this.buildLighting();
    this.buildWorldScenery(isMobile);
    this.buildTable(isMobile);
    this.spawnDeck();

    this.resizeObserver = new ResizeObserver(() => this.handleResize(container));
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.animate(this.lastFrameMs);
  }

  private handleResize(container: HTMLElement): void {
    if (this.disposed) return;
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private buildLighting(): void {
    const hemi = new THREE.HemisphereLight(0xc2ebff, 0x5d8d3b, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4d6, 1.35);
    sun.position.set(10, 18, 11);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 45;
    sun.shadow.camera.left = -14;
    sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight(0x9bd7ff, 0.4);
    fill.position.set(-10, 8, -9);
    this.scene.add(fill);
  }

  private buildWorldScenery(isMobile: boolean): void {
    // Meadow floor
    const grassGeo = new THREE.PlaneGeometry(140, 140);
    const grassMat = new THREE.MeshToonMaterial({
      color: 0x67b346,
      map: this.textures.grass,
      gradientMap: this.toonMap,
    });
    this.textures.grass.repeat.set(22, 22);
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -2.2;
    grass.receiveShadow = !isMobile;
    this.scene.add(grass);
    this.disposableGeos.push(grassGeo);
    this.disposableMats.push(grassMat);

    // Distant barn silhouette & hay bales for farmyard atmosphere
    const hayGeo = new THREE.CylinderGeometry(0.95, 0.95, 1.4, 10);
    const hayMat = new THREE.MeshToonMaterial({
      color: 0xf2c64d,
      gradientMap: this.toonMap,
    });
    this.disposableGeos.push(hayGeo);
    this.disposableMats.push(hayMat);

    const hayPositions: Array<[number, number, number]> = [
      [-9.5, -1.25, -7.5],
      [-7.8, -1.25, -8.2],
      [9.4, -1.25, -7.2],
    ];
    for (const [hx, hy, hz] of hayPositions) {
      const bale = new THREE.Mesh(hayGeo, hayMat);
      bale.rotation.z = Math.PI / 2;
      bale.rotation.y = hx * 0.2;
      bale.position.set(hx, hy, hz);
      this.scene.add(bale);
      this.outlines.addOutline(bale, 1.04);
    }

    // Wooden fence backdrop
    const postGeo = new THREE.BoxGeometry(0.32, 2.0, 0.32);
    const railGeo = new THREE.BoxGeometry(2.6, 0.22, 0.14);
    const fenceMat = new THREE.MeshToonMaterial({
      color: 0xb97b42,
      map: this.textures.woodPlanks,
      gradientMap: this.toonMap,
    });
    this.disposableGeos.push(postGeo, railGeo);
    this.disposableMats.push(fenceMat);

    for (let i = -5; i <= 5; i++) {
      const post = new THREE.Mesh(postGeo, fenceMat);
      post.position.set(i * 2.5, -1.2, -10.5);
      this.scene.add(post);
      this.outlines.addOutline(post, 1.04);

      if (i < 5) {
        for (const ry of [-0.7, -1.3]) {
          const rail = new THREE.Mesh(railGeo, fenceMat);
          rail.position.set(i * 2.5 + 1.25, ry, -10.5);
          this.scene.add(rail);
        }
      }
    }

    // Drifting clouds
    const cloudGeo = new THREE.SphereGeometry(1, 7, 6);
    const cloudMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: this.toonMap,
    });
    this.disposableGeos.push(cloudGeo);
    this.disposableMats.push(cloudMat);

    const rng = createSeededRng(305);
    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      for (let b = 0; b < 3; b++) {
        const puff = new THREE.Mesh(cloudGeo, cloudMat);
        puff.position.set((b - 1) * 1.1, b === 1 ? 0.35 : 0, 0);
        puff.scale.set(1.2 + rng.next() * 0.4, 0.8 + rng.next() * 0.3, 0.9);
        group.add(puff);
      }
      group.position.set((rng.next() - 0.5) * 44, 11 + rng.next() * 4, -18 - rng.next() * 14);
      this.scene.add(group);
      this.clouds.push(group);
    }
  }

  private buildTable(isMobile: boolean): void {
    // Sturdy wooden barn tabletop
    const topGeo = new THREE.BoxGeometry(11.6, 0.52, 9.4);
    const woodMat = new THREE.MeshToonMaterial({
      color: 0x9b5a2b,
      map: this.textures.woodPlanks,
      gradientMap: this.toonMap,
    });
    const tableTop = new THREE.Mesh(topGeo, woodMat);
    tableTop.position.set(0, TABLE_SURFACE_Y - 0.26, 0);
    tableTop.receiveShadow = !isMobile;
    tableTop.castShadow = !isMobile;
    this.scene.add(tableTop);
    this.outlines.addOutline(tableTop, 1.03);

    // Table legs
    const legGeo = new THREE.BoxGeometry(0.6, 2.4, 0.6);
    for (const [lx, lz] of [
      [-5.1, -4.0],
      [5.1, -4.0],
      [-5.1, 4.0],
      [5.1, 4.0],
    ]) {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, TABLE_SURFACE_Y - 1.5, lz);
      this.scene.add(leg);
    }

    // Cozy green farm-cloth mat on the tabletop
    const matGeo = new THREE.BoxGeometry(10.5, 0.04, 8.5);
    const matMat = new THREE.MeshToonMaterial({
      color: 0x3b7a44,
      gradientMap: this.toonMap,
    });
    const clothMat = new THREE.Mesh(matGeo, matMat);
    clothMat.position.set(0, TABLE_SURFACE_Y + 0.01, 0);
    clothMat.receiveShadow = !isMobile;
    this.scene.add(clothMat);
    this.outlines.addOutline(clothMat, 1.02);

    this.disposableGeos.push(topGeo, legGeo, matGeo);
    this.disposableMats.push(woodMat, matMat);
  }

  private spawnDeck(): void {
    for (const card of this.cards) {
      this.scene.remove(card.root);
    }
    this.cards.length = 0;

    const deck = createShuffledMemoryDeck();
    const cardBodyMat = new THREE.MeshToonMaterial({
      color: 0xf7e8c8,
      gradientMap: this.toonMap,
    });
    const backMat = new THREE.MeshBasicMaterial({
      map: this.cardAtlas.textures.back,
      side: THREE.FrontSide,
    });
    this.disposableMats.push(cardBodyMat, backMat);

    for (const slot of deck) {
      const root = new THREE.Group();
      root.position.set(slot.x, TABLE_SURFACE_Y + 0.04, slot.z);

      const hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xffdf59,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const hoverRing = new THREE.Mesh(this.hoverRingGeo, hoverRingMat);
      hoverRing.rotation.x = -Math.PI / 2;
      hoverRing.position.y = 0.005;
      root.add(hoverRing);

      const flipGroup = new THREE.Group();
      flipGroup.position.y = 0.03;
      root.add(flipGroup);

      const body = new THREE.Mesh(this.cardBodyGeo, cardBodyMat);
      body.castShadow = true;
      flipGroup.add(body);

      const backMesh = new THREE.Mesh(this.cardFaceGeo, backMat);
      backMesh.rotation.x = -Math.PI / 2;
      backMesh.position.y = 0.018;
      flipGroup.add(backMesh);

      const frontMat = new THREE.MeshBasicMaterial({
        map: this.cardAtlas.textures[slot.kind],
        side: THREE.FrontSide,
      });
      const frontMesh = new THREE.Mesh(this.cardFaceGeo, frontMat);
      frontMesh.rotation.set(-Math.PI / 2, Math.PI, 0);
      frontMesh.position.y = -0.018;
      flipGroup.add(frontMesh);

      this.disposableMats.push(hoverRingMat, frontMat);
      this.scene.add(root);

      this.cards.push({
        slot,
        root,
        flipGroup,
        hoverRing,
        hoverRingMat,
        frontMat,
        state: 'down',
        flipProgress: 0,
        shakeTimer: 0,
        matchPopTimer: 0,
      });
    }
  }

  setPhase(phase: FarmMemoryPhase): void {
    this.phase = phase;
  }

  reset(): void {
    this.hoveredCardId = null;
    this.selectedIndices = [];
    this.mismatchWaitTimer = 0;
    this.pendingMismatchIndices = null;
    this.matchedPairs = 0;
    this.streak = 0;
    this.moves = 0;
    this.cameraKick = 0;
    this.spawnDeck();
  }

  setCursorNdc(ndcX: number, ndcY: number): void {
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);

    const targets = this.cards.map((c) => c.flipGroup);
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) {
      this.hoveredCardId = null;
      return;
    }

    const hitObj = hits[0].object;
    const found = this.cards.find(
      (c) => c.flipGroup === hitObj || c.flipGroup.children.includes(hitObj),
    );
    this.hoveredCardId = found && found.state === 'down' ? found.slot.id : null;
  }

  clickAtNdc(ndcX: number, ndcY: number): void {
    if (this.phase !== 'playing') return;
    if (this.pendingMismatchIndices !== null) return;
    if (this.selectedIndices.length >= 2) return;

    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);

    const targets = this.cards.map((c) => c.flipGroup);
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return;

    const hitObj = hits[0].object;
    const idx = this.cards.findIndex(
      (c) => c.flipGroup === hitObj || c.flipGroup.children.includes(hitObj),
    );
    if (idx < 0) return;

    const card = this.cards[idx];
    if (card.state !== 'down') return;

    card.state = 'flippingUp';
    this.selectedIndices.push(idx);
    this.callbacks.onCardFlipped();

    if (this.selectedIndices.length === 2) {
      this.moves += 1;
      this.callbacks.onMoveCountChange(this.moves);

      const [iA, iB] = this.selectedIndices;
      const cA = this.cards[iA];
      const cB = this.cards[iB];

      if (cA.slot.kind === cB.slot.kind) {
        // Match!
        cA.state = 'matched';
        cB.state = 'matched';
        cA.flipProgress = 1;
        cB.flipProgress = 1;
        cA.matchPopTimer = 0.42;
        cB.matchPopTimer = 0.42;
        this.selectedIndices = [];
        this.matchedPairs += 1;
        this.streak += 1;
        this.cameraKick = 0.14;

        this.spawnBurst(cA.root.position, 0xffe047);
        this.spawnBurst(cB.root.position, 0x7dff7a);
        this.spawnShockRing(cA.root.position, 0xffe047);
        this.spawnShockRing(cB.root.position, 0x7dff7a);

        const mid = new THREE.Vector3()
          .addVectors(cA.root.position, cB.root.position)
          .multiplyScalar(0.5);
        const screen = this.projectToPercent(mid);

        this.callbacks.onPairMatched(
          cA.slot.kind,
          FARM_CARD_LABELS[cA.slot.kind],
          this.matchedPairs,
          this.streak,
          screen.xPct,
          screen.yPct,
        );
      } else {
        // Mismatch — hold briefly so player sees both cards, then flip back
        this.streak = 0;
        this.pendingMismatchIndices = [iA, iB];
        this.mismatchWaitTimer = MISMATCH_HOLD_S;
        cA.shakeTimer = 0.35;
        cB.shakeTimer = 0.35;

        const mid = new THREE.Vector3()
          .addVectors(cA.root.position, cB.root.position)
          .multiplyScalar(0.5);
        const screen = this.projectToPercent(mid);
        this.callbacks.onMismatch(screen.xPct, screen.yPct);
      }
    }
  }

  getMatchedPairs(): number {
    return this.matchedPairs;
  }

  isAllMatched(): boolean {
    return this.matchedPairs >= MEMORY_PAIR_COUNT;
  }

  private projectToPercent(worldPos: THREE.Vector3): { xPct: number; yPct: number } {
    this.projVec.copy(worldPos).project(this.camera);
    return {
      xPct: ((this.projVec.x + 1) * 0.5) * 100,
      yPct: ((-this.projVec.y + 1) * 0.5) * 100,
    };
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number): void {
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(pos.x, pos.y + 0.35, pos.z);
      const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 1.6 + Math.random() * 2.2;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(Math.cos(angle) * speed, 2.6 + Math.random() * 2.0, Math.sin(angle) * speed),
        rotSpeed: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
        life: 0.55,
        maxLife: 0.55,
      });
    }
  }

  private spawnShockRing(pos: THREE.Vector3, colorHex: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, TABLE_SURFACE_Y + 0.06, pos.z);
    this.scene.add(mesh);
    this.shockRings.push({
      mesh,
      mat,
      life: 0.4,
      maxLife: 0.4,
    });
  }

  private animate = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // Drift clouds
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.45;
      if (cloud.position.x > 26) cloud.position.x = -26;
    }

    // Handle mismatch hold timer
    if (this.pendingMismatchIndices !== null) {
      this.mismatchWaitTimer -= dt;
      if (this.mismatchWaitTimer <= 0) {
        const [iA, iB] = this.pendingMismatchIndices;
        this.cards[iA].state = 'flippingDown';
        this.cards[iB].state = 'flippingDown';
        this.pendingMismatchIndices = null;
        this.selectedIndices = [];
      }
    }

    // Update cards
    for (const card of this.cards) {
      if (card.state === 'flippingUp') {
        card.flipProgress = Math.min(1, card.flipProgress + dt * 6.5);
        if (card.flipProgress >= 1) {
          card.state = 'up';
        }
      } else if (card.state === 'flippingDown') {
        card.flipProgress = Math.max(0, card.flipProgress - dt * 6.5);
        if (card.flipProgress <= 0) {
          card.state = 'down';
        }
      }

      const flipAngle = card.flipProgress * Math.PI;
      const liftArc = Math.sin(card.flipProgress * Math.PI) * 0.62;
      const isHovered = this.phase === 'playing' && this.hoveredCardId === card.slot.id && card.state === 'down';

      let shakeX = 0;
      if (card.shakeTimer > 0) {
        card.shakeTimer = Math.max(0, card.shakeTimer - dt);
        shakeX = Math.sin(card.shakeTimer * 48) * 0.1;
      }

      let popScale = 1;
      let popY = 0;
      if (card.matchPopTimer > 0) {
        card.matchPopTimer = Math.max(0, card.matchPopTimer - dt);
        const s = Math.sin((card.matchPopTimer / 0.42) * Math.PI);
        popScale = 1 + s * 0.14;
        popY = s * 0.28;
      }

      card.flipGroup.rotation.z = flipAngle;
      card.flipGroup.position.x = shakeX;
      card.flipGroup.position.y = 0.03 + liftArc + popY + (isHovered ? 0.1 : 0);
      card.flipGroup.scale.setScalar(popScale);

      const targetRingOpacity =
        card.state === 'matched' ? 0.45 : isHovered ? 0.72 : 0;
      card.hoverRingMat.opacity += (targetRingOpacity - card.hoverRingMat.opacity) * Math.min(1, dt * 14);
      card.hoverRingMat.color.setHex(card.state === 'matched' ? 0x7dff7a : 0xffdf59);
    }

    // Update burst particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mat.opacity = p.life / p.maxLife;
    }

    // Update shock rings
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(1 + p * 1.4);
      r.mat.opacity = (1 - p) * 0.8;
    }

    // Subtle camera kick
    if (this.cameraKick > 0) {
      this.cameraKick = Math.max(0, this.cameraKick - dt * 0.9);
    }
    this.camera.position.set(
      BASE_CAM_POS.x,
      BASE_CAM_POS.y + this.cameraKick * 0.45,
      BASE_CAM_POS.z + this.cameraKick * 0.35,
    );
    this.camera.lookAt(BASE_CAM_LOOK);

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles.length = 0;

    for (const r of this.shockRings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
    this.shockRings.length = 0;

    this.cardAtlas.dispose();
    this.textures.disposeAll();
    this.toonMap.dispose();
    this.outlines.dispose();

    for (const geo of this.disposableGeos) geo.dispose();
    for (const mat of this.disposableMats) mat.dispose();

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
