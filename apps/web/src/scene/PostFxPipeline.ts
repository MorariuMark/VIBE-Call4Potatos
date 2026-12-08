import type { VisualFilterSettings } from '@valleyyield/shared';
import * as THREE from 'three';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * Returns default Visual Filter settings; DoF, Bloom, and heavy Shadows default OFF on mobile (<768px).
 */
export function getInitialVisualSettings(viewportWidth: number): VisualFilterSettings {
  const isDesktop = viewportWidth >= 768;
  return {
    outlines: true,
    ps1Pixel: true,
    dof: isDesktop,
    bloom: isDesktop,
    shadows: isDesktop,
    hud: true,
  };
}

const PS1CinematicShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 800) },
    uPS1Mode: { value: 1.0 },
    uPixelSize: { value: 2.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uPS1Mode;
    uniform float uPixelSize;
    varying vec2 vUv;

    void main() {
      vec2 uv = vUv;
      if (uPS1Mode > 0.5) {
        vec2 grid = max(uResolution / uPixelSize, vec2(1.0));
        uv = (floor(uv * grid) + 0.5) / grid;
      }
      vec4 col = texture2D(tDiffuse, uv);

      if (uPS1Mode > 0.5) {
        float levels = 40.0;
        col.rgb = floor(col.rgb * levels + 0.5) / levels;
      }

      float luma = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      col.rgb *= mix(vec3(0.96, 0.97, 1.05), vec3(1.04, 1.01, 0.96), smoothstep(0.18, 0.82, luma));

      vec2 d = vUv - 0.5;
      col.rgb *= clamp(1.0 - dot(d, d) * 0.32, 0.78, 1.0);

      gl_FragColor = vec4(col.rgb, col.a);
    }
  `,
};

export class PostFxPipeline {
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;
  public readonly bokehPass: BokehPass;
  public readonly ps1Pass: ShaderPass;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.Camera;
  private readonly renderPass: RenderPass;
  private readonly outputPass: OutputPass;
  private useComposer = true;
  private requestedDof: boolean;
  private adaptiveLowMode = false;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    initialSettings: VisualFilterSettings,
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.requestedDof = initialSettings.dof;
    this.useComposer =
      initialSettings.bloom || initialSettings.dof || initialSettings.ps1Pixel;
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
      0.35,
      0.4,
      0.78,
    );
    this.bloomPass.enabled = initialSettings.bloom;
    this.composer.addPass(this.bloomPass);

    this.bokehPass = new BokehPass(scene, camera, {
      focus: 65.0,
      aperture: 0.00011,
      maxblur: 0.0055,
    });
    this.bokehPass.enabled = initialSettings.dof;
    this.composer.addPass(this.bokehPass);

    this.ps1Pass = new ShaderPass(PS1CinematicShader);
    this.ps1Pass.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
    this.ps1Pass.uniforms.uPS1Mode.value = initialSettings.ps1Pixel ? 1.0 : 0.0;
    this.composer.addPass(this.ps1Pass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  applySettings(settings: VisualFilterSettings): void {
    this.requestedDof = settings.dof;
    this.bloomPass.enabled = settings.bloom;
    this.bokehPass.enabled = settings.dof && !this.adaptiveLowMode;
    this.ps1Pass.uniforms.uPS1Mode.value = settings.ps1Pixel ? 1.0 : 0.0;
    this.useComposer =
      settings.bloom || this.bokehPass.enabled || settings.ps1Pixel;
  }

  setAdaptiveLowMode(low: boolean): void {
    if (this.adaptiveLowMode === low) return;
    this.adaptiveLowMode = low;
    this.bokehPass.enabled = this.requestedDof && !low;
    this.useComposer =
      this.bloomPass.enabled ||
      this.bokehPass.enabled ||
      this.ps1Pass.uniforms.uPS1Mode.value > 0.5;
  }

  updateFocus(distance: number): void {
    const uniforms = this.bokehPass.uniforms as Record<string, THREE.IUniform> | undefined;
    if (this.bokehPass.enabled && uniforms?.focus) {
      uniforms.focus.value = distance;
    }
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.composer.setSize(w, h);
    this.ps1Pass.uniforms.uResolution.value.set(w, h);
  }

  render(): void {
    if (!this.useComposer) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.composer.render();
  }

  dispose(): void {
    this.bloomPass.dispose();
    this.bokehPass.dispose();
    this.ps1Pass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
  }
}
