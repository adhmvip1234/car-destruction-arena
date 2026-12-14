// Bot drivers: each one owns a car model, a physics vehicle and a damage entry,
// picks the nearest live rival, chases it, rams it, and backs off when wrecked.
import * as THREE from 'three';

const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class Bots {
  constructor(physics, damage) {
    this.physics = physics;
    this.damage = damage;
    this.bots = [];
    this.blindSpots = [];
  }

  setBlindSpots(spots) {
    this.blindSpots = spots;
  }

  spawn(model, entry, startPos, yaw) {
    model.group.position.copy(startPos);
    model.group.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
    const veh = this.physics.addVehicle(model, model.def);
    veh.chassis.position.set(startPos.x, 0.15, startPos.z);
    veh.chassis.quaternion.setFromEuler(0, yaw, 0);
    const bot = {
      model,
      entry,
      veh,
      yaw,
      stuck: 0,
      reverse: 0,
      dead: false,
      aggro: 0.75 + Math.random() * 0.5,
    };
    this.bots.push(bot);
    return bot;
  }

  clear() {
    this.bots.forEach((b) => {
      this.physics.removeVehicle(b.veh);
    });
    this.bots = [];
    this.blindSpots = [];
  }

  setBlindSpots(spots) {
    this.blindSpots = spots;
  }

  // targets: [{ pos: Vector3, dead: bool }]
  update(dt, targets) {
    const live = targets.filter((t) => !t.dead);
    this.bots.forEach((b) => {
      if (b.dead) {
        this.physics.setInput(b.veh, 0, 0, 0, true);
        return;
      }
      const p = b.veh.chassis.position;
      let best = null;
      let bestD = Infinity;
      live.forEach((t) => {
        if (t.veh === b.veh) return;
        const dx = t.pos.x - p.x;
        const dz = t.pos.z - p.z;
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      });

      const speed = this.physics.speedOf(b.veh);
      if (!best) {
        this.physics.setInput(b.veh, 0, 0.6, 0, false);
        return;
      }
      _to.set(best.pos.x - p.x, 0, best.pos.z - p.z);
      const dist = _to.length();

      // where am I pointing?
      const q = b.veh.chassis.quaternion;
      _fwd.set(0, 0, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
      const cur = Math.atan2(_fwd.x, _fwd.z);
      const want = Math.atan2(_to.x, _to.z);
      let diff = wrapAngle(want - cur);

      let throttle = 1;
      let brake = 0;
      let steer = Math.max(-1, Math.min(1, diff * 1.9));

      // slow down into a tight turn, keep full power when lined up to ram
      if (Math.abs(diff) > 1.1) {
        throttle = 0.45;
      } else if (Math.abs(diff) > 0.6) {
        throttle = 0.75;
      }
      if (dist < 5 && Math.abs(diff) > 0.8) {
        throttle = 0.3;
        brake = 0.4;
      }

      // stuck against something: back off with opposite steering
      if (speed < 0.7 && b.reverse <= 0) b.stuck += dt;
      else b.stuck = Math.max(0, b.stuck - dt * 0.6);
      if (b.stuck > 1.1) {
        b.reverse = 0.9;
        b.stuck = 0;
      }
      if (b.reverse > 0) {
        b.reverse -= dt;
        throttle = 0;
        brake = 0;
        this.physics.setInput(b.veh, 0, 0.9, -steer, false);
        return;
      }

      // smoke in the eyes: wobble and slow down inside a cloud
      for (let i = 0; i < this.blindSpots.length; i++) {
        const c = this.blindSpots[i];
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        if (dx * dx + dz * dz < c.r * c.r) {
          steer = Math.max(-1, Math.min(1, steer + (Math.random() - 0.5) * 0.9));
          throttle *= 0.55;
          break;
        }
      }

      // low health: keep avoiding head-on suicide runs
      if (b.entry && b.entry.health < 35 && dist < 9) {
        throttle = 0.6;
        steer = -steer;
      }

      this.physics.setInput(b.veh, throttle * b.aggro, brake, steer, false);
    });
  }

  syncAll() {
    this.bots.forEach((b) => {
      this.physics.sync(b.veh);
      const q = b.veh.chassis.quaternion;
      _fwd.set(0, 0, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
      b.yaw = Math.atan2(_fwd.x, _fwd.z);
    });
  }
}
