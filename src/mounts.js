// Weapons you buy with coins and bolt onto a car. Each one is a real mesh on
// the model (roof or flank) and fires by itself at the nearest car in range, so
// there is nothing extra to press on a phone.
import * as THREE from 'three';

const _v = new THREE.Vector3();

export const MOUNTS = [
  {
    id: 'mg',
    name: 'رشاش سقف',
    en: 'Roof machine gun',
    price: 350,
    range: 34,
    cooldown: 3.2,
    burst: 1.1,
    dps: 1.6,
    where: 'roof',
    desc: 'رشاش على السقف بيرشق أي عربية قدامك لحد ٣٤ متر',
  },
  {
    id: 'rocket',
    name: 'قاذف صواريخ',
    en: 'Rocket pod',
    price: 600,
    range: 46,
    cooldown: 5,
    burst: 0,
    dps: 0,
    where: 'roof',
    desc: 'صاروخ بيطير على أقرب عربية ويضرب فيها انفجار',
  },
  {
    id: 'tesla',
    name: 'صاعقة كهربائية',
    en: 'Tesla coil',
    price: 450,
    range: 15,
    cooldown: 2.4,
    burst: 0,
    dps: 0,
    where: 'side',
    desc: 'شرارة كهربا بتضرب كل عربية جنبك لحد ١٥ متر',
  },
];

export function mountById(id) {
  for (let i = 0; i < MOUNTS.length; i++) if (MOUNTS[i].id === id) return MOUNTS[i];
  return null;
}

// ---------- the meshes ----------
function metalMat() {
  return new THREE.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.45, metalness: 0.85 });
}

function buildGun() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.12, 10), metalMat());
  base.position.y = 0.06;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), metalMat());
  post.position.y = 0.24;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.5), metalMat());
  body.position.set(0, 0.42, 0.05);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.72, 8), metalMat());
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.44, 0.5);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.16), metalMat());
  mag.position.set(0, 0.3, -0.02);
  g.add(base, post, body, barrel, mag);
  g.userData.muzzle = new THREE.Vector3(0, 0.44, 0.9);
  return g;
}

function buildRocketPod() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.14, 10), metalMat());
  base.position.y = 0.07;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.26, 0.42), metalMat());
  box.position.y = 0.32;
  g.add(base, box);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x4a2b1c, roughness: 0.7, metalness: 0.3 });
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x120c08 });
  for (let i = 0; i < 4; i++) {
    const tx = (i % 2 ? 1 : -1) * 0.15;
    const ty = i < 2 ? 0.39 : 0.26;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 10), tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(tx, ty, 0.06);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.07, 10), holeMat);
    hole.position.set(tx, ty, 0.29);
    g.add(tube, hole);
  }
  g.userData.muzzle = new THREE.Vector3(0, 0.33, 0.4);
  return g;
}

function buildTesla() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 10), metalMat());
  base.position.y = 0.05;
  const coilMat = new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.35, metalness: 0.95 });
  const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.42, 12), coilMat);
  coil.position.y = 0.32;
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, emissive: 0x4fb4ff, emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.2 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), ballMat);
  ball.position.y = 0.6;
  g.add(base, coil, ball);
  g.userData.glow = ball;
  g.userData.muzzle = new THREE.Vector3(0, 0.6, 0);
  return g;
}

export function buildMount(kind) {
  if (kind === 'mg') return buildGun();
  if (kind === 'rocket') return buildRocketPod();
  if (kind === 'tesla') return buildTesla();
  return null;
}

// Put the bought weapons on the model. Called on the player's car and on the
// parked/showroom models so he can see what he paid for.
export function applyMounts(model, ownedIds) {
  if (!model) return;
  if (model.mountGroup) {
    model.group.remove(model.mountGroup);
    model.mountGroup = null;
  }
  const list = (ownedIds || []).filter((id) => mountById(id));
  if (!list.length) return;
  const g = new THREE.Group();
  const dims = model.dims || { width: 1.9, length: 4.4, radius: 0.8 };
  const roofY = Math.max(0.9, (dims.radius || 0.8) * 1.55);
  let roofIndex = 0;
  let sideIndex = 0;
  list.forEach((id) => {
    const m = buildMount(id);
    if (!m) return;
    const def = mountById(id);
    if (def.where === 'side') {
      const sx = (dims.width || 1.9) * 0.56;
      m.position.set(sideIndex % 2 ? -sx : sx, 0.55, (dims.length || 4.4) * 0.05);
      m.scale.setScalar(0.9);
      sideIndex++;
    } else {
      // roof mounts sit behind each other so two guns do not overlap
      m.position.set(0, roofY, (dims.length || 4.4) * 0.18 - roofIndex * 1.05);
      roofIndex++;
    }
    m.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    g.add(m);
  });
  model.group.add(g);
  model.mountGroup = g;
}

// ---------- firing ----------
export class WeaponSystem {
  constructor(opts) {
    const o = opts || {};
    this.onHit = o.onHit || function () {}; // (entry, point, strength)
    this.scene = o.scene;
    this.state = new Map(); // model uuid -> { t, burstT, cd: {id: seconds} }
    this.shots = [];
    this.zaps = [];
  }

  _stateFor(model) {
    let st = this.state.get(model.uuid);
    if (!st) {
      st = { cd: {}, burst: 0, burstTarget: null };
      this.state.set(model.uuid, st);
    }
    return st;
  }

  reset(model) {
    if (model) this.state.delete(model.uuid);
  }

  // targets: [{ model, entry, dead }]
  update(dt, shooter, targets, mountedIds) {
    if (!shooter || !shooter.model || shooter.dead) return;
    const model = shooter.model;
    const st = this._stateFor(model);
    const owned = (mountedIds || []).filter((id) => mountById(id));
    const pos = model.group.position;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(model.group.quaternion);

    owned.forEach((id) => {
      const def = mountById(id);
      st.cd[id] = Math.max(0, (st.cd[id] || 0) - dt);
      if (st.cd[id] > 0) return;
      // pick the nearest live car in range (rockets and the gun fire forward,
      // the tesla hits whatever is beside you)
      let best = null;
      let bestD = def.range;
      (targets || []).forEach((t) => {
        if (!t || t.dead || t.model === model) return;
        const to = _v.copy(t.model.group.position).sub(pos);
        const d = Math.hypot(to.x, to.z);
        if (d > bestD) return;
        if (def.id !== 'tesla') {
          const dir = to.clone().setY(0).normalize();
          if (dir.dot(new THREE.Vector3(fwd.x, 0, fwd.z).normalize()) < 0.35) return;
        }
        best = t;
        bestD = d;
      });
      if (!best) return;
      st.cd[id] = def.cooldown;
      if (id === 'mg') this._fireGun(model, best, def);
      else if (id === 'rocket') this._fireRocket(model, best, def);
      else if (id === 'tesla') this._zap(model, best, def);
    });

    this._stepShots(dt);
  }

  _muzzle(model) {
    const p = model.group.position.clone();
    const q = model.group.quaternion;
    const up = new THREE.Vector3(0, Math.max(0.9, (model.dims ? model.dims.radius : 0.8) * 1.55) + 0.4, 0).applyQuaternion(q);
    return p.add(up);
  }

  _tracer(from, to, color, life) {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.scene.add(line);
    this.shots.push({ obj: line, t: 0, life: life || 0.08, kind: 'tracer' });
  }

  _fireGun(model, target, def) {
    const from = this._muzzle(model);
    const to = target.model.group.position.clone().setY(from.y);
    // a short burst: three tracers, three small hits
    for (let i = 0; i < 3; i++) {
      const jitter = to.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.2));
      this._tracer(from, jitter, 0xffd166, 0.07);
      if (target.entry) this.onHit(target.entry, jitter, 0.14, 'gun');
    }
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    flash.position.copy(from);
    this.scene.add(flash);
    this.shots.push({ obj: flash, t: 0, life: 0.09, kind: 'flash' });
  }

  _fireRocket(model, target, def) {
    const from = this._muzzle(model);
    const mat = new THREE.MeshStandardMaterial({ color: 0xdedede, emissive: 0x552200, roughness: 0.4, metalness: 0.6 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 8), mat);
    body.rotation.x = Math.PI / 2;
    body.position.copy(from);
    this.scene.add(body);
    const to = target.model.group.position.clone().setY(from.y);
    const dir = to.clone().sub(from).normalize();
    this.shots.push({
      obj: body,
      t: 0,
      life: 4,
      kind: 'rocket',
      vel: dir.multiplyScalar(48),
      target,
      entry: target.entry,
    });
  }

  _zap(model, target, def) {
    const from = this._muzzle(model);
    const to = target.model.group.position.clone().setY(1.0);
    // jagged electric arc
    const pts = [];
    const segs = 7;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = from.clone().lerp(to, t);
      if (i > 0 && i < segs) {
        p.x += (Math.random() - 0.5) * 0.9;
        p.y += (Math.random() - 0.5) * 0.9;
        p.z += (Math.random() - 0.5) * 0.9;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x8fe6ff, transparent: true, opacity: 1 }));
    line.frustumCulled = false;
    this.scene.add(line);
    this.shots.push({ obj: line, t: 0, life: 0.16, kind: 'zap' });
    if (target.entry) this.onHit(target.entry, to, 0.42, 'tesla');
  }

  _stepShots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t += dt;
      if (s.kind === 'rocket') {
        s.obj.position.addScaledVector(s.vel, dt);
        const tp = s.target && s.target.model ? s.target.model.group.position : null;
        if (tp) {
          const d = s.obj.position.distanceTo(tp.clone().setY(s.obj.position.y));
          if (d < 2.2) {
            this._boom(s.obj.position.clone(), s.entry);
            this._drop(i);
            continue;
          }
        }
        if (s.t > s.life) {
          this._drop(i);
          continue;
        }
        continue;
      }
      if (s.kind === 'tracer' || s.kind === 'zap') s.obj.material.opacity = Math.max(0, 1 - s.t / s.life);
      if (s.kind === 'flash') s.obj.material.opacity = Math.max(0, 0.9 * (1 - s.t / s.life));
      if (s.t >= s.life) this._drop(i);
    }
  }

  _boom(pos, entry) {
    const fire = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    fire.position.copy(pos);
    this.scene.add(fire);
    this.shots.push({ obj: fire, t: 0, life: 0.35, kind: 'boom' });
    if (entry) this.onHit(entry, pos, 0.9, 'rocket');
  }

  _drop(i) {
    const s = this.shots[i];
    try {
      this.scene.remove(s.obj);
      if (s.obj.geometry) s.obj.geometry.dispose();
      if (s.obj.material) s.obj.material.dispose();
    } catch (e) {}
    this.shots.splice(i, 1);
  }
}
