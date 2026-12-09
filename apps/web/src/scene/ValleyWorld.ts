import {
  FARM_ZONES,
  STARTER_FOREST_TREES,
  STARTER_PLACEMENTS,
  TILE_SIZE,
  getRotatedFootprint,
  gridToWorld,
  isDecorKind,
  type AnimalPenKind,
  type AnimalPenSnapshot,
  type CropId,
  type DecorKind,
  type OrchardTreeSnapshot,
  type PlacementRecord,
  type PlotCropStage,
  type SprinklerSnapshot,
  type TimeOfDay,
  type VillagerVisitorSnapshot,
  type ZoneId,
} from '@valleyyield/shared';
import * as THREE from 'three';
import {
  buildCargoBoat,
  buildDeliveryTruck,
  buildOrderBoard,
  type DeliveryModelDeps,
} from './DeliveryModels.js';
import type { ValleyTextures } from './pixelTextures.js';
import type { OutlineRegistry, SeededRng } from './toonAndOutlines.js';

export interface StarterPlotEntry {
  id: string;
  label: string;
  group: THREE.Group;
  soilMat: THREE.MeshToonMaterial;
  dryClodMat: THREE.MeshToonMaterial;
  darkClodMat: THREE.MeshToonMaterial;
  dropsInst: THREE.InstancedMesh;
  cropPreviewGroup: THREE.Group;
  stage: PlotCropStage;
  cropId: CropId | null;
  progressBucket: number;
}

export interface WorldRefs {
  worldGroup: THREE.Group;
  clickTargets: THREE.Object3D[];
  starterPlots: Map<string, StarterPlotEntry>;
  glowingWindowMats: THREE.MeshToonMaterial[];
  lanternGlassMats: THREE.MeshToonMaterial[];
  nightPointLights: { light: THREE.PointLight; maxInt: number }[];
  setPlotStage: (
    plotId: string,
    stage: PlotCropStage,
    cropId?: CropId | null,
    progress?: number,
  ) => void;
  setForestTreeStanding: (treeId: string, standing: boolean) => void;
  setBarnRepaired: (repaired: boolean) => void;
  syncAnimalPens: (pens: AnimalPenSnapshot[]) => void;
  syncOrchardTrees: (trees: OrchardTreeSnapshot[]) => void;
  syncVisitors: (visitors: VillagerVisitorSnapshot[]) => void;
  syncPlacements: (placements: PlacementRecord[]) => void;
  movePlacementMesh: (placement: PlacementRecord) => void;
  setEditGridVisible: (unlockedZones: ZoneId[], visible: boolean) => void;
  setSelectedPlacement: (placement: PlacementRecord | null, valid?: boolean) => void;
  setGhostPreview: (placement: PlacementRecord | null, valid: boolean) => void;
  setEmptyPlotHover: (gridX: number | null, gridZ: number | null) => void;
  setSprinklersState: (sprinklers: SprinklerSnapshot[]) => void;
  setSprinklerCoverage: (
    sprinklers: Array<Pick<PlacementRecord, 'gridX' | 'gridZ'>>,
    visible: boolean,
  ) => void;
  setRainstorm: (enabled: boolean) => void;
  setUnlockedZones: (zones: ZoneId[]) => void;
  setSelectedLockedZone: (zoneId: ZoneId | null) => void;
  syncDeliveryState: (
    truckLoadRatio: number,
    boatStatus: 'docked' | 'away',
    boatFilledCrates: number,
    boatTotalCrates: number,
  ) => void;
  triggerTruckDeparture: () => void;
  triggerBoatDeparture: () => void;
  spawnHeart: (pos: THREE.Vector3) => void;
  getTargetWorldPosition: (targetId: string) => THREE.Vector3 | null;
  updateAnimations: (
    dt: number,
    simTime: number,
    timeOfDay: TimeOfDay,
    rainstorm: boolean,
  ) => void;
  dispose: () => void;
}

const WORLD_W = 240;
const WORLD_D = 260;

export function buildValleyWorld(
  scene: THREE.Scene,
  rng: SeededRng,
  toonGradientMap: THREE.DataTexture,
  outlines: OutlineRegistry,
  tex: ValleyTextures,
): WorldRefs {
  const rand = rng.next;
  const randRange = rng.range;

  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const clickTargets: THREE.Object3D[] = [];
  const starterPlots = new Map<string, StarterPlotEntry>();
  const movableGroups = new Map<string, THREE.Group>();
  const swayObjects: { mesh: THREE.Object3D; phase: number; amp: number; speed: number }[] = [];
  const glowingWindowMats: THREE.MeshToonMaterial[] = [];
  const lanternGlassMats: THREE.MeshToonMaterial[] = [];
  const nightPointLights: { light: THREE.PointLight; maxInt: number }[] = [];
  const lilyPads: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  const swimmingDucks: { group: THREE.Group; offset: number; speed: number }[] = [];
  const smokePuffs: { mesh: THREE.Mesh; life: number }[] = [];
  const furnaceEmbers: { mesh: THREE.Mesh; life: number; vx: number; vz: number }[] = [];
  const campfireEmbers: { mesh: THREE.Mesh; life: number; vx: number; vz: number }[] = [];
  const fireflies: { mesh: THREE.Mesh; basePos: THREE.Vector3; phase: number }[] = [];
  const floatingHearts: { sprite: THREE.Sprite; life: number }[] = [];
  const bees: { group: THREE.Group; wing: THREE.Mesh; cx: number; cz: number; phase: number; speed: number }[] = [];
  const butterflies: { group: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; cx: number; cz: number; phase: number }[] = [];
  const laundryItems: { mesh: THREE.Mesh; phase: number }[] = [];
  const fountainDrops: { mesh: THREE.Mesh; angle: number; life: number }[] = [];

  const toonMat = (params: THREE.MeshToonMaterialParameters = {}) =>
    new THREE.MeshToonMaterial({ gradientMap: toonGradientMap, ...params });

  // Ground terrain
  const groundGeo = new THREE.BoxGeometry(WORLD_W, 2.2, WORLD_D);
  const groundTopMat = toonMat({ map: tex.grass });
  const groundSideMat = toonMat({ map: tex.cliff, bumpMap: tex.bumpStone, bumpScale: 0.02 });
  const groundMesh = new THREE.Mesh(groundGeo, [
    groundSideMat,
    groundSideMat,
    groundTopMat,
    groundSideMat,
    groundSideMat,
    groundSideMat,
  ]);
  groundMesh.position.set(0, -1.1, 0);
  groundMesh.receiveShadow = true;
  worldGroup.add(groundMesh);

  // Shared materials
  const pathMat = toonMat({ map: tex.path });
  const pathBorderMat = toonMat({ color: 0xc28538 });
  const logWallMat = toonMat({ map: tex.logs, bumpMap: tex.bumpLogs, bumpScale: 0.02 });
  const woodTrimMat = toonMat({ color: 0x6b3a1b });
  const weatheredWoodMat = toonMat({ color: 0x5c4230 });
  const porchWoodMat = toonMat({ color: 0xb5753d });
  const plankMat = toonMat({ map: tex.woodPlanks });
  const redRoofMat = toonMat({ map: tex.redShingles });
  const brownRoofMat = toonMat({ map: tex.brownShingles });
  const thatchMat = toonMat({ map: tex.thatch });
  const cobbleMat = toonMat({ map: tex.cobble, bumpMap: tex.bumpStone, bumpScale: 0.02 });
  const cliffWallMat = toonMat({ map: tex.cliff, bumpMap: tex.bumpStone, bumpScale: 0.025 });
  const cliffGrassMat = toonMat({ map: tex.grass, color: 0xdff5c4 });
  const barnRedMat = toonMat({ map: tex.barnRed });
  const whiteTrimMat = toonMat({ color: 0xf4efe6 });
  const plasterMat = toonMat({ map: tex.plaster });
  const hayMat = toonMat({ color: 0xf0be3c });
  const metalMat = toonMat({ color: 0x7d8c9e });
  const leafDarkMat = toonMat({ color: 0x358c20 });
  const leafBrightMat = toonMat({ color: 0x62cc33 });
  const carrotMat = toonMat({ color: 0xf27918 });
  const boulderMat = toonMat({ color: 0x9095a0 });
  const darkRockMat = toonMat({ color: 0x737985 });
  const trunkMat = toonMat({ color: 0x7a4622 });

  // Sculpted Dirt Path Network connecting Homestead, Plots, Barn, Forest, Windmill, Mine, Dock, Market
  const dummy = new THREE.Object3D();
  const pathGroup = new THREE.Group();
  worldGroup.add(pathGroup);
  const discGeoTop = new THREE.CylinderGeometry(1, 1.05, 0.06, 10);
  const discGeoRim = new THREE.CylinderGeometry(1.09, 1.12, 0.03, 10);
  const pathBlobs: Array<{ x: number; z: number; r: number }> = [];

  const addPathBlob = (x: number, z: number, r: number) => {
    pathBlobs.push({ x, z, r });
  };

  const addPathLine = (x1: number, z1: number, x2: number, z2: number, r = 1.25, step = 1.1) => {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const count = Math.max(1, Math.ceil(dist / step));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      addPathBlob(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, r);
    }
  };

  const housePos = gridToWorld(-3, -7, 3, 3);
  const wellPos = gridToWorld(1, -2, 2, 2);
  const barnPos = gridToWorld(5, -6, 3, 3);
  const shedPos = gridToWorld(-10, -4, 2, 2);
  const woodpilePos = gridToWorld(-13, -4, 2, 2);

  addPathLine(housePos.x, housePos.z + 3.2, wellPos.x - 1.5, wellPos.z, 1.25);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    addPathBlob(wellPos.x + Math.cos(a) * 2.8, wellPos.z + Math.sin(a) * 2.3, 1.05);
  }
  addPathLine(wellPos.x + 2.2, wellPos.z + 1.2, 13.0, 5.2, 1.35);
  addPathLine(13.0, 5.2, 23.0, 6.5, 1.4);
  addPathLine(28.5, 6.5, 34.0, 8.0, 1.45);
  addPathLine(wellPos.x + 1.2, wellPos.z - 2.2, 4.2, -26.0, 1.2);
  addPathLine(housePos.x - 1.5, housePos.z + 1.8, shedPos.x + 2.4, shedPos.z + 1.5, 1.15);
  addPathLine(shedPos.x - 1.4, shedPos.z + 1.1, woodpilePos.x + 1.2, woodpilePos.z + 1.1, 1.0);
  addPathLine(housePos.x - 2.0, housePos.z + 1.0, -14.0, -12.0, 1.2);
  addPathLine(-14.0, -12.0, -25.0, -18.5, 1.25);
  // Central vertical path from Well down past Forge & the 3 stacked Plot Zones
  addPathLine(wellPos.x - 1.8, wellPos.z + 1.8, -0.5, 64.0, 1.15);
  addPathLine(-0.5, 5.0, -4.5, 5.0, 1.1);
  addPathLine(-0.5, 19.0, -4.5, 19.0, 1.1);
  addPathLine(-0.5, 33.0, -4.5, 33.0, 1.1);
  // Path spurs to Order Board (3.2, 14.8) & Delivery Truck Loading Bay (6.2, 17.5)
  addPathLine(-0.5, 14.8, 3.2, 14.8, 1.05);
  addPathLine(-0.5, 18.2, 6.2, 17.5, 1.25);
  addPathLine(14.0, 6.0, 21.0, 19.5, 1.15);
  addPathLine(15.0, -13.0, 23.0, -14.0, 1.05);

  if (pathBlobs.length > 0) {
    const pathTopInst = new THREE.InstancedMesh(discGeoTop, pathMat, pathBlobs.length);
    const pathRimInst = new THREE.InstancedMesh(discGeoRim, pathBorderMat, pathBlobs.length);
    pathTopInst.receiveShadow = true;
    pathRimInst.receiveShadow = true;
    for (let i = 0; i < pathBlobs.length; i++) {
      const b = pathBlobs[i];
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.r, 1, b.r);
      dummy.position.set(b.x, 0.03, b.z);
      dummy.updateMatrix();
      pathTopInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(b.x, 0.015, b.z);
      dummy.updateMatrix();
      pathRimInst.setMatrixAt(i, dummy.matrix);
    }
    pathTopInst.instanceMatrix.needsUpdate = true;
    pathRimInst.instanceMatrix.needsUpdate = true;
    pathGroup.add(pathTopInst, pathRimInst);
  }

  const createBoulder = (x: number, z: number, r: number, mat = boulderMat, yBase = 0) => {
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat);
    b.position.set(x, yBase + r * 0.56, z);
    b.rotation.set(rand() * 2, rand() * 3, rand() * 2);
    b.scale.set(1.15, 0.85, 1.0);
    b.castShadow = true;
    b.receiveShadow = true;
    outlines.addOutline(b, 1.04);
    worldGroup.add(b);
    return b;
  };

  const createChest = (x: number, z: number, colorHex = 0xa86430, yBase = 0) => {
    const cg = new THREE.Group();
    cg.position.set(x, yBase, z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.72, 0.72), toonMat({ color: colorHex }));
    body.position.y = 0.36;
    body.castShadow = true;
    outlines.addOutline(body, 1.05);
    cg.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.93, 0.1, 0.75), toonMat({ color: 0x3b2314 }));
    band.position.y = 0.46;
    cg.add(band);
    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), toonMat({ color: 0xffd54f }));
    latch.position.set(0, 0.46, 0.38);
    cg.add(latch);
    worldGroup.add(cg);
    return cg;
  };

  const createBarrel = (x: number, z: number, yBase = 0) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.82, 8), toonMat({ color: 0x8a4f25 }));
    b.position.set(x, yBase + 0.41, z);
    b.castShadow = true;
    outlines.addOutline(b, 1.05);
    worldGroup.add(b);
    return b;
  };

  const createStreetLantern = (x: number, z: number, yBase = 0, withLight = true) => {
    const lg = new THREE.Group();
    lg.position.set(x, yBase, z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 0.18), toonMat({ color: 0x3b281c }));
    post.position.y = 1.25;
    post.castShadow = true;
    outlines.addOutline(post, 1.04);
    lg.add(post);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.14), toonMat({ color: 0x3b281c }));
    arm.position.set(0.26, 2.38, 0);
    lg.add(arm);

    const glassMat = toonMat({ color: 0xffe07d, emissive: 0xffae33, emissiveIntensity: 0.5 });
    lanternGlassMats.push(glassMat);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.32), glassMat);
    lamp.position.set(0.5, 2.1, 0);
    outlines.addOutline(lamp, 1.05);
    lg.add(lamp);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 4), toonMat({ color: 0x262930 }));
    cap.position.set(0.5, 2.4, 0);
    cap.rotation.y = Math.PI / 4;
    lg.add(cap);

    if (withLight) {
      const pt = new THREE.PointLight(0xffb44d, 0.0, 12, 1.6);
      pt.position.set(x + 0.5, yBase + 2.2, z);
      scene.add(pt);
      nightPointLights.push({ light: pt, maxInt: 3.0 });
    }
    worldGroup.add(lg);
    return lg;
  };

  const addBuildingWindow = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY = 0,
  ) => {
    const wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.14), woodTrimMat);
    outlines.addOutline(frame, 1.04);
    wg.add(frame);
    const gm = toonMat({ color: 0xffdf70, emissive: 0xffb833, emissiveIntensity: 0.65 });
    glowingWindowMats.push(gm);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), gm);
    glass.position.z = 0.02;
    wg.add(glass);
    const vb = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.19), woodTrimMat);
    vb.position.z = 0.03;
    wg.add(vb);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.19), woodTrimMat);
    hb.position.z = 0.03;
    wg.add(hb);
    parent.add(wg);
  };

  // =========================================================================
  // 1. GRID-SNAPPED MAIN FARMHOUSE (3x3 tiles)
  // =========================================================================
  const houseGroup = new THREE.Group();
  houseGroup.position.set(housePos.x, 0, housePos.z);
  worldGroup.add(houseGroup);

  const houseBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.9, 4.2), logWallMat);
  houseBody.position.set(0, 1.45, 0);
  houseBody.castShadow = true;
  houseBody.receiveShadow = true;
  houseBody.userData = { clickType: 'farmhouse' };
  outlines.addOutline(houseBody, 1.018);
  houseGroup.add(houseBody);

  for (const [cx, cz] of [
    [-2.8, -2.1],
    [2.8, -2.1],
    [-2.8, 2.1],
    [2.8, 2.1],
  ]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.95, 0.45), woodTrimMat);
    post.position.set(cx, 1.48, cz);
    outlines.addOutline(post, 1.025);
    houseGroup.add(post);
  }

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-2.8, 0);
  gableShape.lineTo(2.8, 0);
  gableShape.lineTo(0, 2.45);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 4.2, bevelEnabled: false });
  gableGeo.translate(0, 0, -2.1);
  const gableMesh = new THREE.Mesh(gableGeo, logWallMat);
  gableMesh.position.set(0, 2.9, 0);
  gableMesh.castShadow = true;
  outlines.addOutline(gableMesh, 1.018);
  houseGroup.add(gableMesh);

  const slopeGeo = new THREE.BoxGeometry(4.15, 0.24, 4.9);
  for (const s of [-1, 1]) {
    const sl = new THREE.Mesh(slopeGeo, redRoofMat);
    sl.position.set(s * 1.56, 4.1, 0);
    sl.rotation.z = -s * 0.72;
    sl.castShadow = true;
    outlines.addOutline(sl, 1.018);
    houseGroup.add(sl);
  }
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 4.95), woodTrimMat);
  ridge.position.set(0, 5.45, 0);
  houseGroup.add(ridge);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.88, 2.5, 0.88), cobbleMat);
  chimney.position.set(1.6, 4.7, -0.5);
  chimney.castShadow = true;
  outlines.addOutline(chimney, 1.025);
  houseGroup.add(chimney);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.24, 1.06), cobbleMat);
  chimneyCap.position.set(1.6, 6.0, -0.5);
  houseGroup.add(chimneyCap);

  const leanWall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.75, 2.6), logWallMat);
  leanWall.position.set(-3.55, 0.88, 0.2);
  leanWall.castShadow = true;
  outlines.addOutline(leanWall, 1.02);
  houseGroup.add(leanWall);
  const leanRoof = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.18, 2.95), redRoofMat);
  leanRoof.position.set(-3.6, 1.98, 0.2);
  leanRoof.rotation.z = 0.28;
  leanRoof.castShadow = true;
  outlines.addOutline(leanRoof, 1.02);
  houseGroup.add(leanRoof);
  for (let i = 0; i < 6; i++) {
    const fw = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.72, 6), porchWoodMat);
    fw.rotation.x = Math.PI / 2;
    fw.position.set(-3.75 + (i % 3) * 0.26, 0.16 + Math.floor(i / 3) * 0.24, 1.55);
    houseGroup.add(fw);
  }

  addBuildingWindow(houseGroup, -1.55, 1.55, 2.12, 0.9, 0.82);
  addBuildingWindow(houseGroup, 1.55, 1.55, 2.12, 0.9, 0.82);
  addBuildingWindow(houseGroup, 0.0, 3.75, 2.12, 0.72, 0.72);

  for (const wx of [-1.55, 1.55]) {
    const fb = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.24, 0.28), woodTrimMat);
    fb.position.set(wx, 0.98, 2.26);
    houseGroup.add(fb);
    for (let i = -1; i <= 1; i++) {
      const fl = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.18, 0.18),
        toonMat({ color: i === 0 ? 0xff70a6 : 0xffe45e }),
      );
      fl.position.set(wx + i * 0.28, 1.18, 2.28);
      houseGroup.add(fl);
    }
  }

  const houseWarmLight = new THREE.PointLight(0xffb84d, 0.0, 12, 1.5);
  houseWarmLight.position.set(housePos.x, 2.4, housePos.z + 2.8);
  scene.add(houseWarmLight);
  nightPointLights.push({ light: houseWarmLight, maxInt: 3.6 });

  const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.75, 0.16), toonMat({ color: 0x9e251e }));
  door.position.set(0, 1.1, 2.12);
  door.userData = { clickType: 'farmhouse' };
  outlines.addOutline(door, 1.04);
  houseGroup.add(door);
  clickTargets.push(houseBody, door);
  const porchDeck = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.36, 1.45), porchWoodMat);
  porchDeck.position.set(0, 0.18, 2.8);
  porchDeck.castShadow = true;
  porchDeck.receiveShadow = true;
  outlines.addOutline(porchDeck, 1.02);
  houseGroup.add(porchDeck);
  for (let s = 0; s < 3; s++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.36), porchWoodMat);
    step.position.set(0, 0.26 - s * 0.09, 3.6 + s * 0.28);
    outlines.addOutline(step, 1.03);
    houseGroup.add(step);
  }
  const mbPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.14), woodTrimMat);
  mbPost.position.set(-1.8, 0.4, 4.0);
  houseGroup.add(mbPost);
  const mbBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.32), porchWoodMat);
  mbBox.position.set(-1.8, 0.85, 4.0);
  outlines.addOutline(mbBox, 1.05);
  houseGroup.add(mbBox);

  // Clothesline left of Farmhouse
  {
    const cl = new THREE.Group();
    cl.position.set(housePos.x - 6.5, 0, housePos.z + 0.5);
    for (const lx of [-1.8, 1.8]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.1, 0.14), woodTrimMat);
      p.position.set(lx, 1.05, 0);
      cl.add(p);
    }
    const line = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.04, 0.04), whiteTrimMat);
    line.position.y = 1.95;
    cl.add(line);
    const colors = [0xff6b8b, 0x6ec6ff, 0xfff08a, 0x9ce874];
    for (let i = 0; i < 4; i++) {
      const item = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.06), toonMat({ color: colors[i] }));
      item.position.set(-1.2 + i * 0.8, 1.6, 0);
      outlines.addOutline(item, 1.04);
      cl.add(item);
      laundryItems.push({ mesh: item, phase: i * 1.4 });
    }
    worldGroup.add(cl);
  }

  // Wooden Rain Barrel beside Farmhouse (passive free water collector)
  {
    const rbGroup = new THREE.Group();
    rbGroup.position.set(housePos.x + 3.6, 0, housePos.z + 1.4);
    const barrelBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.56, 0.48, 1.05, 10),
      porchWoodMat,
    );
    barrelBody.position.y = 0.525;
    barrelBody.castShadow = true;
    barrelBody.receiveShadow = true;
    barrelBody.userData = { clickType: 'rain_barrel' };
    outlines.addOutline(barrelBody, 1.04);
    rbGroup.add(barrelBody);

    for (const bandY of [0.25, 0.8]) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.54, 0.09, 10), metalMat);
      band.position.y = bandY;
      band.userData = { clickType: 'rain_barrel' };
      rbGroup.add(band);
    }

    const barrelWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.49, 0.49, 0.06, 10),
      toonMat({ color: 0x3594f2 }),
    );
    barrelWater.position.y = 1.03;
    barrelWater.userData = { clickType: 'rain_barrel' };
    rbGroup.add(barrelWater);

    clickTargets.push(barrelBody, barrelWater);
    worldGroup.add(rbGroup);
  }

  // =========================================================================
  // 2. GRID-SNAPPED CENTRAL STONE WELL (2x2 tiles, Clickable Mini-Game Hub)
  // =========================================================================
  {
    const wg = new THREE.Group();
    wg.position.set(wellPos.x, 0, wellPos.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 1.0, 10), cobbleMat);
    base.position.y = 0.5;
    base.castShadow = true;
    base.receiveShadow = true;
    outlines.addOutline(base, 1.025);
    base.userData = { clickType: 'well' };
    wg.add(base);
    clickTargets.push(base);

    const wat = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.08, 10), toonMat({ color: 0x2659a8 }));
    wat.position.y = 0.98;
    wat.userData = { clickType: 'well' };
    wg.add(wat);
    clickTargets.push(wat);

    for (const sx of [-0.82, 0.82]) {
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.18), woodTrimMat);
      wp.position.set(sx, 1.6, 0);
      wg.add(wp);
    }
    for (const s of [-1, 1]) {
      const wr = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 2.0), brownRoofMat);
      wr.position.set(s * 0.58, 2.55, 0);
      wr.rotation.z = -s * 0.58;
      wr.castShadow = true;
      outlines.addOutline(wr, 1.03);
      wr.userData = { clickType: 'well' };
      wg.add(wr);
      clickTargets.push(wr);
    }
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), hayMat);
    rope.position.y = 1.42;
    wg.add(rope);
    const bkt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.38, 7), toonMat({ color: 0x527fa8 }));
    bkt.position.set(-1.4, 0.19, 0.4);
    outlines.addOutline(bkt, 1.05);
    wg.add(bkt);
    worldGroup.add(wg);
  }

  // =========================================================================
  // 3. GRID-SNAPPED STARTER SHED (2x2 tiles, Cap: 25)
  // =========================================================================
  {
    const sg = new THREE.Group();
    sg.position.set(shedPos.x, 0, shedPos.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.2, 3.2), plankMat);
    body.position.y = 1.1;
    body.castShadow = true;
    body.receiveShadow = true;
    outlines.addOutline(body, 1.02);
    sg.add(body);
    for (const s of [-1, 1]) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.18, 3.6), brownRoofMat);
      roof.position.set(s * 0.92, 2.58, 0);
      roof.rotation.z = -s * 0.56;
      roof.castShadow = true;
      outlines.addOutline(roof, 1.02);
      sg.add(roof);
    }
    const sDoor = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.65, 0.14), woodTrimMat);
    sDoor.position.set(0, 0.85, 1.62);
    outlines.addOutline(sDoor, 1.03);
    sg.add(sDoor);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.42, 0.1), toonMat({ color: 0xf0c97d }));
    sign.position.set(0, 1.95, 1.65);
    sg.add(sign);

    body.userData = { clickType: 'shed', placementId: 'starter_shed' };
    sDoor.userData = { clickType: 'shed', placementId: 'starter_shed' };
    clickTargets.push(body, sDoor);
    movableGroups.set('starter_shed', sg);
    worldGroup.add(sg);
  }

  // =========================================================================
  // 3b. DEDICATED WOODPILE STORAGE SHELTER (West of Shed, separate from Shed)
  // =========================================================================
  {
    const wg = new THREE.Group();
    wg.position.set(woodpilePos.x, 0, woodpilePos.z);

    // Timber base platform
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 2.3), porchWoodMat);
    base.position.y = 0.12;
    base.castShadow = true;
    base.receiveShadow = true;
    outlines.addOutline(base, 1.02);
    wg.add(base);

    // 4 corner posts supporting slanted log shelter roof
    for (const [px, pz, h] of [
      [-1.4, -0.95, 2.15],
      [1.4, -0.95, 2.15],
      [-1.4, 0.95, 1.85],
      [1.4, 0.95, 1.85],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, h, 0.18), woodTrimMat);
      post.position.set(px, h * 0.5 + 0.12, pz);
      post.castShadow = true;
      outlines.addOutline(post, 1.03);
      wg.add(post);
    }

    // Slanted wooden shelter roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.16, 2.65), brownRoofMat);
    roof.position.set(0, 2.15, 0);
    roof.rotation.x = 0.14;
    roof.castShadow = true;
    outlines.addOutline(roof, 1.02);
    wg.add(roof);

    // 3-row pyramid of firewood logs stacked under the shelter
    const logGeo = new THREE.CylinderGeometry(0.24, 0.24, 1.75, 8);
    logGeo.rotateX(Math.PI * 0.5);
    const logEndMat = toonMat({ color: 0xe6b475 });
    const logMats = [logWallMat, logWallMat, logEndMat];
    const rows = [
      { y: 0.48, count: 5 },
      { y: 0.9, count: 4 },
      { y: 1.32, count: 3 },
    ];
    for (const row of rows) {
      const startX = -((row.count - 1) * 0.5) * 0.5;
      for (let i = 0; i < row.count; i++) {
        const logMesh = new THREE.Mesh(logGeo, logMats);
        logMesh.position.set(startX + i * 0.5, row.y, 0);
        logMesh.castShadow = true;
        outlines.addOutline(logMesh, 1.03);
        wg.add(logMesh);
      }
    }

    // Generous hitbox over stacked logs for easy clicking
    const logHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.45, 1.9),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    logHitbox.position.set(0, 0.92, 0);
    wg.add(logHitbox);

    base.userData = { clickType: 'woodpile' };
    roof.userData = { clickType: 'woodpile' };
    logHitbox.userData = { clickType: 'woodpile' };
    clickTargets.push(base, roof, logHitbox);

    worldGroup.add(wg);
  }

  // =========================================================================
  // 4. GRID-SNAPPED 3 UNLOCKED STARTER 2x2 DIRT PLOTS (TILE_SIZE = 2.0)
  // =========================================================================
  const bedSize = 3.44;
  const modBedGeo = new THREE.PlaneGeometry(bedSize, bedSize, 32, 32);
  modBedGeo.rotateX(-Math.PI / 2);
  const posAttr = modBedGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const uZ = (vz + bedSize * 0.5) / bedSize;
    const ridgeWave = Math.sin(uZ * Math.PI * 8 - Math.PI * 0.5) * 0.5 + 0.5;
    const micro = Math.sin(vx * 5.5 + vz * 3.2) * 0.008;
    const edgeFadeX = 1.0 - Math.pow(Math.abs(vx) / (bedSize * 0.5), 6);
    const edgeFadeZ = 1.0 - Math.pow(Math.abs(vz) / (bedSize * 0.5), 6);
    posAttr.setY(i, (ridgeWave * 0.055 + micro) * Math.max(0, edgeFadeX * edgeFadeZ));
  }
  modBedGeo.computeVertexNormals();

  const modBaseMat = toonMat({ map: tex.cliff, bumpMap: tex.bumpStone, bumpScale: 0.02 });
  const modRailMat = toonMat({ map: tex.woodPlanks });
  const modCornerMat = toonMat({ map: tex.cobble });
  const modNailMat = toonMat({ color: 0x3b2a1e });
  const modDewMat = new THREE.MeshBasicMaterial({ color: 0x9be4ff });

  const starterPlotPlacements = STARTER_PLACEMENTS.filter((p) => p.kind === 'dirt_plot');

  const witheredMat = toonMat({ color: 0x544029 });
  const seedMoundMat = toonMat({ color: 0x9b703c });
  const matureCropColors: Record<CropId, number> = {
    wheat: 0xf0be3c,
    potato: 0xc98e46,
    tomato: 0xe62b22,
    carrot: 0xf27918,
    strawberry: 0xe62b4d,
    corn: 0xffd633,
    pumpkin: 0xff771a,
    sugarcane: 0x7be055,
    golden_berry: 0xffdf4d,
    cotton: 0xf5f7fa,
    sunflower: 0xffd92b,
  };
  const matureCropMats: Record<CropId, THREE.MeshToonMaterial> = {
    wheat: toonMat({ color: matureCropColors.wheat }),
    potato: toonMat({ color: matureCropColors.potato }),
    tomato: toonMat({ color: matureCropColors.tomato }),
    carrot: toonMat({ color: matureCropColors.carrot }),
    strawberry: toonMat({ color: matureCropColors.strawberry }),
    corn: toonMat({ color: matureCropColors.corn }),
    pumpkin: toonMat({ color: matureCropColors.pumpkin }),
    sugarcane: toonMat({ color: matureCropColors.sugarcane }),
    golden_berry: toonMat({ color: matureCropColors.golden_berry }),
    cotton: toonMat({ color: matureCropColors.cotton }),
    sunflower: toonMat({ color: matureCropColors.sunflower }),
  };

  const divotGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.018, 8);
  const clodGeo = new THREE.DodecahedronGeometry(0.064, 0);
  const dewGeo = new THREE.BoxGeometry(0.055, 0.03, 0.055);
  const cropSeedGeo = new THREE.CylinderGeometry(0.07, 0.12, 0.08, 6);
  const cropSproutGeo = new THREE.ConeGeometry(0.09, 0.24, 5);
  const cropMidStemGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.44, 6);
  const cropMidLeafGeo = new THREE.DodecahedronGeometry(0.16, 0);
  const cropWitheredGeo = new THREE.BoxGeometry(0.12, 0.32, 0.12);
  const cropWheatStalkGeo = new THREE.CylinderGeometry(0.04, 0.07, 0.72, 5);
  const cropWheatHeadGeo = new THREE.ConeGeometry(0.11, 0.28, 6);
  const cropBushGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const cropFruitGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const cropCarrotRootGeo = new THREE.ConeGeometry(0.11, 0.34, 6);
  const cropCarrotTopGeo = new THREE.ConeGeometry(0.14, 0.28, 5);
  const cropCornStalkGeo = new THREE.CylinderGeometry(0.06, 0.09, 1.02, 6);
  const cropCornCobGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 6);
  const cropPumpkinGeo = new THREE.SphereGeometry(0.24, 8, 6);
  const cropPumpkinStemGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.14, 5);

  const addGridInst = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    yPos: number,
    rotZ = 0,
    offsetX = 0,
    offsetZ = 0,
    scaleX = 1,
    scaleY = 1,
    scaleZ = 1,
    castShadow = false,
  ) => {
    const slotStep = 0.82;
    const startCoord = -1.5 * slotStep;
    const inst = new THREE.InstancedMesh(geo, mat, 16);
    inst.castShadow = castShadow;
    let idx = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        dummy.position.set(
          startCoord + c * slotStep + offsetX,
          yPos,
          startCoord + r * slotStep + offsetZ,
        );
        dummy.rotation.set(0, 0, rotZ);
        dummy.scale.set(scaleX, scaleY, scaleZ);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
  };

  const rebuildPlotCropPreview = (entry: StarterPlotEntry) => {
    while (entry.cropPreviewGroup.children.length > 0) {
      const child = entry.cropPreviewGroup.children[0];
      entry.cropPreviewGroup.remove(child);
    }
    entry.cropPreviewGroup.rotation.z = 0;
    if (entry.stage === 'empty') return;

    if (entry.stage === 'planted_dry') {
      addGridInst(entry.cropPreviewGroup, cropSeedGeo, seedMoundMat, 0.04);
      return;
    }

    if (entry.stage === 'planted_wet') {
      if (entry.progressBucket === 0) {
        addGridInst(entry.cropPreviewGroup, cropSproutGeo, leafBrightMat, 0.12);
      } else {
        addGridInst(entry.cropPreviewGroup, cropMidStemGeo, leafDarkMat, 0.22);
        addGridInst(entry.cropPreviewGroup, cropMidLeafGeo, leafBrightMat, 0.44);
      }
      return;
    }

    if (entry.stage === 'withered') {
      addGridInst(entry.cropPreviewGroup, cropWitheredGeo, witheredMat, 0.14, 0.55);
      return;
    }

    const cropId = entry.cropId ?? 'wheat';
    const mat = matureCropMats[cropId];
    switch (cropId) {
      case 'wheat':
        addGridInst(entry.cropPreviewGroup, cropWheatStalkGeo, mat, 0.36, 0, 0, 0, 1, 1, 1, true);
        addGridInst(entry.cropPreviewGroup, cropWheatHeadGeo, mat, 0.78, 0, 0, 0, 1, 1, 1, true);
        break;
      case 'potato':
        addGridInst(entry.cropPreviewGroup, cropBushGeo, leafDarkMat, 0.22, 0, 0, 0, 1, 0.75, 1, true);
        addGridInst(entry.cropPreviewGroup, cropFruitGeo, mat, 0.1, 0, 0.12, 0.1, 1.15, 0.8, 1, false);
        break;
      case 'tomato':
        addGridInst(entry.cropPreviewGroup, cropBushGeo, leafBrightMat, 0.3, 0, 0, 0, 1, 1.15, 1, true);
        addGridInst(entry.cropPreviewGroup, cropFruitGeo, mat, 0.36, 0, 0.12, 0.08, 1, 1, 1, false);
        break;
      case 'carrot':
        addGridInst(entry.cropPreviewGroup, cropCarrotRootGeo, mat, 0.16, Math.PI, 0, 0, 1, 1, 1, true);
        addGridInst(entry.cropPreviewGroup, cropCarrotTopGeo, leafBrightMat, 0.42, 0, 0, 0, 1, 1, 1, false);
        break;
      case 'corn':
        addGridInst(entry.cropPreviewGroup, cropCornStalkGeo, leafDarkMat, 0.51, 0, 0, 0, 1, 1, 1, true);
        addGridInst(entry.cropPreviewGroup, cropCornCobGeo, mat, 0.68, 0.25, 0.1, 0, 1, 1, 1, true);
        break;
      case 'pumpkin':
        addGridInst(entry.cropPreviewGroup, cropPumpkinGeo, mat, 0.2, 0, 0, 0, 1.1, 0.85, 1.1, true);
        addGridInst(entry.cropPreviewGroup, cropPumpkinStemGeo, leafDarkMat, 0.42, 0, 0, 0, 1, 1, 1, false);
        break;
      case 'golden_berry':
        addGridInst(entry.cropPreviewGroup, cropBushGeo, leafDarkMat, 0.32, 0, 0, 0, 1.05, 1.1, 1.05, true);
        addGridInst(entry.cropPreviewGroup, cropFruitGeo, mat, 0.42, 0, 0.11, 0.09, 1.1, 1.1, 1.1, false);
        break;
      case 'strawberry':
        addGridInst(entry.cropPreviewGroup, cropBushGeo, leafBrightMat, 0.22, 0, 0, 0, 1.0, 0.8, 1.0, true);
        addGridInst(entry.cropPreviewGroup, cropFruitGeo, mat, 0.28, 0, 0.1, 0.08, 0.9, 0.9, 0.9, false);
        break;
      case 'sugarcane':
        addGridInst(entry.cropPreviewGroup, cropCornStalkGeo, mat, 0.48, 0.05, 0, 0, 1.1, 1.15, 1.1, true);
        addGridInst(entry.cropPreviewGroup, cropWheatStalkGeo, leafBrightMat, 0.45, -0.08, 0.12, 0.05, 1, 1, 1, false);
        break;
      case 'cotton':
        addGridInst(entry.cropPreviewGroup, cropMidStemGeo, leafDarkMat, 0.26, 0, 0, 0, 1, 1, 1, false);
        addGridInst(entry.cropPreviewGroup, cropBushGeo, mat, 0.48, 0, 0, 0, 0.95, 0.85, 0.95, true);
        break;
      case 'sunflower':
        addGridInst(entry.cropPreviewGroup, cropCornStalkGeo, leafBrightMat, 0.46, 0, 0, 0, 1, 0.95, 1, true);
        addGridInst(entry.cropPreviewGroup, cropFruitGeo, mat, 0.92, 0, 0, 0.05, 1.5, 1.5, 0.8, true);
        break;
    }
  };

  const setPlotStage = (
    plotId: string,
    stage: PlotCropStage,
    cropId: CropId | null = null,
    progress = 0,
  ) => {
    const entry = starterPlots.get(plotId);
    if (!entry) return;
    const nextBucket = stage === 'planted_wet' && progress >= 0.5 ? 1 : 0;
    const changed =
      entry.stage !== stage || entry.cropId !== cropId || entry.progressBucket !== nextBucket;
    entry.stage = stage;
    entry.cropId = cropId;
    entry.progressBucket = nextBucket;

    const watered = stage === 'planted_wet' || stage === 'mature';
    entry.soilMat.map = watered ? tex.soilWet : tex.soil;
    entry.soilMat.needsUpdate = true;
    entry.dryClodMat.color.setHex(watered ? 0x5c3116 : 0x995c30);
    entry.darkClodMat.color.setHex(watered ? 0x331909 : 0x613315);
    entry.dropsInst.visible = watered;
    if (changed || entry.cropPreviewGroup.children.length === 0) {
      rebuildPlotCropPreview(entry);
    }
  };

  const createDirtPlotEntry = (p: PlacementRecord, idx: number) => {
    if (starterPlots.has(p.id)) return;
    const plotSize = p.footprintW * TILE_SIZE; // 4.0
    const worldCenter = gridToWorld(p.gridX, p.gridZ, p.footprintW, p.footprintD);
    const plotGroup = new THREE.Group();
    plotGroup.position.set(worldCenter.x, 0, worldCenter.z);

    const baseH = 0.24;
    const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(plotSize, baseH, plotSize), modBaseMat);
    baseMesh.position.y = baseH * 0.5;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    outlines.addOutline(baseMesh, 1.015);
    plotGroup.add(baseMesh);

    const dryClodMat = toonMat({ color: 0x995c30 });
    const darkClodMat = toonMat({ color: 0x613315 });
    const plotSoilMat = toonMat({
      map: tex.soil,
      bumpMap: tex.bumpSoil,
      bumpScale: 0.032,
    });

    const bedMesh = new THREE.Mesh(modBedGeo, plotSoilMat);
    bedMesh.position.y = baseH + 0.005;
    bedMesh.receiveShadow = true;
    bedMesh.castShadow = true;
    plotGroup.add(bedMesh);

    const railThick = 0.28;
    const railHeight = 0.14;
    const railLen = plotSize - 0.16;
    const railY = baseH + railHeight * 0.5 - 0.01;
    const off = (plotSize - railThick) * 0.5;

    for (const rc of [
      { x: 0, z: -off, w: railLen, d: railThick },
      { x: 0, z: off, w: railLen, d: railThick },
      { x: -off, z: 0, w: railThick, d: railLen },
      { x: off, z: 0, w: railThick, d: railLen },
    ]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rc.w, railHeight, rc.d), modRailMat);
      rail.position.set(rc.x, railY, rc.z);
      rail.castShadow = true;
      rail.receiveShadow = true;
      outlines.addOutline(rail, 1.02);
      plotGroup.add(rail);

      const lipW = rc.w > rc.d ? rc.w - railThick : 0.05;
      const lipD = rc.d > rc.w ? rc.d - railThick : 0.05;
      const lip = new THREE.Mesh(new THREE.BoxGeometry(lipW, railHeight * 0.85, lipD), woodTrimMat);
      lip.position.set(
        rc.x - Math.sign(rc.x) * (railThick * 0.46),
        railY - 0.01,
        rc.z - Math.sign(rc.z) * (railThick * 0.46),
      );
      plotGroup.add(lip);
    }

    const cOff = (plotSize - 0.34) * 0.5;
    for (const [cx, cz] of [
      [-cOff, -cOff],
      [cOff, -cOff],
      [-cOff, cOff],
      [cOff, cOff],
    ]) {
      const cornerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.36), modCornerMat);
      cornerBlock.position.set(cx, baseH + 0.08, cz);
      cornerBlock.castShadow = true;
      cornerBlock.receiveShadow = true;
      outlines.addOutline(cornerBlock, 1.03);
      plotGroup.add(cornerBlock);

      const stud = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.08), modNailMat);
      stud.position.set(cx, baseH + 0.19, cz);
      plotGroup.add(stud);
    }

    const divotInst = new THREE.InstancedMesh(divotGeo, darkClodMat, 16);
    divotInst.receiveShadow = true;
    const dropsInst = new THREE.InstancedMesh(dewGeo, modDewMat, 16);
    dropsInst.visible = false;
    const clodMatrices: THREE.Matrix4[] = [];

    const slotStep = 0.82;
    const startCoord = -1.5 * slotStep;
    let slotIdx = 0;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const sx = startCoord + c * slotStep;
        const sz = startCoord + r * slotStep;

        dummy.position.set(sx, baseH + 0.052, sz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        divotInst.setMatrixAt(slotIdx, dummy.matrix);

        const ox = sx + randRange(-0.24, 0.24);
        const oz = sz + randRange(-0.16, 0.16);
        if (Math.hypot(ox - sx, oz - sz) >= 0.15) {
          dummy.position.set(ox, baseH + 0.048, oz);
          dummy.rotation.set(rand() * 2, rand() * 3, rand() * 2);
          dummy.scale.set(1.2, 0.72, 1.0);
          dummy.updateMatrix();
          clodMatrices.push(dummy.matrix.clone());
        }

        dummy.position.set(sx + randRange(-0.18, 0.18), baseH + 0.065, sz + randRange(-0.18, 0.18));
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dropsInst.setMatrixAt(slotIdx, dummy.matrix);
        slotIdx += 1;
      }
    }
    divotInst.instanceMatrix.needsUpdate = true;
    dropsInst.instanceMatrix.needsUpdate = true;
    plotGroup.add(divotInst, dropsInst);

    if (clodMatrices.length > 0) {
      const clodInst = new THREE.InstancedMesh(clodGeo, dryClodMat, clodMatrices.length);
      for (let i = 0; i < clodMatrices.length; i++) {
        clodInst.setMatrixAt(i, clodMatrices[i]);
      }
      clodInst.instanceMatrix.needsUpdate = true;
      plotGroup.add(clodInst);
    }

    const cropPreviewGroup = new THREE.Group();
    cropPreviewGroup.position.y = baseH + 0.04;
    plotGroup.add(cropPreviewGroup);

    const entry: StarterPlotEntry = {
      id: p.id,
      label: `Plot #${idx + 1}`,
      group: plotGroup,
      soilMat: plotSoilMat,
      dryClodMat,
      darkClodMat,
      dropsInst,
      cropPreviewGroup,
      stage: 'empty',
      cropId: null,
      progressBucket: 0,
    };
    starterPlots.set(p.id, entry);

    bedMesh.userData = { clickType: 'starterPlot', plotId: p.id, placementId: p.id };
    baseMesh.userData = { clickType: 'starterPlot', plotId: p.id, placementId: p.id };
    clickTargets.push(bedMesh, baseMesh);

    movableGroups.set(p.id, plotGroup);
    worldGroup.add(plotGroup);
  };

  interface SprinklerEntry {
    id: string;
    group: THREE.Group;
    head: THREE.Group;
    waterRing: THREE.Mesh;
    waterRingMat: THREE.MeshToonMaterial;
    warningSprite: THREE.Sprite;
    hasWater: boolean;
  }
  const sprinklerEntries = new Map<string, SprinklerEntry>();
  const spStoneMat = toonMat({ color: 0x7b828c });
  const spMetalMat = toonMat({ color: 0x4b5563 });
  const spBrassMat = toonMat({ color: 0xd99b38 });

  const createSprinklerEntry = (p: PlacementRecord) => {
    if (sprinklerEntries.has(p.id)) return;
    const worldCenter = gridToWorld(p.gridX, p.gridZ, p.footprintW, p.footprintD);
    const spGroup = new THREE.Group();
    spGroup.position.set(worldCenter.x, 0, worldCenter.z);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.96), spStoneMat);
    base.position.y = 0.07;
    base.castShadow = true;
    base.receiveShadow = true;
    outlines.addOutline(base, 1.03);
    spGroup.add(base);

    const waterRingMat = toonMat({ color: 0x64748b });
    const waterRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.29, 0.2, 10),
      waterRingMat,
    );
    waterRing.position.y = 0.24;
    waterRing.castShadow = true;
    outlines.addOutline(waterRing, 1.04);
    spGroup.add(waterRing);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.38, 8), spMetalMat);
    pipe.position.y = 0.5;
    pipe.castShadow = true;
    outlines.addOutline(pipe, 1.04);
    spGroup.add(pipe);

    const head = new THREE.Group();
    head.position.y = 0.72;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 8), spBrassMat);
    outlines.addOutline(cap, 1.05);
    head.add(cap);

    const armX = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.07, 0.07), spBrassMat);
    const armZ = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.68), spBrassMat);
    head.add(armX, armZ);
    spGroup.add(head);

    const warningSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex.warningSign,
        transparent: true,
        depthTest: false,
      }),
    );
    warningSprite.position.set(0, 1.38, 0);
    warningSprite.scale.set(0.7, 0.7, 1);
    warningSprite.visible = false;
    warningSprite.renderOrder = 10;
    spGroup.add(warningSprite);

    const clickMeta = { clickType: 'sprinkler', sprinklerId: p.id, placementId: p.id };
    base.userData = clickMeta;
    waterRing.userData = clickMeta;
    pipe.userData = clickMeta;
    cap.userData = clickMeta;
    clickTargets.push(base, waterRing, pipe, cap);

    sprinklerEntries.set(p.id, {
      id: p.id,
      group: spGroup,
      head,
      waterRing,
      waterRingMat,
      warningSprite,
      hasWater: false,
    });
    movableGroups.set(p.id, spGroup);
    worldGroup.add(spGroup);
  };

  const decorEntries = new Map<string, THREE.Group>();
  const decorWoodMat = toonMat({ color: 0xf4efe6 });
  const decorSoilMat = toonMat({ color: 0x6b4325 });
  const decorPetalMat = toonMat({ color: 0xf43f5e });
  const decorGoldMat = toonMat({ color: 0xfbbf24 });
  const decorStrawMat = toonMat({ color: 0xd99b26 });
  const decorStoneMat = toonMat({ color: 0x8b939c });
  const decorWaterMat = toonMat({ color: 0x4aa8ff });
  const decorLanternGlassMat = toonMat({
    color: 0xffe07d,
    emissive: 0xffae33,
    emissiveIntensity: 0.45,
  });
  lanternGlassMats.push(decorLanternGlassMat);

  const createDecorEntry = (p: PlacementRecord) => {
    if (decorEntries.has(p.id)) return;
    const kind = p.kind as DecorKind;
    const center = gridToWorld(p.gridX, p.gridZ, p.footprintW, p.footprintD);
    const grp = new THREE.Group();
    grp.position.set(center.x, 0, center.z);

    const addPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      outlines.addOutline(m, 1.04);
      m.userData = { clickType: 'decor', placementId: p.id, decorKind: kind };
      grp.add(m);
      return m;
    };

    if (kind === 'decor_flower_bed') {
      addPart(new THREE.BoxGeometry(1.1, 0.18, 0.9), decorSoilMat, 0, 0.09, 0);
      addPart(new THREE.DodecahedronGeometry(0.18, 0), decorPetalMat, -0.28, 0.28, -0.14);
      addPart(new THREE.DodecahedronGeometry(0.18, 0), decorGoldMat, 0.02, 0.3, 0.16);
      addPart(new THREE.DodecahedronGeometry(0.18, 0), decorPetalMat, 0.3, 0.27, -0.08);
    } else if (kind === 'decor_picket_fence') {
      addPart(new THREE.BoxGeometry(1.5, 0.12, 0.14), decorWoodMat, 0, 0.56, 0);
      addPart(new THREE.BoxGeometry(1.5, 0.12, 0.14), decorWoodMat, 0, 0.26, 0);
      for (const px of [-0.52, -0.18, 0.18, 0.52]) {
        addPart(new THREE.BoxGeometry(0.16, 0.78, 0.18), decorWoodMat, px, 0.39, 0);
      }
    } else if (kind === 'decor_hay_bale') {
      addPart(new THREE.BoxGeometry(1.05, 0.65, 0.85), decorStrawMat, 0, 0.325, 0);
      addPart(new THREE.BoxGeometry(0.82, 0.45, 0.65), decorGoldMat, 0.04, 0.84, 0);
    } else if (kind === 'decor_stone_lantern') {
      addPart(new THREE.BoxGeometry(0.65, 0.22, 0.65), decorStoneMat, 0, 0.11, 0);
      addPart(new THREE.CylinderGeometry(0.14, 0.18, 0.65, 6), decorStoneMat, 0, 0.54, 0);
      addPart(new THREE.BoxGeometry(0.38, 0.36, 0.38), decorLanternGlassMat, 0, 1.02, 0);
      addPart(new THREE.ConeGeometry(0.42, 0.26, 4), decorStoneMat, 0, 1.32, 0);
    } else if (kind === 'decor_scarecrow') {
      addPart(new THREE.CylinderGeometry(0.08, 0.1, 1.45, 6), decorWoodMat, 0, 0.72, 0);
      addPart(new THREE.BoxGeometry(1.15, 0.12, 0.12), decorWoodMat, 0, 1.1, 0);
      addPart(new THREE.BoxGeometry(0.46, 0.52, 0.3), decorPetalMat, 0, 1.02, 0);
      addPart(new THREE.BoxGeometry(0.38, 0.38, 0.38), decorGoldMat, 0, 1.44, 0);
      addPart(new THREE.ConeGeometry(0.38, 0.24, 6), decorStrawMat, 0, 1.72, 0);
    } else if (kind === 'decor_fountain') {
      addPart(new THREE.CylinderGeometry(0.84, 0.9, 0.28, 10), decorStoneMat, 0, 0.14, 0);
      addPart(new THREE.CylinderGeometry(0.68, 0.68, 0.08, 10), decorWaterMat, 0, 0.28, 0);
      addPart(new THREE.CylinderGeometry(0.22, 0.28, 0.65, 8), decorStoneMat, 0, 0.58, 0);
      addPart(new THREE.CylinderGeometry(0.42, 0.26, 0.18, 8), decorStoneMat, 0, 0.96, 0);
    }

    decorEntries.set(p.id, grp);
    movableGroups.set(p.id, grp);
    worldGroup.add(grp);
  };

  const setSprinklersState = (sprinklers: SprinklerSnapshot[]) => {
    const byId = new Map(sprinklers.map((s) => [s.sprinklerId, s]));
    for (const [id, entry] of sprinklerEntries.entries()) {
      const snap = byId.get(id);
      const hasWater = Boolean(snap && snap.waterStored > 0);
      entry.hasWater = hasWater;
      entry.waterRingMat.color.setHex(hasWater ? 0x38bdf8 : 0x64748b);
      entry.warningSprite.visible = Boolean(snap?.insufficientWater);
    }
  };

  starterPlotPlacements.forEach((p, idx) => {
    createDirtPlotEntry(p, idx);
  });

  // Subtle outer perimeter outline on unlocked Zone 1 in normal mode (inner grid only in Edit Mode)
  {
    const z = FARM_ZONES.starter_yard;
    const x0 = z.minX * TILE_SIZE;
    const x1 = (z.maxX + 1) * TILE_SIZE;
    const z0 = z.minZ * TILE_SIZE;
    const z1 = (z.maxZ + 1) * TILE_SIZE;
    const outlinePts = [
      x0, 0.06, z0, x1, 0.06, z0,
      x1, 0.06, z0, x1, 0.06, z1,
      x1, 0.06, z1, x0, 0.06, z1,
      x0, 0.06, z1, x0, 0.06, z0,
    ];
    const outlineGeo = new THREE.BufferGeometry();
    outlineGeo.setAttribute('position', new THREE.Float32BufferAttribute(outlinePts, 3));
    const outlineMat = new THREE.LineBasicMaterial({
      color: 0xfff5c2,
      transparent: true,
      opacity: 0.45,
    });
    worldGroup.add(new THREE.LineSegments(outlineGeo, outlineMat));
  }

  // =========================================================================
  // 5. LOCKED EXPANSION ZONE CORNER MARKERS (Visual Boundary Stakes)
  // =========================================================================
  const stakeMat = toonMat({ color: 0x7d4c26 });
  const ropeMat = toonMat({ color: 0xd9b36c });
  const lockedZoneGroups = new Map<ZoneId, THREE.Group>();
  const lockedZoneGlows = new Map<
    ZoneId,
    { fill: THREE.Mesh; fillMat: THREE.MeshBasicMaterial; edge: THREE.LineSegments; edgeMat: THREE.LineBasicMaterial; active: boolean }
  >();
  const lockedZoneHitMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  for (const zone of Object.values(FARM_ZONES)) {
    if (zone.unlockedByDefault) continue;
    const zoneGroup = new THREE.Group();
    const minWorld = gridToWorld(zone.minX, zone.minZ, 0, 0);
    const maxWorld = gridToWorld(zone.maxX + 1, zone.maxZ + 1, 0, 0);
    const corners: [number, number][] = [
      [minWorld.x, minWorld.z],
      [maxWorld.x, minWorld.z],
      [maxWorld.x, maxWorld.z],
      [minWorld.x, maxWorld.z],
    ];
    for (let i = 0; i < 4; i++) {
      const [cx, cz] = corners[i];
      const [nx, nz] = corners[(i + 1) % 4];
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), stakeMat);
      stake.position.set(cx, 0.36, cz);
      outlines.addOutline(stake, 1.04);
      zoneGroup.add(stake);

      const segLen = Math.hypot(nx - cx, nz - cz);
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, segLen), ropeMat);
      rope.position.set((cx + nx) * 0.5, 0.56, (cz + nz) * 0.5);
      rope.rotation.y = Math.atan2(nx - cx, nz - cz);
      zoneGroup.add(rope);
    }
    const zoneW = (zone.maxX - zone.minX + 1) * TILE_SIZE;
    const zoneD = (zone.maxZ - zone.minZ + 1) * TILE_SIZE;
    const centerX = (minWorld.x + maxWorld.x) * 0.5;
    const centerZ = (minWorld.z + maxWorld.z) * 0.5;
    const hitPlane = new THREE.Mesh(new THREE.PlaneGeometry(zoneW, zoneD), lockedZoneHitMat);
    hitPlane.rotation.x = -Math.PI / 2;
    hitPlane.position.set(centerX, 0.05, centerZ);
    hitPlane.userData = { clickType: 'lockedZone', zoneId: zone.id };
    clickTargets.push(hitPlane);
    zoneGroup.add(hitPlane);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(zoneW, zoneD), fillMat);
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(centerX, 0.07, centerZ);
    fill.visible = false;
    fill.raycast = () => {};
    zoneGroup.add(fill);

    const edgeMat = new THREE.LineBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.0,
    });
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(zoneW, zoneD)), edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(centerX, 0.09, centerZ);
    edge.visible = false;
    edge.raycast = () => {};
    zoneGroup.add(edge);

    lockedZoneGlows.set(zone.id, { fill, fillMat, edge, edgeMat, active: false });
    lockedZoneGroups.set(zone.id, zoneGroup);
    worldGroup.add(zoneGroup);
  }

  const setUnlockedZones = (zones: ZoneId[]) => {
    const unlockedSet = new Set(zones);
    for (const [zid, grp] of lockedZoneGroups.entries()) {
      grp.visible = !unlockedSet.has(zid);
    }
  };

  const setSelectedLockedZone = (zoneId: ZoneId | null) => {
    for (const [zid, g] of lockedZoneGlows.entries()) {
      const isSelected = zid === zoneId;
      g.active = isSelected;
      g.fill.visible = isSelected;
      g.edge.visible = isSelected;
    }
  };

  // =========================================================================
  // 6. BROKEN BARN & EMPTY PASTURE FENCE (Zero Animals Unlocked at Start)
  // =========================================================================
  const barnGroup = new THREE.Group();
  barnGroup.position.set(barnPos.x, 0, barnPos.z);
  worldGroup.add(barnGroup);

  const barnBody = new THREE.Mesh(new THREE.BoxGeometry(5.6, 3.0, 4.2), barnRedMat);
  barnBody.position.set(0, 1.5, 0);
  barnBody.castShadow = true;
  barnBody.receiveShadow = true;
  outlines.addOutline(barnBody, 1.018);
  barnGroup.add(barnBody);

  const gambrelShape = new THREE.Shape();
  gambrelShape.moveTo(-2.85, 0);
  gambrelShape.lineTo(-2.15, 1.75);
  gambrelShape.lineTo(0, 2.55);
  gambrelShape.lineTo(2.15, 1.75);
  gambrelShape.lineTo(2.85, 0);
  gambrelShape.closePath();
  const gambrelGeo = new THREE.ExtrudeGeometry(gambrelShape, { depth: 4.2, bevelEnabled: false });
  gambrelGeo.translate(0, 0, -2.1);
  const gambrelMesh = new THREE.Mesh(gambrelGeo, barnRedMat);
  gambrelMesh.position.set(0, 3.0, 0);
  gambrelMesh.castShadow = true;
  outlines.addOutline(gambrelMesh, 1.018);
  barnGroup.add(gambrelMesh);

  const brokenBarnParts = new THREE.Group();
  const repairedBarnParts = new THREE.Group();
  repairedBarnParts.visible = false;
  barnGroup.add(brokenBarnParts, repairedBarnParts);

  // Damaged roof + boarded X-planks + fallen debris
  for (const s of [-1, 1]) {
    const ls = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.22, s === -1 ? 4.7 : 2.3),
      brownRoofMat,
    );
    ls.position.set(s * 2.55, 3.85, s === -1 ? 0 : -1.0);
    ls.rotation.z = -s * 1.15;
    ls.castShadow = true;
    outlines.addOutline(ls, 1.018);
    brokenBarnParts.add(ls);

    const us = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 0.22, s === 1 ? 2.5 : 4.7),
      s === 1 ? weatheredWoodMat : brownRoofMat,
    );
    us.position.set(s * 1.15, 5.18, s === 1 ? 0.8 : 0);
    us.rotation.z = -s * 0.42;
    if (s === 1) us.rotation.x = 0.14;
    us.castShadow = true;
    outlines.addOutline(us, 1.018);
    brokenBarnParts.add(us);
  }

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.15, 0.18), whiteTrimMat);
  doorFrame.position.set(0, 1.08, 2.12);
  barnGroup.add(doorFrame);
  const doorInner = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.9, 0.2), toonMat({ color: 0x3b1715 }));
  doorInner.position.set(0, 1.08, 2.14);
  barnGroup.add(doorInner);

  for (const rot of [0.55, -0.55]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.26, 0.18), weatheredWoodMat);
    plank.position.set(0, 1.12, 2.3);
    plank.rotation.z = rot;
    outlines.addOutline(plank, 1.04);
    brokenBarnParts.add(plank);
  }
  const fallenBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.3), weatheredWoodMat);
  fallenBeam.position.set(2.1, 0.14, 2.8);
  fallenBeam.rotation.y = 0.42;
  outlines.addOutline(fallenBeam, 1.04);
  brokenBarnParts.add(fallenBeam);

  // Repaired Barn intact roof + loft hay
  for (const s of [-1, 1]) {
    const ls = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 4.7), brownRoofMat);
    ls.position.set(s * 2.55, 3.85, 0);
    ls.rotation.z = -s * 1.15;
    ls.castShadow = true;
    outlines.addOutline(ls, 1.018);
    repairedBarnParts.add(ls);

    const us = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 4.7), brownRoofMat);
    us.position.set(s * 1.15, 5.18, 0);
    us.rotation.z = -s * 0.42;
    us.castShadow = true;
    outlines.addOutline(us, 1.018);
    repairedBarnParts.add(us);
  }
  const loftFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 0.18), whiteTrimMat);
  loftFrame.position.set(0, 3.75, 2.12);
  repairedBarnParts.add(loftFrame);
  const loftHay = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.45), hayMat);
  loftHay.position.set(0, 3.45, 2.22);
  outlines.addOutline(loftHay, 1.04);
  repairedBarnParts.add(loftHay);

  const setBarnRepaired = (repaired: boolean) => {
    brokenBarnParts.visible = !repaired;
    repairedBarnParts.visible = repaired;
  };

  barnBody.userData = { clickType: 'brokenBarn' };
  doorInner.userData = { clickType: 'brokenBarn' };
  clickTargets.push(barnBody, doorInner);

  // Empty Pasture Fence (unlocks after Barn repair + Level 3)
  const fenceMat = toonMat({ color: 0x9c5d2f });
  const addFenceLine = (x1: number, z1: number, x2: number, z2: number, count: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, dz);
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 0.22), fenceMat);
      post.position.set(x1 + dx * t, 0.5, z1 + dz * t);
      post.castShadow = true;
      outlines.addOutline(post, 1.04);
      worldGroup.add(post);
    }
    for (const ry of [0.35, 0.74]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, len), fenceMat);
      rail.position.set((x1 + x2) * 0.5, ry, (z1 + z2) * 0.5);
      rail.rotation.y = ang;
      worldGroup.add(rail);
    }
  };
  addFenceLine(8.0, -6.0, 8.0, 4.0, 8);
  addFenceLine(20.0, -6.0, 20.0, 4.0, 8);
  addFenceLine(8.0, 4.0, 20.0, 4.0, 10);

  // Pasture Animals group inside Repaired Barn paddock (x: 9.5..18.5, z: -4.5..2.5)
  const pastureGroup = new THREE.Group();
  worldGroup.add(pastureGroup);
  const animalBodyGeo = new THREE.BoxGeometry(0.56, 0.42, 0.72);
  const animalHeadGeo = new THREE.BoxGeometry(0.32, 0.3, 0.32);
  const animalMats: Record<AnimalPenKind | 'dormant', THREE.MeshToonMaterial> = {
    chicken_coop: toonMat({ color: 0xfff3d1 }),
    pig_pen: toonMat({ color: 0xffa6be }),
    sheep_pasture: toonMat({ color: 0xf4f5f7 }),
    cow_stall: toonMat({ color: 0x453429 }),
    dormant: toonMat({ color: 0x8f8378 }),
  };
  let lastAnimalSignature = '';
  const roamingAnimals: Array<{
    group: THREE.Group;
    baseX: number;
    baseZ: number;
    phase: number;
    dormant: boolean;
  }> = [];

  const syncAnimalPens = (pens: AnimalPenSnapshot[]) => {
    const built = pens.filter((p) => p.built && p.animalCount > 0);
    const sig = built.map((p) => `${p.kind}:${p.animalCount}:${p.status === 'dormant' ? 'd' : 'a'}`).join('|');
    if (sig === lastAnimalSignature) return;
    lastAnimalSignature = sig;

    while (pastureGroup.children.length > 0) {
      pastureGroup.remove(pastureGroup.children[0]);
    }
    roamingAnimals.length = 0;

    let idx = 0;
    for (const pen of built) {
      const dormant = pen.status === 'dormant';
      const mat = dormant ? animalMats.dormant : animalMats[pen.kind];
      const scale = pen.kind === 'chicken_coop' ? 0.68 : pen.kind === 'cow_stall' ? 1.25 : 0.95;
      for (let i = 0; i < pen.animalCount; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(animalBodyGeo, mat);
        body.position.y = 0.28;
        body.castShadow = true;
        g.add(body);
        const head = new THREE.Mesh(animalHeadGeo, mat);
        head.position.set(0, 0.48, 0.38);
        head.castShadow = true;
        g.add(head);
        g.scale.setScalar(scale);

        const col = idx % 5;
        const row = Math.floor(idx / 5);
        const baseX = 9.8 + col * 1.9;
        const baseZ = -4.2 + row * 1.65;
        g.position.set(baseX, 0, baseZ);
        pastureGroup.add(g);
        roamingAnimals.push({
          group: g,
          baseX,
          baseZ,
          phase: idx * 1.37,
          dormant,
        });
        idx += 1;
      }
    }
  };

  // West Orchard perennial fruit trees (West Orchard Terrace: gridX -12..-3, gridZ 14..19)
  const orchardGroup = new THREE.Group();
  worldGroup.add(orchardGroup);

  const visitorsGroup = new THREE.Group();
  worldGroup.add(visitorsGroup);
  const visitorResources: Array<{ sprite: THREE.Sprite; tex: THREE.CanvasTexture; mat: THREE.SpriteMaterial }> = [];
  let lastVisitorsSignature = '';

  const buildVisitorStickerTexture = (emoji: string, accentHex: string) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#2d1a0b';
      ctx.beginPath();
      ctx.arc(32, 34, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.arc(32, 34, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff6dc';
      ctx.beginPath();
      ctx.arc(32, 34, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emoji, 32, 35);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  };

  const syncVisitors = (visitors: VillagerVisitorSnapshot[]) => {
    const sig = visitors.map((v) => `${v.id}:${v.villagerId}`).join('|');
    if (sig === lastVisitorsSignature) return;
    lastVisitorsSignature = sig;

    while (visitorResources.length > 0) {
      const r = visitorResources.pop()!;
      const idx = clickTargets.indexOf(r.sprite);
      if (idx >= 0) clickTargets.splice(idx, 1);
      visitorsGroup.remove(r.sprite);
      r.mat.dispose();
      r.tex.dispose();
    }

    const spots: Array<[number, number]> = [
      [-2.4, -5.2],
      [-0.7, -5.4],
      [1.0, -5.1],
    ];
    visitors.slice(0, 3).forEach((v, i) => {
      const [vx, vz] = spots[i];
      const tex = buildVisitorStickerTexture(v.emoji, v.accentHex);
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
      const sp = new THREE.Sprite(mat);
      sp.position.set(vx, 1.15, vz);
      sp.scale.set(1.35, 1.35, 1);
      sp.userData = { clickType: 'visitors', visitorId: v.id };
      visitorsGroup.add(sp);
      clickTargets.push(sp);
      visitorResources.push({ sprite: sp, tex, mat });
    });
  };
  const orchardTrunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.35, 7);
  const orchardCanopyGeo = new THREE.DodecahedronGeometry(0.95, 0);
  const orchardFruitGeo = new THREE.SphereGeometry(0.18, 6, 5);
  const orchardMats = {
    trunk: toonMat({ color: 0x6e4320 }),
    dryLeaf: toonMat({ color: 0x829c4a }),
    appleLeaf: toonMat({ color: 0x3b8c28 }),
    cherryLeaf: toonMat({ color: 0x4aa336 }),
    appleFruit: toonMat({ color: 0xe62922, emissive: 0x550800, emissiveIntensity: 0.2 }),
    cherryFruit: toonMat({ color: 0xd91b5c, emissive: 0x4d0420, emissiveIntensity: 0.25 }),
    blossom: toonMat({ color: 0xffc7df }),
  };
  let lastOrchardSignature = '';
  const syncOrchardTrees = (trees: OrchardTreeSnapshot[]) => {
    const sig = trees.map((t) => `${t.slotIndex}:${t.kind}:${t.status}`).join('|');
    if (sig === lastOrchardSignature) return;
    lastOrchardSignature = sig;
    while (orchardGroup.children.length > 0) {
      orchardGroup.remove(orchardGroup.children[0]);
    }
    for (const t of trees) {
      const col = t.slotIndex % 3;
      const row = Math.floor(t.slotIndex / 3);
      const center = gridToWorld(-11 + col * 3, 15 + row * 3, 2, 2);
      const tg = new THREE.Group();
      tg.position.set(center.x, 0, center.z);
      const trunk = new THREE.Mesh(orchardTrunkGeo, orchardMats.trunk);
      trunk.position.y = 0.68;
      trunk.castShadow = true;
      tg.add(trunk);
      const leafMat =
        t.status === 'dry'
          ? orchardMats.dryLeaf
          : t.kind === 'cherry'
            ? orchardMats.cherryLeaf
            : orchardMats.appleLeaf;
      const canopy = new THREE.Mesh(orchardCanopyGeo, leafMat);
      canopy.position.y = 1.65;
      canopy.castShadow = true;
      tg.add(canopy);
      if (t.status === 'ready' || t.status === 'growing') {
        const fruitMat =
          t.status === 'growing'
            ? orchardMats.blossom
            : t.kind === 'cherry'
              ? orchardMats.cherryFruit
              : orchardMats.appleFruit;
        const offsets: Array<[number, number, number]> = [
          [-0.55, 1.55, 0.55],
          [0.52, 1.78, 0.45],
          [0.05, 1.92, -0.58],
          [-0.45, 1.35, -0.45],
        ];
        for (const [fx, fy, fz] of offsets) {
          const fm = new THREE.Mesh(orchardFruitGeo, fruitMat);
          fm.position.set(fx, fy, fz);
          if (t.status === 'growing') fm.scale.setScalar(0.6);
          tg.add(fm);
        }
      }
      orchardGroup.add(tg);
    }
  };

  // =========================================================================
  // 7. CRAFTING & SMELTING PATIO (Framing Homestead)
  // =========================================================================
  const patio = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 4.6), toonMat({ map: tex.plaza }));
  patio.position.set(5.8, 0.08, 9.0);
  patio.receiveShadow = true;
  worldGroup.add(patio);

  createChest(2.8, 7.6, 0xa86430, 0.16);
  createChest(3.9, 7.6, 0x737d8c, 0.16);
  createBarrel(2.8, 10.0, 0.16);
  createBarrel(3.7, 10.4, 0.16);

  const shipBin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.95, 1.05), porchWoodMat);
  shipBin.position.set(8.6, 0.62, 7.5);
  shipBin.castShadow = true;
  outlines.addOutline(shipBin, 1.03);
  worldGroup.add(shipBin);

  const wb = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.78, 0.95), porchWoodMat);
  wb.position.set(8.0, 0.55, 10.2);
  wb.castShadow = true;
  outlines.addOutline(wb, 1.03);
  wb.userData = { clickType: 'forge' };
  worldGroup.add(wb);
  clickTargets.push(wb);

  const furnaceBody = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.65, 1.45), cobbleMat);
  furnaceBody.position.set(6.0, 0.98, 7.6);
  furnaceBody.castShadow = true;
  outlines.addOutline(furnaceBody, 1.03);
  furnaceBody.userData = { clickType: 'forge' };
  worldGroup.add(furnaceBody);
  clickTargets.push(furnaceBody);
  const furnaceChim = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.8, 0.75), cobbleMat);
  furnaceChim.position.set(6.0, 2.15, 7.6);
  outlines.addOutline(furnaceChim, 1.03);
  worldGroup.add(furnaceChim);
  const furnaceFireMat = toonMat({ color: 0xff8811, emissive: 0xff5500, emissiveIntensity: 2.3 });
  const furnaceFire = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.62, 0.16), furnaceFireMat);
  furnaceFire.position.set(6.0, 0.62, 8.32);
  worldGroup.add(furnaceFire);
  const furnaceLight = new THREE.PointLight(0xff7722, 3.2, 11, 1.5);
  furnaceLight.position.set(6.0, 1.0, 8.7);
  scene.add(furnaceLight);

  // =========================================================================
  // 8. WINDMILL & GOLDEN WHEAT FIELDS (North-West Landmark)
  // =========================================================================
  const hillBase = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 9.2, 1.6, 12), cliffWallMat);
  hillBase.position.set(-31, 0.8, -22);
  hillBase.castShadow = true;
  hillBase.receiveShadow = true;
  outlines.addOutline(hillBase, 1.015);
  worldGroup.add(hillBase);
  const hillTop = new THREE.Mesh(new THREE.CylinderGeometry(8.35, 8.35, 0.25, 12), cliffGrassMat);
  hillTop.position.set(-31, 1.65, -22);
  hillTop.receiveShadow = true;
  worldGroup.add(hillTop);

  const windmillGroup = new THREE.Group();
  windmillGroup.position.set(-31, 1.78, -22);
  worldGroup.add(windmillGroup);

  const wmStone = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.65, 3.8, 8), cobbleMat);
  wmStone.position.y = 1.9;
  wmStone.castShadow = true;
  outlines.addOutline(wmStone, 1.018);
  wmStone.userData = { clickType: 'windmill' };
  windmillGroup.add(wmStone);
  clickTargets.push(wmStone);
  const wmUpper = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.05, 2.8, 8), plasterMat);
  wmUpper.position.y = 5.2;
  wmUpper.castShadow = true;
  outlines.addOutline(wmUpper, 1.018);
  wmUpper.userData = { clickType: 'windmill' };
  windmillGroup.add(wmUpper);
  clickTargets.push(wmUpper);
  const wmRoof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 2.4, 8), thatchMat);
  wmRoof.position.y = 7.75;
  wmRoof.castShadow = true;
  outlines.addOutline(wmRoof, 1.018);
  windmillGroup.add(wmRoof);

  const windmillSails = new THREE.Group();
  windmillSails.position.set(0, 5.6, 2.1);
  windmillGroup.add(windmillSails);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.6, 8), woodTrimMat);
  hub.rotation.x = Math.PI / 2;
  windmillSails.add(hub);

  const sailCanvasMat = toonMat({ color: 0xfaf0d7, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const armG = new THREE.Group();
    armG.rotation.z = (i * Math.PI) / 2;
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.4, 0.14), woodTrimMat);
    spar.position.y = 2.2;
    spar.castShadow = true;
    armG.add(spar);
    const canvasBlade = new THREE.Mesh(new THREE.BoxGeometry(1.05, 3.2, 0.05), sailCanvasMat);
    canvasBlade.position.set(0.56, 2.6, 0.04);
    canvasBlade.castShadow = true;
    outlines.addOutline(canvasBlade, 1.03);
    armG.add(canvasBlade);
    windmillSails.add(armG);
  }

  const wheatGeo = new THREE.BoxGeometry(0.18, 1.05, 0.18);
  wheatGeo.translate(0, 0.52, 0);
  const wheatWindUniform = { value: 0 };
  const wheatMat = toonMat({ color: 0xf2c641 });
  wheatMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wheatWindUniform;
    shader.vertexShader =
      'uniform float uWindTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float windPhase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
          float swayAmt = transformed.y * 0.14;
          transformed.x += sin(uWindTime * 2.0 + windPhase) * swayAmt;
          transformed.z += cos(uWindTime * 1.7 + windPhase) * swayAmt * 0.85;
        #endif`,
      );
  };
  const wheatCoords: { x: number; z: number; phase: number; s: number }[] = [];
  for (let x = -39; x <= -21; x += 1.05) {
    for (let z = -13.5; z <= -7.5; z += 1.05) {
      wheatCoords.push({
        x: x + randRange(-0.22, 0.22),
        z: z + randRange(-0.22, 0.22),
        phase: rand() * 6.28,
        s: randRange(0.85, 1.2),
      });
    }
  }
  const wheatInst = new THREE.InstancedMesh(wheatGeo, wheatMat, wheatCoords.length);
  wheatInst.castShadow = true;
  wheatCoords.forEach((wc, idx) => {
    dummy.position.set(wc.x, 0, wc.z);
    dummy.scale.set(1, wc.s, 1);
    dummy.rotation.set(0, wc.phase, 0);
    dummy.updateMatrix();
    wheatInst.setMatrixAt(idx, dummy.matrix);
  });
  wheatInst.instanceMatrix.needsUpdate = true;
  worldGroup.add(wheatInst);

  // =========================================================================
  // 9. QUARRY CLIFF, WATERFALL & MINE ENTRANCE (North)
  // =========================================================================
  for (let x = -116; x <= 116; x += 8) {
    const h = x > 20 && x < 28 ? 5.6 : randRange(4.8, 7.2);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(8.4, h, 8.5), cliffWallMat);
    wall.position.set(x, h * 0.5, -38.2);
    wall.castShadow = true;
    wall.receiveShadow = true;
    outlines.addOutline(wall, 1.015);
    worldGroup.add(wall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.45, 8.8), cliffGrassMat);
    cap.position.set(x, h + 0.15, -38.2);
    worldGroup.add(cap);
  }
  for (let x = -108; x <= 108; x += 11) {
    if (Math.abs(x - 4) < 6 || Math.abs(x - 24) < 6) continue;
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.5, 4.2), cliffWallMat);
    ledge.position.set(x, 1.25, -33.2);
    ledge.castShadow = true;
    outlines.addOutline(ledge, 1.02);
    worldGroup.add(ledge);
    const lcap = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.35, 4.5), cliffGrassMat);
    lcap.position.set(x, 2.55, -33.2);
    worldGroup.add(lcap);
  }

  {
    const mine = new THREE.Group();
    mine.position.set(4.0, 0, -33.6);
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 1.8), toonMat({ color: 0x120d14 }));
    tunnel.position.set(0, 1.6, 0);
    tunnel.userData = { clickType: 'quarry' };
    mine.add(tunnel);
    clickTargets.push(tunnel);
    for (const sx of [-1.75, 1.75]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.5, 0.65), woodTrimMat);
      beam.position.set(sx, 1.75, 0.85);
      beam.castShadow = true;
      outlines.addOutline(beam, 1.03);
      mine.add(beam);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.52, 0.78), woodTrimMat);
    lintel.position.set(0, 3.45, 0.85);
    lintel.castShadow = true;
    outlines.addOutline(lintel, 1.03);
    lintel.userData = { clickType: 'quarry' };
    mine.add(lintel);
    clickTargets.push(lintel);

    for (const rx of [-0.65, 0.65]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 7.2), metalMat);
      rail.position.set(rx, 0.08, 3.8);
      mine.add(rail);
    }
    for (let rz = 0.8; rz <= 7.0; rz += 0.75) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.2), woodTrimMat);
      tie.position.set(0, 0.03, rz);
      mine.add(tie);
    }

    const cart = new THREE.Group();
    cart.position.set(0, 0.25, 4.4);
    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.85, 1.75), toonMat({ color: 0x525866 }));
    tub.position.y = 0.55;
    tub.castShadow = true;
    outlines.addOutline(tub, 1.04);
    tub.userData = { clickType: 'quarry' };
    cart.add(tub);
    clickTargets.push(tub);
    const goldOre = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 0),
      toonMat({ color: 0xffcc29, emissive: 0xaa6600, emissiveIntensity: 0.35 }),
    );
    goldOre.position.set(-0.2, 1.05, -0.15);
    cart.add(goldOre);
    mine.add(cart);

    createBoulder(3.0, -31.0, 1.05, darkRockMat);
    createBoulder(7.2, -31.2, 0.95, boulderMat);
    createStreetLantern(6.3, -32.2, 0, true);
    worldGroup.add(mine);
  }

  const waterfallMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 6.2),
    toonMat({ map: tex.waterfall, emissive: 0x1c6ec4, emissiveIntensity: 0.22 }),
  );
  waterfallMesh.position.set(24.0, 2.95, -33.7);
  worldGroup.add(waterfallMesh);

  const plungePool = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.12, 14), toonMat({ map: tex.water }));
  plungePool.position.set(24.0, 0.05, -30.4);
  worldGroup.add(plungePool);
  const foamRing = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.2, 10), toonMat({ color: 0xe6f7ff }));
  foamRing.position.set(24.0, 0.12, -33.1);
  worldGroup.add(foamRing);

  // =========================================================================
  // 10. WINDING RIVER, WATERMILL, BRIDGES & FISHING DOCK (East)
  // =========================================================================
  const riverPoints = [
    new THREE.Vector3(24.0, 0.05, -30.0),
    new THREE.Vector3(25.2, 0.05, -18.0),
    new THREE.Vector3(25.5, 0.05, -6.0),
    new THREE.Vector3(26.0, 0.05, 6.5),
    new THREE.Vector3(26.6, 0.05, 19.5),
    new THREE.Vector3(24.2, 0.05, 32.0),
    new THREE.Vector3(22.5, 0.05, 48.0),
    new THREE.Vector3(24.0, 0.05, 72.0),
    new THREE.Vector3(22.0, 0.05, 112.0),
  ];
  const riverCurve = new THREE.CatmullRomCurve3(riverPoints);

  const buildRiverRibbon = (
    curve: THREE.CatmullRomCurve3,
    halfW: number,
    segs: number,
    yPos: number,
    mat: THREE.Material,
  ) => {
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const pt = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const perp = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const L = pt.clone().addScaledVector(perp, halfW);
      const R = pt.clone().addScaledVector(perp, -halfW);
      pos.push(L.x, yPos, L.z, R.x, yPos, R.z);
      uvs.push(0, t * 18, 1, t * 18);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  };

  worldGroup.add(buildRiverRibbon(riverCurve, 3.0, 84, 0.02, toonMat({ color: 0x8a5b32 })));
  worldGroup.add(buildRiverRibbon(riverCurve, 2.55, 84, 0.06, toonMat({ map: tex.water })));

  for (const t of [0.14, 0.28, 0.45, 0.62, 0.78, 0.9]) {
    const pt = riverCurve.getPoint(t);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.07, 7), toonMat({ color: 0x4db837 }));
    pad.position.set(pt.x + randRange(-1.1, 1.1), 0.1, pt.z);
    outlines.addOutline(pad, 1.05);
    worldGroup.add(pad);
    lilyPads.push({ mesh: pad, baseY: 0.1, phase: rand() * 6.28 });
  }
  for (let i = 0; i < 2; i++) {
    const dg = new THREE.Group();
    const db = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 0.38), whiteTrimMat);
    db.position.y = 0.2;
    outlines.addOutline(db, 1.05);
    dg.add(db);
    const dh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.26), whiteTrimMat);
    dh.position.set(0.28, 0.44, 0);
    outlines.addOutline(dh, 1.05);
    dg.add(dh);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.14), carrotMat);
    bk.position.set(0.46, 0.42, 0);
    dg.add(bk);
    worldGroup.add(dg);
    swimmingDucks.push({ group: dg, offset: i * 0.42, speed: 0.025 + i * 0.008 });
  }

  const buildBridge = (x: number, z: number, width = 6.2, depth = 2.6) => {
    const bg = new THREE.Group();
    bg.position.set(x, 0.26, z);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, depth), plankMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    outlines.addOutline(deck, 1.02);
    bg.add(deck);
    for (const sz of [-depth * 0.48, depth * 0.48]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, 0.14), woodTrimMat);
      rail.position.set(0, 0.55, sz);
      bg.add(rail);
      for (let sx = -width * 0.45; sx <= width * 0.46; sx += width * 0.3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.72, 0.2), woodTrimMat);
        post.position.set(sx, 0.32, sz);
        outlines.addOutline(post, 1.04);
        bg.add(post);
      }
    }
    worldGroup.add(bg);
  };
  buildBridge(25.4, -14.0, 6.0, 2.1);
  buildBridge(26.0, 6.5, 6.5, 3.1);

  const watermillWheel = new THREE.Group();
  {
    const mg = new THREE.Group();
    mg.position.set(21.4, 0, -2.0);
    const mb = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.5, 3.6), plasterMat);
    mb.position.y = 1.25;
    mb.castShadow = true;
    outlines.addOutline(mb, 1.02);
    mg.add(mb);
    for (const s of [-1, 1]) {
      const mr = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 4.1), brownRoofMat);
      mr.position.set(s * 0.95, 3.05, 0);
      mr.rotation.z = -s * 0.62;
      mr.castShadow = true;
      outlines.addOutline(mr, 1.02);
      mg.add(mr);
    }
    watermillWheel.position.set(2.15, 1.2, 0);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.14, 6, 12), woodTrimMat);
    rim.rotation.y = Math.PI / 2;
    watermillWheel.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.42), porchWoodMat);
      pad.position.set(0, Math.sin(a) * 1.35, Math.cos(a) * 1.35);
      pad.rotation.x = -a;
      watermillWheel.add(pad);
    }
    mg.add(watermillWheel);
    worldGroup.add(mg);
  }

  const rowboatGroup = new THREE.Group();
  const bobberMesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), toonMat({ color: 0xff3326 }));
  {
    const dg = new THREE.Group();
    dg.position.set(22.8, 0.28, 19.5);
    const pier = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 2.4), plankMat);
    pier.castShadow = true;
    pier.receiveShadow = true;
    outlines.addOutline(pier, 1.02);
    pier.userData = { clickType: 'cargoBoat' };
    dg.add(pier);
    clickTargets.push(pier);
    for (const [px, pz] of [
      [1.8, -1.0],
      [1.8, 1.0],
      [-0.4, -1.0],
      [-0.4, 1.0],
    ]) {
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.9, 6), woodTrimMat);
      pil.position.set(px, -0.25, pz);
      dg.add(pil);
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 2.6, 5), porchWoodMat);
    rod.position.set(2.3, 0.85, 0.65);
    rod.rotation.z = -1.05;
    dg.add(rod);
    worldGroup.add(dg);

    createStreetLantern(21.4, 18.2, 0, true);
    bobberMesh.position.set(26.4, 0.12, 20.15);
    worldGroup.add(bobberMesh);

    rowboatGroup.position.set(26.0, 0.18, 14.0);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 2.65), porchWoodMat);
    hull.castShadow = true;
    outlines.addOutline(hull, 1.04);
    rowboatGroup.add(hull);
    worldGroup.add(rowboatGroup);
  }

  // =========================================================================
  // 10b. ORDER BOARD, DELIVERY TRUCK & RIVER DOCK CARGO BOAT
  // =========================================================================
  const deliveryDeps: DeliveryModelDeps = {
    worldGroup,
    clickTargets,
    toonGradientMap,
    outlines,
    tex,
    glowingWindowMats,
    lanternGlassMats,
    nightPointLights,
    scene,
    riverCurve,
  };
  buildOrderBoard(deliveryDeps);
  const deliveryTruck = buildDeliveryTruck(deliveryDeps);
  const cargoBoat = buildCargoBoat(deliveryDeps);

  // =========================================================================
  // 11. VILLAGE MARKET SQUARE & ROADSIDE INN (South-East)
  // =========================================================================
  const marketPlaza = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.16, 15.5), toonMat({ map: tex.plaza }));
  marketPlaza.position.set(40.0, 0.08, 10.5);
  marketPlaza.receiveShadow = true;
  worldGroup.add(marketPlaza);

  const createMarketStall = (
    x: number,
    z: number,
    rotY: number,
    awningTex: THREE.Texture,
    goodsColor: number,
  ) => {
    const sg = new THREE.Group();
    sg.position.set(x, 0.16, z);
    sg.rotation.y = rotY;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.92, 1.25), porchWoodMat);
    counter.position.y = 0.46;
    counter.castShadow = true;
    counter.userData = { clickType: 'market' };
    outlines.addOutline(counter, 1.03);
    sg.add(counter);
    clickTargets.push(counter);
    for (const [px, pz] of [
      [-1.5, -0.55],
      [1.5, -0.55],
      [-1.5, 0.55],
      [1.5, 0.55],
    ]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.16), woodTrimMat);
      p.position.set(px, 1.1, pz);
      sg.add(p);
    }
    const awn = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.16, 1.75), toonMat({ map: awningTex }));
    awn.position.set(0, 2.28, 0.08);
    awn.rotation.x = 0.22;
    awn.castShadow = true;
    awn.userData = { clickType: 'market' };
    outlines.addOutline(awn, 1.03);
    sg.add(awn);
    clickTargets.push(awn);
    for (let i = -1; i <= 1; i++) {
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.35, 0.65), woodTrimMat);
      cr.position.set(i * 0.95, 1.08, 0);
      sg.add(cr);
      const gd = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), toonMat({ color: goodsColor }));
      gd.position.set(i * 0.95, 1.32, 0);
      sg.add(gd);
    }
    worldGroup.add(sg);
  };
  createMarketStall(35.0, 5.2, 0.0, tex.awningRed, 0xe63226);
  createMarketStall(34.5, 13.8, Math.PI * 0.5, tex.awningBlue, 0xff85c0);

  {
    const inn = new THREE.Group();
    inn.position.set(44.0, 0.16, 6.2);
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.6, 4.6), plasterMat);
    body.position.y = 1.8;
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData = { clickType: 'market' };
    outlines.addOutline(body, 1.018);
    inn.add(body);
    clickTargets.push(body);
    for (const s of [-1, 1]) {
      const rf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 5.2), redRoofMat);
      rf.position.set(s * 1.65, 4.4, 0);
      rf.rotation.z = -s * 0.65;
      rf.castShadow = true;
      outlines.addOutline(rf, 1.018);
      inn.add(rf);
    }
    addBuildingWindow(inn, -1.6, 1.7, 2.32, 0.95, 0.9);
    addBuildingWindow(inn, 1.6, 1.7, 2.32, 0.95, 0.9);
    addBuildingWindow(inn, 0.0, 2.9, 2.32, 0.85, 0.72);
    const idoor = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.18), woodTrimMat);
    idoor.position.set(0, 0.9, 2.32);
    inn.add(idoor);
    worldGroup.add(inn);
  }

  {
    const fg = new THREE.Group();
    fg.position.set(39.5, 0.16, 11.8);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.1, 0.65, 12), cobbleMat);
    basin.position.y = 0.32;
    basin.castShadow = true;
    outlines.addOutline(basin, 1.02);
    fg.add(basin);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 0.08, 12), toonMat({ color: 0x45a3ff }));
    water.position.y = 0.64;
    fg.add(water);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, 1.5, 8), cobbleMat);
    spire.position.y = 1.05;
    outlines.addOutline(spire, 1.03);
    fg.add(spire);
    worldGroup.add(fg);

    const fDropGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const fDropMat = new THREE.MeshBasicMaterial({ color: 0xb8ebff });
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(fDropGeo, fDropMat);
      worldGroup.add(m);
      fountainDrops.push({ mesh: m, angle: (i / 16) * Math.PI * 2, life: (i % 4) * 0.25 });
    }
  }

  createStreetLantern(33.2, 8.8, 0.16, true);
  createStreetLantern(44.5, 12.2, 0.16, true);
  createStreetLantern(38.0, 16.5, 0.16, true);

  // =========================================================================
  // 12. FRUIT ORCHARD & APIARY GROVE (South-West Framing)
  // =========================================================================
  const leafOakMat = toonMat({ map: tex.leafOak });
  const leafAppleMat = toonMat({ map: tex.leafApple });
  const leafOrangeMat = toonMat({ map: tex.leafOrange });
  const leafCherryMat = toonMat({ map: tex.leafCherry });

  const createFruitTree = (x: number, z: number, type: 'oak' | 'apple' | 'orange' | 'cherry', scale = 1.0) => {
    const tg = new THREE.Group();
    tg.position.set(x, 0, z);
    tg.scale.setScalar(scale);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.54, 1.75, 7), trunkMat);
    trunk.position.y = 0.88;
    trunk.castShadow = true;
    outlines.addOutline(trunk, 1.025);
    tg.add(trunk);

    const cg = new THREE.Group();
    cg.position.y = 1.75;
    tg.add(cg);
    const mat =
      type === 'apple'
        ? leafAppleMat
        : type === 'orange'
          ? leafOrangeMat
          : type === 'cherry'
            ? leafCherryMat
            : leafOakMat;
    const main = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), mat);
    main.position.y = 1.1;
    main.scale.set(1.08, 0.92, 1.08);
    main.castShadow = true;
    main.receiveShadow = true;
    outlines.addOutline(main, 1.02);
    cg.add(main);
    for (const [px, py, pz, pr] of [
      [-0.85, 0.72, 0.45, 0.8],
      [0.88, 0.76, -0.35, 0.78],
    ]) {
      const p = new THREE.Mesh(new THREE.IcosahedronGeometry(pr, 0), mat);
      p.position.set(px, py, pz);
      p.castShadow = true;
      outlines.addOutline(p, 1.02);
      cg.add(p);
    }
    worldGroup.add(tg);
    swayObjects.push({ mesh: cg, phase: rand() * 6.28, amp: 0.032, speed: 1.5 });
  };

  const orchardTrees: [number, number, 'oak' | 'apple' | 'orange' | 'cherry'][] = [
    [-35, 17, 'apple'],
    [-29, 17, 'cherry'],
    [-35, 24, 'orange'],
    [-29, 25, 'apple'],
    [-33, 31, 'cherry'],
    [-28, 33, 'apple'],
    [-10, -17, 'apple'],
    [19, -16, 'oak'],
    [14, 12, 'apple'],
    [17, 16, 'orange'],
  ];
  for (const [tx, tz, tt] of orchardTrees) {
    createFruitTree(tx, tz, tt, randRange(0.95, 1.12));
  }

  for (let i = 0; i < 3; i++) {
    const hx = -27.5 + i * 1.6;
    const hz = 20.5;
    const hive = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.85), toonMat({ color: 0xe6ad3c }));
    hive.position.set(hx, 0.52, hz);
    hive.castShadow = true;
    outlines.addOutline(hive, 1.04);
    worldGroup.add(hive);
    const hroof = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.18, 1.0), woodTrimMat);
    hroof.position.set(hx, 1.12, hz);
    worldGroup.add(hroof);
  }

  // =========================================================================
  // 13. GRID-SNAPPED CHOPPABLE PINE FOREST + INSTANCED FRINGE & CAMPFIRE
  // =========================================================================
  const pineCanopyMat1 = toonMat({ color: 0x22662e });
  const pineCanopyMat2 = toonMat({ color: 0x2c7a38 });
  const pineCanopyMat3 = toonMat({ color: 0x378f42 });

  const forestTreeRefs = new Map<string, { trunk: THREE.Mesh; canopyGroup: THREE.Group }>();

  for (const tree of STARTER_FOREST_TREES) {
    const pos = gridToWorld(tree.gridX, tree.gridZ, 1, 1);
    const tg = new THREE.Group();
    tg.position.set(pos.x, 0, pos.z);
    tg.scale.setScalar(tree.scale);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 1.8, 6), trunkMat);
    trunk.position.y = 0.9;
    trunk.castShadow = true;
    outlines.addOutline(trunk, 1.03);
    trunk.userData = { clickType: 'forestTree', treeId: tree.id };
    tg.add(trunk);

    const canopyGroup = new THREE.Group();
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.85, 2.2, 7), pineCanopyMat1);
    c1.position.y = 2.3;
    c1.castShadow = true;
    outlines.addOutline(c1, 1.025);
    c1.userData = { clickType: 'forestTree', treeId: tree.id };
    canopyGroup.add(c1);

    const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.0, 7), pineCanopyMat2);
    c2.position.y = 3.6;
    c2.castShadow = true;
    canopyGroup.add(c2);

    const c3 = new THREE.Mesh(new THREE.ConeGeometry(1.0, 1.7, 7), pineCanopyMat3);
    c3.position.y = 4.7;
    canopyGroup.add(c3);

    tg.add(canopyGroup);
    forestTreeRefs.set(tree.id, { trunk, canopyGroup });
    clickTargets.push(trunk, c1);
    worldGroup.add(tg);
  }

  const setForestTreeStanding = (treeId: string, standing: boolean) => {
    const ref = forestTreeRefs.get(treeId);
    if (!ref) return;
    ref.canopyGroup.visible = standing;
    ref.trunk.scale.y = standing ? 1.0 : 0.35;
    ref.trunk.position.y = standing ? 0.9 : 0.32;
  };

  const pineCoords: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const px = randRange(-52, -49);
    const pz = randRange(-30, 36);
    if (Math.hypot(px + 45, pz - 6) < 6.0) continue;
    pineCoords.push({ x: px, z: pz, s: randRange(0.9, 1.35) });
  }
  for (let i = 0; i < 24; i++) {
    pineCoords.push({ x: randRange(32, 52), z: randRange(23, 39), s: randRange(0.85, 1.3) });
  }
  for (let i = 0; i < 14; i++) {
    pineCoords.push({ x: randRange(32, 52), z: randRange(-30, -10), s: randRange(0.9, 1.3) });
  }
  // Outer horizon forest ring past camera limits so no void is visible
  for (let i = 0; i < 110; i++) {
    const side = i % 4;
    let px = 0;
    let pz = 0;
    if (side === 0) {
      px = randRange(-108, -54);
      pz = randRange(-95, 120);
    } else if (side === 1) {
      px = randRange(54, 108);
      pz = randRange(-95, 120);
    } else if (side === 2) {
      px = randRange(-108, 108);
      pz = randRange(80, 120);
    } else {
      px = randRange(-108, 108);
      pz = randRange(-95, -45);
    }
    pineCoords.push({ x: px, z: pz, s: randRange(1.0, 1.55) });
  }

  const pTrunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.48, 1.8, 6), trunkMat, pineCoords.length);
  const pCone1 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.9, 2.2, 7), pineCanopyMat1, pineCoords.length);
  const pCone2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.5, 2.0, 7), pineCanopyMat2, pineCoords.length);
  const pCone3 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.05, 1.7, 7), pineCanopyMat3, pineCoords.length);
  pTrunkInst.castShadow = pCone1.castShadow = pCone2.castShadow = true;

  pineCoords.forEach((p, idx) => {
    dummy.rotation.set(0, rand() * 3.14, 0);
    dummy.scale.setScalar(p.s);
    dummy.position.set(p.x, 0.9 * p.s, p.z);
    dummy.updateMatrix();
    pTrunkInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, 2.3 * p.s, p.z);
    dummy.updateMatrix();
    pCone1.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, 3.6 * p.s, p.z);
    dummy.updateMatrix();
    pCone2.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, 4.7 * p.s, p.z);
    dummy.updateMatrix();
    pCone3.setMatrixAt(idx, dummy.matrix);
  });
  worldGroup.add(pTrunkInst, pCone1, pCone2, pCone3);

  const campFireMat = toonMat({ color: 0xff8c1a, emissive: 0xff5500, emissiveIntensity: 2.5 });
  const campFlame = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.15, 5), campFireMat);
  {
    const cg = new THREE.Group();
    cg.position.set(-45, 0, 6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), boulderMat);
      st.position.set(Math.cos(a) * 1.1, 0.22, Math.sin(a) * 1.1);
      cg.add(st);
    }
    campFlame.position.y = 0.58;
    cg.add(campFlame);
    for (const a of [0.4, 2.4, 4.5]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 2.2, 7), woodTrimMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = a;
      log.position.set(Math.cos(a + 1.57) * 2.7, 0.3, Math.sin(a + 1.57) * 2.7);
      log.castShadow = true;
      outlines.addOutline(log, 1.04);
      cg.add(log);
    }
    worldGroup.add(cg);
  }
  const campLight = new THREE.PointLight(0xff7b24, 3.0, 14, 1.5);
  campLight.position.set(-45, 1.3, 6);
  scene.add(campLight);

  // Wildflowers
  const flGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
  const flMat = new THREE.MeshToonMaterial({ gradientMap: toonGradientMap });
  const flInst = new THREE.InstancedMesh(flGeo, flMat, 160);
  const flPalette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xff6b9d),
    new THREE.Color(0xffe45e),
    new THREE.Color(0x80d4ff),
  ];
  for (let i = 0; i < 160; i++) {
    dummy.position.set(randRange(-44, 46), 0.18, randRange(-26, 36));
    dummy.rotation.set(0, rand() * 3.14, 0);
    dummy.scale.setScalar(randRange(0.8, 1.3));
    dummy.updateMatrix();
    flInst.setMatrixAt(i, dummy.matrix);
    flInst.setColorAt(i, flPalette[i % 4]);
  }
  worldGroup.add(flInst);

  // =========================================================================
  // 14. AMBIENT CRITTERS, PARTICLES & 3D RAINSTORM SYSTEM
  // =========================================================================
  const beeYMat = toonMat({ color: 0xffdf33 });
  const beeBMat = toonMat({ color: 0x1c1714 });
  const wingMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.85 });
  for (const [bx, bz] of [
    [-26.5, 20.5],
    [-25.0, 20.5],
    [-18.0, 2.0],
    [-12.0, 2.0],
  ]) {
    const bg = new THREE.Group();
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.15), beeYMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.16), beeBMat);
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.26), wingMat);
    w1.position.y = 0.11;
    bg.add(b1, b2, w1);
    worldGroup.add(bg);
    bees.push({ group: bg, wing: w1, cx: bx, cz: bz, phase: rand() * 6.28, speed: randRange(1.5, 2.2) });
  }

  const bfColors = [0xb64dff, 0xff85c0, 0x66d4ff];
  for (let i = 0; i < 4; i++) {
    const bf = new THREE.Group();
    const m = toonMat({ color: bfColors[i % 3], side: THREE.DoubleSide });
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.34), m);
    l.position.x = -0.15;
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.34), m);
    r.position.x = 0.15;
    bf.add(l, r);
    worldGroup.add(bf);
    butterflies.push({ group: bf, l, r, cx: randRange(-38, 12), cz: randRange(-6, 22), phase: rand() * 6.28 });
  }

  const smokeGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
  for (let i = 0; i < 14; i++) {
    const sm = new THREE.Mesh(
      smokeGeo,
      new THREE.MeshToonMaterial({
        color: 0xeef3fa,
        gradientMap: toonGradientMap,
        transparent: true,
        opacity: 0,
      }),
    );
    worldGroup.add(sm);
    smokePuffs.push({ mesh: sm, life: i / 14 });
  }

  const emberGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xffaa2b });
  for (let i = 0; i < 14; i++) {
    const em = new THREE.Mesh(emberGeo, emberMat);
    worldGroup.add(em);
    furnaceEmbers.push({ mesh: em, life: rand(), vx: randRange(-0.3, 0.3), vz: randRange(-0.3, 0.3) });
  }
  for (let i = 0; i < 14; i++) {
    const em = new THREE.Mesh(emberGeo, emberMat);
    worldGroup.add(em);
    campfireEmbers.push({ mesh: em, life: rand(), vx: randRange(-0.4, 0.4), vz: randRange(-0.4, 0.4) });
  }

  const ffGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  const ffMat = new THREE.MeshBasicMaterial({ color: 0xdfff70 });
  for (let i = 0; i < 55; i++) {
    const fm = new THREE.Mesh(ffGeo, ffMat);
    fm.position.set(randRange(-46, 46), randRange(0.9, 5.2), randRange(-30, 34));
    fm.visible = false;
    worldGroup.add(fm);
    fireflies.push({ mesh: fm, basePos: fm.position.clone(), phase: rand() * 6.28 });
  }

  // 3D Rainstorm Particle Streak Pool
  const rainCount = 320;
  const rainGeo = new THREE.BoxGeometry(0.06, 0.95, 0.06);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xaad9ff,
    transparent: true,
    opacity: 0.72,
  });
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainInst.visible = false;
  const rainDrops: { x: number; y: number; z: number; speed: number }[] = [];
  for (let i = 0; i < rainCount; i++) {
    rainDrops.push({
      x: randRange(-50, 50),
      y: randRange(1, 28),
      z: randRange(-38, 38),
      speed: randRange(24, 34),
    });
  }
  worldGroup.add(rainInst);

  const setRainstorm = (enabled: boolean) => {
    rainInst.visible = enabled;
  };

  const spawnHeart = (pos: THREE.Vector3) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.heart, transparent: true }));
    sp.position.set(pos.x, pos.y + 1.8, pos.z);
    sp.scale.set(0.95, 0.95, 1);
    worldGroup.add(sp);
    floatingHearts.push({ sprite: sp, life: 1.0 });
  };

  const updateAnimations = (
    dt: number,
    t: number,
    timeOfDay: TimeOfDay,
    rainstorm: boolean,
  ) => {
    windmillSails.rotation.z -= dt * 0.65;
    watermillWheel.rotation.x += dt * 1.35;

    for (const s of swayObjects) {
      s.mesh.rotation.z = Math.sin(t * s.speed + s.phase) * s.amp;
      s.mesh.rotation.x = Math.cos(t * s.speed * 0.8 + s.phase) * s.amp * 0.5;
    }
    for (const l of laundryItems) {
      l.mesh.rotation.x = Math.sin(t * 2.8 + l.phase) * 0.22;
    }

    for (const animal of roamingAnimals) {
      if (animal.dormant) {
        animal.group.position.y = 0;
        continue;
      }
      animal.group.position.x = animal.baseX + Math.sin(t * 0.65 + animal.phase) * 0.55;
      animal.group.position.z = animal.baseZ + Math.cos(t * 0.5 + animal.phase) * 0.45;
      animal.group.position.y = Math.abs(Math.sin(t * 3.1 + animal.phase)) * 0.09;
      animal.group.rotation.y = Math.atan2(
        Math.cos(t * 0.65 + animal.phase),
        -Math.sin(t * 0.5 + animal.phase),
      );
    }

    // GPU vertex shader evaluates wheat sway from uWindTime without CPU matrix rebuilds
    wheatWindUniform.value = t;

    let plotIdx = 0;
    for (const entry of starterPlots.values()) {
      if (entry.stage === 'mature') {
        entry.cropPreviewGroup.rotation.z = Math.sin(t * 2.1 + plotIdx * 0.9) * 0.032;
      }
      plotIdx += 1;
    }

    for (const sm of smokePuffs) {
      sm.life += dt * 0.26;
      if (sm.life >= 1.0) sm.life = 0;
      const p = sm.life;
      sm.mesh.position.set(
        housePos.x + 1.6 + Math.sin(t * 1.3 + p * 6) * 0.3 + p * 0.8,
        6.2 + p * 3.8,
        housePos.z - 0.5 + Math.cos(t + p * 5) * 0.22,
      );
      sm.mesh.scale.setScalar(0.7 + p * 2.0);
      (sm.mesh.material as THREE.MeshToonMaterial).opacity = Math.sin(p * Math.PI) * 0.7;
    }

    const flick = 2.8 + Math.sin(t * 14) * 0.55 + Math.cos(t * 23) * 0.3;
    furnaceLight.intensity = timeOfDay === 'night' ? flick * 1.5 : flick;
    campLight.intensity = timeOfDay === 'night' ? flick * 1.6 : flick * 0.85;
    campFlame.scale.set(1 + Math.sin(t * 16) * 0.12, 1 + Math.cos(t * 19) * 0.18, 1);

    for (const e of furnaceEmbers) {
      e.life += dt * 0.75;
      if (e.life >= 1) e.life = 0;
      e.mesh.position.set(6.0 + e.vx * e.life * 1.5, 2.4 + e.life * 2.4, 7.6 + e.vz * e.life * 1.5);
      e.mesh.scale.setScalar(1 - e.life * 0.7);
    }
    for (const e of campfireEmbers) {
      e.life += dt * 0.7;
      if (e.life >= 1) e.life = 0;
      e.mesh.position.set(-45 + e.vx * e.life * 1.8, 0.8 + e.life * 3.0, 6 + e.vz * e.life * 1.8);
      e.mesh.scale.setScalar(1 - e.life * 0.75);
    }

    tex.water.offset.y -= dt * 0.34;
    tex.waterfall.offset.y += dt * 1.45;
    rowboatGroup.rotation.z = Math.sin(t * 1.8) * 0.06;
    rowboatGroup.position.y = 0.18 + Math.cos(t * 2.1) * 0.04;
    bobberMesh.position.y = 0.12 + Math.sin(t * 3.8) * 0.05;

    for (const lp of lilyPads) lp.mesh.position.y = lp.baseY + Math.sin(t * 2.2 + lp.phase) * 0.025;
    for (const dk of swimmingDucks) {
      const dtU = (t * dk.speed + dk.offset) % 1.0;
      const p = riverCurve.getPoint(dtU);
      const tan = riverCurve.getTangent(dtU);
      dk.group.position.set(p.x + Math.sin(t * 2 + dk.offset * 10) * 0.6, 0.08, p.z);
      dk.group.rotation.y = Math.atan2(-tan.z, tan.x);
    }
    for (const fd of fountainDrops) {
      fd.life = (fd.life + dt * 1.1) % 1.0;
      const r = fd.life * 1.25;
      const y = 1.9 + fd.life * 1.1 - fd.life * fd.life * 2.3;
      fd.mesh.position.set(39.5 + Math.cos(fd.angle) * r, y, 11.8 + Math.sin(fd.angle) * r);
    }

    for (const b of bees) {
      const ang = t * b.speed + b.phase;
      b.group.position.set(
        b.cx + Math.sin(ang) * 1.2,
        1.3 + Math.sin(ang * 2.2) * 0.25,
        b.cz + Math.sin(ang * 2) * 0.7,
      );
      b.wing.scale.z = 0.6 + Math.abs(Math.sin(t * 38 + b.phase)) * 0.8;
    }
    for (const bf of butterflies) {
      bf.group.position.set(
        bf.cx + Math.sin(t * 1.1 + bf.phase) * 2.2,
        1.4 + Math.cos(t * 2.2 + bf.phase) * 0.35,
        bf.cz + Math.cos(t * 1.3 + bf.phase) * 1.8,
      );
      const fl = Math.sin(t * 16 + bf.phase) * 0.75;
      bf.l.rotation.z = fl;
      bf.r.rotation.z = -fl;
    }

    const showFireflies = timeOfDay !== 'day' && !rainstorm;
    for (const f of fireflies) {
      f.mesh.visible = showFireflies;
      if (showFireflies) {
        f.mesh.position.set(
          f.basePos.x + Math.sin(t * 0.9 + f.phase) * 1.1,
          f.basePos.y + Math.cos(t * 1.3 + f.phase) * 0.5,
          f.basePos.z + Math.cos(t * 0.8 + f.phase) * 1.1,
        );
        f.mesh.scale.setScalar(0.5 + (0.5 + Math.sin(t * 3.5 + f.phase) * 0.5) * 0.85);
      }
    }

    if (rainstorm) {
      for (let i = 0; i < rainDrops.length; i++) {
        const rd = rainDrops[i];
        rd.y -= rd.speed * dt;
        rd.x -= 2.4 * dt;
        if (rd.y < 0.2) {
          rd.y = randRange(22, 29);
          rd.x = randRange(-50, 50);
          rd.z = randRange(-38, 38);
        }
        dummy.position.set(rd.x, rd.y, rd.z);
        dummy.rotation.set(0, 0, -0.09);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rainInst.setMatrixAt(i, dummy.matrix);
      }
      rainInst.instanceMatrix.needsUpdate = true;
    }

    for (const sp of sprinklerEntries.values()) {
      if (sp.hasWater) {
        sp.head.rotation.y += dt * 1.8;
      }
      if (sp.warningSprite.visible) {
        sp.warningSprite.position.y = 1.38 + Math.sin(t * 4.5) * 0.08;
      }
    }

    for (const g of lockedZoneGlows.values()) {
      if (g.active) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 3.0);
        g.fillMat.opacity = 0.14 + 0.14 * pulse;
        g.edgeMat.opacity = 0.55 + 0.4 * pulse;
      }
    }

    for (let i = floatingHearts.length - 1; i >= 0; i--) {
      const h = floatingHearts[i];
      h.life -= dt * 0.9;
      h.sprite.position.y += dt * 1.3;
      h.sprite.material.opacity = Math.max(0, h.life);
      if (h.life <= 0) {
        worldGroup.remove(h.sprite);
        h.sprite.material.dispose();
        floatingHearts.splice(i, 1);
      }
    }

    deliveryTruck.update(dt, t);
    cargoBoat.update(dt, t);
  };

  // =========================================================================
  // 15. EDIT MODE GRID LINES, SELECTION HIGHLIGHT & GHOST FOOTPRINT PREVIEW
  // =========================================================================
  const editGridGroup = new THREE.Group();
  editGridGroup.visible = false;
  worldGroup.add(editGridGroup);

  const selectionMat = new THREE.MeshBasicMaterial({
    color: 0xffe24a,
    wireframe: true,
    transparent: true,
    opacity: 0.95,
  });
  const selectionBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), selectionMat);
  selectionBox.visible = false;
  worldGroup.add(selectionBox);

  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0x3de868,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const ghostBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), ghostMat);
  ghostBox.visible = false;
  worldGroup.add(ghostBox);

  // 4-direction arrows around picked-up plot (white when valid, red when invalid)
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const editArrowsGroup = new THREE.Group();
  editArrowsGroup.visible = false;
  const arrowShaftGeo = new THREE.BoxGeometry(0.24, 0.14, 0.55);
  const arrowHeadGeo = new THREE.ConeGeometry(0.32, 0.48, 4);
  const arrowDirs: { dx: number; dz: number; rotY: number }[] = [
    { dx: 0, dz: 1, rotY: 0 },
    { dx: 0, dz: -1, rotY: Math.PI },
    { dx: 1, dz: 0, rotY: Math.PI / 2 },
    { dx: -1, dz: 0, rotY: -Math.PI / 2 },
  ];
  const arrowMeshes: THREE.Group[] = [];
  for (const dir of arrowDirs) {
    const ag = new THREE.Group();
    const shaft = new THREE.Mesh(arrowShaftGeo, arrowMat);
    shaft.position.z = 0.25;
    const head = new THREE.Mesh(arrowHeadGeo, arrowMat);
    head.rotation.x = Math.PI / 2;
    head.rotation.y = Math.PI / 4;
    head.position.z = 0.72;
    ag.add(shaft, head);
    ag.rotation.y = dir.rotY;
    editArrowsGroup.add(ag);
    arrowMeshes.push(ag);
  }
  worldGroup.add(editArrowsGroup);

  const movePlacementMesh = (p: PlacementRecord) => {
    const grp = movableGroups.get(p.id);
    if (!grp) return;
    const { w, d } = getRotatedFootprint(p.footprintW, p.footprintD, p.rotation);
    const center = gridToWorld(p.gridX, p.gridZ, w, d);
    grp.position.set(center.x, 0, center.z);
    grp.rotation.y = -(p.rotation * Math.PI) / 180;
  };

  const syncPlacements = (placements: PlacementRecord[]) => {
    const activePlotIds = new Set<string>();
    const activeSprinklerIds = new Set<string>();
    const activeDecorIds = new Set<string>();
    let plotIndex = 0;
    for (const p of placements) {
      if (p.kind === 'dirt_plot') {
        activePlotIds.add(p.id);
        if (!starterPlots.has(p.id)) {
          createDirtPlotEntry(p, plotIndex);
        }
        const entry = starterPlots.get(p.id);
        if (entry) entry.group.visible = true;
        plotIndex += 1;
      } else if (p.kind === 'sprinkler') {
        activeSprinklerIds.add(p.id);
        if (!sprinklerEntries.has(p.id)) {
          createSprinklerEntry(p);
        }
        const spEntry = sprinklerEntries.get(p.id);
        if (spEntry) spEntry.group.visible = true;
      } else if (isDecorKind(p.kind)) {
        activeDecorIds.add(p.id);
        if (!decorEntries.has(p.id)) {
          createDecorEntry(p);
        }
        const decorGroup = decorEntries.get(p.id);
        if (decorGroup) decorGroup.visible = true;
      }
      movePlacementMesh(p);
    }
    for (const [plotId, entry] of starterPlots.entries()) {
      if (!activePlotIds.has(plotId)) {
        entry.group.visible = false;
      }
    }
    for (const [spId, spEntry] of sprinklerEntries.entries()) {
      if (!activeSprinklerIds.has(spId)) {
        spEntry.group.visible = false;
      }
    }
    for (const [decorId, dGroup] of decorEntries.entries()) {
      if (!activeDecorIds.has(decorId)) {
        dGroup.visible = false;
      }
    }
  };

  const setEditGridVisible = (unlockedZones: ZoneId[], visible: boolean) => {
    while (editGridGroup.children.length > 0) {
      const child = editGridGroup.children[0] as THREE.LineSegments;
      editGridGroup.remove(child);
      child.geometry?.dispose();
      if (child.material) (child.material as THREE.Material).dispose();
    }
    editGridGroup.visible = visible;
    if (!visible) return;

    const lineMat = new THREE.LineBasicMaterial({
      color: 0xfff5c2,
      transparent: true,
      opacity: 0.58,
    });
    const pts: number[] = [];
    for (const zid of unlockedZones) {
      const z = FARM_ZONES[zid];
      if (!z) continue;
      const x0 = z.minX * TILE_SIZE;
      const x1 = (z.maxX + 1) * TILE_SIZE;
      const z0 = z.minZ * TILE_SIZE;
      const z1 = (z.maxZ + 1) * TILE_SIZE;
      for (let gx = z.minX; gx <= z.maxX + 1; gx++) {
        const wx = gx * TILE_SIZE;
        pts.push(wx, 0.09, z0, wx, 0.09, z1);
      }
      for (let gz = z.minZ; gz <= z.maxZ + 1; gz++) {
        const wz = gz * TILE_SIZE;
        pts.push(x0, 0.09, wz, x1, 0.09, wz);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    editGridGroup.add(new THREE.LineSegments(geo, lineMat));
  };

  const setSelectedPlacement = (placement: PlacementRecord | null, valid = true) => {
    if (!placement) {
      selectionBox.visible = false;
      editArrowsGroup.visible = false;
      return;
    }
    const { w, d } = getRotatedFootprint(placement.footprintW, placement.footprintD, placement.rotation);
    const center = gridToWorld(placement.gridX, placement.gridZ, w, d);
    const h = placement.kind === 'shed' ? 2.8 : 0.7;
    selectionBox.scale.set(w * TILE_SIZE + 0.14, h, d * TILE_SIZE + 0.14);
    selectionBox.position.set(center.x, h * 0.5, center.z);
    selectionBox.visible = true;

    const halfW = (w * TILE_SIZE) / 2 + 0.35;
    const halfD = (d * TILE_SIZE) / 2 + 0.35;
    arrowMeshes[0].position.set(0, 0.38, halfD);
    arrowMeshes[1].position.set(0, 0.38, -halfD);
    arrowMeshes[2].position.set(halfW, 0.38, 0);
    arrowMeshes[3].position.set(-halfW, 0.38, 0);
    arrowMat.color.setHex(valid ? 0xffffff : 0xff3b3b);
    editArrowsGroup.position.set(center.x, 0, center.z);
    editArrowsGroup.visible = true;
  };

  const emptyPlotHoverMat = new THREE.MeshBasicMaterial({
    color: 0xffe066,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const emptyPlotHoverMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(TILE_SIZE * 2 - 0.14, TILE_SIZE * 2 - 0.14),
    emptyPlotHoverMat,
  );
  emptyPlotHoverMesh.rotation.x = -Math.PI / 2;
  emptyPlotHoverMesh.position.y = 0.08;
  emptyPlotHoverMesh.visible = false;
  worldGroup.add(emptyPlotHoverMesh);

  const setEmptyPlotHover = (gridX: number | null, gridZ: number | null) => {
    if (gridX === null || gridZ === null) {
      emptyPlotHoverMesh.visible = false;
      return;
    }
    const center = gridToWorld(gridX, gridZ, 2, 2);
    emptyPlotHoverMesh.position.set(center.x, 0.08, center.z);
    emptyPlotHoverMesh.visible = true;
  };

  const sprinklerCoverageGroup = new THREE.Group();
  sprinklerCoverageGroup.visible = false;
  worldGroup.add(sprinklerCoverageGroup);

  const coverageTileGeo = new THREE.PlaneGeometry(TILE_SIZE - 0.14, TILE_SIZE - 0.14);
  const coverageTileMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  const setSprinklerCoverage = (
    sprinklers: Array<Pick<PlacementRecord, 'gridX' | 'gridZ'>>,
    visible: boolean,
  ) => {
    while (sprinklerCoverageGroup.children.length > 0) {
      sprinklerCoverageGroup.remove(sprinklerCoverageGroup.children[0]);
    }
    sprinklerCoverageGroup.visible = visible;
    if (!visible || sprinklers.length === 0) return;

    const seen = new Set<string>();
    for (const sp of sprinklers) {
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const gx = sp.gridX + dx;
          const gz = sp.gridZ + dz;
          const key = `${gx},${gz}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const tile = new THREE.Mesh(coverageTileGeo, coverageTileMat);
          const center = gridToWorld(gx, gz, 1, 1);
          tile.rotation.x = -Math.PI / 2;
          tile.position.set(center.x, 0.075, center.z);
          sprinklerCoverageGroup.add(tile);
        }
      }
    }
  };

  const setGhostPreview = (placement: PlacementRecord | null, valid: boolean) => {
    if (!placement) {
      ghostBox.visible = false;
      return;
    }
    const { w, d } = getRotatedFootprint(placement.footprintW, placement.footprintD, placement.rotation);
    const center = gridToWorld(placement.gridX, placement.gridZ, w, d);
    const h = placement.kind === 'shed' ? 2.4 : 0.45;
    ghostBox.scale.set(w * TILE_SIZE - 0.08, h, d * TILE_SIZE - 0.08);
    ghostBox.position.set(center.x, h * 0.5 + 0.06, center.z);
    ghostMat.color.setHex(valid ? 0x3de868 : 0xff3b3b);
    ghostBox.visible = true;
  };

  const dispose = () => {
    const disposedGeos = new Set<THREE.BufferGeometry>([
      divotGeo,
      clodGeo,
      dewGeo,
      cropSeedGeo,
      cropSproutGeo,
      cropMidStemGeo,
      cropMidLeafGeo,
      cropWitheredGeo,
      cropWheatStalkGeo,
      cropWheatHeadGeo,
      cropBushGeo,
      cropFruitGeo,
      cropCarrotRootGeo,
      cropCarrotTopGeo,
      cropCornStalkGeo,
      cropCornCobGeo,
      cropPumpkinGeo,
      cropPumpkinStemGeo,
      animalBodyGeo,
      animalHeadGeo,
      orchardTrunkGeo,
      orchardCanopyGeo,
      orchardFruitGeo,
    ]);
    const disposedMats = new Set<THREE.Material>([
      leafDarkMat,
      leafBrightMat,
      witheredMat,
      seedMoundMat,
      modDewMat,
      ...Object.values(matureCropMats),
      ...Object.values(animalMats),
      ...Object.values(orchardMats),
    ]);
    for (const g of disposedGeos) g.dispose();
    for (const m of disposedMats) m.dispose();

    worldGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Sprite).isSprite) {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      }
    });
    for (const nl of nightPointLights) {
      scene.remove(nl.light);
      nl.light.dispose();
    }
    for (const r of visitorResources) {
      r.mat.dispose();
      r.tex.dispose();
    }
    scene.remove(furnaceLight);
    furnaceLight.dispose();
    scene.remove(campLight);
    campLight.dispose();
    scene.remove(worldGroup);
  };

  const getTargetWorldPosition = (targetId: string): THREE.Vector3 | null => {
    for (const obj of clickTargets) {
      const data = obj.userData as {
        clickType?: string;
        plotId?: string;
        treeId?: string;
        placementId?: string;
      };
      if (
        data.plotId === targetId ||
        data.treeId === targetId ||
        data.placementId === targetId ||
        data.clickType === targetId
      ) {
        const anchor = obj.parent && obj.parent.type === 'Group' ? obj.parent : obj;
        const out = new THREE.Vector3();
        anchor.getWorldPosition(out);
        out.y = 0;
        return out;
      }
    }
    return null;
  };

  const syncDeliveryState = (
    truckLoadRatio: number,
    boatStatus: 'docked' | 'away',
    boatFilledCrates: number,
    boatTotalCrates: number,
  ) => {
    deliveryTruck.setLoadRatio(truckLoadRatio);
    cargoBoat.syncState(boatStatus, boatFilledCrates, boatTotalCrates);
  };

  const triggerTruckDeparture = () => {
    deliveryTruck.triggerDeparture();
  };

  const triggerBoatDeparture = () => {
    cargoBoat.triggerDeparture();
  };

  return {
    worldGroup,
    clickTargets,
    starterPlots,
    glowingWindowMats,
    lanternGlassMats,
    nightPointLights,
    setPlotStage,
    setForestTreeStanding,
    setBarnRepaired,
    syncAnimalPens,
    syncOrchardTrees,
    syncVisitors,
    syncPlacements,
    movePlacementMesh,
    setEditGridVisible,
    setSelectedPlacement,
    setGhostPreview,
    setEmptyPlotHover,
    setSprinklersState,
    setSprinklerCoverage,
    setRainstorm,
    setUnlockedZones,
    setSelectedLockedZone,
    syncDeliveryState,
    triggerTruckDeparture,
    triggerBoatDeparture,
    spawnHeart,
    getTargetWorldPosition,
    updateAnimations,
    dispose,
  };
}
