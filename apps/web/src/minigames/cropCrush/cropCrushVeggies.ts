import * as THREE from 'three';
import type { OutlineRegistry } from '../../scene/toonAndOutlines.js';
import type { CropTileKind, CropTileSpecial } from './cropCrushLogic.js';

export const VEGGIE_COLORS: Record<CropTileKind, number> = {
  tomato: 0xff2a3c,
  carrot: 0xff7b00,
  corn: 0xffd60a,
  broccoli: 0x2ec43b,
  radish: 0xff4dc4,
  eggplant: 0x7b2cbf,
};

function addVeggieOutline(
  mesh: THREE.Mesh,
  outlineMat: THREE.MeshBasicMaterial,
  thickness = 1.07,
): void {
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.scale.setScalar(thickness);
  outline.userData.sharedMaterial = true;
  outline.userData.sharedGeometry = true;
  mesh.add(outline);
}

function makeToonMat(color: number, gradientMap: THREE.DataTexture, emissive = 0x000000, emissiveIntensity = 0): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap,
    emissive,
    emissiveIntensity,
  });
}

function addGlossHighlight(parent: THREE.Object3D, x: number, y: number, z: number, radius = 0.085): void {
  const geo = new THREE.SphereGeometry(radius, 8, 8);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const dot = new THREE.Mesh(geo, mat);
  dot.position.set(x, y, z);
  dot.scale.set(1.2, 0.7, 0.9);
  parent.add(dot);
}

export function build3DVeggieMesh(
  kind: CropTileKind,
  special: CropTileSpecial,
  gradientMap: THREE.DataTexture,
  outlines: OutlineRegistry,
): THREE.Group {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const outlineMat = outlines.outlineMat;

  if (kind === 'tomato') {
    const geo = new THREE.SphereGeometry(0.36, 16, 12);
    const mat = makeToonMat(VEGGIE_COLORS.tomato, gradientMap);
    const sphere = new THREE.Mesh(geo, mat);
    sphere.scale.set(1.08, 0.82, 1.04);
    sphere.position.y = 0.24;
    addVeggieOutline(sphere, outlineMat);
    body.add(sphere);

    // 5-petal star calyx on top
    const leafMat = makeToonMat(0x2fb344, gradientMap);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 5), leafMat);
      petal.position.set(Math.cos(ang) * 0.09, 0.51, Math.sin(ang) * 0.09);
      petal.rotation.z = -Math.PI / 2;
      petal.rotation.y = -ang;
      body.add(petal);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.14, 6), leafMat);
    stem.position.y = 0.57;
    body.add(stem);

    addGlossHighlight(body, -0.13, 0.45, -0.1, 0.08);
  } else if (kind === 'carrot') {
    const pivot = new THREE.Group();
    pivot.rotation.set(0.35, 0.2, -0.45);
    pivot.position.set(0, 0.28, 0);

    const coneGeo = new THREE.ConeGeometry(0.24, 0.68, 12);
    const coneMat = makeToonMat(VEGGIE_COLORS.carrot, gradientMap);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.rotation.x = Math.PI;
    addVeggieOutline(cone, outlineMat);
    pivot.add(cone);

    // Leafy green top tuft
    const leafMat = makeToonMat(0x30c94b, gradientMap);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.26, 6), leafMat);
      leaf.position.set((i - 1) * 0.07, 0.43, 0);
      leaf.rotation.z = (1 - i) * 0.28;
      addVeggieOutline(leaf, outlineMat, 1.08);
      pivot.add(leaf);
    }
    addGlossHighlight(pivot, -0.09, 0.22, -0.12, 0.065);
    body.add(pivot);
  } else if (kind === 'corn') {
    const pivot = new THREE.Group();
    pivot.rotation.set(0.25, 0.15, -0.35);
    pivot.position.set(0, 0.29, 0);

    const cobGeo = new THREE.CapsuleGeometry(0.19, 0.34, 6, 12);
    const cobMat = makeToonMat(VEGGIE_COLORS.corn, gradientMap);
    const cob = new THREE.Mesh(cobGeo, cobMat);
    addVeggieOutline(cob, outlineMat);
    pivot.add(cob);

    // Subtle kernel rings
    const ringMat = makeToonMat(0xf59f00, gradientMap);
    for (let i = -1; i <= 1; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 6, 12), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = i * 0.11;
      pivot.add(ring);
    }

    // Husk leaves
    const huskMat = makeToonMat(0x56cf42, gradientMap);
    for (const side of [-1, 1]) {
      const husk = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.44, 6), huskMat);
      husk.position.set(side * 0.15, -0.12, 0.03);
      husk.rotation.z = -side * 0.45;
      addVeggieOutline(husk, outlineMat);
      pivot.add(husk);
    }
    addGlossHighlight(pivot, -0.08, 0.16, -0.13, 0.06);
    body.add(pivot);
  } else if (kind === 'broccoli') {
    const stalkMat = makeToonMat(0x8be263, gradientMap);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.26, 8), stalkMat);
    stalk.position.y = 0.16;
    addVeggieOutline(stalk, outlineMat);
    body.add(stalk);

    const crownMat = makeToonMat(VEGGIE_COLORS.broccoli, gradientMap);
    const puffs: Array<[number, number, number, number]> = [
      [0, 0.42, 0, 0.22],
      [-0.18, 0.34, 0.12, 0.17],
      [0.18, 0.34, 0.12, 0.17],
      [-0.14, 0.35, -0.16, 0.17],
      [0.15, 0.35, -0.15, 0.17],
    ];
    for (const [x, y, z, r] of puffs) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), crownMat);
      puff.position.set(x, y, z);
      addVeggieOutline(puff, outlineMat);
      body.add(puff);
    }
    addGlossHighlight(body, -0.08, 0.56, -0.08, 0.07);
  } else if (kind === 'radish') {
    const bulbMat = makeToonMat(VEGGIE_COLORS.radish, gradientMap);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), bulbMat);
    bulb.position.y = 0.27;
    bulb.scale.set(1.04, 0.96, 1.04);
    addVeggieOutline(bulb, outlineMat);
    body.add(bulb);

    // Crisp white root tip
    const tipMat = makeToonMat(0xfff5f8, gradientMap);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 8), tipMat);
    tip.position.set(0, 0.06, 0.18);
    tip.rotation.x = Math.PI * 0.72;
    body.add(tip);

    // 3 green leaves on top
    const leafMat = makeToonMat(0x38d955, gradientMap);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), leafMat);
      leaf.scale.set(0.7, 1.5, 0.4);
      leaf.position.set(Math.cos(ang) * 0.1, 0.56, Math.sin(ang) * 0.1);
      leaf.rotation.y = -ang;
      addVeggieOutline(leaf, outlineMat);
      body.add(leaf);
    }
    addGlossHighlight(body, -0.11, 0.47, -0.1, 0.075);
  } else {
    // eggplant
    const pivot = new THREE.Group();
    pivot.rotation.set(0.28, -0.2, 0.28);
    pivot.position.set(0, 0.28, 0);

    const bodyMat = makeToonMat(VEGGIE_COLORS.eggplant, gradientMap);
    const pear = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.28, 8, 14), bodyMat);
    addVeggieOutline(pear, outlineMat);
    pivot.add(pear);

    const capMat = makeToonMat(0x40c057, gradientMap);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.16, 7), capMat);
    cap.position.y = 0.25;
    addVeggieOutline(cap, outlineMat);
    pivot.add(cap);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 6), capMat);
    stem.position.y = 0.36;
    stem.rotation.z = 0.25;
    pivot.add(stem);

    addGlossHighlight(pivot, -0.1, 0.15, -0.15, 0.07);
    body.add(pivot);
  }

  root.add(body);

  // Special visual overlays (visible from top-down!)
  if (special === 'golden') {
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffd700,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 24), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 0.22;
    halo.userData.pulse = true;
    root.add(halo);
  } else if (special === 'row' || special === 'col') {
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x00f5ff });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.07, 0.14), beamMat);
    bar.position.y = 0.45;
    if (special === 'col') {
      bar.rotation.y = Math.PI / 2;
    }
    bar.userData.pulse = true;
    root.add(bar);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.43, 0.04, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x80ffea }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24;
    ring.userData.spin = true;
    root.add(ring);
  } else if (special === 'bomb') {
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffea00 });
    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), starMat);
    crown.position.y = 0.68;
    crown.userData.spin = true;
    root.add(crown);

    const aura = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.055, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xff4dff }),
    );
    aura.rotation.x = Math.PI / 2;
    aura.position.y = 0.2;
    aura.userData.pulse = true;
    root.add(aura);
  }

  return root;
}

export function disposeVeggieGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (!obj.userData.sharedGeometry) {
        obj.geometry.dispose();
      }
      if (!obj.userData.sharedMaterial) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    }
  });
}
