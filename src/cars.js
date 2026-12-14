// The seven vehicles. Every car is real 3D geometry: hull panels, glass, trim,
// lights, rims, tyres and a visible spring + damper at each wheel.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

export function makeMaterials(color, trimColor = 0x16181c) {
  return {
    paint: new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.3, envMapIntensity: 1.35 }),
    paint2: new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.62), metalness: 0.5, roughness: 0.4, envMapIntensity: 1.2 }),
    trim: new THREE.MeshStandardMaterial({ color: trimColor, metalness: 0.35, roughness: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x14212b, metalness: 0.95, roughness: 0.1, transparent: true, opacity: 0.82 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xc3c8d0, metalness: 1, roughness: 0.24 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x14151a, metalness: 0.05, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xa9b0ba, metalness: 1, roughness: 0.3 }),
    light: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffeeb0, emissiveIntensity: 1.5, roughness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5e0d0d, emissive: 0xff3322, emissiveIntensity: 1.1, roughness: 0.4 }),
    armor: new THREE.MeshStandardMaterial({ color: 0x4b5044, metalness: 0.45, roughness: 0.68 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.6, roughness: 0.5 }),
  };
}

function rbox(w, h, d, r = 0.07, seg = 2) {
  const rr = Math.max(0.01, Math.min(r, Math.min(w, h, d) * 0.48));
  return new RoundedBoxGeometry(w, h, d, seg, rr);
}

function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

function cyl(rt, rb, h, seg = 14) {
  return new THREE.CylinderGeometry(rt, rb, h, seg, 1);
}

// A box whose top face is narrower / shorter / shifted: cabins, hoods, wedges.
function taper(w, h, d, topW, topD, shiftZ = 0) {
  const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getY(i) > 0) {
      p.setX(i, p.getX(i) * topW);
      p.setZ(i, p.getZ(i) * topD + shiftZ);
    }
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

class Helix extends THREE.Curve {
  constructor(radius, height, turns) {
    super();
    this.radius = radius;
    this.height = height;
    this.turns = turns;
  }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * TAU * this.turns;
    return target.set(Math.cos(a) * this.radius, t * this.height, Math.sin(a) * this.radius);
  }
}

function spring(radius, height, turns) {
  return new THREE.TubeGeometry(new Helix(radius, height, turns), turns * 8, radius * 0.22, 4, false);
}

class Builder {
  constructor() {
    this.parts = new Map();
  }
  add(mat, geom, pos = [0, 0, 0], rot = [0, 0, 0], scale = null) {
    // RoundedBoxGeometry is non-indexed while BoxGeometry/Cylinder are indexed;
    // normalise to non-indexed so every part of one material can be merged.
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (scale) g.scale(scale[0], scale[1], scale[2]);
    if (rot[0]) g.rotateX(rot[0]);
    if (rot[1]) g.rotateY(rot[1]);
    if (rot[2]) g.rotateZ(rot[2]);
    g.translate(pos[0], pos[1], pos[2]);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  // mirror a part on both sides of X
  pair(mat, geomFn, pos, rot = [0, 0, 0]) {
    this.add(mat, geomFn(), [pos[0], pos[1], pos[2]], rot);
    this.add(mat, geomFn(), [-pos[0], pos[1], pos[2]], [rot[0], rot[1] === 0 ? 0 : -rot[1], rot[2] === 0 ? 0 : -rot[2]]);
    return this;
  }
  meshes(mats) {
    const group = new THREE.Group();
    this.parts.forEach((geos, key) => {
      let merged = null;
      try {
        merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      } catch (e) {
        merged = null;
      }
      const mat = mats[key] || mats.trim;
      if (!merged) {
        geos.forEach((g, i) => {
          const m = new THREE.Mesh(g, mat);
          m.castShadow = true;
          m.receiveShadow = true;
          m.name = key + '_' + i;
          group.add(m);
        });
        return;
      }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = key;
      group.add(mesh);
    });
    return group;
  }
}

const wheelCache = new Map();

function wheelGeoms(radius, width, seg) {
  const key = radius.toFixed(2) + '_' + width.toFixed(2) + '_' + seg;
  if (wheelCache.has(key)) return wheelCache.get(key);
  const tyre = new THREE.CylinderGeometry(radius, radius, width, seg, 1);
  tyre.rotateZ(Math.PI / 2);
  // tread blocks
  const treads = [];
  const blocks = 16;
  for (let i = 0; i < blocks; i++) {
    const a = (i / blocks) * TAU;
    const b = new THREE.BoxGeometry(width * 0.94, radius * 0.12, radius * 0.1);
    b.translate(0, radius * 0.94, 0);
    b.rotateX(a);
    treads.push(b);
  }
  const tyreGeo = mergeGeometries([tyre, ...treads], false);

  const rimParts = [];
  const disc = new THREE.CylinderGeometry(radius * 0.63, radius * 0.63, width * 0.98, seg, 1);
  disc.rotateZ(Math.PI / 2);
  rimParts.push(disc);
  const lip = new THREE.TorusGeometry(radius * 0.64, radius * 0.05, 5, seg);
  lip.rotateY(Math.PI / 2);
  lip.translate(width * 0.42, 0, 0);
  rimParts.push(lip);
  const lip2 = lip.clone();
  lip2.translate(-width * 0.84, 0, 0);
  rimParts.push(lip2);
  const spokes = 5;
  for (let i = 0; i < spokes; i++) {
    const s = new THREE.BoxGeometry(width * 0.5, radius * 1.12, radius * 0.16);
    s.rotateX((i / spokes) * Math.PI);
    rimParts.push(s);
  }
  const hub = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width * 1.06, 8, 1);
  hub.rotateZ(Math.PI / 2);
  rimParts.push(hub);
  const rimGeo = mergeGeometries(rimParts, false);
  const out = { tyreGeo, rimGeo };
  wheelCache.set(key, out);
  return out;
}

function buildWheel(mats, radius, width, seg) {
  const { tyreGeo, rimGeo } = wheelGeoms(radius, width, seg);
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  const tyreMesh = new THREE.Mesh(tyreGeo, mats.rubber);
  tyreMesh.castShadow = true;
  const rimMesh = new THREE.Mesh(rimGeo, mats.rim);
  rimMesh.castShadow = true;
  spin.add(tyreMesh, rimMesh);
  pivot.add(spin);
  return { pivot, spin, radius };
}

// ---------- the seven cars ----------

export const CARS = [
  {
    id: 'sports',
    name: 'الرياضية',
    en: 'Vortex GT',
    color: 0xd21f3c,
    tagline: 'سرعة عالية وثبات منخفض',
    stats: { speed: 94, accel: 90, weight: 52, armor: 46, ram: 44 },
    maxSpeed: 46,
    power: 17,
    wheels: [
      { x: 0.86, z: 1.42, radius: 0.33, width: 0.26, front: true },
      { x: 0.86, z: -1.46, radius: 0.35, width: 0.3, front: false },
    ],
    build(b) {
      b.add('paint', rbox(1.86, 0.44, 4.2, 0.16), [0, 0.58, 0]);
      b.add('paint', taper(1.8, 0.3, 1.35, 0.88, 0.72, -0.06), [0, 0.46, 1.5]);
      b.add('paint2', rbox(1.9, 0.16, 0.9, 0.08), [0, 0.4, 2.05]);
      b.add('paint', taper(1.62, 0.5, 2.0, 0.74, 0.52, -0.2), [0, 0.98, -0.25]);
      b.add('glass', taper(1.5, 0.4, 1.9, 0.76, 0.55, -0.22), [0, 1.02, -0.2]);
      b.add('trim', box(1.94, 0.1, 0.5), [0, 0.36, 2.18]);
      b.add('trim', box(1.9, 0.16, 0.4), [0, 0.44, -2.1]);
      b.add('paint2', box(1.56, 0.07, 0.44), [0, 1.06, -2.02]);
      b.pair('trim', () => box(0.1, 0.34, 0.16), [0.66, 0.86, -1.98]);
      b.pair('paint2', () => box(0.12, 0.16, 2.4), [0.94, 0.44, -0.1]);
      b.pair('light', () => box(0.44, 0.11, 0.08), [0.58, 0.66, 2.14], [0.1, 0, 0]);
      b.add('tail', box(1.5, 0.1, 0.06), [0, 0.72, -2.14]);
      b.pair('trim', () => box(0.16, 0.08, 0.2), [0.9, 0.86, 0.5]);
      b.add('trim', box(0.9, 0.12, 0.3), [0, 0.4, -2.2]);
      b.add('chrome', cyl(0.07, 0.07, 0.16, 8), [0.4, 0.44, -2.2], [Math.PI / 2, 0, 0]);
      b.add('chrome', cyl(0.07, 0.07, 0.16, 8), [-0.4, 0.44, -2.2], [Math.PI / 2, 0, 0]);
      b.add('trim', box(0.5, 0.06, 0.5), [0, 0.36, -1.9]);
    },
  },
  {
    id: 'suv',
    name: 'دفع رباعي ضخم',
    en: 'Titan XL',
    color: 0x2b4d86,
    tagline: 'وزن ثقيل وثبات على أي أرض',
    stats: { speed: 68, accel: 60, weight: 88, armor: 80, ram: 74 },
    maxSpeed: 33,
    power: 15,
    wheels: [
      { x: 0.94, z: 1.6, radius: 0.44, width: 0.33, front: true },
      { x: 0.94, z: -1.6, radius: 0.44, width: 0.33, front: false },
    ],
    build(b) {
      b.add('paint', rbox(2.0, 0.95, 4.85, 0.12), [0, 1.02, 0]);
      b.add('paint', taper(1.94, 0.92, 3.0, 0.94, 0.92, 0.05), [0, 1.82, -0.15]);
      b.add('glass', taper(1.86, 0.7, 2.85, 0.95, 0.93, 0.06), [0, 1.84, -0.15]);
      b.add('trim', box(1.9, 0.12, 3.1), [0, 2.28, -0.15]);
      b.pair('trim', () => box(0.08, 0.1, 2.7), [0.78, 2.36, -0.15]);
      b.pair('trim', () => box(1.6, 0.08, 0.08), [0, 2.36, 0.6]);
      b.add('trim', box(1.6, 0.08, 0.08), [0, 2.36, -0.9]);
      b.add('light', box(0.9, 0.1, 0.12), [0, 2.36, 1.15]);
      b.add('paint2', box(2.06, 0.3, 0.34), [0, 0.72, 2.42]);
      b.add('chrome', box(1.9, 0.14, 0.14), [0, 0.95, 2.5]);
      b.pair('chrome', () => box(0.1, 0.55, 0.12), [0.7, 0.72, 2.48]);
      b.pair('trim', () => box(0.16, 0.12, 2.2), [1.02, 0.55, 0]);
      b.pair('light', () => box(0.5, 0.2, 0.1), [0.6, 1.25, 2.4]);
      b.pair('tail', () => box(0.3, 0.5, 0.08), [0.8, 1.35, -2.42]);
      b.add('trim', box(2.0, 0.2, 0.25), [0, 0.75, -2.4]);
      b.pair('trim', () => box(0.18, 0.14, 0.24), [1.0, 1.55, 0.7]);
    },
  },
  {
    id: 'truck',
    name: 'شاحنة ثقيلة',
    en: 'Hauler 900',
    color: 0xd9761b,
    tagline: 'أثقل عربية في الساحة',
    stats: { speed: 52, accel: 40, weight: 100, armor: 94, ram: 98 },
    maxSpeed: 27,
    power: 20,
    wheels: [
      { x: 0.98, z: 2.5, radius: 0.5, width: 0.34, front: true },
      { x: 0.98, z: -1.5, radius: 0.5, width: 0.34, front: false },
      { x: 0.98, z: -2.9, radius: 0.5, width: 0.34, front: false },
    ],
    build(b) {
      b.pair('accent', () => box(0.24, 0.3, 6.9), [0.72, 0.72, 0]);
      b.add('paint', rbox(2.3, 1.5, 2.2, 0.1), [0, 1.72, 2.35]);
      b.add('paint', rbox(2.24, 0.72, 1.35, 0.1), [0, 1.16, 3.55]);
      b.add('glass', taper(2.1, 0.62, 0.16, 0.96, 0.9, 0), [0, 1.98, 3.42], [-0.28, 0, 0]);
      b.pair('glass', () => box(0.1, 0.62, 1.3), [1.14, 1.95, 2.5]);
      b.add('paint', rbox(2.4, 0.24, 4.5, 0.06), [0, 1.18, -1.45]);
      b.pair('paint2', () => box(0.12, 0.62, 4.5), [1.16, 1.55, -1.45]);
      b.add('paint2', box(2.4, 0.62, 0.12), [0, 1.55, -3.66]);
      for (let i = 0; i < 5; i++) {
        b.pair('accent', () => box(0.1, 0.66, 0.1), [1.16, 1.55, 0.6 - i * 1.05]);
      }
      b.add('trim', box(2.36, 0.16, 0.3), [0, 0.98, 4.2]);
      b.add('chrome', box(2.3, 0.34, 0.24), [0, 0.62, 4.2]);
      b.add('trim', box(2.0, 0.7, 0.1), [0, 1.6, 3.48]);
      b.pair('light', () => box(0.4, 0.24, 0.1), [0.82, 1.05, 4.22]);
      b.pair('tail', () => box(0.22, 0.42, 0.1), [1.02, 1.15, -3.72]);
      b.pair('chrome', () => cyl(0.1, 0.1, 2.0, 10), [1.02, 2.3, 1.6]);
      b.pair('accent', () => box(0.3, 0.3, 1.4), [1.0, 0.72, 0.5]);
      b.add('trim', box(2.2, 0.5, 0.14), [0, 1.35, -3.72]);
      b.add('armor', box(2.42, 0.2, 0.5), [0, 0.78, 4.3]);
    },
  },
  {
    id: 'armored',
    name: 'سيارة مدرعة',
    en: 'Bastion APC',
    color: 0x5b6b4f,
    tagline: 'أعلى متانة ضد الصدمات',
    stats: { speed: 58, accel: 46, weight: 96, armor: 99, ram: 88 },
    maxSpeed: 30,
    power: 15,
    wheels: [
      { x: 1.0, z: 1.75, radius: 0.46, width: 0.36, front: true },
      { x: 1.0, z: -1.75, radius: 0.46, width: 0.36, front: false },
    ],
    build(b) {
      b.add('armor', rbox(2.2, 0.98, 4.9, 0.08), [0, 1.12, 0]);
      b.add('armor', box(2.1, 0.62, 0.9), [0, 0.72, 2.4], [0.5, 0, 0]);
      b.add('armor', taper(2.06, 0.86, 2.5, 0.86, 0.86, 0.1), [0, 1.92, 0.35]);
      b.add('armor', box(2.0, 0.2, 3.0), [0, 2.4, 0.1]);
      b.add('glass', box(1.5, 0.16, 0.1), [0, 2.02, 1.58]);
      b.pair('glass', () => box(0.1, 0.16, 0.7), [1.06, 1.98, 0.5]);
      b.add('trim', box(1.6, 0.1, 0.1), [0, 1.72, 1.62]);
      b.add('accent', cyl(0.34, 0.34, 0.16, 14), [0, 2.55, -0.6]);
      b.add('accent', cyl(0.12, 0.12, 0.5, 8), [0.24, 2.62, -0.6]);
      b.pair('armor', () => box(0.14, 0.6, 3.4), [1.14, 0.95, 0]);
      b.pair('accent', () => box(0.1, 0.1, 3.2), [1.2, 1.3, 0]);
      b.add('armor', box(2.24, 0.3, 0.4), [0, 0.85, 2.62]);
      b.pair('accent', () => box(0.14, 0.7, 0.14), [0.75, 1.0, 2.66]);
      b.add('accent', box(1.9, 0.14, 0.14), [0, 1.3, 2.66]);
      b.pair('light', () => box(0.34, 0.18, 0.1), [0.7, 1.35, 2.68]);
      b.pair('tail', () => box(0.2, 0.3, 0.1), [0.9, 1.5, -2.48]);
      b.add('trim', box(2.1, 0.2, 0.2), [0, 0.7, -2.5]);
      b.add('armor', box(1.4, 0.12, 1.0), [0, 2.52, -1.6]);
    },
  },
  {
    id: 'muscle',
    name: 'عضلية قوية',
    en: 'Bandit 440',
    color: 0x6c2b8f,
    tagline: 'تسارع عنيف ودفع قوي',
    stats: { speed: 84, accel: 86, weight: 70, armor: 58, ram: 66 },
    maxSpeed: 40,
    power: 18,
    wheels: [
      { x: 0.9, z: 1.55, radius: 0.36, width: 0.27, front: true },
      { x: 0.92, z: -1.55, radius: 0.4, width: 0.36, front: false },
    ],
    build(b) {
      b.add('paint', rbox(1.95, 0.52, 4.85, 0.14), [0, 0.72, 0]);
      b.add('paint', taper(1.86, 0.34, 1.7, 0.9, 0.8, -0.05), [0, 1.02, 1.35]);
      b.add('paint', taper(1.72, 0.52, 1.75, 0.8, 0.72, 0.12), [0, 1.12, -0.55]);
      b.add('glass', taper(1.62, 0.42, 1.6, 0.82, 0.76, 0.1), [0, 1.16, -0.5]);
      b.add('trim', box(1.0, 0.16, 0.9), [0, 1.2, 1.15]);
      b.add('accent', box(0.7, 0.12, 0.5), [0, 1.3, 1.15]);
      b.pair('paint', () => box(0.2, 0.34, 1.9), [0.98, 0.82, -1.1]);
      b.add('trim', box(1.86, 0.2, 0.24), [0, 0.58, 2.4]);
      b.add('accent', box(1.4, 0.28, 0.1), [0, 0.85, 2.42]);
      b.pair('light', () => cyl(0.15, 0.15, 0.1, 12), [0.62, 0.85, 2.4], [Math.PI / 2, 0, 0]);
      b.add('tail', box(1.6, 0.14, 0.08), [0, 0.85, -2.4]);
      b.pair('chrome', () => cyl(0.08, 0.08, 0.3, 8), [0.55, 0.5, -2.42], [Math.PI / 2, 0, 0]);
      b.pair('trim', () => box(0.16, 0.1, 0.22), [0.94, 0.95, 0.6]);
      b.add('paint2', box(1.7, 0.08, 0.4), [0, 1.34, -1.9]);
    },
  },
  {
    id: 'small',
    name: 'صغيرة سريعة',
    en: 'Mini Dash',
    color: 0xe8c02a,
    tagline: 'أخف عربية وأسرع انطلاقة',
    stats: { speed: 76, accel: 95, weight: 42, armor: 38, ram: 32 },
    maxSpeed: 36,
    power: 13,
    wheels: [
      { x: 0.72, z: 1.05, radius: 0.28, width: 0.22, front: true },
      { x: 0.72, z: -1.05, radius: 0.28, width: 0.22, front: false },
    ],
    build(b) {
      b.add('paint', rbox(1.55, 0.6, 3.25, 0.2), [0, 0.7, 0]);
      b.add('paint', taper(1.48, 0.62, 1.95, 0.9, 0.82, 0.05), [0, 1.26, -0.1]);
      b.add('glass', taper(1.4, 0.5, 1.85, 0.92, 0.86, 0.05), [0, 1.28, -0.08]);
      b.add('trim', box(1.5, 0.1, 0.4), [0, 0.45, 1.65]);
      b.add('trim', box(1.5, 0.1, 0.4), [0, 0.45, -1.65]);
      b.pair('light', () => box(0.34, 0.16, 0.08), [0.5, 0.78, 1.62]);
      b.pair('tail', () => box(0.2, 0.3, 0.08), [0.6, 0.85, -1.62]);
      b.add('paint2', box(1.2, 0.08, 0.34), [0, 1.6, -1.5]);
      b.pair('trim', () => box(0.14, 0.1, 0.2), [0.76, 1.1, 0.45]);
      b.pair('paint2', () => box(0.1, 0.16, 2.0), [0.78, 0.52, 0]);
    },
  },
  {
    id: 'combat',
    name: 'قتالية مجهزة',
    en: 'War Rig',
    color: 0x3f5a3a,
    tagline: 'صدام أمامي وقضبان حماية',
    stats: { speed: 66, accel: 56, weight: 90, armor: 88, ram: 96 },
    maxSpeed: 32,
    power: 16,
    wheels: [
      { x: 0.98, z: 1.7, radius: 0.46, width: 0.36, front: true },
      { x: 0.98, z: -1.7, radius: 0.46, width: 0.36, front: false },
    ],
    build(b) {
      b.add('paint', rbox(2.1, 0.6, 5.15, 0.1), [0, 0.82, 0]);
      b.add('paint', taper(1.98, 0.78, 1.95, 0.92, 0.9, 0.06), [0, 1.5, 0.85]);
      b.add('glass', taper(1.88, 0.62, 1.8, 0.94, 0.92, 0.05), [0, 1.52, 0.85]);
      b.add('paint2', box(2.1, 0.5, 2.2), [0, 1.32, -1.6]);
      b.pair('paint2', () => box(0.12, 0.5, 2.2), [1.0, 1.32, -1.6]);
      b.add('paint2', box(2.1, 0.5, 0.12), [0, 1.32, -2.65]);
      // roll cage
      b.pair('accent', () => cyl(0.055, 0.055, 1.1, 8), [0.92, 1.9, -0.75]);
      b.pair('accent', () => cyl(0.055, 0.055, 1.1, 8), [0.92, 1.9, -2.5]);
      b.add('accent', cyl(0.055, 0.055, 1.9, 8), [0.92, 2.44, -1.6], [Math.PI / 2, 0, 0]);
      b.add('accent', cyl(0.055, 0.055, 1.9, 8), [-0.92, 2.44, -1.6], [Math.PI / 2, 0, 0]);
      b.add('accent', cyl(0.055, 0.055, 1.9, 8), [0, 2.44, -0.75], [0, 0, Math.PI / 2]);
      // ram bar
      b.add('accent', box(2.2, 0.22, 0.22), [0, 0.9, 2.72]);
      b.add('accent', box(2.2, 0.22, 0.22), [0, 1.35, 2.68]);
      b.pair('accent', () => box(0.18, 0.9, 0.18), [0.85, 1.12, 2.7]);
      b.add('armor', box(2.1, 0.9, 0.16), [0, 1.12, 2.66], [0.2, 0, 0]);
      b.pair('armor', () => box(0.14, 0.5, 3.6), [1.12, 0.9, -0.4]);
      // turret
      b.add('accent', cyl(0.32, 0.36, 0.18, 12), [0, 1.96, -1.55]);
      b.add('accent', box(0.26, 0.26, 0.9), [0, 2.06, -1.1]);
      b.pair('light', () => box(0.3, 0.16, 0.1), [0.7, 1.42, 1.82]);
      b.pair('tail', () => box(0.2, 0.34, 0.1), [0.86, 1.35, -2.72]);
      b.add('trim', box(2.0, 0.2, 0.22), [0, 0.6, -2.72]);
    },
  },
];

export function buildCar(def, quality, shadow) {
  const mats = makeMaterials(def.color);
  const b = new Builder();
  const seg = quality.carSegments || 2;
  // everything the builder makes uses its own rounded segments; seg only scales radius detail
  def.build(b, seg);
  // wheel arches: a dark half-torus over every wheel tightens up the silhouette
  def.wheels.forEach((w) => {
    [-1, 1].forEach((side) => {
      const t = new THREE.TorusGeometry(w.radius * 1.16, 0.055, 5, 14, Math.PI);
      t.rotateY(Math.PI / 2);
      t.translate(side * (w.x + w.width * 0.42), w.radius, w.z);
      b.add('trim', t);
      // a small mud flap behind the wheel
      const flap = new THREE.BoxGeometry(w.width * 1.1, w.radius * 0.7, 0.05);
      flap.translate(side * (w.x + w.width * 0.1), w.radius * 0.55, w.z - w.radius * 1.15);
      b.add('trim', flap);
    });
  });
  const body = b.meshes(mats);

  // visible springs + dampers (merged into the body: no extra draw calls)
  if (quality.suspension) {
    const susp = new Builder();
    def.wheels.forEach((w) => {
      [-1, 1].forEach((side) => {
        const x = side * (w.x - 0.12);
        susp.add('chrome', spring(0.09, 0.26, 5), [x, w.radius + 0.02, w.z], [0, 0, 0.1 * side]);
        susp.add('accent', cyl(0.05, 0.05, 0.34, 8), [x + 0.06 * side, w.radius + 0.02, w.z]);
      });
    });
    body.add(susp.meshes(mats));
  }

  const group = new THREE.Group();
  group.add(body);

  const wheels = [];
  def.wheels.forEach((spec) => {
    [-1, 1].forEach((side) => {
      const wheel = buildWheel(mats, spec.radius, spec.width, quality.wheelSegments || 14);
      wheel.pivot.position.set(side * spec.x, spec.radius, spec.z);
      wheel.isFront = spec.front;
      wheel.side = side;
      wheel.baseY = spec.radius;
      wheel.steer = new THREE.Group();
      group.add(wheel.steer);
      wheel.steer.position.copy(wheel.pivot.position);
      wheel.steer.add(wheel.pivot);
      wheel.pivot.position.set(0, 0, 0);
      wheels.push(wheel);
    });
  });

  // fake contact shadow for low quality (no real shadows there)
  if (!shadow) {
    const blobGeo = new THREE.PlaneGeometry(def.wheels[0].x * 2 + 0.9, 4.6);
    const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.03;
    group.add(blob);
  }

  const length = Math.max(...def.wheels.map((w) => Math.abs(w.z))) * 2 + 1.9;
  const width = Math.max(...def.wheels.map((w) => w.x)) * 2 + 0.5;

  return {
    group,
    body,
    wheels,
    mats,
    def,
    dims: { length, width, radius: Math.max(...def.wheels.map((w) => w.radius)) },
  };
}

export function setCarColor(car, color) {
  car.mats.paint.color.set(color);
  car.mats.paint2.color.set(new THREE.Color(color).multiplyScalar(0.62));
  car.def.color = color;
}
