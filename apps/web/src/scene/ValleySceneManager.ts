import {
  FARM_ZONES,
  TILE_SIZE,
  evaluatePlotState,
  footprintsOverlap,
  getRotatedFootprint,
  gridToWorld,
  isPlacementInsideZone,
  worldToGrid,
  type AnimalPenSnapshot,
  type CameraPresetId,
  type CropId,
  type OrchardTreeSnapshot,
  type PlacementRecord,
  type PlotCropStage,
  type PlotSnapshot,
  type SprinklerSnapshot,
  type TimeOfDay,
  type VillagerVisitorSnapshot,
  type VisualFilterSettings,
  type ZoneId,
} from '@valleyyield/shared';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FarmerStickerAvatar, type FarmerActionKind } from './FarmerStickerAvatar.js';
import {
  PerformanceGuard,
  detectGpuBackend,
  type PerfStats,
  type QualityTier,
} from './PerformanceGuard.js';
import { createValleyTextures } from './pixelTextures.js';
import { PostFxPipeline } from './PostFxPipeline.js';
import { OutlineRegistry, SelectionEdgeGlow, createSeededRng, createToonGradientMap } from './toonAndOutlines.js';
import { buildValleyWorld } from './ValleyWorld.js';

export interface EmptyPlotHoverInfo {
  gridX: number;
  gridZ: number;
  screenX: number;
  screenY: number;
}

export interface LockedZoneClickInfo {
  zoneId: ZoneId;
  screenX: number;
  screenY: number;
}

export interface PlotScreenMarker {
  plotId: string;
  x: number;
  y: number;
  stage: PlotCropStage;
  cropId: CropId | null;
  remainingSeconds: number;
}

export interface SceneCallbacks {
  onReady: () => void;
  onToast: (message: string) => void;
  onStarterPlotClick: (plotId: string) => void;
  onWellClick?: () => void;
  onRainBarrelClick?: () => void;
  onFarmhouseClick?: () => void;
  onWindmillClick?: () => void;
  onQuarryClick?: () => void;
  onForgeClick?: () => void;
  onForestTreeClick?: (treeId: string) => void;
  onBarnClick?: () => void;
  onShedClick?: () => void;
  onWoodpileClick?: () => void;
  onMarketClick?: () => void;
  onOrderBoardClick?: () => void;
  onDeliveryTruckClick?: () => void;
  onCargoBoatClick?: () => void;
  onVisitorsClick?: () => void;
  onSprinklerClick?: (sprinklerId: string) => void;
  onEditSelectPlacement?: (placementId: string | null) => void;
  onEditMovePlacement?: (placementId: string, gridX: number, gridZ: number) => void;
  onHoverEmptyPlot?: (info: EmptyPlotHoverInfo | null) => void;
  onLockedZoneClick?: (info: LockedZoneClickInfo | null) => void;
  onPresetChanged?: (preset: CameraPresetId) => void;
  onPerfStats?: (stats: PerfStats) => void;
}

interface TimeProfile {
  bg: number;
  fog: number;
  fogD: number;
  sunC: number;
  sunI: number;
  sunP: [number, number, number];
  hemiS: number;
  hemiG: number;
  hemiI: number;
  winE: number;
  lanternE: number;
  nightLightScale: number;
}

const TIME_PROFILES: Record<TimeOfDay, TimeProfile> = {
  day: {
    bg: 0x7ec8f5,
    fog: 0x7ec8f5,
    fogD: 0.002,
    sunC: 0xfff5db,
    sunI: 2.25,
    sunP: [34, 52, 28],
    hemiS: 0xdff4ff,
    hemiG: 0x5c8036,
    hemiI: 0.9,
    winE: 0.55,
    lanternE: 0.4,
    nightLightScale: 0.0,
  },
  sunset: {
    bg: 0xe6885c,
    fog: 0xd97d54,
    fogD: 0.003,
    sunC: 0xff8c42,
    sunI: 2.4,
    sunP: [-38, 18, 22],
    hemiS: 0xffb380,
    hemiG: 0x4f3548,
    hemiI: 0.68,
    winE: 1.65,
    lanternE: 1.5,
    nightLightScale: 0.65,
  },
  night: {
    bg: 0x121833,
    fog: 0x121833,
    fogD: 0.0042,
    sunC: 0x8fb4ff,
    sunI: 0.85,
    sunP: [-24, 42, -24],
    hemiS: 0x3b4d8c,
    hemiG: 0x1a1e33,
    hemiI: 0.52,
    winE: 2.5,
    lanternE: 2.4,
    nightLightScale: 1.0,
  },
};

const plotCenter = gridToWorld(-9, 1, 2, 2);
const barnCenter = gridToWorld(5, -6, 3, 3);
const forestCenter = gridToWorld(-21, 1, 1, 1);
const houseCenter = gridToWorld(-3, -7, 3, 3);

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { pos: THREE.Vector3; target: THREE.Vector3; followFarmer?: boolean }
> = {
  overview: { pos: new THREE.Vector3(0, 48, 52), target: new THREE.Vector3(0, 0, 1) },
  homestead: {
    pos: new THREE.Vector3(houseCenter.x - 10, 19, houseCenter.z + 26),
    target: new THREE.Vector3(houseCenter.x - 4, 1.0, houseCenter.z + 7),
  },
  plots: {
    pos: new THREE.Vector3(plotCenter.x + 6, 13.5, plotCenter.z + 15),
    target: new THREE.Vector3(plotCenter.x, 0.3, plotCenter.z),
  },
  farmer: {
    pos: new THREE.Vector3(0, 10, 13),
    target: new THREE.Vector3(0, 1.4, 0),
    followFarmer: true,
  },
  barn: {
    pos: new THREE.Vector3(barnCenter.x - 6, 15, barnCenter.z + 18),
    target: new THREE.Vector3(barnCenter.x, 1.8, barnCenter.z),
  },
  forest: {
    pos: new THREE.Vector3(forestCenter.x + 14, 18, forestCenter.z + 18),
    target: new THREE.Vector3(forestCenter.x, 1.5, forestCenter.z),
  },
  windmill: { pos: new THREE.Vector3(-39, 18, -3), target: new THREE.Vector3(-30, 2.5, -20) },
  mine: { pos: new THREE.Vector3(12, 18, -11), target: new THREE.Vector3(12, 2.0, -30) },
  dock: { pos: new THREE.Vector3(12, 16, 30), target: new THREE.Vector3(25.5, 0.9, 20.0) },
  market: { pos: new THREE.Vector3(31, 18, 25), target: new THREE.Vector3(39.5, 1.2, 10) },
  orders: { pos: new THREE.Vector3(-4, 15, 28), target: new THREE.Vector3(4.8, 1.0, 16.2) },
};

/**
 * Manages the Three.js WebGL renderer, OrbitControls, 3D Valley, 2.5D Sticker Farmer,
 * Post-FX pipeline, container ResizeObserver, and full WebGL resource disposal on unmount.
 */
export class ValleySceneManager {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly toonGradientMap: THREE.DataTexture;
  private readonly outlines: OutlineRegistry;
  private readonly selectionGlow = new SelectionEdgeGlow(0xffe066);
  private readonly textures: ReturnType<typeof createValleyTextures>;
  private readonly world: ReturnType<typeof buildValleyWorld>;
  private readonly farmer: FarmerStickerAvatar;
  private readonly postFx: PostFxPipeline;
  private readonly perfGuard: PerformanceGuard;
  private readonly resizeObserver: ResizeObserver;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly keysDown = new Set<string>();
  private readonly clock = new THREE.Clock();
  private readonly camGoalPos = new THREE.Vector3();
  private readonly camGoalTarget = new THREE.Vector3();
  private readonly prevFarmerPos = new THREE.Vector3();
  private readonly panForward = new THREE.Vector3();
  private readonly panRight = new THREE.Vector3();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly groundHit = new THREE.Vector3();
  private readonly projVec = new THREE.Vector3();

  private pointerDownPos = { x: 0, y: 0 };
  private editMode = false;
  private draftPlacements: PlacementRecord[] = [];
  private unlockedZones: ZoneId[] = ['starter_yard'];
  private selectedPlacementId: string | null = null;
  private hasEmptyPlotHover = false;
  private camLerpActive = false;
  private followFarmerCam = false;
  private hasPrevFarmerPos = false;
  private simTime = 0;
  private isPlaying = true;
  private timeOfDay: TimeOfDay = 'day';
  private rainstorm = false;
  private lastPerfStats: PerfStats | null = null;
  private rafId = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialFilters: VisualFilterSettings,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.info.autoReset = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = initialFilters.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7ec8f5);
    this.scene.fog = new THREE.FogExp2(0x7ec8f5, 0.002);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.5, 280);
    this.camera.position.copy(CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.target.copy(CAMERA_PRESETS.overview.target);
    this.controls.minDistance = 8;
    this.controls.maxDistance = 96;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.44;
    this.controls.update();

    this.controls.addEventListener('start', this.handleControlStart);

    this.hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x5c8036, 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5db, 2.25);
    this.sunLight.position.set(34, 52, 28);
    this.sunLight.castShadow = initialFilters.shadows;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.left = -60;
    this.sunLight.shadow.camera.right = 60;
    this.sunLight.shadow.camera.top = 48;
    this.sunLight.shadow.camera.bottom = -48;
    this.sunLight.shadow.camera.near = 8;
    this.sunLight.shadow.camera.far = 145;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0x94bdff, 0.42);
    this.fillLight.position.set(-36, 22, -26);
    this.scene.add(this.fillLight);

    const rng = createSeededRng(20261130);
    this.toonGradientMap = createToonGradientMap();
    this.outlines = new OutlineRegistry(initialFilters.outlines);
    this.textures = createValleyTextures(rng);
    this.world = buildValleyWorld(
      this.scene,
      rng,
      this.toonGradientMap,
      this.outlines,
      this.textures,
    );

    this.farmer = new FarmerStickerAvatar();
    this.world.worldGroup.add(this.farmer.group);
    this.world.clickTargets.push(this.farmer.clickMesh);

    this.postFx = new PostFxPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height,
      initialFilters,
    );

    const initialTier: QualityTier = width >= 768 ? 'high' : 'medium';
    this.perfGuard = new PerformanceGuard({
      initialTier,
      gpuBackend: detectGpuBackend(this.renderer),
      onTierChange: this.handleAdaptiveTierChange,
    });
    this.renderer.setPixelRatio(this.perfGuard.getRecommendedPixelRatio(window.devicePixelRatio));
    this.setTimeOfDay(this.timeOfDay, this.rainstorm);

    (
      window as unknown as {
        __valleyPerf?: {
          getStats: () => {
            geometries: number;
            textures: number;
            drawCalls: number;
            triangles: number;
            fps: number;
          };
        };
      }
    ).__valleyPerf = {
      getStats: () => this.getPerfStats(),
    };

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(this.perfGuard.getRecommendedPixelRatio(window.devicePixelRatio));
        this.renderer.setSize(w, h);
        this.postFx.setSize(w, h);
      }
    });
    this.resizeObserver.observe(container);

    this.animate();
    this.callbacks.onReady();
  }

  private handleControlStart = (): void => {
    this.camLerpActive = false;
    this.followFarmerCam = false;
    this.clearEmptyPlotHover();
  };

  private handleAdaptiveTierChange = (tier: QualityTier): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(this.perfGuard.getRecommendedPixelRatio(window.devicePixelRatio));
    this.renderer.setSize(w, h);
    this.postFx.setSize(w, h);
    this.postFx.setAdaptiveLowMode(tier === 'low');
  };

  private handleVisibilityChange = (): void => {
    if (!document.hidden) {
      this.clock.getDelta();
      this.perfGuard.resetTiming(performance.now());
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleContextRestored = (): void => {
    this.clock.getDelta();
    this.perfGuard.resetTiming(performance.now());
  };

  private clearEmptyPlotHover(): void {
    if (this.hasEmptyPlotHover) {
      this.hasEmptyPlotHover = false;
      this.world.setEmptyPlotHover(null, null);
      this.callbacks.onHoverEmptyPlot?.(null);
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      this.keysDown.add(k);
      this.camLerpActive = false;
      this.followFarmerCam = false;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private computeCandidateAtClientPos(
    clientX: number,
    clientY: number,
    selected: PlacementRecord,
  ): { candidate: PlacementRecord; valid: boolean } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.groundHit)) {
      return null;
    }

    const { w, d } = getRotatedFootprint(
      selected.footprintW,
      selected.footprintD,
      selected.rotation,
    );
    const snapped = worldToGrid(
      this.groundHit.x - (w * TILE_SIZE) / 2 + TILE_SIZE * 0.5,
      this.groundHit.z - (d * TILE_SIZE) / 2 + TILE_SIZE * 0.5,
    );

    const candidate: PlacementRecord = {
      ...selected,
      gridX: snapped.gridX,
      gridZ: snapped.gridZ,
    };

    const inZone = this.unlockedZones.some((zid) => {
      const zone = FARM_ZONES[zid];
      return zone ? isPlacementInsideZone(candidate, zone) : false;
    });
    const overlaps = this.draftPlacements.some(
      (other) => other.id !== candidate.id && footprintsOverlap(candidate, other),
    );
    return { candidate, valid: inZone && !overlaps };
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.editMode) {
      this.clearEmptyPlotHover();
      return;
    }

    if (this.selectedPlacementId) {
      this.clearEmptyPlotHover();
      const selected = this.draftPlacements.find((p) => p.id === this.selectedPlacementId);
      if (!selected) return;
      const res = this.computeCandidateAtClientPos(e.clientX, e.clientY, selected);
      if (!res) {
        this.world.setGhostPreview(null, false);
        return;
      }
      this.world.movePlacementMesh(res.candidate);
      this.world.setSelectedPlacement(res.candidate, res.valid);
      this.world.setGhostPreview(res.candidate, res.valid);
      if (selected.kind === 'sprinkler') {
        const sprinklers = this.draftPlacements
          .filter((p) => p.kind === 'sprinkler')
          .map((p) => (p.id === selected.id ? res.candidate : p));
        this.world.setSprinklerCoverage(sprinklers, true);
      }
      return;
    }

    // Edit Mode with nothing selected: check if hovering over an empty 2x2 grid slot inside an unlocked zone
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.clearEmptyPlotHover();
      return;
    }
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.world.clickTargets, false);
    if (hits.length > 0) {
      this.clearEmptyPlotHover();
      return;
    }

    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.groundHit)) {
      this.clearEmptyPlotHover();
      return;
    }

    const snapped = worldToGrid(
      this.groundHit.x - TILE_SIZE * 0.5,
      this.groundHit.z - TILE_SIZE * 0.5,
    );
    const candidate: PlacementRecord = {
      id: '__hover_plot__',
      kind: 'dirt_plot',
      gridX: snapped.gridX,
      gridZ: snapped.gridZ,
      footprintW: 2,
      footprintD: 2,
      rotation: 0,
      movable: true,
    };

    const inZone = this.unlockedZones.some((zid) => {
      const zone = FARM_ZONES[zid];
      return zone ? isPlacementInsideZone(candidate, zone) : false;
    });
    const overlaps = this.draftPlacements.some((other) => footprintsOverlap(candidate, other));

    if (!inZone || overlaps) {
      this.clearEmptyPlotHover();
      return;
    }

    const center = gridToWorld(candidate.gridX, candidate.gridZ, 2, 2);
    this.projVec.set(center.x, 0.35, center.z).project(this.camera);
    const screenX = (this.projVec.x * 0.5 + 0.5) * rect.width;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * rect.height;

    this.hasEmptyPlotHover = true;
    this.world.setEmptyPlotHover(candidate.gridX, candidate.gridZ);
    this.callbacks.onHoverEmptyPlot?.({
      gridX: candidate.gridX,
      gridZ: candidate.gridZ,
      screenX,
      screenY,
    });
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const dragDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dragDist > 6) {
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.world.clickTargets, false);

    if (this.editMode) {
      if (this.selectedPlacementId) {
        const selected = this.draftPlacements.find((p) => p.id === this.selectedPlacementId);
        if (selected) {
          const res = this.computeCandidateAtClientPos(e.clientX, e.clientY, selected);
          if (res?.valid) {
            this.callbacks.onEditMovePlacement?.(
              selected.id,
              res.candidate.gridX,
              res.candidate.gridZ,
            );
            this.callbacks.onEditSelectPlacement?.(null);
            this.selectionGlow.clear();
          } else {
            this.callbacks.onToast('Cannot place here — move to a valid green tile');
          }
        }
        return;
      }

      if (hits.length > 0) {
        const hitData = hits[0].object.userData as {
          clickType?: string;
          placementId?: string;
        };
        if (hitData.placementId) {
          this.selectionGlow.setTarget(hits[0].object);
          this.callbacks.onEditSelectPlacement?.(hitData.placementId);
        }
      } else {
        this.selectionGlow.clear();
      }
      return;
    }

    if (hits.length === 0) {
      this.selectionGlow.clear();
      this.world.setSelectedLockedZone(null);
      this.callbacks.onLockedZoneClick?.(null);
      return;
    }

    const data = hits[0].object.userData as {
      clickType?: string;
      plotId?: string;
      treeId?: string;
      sprinklerId?: string;
      zoneId?: ZoneId;
    };

    if (data.clickType === 'lockedZone' && data.zoneId) {
      if (!this.unlockedZones.includes(data.zoneId)) {
        const z = FARM_ZONES[data.zoneId];
        const centerWorld = gridToWorld(
          (z.minX + z.maxX + 1) / 2,
          (z.minZ + z.maxZ + 1) / 2,
          0,
          0,
        );
        const proj = new THREE.Vector3(centerWorld.x, 1.2, centerWorld.z).project(this.camera);
        const rect = this.renderer.domElement.getBoundingClientRect();
        const screenX = (proj.x * 0.5 + 0.5) * rect.width;
        const screenY = (-proj.y * 0.5 + 0.5) * rect.height;
        this.selectionGlow.clear();
        this.world.setSelectedLockedZone(data.zoneId);
        this.callbacks.onLockedZoneClick?.({
          zoneId: data.zoneId,
          screenX,
          screenY,
        });
      } else {
        this.world.setSelectedLockedZone(null);
        this.callbacks.onLockedZoneClick?.(null);
      }
      return;
    }

    this.world.setSelectedLockedZone(null);
    this.callbacks.onLockedZoneClick?.(null);

    const targetObj = hits[0].object;
    const targetAnchor =
      targetObj.parent && targetObj.parent.type === 'Group' ? targetObj.parent : targetObj;
    const targetPos = new THREE.Vector3();
    targetAnchor.getWorldPosition(targetPos);
    targetPos.y = 0;

    if (data.clickType === 'farmer') {
      this.selectionGlow.clear();
      this.farmer.triggerHop();
      this.world.spawnHeart(this.farmer.group.position);
      this.callbacks.onToast('Farmer: Howdy neighbor! Ready to grow!');
    } else if (data.clickType === 'well') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'well');
      this.callbacks.onWellClick?.();
    } else if (data.clickType === 'rain_barrel') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'water', undefined, true, 'rain_barrel');
      this.callbacks.onRainBarrelClick?.();
    } else if (data.clickType === 'farmhouse') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'farmhouse');
      this.callbacks.onFarmhouseClick?.();
    } else if (data.clickType === 'windmill') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'windmill');
      this.callbacks.onWindmillClick?.();
    } else if (data.clickType === 'quarry') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'chop', undefined, true, 'quarry');
      this.callbacks.onQuarryClick?.();
    } else if (data.clickType === 'forge') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'repair', undefined, true, 'forge');
      this.callbacks.onForgeClick?.();
    } else if (data.clickType === 'starterPlot' && data.plotId) {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, data.plotId);
      this.callbacks.onStarterPlotClick(data.plotId);
    } else if (data.clickType === 'sprinkler' && data.sprinklerId) {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'water', undefined, true, data.sprinklerId);
      this.callbacks.onSprinklerClick?.(data.sprinklerId);
    } else if (data.clickType === 'brokenBarn') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'brokenBarn');
      this.callbacks.onBarnClick?.();
    } else if (data.clickType === 'shed') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'shed');
      this.callbacks.onShedClick?.();
    } else if (data.clickType === 'woodpile') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'woodpile');
      this.callbacks.onWoodpileClick?.();
    } else if (data.clickType === 'market') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'market', undefined, true, 'market');
      this.callbacks.onMarketClick?.();
    } else if (data.clickType === 'orderBoard') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'orderBoard');
      this.callbacks.onOrderBoardClick?.();
    } else if (data.clickType === 'deliveryTruck') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'deliveryTruck');
      this.callbacks.onDeliveryTruckClick?.();
    } else if (data.clickType === 'cargoBoat') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'cargoBoat');
      this.callbacks.onCargoBoatClick?.();
    } else if (data.clickType === 'visitors') {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'open', undefined, true, 'visitors');
      this.callbacks.onVisitorsClick?.();
    } else if (data.clickType === 'forestTree' && data.treeId) {
      this.selectionGlow.setTarget(targetObj);
      this.farmer.rushToAction(targetPos, 'chop', undefined, true, data.treeId);
      this.callbacks.onForestTreeClick?.(data.treeId);
    } else {
      this.selectionGlow.clear();
    }
  };

  setFilterSettings(settings: VisualFilterSettings): void {
    this.outlines.setVisible(settings.outlines);
    this.postFx.applySettings(settings);
    this.renderer.shadowMap.enabled = settings.shadows;
    this.sunLight.castShadow = settings.shadows;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setPlaying(playing: boolean): void {
    this.isPlaying = playing;
  }

  setTimeOfDay(mode: TimeOfDay, rainstorm: boolean): void {
    this.timeOfDay = mode;
    this.rainstorm = rainstorm;
    this.world.setRainstorm(rainstorm);

    const p = TIME_PROFILES[mode];
    const rainDim = rainstorm ? 0.72 : 1.0;

    this.scene.background = new THREE.Color(rainstorm && mode === 'day' ? 0x5c7c99 : p.bg);
    this.scene.fog = new THREE.FogExp2(
      rainstorm && mode === 'day' ? 0x5c7c99 : p.fog,
      rainstorm ? p.fogD + 0.0018 : p.fogD,
    );

    this.sunLight.color.setHex(p.sunC);
    this.sunLight.intensity = p.sunI * rainDim;
    this.sunLight.position.set(...p.sunP);
    this.hemiLight.color.setHex(p.hemiS);
    this.hemiLight.groundColor.setHex(p.hemiG);
    this.hemiLight.intensity = p.hemiI * (rainstorm ? 0.85 : 1.0);

    const windowBoost = rainstorm && mode === 'day' ? 1.85 : p.winE;
    for (const m of this.world.glowingWindowMats) {
      m.emissiveIntensity = windowBoost;
    }
    for (const m of this.world.lanternGlassMats) {
      m.emissiveIntensity = rainstorm && mode === 'day' ? 1.5 : p.lanternE;
    }
    const lightScale = rainstorm ? Math.max(p.nightLightScale, 0.55) : p.nightLightScale;
    for (const nl of this.world.nightPointLights) {
      const intensity = nl.maxInt * lightScale;
      nl.light.intensity = intensity;
      nl.light.visible = intensity > 0.001;
    }
  }

  setPlotStage(
    plotId: string,
    stage: PlotCropStage,
    cropId?: CropId | null,
    progress?: number,
  ): void {
    this.world.setPlotStage(plotId, stage, cropId, progress);
  }

  setForestTreeStanding(treeId: string, standing: boolean): void {
    this.world.setForestTreeStanding(treeId, standing);
  }

  setBarnRepaired(repaired: boolean): void {
    this.world.setBarnRepaired(repaired);
  }

  setAnimalPensState(pens: AnimalPenSnapshot[]): void {
    this.world.syncAnimalPens(pens);
  }

  setOrchardTreesState(trees: OrchardTreeSnapshot[]): void {
    this.world.syncOrchardTrees(trees);
  }

  setVisitorsState(visitors: VillagerVisitorSnapshot[]): void {
    this.world.syncVisitors(visitors);
  }

  focusZoneReveal(zoneId: ZoneId): void {
    const z = FARM_ZONES[zoneId];
    if (!z) return;
    const centerX = ((z.minX + z.maxX + 1) / 2) * TILE_SIZE;
    const centerZ = ((z.minZ + z.maxZ + 1) / 2) * TILE_SIZE;
    this.followFarmerCam = false;
    this.camGoalTarget.set(centerX, 0.5, centerZ);
    this.camGoalPos.set(centerX + 10, 14, centerZ + 16);
    this.camLerpActive = true;
    this.world.spawnHeart(new THREE.Vector3(centerX, 1.4, centerZ));
  }

  performFarmerAction(
    targetId: string,
    action: FarmerActionKind,
    holdUntilReleased = false,
  ): void {
    const pos = this.world.getTargetWorldPosition(targetId);
    if (!pos) return;
    this.farmer.rushToAction(pos, action, undefined, holdUntilReleased, targetId);
  }

  releaseFarmerAction(onlyIfTargetId?: string): void {
    this.farmer.releaseAction(onlyIfTargetId);
  }

  setFarmerCosmetics(
    hatPrimaryHex: string,
    hatBandHex: string,
    shirtHex: string,
    overallHex: string,
  ): void {
    this.farmer.setPalette({ hatPrimaryHex, hatBandHex, shirtHex, overallHex });
  }

  syncPlacements(placements: PlacementRecord[], unlockedZones: ZoneId[]): void {
    this.unlockedZones = unlockedZones;
    this.world.setUnlockedZones(unlockedZones);
    if (!this.editMode) {
      this.draftPlacements = placements;
    }
    this.world.syncPlacements(placements);
  }

  setSprinklersState(sprinklers: SprinklerSnapshot[]): void {
    this.world.setSprinklersState(sprinklers);
  }

  syncDeliveryState(
    truckLoadRatio: number,
    boatStatus: 'docked' | 'away',
    boatFilledCrates: number,
    boatTotalCrates: number,
  ): void {
    this.world.syncDeliveryState(truckLoadRatio, boatStatus, boatFilledCrates, boatTotalCrates);
  }

  triggerTruckDeparture(): void {
    this.world.triggerTruckDeparture();
  }

  triggerBoatDeparture(): void {
    this.world.triggerBoatDeparture();
  }

  projectWorldPoint(
    worldX: number,
    worldY: number,
    worldZ: number,
  ): { x: number; y: number; visible: boolean } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0, visible: false };
    }
    this.projVec.set(worldX, worldY, worldZ).project(this.camera);
    const inDepth = this.projVec.z >= -1 && this.projVec.z <= 1;
    const x = (this.projVec.x * 0.5 + 0.5) * rect.width;
    const y = (-this.projVec.y * 0.5 + 0.5) * rect.height;
    const inBounds = x >= 24 && x <= rect.width - 24 && y >= 24 && y <= rect.height - 24;
    return { x, y, visible: inDepth && inBounds };
  }

  getPlotScreenMarkers(plots: PlotSnapshot[], nowMs: number): PlotScreenMarker[] {
    const markers: PlotScreenMarker[] = [];
    for (const plot of plots) {
      const evalState = evaluatePlotState(
        {
          cropId: plot.cropId,
          plantedAtMs: plot.plantedAtMs,
          wateredAtMs: plot.wateredAtMs,
        },
        nowMs,
      );
      if (evalState.stage === 'empty') continue;
      const worldCenter = gridToWorld(plot.gridX, plot.gridZ, 2, 2);
      const pt = this.projectWorldPoint(worldCenter.x, 1.45, worldCenter.z);
      if (!pt.visible) continue;
      markers.push({
        plotId: plot.plotId,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        stage: evalState.stage,
        cropId: plot.cropId,
        remainingSeconds: evalState.remainingSeconds,
      });
    }
    return markers;
  }

  setEditMode(
    active: boolean,
    draftPlacements: PlacementRecord[],
    unlockedZones: ZoneId[],
    selectedId: string | null,
  ): void {
    this.editMode = active;
    if (active) {
      this.clearEmptyPlotHover();
    }
    this.draftPlacements = draftPlacements;
    this.unlockedZones = unlockedZones;
    this.selectedPlacementId = selectedId;

    this.world.syncPlacements(draftPlacements);
    this.world.setEditGridVisible(unlockedZones, active);
    this.world.setSprinklerCoverage(
      draftPlacements.filter((p) => p.kind === 'sprinkler'),
      active,
    );
    const selected = active && selectedId
      ? draftPlacements.find((p) => p.id === selectedId) ?? null
      : null;
    this.world.setSelectedPlacement(selected, true);
    if (!active || !selected) {
      this.world.setGhostPreview(null, false);
    } else {
      this.world.setGhostPreview(selected, true);
    }
  }

  goToPreset(id: CameraPresetId): void {
    const preset = CAMERA_PRESETS[id];
    if (!preset) return;
    this.followFarmerCam = Boolean(preset.followFarmer);
    if (this.followFarmerCam) {
      this.camGoalTarget.copy(this.farmer.group.position).add(new THREE.Vector3(0, 1.4, 0));
      this.camGoalPos.copy(this.farmer.group.position).add(new THREE.Vector3(0, 8.5, 12.5));
    } else {
      this.camGoalPos.copy(preset.pos);
      this.camGoalTarget.copy(preset.target);
    }
    this.camLerpActive = true;
    this.callbacks.onPresetChanged?.(id);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);
    if (document.hidden) return;
    const rawDt = Math.min(this.clock.getDelta(), 0.05);
    this.selectionGlow.update(this.clock.elapsedTime);

    if (this.keysDown.size > 0) {
      const panSpeed = 24.0 * rawDt;
      this.camera.getWorldDirection(this.panForward);
      this.panForward.y = 0;
      this.panForward.normalize();
      this.panRight.crossVectors(this.panForward, this.camera.up).normalize();
      const move = new THREE.Vector3();
      if (this.keysDown.has('w') || this.keysDown.has('arrowup')) move.add(this.panForward);
      if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) move.sub(this.panForward);
      if (this.keysDown.has('d') || this.keysDown.has('arrowright')) move.add(this.panRight);
      if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) move.sub(this.panRight);
      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(panSpeed);
        this.camera.position.add(move);
        this.controls.target.add(move);
      }
    }

    if (this.camLerpActive) {
      if (this.followFarmerCam) {
        this.camGoalTarget.copy(this.farmer.group.position).add(new THREE.Vector3(0, 1.4, 0));
        this.camGoalPos.copy(this.farmer.group.position).add(new THREE.Vector3(0, 8.5, 12.5));
      }
      const alpha = 1 - Math.exp(-5.0 * rawDt);
      this.camera.position.lerp(this.camGoalPos, alpha);
      this.controls.target.lerp(this.camGoalTarget, alpha);
      if (!this.followFarmerCam && this.camera.position.distanceTo(this.camGoalPos) < 0.08) {
        this.camLerpActive = false;
      }
    } else if (this.followFarmerCam && this.hasPrevFarmerPos) {
      const dx = this.farmer.group.position.x - this.prevFarmerPos.x;
      const dz = this.farmer.group.position.z - this.prevFarmerPos.z;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
      this.controls.target.x += dx;
      this.controls.target.z += dz;
    }

    this.prevFarmerPos.copy(this.farmer.group.position);
    this.hasPrevFarmerPos = true;

    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -48, 48);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -36, 68);
    this.controls.update();

    this.postFx.updateFocus(this.camera.position.distanceTo(this.controls.target));

    if (this.isPlaying) {
      this.simTime += rawDt;
      this.world.updateAnimations(rawDt, this.simTime, this.timeOfDay, this.rainstorm);
      this.farmer.updateMovement(this.simTime, rawDt, this.camera);
    }

    this.farmer.orientToCamera(this.simTime, this.camera, this.timeOfDay);
    this.renderer.info.reset();
    this.postFx.render();
    const stats = this.perfGuard.recordFrame(performance.now(), this.renderer);
    if (stats) {
      this.lastPerfStats = stats;
      this.callbacks.onPerfStats?.(stats);
    }
  };

  getPerfStats(): {
    geometries: number;
    textures: number;
    drawCalls: number;
    triangles: number;
    fps: number;
  } {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      fps: this.lastPerfStats ? Math.round(this.lastPerfStats.fps) : 60,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    delete (window as unknown as { __valleyPerf?: unknown }).__valleyPerf;
    cancelAnimationFrame(this.rafId);

    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.removeEventListener('start', this.handleControlStart);

    this.controls.dispose();
    this.farmer.dispose();
    this.world.dispose();
    this.outlines.dispose();
    this.selectionGlow.dispose();
    this.textures.disposeAll();
    this.toonGradientMap.dispose();
    this.postFx.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
