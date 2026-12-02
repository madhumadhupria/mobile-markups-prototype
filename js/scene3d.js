import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/**
 * Sample Office Building from the BIM viewer prototype (index.html).
 * The geometry was exported from that file's generator into assets/building.json + building.bin
 * (units are feet, Y up, footprint 120 x 90 around x 0..120, z -90..0, roof at ~71).
 */
const CENTER = new THREE.Vector3(60, 30, -45);
const START_TARGET = new THREE.Vector3(92, 48, 0);
const START_DISTANCE = 76; // feet, at START_ASPECT
const START_ASPECT = 0.787;
const START_AZIMUTH = 28; // degrees to the right of the facade normal
const START_ELEVATION = 8; // degrees above horizontal

async function loadBuilding() {
  const base = new URL("../assets/", import.meta.url);
  const [man, bin] = await Promise.all([
    fetch(new URL("building.json", base)).then((r) => r.json()),
    fetch(new URL("building.bin", base)).then((r) => r.arrayBuffer()),
  ]);
  const group = new THREE.Group();
  for (const b of man.buckets) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(bin, b.positions.offset, b.positions.length), 3));
    if (b.normals) g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(bin, b.normals.offset, b.normals.length), 3));
    const Idx = b.indices.big ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new Idx(bin, b.indices.offset, b.indices.length), 1));
    if (!b.normals) g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({
      color: b.color,
      transparent: b.transparent,
      opacity: b.opacity,
      side: b.side === 2 ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: !b.transparent,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.renderOrder = b.transparent ? 2 : 0;
    group.add(mesh);
  }
  return group;
}

function groundBlob() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(60,64,70,0.32)");
  grad.addColorStop(0.55, "rgba(60,64,70,0.16)");
  grad.addColorStop(1, "rgba(60,64,70,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(260, 210, 1);
  mesh.position.set(CENTER.x, -2.8, CENTER.z);
  return mesh;
}

export class Scene3D {
  constructor(container, onFrame) {
    this.container = container;
    this.onFrame = onFrame;
    this.running = false;
    this.ready = false;
    this.building = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 5000);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0, 0);
    container.insertBefore(this.renderer.domElement, container.firstChild);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d9cf, 2));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(0.6, 1, 0.8);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(-0.8, 0.4, -0.6);
    this.scene.add(fill);
    this.scene.add(groundBlob());

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enableDollyOnDoubleClick = false;
    this.controls.minDistance = 30;
    this.controls.maxDistance = 900;
    this.controls.maxPolarAngle = Math.PI * 0.495;

    this.ray = new THREE.Raycaster();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.frame();
  }

  async load() {
    this.building = await loadBuilding();
    this.scene.add(this.building);
    this.ready = true;
  }

  /**
   * Default view: close to the front facade around the issue pin (about four storeys and five bays
   * across on a 0.79 aspect screen). Narrower screens move back so the same bays stay in view.
   * Zooming out with the orbit controls still reveals the whole building.
   */
  frame() {
    const aspect = this.camera.aspect || 1;
    const dist = START_DISTANCE * Math.max(1, START_ASPECT / aspect);
    const az = THREE.MathUtils.degToRad(START_AZIMUTH);
    const el = THREE.MathUtils.degToRad(START_ELEVATION);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.controls.target.copy(START_TARGET);
    this.camera.position.copy(START_TARGET).addScaledVector(dir, dist);
    this.controls.update();
    this.refDist = dist;
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** World point + outward normal -> screen position, visibility and size scale. */
  project(p, normal = [0, 0, 1]) {
    const v = new THREE.Vector3(...p);
    const toCam = this.camera.position.clone().sub(v);
    const facing = toCam.dot(new THREE.Vector3(...normal)) > 0;
    const dist = toCam.length();
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * this.container.clientWidth,
      y: (-v.y * 0.5 + 0.5) * this.container.clientHeight,
      visible: facing && v.z < 1 && v.z > -1,
      scale: THREE.MathUtils.clamp(this.refDist / dist, 0.7, 1.15),
    };
  }

  /** Raycast the building from a client point; returns {point, normal} or null. */
  pick(clientX, clientY) {
    if (!this.building) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    return this.hit();
  }

  hit() {
    const h = this.ray.intersectObject(this.building, true).find((x) => !x.object.material.transparent);
    if (!h || !h.face) return null;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    return { point: h.point.clone().addScaledVector(n, 0.4).toArray(), normal: n.toArray() };
  }

  /** Default issue pin: a spot on the front (+Z) facade at level 3. */
  defaultPin() {
    if (!this.building) return null;
    this.ray.set(new THREE.Vector3(82, 29, 40), new THREE.Vector3(0, 0, -1));
    return this.hit();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.resize();
    const loop = () => {
      if (!this.running) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.onFrame?.();
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
