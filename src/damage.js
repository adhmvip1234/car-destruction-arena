// Per-zone vehicle damage: real mesh deformation, glass break, parts falling
// off, engine smoke, sparks and the final explosion. Nothing here is a texture
// swap - the body geometry itself is pushed in where it was hit.
import * as THREE from 'three';
import { dustSprite, smokeSprite } from './textures.js';

const ZONES = ['front', 'rear', 'left', 'right', 'roof'];

export class DamageSystem {
  constructor(scene) {
    this.scene = scene;
    this.cars = [];
    this.debris = [];
    this.sparks = null;
    this.smokeTex = smokeSprite(64);
    this.dustTex = dustSprite(64);
    this.initSparks();
  }

  initSparks() {
    const N = 260;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) pos[i * 3 + 1] = -100;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      size: 0.22,
      color: 0xffc46a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.sparks = pts;
    this.sparkData = [];
    for (let i = 0; i < N; i++) this.sparkData.push({ life: 0, vx: 0, vy: 0, vz: 0 });
    this.sparkIdx = 0;
  }

  register(car) {
    const meshes = [];
    car.body.traverse((o) => {
      if (o.isMesh && o.geometry && o.geometry.attributes.position) {
        o.geometry = o.geometry.clone();
        o.geometry.computeBoundingSphere();
        meshes.push({
          mesh: o,
          base: Float32Array.from(o.geometry.attributes.position.array),
          key: o.name,
        });
      }
    });
    const bb = new THREE.Box3();
    const v = new THREE.Vector3();
    meshes.forEach((m) => {
      const arr = m.base;
      for (let i = 0; i < arr.length; i += 3) bb.expandByPoint(v.set(arr[i], arr[i + 1], arr[i + 2]));
    });
    const entry = {
      car,
      bbox: bb,
      meshes,
      zones: { front: 100, rear: 100, left: 100, right: 100, roof: 100 },
      health: 100,
      smoking: false,
      burning: false,
      broken: false,
      smokePts: null,
      smokeSeed: [],
      flash: null,
    };
    entry.baseColor = car.mats.paint.color.getHex();
    entry.baseColor2 = car.mats.paint2.color.getHex();
    this.cars.push(entry);
    return entry;
  }

  zoneOf(entry, localPoint) {
    const bb = entry.bbox;
    const h = bb.max.y - bb.min.y;
    if (localPoint.y > bb.min.y + h * 0.74) return 'roof';
    const halfW = Math.max(0.3, (bb.max.x - bb.min.x) / 2);
    const halfL = Math.max(0.3, (bb.max.z - bb.min.z) / 2);
    const ax = Math.abs(localPoint.x) / halfW;
    const az = Math.abs(localPoint.z) / halfL;
    if (az >= ax) return localPoint.z > 0 ? 'front' : 'rear';
    return localPoint.x > 0 ? 'left' : 'right';
  }

  // Push the body geometry in around a hit. worldPoint/worldDir in world space.
  dent(entry, worldPoint, worldDir, strength) {
    const car = entry.car;
    const local = car.group.worldToLocal(worldPoint.clone());
    const dirLocal = worldDir.clone().transformDirection(car.group.matrixWorld.clone().invert());
    const zone = this.zoneOf(entry, local);
    const radius = 0.95 + strength * 0.75;
    const depth = Math.min(0.55, 0.16 + strength * 0.42);
    entry.zones[zone] = Math.max(0, entry.zones[zone] - (6 + strength * 30));

    entry.meshes.forEach((m) => {
      if (m.key === 'glass' || m.key === 'light' || m.key === 'tail') return;
      const pos = m.mesh.geometry.attributes.position;
      const arr = pos.array;
      const base = m.base;
      let touched = false;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const bz = base[i + 2];
        const dx = bx - local.x;
        const dy = by - local.y;
        const dz = bz - local.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > radius * radius) continue;
        const d = Math.sqrt(d2);
        const fall = 1 - d / radius;
        const push = depth * fall * fall;
        arr[i] = bx + dirLocal.x * push;
        arr[i + 1] = by + dirLocal.y * push;
        arr[i + 2] = bz + dirLocal.z * push;
        touched = true;
      }
      if (touched) {
        pos.needsUpdate = true;
        m.mesh.geometry.computeVertexNormals();
        m.mesh.geometry.computeBoundingSphere();
      }
    });

    this.burstSparks(worldPoint, strength);
    const gt = (car.def && car.def.glassThreshold) || 45;
    if (entry.zones[zone] < gt) this.breakGlass(entry);
    if (strength > 0.75) this.dropPart(entry, worldPoint, worldDir, strength);
    if (entry.zones.front < 45 && !entry.smoking) this.startSmoke(entry);
    return zone;
  }

  breakGlass(entry) {
    if (entry.glassBroken) return;
    entry.glassBroken = true;
    entry.meshes.forEach((m) => {
      if (m.key !== 'glass') return;
      m.mesh.visible = false;
    });
    // a few glass shards
    const p = entry.car.group.position;
    for (let i = 0; i < 8; i++) {
      this.spawnDebris(
        new THREE.Vector3(p.x + (Math.random() - 0.5) * 1.4, p.y + 1.0, p.z + (Math.random() - 0.5) * 2),
        new THREE.Vector3((Math.random() - 0.5) * 3.5, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3.5),
        0.055 + Math.random() * 0.05,
        0xbfe6ff,
        0.8,
        true
      );
    }
  }

  dropPart(entry, worldPoint, worldDir, strength) {
    const car = entry.car;
    const mat = car.mats.paint;
    const size = 0.13 + Math.random() * 0.12;
    const vel = worldDir.clone().multiplyScalar(2 + strength * 3);
    vel.y += 2 + Math.random() * 2;
    this.spawnDebris(worldPoint.clone(), vel, size, mat.color.getHex(), 1.6);
  }

  spawnDebris(pos, vel, size, color, life, glassy) {
    const geo = new THREE.BoxGeometry(size, size * (glassy ? 1 : 0.5), size * 1.3);
    const mat = glassy
      ? new THREE.MeshStandardMaterial({ color, metalness: 0.2, roughness: 0.08, transparent: true, opacity: 0.65 })
      : new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.5 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.castShadow = false;
    this.scene.add(mesh);
    this.debris.push({ mesh, vel, life, maxLife: life, spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6) });
  }

  burstSparks(pos, strength) {
    const n = Math.round(6 + strength * 14);
    const p = this.sparks.geometry.attributes.position;
    for (let i = 0; i < n; i++) {
      const idx = this.sparkIdx;
      this.sparkIdx = (this.sparkIdx + 1) % this.sparkData.length;
      p.setXYZ(idx, pos.x, pos.y, pos.z);
      const d = this.sparkData[idx];
      d.life = 0.35 + Math.random() * 0.4;
      d.vx = (Math.random() - 0.5) * 9 * strength;
      d.vy = Math.random() * 6 * strength;
      d.vz = (Math.random() - 0.5) * 9 * strength;
    }
    p.needsUpdate = true;
  }

  startSmoke(entry) {
    entry.smoking = true;
    const N = 30;
    const pos = new Float32Array(N * 3);
    const seed = [];
    for (let i = 0; i < N; i++) {
      pos[i * 3] = 0;
      pos[i * 3 + 1] = -100;
      pos[i * 3 + 2] = 0;
      seed.push({ t: Math.random(), ox: (Math.random() - 0.5) * 0.5, oz: (Math.random() - 0.5) * 0.5, sp: 0.5 + Math.random() * 0.6 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: this.smokeTex, size: 1.6, transparent: true, opacity: 0.65, depthWrite: false, color: 0x55504a });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    this.scene.add(pts);
    entry.smokePts = pts;
    entry.smokeSeed = seed;
  }

  explode(entry) {
    if (entry.broken) return;
    entry.broken = true;
    const car = entry.car;
    const p = car.group.position.clone();
    p.y += 0.9;
    // fireball
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff7a12, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ball.position.copy(p);
    this.scene.add(ball);
    entry.flash = { mesh: ball, t: 0 };
    // debris + smoke
    for (let i = 0; i < 14; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 12, 4 + Math.random() * 9, (Math.random() - 0.5) * 12);
      this.spawnDebris(p.clone(), v, 0.3 + Math.random() * 0.3, car.mats.paint.color.getHex(), 2.4);
    }
    if (!entry.smoking) this.startSmoke(entry);
    // char the paint
    car.mats.paint.color.multiplyScalar(0.25);
    car.mats.paint2.color.multiplyScalar(0.25);
    car.mats.glass.opacity = 0.25;
    entry.burning = true;
    return p;
  }

  reset(entry) {
    if (!entry) return;
    entry.meshes.forEach((m) => {
      m.mesh.geometry.attributes.position.array.set(m.base);
      m.mesh.geometry.attributes.position.needsUpdate = true;
      m.mesh.geometry.computeVertexNormals();
      m.mesh.geometry.computeBoundingSphere();
      m.mesh.visible = true;
    });
    entry.zones = { front: 100, rear: 100, left: 100, right: 100, roof: 100 };
    entry.health = 100;
    entry.glassBroken = false;
    entry.smoking = false;
    entry.burning = false;
    entry.broken = false;
    if (entry.smokePts) {
      this.scene.remove(entry.smokePts);
      entry.smokePts.geometry.dispose();
      entry.smokePts.material.dispose();
      entry.smokePts = null;
    }
    entry.car.mats.paint.color.setHex(entry.baseColor);
    entry.car.mats.paint2.color.setHex(entry.baseColor2);
    entry.car.mats.glass.opacity = 0.82;
  }

  update(dt) {
    // sparks
    const sp = this.sparks.geometry.attributes.position;
    let sparkMoved = false;
    for (let i = 0; i < this.sparkData.length; i++) {
      const d = this.sparkData[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      sparkMoved = true;
      if (d.life <= 0) {
        sp.setY(i, -100);
        continue;
      }
      sp.setX(i, sp.getX(i) + d.vx * dt);
      sp.setY(i, Math.max(0.05, sp.getY(i) + d.vy * dt));
      sp.setZ(i, sp.getZ(i) + d.vz * dt);
      d.vy -= 14 * dt;
    }
    if (sparkMoved) sp.needsUpdate = true;

    // debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        d.mesh.geometry.dispose();
        d.mesh.material.dispose();
        this.debris.splice(i, 1);
        continue;
      }
      d.vel.y -= 18 * dt;
      d.mesh.position.addScaledVector(d.vel, dt);
      if (d.mesh.position.y < 0.12) {
        d.mesh.position.y = 0.12;
        d.vel.y *= -0.35;
        d.vel.x *= 0.6;
        d.vel.z *= 0.6;
      }
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      d.mesh.rotation.z += d.spin.z * dt;
      if (d.life < 0.6) d.mesh.scale.setScalar(Math.max(0.01, d.life / 0.6));
    }

    // engine smoke follows the car
    this.cars.forEach((entry) => {
      if (!entry.smokePts) return;
      const car = entry.car;
      const p = entry.smokePts.geometry.attributes.position;
      const base = car.group.position;
      const dark = entry.burning ? 1 : 0;
      for (let i = 0; i < entry.smokeSeed.length; i++) {
        const s = entry.smokeSeed[i];
        s.t += dt * (0.35 + s.sp * 0.3);
        if (s.t > 1) s.t -= 1;
        p.setXYZ(
          i,
          base.x + s.ox * (1 + s.t * 3),
          base.y + 1.1 + s.t * 4.5,
          base.z + s.oz * (1 + s.t * 3)
        );
      }
      p.needsUpdate = true;
      entry.smokePts.material.opacity = (entry.burning ? 0.75 : 0.45) * (0.6 + dark * 0.4);
      entry.smokePts.material.size = entry.burning ? 2.4 : 1.6;
    });

    // explosion flash
    this.cars.forEach((entry) => {
      if (!entry.flash) return;
      entry.flash.t += dt;
      const t = entry.flash.t;
      const s = 1.2 + t * 4.5;
      entry.flash.mesh.scale.setScalar(s);
      entry.flash.mesh.material.opacity = Math.max(0, 0.95 - t * 2.1);
      if (t > 0.6) {
        this.scene.remove(entry.flash.mesh);
        entry.flash.mesh.geometry.dispose();
        entry.flash.mesh.material.dispose();
        entry.flash = null;
      }
    });
  }
}
