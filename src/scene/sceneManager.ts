// SPDX-License-Identifier: MIT
/**
 * Three.js scene: lights, card meshes on atlas textures, backdrop plane, camera
 * rig and the deterministic renderAt(time) function used by preview and export.
 */
import * as THREE from 'three';
import type {
  BackdropSettings,
  CameraSettings,
  FrameSettings,
  RenderSettings,
} from '../types';
import type { CardBack } from '../types';
import { clamp, smoothstep } from '../util/math';
import { packFrames } from '../polaroid/atlas';
import type { GeneratedFrame } from '../polaroid/frameGenerator';
import { CameraRig } from './cameraRig';
import { CARD_HEIGHT, MAX_SWAY_X, MAX_SWAY_Y, type LayoutResult } from './layoutEngine';
import { isMotionMode, motionCardPose, type MotionPose } from './motion';

interface CardEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  /** Index into layout.cards. */
  placement: number;
  /** 0 for the original card, -period for the loop copy in tunnel mode. */
  zShift: number;
  /** Geometry is shared between the original and its loop copy. */
  ownsGeometry: boolean;
  /** Extra opacity from a motion mode (rain edges, pile fade); 1 otherwise. */
  motionOpacity: number;
  /** Optional back face (white paper, same photo or another photo); null when hidden. */
  backMesh: THREE.Mesh | null;
  backMaterial: THREE.MeshStandardMaterial | null;
  backGeometry: THREE.BufferGeometry | null;
}

export interface Viewport {
  width: number;
  height: number;
  dpr: number;
}

const BACKDROP_DISTANCE = 80;

/** For \"other photo\": the photo whose card shape is closest (deterministic, never itself). */
function closestAspectPartner(frames: GeneratedFrame[], index: number): number {
  const n = frames.length;
  if (n < 2) return index;
  const own = Math.max(1e-6, frames[index].aspect);
  let best = index === 0 ? 1 : 0;
  let bestDiff = Infinity;
  for (let j = 0; j < n; j++) {
    if (j === index) continue;
    const diff = Math.abs(Math.log(Math.max(1e-6, frames[j].aspect) / own));
    if (diff < bestDiff - 1e-12) {
      bestDiff = diff;
      best = j;
    }
  }
  return best;
}

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly rig = new CameraRig();
  readonly canvas: HTMLCanvasElement;

  private readonly cardGroup = new THREE.Group();
  private cards: CardEntry[] = [];
  /** Primary (zShift = 0) mesh entry per logical card. */
  private primary: number[] = [];
  /** True when each card exists twice (tunnel loop: z and z - period). */
  private shifted = false;
  private lastFrames: GeneratedFrame[] = [];
  private lastFrameSettings: FrameSettings | null = null;
  private atlasTextures: THREE.Texture[] = [];
  /** Small rounded paper textures for white card backs (cached per shape and colour). */
  private whiteBackTextures = new Map<string, THREE.Texture>();
  private backdrop: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; texture: THREE.Texture } | null = null;
  private backdropBitmap: ImageBitmap | null = null;
  private parallax = 0.5;

  private layout: LayoutResult | null = null;
  private viewport: Viewport = { width: 1, height: 1, dpr: 1 };
  private readonly stats = { cardsBuilt: 0, texturesDisposed: 0, materialsDisposed: 0, geometriesDisposed: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;

    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, BACKDROP_DISTANCE + 160);
    this.camera.position.set(0, 0, 1);
    this.scene.add(this.camera);
    this.scene.add(this.cardGroup);
    // No scene.background: the scene is truly transparent unless a backdrop is set.
    this.scene.background = null;

    // Soft, neutral studio-like light: hemisphere fill + key light from the
    // camera side + weak warm rim light. Intensities are tuned so paper stays
    // close to its original colour (no burnt highlights).
    const hemi = new THREE.HemisphereLight(0xffffff, 0xa8a29a, 2.8);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(0.35, 0.4, 1.0);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff0dc, 0.5);
    rim.position.set(-0.6, 0.25, -1.0);
    this.scene.add(rim);
  }

  /** Preview or export size. Export always uses dpr = 1. */
  resize(width: number, height: number, dpr: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    this.viewport = { width: w, height: h, dpr };
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getViewport(): Viewport {
    return { ...this.viewport };
  }

  /** Replaces all cards (new frames and/or new layout). Old GPU resources are disposed. */
  setCards(frames: GeneratedFrame[], layout: LayoutResult, frameSettings: FrameSettings): void {
    this.disposeCards();
    this.layout = layout;
    this.lastFrames = frames;
    this.lastFrameSettings = { ...frameSettings };
    this.shifted = layout.mode === 'tunnel' && layout.period !== null && layout.period > 0;
    if (frames.length > 0) {
      const atlas = packFrames(frames);
      const anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      for (const page of atlas.pages) {
        const tex = new THREE.CanvasTexture(page.canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = anisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        this.atlasTextures.push(tex);
      }
      const roughness = 0.92 - 0.42 * clamp(frameSettings.gloss, 0, 1);
      const back: CardBack = frameSettings.back ?? 'hidden';
      const backPaper = frameSettings.enabled ? frameSettings.paperColor : '#ffffff';
      // A card's back is a second mesh (child of the card, turned 180° around Y)
      // with its own material. Because it is turned, the texture reads correctly
      // when seen from behind; the front mesh stays single-sided as before.
      const makeCardGeometry = (aspect: number, rect: { u0: number; u1: number; v0: number; v1: number } | null): THREE.BufferGeometry => {
        const geometry = new THREE.PlaneGeometry(CARD_HEIGHT * aspect, CARD_HEIGHT);
        if (rect) {
          const uv = geometry.attributes.uv as THREE.BufferAttribute;
          for (let k = 0; k < uv.count; k++) {
            const u = uv.getX(k);
            const v = uv.getY(k);
            uv.setXY(k, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0));
          }
          uv.needsUpdate = true;
        }
        return geometry;
      };
      const makeCardMaterial = (map: THREE.Texture): THREE.MeshStandardMaterial =>
        new THREE.MeshStandardMaterial({
          map,
          color: 0xffffff,
          roughness,
          metalness: 0,
          transparent: true,
          opacity: 1,
          alphaTest: 0.45,
          depthWrite: true,
          side: THREE.FrontSide,
        });
      const makeBack = (frame: GeneratedFrame, index: number): { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null => {
        if (back === 'hidden') return null;
        let geometry: THREE.BufferGeometry;
        let material: THREE.MeshStandardMaterial;
        if (back === 'white') {
          geometry = makeCardGeometry(frame.aspect, null);
          material = makeCardMaterial(this.whiteBackTexture(frame.aspect, backPaper));
        } else {
          const partnerIndex = back === 'other' ? closestAspectPartner(frames, index) : index;
          const partner = atlas.rects[partnerIndex];
          geometry = makeCardGeometry(frame.aspect, partner);
          material = makeCardMaterial(this.atlasTextures[partner.page]);
        }
        const backMesh = new THREE.Mesh(geometry, material);
        backMesh.rotation.y = Math.PI;
        backMesh.frustumCulled = true;
        return { mesh: backMesh, geometry, material };
      };
      for (let i = 0; i < frames.length; i++) {
        const frame = frames[i];
        const rect = atlas.rects[i];
        const geometry = makeCardGeometry(frame.aspect, rect);
        const material = makeCardMaterial(this.atlasTextures[rect.page]);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = true;
        this.cardGroup.add(mesh);
        // Add a back face mesh once and share it with the loop copy below.
        const backFace = makeBack(frame, i);
        if (backFace) mesh.add(backFace.mesh);
        this.primary[i] = this.cards.length;
        this.cards.push({
          mesh,
          geometry,
          material,
          placement: i,
          zShift: 0,
          ownsGeometry: true,
          motionOpacity: 1,
          backMesh: backFace ? backFace.mesh : null,
          backMaterial: backFace ? backFace.material : null,
          backGeometry: backFace ? backFace.geometry : null,
        });
        this.stats.cardsBuilt++;

        // Tunnel loop: the card also exists one period earlier (z - period) so
        // the camera sees the next lap when it approaches the end of the loop.
        if (this.shifted && layout.period) {
          const loopMaterial = makeCardMaterial(this.atlasTextures[rect.page]);
          const loopMesh = new THREE.Mesh(geometry, loopMaterial);
          loopMesh.frustumCulled = true;
          this.cardGroup.add(loopMesh);
          this.cards.push({
            mesh: loopMesh,
            geometry,
            material: loopMaterial,
            placement: i,
            zShift: -layout.period,
            ownsGeometry: false,
            motionOpacity: 1,
            backMesh: null,
            backMaterial: null,
            backGeometry: null,
          });
          this.stats.cardsBuilt++;
        }
      }
    }
    this.applyPlacement();
  }

  /** Updates card transforms only (no texture work). Rebuilds meshes if the loop duplication mode changes. */
  setLayout(layout: LayoutResult): void {
    const shifted = layout.mode === 'tunnel' && layout.period !== null && layout.period > 0;
    if (shifted !== this.shifted && this.lastFrameSettings) {
      this.setCards(this.lastFrames, layout, this.lastFrameSettings);
      return;
    }
    this.layout = layout;
    this.applyPlacement();
  }

  /** Rounded paper texture (white card back) for a card shape; cached per shape and colour. */
  private whiteBackTexture(aspect: number, color: string): THREE.Texture {
    const key = `${aspect.toFixed(2)}|${color}`;
    const cached = this.whiteBackTextures.get(key);
    if (cached) return cached;
    const w = 96;
    const h = Math.max(8, Math.round(w / Math.max(0.2, aspect)));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const r = Math.max(3, Math.min(w, h) * 0.035);
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(0, 0, w, h, r);
      else ctx.rect(0, 0, w, h);
      ctx.fillStyle = color;
      ctx.fill();
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, 'rgba(255,255,255,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0.07)');
      ctx.fillStyle = g;
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    this.whiteBackTextures.set(key, tex);
    return tex;
  }

  /** Updates the camera path and look parameters. */
  setCamera(layout: LayoutResult, camera: CameraSettings, seed: number): void {
    this.layout = layout;
    this.rig.update(layout, camera, seed);
  }

  /** Applies tone mapping and exposure. */
  setRender(settings: RenderSettings): void {
    this.renderer.toneMapping = settings.toneMapping ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = clamp(settings.exposure, 0.2, 3);
  }

  /** Number of logical cards (one per photo), not counting loop copies. */
  getCardCount(): number {
    return this.primary.length;
  }

  /** Number of meshes in the scene (logical cards + loop copies). */
  getMeshCount(): number {
    return this.cards.length;
  }

  /** Number of atlas textures currently on the GPU (for diagnostics/tests). */
  getAtlasTextureCount(): number {
    return this.atlasTextures.length;
  }

  /** Primary mesh (zShift = 0) of logical card i. */
  getCardMesh(i: number): THREE.Mesh | null {
    const entry = this.primary[i];
    return entry === undefined ? null : (this.cards[entry]?.mesh ?? null);
  }

  /** Diagnostics for tests/docs: counts of created cards and disposed GPU resources. */
  getStats(): Readonly<typeof this.stats> {
    return { ...this.stats };
  }

  /** Sets or clears the fullscreen backdrop image. */
  setBackdrop(bitmap: ImageBitmap | null, settings: BackdropSettings): void {
    this.parallax = clamp(settings.parallax, 0, 1);
    if (this.backdropBitmap === bitmap) return;

    if (this.backdrop) {
      this.camera.remove(this.backdrop.mesh);
      this.backdrop.mesh.geometry.dispose();
      this.backdrop.material.dispose();
      this.backdrop.texture.dispose();
      this.backdrop = null;
    }
    this.backdropBitmap = bitmap;
    if (!bitmap) return;

    const texture = new THREE.Texture(bitmap);
    // ImageBitmap uploads go top-down (WebGL ignores UNPACK_FLIP_Y for them); the
    // geometry UVs are flipped below so the backdrop is shown upright.
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      transparent: false,
    });
    const geometry = new THREE.PlaneGeometry(1, 1);
    const uv = geometry.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - uv.getY(k));
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = -100;
    mesh.frustumCulled = false;
    // Child of the camera: the sky plane follows pitch and roll exactly, so it
    // always covers the whole frame (no gaps at the edges).
    this.camera.add(mesh);
    this.backdrop = { mesh, material, texture };
  }

  setBackdropParallax(value: number): void {
    this.parallax = clamp(value, 0, 1);
  }

  private applyPlacement(): void {
    if (!this.layout) return;
    const placements = this.layout.cards;
    for (const entry of this.cards) {
      const c = placements[entry.placement];
      if (!c) {
        entry.mesh.visible = false;
        continue;
      }
      entry.mesh.position.set(c.x, c.y, c.z + entry.zShift);
      entry.mesh.rotation.set(c.rx, c.ry, c.rz);
      entry.mesh.scale.setScalar(c.scale);
      entry.motionOpacity = 1;
    }
  }

  private updateBackdrop(camPos: THREE.Vector3): void {
    if (!this.backdrop || !this.backdropBitmap) return;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = this.camera.aspect;
    const imgAspect = this.backdropBitmap.width / Math.max(1, this.backdropBitmap.height);
    const par = this.parallax;
    // Margin leaves room for the parallax shift (the plane is in camera space).
    const margin = 1.12 + par * 0.06;
    const halfH = Math.tan(fovRad / 2) * BACKDROP_DISTANCE * margin;
    const halfW = halfH * aspect;
    // Parallax: shift the backdrop opposite to the camera's sideways drift, as a
    // share of the visible view (up to 10 % of the half width and 8 % of the half
    // height at parallax 1). The drift is normalised to the largest lateral offset
    // of the current layout and sway setting, so the shift is visible at any size.
    const sway = clamp(this.rig.settings?.sway ?? 0, 0, 1);
    const rangeX = Math.max(0.25, (this.layout?.spreadX ?? 3.2) * MAX_SWAY_X * sway);
    const rangeY = Math.max(0.25, (this.layout?.spreadY ?? 2.1) * MAX_SWAY_Y * sway);
    const nx = clamp(camPos.x / rangeX, -1, 1);
    const ny = clamp(camPos.y / rangeY, -1, 1);
    const offX = -nx * par * halfW * 0.1;
    const offY = -ny * par * halfH * 0.08;

    const mesh = this.backdrop.mesh;
    mesh.position.set(offX, offY, -BACKDROP_DISTANCE);

    // Cover fit without distortion: the image always fills the whole frame and
    // overflows on one axis (cropped by the viewport), never letterboxed.
    const baseW = halfW * 2;
    const baseH = halfH * 2;
    let planeW: number;
    let planeH: number;
    if (imgAspect > baseW / baseH) {
      planeH = baseH;
      planeW = baseH * imgAspect;
    } else {
      planeW = baseW;
      planeH = baseW / imgAspect;
    }
    mesh.scale.set(planeW, planeH, 1);
  }

  /**
   * Renders the scene for a timeline time in seconds.
   * matteColor: when set, the canvas is filled with this opaque colour (used for
   * exports that cannot carry alpha). When null the background stays transparent.
   */
  renderAt(time: number, matteColor: string | null = null): void {
    const cam = this.camera;
    const pose = this.rig.getPose(time);
    cam.position.copy(pose.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(pose.target);
    if (pose.roll !== 0) cam.rotateZ(pose.roll);
    cam.fov = clamp(this.rig.settings?.fov ?? 50, 10, 120);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    // Motion modes: cards (rain, pile, carousel) get their pose from the layout
    // and the loop position u. Orbit is static here; its camera moves instead.
    if (isMotionMode(this.rig.mode) && this.layout) {
      const layout = this.layout;
      const u = this.rig.getU(time);
      // Tunnel-style loop copies share one pose per logical card.
      const poses: Array<MotionPose | undefined> = [];
      for (const card of this.cards) {
        let cardPose = poses[card.placement];
        if (!cardPose) {
          cardPose = motionCardPose(layout, card.placement, u);
          poses[card.placement] = cardPose;
        }
        card.mesh.position.set(cardPose.x, cardPose.y, cardPose.z);
        card.mesh.rotation.set(cardPose.rx, cardPose.ry, cardPose.rz);
        card.motionOpacity = cardPose.opacity;
      }
    }

    // Distance fade: cards fade towards full transparency (no fog colour veil).
    const fadeStart = this.rig.fadeStart;
    const fadeEnd = this.rig.fadeEnd;
    const camPos = pose.position;
    for (const card of this.cards) {
      const motionOpacity = card.motionOpacity;
      if (!Number.isFinite(fadeEnd)) {
        card.material.opacity = motionOpacity;
        if (card.backMaterial) card.backMaterial.opacity = motionOpacity;
        card.mesh.visible = motionOpacity > 0.004;
        continue;
      }
      const d = card.mesh.position.distanceTo(camPos);
      const opacity = (1 - smoothstep(fadeStart, fadeEnd, d)) * motionOpacity;
      card.material.opacity = opacity;
      if (card.backMaterial) card.backMaterial.opacity = opacity;
      card.mesh.visible = opacity > 0.004;
    }

    this.updateBackdrop(camPos);

    if (matteColor) {
      this.renderer.setClearColor(new THREE.Color(matteColor), 1);
    } else {
      this.renderer.setClearColor(0x000000, 0);
    }
    this.renderer.render(this.scene, cam);
  }

  /** Disposes all card meshes, materials, geometries and atlas textures. */
  disposeCards(): void {
    for (const card of this.cards) {
      this.cardGroup.remove(card.mesh);
      if (card.backMesh && card.backMesh.parent) card.backMesh.parent.remove(card.backMesh);
      if (card.ownsGeometry) {
        card.geometry.dispose();
        this.stats.geometriesDisposed++;
      }
      if (card.backGeometry) {
        card.backGeometry.dispose();
        this.stats.geometriesDisposed++;
      }
      card.material.dispose();
      this.stats.materialsDisposed++;
      if (card.backMaterial) {
        card.backMaterial.dispose();
        this.stats.materialsDisposed++;
      }
    }
    this.cards = [];
    this.primary = [];
    for (const tex of this.atlasTextures) {
      tex.dispose();
      this.stats.texturesDisposed++;
    }
    this.atlasTextures = [];
    for (const tex of this.whiteBackTextures.values()) tex.dispose();
    this.whiteBackTextures.clear();
  }

  /** Disposes backdrop resources; call before the bitmap itself is closed. */
  disposeBackdrop(): void {
    if (this.backdrop) {
      this.camera.remove(this.backdrop.mesh);
      this.backdrop.mesh.geometry.dispose();
      this.backdrop.material.dispose();
      this.backdrop.texture.dispose();
      this.backdrop = null;
    }
    this.backdropBitmap = null;
  }

  dispose(): void {
    this.disposeCards();
    this.disposeBackdrop();
    this.renderer.dispose();
  }
}

export { CARD_HEIGHT };
export type { FrameSettings };
