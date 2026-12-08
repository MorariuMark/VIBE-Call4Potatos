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
  createMoleHoleCoords,
  getMoleHitPoints,
  getWhackDifficultyAt,
  type MoleHoleCoord,
  type MoleKind,
} from './whackAMoleLogic.js';
import {
  buildGardenPropSvgMarkup,
  buildMoleSvgMarkup,
  type GardenPropKind,
  type MolePose,
} from './whackAMoleSvgs.js';

export type WhackAMolePhase = 'countdown' | 'playing' | 'finished';

export interface WhackResult {
  hit: boolean;
  isGolden: boolean;
  points: number;
  combo: number;
  screenX: number;
  screenY: number;
}

export interface WhackSceneCallbacks {
  onScoreChange: (score: number, whackedCount: number, combo: number) => void;
  onDifficultyChange?: (speedMultiplier: number) => void;
  onMolePop?: () => void;
}

type MoleState = 'hidden' | 'rising' | 'up' | 'hiding' | 'bonked';

interface HoleEntity {
  coord: MoleHoleCoord;
  rimMat: THREE.MeshToonMaterial;
  hoverRing: THREE.Mesh;
  hoverRingMat: THREE.MeshBasicMaterial;
  moleSprite: THREE.Mesh;
  moleMat: THREE.MeshBasicMaterial;
  state: MoleState;
  kind: MoleKind;
  stateTimer: number;
  stayDuration: number;
  animTime: number;
  riseProgress: number;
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

const BASE_CAM_POS = new THREE.Vector3(0, 9.2, 10.6);
const BASE_CAM_LOOK = new THREE.Vector3(0, 0.25, -0.35);
const BOARD_Y = 0.28;
const HOLE_SURFACE_Y = 0.3;

export class WhackAMoleScene {
  private readonly callbacks: WhackSceneCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly toonMap: THREE.DataTexture;
  private readonly textures: ValleyTextures;
  private readonly outlines: OutlineRegistry;
  private readonly moleAtlas: BakedTextureAtlas<MolePose>;
  private readonly propAtlas: BakedTextureAtlas<GardenPropKind>;

  private readonly moleGeo: THREE.PlaneGeometry;
  private readonly particleGeo: THREE.DodecahedronGeometry;
  private readonly shockGeo: THREE.RingGeometry;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private readonly clouds: THREE.Group[] = [];
  private readonly props: THREE.Mesh[] = [];
  private readonly holes: HoleEntity[] = [];
  private readonly particles: BurstParticle[] = [];
  private readonly shockRings: ShockRing[] = [];

  // 3D Hammer cursor rig
  private readonly hammerRoot = new THREE.Group();
  private readonly hammerPivot = new THREE.Group();
  private readonly hammerShadowMat: THREE.MeshBasicMaterial;
  private readonly hammerTarget = new THREE.Vector3(0, BOARD_Y, 0);
  private readonly hammerPos = new THREE.Vector3(0, BOARD_Y, 0);
  private readonly hammerVel = new THREE.Vector3();
  private hammerSwingTimer = 0;
  private readonly hammerSwingDuration = 0.24;
  private hammerStrikeMole = false;
  private hoveredHoleId: number | null = null;

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);
  private readonly intersectPoint = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  private phase: WhackAMolePhase = 'countdown';
  private elapsedRoundS = 0;
  private spawnTimerS = 0.35;
  private score = 0;
  private whackedCount = 0;
  private combo = 0;
  private cameraKick = 0;
  private lastReportedSpeed = 1;
  private disposed = false;
  private rafId = 0;
  private lastFrameMs = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: WhackSceneCallbacks) {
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
    this.scene.fog = new THREE.FogExp2(0x82cdf7, 0.008);

    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
    this.camera.position.copy(BASE_CAM_POS);
    this.camera.lookAt(BASE_CAM_LOOK);

    const rng = createSeededRng(44921);
    this.toonMap = createToonGradientMap();
    this.textures = createValleyTextures(rng);
    this.outlines = new OutlineRegistry(true);

    this.moleAtlas = bakeSvgFramesToTextures<MolePose>(
      [
        ['peek', buildMoleSvgMarkup('peek')],
        ['up', buildMoleSvgMarkup('up')],
        ['taunt', buildMoleSvgMarkup('taunt')],
        ['bonked', buildMoleSvgMarkup('bonked')],
        ['goldenUp', buildMoleSvgMarkup('goldenUp')],
        ['goldenBonked', buildMoleSvgMarkup('goldenBonked')],
      ],
      256,
    );

    this.propAtlas = bakeSvgFramesToTextures<GardenPropKind>(
      [
        ['carrot', buildGardenPropSvgMarkup('carrot')],
        ['cabbage', buildGardenPropSvgMarkup('cabbage')],
        ['sign', buildGardenPropSvgMarkup('sign')],
      ],
      200,
    );

    this.moleGeo = new THREE.PlaneGeometry(2.1, 2.1);
    this.moleGeo.translate(0, 1.0, 0);
    this.particleGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.shockGeo = new THREE.RingGeometry(0.55, 0.85, 24);

    this.hammerShadowMat = new THREE.MeshBasicMaterial({
      color: 0x120d08,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.disposableMats.push(this.hammerShadowMat);

    this.setupLighting(!isMobile);
    this.buildWorldEnvironment();
    this.buildHolesAndMoles();
    this.buildGardenProps();
    this.build3DHammerCursor();

    this.resizeObserver = new ResizeObserver(() => this.handleResize(container));
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.tick(this.lastFrameMs);
  }

  private setupLighting(enableShadows: boolean): void {
    const hemi = new THREE.HemisphereLight(0xe6f7ff, 0x5c7f33, 1.05);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5db, 2.15);
    sun.position.set(18, 30, 16);
    if (enableShadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 75;
      sun.shadow.camera.left = -16;
      sun.shadow.camera.right = 16;
      sun.shadow.camera.top = 16;
      sun.shadow.camera.bottom = -16;
    }
    this.scene.add(sun);
  }

  private makeToonMat(opts: THREE.MeshToonMaterialParameters): THREE.MeshToonMaterial {
    const mat = new THREE.MeshToonMaterial({
      gradientMap: this.toonMap,
      ...opts,
    });
    this.disposableMats.push(mat);
    return mat;
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableGeos.push(geo);
    return geo;
  }

  private buildWorldEnvironment(): void {
    // Sunny valley meadow floor
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(140, 140));
    const groundMat = this.makeToonMat({ map: this.textures.grass, color: 0xffffff });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Raised tilled-soil garden bed (holds the 3x3 mole holes)
    const bedGeo = this.trackGeo(new THREE.BoxGeometry(10.6, 0.36, 10.2));
    const soilMat = this.makeToonMat({
      map: this.textures.soil,
      bumpMap: this.textures.bumpSoil,
      bumpScale: 0.08,
    });
    const bed = new THREE.Mesh(bedGeo, soilMat);
    bed.position.set(0, 0.1, 0);
    bed.receiveShadow = true;
    this.outlines.addOutline(bed, 1.015);
    this.scene.add(bed);

    // Wooden garden box frame beams
    const plankMat = this.makeToonMat({ map: this.textures.logs });
    const beamHGeo = this.trackGeo(new THREE.BoxGeometry(11.1, 0.44, 0.45));
    const beamVGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 0.44, 10.2));

    for (const zPos of [-5.2, 5.2]) {
      const beam = new THREE.Mesh(beamHGeo, plankMat);
      beam.position.set(0, 0.22, zPos);
      beam.castShadow = true;
      beam.receiveShadow = true;
      this.outlines.addOutline(beam, 1.025);
      this.scene.add(beam);
    }
    for (const xPos of [-5.4, 5.4]) {
      const beam = new THREE.Mesh(beamVGeo, plankMat);
      beam.position.set(xPos, 0.22, 0);
      beam.castShadow = true;
      beam.receiveShadow = true;
      this.outlines.addOutline(beam, 1.025);
      this.scene.add(beam);
    }

    // Back wooden farm fence
    const postMat = this.makeToonMat({ map: this.textures.logs });
    const railMat = this.makeToonMat({ map: this.textures.woodPlanks });
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 1.35, 0.32));
    const railGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 0.16, 0.14));

    for (let x = -9.6; x <= 9.6; x += 3.2) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, 0.66, -8.5);
      post.castShadow = true;
      this.outlines.addOutline(post, 1.04);
      this.scene.add(post);

      if (x < 9.5) {
        for (const ry of [0.48, 0.96]) {
          const rail = new THREE.Mesh(railGeo, railMat);
          rail.position.set(x + 1.6, ry, -8.5);
          this.outlines.addOutline(rail, 1.03);
          this.scene.add(rail);
        }
      }
    }

    // Background red barn & trees framing the garden
    this.buildBackgroundBarn(10.8, -16.5);
    const trees: Array<[number, number, number, 'pine' | 'oak']> = [
      [-12.5, -14, 1.1, 'pine'],
      [-9.5, -9, 0.95, 'oak'],
      [-14.2, -5, 1.05, 'pine'],
      [11.2, -9.5, 1.0, 'oak'],
      [14.2, -13, 1.15, 'pine'],
      [-3.4, -19, 1.25, 'pine'],
      [3.6, -20, 1.1, 'oak'],
    ];
    for (const [tx, tz, sc, kind] of trees) {
      this.buildTree(tx, tz, sc, kind);
    }

    // Rolling valley hills
    const hillGeo = this.trackGeo(new THREE.SphereGeometry(14, 14, 9));
    const hillMat = this.makeToonMat({ color: 0x5ca032 });
    for (const [hx, hy, hz, sx, sy, sz] of [
      [-20, -6.5, -30, 1.6, 0.72, 1.2],
      [1, -7.2, -35, 2.0, 0.8, 1.2],
      [22, -6.5, -29, 1.5, 0.68, 1.1],
    ] as Array<[number, number, number, number, number, number]>) {
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(hx, hy, hz);
      hill.scale.set(sx, sy, sz);
      this.scene.add(hill);
    }

    // Drifting low-poly clouds
    const cloudMat = this.makeToonMat({ color: 0xffffff });
    const puffGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.3, 0));
    for (let i = 0; i < 5; i++) {
      const grp = new THREE.Group();
      for (const [ox, oy, oz, sc] of [
        [-1.1, 0, 0, 0.78],
        [0, 0.3, 0, 1.1],
        [1.2, -0.05, 0, 0.82],
      ] as Array<[number, number, number, number]>) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(sc);
        grp.add(puff);
      }
      grp.position.set(-22 + i * 11, 11 + (i % 2) * 1.6, -24 - (i % 2) * 6);
      this.scene.add(grp);
      this.clouds.push(grp);
    }
  }

  private buildBackgroundBarn(x: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = -0.38;

    const wallMat = this.makeToonMat({ map: this.textures.barnRed });
    const roofMat = this.makeToonMat({ map: this.textures.brownShingles });

    const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(5.6, 3.6, 4.6)), wallMat);
    body.position.y = 1.8;
    this.outlines.addOutline(body, 1.02);
    grp.add(body);

    const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.2, 2.4, 4)), roofMat);
    roof.position.y = 4.7;
    roof.rotation.y = Math.PI / 4;
    this.outlines.addOutline(roof, 1.02);
    grp.add(roof);

    this.scene.add(grp);
  }

  private buildTree(x: number, z: number, scale: number, kind: 'pine' | 'oak'): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.scale.setScalar(scale);

    const trunkMat = this.makeToonMat({ map: this.textures.logs });
    const trunk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.26, 0.38, 2.1, 7)), trunkMat);
    trunk.position.y = 1.05;
    trunk.castShadow = true;
    this.outlines.addOutline(trunk, 1.05);
    grp.add(trunk);

    if (kind === 'pine') {
      const leafMat = this.makeToonMat({ color: 0x2e7535 });
      for (const [y, r, h] of [
        [2.4, 1.55, 2.1],
        [3.6, 1.2, 1.8],
        [4.6, 0.85, 1.4],
      ] as Array<[number, number, number]>) {
        const cone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(r, h, 7)), leafMat);
        cone.position.y = y;
        cone.castShadow = true;
        this.outlines.addOutline(cone, 1.04);
        grp.add(cone);
      }
    } else {
      const leafMat = this.makeToonMat({ map: this.textures.leafOak });
      const crown = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(1.65, 1)), leafMat);
      crown.position.y = 3.1;
      crown.castShadow = true;
      this.outlines.addOutline(crown, 1.04);
      grp.add(crown);
    }

    this.scene.add(grp);
  }

  private buildHolesAndMoles(): void {
    const coords = createMoleHoleCoords();
    const holePitGeo = this.trackGeo(new THREE.CircleGeometry(0.88, 20));
    const rimGeo = this.trackGeo(new THREE.TorusGeometry(0.92, 0.19, 8, 18));
    const hoverGeo = this.trackGeo(new THREE.RingGeometry(1.02, 1.18, 24));
    const pitMat = new THREE.MeshBasicMaterial({ color: 0x1d110a });
    this.disposableMats.push(pitMat);

    for (const coord of coords) {
      // Dark pit inside the dirt mound
      const pit = new THREE.Mesh(holePitGeo, pitMat);
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(coord.x, HOLE_SURFACE_Y, coord.z);
      this.scene.add(pit);

      // 3D cel-shaded dirt mound rim
      const rimMat = this.makeToonMat({
        color: 0x8d5734,
        map: this.textures.soil,
      });
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(coord.x, HOLE_SURFACE_Y + 0.04, coord.z);
      rim.scale.set(1, 1, 0.72);
      rim.castShadow = true;
      rim.receiveShadow = true;
      this.outlines.addOutline(rim, 1.05);
      this.scene.add(rim);

      // Subtle hover ring under cursor target
      const hoverRingMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      this.disposableMats.push(hoverRingMat);
      const hoverRing = new THREE.Mesh(hoverGeo, hoverRingMat);
      hoverRing.rotation.x = -Math.PI / 2;
      hoverRing.position.set(coord.x, HOLE_SURFACE_Y + 0.08, coord.z);
      this.scene.add(hoverRing);

      // 2.5D sticker mole plane emerging from the hole
      const moleMat = new THREE.MeshBasicMaterial({
        map: this.moleAtlas.textures.up,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(moleMat);

      const moleSprite = new THREE.Mesh(this.moleGeo, moleMat);
      moleSprite.position.set(coord.x, HOLE_SURFACE_Y - 0.16, coord.z);
      moleSprite.visible = false;
      moleSprite.userData.holeId = coord.id;
      this.scene.add(moleSprite);

      this.holes.push({
        coord,
        rimMat,
        hoverRing,
        hoverRingMat,
        moleSprite,
        moleMat,
        state: 'hidden',
        kind: 'normal',
        stateTimer: 0,
        stayDuration: 1.2,
        animTime: 0,
        riseProgress: 0,
      });
    }
  }

  private buildGardenProps(): void {
    const propGeo = this.trackGeo(new THREE.PlaneGeometry(1.55, 1.55));
    propGeo.translate(0, 0.72, 0);

    const placements: Array<{ kind: GardenPropKind; x: number; z: number; scale: number }> = [
      { kind: 'sign', x: -6.7, z: -4.2, scale: 1.25 },
      { kind: 'carrot', x: -6.4, z: 1.5, scale: 0.95 },
      { kind: 'cabbage', x: -6.6, z: 4.3, scale: 1.05 },
      { kind: 'cabbage', x: 6.5, z: -3.8, scale: 1.05 },
      { kind: 'carrot', x: 6.6, z: 0.2, scale: 1.0 },
      { kind: 'carrot', x: 6.3, z: 3.9, scale: 0.92 },
    ];

    for (const item of placements) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.propAtlas.textures[item.kind],
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(mat);

      const mesh = new THREE.Mesh(propGeo, mat);
      mesh.position.set(item.x, 0.04, item.z);
      mesh.scale.setScalar(item.scale);
      mesh.quaternion.copy(this.camera.quaternion);
      this.scene.add(mesh);
      this.props.push(mesh);
    }
  }

  /**
   * Builds the chunky 3D cel-shaded wooden mallet that acts as the player's cursor.
   */
  private build3DHammerCursor(): void {
    const handleMat = this.makeToonMat({ map: this.textures.woodPlanks, color: 0xf4cf97 });
    const gripMat = this.makeToonMat({ color: 0x3b6cb7 });
    const headMat = this.makeToonMat({ map: this.textures.logs, color: 0xd98a47 });
    const capMat = this.makeToonMat({ color: 0xd93829 });
    const bandMat = this.makeToonMat({ color: 0x626b7a });

    // Ground target shadow directly under the strike point
    const shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.62, 18));
    const shadow = new THREE.Mesh(shadowGeo, this.hammerShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.06, 0);
    this.hammerRoot.add(shadow);

    // Pivot sits back & slightly right so the mallet head hovers over (0, y, 0)
    this.hammerPivot.position.set(0.38, 1.55, 1.65);
    this.hammerPivot.rotation.y = 0.22;
    this.hammerPivot.rotation.x = 0.42;
    this.hammerRoot.add(this.hammerPivot);

    // Handle extending forward along local -Z from pivot to mallet head
    const handleLen = 1.65;
    const handleGeo = this.trackGeo(new THREE.CylinderGeometry(0.085, 0.11, handleLen, 10));
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, -handleLen / 2);
    handle.castShadow = true;
    this.outlines.addOutline(handle, 1.07);
    this.hammerPivot.add(handle);

    // Blue grip sleeve near player's hand
    const gripGeo = this.trackGeo(new THREE.CylinderGeometry(0.115, 0.125, 0.56, 10));
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0, 0, -0.26);
    this.outlines.addOutline(grip, 1.07);
    this.hammerPivot.add(grip);

    // Mallet head assembly at the tip (-handleLen)
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0, -handleLen);
    this.hammerPivot.add(headGroup);

    // Main barrel (oriented sideways along local X)
    const barrelGeo = this.trackGeo(new THREE.CylinderGeometry(0.46, 0.46, 1.18, 14));
    const barrel = new THREE.Mesh(barrelGeo, headMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.castShadow = true;
    this.outlines.addOutline(barrel, 1.055);
    headGroup.add(barrel);

    // Red impact end-caps
    const capGeo = this.trackGeo(new THREE.CylinderGeometry(0.485, 0.485, 0.14, 14));
    for (const sideX of [-0.55, 0.55]) {
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sideX;
      cap.castShadow = true;
      this.outlines.addOutline(cap, 1.055);
      headGroup.add(cap);
    }

    // Iron center collar band
    const bandGeo = this.trackGeo(new THREE.CylinderGeometry(0.48, 0.48, 0.24, 14));
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.rotation.z = Math.PI / 2;
    this.outlines.addOutline(band, 1.055);
    headGroup.add(band);

    this.hammerRoot.position.set(0, BOARD_Y, 0);
    this.scene.add(this.hammerRoot);
  }

  setPhase(phase: WhackAMolePhase): void {
    this.phase = phase;
    this.hammerRoot.visible = phase === 'playing' || phase === 'countdown';
  }

  reset(): void {
    for (const h of this.holes) {
      h.state = 'hidden';
      h.stateTimer = 0;
      h.animTime = 0;
      h.riseProgress = 0;
      h.moleSprite.visible = false;
      h.moleSprite.scale.set(1, 1, 1);
      h.hoverRingMat.opacity = 0;
    }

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

    this.elapsedRoundS = 0;
    this.spawnTimerS = 0.28;
    this.score = 0;
    this.whackedCount = 0;
    this.combo = 0;
    this.cameraKick = 0;
    this.hammerSwingTimer = 0;
    this.lastReportedSpeed = 1;
    this.callbacks.onScoreChange(0, 0, 0);
    this.callbacks.onDifficultyChange?.(1);
  }

  private ndcToBoardPoint(ndcX: number, ndcY: number): THREE.Vector3 | null {
    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.boardPlane, this.intersectPoint);
    if (!hit) return null;
    hit.x = Math.max(-5.2, Math.min(5.2, hit.x));
    hit.z = Math.max(-4.9, Math.min(4.9, hit.z));
    return hit;
  }

  /**
   * Moves the 3D hammer cursor to follow the pointer over the garden bed.
   */
  setCursorNdc(ndcX: number, ndcY: number): void {
    const pt = this.ndcToBoardPoint(ndcX, ndcY);
    if (!pt) return;
    this.hammerTarget.copy(pt);

    // Highlight nearest hole ring for crisp hover feedback
    let bestId: number | null = null;
    let bestDistSq = 1.45 * 1.45;
    for (const h of this.holes) {
      const dx = pt.x - h.coord.x;
      const dz = pt.z - h.coord.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestId = h.coord.id;
      }
    }
    this.hoveredHoleId = bestId;
  }

  /**
   * Swings the 3D hammer at the given NDC coordinates and checks if a mole's head was struck.
   */
  whackAtNdc(ndcX: number, ndcY: number): WhackResult {
    const pt = this.ndcToBoardPoint(ndcX, ndcY);
    if (pt) {
      this.hammerTarget.copy(pt);
      this.hammerPos.copy(pt);
    }

    // 1. Direct raycast against active hittable 2.5D mole sprites
    const hittable = this.holes.filter(
      (h) =>
        (h.state === 'up' ||
          ((h.state === 'rising' || h.state === 'hiding') && h.riseProgress >= 0.3)),
    );

    let hitHole: HoleEntity | null = null;
    if (hittable.length > 0) {
      this.ndcVec.set(ndcX, ndcY);
      this.raycaster.setFromCamera(this.ndcVec, this.camera);
      const hits = this.raycaster.intersectObjects(
        hittable.map((h) => h.moleSprite),
        false,
      );
      if (hits.length > 0) {
        const holeId = Number(hits[0].object.userData.holeId);
        hitHole = hittable.find((h) => h.coord.id === holeId) ?? null;
      }

      // 2. Generous mallet-head radius check on the board plane so whacking over a mole head feels responsive
      if (!hitHole && pt) {
        let bestDistSq = 1.25 * 1.25;
        for (const h of hittable) {
          const dx = pt.x - h.coord.x;
          const dz = pt.z - h.coord.z;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            hitHole = h;
          }
        }
      }
    }

    this.hammerSwingTimer = this.hammerSwingDuration;

    if (hitHole) {
      this.hammerStrikeMole = true;
      // Snap hammer right over the struck mole
      this.hammerTarget.set(hitHole.coord.x, BOARD_Y, hitHole.coord.z);
      this.hammerPos.set(hitHole.coord.x, BOARD_Y, hitHole.coord.z);

      const isGolden = hitHole.kind === 'golden';
      const points = getMoleHitPoints(hitHole.kind);

      hitHole.state = 'bonked';
      hitHole.stateTimer = 0.42;
      hitHole.moleMat.map = isGolden
        ? this.moleAtlas.textures.goldenBonked
        : this.moleAtlas.textures.bonked;
      hitHole.moleMat.needsUpdate = true;
      hitHole.moleSprite.scale.set(1.26, 0.62, 1);

      this.score += points;
      this.whackedCount += 1;
      this.combo += 1;
      this.cameraKick = isGolden ? 1.25 : 0.9;
      this.callbacks.onScoreChange(this.score, this.whackedCount, this.combo);

      const impactOrigin = new THREE.Vector3(
        hitHole.coord.x,
        HOLE_SURFACE_Y + 1.15,
        hitHole.coord.z,
      );
      this.spawnImpactBurst(impactOrigin, isGolden);
      this.spawnShockRing(hitHole.coord.x, hitHole.coord.z, isGolden ? 0xffe047 : 0xffffff);

      this.projVec.copy(impactOrigin).project(this.camera);
      const screenX = (this.projVec.x * 0.5 + 0.5) * 100;
      const screenY = (-this.projVec.y * 0.5 + 0.5) * 100;

      return {
        hit: true,
        isGolden,
        points,
        combo: this.combo,
        screenX,
        screenY,
      };
    }

    // Missed strike: thud on soil, reset combo
    this.hammerStrikeMole = false;
    this.combo = 0;
    this.cameraKick = 0.35;
    this.callbacks.onScoreChange(this.score, this.whackedCount, 0);

    const missOrigin = new THREE.Vector3(this.hammerPos.x, HOLE_SURFACE_Y + 0.12, this.hammerPos.z);
    this.spawnDirtPuff(missOrigin);
    this.spawnShockRing(this.hammerPos.x, this.hammerPos.z, 0xc79563);

    this.projVec.copy(missOrigin).project(this.camera);
    const screenX = (this.projVec.x * 0.5 + 0.5) * 100;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * 100;

    return {
      hit: false,
      isGolden: false,
      points: 0,
      combo: 0,
      screenX,
      screenY,
    };
  }

  private spawnMole(): void {
    const diff = getWhackDifficultyAt(this.elapsedRoundS);
    const activeCount = this.holes.filter((h) => h.state !== 'hidden').length;
    if (activeCount >= diff.maxActiveMoles) return;

    const freeHoles = this.holes.filter((h) => h.state === 'hidden');
    if (freeHoles.length === 0) return;

    const chosen = freeHoles[Math.floor(Math.random() * freeHoles.length)];
    const isGolden = Math.random() < diff.goldenChance;

    chosen.kind = isGolden ? 'golden' : 'normal';
    chosen.state = 'rising';
    chosen.stateTimer = 0.16 / diff.speedMultiplier;
    chosen.stayDuration = diff.stayDurationS * (0.88 + Math.random() * 0.24);
    chosen.animTime = 0;
    chosen.riseProgress = 0.08;

    chosen.moleMat.map = this.moleAtlas.textures.peek;
    chosen.moleMat.needsUpdate = true;
    chosen.moleSprite.visible = true;
    chosen.moleSprite.scale.set(0.95, 0.22, 1);

    this.callbacks.onMolePop?.();
  }

  private spawnImpactBurst(origin: THREE.Vector3, isGolden: boolean): void {
    const count = isGolden ? 14 : 9;
    for (let i = 0; i < count; i++) {
      const color = isGolden
        ? i % 2 === 0
          ? 0xffe047
          : 0xffa822
        : i % 3 === 0
          ? 0xffe066
          : i % 3 === 1
            ? 0xffffff
            : 0x8d5734;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      mesh.scale.setScalar(0.75 + Math.random() * 0.65);
      this.scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 2.4 + Math.random() * 2.8;
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          2.6 + Math.random() * 2.4,
          Math.sin(angle) * speed,
        ),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 14,
        ),
        life: 0,
        maxLife: 0.45 + Math.random() * 0.22,
      });
    }
  }

  private spawnDirtPuff(origin: THREE.Vector3): void {
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x8d5734 : 0x6b3e22,
        transparent: true,
        opacity: 0.9,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.copy(origin);
      mesh.scale.setScalar(0.65 + Math.random() * 0.4);
      this.scene.add(mesh);

      const angle = (i / 5) * Math.PI * 2 + Math.random() * 0.5;
      this.particles.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          Math.cos(angle) * 1.9,
          1.4 + Math.random() * 1.3,
          Math.sin(angle) * 1.9,
        ),
        rotSpeed: new THREE.Vector3(6, 6, 6),
        life: 0,
        maxLife: 0.34,
      });
    }
  }

  private spawnShockRing(x: number, z: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.shockGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, HOLE_SURFACE_Y + 0.1, z);
    this.scene.add(mesh);
    this.shockRings.push({ mesh, mat, life: 0, maxLife: 0.28 });
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    // Gentle cloud drift
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.5;
      if (cloud.position.x > 28) cloud.position.x = -28;
    }

    // Billboard 2.5D garden props toward camera
    for (const prop of this.props) {
      prop.quaternion.copy(this.camera.quaternion);
    }

    // Camera impact kick spring-back
    if (this.cameraKick > 0) {
      this.cameraKick = Math.max(0, this.cameraKick - dt * 7.5);
    }
    this.camera.position.set(
      BASE_CAM_POS.x,
      BASE_CAM_POS.y - this.cameraKick * 0.08,
      BASE_CAM_POS.z + this.cameraKick * 0.05,
    );
    this.camera.lookAt(
      BASE_CAM_LOOK.x,
      BASE_CAM_LOOK.y - this.cameraKick * 0.1,
      BASE_CAM_LOOK.z,
    );

    this.updateHammer(dt);

    if (this.phase === 'playing') {
      this.elapsedRoundS += dt;
      const diff = getWhackDifficultyAt(this.elapsedRoundS);
      if (Math.abs(diff.speedMultiplier - this.lastReportedSpeed) >= 0.05) {
        this.lastReportedSpeed = diff.speedMultiplier;
        this.callbacks.onDifficultyChange?.(diff.speedMultiplier);
      }

      this.spawnTimerS -= dt;
      if (this.spawnTimerS <= 0) {
        this.spawnMole();
        this.spawnTimerS = diff.spawnIntervalS * (0.85 + Math.random() * 0.3);
      }

      this.updateHoles(dt, diff.speedMultiplier);
    } else if (this.phase === 'finished') {
      // Smoothly retract any active moles at round end
      this.updateHoles(dt, 1.5);
    }

    this.updateParticles(dt);
    this.updateShockRings(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private updateHammer(dt: number): void {
    const lerpAlpha = 1 - Math.exp(-26 * dt);
    const prevX = this.hammerPos.x;
    const prevZ = this.hammerPos.z;
    this.hammerPos.lerp(this.hammerTarget, lerpAlpha);
    this.hammerVel.set(
      (this.hammerPos.x - prevX) / dt,
      0,
      (this.hammerPos.z - prevZ) / dt,
    );
    this.hammerRoot.position.set(this.hammerPos.x, BOARD_Y, this.hammerPos.z);

    let pitch = 0.42;
    let shadowScale = 1.0;

    if (this.hammerSwingTimer > 0) {
      this.hammerSwingTimer = Math.max(0, this.hammerSwingTimer - dt);
      const u = 1 - this.hammerSwingTimer / this.hammerSwingDuration;
      const strikePitch = this.hammerStrikeMole ? -0.34 : -0.54;

      if (u < 0.3) {
        // Snappy downward smash
        const t = u / 0.3;
        pitch = 0.42 + (strikePitch - 0.42) * (t * t);
      } else if (u < 0.5) {
        // Brief impact hold
        pitch = strikePitch;
      } else {
        // Springy rebound back to poised stance
        const t = (u - 0.5) / 0.5;
        const easeOut = 1 - Math.pow(1 - t, 2);
        pitch = strikePitch + (0.42 - strikePitch) * easeOut;
      }
      shadowScale = 1.0 - Math.sin(Math.min(1, u) * Math.PI) * 0.25;
    }

    // Subtle velocity banking when sweeping the hammer across the bed
    const bankZ = Math.max(-0.24, Math.min(0.24, -this.hammerVel.x * 0.015));
    this.hammerPivot.rotation.x = pitch;
    this.hammerPivot.rotation.z = bankZ;
    this.hammerShadowMat.opacity = 0.36 * (1.2 - shadowScale * 0.2);

    // Update hover ring opacity on the 9 holes
    for (const h of this.holes) {
      const targetOpacity =
        this.phase === 'playing' && this.hoveredHoleId === h.coord.id ? 0.85 : 0;
      h.hoverRingMat.opacity += (targetOpacity - h.hoverRingMat.opacity) * Math.min(1, dt * 16);
    }
  }

  private updateHoles(dt: number, speedMultiplier: number): void {
    for (const h of this.holes) {
      if (h.state === 'hidden') continue;

      h.animTime += dt * speedMultiplier;
      h.moleSprite.quaternion.copy(this.camera.quaternion);

      if (h.state === 'rising') {
        const riseDuration = 0.16 / speedMultiplier;
        h.stateTimer -= dt;
        const progress = Math.min(1, 1 - h.stateTimer / riseDuration);
        h.riseProgress = progress;

        // Slight bouncy pop overshoot
        const scaleY = 0.22 + progress * 0.86;
        const scaleX = 1.06 - progress * 0.06;
        h.moleSprite.scale.set(scaleX, scaleY, 1);

        const targetMap =
          progress > 0.55
            ? h.kind === 'golden'
              ? this.moleAtlas.textures.goldenUp
              : this.moleAtlas.textures.up
            : this.moleAtlas.textures.peek;
        if (h.moleMat.map !== targetMap) {
          h.moleMat.map = targetMap;
          h.moleMat.needsUpdate = true;
        }

        if (h.stateTimer <= 0) {
          h.state = 'up';
          h.stateTimer = h.stayDuration;
          h.riseProgress = 1;
          h.moleSprite.scale.set(1, 1, 1);
        }
      } else if (h.state === 'up') {
        h.stateTimer -= dt;
        const bob = 1 + Math.sin(h.animTime * 11) * 0.04;
        h.moleSprite.scale.set(2 - bob, bob, 1);

        if (h.kind === 'normal') {
          const frame = Math.floor(h.animTime * 5) % 2 === 0 ? 'up' : 'taunt';
          const tex = this.moleAtlas.textures[frame];
          if (h.moleMat.map !== tex) {
            h.moleMat.map = tex;
            h.moleMat.needsUpdate = true;
          }
        } else if (h.moleMat.map !== this.moleAtlas.textures.goldenUp) {
          h.moleMat.map = this.moleAtlas.textures.goldenUp;
          h.moleMat.needsUpdate = true;
        }

        if (h.stateTimer <= 0 || this.phase === 'finished') {
          h.state = 'hiding';
          h.stateTimer = 0.14 / speedMultiplier;
        }
      } else if (h.state === 'hiding') {
        const hideDuration = 0.14 / speedMultiplier;
        h.stateTimer -= dt;
        const progress = Math.max(0, h.stateTimer / hideDuration);
        h.riseProgress = progress;
        h.moleSprite.scale.set(1, Math.max(0.08, progress), 1);

        if (progress < 0.45 && h.moleMat.map !== this.moleAtlas.textures.peek) {
          h.moleMat.map = this.moleAtlas.textures.peek;
          h.moleMat.needsUpdate = true;
        }

        if (h.stateTimer <= 0) {
          h.state = 'hidden';
          h.moleSprite.visible = false;
        }
      } else if (h.state === 'bonked') {
        h.stateTimer -= dt;
        const u = Math.max(0, h.stateTimer / 0.42);
        // Squashed at impact, then sinks into the dirt hole
        const sinkY = u > 0.55 ? 0.62 : Math.max(0.1, (u / 0.55) * 0.62);
        const widenX = 1.26 - (1 - u) * 0.24;
        h.moleSprite.scale.set(widenX, sinkY, 1);

        if (h.stateTimer <= 0) {
          h.state = 'hidden';
          h.moleSprite.visible = false;
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 11.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      p.mat.opacity = 1 - p.life / p.maxLife;
    }
  }

  private updateShockRings(dt: number): void {
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const p = r.life / r.maxLife;
      const scale = 0.7 + p * 1.45;
      r.mesh.scale.set(scale, scale, 1);
      r.mat.opacity = (1 - p) * 0.85;
    }
  }

  private handleResize(container: HTMLElement): void {
    if (this.disposed) return;
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    if (this.disposed) return;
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

    for (const geo of this.disposableGeos) {
      geo.dispose();
    }
    this.moleGeo.dispose();
    this.particleGeo.dispose();
    this.shockGeo.dispose();

    for (const mat of this.disposableMats) {
      mat.dispose();
    }

    this.toonMap.dispose();
    this.textures.disposeAll();
    this.outlines.dispose();
    this.moleAtlas.dispose();
    this.propAtlas.dispose();

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
