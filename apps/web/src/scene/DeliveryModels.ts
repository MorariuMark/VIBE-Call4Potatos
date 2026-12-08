import * as THREE from 'three';
import type { ValleyTextures } from './pixelTextures.js';
import type { OutlineRegistry } from './toonAndOutlines.js';

export interface DeliveryModelDeps {
  worldGroup: THREE.Group;
  clickTargets: THREE.Object3D[];
  toonGradientMap: THREE.DataTexture;
  outlines: OutlineRegistry;
  tex: ValleyTextures;
  glowingWindowMats: THREE.MeshToonMaterial[];
  lanternGlassMats: THREE.MeshToonMaterial[];
  nightPointLights: { light: THREE.PointLight; maxInt: number }[];
  scene: THREE.Scene;
  riverCurve: THREE.CatmullRomCurve3;
}

export interface OrderBoardController {
  group: THREE.Group;
}

export interface DeliveryTruckController {
  group: THREE.Group;
  setLoadRatio: (ratio: number) => void;
  triggerDeparture: () => void;
  update: (dt: number, t: number) => void;
}

export interface CargoBoatController {
  group: THREE.Group;
  syncState: (status: 'docked' | 'away', filledCrates: number, totalCrates: number) => void;
  triggerDeparture: () => void;
  update: (dt: number, t: number) => void;
}

const ORDER_BOARD_POS = new THREE.Vector3(3.2, 0, 14.8);
const TRUCK_PARK_POS = new THREE.Vector3(6.2, 0, 17.5);
const BOAT_DOCK_POS = new THREE.Vector3(26.6, 0.2, 21.2);

export function buildOrderBoard(deps: DeliveryModelDeps): OrderBoardController {
  const {
    worldGroup,
    clickTargets,
    toonGradientMap,
    outlines,
    tex,
    lanternGlassMats,
    nightPointLights,
    scene,
  } = deps;

  const toonMat = (params: THREE.MeshToonMaterialParameters = {}) =>
    new THREE.MeshToonMaterial({ gradientMap: toonGradientMap, ...params });

  const postMat = toonMat({ color: 0x6b3a1b });
  const plankMat = toonMat({ map: tex.woodPlanks });
  const roofMat = toonMat({ map: tex.brownShingles });
  const trimMat = toonMat({ color: 0x4e2912 });

  const boardGroup = new THREE.Group();
  boardGroup.position.copy(ORDER_BOARD_POS);
  boardGroup.rotation.y = -0.22;

  // Stone base pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.14, 1.5), toonMat({ map: tex.cobble }));
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  outlines.addOutline(pad, 1.02);
  boardGroup.add(pad);

  // Twin timber support posts
  for (const sx of [-1.35, 1.35]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 0.24), postMat);
    post.position.set(sx, 1.45, 0);
    post.castShadow = true;
    outlines.addOutline(post, 1.03);
    boardGroup.add(post);
  }

  // Cork / plank bulletin backing
  const backing = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.65, 0.18), plankMat);
  backing.position.set(0, 1.68, 0);
  backing.castShadow = true;
  backing.receiveShadow = true;
  outlines.addOutline(backing, 1.025);
  boardGroup.add(backing);

  // Border frame bars
  for (const [fx, fy, fw, fh] of [
    [0, 2.52, 3.02, 0.16],
    [0, 0.84, 3.02, 0.16],
  ]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.24), trimMat);
    bar.position.set(fx, fy, 0);
    boardGroup.add(bar);
  }

  // Slanted shingled canopy roof
  for (const s of [-1, 1]) {
    const slope = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.15, 0.92), roofMat);
    slope.position.set(0, 2.86, s * 0.36);
    slope.rotation.x = s * 0.42;
    slope.castShadow = true;
    outlines.addOutline(slope, 1.025);
    boardGroup.add(slope);
  }

  // 6-9 pinned parchment notes (2 gold-trimmed premium notes)
  const noteCoords: Array<[number, number, boolean, number]> = [
    [-0.9, 2.08, true, -0.05],
    [-0.3, 2.08, false, 0.04],
    [0.3, 2.08, false, -0.03],
    [0.9, 2.08, true, 0.06],
    [-0.9, 1.4, false, 0.04],
    [-0.3, 1.4, false, -0.05],
    [0.3, 1.4, false, 0.03],
    [0.9, 1.4, false, -0.04],
  ];

  for (const [nx, ny, isPremium, tilt] of noteCoords) {
    const paperMat = toonMat({ color: isPremium ? 0xffe48a : 0xfbf2d8 });
    const note = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.04), paperMat);
    note.position.set(nx, ny, 0.11);
    note.rotation.z = tilt;
    outlines.addOutline(note, 1.04);
    boardGroup.add(note);

    const pin = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.09, 0.05),
      toonMat({ color: isPremium ? 0xe68a00 : 0xd63b2f }),
    );
    pin.position.set(nx, ny + 0.18, 0.14);
    boardGroup.add(pin);
  }

  // Header sign plate
  const headerPlate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 0.14), toonMat({ color: 0xf0c97d }));
  headerPlate.position.set(0, 2.55, 0.14);
  outlines.addOutline(headerPlate, 1.04);
  boardGroup.add(headerPlate);

  // Side lantern
  const lampGlassMat = toonMat({ color: 0xffe07d, emissive: 0xffae33, emissiveIntensity: 0.55 });
  lanternGlassMats.push(lampGlassMat);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), lampGlassMat);
  lamp.position.set(1.56, 2.2, 0.2);
  outlines.addOutline(lamp, 1.05);
  boardGroup.add(lamp);

  const boardLight = new THREE.PointLight(0xffb44d, 0, 10, 1.6);
  boardLight.position.set(ORDER_BOARD_POS.x + 1.4, 2.2, ORDER_BOARD_POS.z + 0.4);
  scene.add(boardLight);
  nightPointLights.push({ light: boardLight, maxInt: 2.6 });

  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 3.0, 1.4),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 1.5, 0);
  hitbox.userData = { clickType: 'orderBoard' };
  backing.userData = { clickType: 'orderBoard' };
  pad.userData = { clickType: 'orderBoard' };
  boardGroup.add(hitbox);
  clickTargets.push(hitbox, backing, pad);

  worldGroup.add(boardGroup);
  return { group: boardGroup };
}

export function buildDeliveryTruck(deps: DeliveryModelDeps): DeliveryTruckController {
  const { worldGroup, clickTargets, toonGradientMap, outlines, tex, glowingWindowMats } = deps;

  const toonMat = (params: THREE.MeshToonMaterialParameters = {}) =>
    new THREE.MeshToonMaterial({ gradientMap: toonGradientMap, ...params });

  // Loading bay gravel pad
  const bayPad = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.12, 3.4), toonMat({ map: tex.cobble }));
  bayPad.position.set(TRUCK_PARK_POS.x, 0.06, TRUCK_PARK_POS.z);
  bayPad.receiveShadow = true;
  outlines.addOutline(bayPad, 1.015);
  bayPad.userData = { clickType: 'deliveryTruck' };
  worldGroup.add(bayPad);
  clickTargets.push(bayPad);

  const truckGroup = new THREE.Group();
  truckGroup.position.set(TRUCK_PARK_POS.x, 0.12, TRUCK_PARK_POS.z);
  // Facing west (-X) toward the central road so it pulls straight out onto the road
  truckGroup.rotation.y = -Math.PI / 2;

  const truckBodyGroup = new THREE.Group();
  truckGroup.add(truckBodyGroup);

  const redPaint = toonMat({ color: 0xd93b2b });
  const creamPaint = toonMat({ color: 0xf7ecd2 });
  const darkMetal = toonMat({ color: 0x353b45 });
  const chromeMat = toonMat({ color: 0xcbd5e1 });
  const woodBedMat = toonMat({ map: tex.woodPlanks });
  const tireMat = toonMat({ color: 0x202226 });
  const headlightMat = toonMat({ color: 0xfff099, emissive: 0xffd24c, emissiveIntensity: 0.7 });
  glowingWindowMats.push(headlightMat);

  // Chassis frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 4.4), darkMetal);
  chassis.position.set(0, 0.44, 0);
  chassis.castShadow = true;
  outlines.addOutline(chassis, 1.02);
  truckBodyGroup.add(chassis);

  // Bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 0.22), chromeMat);
  frontBumper.position.set(0, 0.45, 2.26);
  outlines.addOutline(frontBumper, 1.04);
  truckBodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 0.2), chromeMat);
  rearBumper.position.set(0, 0.45, -2.26);
  outlines.addOutline(rearBumper, 1.04);
  truckBodyGroup.add(rearBumper);

  // Hood + Grille (front is +Z in local space)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 1.05), redPaint);
  hood.position.set(0, 0.9, 1.62);
  hood.castShadow = true;
  outlines.addOutline(hood, 1.025);
  truckBodyGroup.add(hood);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 0.08), chromeMat);
  grille.position.set(0, 0.85, 2.16);
  truckBodyGroup.add(grille);

  for (const hx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.08), headlightMat);
    hl.position.set(hx, 0.86, 2.16);
    truckBodyGroup.add(hl);
  }

  // Cab
  const cabLower = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.85, 1.32), redPaint);
  cabLower.position.set(0, 0.98, 0.56);
  cabLower.castShadow = true;
  outlines.addOutline(cabLower, 1.02);
  truckBodyGroup.add(cabLower);

  const cabUpper = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.72, 1.15), creamPaint);
  cabUpper.position.set(0, 1.72, 0.48);
  cabUpper.castShadow = true;
  outlines.addOutline(cabUpper, 1.02);
  truckBodyGroup.add(cabUpper);

  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.14, 1.28), creamPaint);
  cabRoof.position.set(0, 2.1, 0.48);
  outlines.addOutline(cabRoof, 1.025);
  truckBodyGroup.add(cabRoof);

  const windowMat = toonMat({ color: 0x99d9f2, emissive: 0xffc864, emissiveIntensity: 0.25 });
  glowingWindowMats.push(windowMat);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.48, 0.08), windowMat);
  windshield.position.set(0, 1.72, 1.06);
  truckBodyGroup.add(windshield);

  for (const sx of [-0.9, 0.9]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.75), windowMat);
    sideWin.position.set(sx, 1.72, 0.5);
    truckBodyGroup.add(sideWin);
  }

  // Exhaust pipe
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.35, 6), chromeMat);
  exhaust.position.set(-0.98, 1.45, -0.02);
  outlines.addOutline(exhaust, 1.04);
  truckBodyGroup.add(exhaust);

  // Wooden cargo bed
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.16, 2.25), woodBedMat);
  bedFloor.position.set(0, 0.64, -1.06);
  bedFloor.castShadow = true;
  bedFloor.receiveShadow = true;
  outlines.addOutline(bedFloor, 1.02);
  truckBodyGroup.add(bedFloor);

  for (const sx of [-0.94, 0.94]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.68, 2.24), woodBedMat);
    wall.position.set(sx, 1.05, -1.06);
    wall.castShadow = true;
    outlines.addOutline(wall, 1.025);
    truckBodyGroup.add(wall);
  }
  const frontBedWall = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.68, 0.12), woodBedMat);
  frontBedWall.position.set(0, 1.05, -0.02);
  truckBodyGroup.add(frontBedWall);

  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.56, 0.12), woodBedMat);
  tailgate.position.set(0, 0.98, -2.14);
  outlines.addOutline(tailgate, 1.025);
  truckBodyGroup.add(tailgate);

  // 6 dynamic crates inside truck cargo bed (appear as player loads order)
  const bedCrates: THREE.Group[] = [];
  const cratePalette = [0xe8b954, 0xd46a3b, 0x7cb844, 0xe8b954, 0xd46a3b, 0x7cb844];
  for (let i = 0; i < 6; i++) {
    const cg = new THREE.Group();
    const col = i % 2;
    const row = Math.floor(i / 2);
    cg.position.set(col === 0 ? -0.44 : 0.44, 1.02, -0.52 - row * 0.62);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.58, 0.52), woodBedMat);
    box.castShadow = true;
    outlines.addOutline(box, 1.03);
    cg.add(box);
    const goods = new THREE.Mesh(
      new THREE.BoxGeometry(0.52, 0.16, 0.36),
      toonMat({ color: cratePalette[i] }),
    );
    goods.position.y = 0.32;
    cg.add(goods);
    cg.visible = false;
    truckBodyGroup.add(cg);
    bedCrates.push(cg);
  }

  // 4 rotating chunky wheels
  const wheelMeshes: THREE.Group[] = [];
  for (const [wx, wz] of [
    [-0.98, 1.38],
    [0.98, 1.38],
    [-0.98, -1.25],
    [0.98, -1.25],
  ]) {
    const wg = new THREE.Group();
    wg.position.set(wx, 0.38, wz);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    outlines.addOutline(tire, 1.03);
    wg.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.3, 8), chromeMat);
    hub.rotation.z = Math.PI / 2;
    wg.add(hub);
    truckGroup.add(wg);
    wheelMeshes.push(wg);
  }

  // Generous clickable hitbox
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.4, 5.0),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 1.2, 0);
  hitbox.userData = { clickType: 'deliveryTruck' };
  cabLower.userData = { clickType: 'deliveryTruck' };
  bedFloor.userData = { clickType: 'deliveryTruck' };
  truckGroup.add(hitbox);
  clickTargets.push(hitbox, cabLower, bedFloor);

  worldGroup.add(truckGroup);

  type TruckAnimPhase = 'parked' | 'pullout' | 'depart_south' | 'return_north' | 'pullin';
  let phase: TruckAnimPhase = 'parked';
  let phaseProgress = 0;

  const setLoadRatio = (ratio: number) => {
    if (phase !== 'parked') return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const visibleCount = clamped <= 0 ? 0 : Math.max(1, Math.round(clamped * bedCrates.length));
    for (let i = 0; i < bedCrates.length; i++) {
      bedCrates[i].visible = i < visibleCount;
    }
  };

  const triggerDeparture = () => {
    for (const c of bedCrates) c.visible = true;
    phase = 'pullout';
    phaseProgress = 0;
  };

  const update = (dt: number, t: number) => {
    if (phase === 'parked') {
      truckGroup.position.set(TRUCK_PARK_POS.x, 0.12, TRUCK_PARK_POS.z);
      truckGroup.rotation.y = -Math.PI / 2;
      truckBodyGroup.position.y = Math.sin(t * 16) * 0.012;
      return;
    }

    let wheelSpin = 0;
    truckBodyGroup.position.y = Math.sin(t * 24) * 0.024;

    if (phase === 'pullout') {
      phaseProgress += dt * 0.9;
      const p = Math.min(1, phaseProgress);
      // Drive from (6.2, 17.5) onto road (-0.5, 19.0) and turn south (+Z)
      const smooth = p * p * (3 - 2 * p);
      truckGroup.position.x = THREE.MathUtils.lerp(TRUCK_PARK_POS.x, -0.5, smooth);
      truckGroup.position.z = THREE.MathUtils.lerp(TRUCK_PARK_POS.z, 19.5, smooth);
      truckGroup.rotation.y = THREE.MathUtils.lerp(-Math.PI / 2, 0, smooth);
      wheelSpin = dt * 9;
      if (p >= 1) {
        phase = 'depart_south';
        phaseProgress = 0;
      }
    } else if (phase === 'depart_south') {
      phaseProgress += dt * 0.42;
      const p = Math.min(1, phaseProgress);
      truckGroup.position.set(-0.5, 0.12, THREE.MathUtils.lerp(19.5, 62.0, p));
      truckGroup.rotation.y = 0;
      wheelSpin = dt * 14;
      if (p >= 1) {
        for (const c of bedCrates) c.visible = false;
        phase = 'return_north';
        phaseProgress = 0;
      }
    } else if (phase === 'return_north') {
      phaseProgress += dt * 0.5;
      const p = Math.min(1, phaseProgress);
      truckGroup.position.set(-0.5, 0.12, THREE.MathUtils.lerp(62.0, 19.5, p));
      truckGroup.rotation.y = Math.PI;
      wheelSpin = dt * 14;
      if (p >= 1) {
        phase = 'pullin';
        phaseProgress = 0;
      }
    } else if (phase === 'pullin') {
      phaseProgress += dt * 0.85;
      const p = Math.min(1, phaseProgress);
      const smooth = p * p * (3 - 2 * p);
      truckGroup.position.x = THREE.MathUtils.lerp(-0.5, TRUCK_PARK_POS.x, smooth);
      truckGroup.position.z = THREE.MathUtils.lerp(19.5, TRUCK_PARK_POS.z, smooth);
      // Smoothly turn from facing north (PI) or east (+PI/2) into parked (-PI/2)
      truckGroup.rotation.y = THREE.MathUtils.lerp(Math.PI / 2, -Math.PI / 2, smooth);
      wheelSpin = dt * 8;
      if (p >= 1) {
        phase = 'parked';
        phaseProgress = 0;
      }
    }

    for (const w of wheelMeshes) {
      w.rotation.x += wheelSpin;
    }
  };

  return { group: truckGroup, setLoadRatio, triggerDeparture, update };
}

export function buildCargoBoat(deps: DeliveryModelDeps): CargoBoatController {
  const {
    worldGroup,
    clickTargets,
    toonGradientMap,
    outlines,
    tex,
    glowingWindowMats,
    lanternGlassMats,
    riverCurve,
  } = deps;

  const toonMat = (params: THREE.MeshToonMaterialParameters = {}) =>
    new THREE.MeshToonMaterial({ gradientMap: toonGradientMap, ...params });

  const hullWoodMat = toonMat({ map: tex.woodPlanks });
  const trimWoodMat = toonMat({ color: 0x5c3016 });
  const redTrimMat = toonMat({ color: 0xc9382b });
  const cabinWhiteMat = toonMat({ color: 0xf4efe6 });
  const roofMat = toonMat({ map: tex.brownShingles });
  const metalMat = toonMat({ color: 0x454c59 });

  const boatGroup = new THREE.Group();
  boatGroup.position.copy(BOAT_DOCK_POS);

  // Main wooden barge hull
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.65, 6.2), trimWoodMat);
  lowerHull.position.y = 0.15;
  lowerHull.castShadow = true;
  outlines.addOutline(lowerHull, 1.02);
  boatGroup.add(lowerHull);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.22, 6.6), hullWoodMat);
  deck.position.y = 0.56;
  deck.castShadow = true;
  deck.receiveShadow = true;
  outlines.addOutline(deck, 1.02);
  boatGroup.add(deck);

  // Tapered bow prow (+Z is south/downstream)
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.8, 4), hullWoodMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.0, 0.45, 1.0);
  bow.position.set(0, 0.48, 3.85);
  bow.castShadow = true;
  outlines.addOutline(bow, 1.025);
  boatGroup.add(bow);

  // Red & white side gunwales
  for (const sx of [-1.28, 1.28]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 6.2), redTrimMat);
    rail.position.set(sx, 0.82, 0);
    outlines.addOutline(rail, 1.03);
    boatGroup.add(rail);
  }

  // Aft wheelhouse cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.55, 2.0), cabinWhiteMat);
  cabin.position.set(0, 1.44, -2.05);
  cabin.castShadow = true;
  outlines.addOutline(cabin, 1.02);
  boatGroup.add(cabin);

  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.18, 2.3), roofMat);
  cabinRoof.position.set(0, 2.3, -2.05);
  cabinRoof.castShadow = true;
  outlines.addOutline(cabinRoof, 1.025);
  boatGroup.add(cabinRoof);

  // Glowing cabin windows
  const portWinMat = toonMat({ color: 0xffdf70, emissive: 0xffb833, emissiveIntensity: 0.65 });
  glowingWindowMats.push(portWinMat);
  const frontWin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.52, 0.1), portWinMat);
  frontWin.position.set(0, 1.65, -1.03);
  boatGroup.add(frontWin);

  for (const sx of [-1.07, 1.07]) {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.9), portWinMat);
    sideWin.position.set(sx, 1.65, -2.05);
    boatGroup.add(sideWin);
  }

  // Smokestack funnel
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.05, 8), metalMat);
  funnel.position.set(0.45, 2.85, -2.35);
  funnel.castShadow = true;
  outlines.addOutline(funnel, 1.03);
  boatGroup.add(funnel);
  const funnelBand = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.22, 8), redTrimMat);
  funnelBand.position.set(0.45, 3.15, -2.35);
  boatGroup.add(funnelBand);

  // Bow lantern mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.45, 6), trimWoodMat);
  mast.position.set(0, 1.38, 3.1);
  boatGroup.add(mast);
  const bowLampMat = toonMat({ color: 0xffe07d, emissive: 0xffae33, emissiveIntensity: 0.6 });
  lanternGlassMats.push(bowLampMat);
  const bowLamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.24), bowLampMat);
  bowLamp.position.set(0, 2.05, 3.1);
  boatGroup.add(bowLamp);

  // 5 dynamic cargo crates on the open forward deck
  const deckCrates: THREE.Group[] = [];
  const crateSlots: Array<[number, number, number]> = [
    [-0.58, 1.02, 0.2],
    [0.58, 1.02, 0.2],
    [-0.58, 1.02, 1.4],
    [0.58, 1.02, 1.4],
    [0, 1.02, 2.42],
  ];
  const crateColors = [0xf0be3c, 0xd46a3b, 0x62cc33, 0xf27918, 0x9c6638];

  for (let i = 0; i < crateSlots.length; i++) {
    const [cx, cy, cz] = crateSlots[i];
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.7, 0.95), hullWoodMat);
    box.castShadow = true;
    outlines.addOutline(box, 1.03);
    cg.add(box);
    const tarp = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.14, 0.75),
      toonMat({ color: crateColors[i] }),
    );
    tarp.position.y = 0.4;
    cg.add(tarp);
    cg.visible = false;
    boatGroup.add(cg);
    deckCrates.push(cg);
  }

  // Click hitbox
  const hitbox = new THREE.Mesh(
    new THREE.BoxGeometry(3.1, 3.0, 7.6),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 1.4, 0.2);
  hitbox.userData = { clickType: 'cargoBoat' };
  deck.userData = { clickType: 'cargoBoat' };
  cabin.userData = { clickType: 'cargoBoat' };
  boatGroup.add(hitbox);
  clickTargets.push(hitbox, deck, cabin);

  worldGroup.add(boatGroup);

  type BoatAnimPhase = 'docked' | 'sailing_out' | 'away' | 'sailing_in';
  let phase: BoatAnimPhase = 'docked';
  let desiredStatus: 'docked' | 'away' = 'docked';
  let riverT = 0.46; // riverCurve t near z ~ 21.2

  const findDockT = (): number => {
    let bestT = 0.46;
    let bestDist = Infinity;
    for (let i = 0; i <= 100; i++) {
      const candidateT = i / 100;
      const pt = riverCurve.getPoint(candidateT);
      const d = Math.hypot(pt.x - BOAT_DOCK_POS.x, pt.z - BOAT_DOCK_POS.z);
      if (d < bestDist) {
        bestDist = d;
        bestT = candidateT;
      }
    }
    return bestT;
  };
  const dockCurveT = findDockT();
  riverT = dockCurveT;

  const syncState = (status: 'docked' | 'away', filledCrates: number, totalCrates: number) => {
    const prevDesired = desiredStatus;
    desiredStatus = status;

    if (phase === 'docked' || phase === 'sailing_in') {
      const ratio = totalCrates > 0 ? filledCrates / totalCrates : 0;
      const visibleCount =
        filledCrates <= 0 ? 0 : Math.min(deckCrates.length, Math.max(1, Math.round(ratio * deckCrates.length)));
      for (let i = 0; i < deckCrates.length; i++) {
        deckCrates[i].visible = i < visibleCount;
      }
    }

    if (status === 'away' && phase === 'docked') {
      phase = 'away';
      boatGroup.visible = false;
    } else if (status === 'docked' && (prevDesired === 'away' || phase === 'away')) {
      boatGroup.visible = true;
      riverT = 0.96;
      phase = 'sailing_in';
    }
  };

  const triggerDeparture = () => {
    for (const c of deckCrates) c.visible = true;
    boatGroup.visible = true;
    desiredStatus = 'away';
    phase = 'sailing_out';
    riverT = dockCurveT;
  };

  const update = (dt: number, t: number) => {
    if (phase === 'away') {
      boatGroup.visible = false;
      return;
    }
    boatGroup.visible = true;

    const bobY = 0.16 + Math.sin(t * 2.0) * 0.05;
    const rollZ = Math.sin(t * 1.6) * 0.035;

    if (phase === 'docked') {
      boatGroup.position.set(BOAT_DOCK_POS.x, bobY, BOAT_DOCK_POS.z);
      boatGroup.rotation.set(0, 0, rollZ);
      return;
    }

    if (phase === 'sailing_out') {
      riverT = Math.min(0.98, riverT + dt * 0.14);
      const pt = riverCurve.getPoint(riverT);
      const tan = riverCurve.getTangent(riverT);
      boatGroup.position.set(pt.x, bobY, pt.z);
      boatGroup.rotation.set(0, Math.atan2(tan.x, tan.z), rollZ);
      if (riverT >= 0.98) {
        phase = 'away';
        boatGroup.visible = false;
      }
    } else if (phase === 'sailing_in') {
      riverT = Math.max(dockCurveT, riverT - dt * 0.16);
      const pt = riverCurve.getPoint(riverT);
      const tan = riverCurve.getTangent(riverT);
      boatGroup.position.set(pt.x, bobY, pt.z);
      boatGroup.rotation.set(0, Math.atan2(-tan.x, -tan.z), rollZ);
      if (riverT <= dockCurveT) {
        phase = 'docked';
        boatGroup.position.set(BOAT_DOCK_POS.x, bobY, BOAT_DOCK_POS.z);
        boatGroup.rotation.set(0, 0, rollZ);
      }
    }
  };

  return { group: boatGroup, syncState, triggerDeparture, update };
}
