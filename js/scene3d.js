import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const ROOM = { halfW: 4, halfD: 5, height: 3.2 };
const DOOR = { halfW: 1.1 };

function addMesh(group, geometry, material, position, castShadow = true, receiveShadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  group.add(mesh);
  return mesh;
}

/** The habitable house + patio, reused from the Pushpin simulation building. */
function buildHouse() {
  const group = new THREE.Group();
  const std = (color, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const white = std(0xf2f2f2, 0.55, 0.02);
  const grayAccent = std(0xc5c8cc, 0.65, 0.04);
  const woodFloor = std(0xb8956f, 0.75);
  const roofMat = std(0x3a3d42, 0.85, 0.12);
  const patioMat = std(0xb85c3c, 0.88);
  const { halfW: hw, halfD: hd, height: h } = ROOM;
  const wallT = 0.18;
  const southZ = hd;
  const wallSouthHalfW = (hw * 2 - DOOR.halfW * 2) / 2;
  const southLeftX = -hw + wallSouthHalfW / 2;
  const southRightX = hw - wallSouthHalfW / 2;

  addMesh(group, new THREE.BoxGeometry(hw * 2 - 0.04, 0.12, hd * 2 - 0.04), woodFloor, [0, 0.06, 0]);
  addMesh(group, new THREE.BoxGeometry(hw * 2 - 0.08, 0.1, hd * 2 - 0.08), white, [0, h - 0.05, 0], false, true);
  addMesh(group, new THREE.BoxGeometry(hw * 2 + wallT, h, wallT), white, [0, h / 2, -hd]);
  addMesh(group, new THREE.BoxGeometry(wallT, h, hd * 2 + wallT), white, [hw, h / 2, 0]);
  addMesh(group, new THREE.BoxGeometry(wallT, h, hd * 2 + wallT), white, [-hw, h / 2, 0]);
  addMesh(group, new THREE.BoxGeometry(0.08, h * 0.35, hd * 1.2), grayAccent, [-hw + 0.02, h * 0.55, 0], false, false);
  addMesh(group, new THREE.BoxGeometry(wallSouthHalfW, h, wallT), white, [southLeftX, h / 2, southZ]);
  addMesh(group, new THREE.BoxGeometry(wallSouthHalfW, h, wallT), white, [southRightX, h / 2, southZ]);
  addMesh(group, new THREE.BoxGeometry(DOOR.halfW * 2 + 0.2, 0.7, wallT), white, [0, h - 0.35, southZ]);
  addMesh(
    group,
    new THREE.BoxGeometry(DOOR.halfW * 2 - 0.12, 2.35, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0xeaf2ff, metalness: 0.05, roughness: 0.08, transmission: 0.88, thickness: 0.4, transparent: true, opacity: 0.92 }),
    [0, 1.28, southZ - 0.06], false, true,
  );
  addMesh(group, new THREE.BoxGeometry(hw * 2 + 0.5, 0.2, hd * 2 + 0.5), roofMat, [0, h + 0.1, 0]);
  addMesh(group, new THREE.BoxGeometry(14, 0.12, 6.5), patioMat, [0, 0.06, hd + 3.2], false, true);
  addMesh(group, new THREE.BoxGeometry(13, 0.9, 0.14), std(0xeaeaea), [0, 0.45, hd + 6.2]);
  for (const x of [-4.5, -1.5, 1.5, 4.5]) addMesh(group, new THREE.BoxGeometry(0.85, 0.55, 0.06), std(0x9a9a9a, 0.8), [x, 0.45, hd + 6.28], false, false);
  for (const z of [-3, 0, 3]) addMesh(group, new THREE.BoxGeometry(0.12, 1.35, 0.45), std(0x1a1a1a, 0.4, 0.15), [hw - 0.02, h * 0.55, z], false, false);
  addMesh(group, new THREE.BoxGeometry(2.2, 0.52, 0.88), std(0x7a5c3a, 0.9), [-1.35, 0.42, 1.1]);
  addMesh(group, new THREE.BoxGeometry(1.15, 0.36, 0.65), std(0x4d3828, 0.8), [-1.1, 0.38, 2.35]);
  for (let i = 0; i < 14; i += 1) addMesh(group, new THREE.BoxGeometry(0.06, 0.14, 2.8), std(0x6d5538), [-hw + 0.28, 0.55 + i * 0.18, -1.5]);
  return group;
}

export const WALL_X = ROOM.halfW + 0.09 + 0.02;
export const DEFAULT_PIN = [WALL_X, 1.9, -1];

export class Scene3D {
  constructor(container, onFrame) {
    this.container = container;
    this.onFrame = onFrame;
    this.running = false;

    this.scene = new THREE.Scene();
    const bg = 0xd4dce4;
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.Fog(bg, 38, 105);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.08, 220);
    this.camera.position.set(11.5, 7.5, 19);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.touchAction = "none";
    container.insertBefore(this.renderer.domElement, container.firstChild);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a97a8, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(10, 16, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 });
    this.scene.add(sun);

    const grid = new THREE.GridHelper(80, 40, 0x9a9a9a, 0x9a9a9a);
    grid.position.set(0, 0.02, 4);
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    this.scene.add(grid);

    this.house = buildHouse();
    this.scene.add(this.house);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enableDollyOnDoubleClick = false;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 52;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 1.6, 1.5);
    this.controls.update();
    this.refDist = this.camera.position.distanceTo(this.controls.target);

    this.ray = new THREE.Raycaster();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.frame();
  }

  /** Pull the camera back on narrow (portrait) screens so the whole building and pin fit. */
  frame() {
    const aspect = this.camera.aspect || 1;
    const f = Math.max(1, 0.95 / aspect);
    this.controls.target.set(1.2, 1.6, 0.5);
    this.camera.position.set(11.5 * f, 5.9 * f, 17.5 * f);
    this.controls.update();
    this.refDist = this.camera.position.distanceTo(this.controls.target);
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** World point + outward normal -> screen position, visibility and size scale. */
  project(p, normal = [1, 0, 0]) {
    const v = new THREE.Vector3(...p);
    const toCam = this.camera.position.clone().sub(v);
    const facing = toCam.dot(new THREE.Vector3(...normal)) > 0.02;
    const dist = toCam.length();
    v.project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return {
      x: (v.x * 0.5 + 0.5) * w,
      y: (-v.y * 0.5 + 0.5) * h,
      visible: facing && v.z < 1 && v.z > -1,
      scale: THREE.MathUtils.clamp(this.refDist / dist, 0.7, 1.15),
    };
  }

  /** Raycast the building from a client point; returns {point, normal} or null. */
  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.intersectObject(this.house, true)[0];
    if (!hit || !hit.face) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return { point: hit.point.clone().addScaledVector(n, 0.04).toArray(), normal: n.toArray() };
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
