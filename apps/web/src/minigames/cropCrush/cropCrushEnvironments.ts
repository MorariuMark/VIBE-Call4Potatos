import * as THREE from 'three';
import type { OutlineRegistry } from '../../scene/toonAndOutlines.js';

export type CropCrushEnvironmentId = 'meadow' | 'autumn' | 'starlight';

export interface CropCrushEnvironmentSpec {
  id: CropCrushEnvironmentId;
  label: string;
  emoji: string;
}

export const CROP_CRUSH_ENVIRONMENTS: CropCrushEnvironmentSpec[] = [
  { id: 'meadow', label: 'Sunny Meadow', emoji: '☀️' },
  { id: 'autumn', label: 'Autumn Harvest', emoji: '🍂' },
  { id: 'starlight', label: 'Starlight Barn', emoji: '✨' },
];

export interface BuiltEnvironment {
  group: THREE.Group;
  trimMaterial: THREE.MeshBasicMaterial;
  skyColor: number;
  lighting: {
    hemiSky: number;
    hemiGround: number;
    dirColor: number;
    dirIntensity: number;
  };
  update: (dt: number, t: number) => void;
  dispose: () => void;
}

interface Drifter {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
}

export function buildCropCrushEnvironment(
  envId: CropCrushEnvironmentId,
  boardSpan: number,
  gradientMap: THREE.DataTexture,
  outlines: OutlineRegistry,
): BuiltEnvironment {
  const group = new THREE.Group();
  const drifters: Drifter[] = [];
  const swayers: THREE.Object3D[] = [];

  const theme =
    envId === 'meadow'
      ? {
          sky: 0x7bdff2,
          ground: 0x52b788,
          wood: 0x8d5524,
          woodTrim: 0xb0723b,
          trimGlow: 0xffe066,
          hemiSky: 0xfffbeb,
          hemiGround: 0x3b7a57,
          dirColor: 0xfff3d1,
          dirIntensity: 1.25,
        }
      : envId === 'autumn'
        ? {
            sky: 0xf4a261,
            ground: 0xbc6c25,
            wood: 0x6c3818,
            woodTrim: 0x9c5527,
            trimGlow: 0xffb703,
            hemiSky: 0xffecd1,
            hemiGround: 0x6b3b1e,
            dirColor: 0xffd199,
            dirIntensity: 1.2,
          }
        : {
            sky: 0x16193b,
            ground: 0x243b55,
            wood: 0x3c2745,
            woodTrim: 0x5a3e6b,
            trimGlow: 0x64dfdf,
            hemiSky: 0x9fa8da,
            hemiGround: 0x151c33,
            dirColor: 0xc5cae9,
            dirIntensity: 1.05,
          };

  const makeToon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap });

  // Ground plane
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), makeToon(theme.ground));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.35;
  group.add(ground);

  // Recessed 3D Wooden Planter Frame around the 6x6 board
  const baseBox = new THREE.Mesh(
    new THREE.BoxGeometry(boardSpan + 0.55, 0.34, boardSpan + 0.55),
    makeToon(theme.wood),
  );
  baseBox.position.y = -0.22;
  outlines.addOutline(baseBox, 1.02);
  group.add(baseBox);

  const halfOuter = (boardSpan + 0.45) / 2;
  const railThickness = 0.34;
  const railHeight = 0.46;
  const railMat = makeToon(theme.woodTrim);

  const railSpecs: Array<[number, number, number, number]> = [
    [0, -halfOuter, boardSpan + 0.85, railThickness],
    [0, halfOuter, boardSpan + 0.85, railThickness],
    [-halfOuter, 0, railThickness, boardSpan + 0.25],
    [halfOuter, 0, railThickness, boardSpan + 0.25],
  ];
  for (const [rx, rz, rw, rd] of railSpecs) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, railHeight, rd), railMat);
    rail.position.set(rx, 0.04, rz);
    outlines.addOutline(rail, 1.03);
    group.add(rail);
  }

  // Corner posts with brass studs
  const postMat = makeToon(theme.wood);
  const studMat = makeToon(0xffd166);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.48), postMat);
      post.position.set(sx * halfOuter, 0.1, sz * halfOuter);
      outlines.addOutline(post, 1.04);
      group.add(post);

      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 8), studMat);
      stud.position.set(sx * halfOuter, 0.43, sz * halfOuter);
      group.add(stud);
    }
  }

  // Glowing inner combo-reactive trim frame
  const trimMaterial = new THREE.MeshBasicMaterial({ color: theme.trimGlow });
  const trimSpan = boardSpan + 0.14;
  const trimBars: Array<[number, number, number, number]> = [
    [0, -trimSpan / 2, trimSpan, 0.06],
    [0, trimSpan / 2, trimSpan, 0.06],
    [-trimSpan / 2, 0, 0.06, trimSpan],
    [trimSpan / 2, 0, 0.06, trimSpan],
  ];
  for (const [tx, tz, tw, td] of trimBars) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.06, td), trimMaterial);
    bar.position.set(tx, 0.24, tz);
    group.add(bar);
  }

  // 3D Perimeter Props outside the board frame so top-down view looks like a cozy diorama
  const propOffset = halfOuter + 1.05;

  if (envId === 'meadow') {
    // White picket fence posts on left & right + swaying 3D sunflowers + red barn corner
    const picketMat = makeToon(0xfff8f0);
    for (const side of [-1, 1]) {
      for (let i = -3; i <= 3; i++) {
        const picket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.14), picketMat);
        picket.position.set(side * (halfOuter + 0.62), 0.05, i * 1.15);
        outlines.addOutline(picket, 1.05);
        group.add(picket);
      }
    }

    // 3D Sunflowers at corners
    const stemMat = makeToon(0x2d6a4f);
    const petalMat = makeToon(0xffd60a);
    const centerMat = makeToon(0x5c3a21);
    const flowerPositions: Array<[number, number]> = [
      [-propOffset - 0.35, -2.5],
      [-propOffset - 0.5, 1.9],
      [propOffset + 0.35, -1.8],
      [propOffset + 0.45, 2.4],
    ];
    for (const [fx, fz] of flowerPositions) {
      const fl = new THREE.Group();
      fl.position.set(fx, -0.2, fz);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6), stemMat);
      stem.position.y = 0.45;
      fl.add(stem);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 10), petalMat);
      head.position.y = 0.95;
      outlines.addOutline(head, 1.05);
      fl.add(head);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), centerMat);
      core.position.y = 1.02;
      fl.add(core);
      group.add(fl);
      swayers.push(fl);
    }

    // Floating sunlit pollen sparkles
    const pollenMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (halfOuter + 0.6 + (i % 3) * 0.65);
      const bz = ((i - 6) / 6) * 3.6;
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), pollenMat);
      m.position.set(bx, 1.1, bz);
      group.add(m);
      drifters.push({ mesh: m, baseX: bx, baseY: 1.1, baseZ: bz, speed: 1.4 + (i % 4) * 0.3, phase: i });
    }
  } else if (envId === 'autumn') {
    // 3D Hay bales & carved pumpkins around perimeter + drifting maple leaves
    const hayMat = makeToon(0xe9c46a);
    const pumpMat = makeToon(0xf77f00);
    const stemMat = makeToon(0x386641);

    const hayCoords: Array<[number, number, number]> = [
      [-propOffset - 0.3, -2.3, 0.2],
      [propOffset + 0.3, 2.1, -0.3],
    ];
    for (const [hx, hz, rot] of hayCoords) {
      const bale = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.8), hayMat);
      bale.position.set(hx, 0.05, hz);
      bale.rotation.y = rot;
      outlines.addOutline(bale, 1.04);
      group.add(bale);
    }

    const pumpCoords: Array<[number, number]> = [
      [-propOffset - 0.15, 1.8],
      [propOffset + 0.2, -2.0],
      [-propOffset - 0.4, 0.1],
      [propOffset + 0.35, 0.2],
    ];
    for (const [px, pz] of pumpCoords) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), pumpMat);
      p.scale.set(1.15, 0.82, 1.15);
      p.position.set(px, 0.05, pz);
      outlines.addOutline(p, 1.05);
      group.add(p);

      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.25, 6), stemMat);
      st.position.set(px, 0.45, pz);
      group.add(st);
    }

    const leafColors = [0xe63946, 0xf77f00, 0xfcbf49];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (halfOuter + 0.55 + (i % 3) * 0.65);
      const bz = ((i - 7) / 7) * 3.8;
      const leaf = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.04, 0.2),
        new THREE.MeshBasicMaterial({ color: leafColors[i % leafColors.length]! }),
      );
      leaf.position.set(bx, 1.25, bz);
      group.add(leaf);
      drifters.push({ mesh: leaf, baseX: bx, baseY: 1.25, baseZ: bz, speed: 1.2 + (i % 3) * 0.4, phase: i * 0.9 });
    }
  } else {
    // Starlight Barn: glowing lanterns + luminous mushrooms + fireflies
    const postWoodMat = makeToon(0x3a2e4d);
    const lanternGlassMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
    const mushCapMat = makeToon(0x64dfdf);

    const lanternCoords: Array<[number, number]> = [
      [-propOffset - 0.2, -2.2],
      [propOffset + 0.2, -2.2],
      [-propOffset - 0.2, 2.2],
      [propOffset + 0.2, 2.2],
    ];
    for (const [lx, lz] of lanternCoords) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.1, 8), postWoodMat);
      post.position.set(lx, 0.2, lz);
      outlines.addOutline(post, 1.05);
      group.add(post);

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lanternGlassMat);
      lamp.position.set(lx, 0.85, lz);
      group.add(lamp);
      swayers.push(lamp);
    }

    for (const [mx, mz] of [[-propOffset - 0.35, 0], [propOffset + 0.35, 0.3]] as Array<[number, number]>) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 8), mushCapMat);
      cap.position.set(mx, 0.15, mz);
      outlines.addOutline(cap, 1.05);
      group.add(cap);
    }

    const fireflyMat = new THREE.MeshBasicMaterial({ color: 0xffea00 });
    for (let i = 0; i < 16; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const bx = side * (halfOuter + 0.4 + (i % 4) * 0.55);
      const bz = ((i - 8) / 8) * 3.8;
      const ff = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), fireflyMat);
      ff.position.set(bx, 1.2, bz);
      group.add(ff);
      drifters.push({ mesh: ff, baseX: bx, baseY: 1.2, baseZ: bz, speed: 1.7 + (i % 5) * 0.25, phase: i * 1.1 });
    }
  }

  const update = (_dt: number, t: number) => {
    for (let i = 0; i < swayers.length; i++) {
      const obj = swayers[i]!;
      if (envId === 'starlight') {
        const s = 1 + Math.sin(t * 3.5 + i) * 0.1;
        obj.scale.setScalar(s);
      } else {
        obj.rotation.z = Math.sin(t * 1.8 + i) * 0.08;
      }
    }
    for (const d of drifters) {
      d.mesh.position.x = d.baseX + Math.sin(t * d.speed + d.phase) * 0.28;
      d.mesh.position.z = d.baseZ + Math.cos(t * d.speed * 0.8 + d.phase) * 0.28;
      d.mesh.position.y = d.baseY + Math.sin(t * 2.2 + d.phase) * 0.2;
      d.mesh.rotation.y = t * 2 + d.phase;
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (obj.material !== outlines.outlineMat) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      }
    });
  };

  return {
    group,
    trimMaterial,
    skyColor: theme.sky,
    lighting: {
      hemiSky: theme.hemiSky,
      hemiGround: theme.hemiGround,
      dirColor: theme.dirColor,
      dirIntensity: theme.dirIntensity,
    },
    update,
    dispose,
  };
}
