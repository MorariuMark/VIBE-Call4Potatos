import * as THREE from 'three';
import { createValleyTextures, type ValleyTextures } from '../../scene/pixelTextures.js';
import {
  OutlineRegistry,
  createSeededRng,
  createToonGradientMap,
} from '../../scene/toonAndOutlines.js';
import {
  createInitialPumpkins,
  getDifficultyAt,
  type PumpkinSlot,
} from './crowShooterLogic.js';
import {
  bakeSvgFramesToTextures,
  buildCrowSvgMarkup,
  buildPumpkinSvgMarkup,
  type BakedTextureAtlas,
  type CrowPose,
  type PumpkinPose,
} from './crowShooterSvgs.js';

export type CrowShooterPhase = 'countdown' | 'playing' | 'finished';

export interface ShootResult {
  hit: boolean;
  rescuedPumpkin: boolean;
  screenX?: number;
  screenY?: number;
}

export interface CrowSceneCallbacks {
  onScoreChange: (score: number, rescuedCount: number) => void;
  onPumpkinsLeftChange: (pumpkinsLeft: number) => void;
  onPumpkinStolen: () => void;
}

type CrowBehaviorState = 'swoop' | 'grabbing' | 'escape' | 'patrol' | 'dying';

interface CrowEntity {
  id: number;
  group: THREE.Group;
  sprite: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  state: CrowBehaviorState;
  targetPumpkinId: number | null;
  patrolAnchor: THREE.Vector3;
  patrolPhase: number;
  baseSpeed: number;
  flapPhase: number;
  facingSign: number;
  escapeTarget: THREE.Vector3;
  grabTimer: number;
  deathTimer: number;
}

interface PumpkinEntity {
  slot: PumpkinSlot;
  group: THREE.Group;
  sprite: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  fallVelY: number;
  landBounceTimer: number;
}

interface FeatherParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
  maxLife: number;
}

const BASE_CAM_POS = new THREE.Vector3(0, 3.1, 4.4);
const BASE_CAM_LOOK = new THREE.Vector3(0, 1.5, -12);

export class CrowShooterScene {
  private readonly container: HTMLElement;
  private readonly callbacks: CrowSceneCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly toonMap: THREE.DataTexture;
  private readonly textures: ValleyTextures;
  private readonly outlines: OutlineRegistry;
  private readonly crowAtlas: BakedTextureAtlas<CrowPose>;
  private readonly pumpkinAtlas: BakedTextureAtlas<PumpkinPose>;

  private readonly crowGeo: THREE.PlaneGeometry;
  private readonly pumpkinGeo: THREE.PlaneGeometry;
  private readonly shadowGeo: THREE.CircleGeometry;
  private readonly featherGeo: THREE.PlaneGeometry;

  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly disposableMats: THREE.Material[] = [];

  private readonly clouds: THREE.Group[] = [];
  private readonly pumpkins: PumpkinEntity[] = [];
  private readonly crows: CrowEntity[] = [];
  private readonly feathers: FeatherParticle[] = [];

  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcVec = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();

  private phase: CrowShooterPhase = 'countdown';
  private elapsedRoundS = 0;
  private animTimeS = 0;
  private spawnTimerS = 0.25;
  private nextCrowId = 1;
  private score = 0;
  private rescuedCount = 0;
  private cameraKick = 0;
  private disposed = false;
  private rafId = 0;
  private lastFrameMs = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: CrowSceneCallbacks) {
    this.container = container;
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
    this.scene.background = new THREE.Color(0x7ec8f5);
    this.scene.fog = new THREE.FogExp2(0x7ec8f5, 0.0085);

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 140);
    this.camera.position.copy(BASE_CAM_POS);
    this.camera.lookAt(BASE_CAM_LOOK);

    const rng = createSeededRng(77412);
    this.toonMap = createToonGradientMap();
    this.textures = createValleyTextures(rng);
    this.outlines = new OutlineRegistry(true);

    // Pre-bake 2.5D white-sticker SVG frames once for all crows & pumpkins
    this.crowAtlas = bakeSvgFramesToTextures<CrowPose>(
      [
        ['flapUp', buildCrowSvgMarkup('flapUp')],
        ['flapMid', buildCrowSvgMarkup('flapMid')],
        ['flapDown', buildCrowSvgMarkup('flapDown')],
        ['swoop', buildCrowSvgMarkup('swoop')],
        ['carryUp', buildCrowSvgMarkup('carryUp')],
        ['carryDown', buildCrowSvgMarkup('carryDown')],
        ['hit', buildCrowSvgMarkup('hit')],
      ],
      256,
    );

    this.pumpkinAtlas = bakeSvgFramesToTextures<PumpkinPose>(
      [
        ['idleA', buildPumpkinSvgMarkup('idleA')],
        ['idleB', buildPumpkinSvgMarkup('idleB')],
        ['carried', buildPumpkinSvgMarkup('carried')],
        ['landed', buildPumpkinSvgMarkup('landed')],
      ],
      220,
    );

    this.crowGeo = new THREE.PlaneGeometry(2.35, 2.15);
    this.pumpkinGeo = new THREE.PlaneGeometry(1.55, 1.55);
    this.pumpkinGeo.translate(0, 0.7, 0);
    this.shadowGeo = new THREE.CircleGeometry(0.65, 16);
    this.featherGeo = new THREE.PlaneGeometry(0.24, 0.11);

    this.setupLighting(!isMobile);
    this.buildWorldEnvironment();
    this.spawnInitialPumpkins();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastFrameMs = performance.now();
    this.tick(this.lastFrameMs);
  }

  private setupLighting(enableShadows: boolean): void {
    const hemi = new THREE.HemisphereLight(0xdff4ff, 0x5c8036, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5db, 2.2);
    sun.position.set(22, 34, 18);
    if (enableShadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 85;
      sun.shadow.camera.left = -22;
      sun.shadow.camera.right = 22;
      sun.shadow.camera.top = 22;
      sun.shadow.camera.bottom = -22;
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
    // Rolling sunny meadow ground
    const groundGeo = this.trackGeo(new THREE.PlaneGeometry(140, 140));
    const groundMat = this.makeToonMat({ map: this.textures.grass, color: 0xffffff });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Central raised tilled-soil pumpkin patch
    const patchGeo = this.trackGeo(new THREE.BoxGeometry(17.5, 0.24, 12.5));
    const soilMat = this.makeToonMat({
      map: this.textures.soil,
      bumpMap: this.textures.bumpSoil,
      bumpScale: 0.08,
    });
    const patch = new THREE.Mesh(patchGeo, soilMat);
    patch.position.set(0, 0.08, -11.2);
    patch.receiveShadow = true;
    this.outlines.addOutline(patch, 1.015);
    this.scene.add(patch);

    // 3D Soil furrow rows across the patch
    const ridgeGeo = this.trackGeo(new THREE.BoxGeometry(16.6, 0.14, 0.65));
    for (let z = -15.6; z <= -6.8; z += 2.2) {
      const ridge = new THREE.Mesh(ridgeGeo, soilMat);
      ridge.position.set(0, 0.22, z);
      ridge.receiveShadow = true;
      this.scene.add(ridge);
    }

    // Wooden fence framing the pumpkin field
    const postMat = this.makeToonMat({ map: this.textures.logs });
    const railMat = this.makeToonMat({ map: this.textures.woodPlanks });
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.32, 1.35, 0.32));
    const railHGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 0.16, 0.14));
    const railZGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.16, 3.2));

    // Back fence line
    for (let x = -9.6; x <= 9.6; x += 3.2) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x, 0.66, -18.2);
      post.castShadow = true;
      this.outlines.addOutline(post, 1.04);
      this.scene.add(post);

      if (x < 9.5) {
        for (const ry of [0.48, 0.95]) {
          const rail = new THREE.Mesh(railHGeo, railMat);
          rail.position.set(x + 1.6, ry, -18.2);
          this.outlines.addOutline(rail, 1.03);
          this.scene.add(rail);
        }
      }
    }

    // Left and right flanking fence lines
    for (const sideX of [-9.6, 9.6]) {
      for (let z = -15.0; z <= -5.4; z += 3.2) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(sideX, 0.66, z);
        post.castShadow = true;
        this.outlines.addOutline(post, 1.04);
        this.scene.add(post);

        for (const ry of [0.48, 0.95]) {
          const rail = new THREE.Mesh(railZGeo, railMat);
          rail.position.set(sideX, ry, z - 1.6);
          this.outlines.addOutline(rail, 1.03);
          this.scene.add(rail);
        }
      }
    }

    // Scarecrow landmark at the back-left edge of the patch
    this.buildScarecrow(-7.2, -16.6);

    // Scenic Red Barn on the distant right hill
    this.buildBackgroundBarn(13.5, -26.5);

    // Stylized cel-shaded Pine & Oak trees framing the horizon
    const treePositions: Array<[number, number, number, 'pine' | 'oak']> = [
      [-15.5, -22, 1.15, 'pine'],
      [-12.2, -14, 1.0, 'oak'],
      [-13.8, -7, 0.92, 'pine'],
      [-10.2, -26, 1.25, 'pine'],
      [12.5, -12, 1.05, 'oak'],
      [14.8, -19, 1.2, 'pine'],
      [3.5, -29, 1.15, 'oak'],
      [-3.8, -30, 1.3, 'pine'],
    ];
    for (const [tx, tz, sc, kind] of treePositions) {
      this.buildTree(tx, tz, sc, kind);
    }

    // Distant rolling green valley hills
    const hillGeo = this.trackGeo(new THREE.SphereGeometry(16, 16, 10));
    const hillMat = this.makeToonMat({ color: 0x5ca032 });
    for (const [hx, hy, hz, sx, sy, sz] of [
      [-24, -7, -42, 1.7, 0.75, 1.2],
      [2, -8, -48, 2.2, 0.85, 1.3],
      [26, -7, -40, 1.6, 0.7, 1.1],
    ] as Array<[number, number, number, number, number, number]>) {
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(hx, hy, hz);
      hill.scale.set(sx, sy, sz);
      this.scene.add(hill);
    }

    // Low-poly drifting clouds
    const cloudMat = this.makeToonMat({ color: 0xffffff });
    const puffGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.5, 0));
    for (let i = 0; i < 6; i++) {
      const grp = new THREE.Group();
      for (const [ox, oy, oz, sc] of [
        [-1.3, 0, 0, 0.8],
        [0, 0.35, 0, 1.15],
        [1.4, -0.05, 0, 0.85],
      ] as Array<[number, number, number, number]>) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(sc);
        grp.add(puff);
      }
      grp.position.set(-28 + i * 11, 13.5 + (i % 3) * 1.8, -32 - (i % 2) * 8);
      this.scene.add(grp);
      this.clouds.push(grp);
    }
  }

  private buildScarecrow(x: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const woodMat = this.makeToonMat({ map: this.textures.logs });
    const shirtMat = this.makeToonMat({ color: 0xd9483b });
    const hatMat = this.makeToonMat({ color: 0xf0c14b });

    const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 3.0, 7)), woodMat);
    pole.position.y = 1.5;
    this.outlines.addOutline(pole, 1.05);
    grp.add(pole);

    const arms = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.1, 0.16, 0.16)), woodMat);
    arms.position.y = 2.15;
    arms.rotation.z = 0.08;
    this.outlines.addOutline(arms, 1.04);
    grp.add(arms);

    const coat = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.55, 1.0, 6)), shirtMat);
    coat.position.y = 1.9;
    this.outlines.addOutline(coat, 1.04);
    grp.add(coat);

    const head = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.32, 8, 8)),
      this.makeToonMat({ color: 0xf2bf6d }),
    );
    head.position.y = 2.65;
    this.outlines.addOutline(head, 1.05);
    grp.add(head);

    const brim = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.58, 0.62, 0.08, 8)), hatMat);
    brim.position.y = 2.9;
    this.outlines.addOutline(brim, 1.04);
    grp.add(brim);

    const crown = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.34, 0.45, 7)), hatMat);
    crown.position.y = 3.14;
    this.outlines.addOutline(crown, 1.04);
    grp.add(crown);

    this.scene.add(grp);
  }

  private buildBackgroundBarn(x: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = -0.35;

    const wallMat = this.makeToonMat({ map: this.textures.barnRed });
    const roofMat = this.makeToonMat({ map: this.textures.brownShingles });

    const body = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.5, 4.2, 5.4)), wallMat);
    body.position.y = 2.1;
    this.outlines.addOutline(body, 1.02);
    grp.add(body);

    const roof = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(4.9, 2.8, 4)), roofMat);
    roof.position.y = 5.5;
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
    const trunk = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.28, 0.4, 2.2, 7)), trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    this.outlines.addOutline(trunk, 1.05);
    grp.add(trunk);

    if (kind === 'pine') {
      const leafMat = this.makeToonMat({ color: 0x2e7535 });
      for (const [y, r, h] of [
        [2.5, 1.65, 2.2],
        [3.7, 1.3, 1.9],
        [4.8, 0.9, 1.5],
      ] as Array<[number, number, number]>) {
        const cone = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(r, h, 7)), leafMat);
        cone.position.y = y;
        cone.castShadow = true;
        this.outlines.addOutline(cone, 1.04);
        grp.add(cone);
      }
    } else {
      const leafMat = this.makeToonMat({ map: this.textures.leafOak });
      const crown = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(1.75, 1)), leafMat);
      crown.position.y = 3.2;
      crown.castShadow = true;
      this.outlines.addOutline(crown, 1.04);
      grp.add(crown);
    }

    this.scene.add(grp);
  }

  private spawnInitialPumpkins(): void {
    const slots = createInitialPumpkins();
    for (const slot of slots) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.pumpkinAtlas.textures.idleA,
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
      const sprite = new THREE.Mesh(this.pumpkinGeo, mat);

      const shadowMat = new THREE.MeshBasicMaterial({
        color: 0x16120e,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      });
      const shadow = new THREE.Mesh(this.shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.22;

      const group = new THREE.Group();
      group.position.set(slot.x, 0.2, slot.z);
      group.add(sprite);
      group.add(shadow);
      this.scene.add(group);

      this.pumpkins.push({
        slot,
        group,
        sprite,
        material: mat,
        shadow,
        shadowMat,
        fallVelY: 0,
        landBounceTimer: 0,
      });
    }
    this.callbacks.onPumpkinsLeftChange(this.pumpkins.length);
  }

  setPhase(phase: CrowShooterPhase): void {
    this.phase = phase;
  }

  reset(): void {
    // Remove active crows
    for (const crow of this.crows) {
      this.scene.remove(crow.group);
      crow.material.dispose();
      crow.shadowMat.dispose();
    }
    this.crows.length = 0;

    // Remove feathers
    for (const f of this.feathers) {
      this.scene.remove(f.mesh);
      f.mat.dispose();
    }
    this.feathers.length = 0;

    // Reset pumpkins
    const fresh = createInitialPumpkins();
    for (let i = 0; i < this.pumpkins.length; i++) {
      const p = this.pumpkins[i];
      p.slot = fresh[i];
      p.fallVelY = 0;
      p.landBounceTimer = 0;
      p.group.visible = true;
      p.group.position.set(p.slot.x, 0.2, p.slot.z);
      p.sprite.position.y = 0;
      p.sprite.scale.set(1, 1, 1);
      p.material.map = this.pumpkinAtlas.textures.idleA;
      p.material.needsUpdate = true;
      p.shadowMat.opacity = 0.36;
      p.shadow.scale.setScalar(1);
    }

    this.elapsedRoundS = 0;
    this.spawnTimerS = 0.2;
    this.score = 0;
    this.rescuedCount = 0;
    this.cameraKick = 0;
    this.callbacks.onScoreChange(0, 0);
    this.callbacks.onPumpkinsLeftChange(this.pumpkins.length);
  }

  private spawnCrow(): void {
    const diff = getDifficultyAt(this.elapsedRoundS);
    const activeAlive = this.crows.filter((c) => c.state !== 'dying').length;
    if (activeAlive >= diff.maxActiveCrows) return;

    // Find a ground pumpkin not currently targeted by another crow
    const targetedIds = new Set(
      this.crows
        .filter((c) => c.state !== 'dying' && c.targetPumpkinId !== null)
        .map((c) => c.targetPumpkinId as number),
    );
    const freePumpkins = this.pumpkins.filter(
      (p) => p.slot.state === 'ground' && !targetedIds.has(p.slot.id),
    );

    const fromLeft = Math.random() < 0.5;
    const spawnX = fromLeft ? -13.5 - Math.random() * 3.5 : 13.5 + Math.random() * 3.5;
    const spawnY = 5.4 + Math.random() * 2.8;
    const spawnZ = -8.0 - Math.random() * 9.0;

    const mat = new THREE.MeshBasicMaterial({
      map: this.crowAtlas.textures.flapMid,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    });
    const sprite = new THREE.Mesh(this.crowGeo, mat);
    sprite.userData.crowId = this.nextCrowId;

    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x16120e,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    const shadow = new THREE.Mesh(this.shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.24;

    const group = new THREE.Group();
    group.add(sprite);
    group.add(shadow);
    this.scene.add(group);

    const target =
      freePumpkins.length > 0
        ? freePumpkins[Math.floor(Math.random() * freePumpkins.length)]
        : null;

    const crow: CrowEntity = {
      id: this.nextCrowId++,
      group,
      sprite,
      material: mat,
      shadow,
      shadowMat,
      pos: new THREE.Vector3(spawnX, spawnY, spawnZ),
      vel: new THREE.Vector3(fromLeft ? 2.4 : -2.4, 0, 0),
      state: target ? 'swoop' : 'patrol',
      targetPumpkinId: target ? target.slot.id : null,
      patrolAnchor: new THREE.Vector3((Math.random() - 0.5) * 8, 3.6 + Math.random() * 2.2, -10.5 - Math.random() * 3.5),
      patrolPhase: Math.random() * Math.PI * 2,
      baseSpeed: 2.55 + Math.random() * 0.75,
      flapPhase: Math.random() * Math.PI * 2,
      facingSign: fromLeft ? 1 : -1,
      escapeTarget: new THREE.Vector3(fromLeft ? 15 : -15, 9.2, -14),
      grabTimer: 0,
      deathTimer: 0,
    };

    this.crows.push(crow);
  }

  /**
   * Raycasts a rifle shot in normalized device coordinates (-1..1).
   */
  shootAtNdc(ndcX: number, ndcY: number): ShootResult {
    this.cameraKick = 1.0;

    const hitMeshes = this.crows.filter((c) => c.state !== 'dying').map((c) => c.sprite);
    if (hitMeshes.length === 0) {
      return { hit: false, rescuedPumpkin: false };
    }

    this.ndcVec.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.ndcVec, this.camera);
    const hits = this.raycaster.intersectObjects(hitMeshes, false);
    if (hits.length === 0) {
      return { hit: false, rescuedPumpkin: false };
    }

    const hitSprite = hits[0].object as THREE.Mesh;
    const crowId = Number(hitSprite.userData.crowId);
    const crow = this.crows.find((c) => c.id === crowId && c.state !== 'dying');
    if (!crow) {
      return { hit: false, rescuedPumpkin: false };
    }

    let rescuedPumpkin = false;
    if (crow.state === 'escape' || crow.state === 'grabbing') {
      const pumpkin = this.pumpkins.find((p) => p.slot.id === crow.targetPumpkinId);
      if (pumpkin && pumpkin.slot.state === 'carried') {
        pumpkin.slot.state = 'falling';
        pumpkin.fallVelY = 0.8;
        rescuedPumpkin = true;
      }
    }

    crow.state = 'dying';
    crow.deathTimer = 0.48;
    crow.targetPumpkinId = null;
    crow.material.map = this.crowAtlas.textures.hit;
    crow.material.needsUpdate = true;
    this.spawnFeatherBurst(crow.pos);

    this.score += 1;
    if (rescuedPumpkin) {
      this.rescuedCount += 1;
    }
    this.callbacks.onScoreChange(this.score, this.rescuedCount);

    // Project crow hit position into viewport percentage for floating +1 popup
    this.projVec.copy(crow.pos).project(this.camera);
    const screenX = (this.projVec.x * 0.5 + 0.5) * 100;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * 100;

    return {
      hit: true,
      rescuedPumpkin,
      screenX,
      screenY,
    };
  }

  private spawnFeatherBurst(origin: THREE.Vector3): void {
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0x3a4159 : 0x1e2230,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.featherGeo, mat);
      mesh.position.copy(origin);
      mesh.position.y += (Math.random() - 0.5) * 0.4;
      this.scene.add(mesh);

      this.feathers.push({
        mesh,
        mat,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.2,
          1.4 + Math.random() * 2.8,
          (Math.random() - 0.5) * 3.2,
        ),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 14,
        ),
        life: 0,
        maxLife: 0.75 + Math.random() * 0.35,
      });
    }
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.animTimeS += dt;

    // Gentle cloud drift in all phases
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.55;
      if (cloud.position.x > 34) cloud.position.x = -34;
    }

    // Camera recoil kick spring-back
    if (this.cameraKick > 0) {
      this.cameraKick = Math.max(0, this.cameraKick - dt * 8.5);
    }
    this.camera.position.set(
      BASE_CAM_POS.x,
      BASE_CAM_POS.y + this.cameraKick * 0.08,
      BASE_CAM_POS.z + this.cameraKick * 0.14,
    );
    this.camera.lookAt(
      BASE_CAM_LOOK.x,
      BASE_CAM_LOOK.y + this.cameraKick * 0.32,
      BASE_CAM_LOOK.z,
    );

    if (this.phase === 'playing') {
      this.elapsedRoundS += dt;
      const diff = getDifficultyAt(this.elapsedRoundS);
      this.spawnTimerS -= dt;
      if (this.spawnTimerS <= 0) {
        this.spawnCrow();
        this.spawnTimerS = diff.spawnIntervalS;
      }
      this.updateCrows(dt, diff.speedMultiplier);
    } else if (this.phase === 'countdown') {
      // Gentle idle pumpkin bobbing while waiting for 3-2-1
      this.updatePumpkins(dt);
    }

    if (this.phase === 'playing' || this.phase === 'finished') {
      this.updatePumpkins(dt);
      this.updateFeathers(dt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  private updateCrows(dt: number, speedMultiplier: number): void {
    for (let i = this.crows.length - 1; i >= 0; i--) {
      const crow = this.crows[i];

      if (crow.state === 'dying') {
        crow.deathTimer -= dt;
        crow.pos.y -= dt * 3.8;
        crow.sprite.rotation.z += dt * 7.5 * crow.facingSign;
        crow.material.opacity = Math.max(0, crow.deathTimer / 0.48);
        crow.shadowMat.opacity = 0;
        crow.sprite.position.copy(crow.pos);
        crow.sprite.quaternion.copy(this.camera.quaternion);
        crow.sprite.rotateZ(crow.sprite.rotation.z);
        if (crow.deathTimer <= 0) {
          this.scene.remove(crow.group);
          crow.material.dispose();
          crow.shadowMat.dispose();
          this.crows.splice(i, 1);
        }
        continue;
      }

      const speed = crow.baseSpeed * speedMultiplier;
      crow.flapPhase += dt * (8.5 + speedMultiplier * 3.2);

      if (crow.state === 'swoop') {
        const target = this.pumpkins.find((p) => p.slot.id === crow.targetPumpkinId);
        if (!target || target.slot.state !== 'ground') {
          crow.state = 'patrol';
          crow.targetPumpkinId = null;
        } else {
          const destX = target.slot.x;
          const destY = 1.48;
          const destZ = target.slot.z;
          const dx = destX - crow.pos.x;
          const dy = destY - crow.pos.y;
          const dz = destZ - crow.pos.z;
          const dist = Math.hypot(dx, dy, dz);
          if (Math.abs(dx) > 0.05) crow.facingSign = dx >= 0 ? 1 : -1;

          if (dist <= 0.35) {
            crow.pos.set(destX, destY, destZ);
            crow.state = 'grabbing';
            crow.grabTimer = 0.22;
            target.slot.state = 'carried';
            target.material.map = this.pumpkinAtlas.textures.carried;
            target.material.needsUpdate = true;
          } else {
            const step = Math.min(dist, speed * dt);
            crow.pos.x += (dx / dist) * step;
            crow.pos.y += (dy / dist) * step;
            crow.pos.z += (dz / dist) * step;
          }
        }
      } else if (crow.state === 'grabbing') {
        crow.grabTimer -= dt;
        const target = this.pumpkins.find((p) => p.slot.id === crow.targetPumpkinId);
        if (target) {
          target.slot.x = crow.pos.x;
          target.slot.z = crow.pos.z;
          target.slot.y = Math.max(0, crow.pos.y - 1.25);
        }
        if (crow.grabTimer <= 0) {
          crow.state = 'escape';
          crow.escapeTarget.set(
            crow.pos.x >= 0 ? 14.5 : -14.5,
            8.8 + Math.random() * 1.4,
            crow.pos.z - 2.5,
          );
        }
      } else if (crow.state === 'escape') {
        const dx = crow.escapeTarget.x - crow.pos.x;
        const dy = crow.escapeTarget.y - crow.pos.y;
        const dz = crow.escapeTarget.z - crow.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (Math.abs(dx) > 0.05) crow.facingSign = dx >= 0 ? 1 : -1;

        const carrySpeed = speed * 0.78;
        const step = Math.min(dist, carrySpeed * dt);
        if (dist > 0.01) {
          crow.pos.x += (dx / dist) * step;
          crow.pos.y += (dy / dist) * step;
          crow.pos.z += (dz / dist) * step;
        }

        const target = this.pumpkins.find((p) => p.slot.id === crow.targetPumpkinId);
        if (target && target.slot.state === 'carried') {
          target.slot.x = crow.pos.x;
          target.slot.z = crow.pos.z;
          target.slot.y = Math.max(0, crow.pos.y - 1.25);
        }

        if (crow.pos.y >= 8.1 || Math.abs(crow.pos.x) >= 13.8) {
          if (target && target.slot.state === 'carried') {
            target.slot.state = 'stolen';
            target.group.visible = false;
            const left = this.pumpkins.filter((p) => p.slot.state !== 'stolen').length;
            this.callbacks.onPumpkinsLeftChange(left);
            this.callbacks.onPumpkinStolen();
          }
          this.scene.remove(crow.group);
          crow.material.dispose();
          crow.shadowMat.dispose();
          this.crows.splice(i, 1);
          continue;
        }
      } else {
        // Patrol flight weaving across the pumpkin field
        crow.patrolPhase += dt * (1.2 + speedMultiplier * 0.45);
        const targetX = Math.sin(crow.patrolPhase) * 8.2;
        const targetY = crow.patrolAnchor.y + Math.sin(crow.patrolPhase * 2.1) * 1.1;
        const targetZ = crow.patrolAnchor.z + Math.cos(crow.patrolPhase * 0.8) * 2.2;
        const dx = targetX - crow.pos.x;
        const dy = targetY - crow.pos.y;
        const dz = targetZ - crow.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (Math.abs(dx) > 0.05) crow.facingSign = dx >= 0 ? 1 : -1;
        if (dist > 0.05) {
          const step = Math.min(dist, speed * 0.9 * dt);
          crow.pos.x += (dx / dist) * step;
          crow.pos.y += (dy / dist) * step;
          crow.pos.z += (dz / dist) * step;
        }
      }

      // Select animated 2.5D crow SVG frame
      let pose: CrowPose;
      if (crow.state === 'swoop' && crow.pos.y < 3.6) {
        pose = 'swoop';
      } else if (crow.state === 'escape' || crow.state === 'grabbing') {
        pose = Math.sin(crow.flapPhase) >= 0 ? 'carryUp' : 'carryDown';
      } else {
        const f = Math.sin(crow.flapPhase);
        pose = f > 0.35 ? 'flapUp' : f < -0.35 ? 'flapDown' : 'flapMid';
      }

      const nextTex = this.crowAtlas.textures[pose];
      if (crow.material.map !== nextTex) {
        crow.material.map = nextTex;
        crow.material.needsUpdate = true;
      }

      crow.sprite.position.copy(crow.pos);
      crow.sprite.quaternion.copy(this.camera.quaternion);
      crow.sprite.scale.set(crow.facingSign, 1, 1);

      crow.shadow.position.set(crow.pos.x, 0.24, crow.pos.z);
      const shadowScale = Math.max(0.35, 1.0 - crow.pos.y * 0.08);
      crow.shadow.scale.setScalar(shadowScale);
      crow.shadowMat.opacity = Math.max(0.08, 0.32 - crow.pos.y * 0.03);
    }
  }

  private updatePumpkins(dt: number): void {
    const idleToggle = Math.floor(this.animTimeS * 2.2) % 2 === 0;
    for (const p of this.pumpkins) {
      if (p.slot.state === 'stolen') {
        p.group.visible = false;
        continue;
      }

      if (p.slot.state === 'falling') {
        p.fallVelY -= 16.5 * dt;
        p.slot.y += p.fallVelY * dt;
        if (p.slot.y <= 0) {
          p.slot.y = 0;
          p.fallVelY = 0;
          p.slot.state = 'ground';
          p.landBounceTimer = 0.26;
        }
      }

      if (p.landBounceTimer > 0) {
        p.landBounceTimer = Math.max(0, p.landBounceTimer - dt);
      }

      let targetPose: PumpkinPose;
      if (p.slot.state === 'carried' || p.slot.state === 'falling') {
        targetPose = 'carried';
      } else if (p.landBounceTimer > 0) {
        targetPose = 'landed';
      } else {
        targetPose = idleToggle ? 'idleA' : 'idleB';
      }

      const nextTex = this.pumpkinAtlas.textures[targetPose];
      if (p.material.map !== nextTex) {
        p.material.map = nextTex;
        p.material.needsUpdate = true;
      }

      p.group.position.set(p.slot.x, 0.2, p.slot.z);
      p.sprite.position.y = p.slot.y;
      p.sprite.quaternion.copy(this.camera.quaternion);

      const shadowScale = Math.max(0.35, 1 - p.slot.y * 0.08);
      p.shadow.scale.setScalar(shadowScale);
      p.shadowMat.opacity = Math.max(0.1, 0.36 - p.slot.y * 0.04);
    }
  }

  private updateFeathers(dt: number): void {
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.life += dt;
      f.vel.y -= 5.2 * dt;
      f.mesh.position.addScaledVector(f.vel, dt);
      f.mesh.rotation.x += f.rotSpeed.x * dt;
      f.mesh.rotation.y += f.rotSpeed.y * dt;
      f.mesh.rotation.z += f.rotSpeed.z * dt;
      f.mat.opacity = Math.max(0, 1 - f.life / f.maxLife);
      if (f.life >= f.maxLife) {
        this.scene.remove(f.mesh);
        f.mat.dispose();
        this.feathers.splice(i, 1);
      }
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(320, this.container.clientWidth);
    const height = Math.max(240, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();

    for (const crow of this.crows) {
      crow.material.dispose();
      crow.shadowMat.dispose();
    }
    this.crows.length = 0;

    for (const p of this.pumpkins) {
      p.material.dispose();
      p.shadowMat.dispose();
    }
    this.pumpkins.length = 0;

    for (const f of this.feathers) {
      f.mat.dispose();
    }
    this.feathers.length = 0;

    this.crowGeo.dispose();
    this.pumpkinGeo.dispose();
    this.shadowGeo.dispose();
    this.featherGeo.dispose();

    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();

    this.crowAtlas.dispose();
    this.pumpkinAtlas.dispose();
    this.outlines.dispose();
    this.textures.disposeAll();
    this.toonMap.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
