/// <reference lib="dom" />
// Runs inside the headless browser. Bundled by esbuild (see driver.ts); never imported from Node.
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { tileAtlas, voxelGeometry } from "./atlas.js";
import { panoramaTexture, spriteTexture } from "./sprites.js";
import { FINISH_SHADER, shapeTube, tubeGeometry } from "./shapes.js";
import { imageTexture, proceduralTexture, skyTexture, type LoadedImage } from "./textures.js";
import type { VoxelBlock } from "../../core/blocks.js";
import type { CameraSpec, CaptionSpec, FrameSpec, GeometrySpec, LineSpec, MeshSpec, EnvironmentSpec, ImageSpec, PostSpec, RibbonSpec, SpriteSpec, StageOptions, TextSpec, TubeSpec, VoxelSpec } from "../../core/spec.js";

/** Blending happens in linear light, so an sRGB-looking opacity needs this correction to match the old look. */
const alpha = (o: number): number => Math.pow(Math.max(0, Math.min(1, o)), 2.2);

/** Turns blending on or off. three.js builds another shader for it, so it has to be told. */
function blend(material: THREE.Material, transparent: boolean): void {
  if (material.transparent === transparent) return;
  material.transparent = transparent;
  material.needsUpdate = true;
}

interface Entry { object: THREE.Object3D; kind: string; signature: string; dispose: () => void }

class Stage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.PerspectiveCamera();
  private cameraKind = "";
  private readonly entries = new Map<string, Entry>();
  private readonly textLayer = document.createElement("div");
  private readonly captionLayer = document.createElement("div");
  private readonly overlayLayer = document.createElement("div");
  private readonly textNodes = new Map<string, HTMLDivElement>();
  /** Pictures sent by the Node side, oldest first. `variants` are copies with another repeat. */
  private readonly images = new Map<string, LoadedImage & { variants: Map<string, THREE.Texture> }>();
  private readonly pixelWidth: number;
  private readonly pixelHeight: number;
  private readonly lightRig = new THREE.Group();
  private readonly ambient = new THREE.AmbientLight(0xffffff, 1.1);
  private readonly envLights = new THREE.Group();
  private readonly plainBackground: THREE.Color;
  private sky?: { key: string; texture: THREE.Texture };
  private bokeh!: BokehPass;
  private finish!: ShaderPass;
  private panorama?: { key: string; texture: THREE.Texture };
  private readonly exposure = document.createElement("canvas");

  constructor(private readonly options: StageOptions) {
    const { width, height, pixelRatio } = options;
    this.pixelWidth = width * pixelRatio;
    this.pixelHeight = height * pixelRatio;
    document.body.style.cssText = `margin:0;background:${options.background};overflow:hidden`;
    const stage = document.createElement("div");
    stage.style.cssText = `position:relative;width:${this.pixelWidth}px;height:${this.pixelHeight}px;overflow:hidden`;
    document.body.appendChild(stage);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(this.pixelWidth, this.pixelHeight);
    this.renderer.setClearColor(options.background, 1);
    this.renderer.domElement.style.cssText = "position:absolute;left:0;top:0";
    stage.appendChild(this.renderer.domElement);
    this.exposure.width = this.pixelWidth;
    this.exposure.height = this.pixelHeight;
    this.exposure.style.cssText = "position:absolute;left:0;top:0;display:none";
    stage.appendChild(this.exposure);
    for (const layer of [this.textLayer, this.captionLayer, this.overlayLayer]) {
      layer.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
      stage.appendChild(layer);
    }

    this.plainBackground = new THREE.Color(options.background);
    this.scene.background = this.plainBackground;
    this.scene.add(this.ambient, this.envLights);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, -5, 6);
    this.lightRig.add(sun);
    this.scene.add(this.lightRig);

    // The composer draws into its own targets, which have no anti-aliasing unless we ask for multisampling.
    const target = new THREE.WebGLRenderTarget(this.pixelWidth, this.pixelHeight, { type: THREE.HalfFloatType, samples: options.samples ?? 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.setSize(this.pixelWidth, this.pixelHeight);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(this.pixelWidth, this.pixelHeight), 0.45 * options.glow, 0.2, 0.8);
    this.bloom.enabled = options.glow > 0;
    this.composer.addPass(this.bloom);
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 1, aperture: 0, maxblur: 0.01 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass(FINISH_SHADER);
    this.finish.enabled = false;
    this.composer.addPass(this.finish);
  }

  private k(): number { return this.options.pixelRatio; }

  /** Which of these pictures still have to be sent. Old ones are dropped once the cache holds too many pixels. */
  missing(keys: string[]): string[] {
    const wanted = new Set(keys);
    let pixels = [...this.images.values()].reduce((sum, i) => sum + i.pixels, 0);
    for (const [key, image] of this.images) {
      if (pixels <= 32e6) break;
      if (wanted.has(key)) continue;
      pixels -= image.pixels;
      image.texture.dispose();
      image.variants.forEach((v) => v.dispose());
      this.images.delete(key);
    }
    return keys.filter((key) => !this.images.has(key));
  }

  async load(images: Record<string, ImageSpec>): Promise<void> {
    for (const [key, spec] of Object.entries(images)) this.images.set(key, { ...(await imageTexture(spec)), variants: new Map() });
  }

  private image(key: string, repeat: readonly [number, number] = [1, 1]): { texture: THREE.Texture; alpha: boolean } {
    const image = this.images.get(key);
    if (!image) throw new Error(`openscene: picture ${key} was not loaded`);
    this.images.delete(key); // move to the newest end
    this.images.set(key, image);
    if (repeat[0] === 1 && repeat[1] === 1) return image;
    const id = repeat.join(",");
    let texture = image.variants.get(id);
    if (!texture) {
      texture = image.texture.clone();
      texture.repeat.set(repeat[0], repeat[1]);
      texture.wrapT = THREE.RepeatWrapping;
      texture.needsUpdate = true;
      image.variants.set(id, texture);
    }
    return { texture, alpha: image.alpha };
  }

  private environment(env: EnvironmentSpec | undefined): void {
    this.lightRig.visible = !env?.lights;
    this.ambient.color.set(env?.ambient?.color ?? "#ffffff");
    this.ambient.intensity = env?.ambient?.intensity ?? 1.1;

    if (env?.sky) {
      const key = JSON.stringify(env.sky);
      if (this.sky?.key !== key) {
        this.sky?.texture.dispose();
        this.sky = { key, texture: skyTexture(env.sky, this.pixelWidth, this.pixelHeight) };
      }
      this.scene.background = this.sky.texture;
    } else this.scene.background = this.plainBackground;

    if (env?.panorama) {
      const key = JSON.stringify(env.panorama);
      if (this.panorama?.key !== key) {
        this.panorama?.texture.dispose();
        this.panorama = { key, texture: panoramaTexture(env.panorama) };
      }
      this.scene.background = this.panorama.texture;
      this.scene.backgroundRotation.set(Math.PI / 2, 0, 0); // the painted sky has y up, the scene z up
    }
    this.scene.fog = env?.fog ? new THREE.Fog(env.fog.color, env.fog.near, env.fog.far) : null;

    const lights = env?.lights ?? [];
    while (this.envLights.children.length > lights.length) {
      const light = this.envLights.children[this.envLights.children.length - 1] as THREE.DirectionalLight;
      light.shadow.map?.dispose();
      this.envLights.remove(light, light.target);
    }
    while (this.envLights.children.length < lights.length) {
      const light = new THREE.DirectionalLight();
      light.shadow.mapSize.set(2048, 2048);
      light.shadow.radius = 4;
      light.shadow.bias = -0.0005;
      this.envLights.add(light);
    }
    lights.forEach((spec, i) => {
      const light = this.envLights.children[i] as THREE.DirectionalLight;
      light.color.set(spec.color);
      light.intensity = spec.intensity;
      const from = new THREE.Vector3(...spec.from).normalize();
      const shadow = i === 0 ? env?.shadow : undefined;
      const center = new THREE.Vector3(...(shadow?.center ?? [0, 0, 0]));
      const radius = shadow?.radius ?? 1;
      light.position.copy(center).addScaledVector(from, radius * 3);
      light.target.position.copy(center);
      light.target.updateMatrixWorld();
      light.castShadow = !!shadow;
      if (shadow) {
        const c = light.shadow.camera;
        c.left = c.bottom = -radius;
        c.right = c.top = radius;
        c.near = radius * 0.5;
        c.far = radius * 6;
        c.updateProjectionMatrix();
      }
    });

    this.bokeh.enabled = !!env?.focus;
    if (env?.focus) {
      this.bokeh.camera = this.camera;
      const u = this.bokeh.materialBokeh.uniforms as Record<string, { value: number }>;
      u["focus"]!.value = env.focus.distance;
      u["aperture"]!.value = env.focus.aperture;
      u["maxblur"]!.value = env.focus.maxBlur ?? 0.01;
      u["nearClip"]!.value = (this.camera as THREE.PerspectiveCamera).near;
      u["farClip"]!.value = (this.camera as THREE.PerspectiveCamera).far;
      u["aspect"]!.value = this.pixelWidth / this.pixelHeight;
    }
  }

  private setCamera(spec: CameraSpec): void {
    const aspect = this.pixelWidth / this.pixelHeight;
    const kind = spec.orthographic ? "o" : "p";
    if (kind !== this.cameraKind) {
      this.camera = spec.orthographic ? new THREE.OrthographicCamera(-1, 1, 1, -1) : new THREE.PerspectiveCamera();
      this.cameraKind = kind;
      (this.composer.passes[0] as RenderPass).camera = this.camera;
    }
    const cam = this.camera;
    if (cam instanceof THREE.PerspectiveCamera) {
      cam.fov = spec.fov; cam.aspect = aspect;
    } else {
      cam.left = -spec.halfHeight * aspect; cam.right = spec.halfHeight * aspect;
      cam.top = spec.halfHeight; cam.bottom = -spec.halfHeight;
    }
    cam.near = spec.near; cam.far = spec.far;
    cam.up.set(...spec.up);
    cam.position.set(...spec.position);
    cam.lookAt(...spec.target);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.lightRig.position.copy(cam.position);
    this.lightRig.quaternion.copy(cam.quaternion);
  }

  /** World size of one screen pixel at a point (for arrow heads). */
  private worldPerPixel(at: THREE.Vector3): number {
    const cam = this.camera;
    if (cam instanceof THREE.OrthographicCamera) return (cam.top - cam.bottom) / this.pixelHeight;
    const distance = cam.position.distanceTo(at);
    return (2 * distance * Math.tan((cam.fov * Math.PI) / 360)) / this.pixelHeight;
  }

  private entry(id: string, kind: string, signature: string, make: () => Entry, used: Set<string>): Entry {
    used.add(id);
    let e = this.entries.get(id);
    if (e && (e.kind !== kind || e.signature !== signature)) {
      this.drop(id);
      e = undefined;
    }
    if (!e) {
      e = make();
      e.kind = kind;
      e.signature = signature;
      this.scene.add(e.object);
      this.entries.set(id, e);
    }
    return e;
  }

  private drop(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.scene.remove(e.object);
    e.dispose();
    this.entries.delete(id);
  }

  private line(spec: LineSpec, used: Set<string>): void {
    const dashed = !!spec.dashed;
    const e = this.entry(spec.id, "line", `${dashed}|${spec.arrow}|${spec.depthTest}|${spec.hiddenDashed}`, () => {
      const group = new THREE.Group();
      const geometry = new LineGeometry();
      const material = new LineMaterial({ color: 0xffffff, linewidth: 2, transparent: true, dashed, dashSize: 0.18, gapSize: 0.12, depthTest: spec.depthTest !== false, alphaToCoverage: false, polygonOffset: false });
      const line = new Line2(geometry, material);
      line.renderOrder = 2;
      group.add(line);
      if (spec.hiddenDashed) {
        const back = new Line2(geometry, new LineMaterial({ transparent: true, depthFunc: THREE.GreaterDepth, dashed: true, polygonOffset: false }));
        back.renderOrder = 1;
        back.name = "back";
        group.add(back);
      }
      let head: THREE.Mesh | undefined;
      if (spec.arrow) {
        head = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.6, 14), new THREE.MeshBasicMaterial({ transparent: true, depthTest: spec.depthTest !== false }));
        head.name = "head";
        head.renderOrder = 2;
        group.add(head);
      }
      return { object: group, kind: "", signature: "", dispose: () => { geometry.dispose(); material.dispose(); ((group.getObjectByName("back") as Line2 | undefined)?.material as LineMaterial | undefined)?.dispose(); head?.geometry.dispose(); (head?.material as THREE.Material | undefined)?.dispose(); } };
    }, used);
    const group = e.object as THREE.Group;
    const line = group.children[0] as Line2;
    const material = line.material as LineMaterial;
    const flat = spec.points.flatMap((p) => [p[0], p[1], p[2]]);
    (line.geometry as LineGeometry).setPositions(flat);
    material.color.set(spec.color);
    material.opacity = alpha(spec.opacity);
    material.linewidth = spec.width * this.k();
    material.resolution.set(this.pixelWidth, this.pixelHeight);
    if (dashed) { line.computeLineDistances(); material.dashSize = this.worldPerPixel(new THREE.Vector3(...spec.points[0]!)) * 7 * this.k(); material.gapSize = material.dashSize; }
    const back = group.getObjectByName("back") as Line2 | undefined;
    if (back) {
      const bm = back.material as LineMaterial;
      bm.color.set(spec.color); bm.opacity = alpha(spec.opacity * 0.45); bm.linewidth = material.linewidth; bm.resolution.copy(material.resolution);
      back.computeLineDistances();
      bm.dashSize = this.worldPerPixel(new THREE.Vector3(...spec.points[0]!)) * 7 * this.k(); bm.gapSize = bm.dashSize;
    }
    const head = group.getObjectByName("head") as THREE.Mesh | undefined;
    if (head && spec.points.length >= 2) {
      const tip = new THREE.Vector3(...spec.points[spec.points.length - 1]!);
      const prev = new THREE.Vector3(...spec.points[spec.points.length - 2]!);
      const dir = tip.clone().sub(prev).normalize();
      const size = this.worldPerPixel(tip) * 14 * this.k();
      head.scale.setScalar(size * 0.6);
      head.position.copy(tip).addScaledVector(dir, -size * 0.4);
      head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const hm = head.material as THREE.MeshBasicMaterial;
      hm.color.set(spec.color);
      hm.opacity = alpha(spec.opacity);
    }
  }

  private geometry(spec: GeometrySpec): THREE.BufferGeometry {
    switch (spec.kind) {
      case "sphere": return new THREE.SphereGeometry(1, 40, 24);
      // Turned so that the poles lie on z (the scene's up) and the middle of the map faces +x.
      case "globe": return new THREE.SphereGeometry(1, 128, 64).rotateX(Math.PI / 2);
      case "box": return new THREE.BoxGeometry(1, 1, 1);
      case "cylinder": return new THREE.CylinderGeometry(spec.radiusTop, spec.radiusBottom, spec.height, 36).rotateX(Math.PI / 2);
      case "torus": return new THREE.TorusGeometry(spec.radius, spec.tube, 20, 64);
      case "polygon": {
        const g = new THREE.BufferGeometry();
        const flat: number[] = [];
        const pts = spec.points;
        for (let i = 1; i + 1 < pts.length; i++) flat.push(...pts[0]!, ...pts[i]!, ...pts[i + 1]!);
        g.setAttribute("position", new THREE.Float32BufferAttribute(flat, 3));
        g.computeVertexNormals();
        return g;
      }
    }
  }

  private voxels(spec: VoxelSpec, used: Set<string>): void {
    let h = 2166136261;
    for (const b of spec.blocks) for (const v of b) { const str = String(v); for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); h = Math.imul(h ^ 44, 16777619); }
    const e = this.entry(spec.id, "voxels", `${spec.blocks.length}:${h}`, () => {
      const geometry = voxelGeometry(spec.blocks as readonly VoxelBlock[]);
      const material = new THREE.MeshBasicMaterial({ map: tileAtlas(), vertexColors: true, transparent: true });
      const mesh = new THREE.Mesh(geometry, material);
      return { object: mesh, kind: "", signature: "", dispose: () => { geometry.dispose(); material.dispose(); } };
    }, used);
    const mesh = e.object as THREE.Mesh;
    mesh.position.set(...spec.position);
    mesh.scale.setScalar(spec.size);
    (mesh.material as THREE.MeshBasicMaterial).opacity = spec.opacity >= 0.999 ? 1 : alpha(spec.opacity);
  }

  private mesh(spec: MeshSpec, used: Set<string>): void {
    const g = spec.geometry;
    const polygon = g.kind === "polygon";
    const picture = spec.material?.image;
    // The key of a picture is left out: a changing map swaps the texture and keeps the mesh.
    const signature = JSON.stringify(g.kind === "sphere" || g.kind === "globe" || g.kind === "box" ? { kind: g.kind } : g) + spec.shading + !!spec.edges + !!spec.occlude + JSON.stringify(spec.material ? { ...spec.material, image: !!picture } : 0);
    const e = this.entry(spec.id, "mesh", signature, () => {
      const group = new THREE.Group();
      const geometry = this.geometry(g);
      const look = spec.material;
      const own = picture ? this.image(picture, look?.repeat).texture : null;
      const map = own ?? (look?.texture ? proceduralTexture(look.texture, look.repeat) : null);
      const material = look?.halo
        ? haloMaterial()
        : spec.shading === "lit"
        ? new THREE.MeshStandardMaterial({ transparent: true, roughness: look?.roughness ?? (own ? 1 : 0.45), metalness: 0, side: look ? THREE.FrontSide : THREE.DoubleSide, map })
        : new THREE.MeshBasicMaterial({ map: own, transparent: true, side: THREE.DoubleSide, depthWrite: !!spec.edges || !!spec.occlude, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = !!look?.shadow;
      group.add(mesh);
      const disposables: { dispose: () => void }[] = [geometry, material];
      if (map && !own) disposables.push(map); // your own pictures belong to the cache
      if (spec.edges) {
        const edgeGeometry = new LineGeometry();
        const base = new THREE.EdgesGeometry(geometry, 25);
        edgeGeometry.setPositions(Array.from(base.getAttribute("position").array as Float32Array));
        base.dispose();
        const front = new LineSegments2(edgeGeometry, new LineMaterial({ transparent: true, depthTest: true, polygonOffset: false }));
        const back = new LineSegments2(edgeGeometry, new LineMaterial({ transparent: true, depthTest: true, depthFunc: THREE.GreaterDepth, dashed: true, polygonOffset: false }));
        front.renderOrder = 2; back.renderOrder = 1;
        group.add(front, back);
        disposables.push(edgeGeometry, front.material as LineMaterial, back.material as LineMaterial);
      }
      return { object: group, kind: "", signature: "", dispose: () => disposables.forEach((d) => d.dispose()) };
    }, used);
    const group = e.object as THREE.Group;
    const mesh = group.children[0] as THREE.Mesh;
    const material = mesh.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial | THREE.ShaderMaterial;
    if (material instanceof THREE.ShaderMaterial) {
      (material.uniforms["color"]!.value as THREE.Color).set(spec.color);
      material.uniforms["opacity"]!.value = spec.opacity;
    } else {
      material.color.set(spec.color);
      material.opacity = alpha(spec.opacity);
      let seeThrough = false;
      if (picture) {
        const own = this.image(picture, spec.material!.repeat);
        material.map = own.texture;
        seeThrough = own.alpha;
      }
      if (spec.material) {
        // Opaque solids must not be sorted as glass, or stacked sheets flicker.
        const solid = spec.opacity >= 0.999 && !seeThrough;
        blend(material, !solid);
        material.depthWrite = solid;
      }
      if (material instanceof THREE.MeshStandardMaterial && spec.material?.emissive) {
        material.emissive.set(spec.color);
        material.emissiveIntensity = spec.material.emissive;
        material.emissiveMap = material.map;
      }
    }
    if (!polygon) {
      group.position.set(...spec.position);
      group.rotation.set(...(spec.rotation ?? [0, 0, 0]));
      const s = spec.scale ?? [1, 1, 1];
      const base = g.kind === "sphere" || g.kind === "globe" ? [g.radius, g.radius, g.radius] : g.kind === "box" ? [g.size[0], g.size[1], g.size[2]] : [1, 1, 1];
      group.scale.set(s[0] * base[0]!, s[1] * base[1]!, s[2] * base[2]!);
    }
    if (spec.edges) {
      const [front, back] = [group.children[1] as LineSegments2, group.children[2] as LineSegments2];
      for (const [line, opacity] of [[front, alpha(spec.opacity)], [back, alpha(spec.edges.hiddenOpacity * spec.opacity)]] as const) {
        const lm = line.material as LineMaterial;
        lm.color.set(spec.edges.color);
        lm.opacity = opacity;
        lm.linewidth = spec.edges.width * this.k();
        lm.resolution.set(this.pixelWidth, this.pixelHeight);
      }
      const dash = (back.material as LineMaterial);
      dash.dashSize = this.worldPerPixel(group.position) * 7 * this.k() / Math.max(group.scale.x, 1e-6);
      dash.gapSize = dash.dashSize;
      back.computeLineDistances();
    }
  }

  private tube(spec: TubeSpec, used: Set<string>): void {
    const e = this.entry(spec.id, "tube", `${spec.points.length}`, () => {
      const geometry = tubeGeometry(spec.points.length);
      const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0 }));
      body.frustumCulled = false;
      body.castShadow = true;
      return { object: body, kind: "", signature: "", dispose: () => { geometry.dispose(); (body.material as THREE.Material).dispose(); } };
    }, used);
    const body = e.object as THREE.Mesh;
    shapeTube(body.geometry, spec.points, spec.radii);
    const material = body.material as THREE.MeshStandardMaterial;
    material.color.set(spec.color);
    material.opacity = spec.opacity;
    blend(material, spec.opacity < 0.999);
  }

  private sprite(spec: SpriteSpec, used: Set<string>): void {
    const e = this.entry(spec.id, "sprite", `${spec.texture}|${spec.additive}|${spec.flat}|${spec.depthTest}`, () => {
      const settings = { map: spriteTexture(spec.texture), transparent: true, depthWrite: false, depthTest: spec.depthTest, fog: !spec.additive, blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending };
      if (spec.flat) {
        const geometry = new THREE.PlaneGeometry(1, 1);
        const material = new THREE.MeshBasicMaterial({ ...settings, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        return { object: new THREE.Mesh(geometry, material), kind: "", signature: "", dispose: () => { geometry.dispose(); material.dispose(); } };
      }
      const material = new THREE.SpriteMaterial(settings);
      return { object: new THREE.Sprite(material), kind: "", signature: "", dispose: () => material.dispose() };
    }, used);
    const object = e.object as THREE.Sprite | THREE.Mesh;
    const material = object.material as THREE.SpriteMaterial | THREE.MeshBasicMaterial;
    material.color.set(spec.color).multiplyScalar(spec.intensity);
    material.opacity = Math.max(0, Math.min(1, spec.opacity));
    if (material instanceof THREE.SpriteMaterial) material.rotation = spec.rotation;
    else object.rotation.z = spec.rotation;
    object.position.set(...spec.position);
    object.scale.set(spec.size[0], spec.size[1], 1);
  }

  private ribbon(spec: RibbonSpec, used: Set<string>): void {
    const n = spec.left.length;
    const e = this.entry(spec.id, "ribbon", `${n}|${spec.additive}|${spec.depthTest}`, () => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 6), 3));
      geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 8), 4));
      const index: number[] = [];
      for (let i = 0; i + 1 < n; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      geometry.setIndex(index);
      const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, depthTest: spec.depthTest, side: THREE.DoubleSide, fog: false, forceSinglePass: true, blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      return { object: mesh, kind: "", signature: "", dispose: () => { geometry.dispose(); material.dispose(); } };
    }, used);
    const mesh = e.object as THREE.Mesh;
    const position = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colors = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
    const color = new THREE.Color(spec.color).multiplyScalar(spec.intensity);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, Math.min(1, (spec.alphas[i] ?? 1) * spec.opacity));
      position.setXYZ(2 * i, ...(spec.left[i] as [number, number, number]));
      position.setXYZ(2 * i + 1, ...(spec.right[i] as [number, number, number]));
      colors.setXYZW(2 * i, color.r, color.g, color.b, a);
      colors.setXYZW(2 * i + 1, color.r, color.g, color.b, a);
    }
    position.needsUpdate = colors.needsUpdate = true;
  }

  private finishing(post: PostSpec | undefined): void {
    this.finish.enabled = !!post;
    if (!post) return;
    const u = this.finish.uniforms as Record<string, { value: unknown }>;
    (u["size"]!.value as THREE.Vector2).set(this.pixelWidth, this.pixelHeight);
    (u["center"]!.value as THREE.Vector2).set((post.radial?.x ?? this.options.width / 2) / this.options.width, 1 - (post.radial?.y ?? this.options.height / 2) / this.options.height);
    u["radialStrength"]!.value = post.radial?.strength ?? 0;
    u["aberration"]!.value = (post.aberration ?? 0) * this.k();
    u["vignette"]!.value = post.vignette ?? 0;
    u["saturation"]!.value = post.saturation ?? 1;
    u["contrast"]!.value = post.contrast ?? 1;
    u["impact"]!.value = post.impact?.amount ?? 0;
    // This pass runs on the finished picture, so colors are given as they appear on screen.
    if (post.impact) (u["impactColor"]!.value as THREE.Color).set(post.impact.color).convertLinearToSRGB();
    u["flash"]!.value = post.flash?.amount ?? 0;
    if (post.flash) (u["flashColor"]!.value as THREE.Color).set(post.flash.color).convertLinearToSRGB();
  }

  /** Motion blur: draws each moment and keeps the running average. */
  blur(frames: FrameSpec[]): void {
    const g = this.exposure.getContext("2d")!;
    frames.forEach((frame, i) => {
      this.render(frame);
      g.globalAlpha = 1 / (i + 1);
      g.drawImage(this.renderer.domElement, 0, 0);
    });
    this.exposure.style.filter = this.renderer.domElement.style.filter;
    this.exposure.style.display = "block";
  }

  private texts(list: TextSpec[]): void {
    const seen = new Set<string>();
    const k = this.k();
    for (const t of list) {
      seen.add(t.id);
      let el = this.textNodes.get(t.id);
      if (!el) {
        el = document.createElement("div");
        el.style.cssText = `position:absolute;white-space:pre;font-family:${this.options.font};transform:translate(0,-50%)`;
        this.textLayer.appendChild(el);
        this.textNodes.set(t.id, el);
      }
      el.textContent = t.text;
      el.style.left = `${t.x * k}px`;
      el.style.top = `${t.y * k}px`;
      el.style.fontSize = `${t.size * k}px`;
      el.style.color = t.color;
      el.style.opacity = String(t.opacity);
      el.style.textShadow = this.options.glow > 0 ? `0 0 ${5 * k * this.options.glow}px ${t.color}` : "none";
    }
    for (const [id, el] of this.textNodes) if (!seen.has(id)) { el.remove(); this.textNodes.delete(id); }
  }

  private captions(list: CaptionSpec[]): void {
    const k = this.k();
    this.captionLayer.replaceChildren();
    for (const c of list) {
      c.lines.forEach((line, i) => {
        const el = document.createElement("div");
        const left = (this.options.width - c.columns[i]! * c.size * 0.602) / 2;
        el.style.cssText = `position:absolute;left:${left * k}px;white-space:pre;font-family:${this.options.font};line-height:1;color:${c.color};font-size:${c.size * k}px;top:${(c.top + i * c.size * 1.6 - c.size * 0.82) * k}px;text-shadow:${this.options.glow > 0 ? `0 0 ${4 * k * this.options.glow}px ${c.color}` : "none"}`;
        el.textContent = line;
        this.captionLayer.appendChild(el);
      });
      if (c.caret) {
        const row = this.captionLayer.children[this.captionLayer.children.length - c.lines.length + c.caret.line] as HTMLDivElement | undefined;
        if (row) {
          const caret = document.createElement("span");
          caret.style.cssText = `display:inline-block;width:${c.size * 0.5 * k}px;height:${c.size * k}px;background:${c.color};vertical-align:top;margin-left:${2 * k}px`;
          row.appendChild(caret);
        }
      }
    }
  }

  render(frame: FrameSpec): void {
    this.exposure.style.display = "none";
    const used = new Set<string>();
    this.setCamera(frame.camera);
    this.environment(frame.environment);
    this.finishing(frame.post);
    for (const node of frame.nodes) {
      if (node.type === "line") this.line(node, used);
      else if (node.type === "voxels") this.voxels(node, used);
      else if (node.type === "tube") this.tube(node, used);
      else if (node.type === "sprite") this.sprite(node, used);
      else if (node.type === "ribbon") this.ribbon(node, used);
      else this.mesh(node, used);
    }
    for (const id of [...this.entries.keys()]) if (!used.has(id)) this.drop(id);
    this.texts(frame.texts);
    this.captions(frame.captions);
    this.overlayLayer.innerHTML = frame.overlay
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${this.pixelWidth}" height="${this.pixelHeight}" viewBox="0 0 ${this.options.width} ${this.options.height}">${frame.overlay}</svg>`
      : "";
    this.renderer.domElement.style.filter = frame.blur > 0.1 ? `blur(${frame.blur * this.k()}px)` : "none";
    this.composer.render();
  }
}

/** Brightest at the silhouette, clear in the middle. */
function haloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { color: { value: new THREE.Color() }, opacity: { value: 1 } },
    vertexShader: "varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position,1.0); n = normalize(normalMatrix * normal); v = -p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: "uniform vec3 color; uniform float opacity; varying vec3 n; varying vec3 v; void main(){ float d = max(0.0, -dot(normalize(n), normalize(v))); gl_FragColor = vec4(color, opacity * pow(min(1.0, d * 2.2), 2.0)); }",
  });
}

let stage: Stage | undefined;
(window as unknown as { openscene: unknown }).openscene = {
  init(options: StageOptions) { stage = new Stage(options); },
  render(frame: FrameSpec) { stage!.render(frame); },
  blur(frames: FrameSpec[]) { stage!.blur(frames); },
  missing(keys: string[]) { return stage!.missing(keys); },
  load(images: Record<string, ImageSpec>) { return stage!.load(images); },
};
