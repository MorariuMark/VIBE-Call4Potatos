import * as THREE from 'three';

export interface SeededRng {
  next: () => number;
  range: (a: number, b: number) => number;
}

/**
 * Deterministic linear congruential PRNG matching the reference valley world seed.
 */
export function createSeededRng(initialSeed = 20261130): SeededRng {
  let seed = initialSeed >>> 0;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return {
    next,
    range: (a: number, b: number) => a + next() * (b - a),
  };
}

/**
 * 4-step cel-shading gradient map (deep cool indigo shadow -> highlight).
 */
export function createToonGradientMap(): THREE.DataTexture {
  const celData = new Uint8Array([
    36, 40, 68, 255,
    114, 102, 124, 255,
    206, 192, 178, 255,
    255, 248, 232, 255,
  ]);
  const map = new THREE.DataTexture(celData, 4, 1, THREE.RGBAFormat);
  map.magFilter = THREE.NearestFilter;
  map.minFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

/**
 * Tracks inverted-hull BackSide ink outlines for runtime toggle & clean WebGL disposal.
 */
export class OutlineRegistry {
  public readonly outlineMat: THREE.MeshBasicMaterial;
  private readonly meshes: THREE.Mesh[] = [];
  private visible = true;

  constructor(initialVisible = true) {
    this.visible = initialVisible;
    this.outlineMat = new THREE.MeshBasicMaterial({
      color: 0x160f0c,
      side: THREE.BackSide,
    });
  }

  addOutline(mesh: THREE.Mesh, thickness = 1.02): THREE.Mesh {
    const outline = new THREE.Mesh(mesh.geometry, this.outlineMat);
    outline.scale.setScalar(thickness);
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.visible = this.visible;
    mesh.add(outline);
    this.meshes.push(outline);
    return outline;
  }

  setVisible(enabled: boolean): void {
    this.visible = enabled;
    for (const m of this.meshes) {
      m.visible = enabled;
    }
  }

  dispose(): void {
    this.outlineMat.dispose();
    this.meshes.length = 0;
  }
}

/**
 * Renders an additive, pulsing edge-only glow on the currently selected clickable object.
 */
export class SelectionEdgeGlow {
  private readonly glowMat: THREE.LineBasicMaterial;
  private readonly entries: Array<{ line: THREE.LineSegments; geo: THREE.EdgesGeometry }> = [];
  private currentRoot: THREE.Object3D | null = null;

  constructor(color = 0xffe066) {
    this.glowMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  setTarget(target: THREE.Object3D | null): void {
    const root = target && target.parent && target.parent.type === 'Group' ? target.parent : target;
    if (root === this.currentRoot) {
      return;
    }

    this.clear();
    this.currentRoot = root;
    if (!root) {
      return;
    }

    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      // Skip invisible hitboxes and BackSide ink-outline hulls
      if (!obj.visible) return;
      const mat = obj.material;
      if (!Array.isArray(mat) && (mat.visible === false || mat.side === THREE.BackSide)) {
        return;
      }

      const geo = new THREE.EdgesGeometry(obj.geometry, 25);
      const line = new THREE.LineSegments(geo, this.glowMat);
      line.scale.setScalar(1.004);
      line.raycast = () => {};
      obj.add(line);
      this.entries.push({ line, geo });
    });
  }

  update(elapsedSeconds: number): void {
    if (this.entries.length === 0) return;
    this.glowMat.opacity = 0.35 + 0.22 * Math.sin(elapsedSeconds * 2.6);
  }

  clear(): void {
    for (const { line, geo } of this.entries) {
      line.parent?.remove(line);
      geo.dispose();
    }
    this.entries.length = 0;
    this.currentRoot = null;
  }

  dispose(): void {
    this.clear();
    this.glowMat.dispose();
  }
}
