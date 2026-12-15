// Real vehicle physics with cannon-es: a raycast vehicle per car (engine force,
// steering, brakes, suspension), static arena bodies and dynamic props.
import * as CANNON from 'cannon-es';
import * as THREE from 'three';

const FIXED = 1 / 60;

export class Physics {
  constructor() {
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.defaultContactMaterial.friction = 0.35;
    world.defaultContactMaterial.restitution = 0.12;
    this.world = world;
    this.vehicles = [];
    this.props = [];
    this.acc = 0;
    this.groundMat = new CANNON.Material('ground');
    this.wheelMat = new CANNON.Material('wheel');
    this.bodyMat = new CANNON.Material('body');
    world.addContactMaterial(new CANNON.ContactMaterial(this.groundMat, this.wheelMat, { friction: 1.4, restitution: 0.02 }));
    world.addContactMaterial(new CANNON.ContactMaterial(this.bodyMat, this.bodyMat, { friction: 0.3, restitution: 0.35 }));
    world.addContactMaterial(new CANNON.ContactMaterial(this.groundMat, this.bodyMat, { friction: 0.5, restitution: 0.1 }));

    const ground = new CANNON.Body({ mass: 0, material: this.groundMat });
    ground.addShape(new CANNON.Plane());
    ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(ground);
    this.ground = ground;
  }

  addStaticBox(x, y, z, hx, hy, hz, rotY = 0) {
    const b = new CANNON.Body({ mass: 0, material: this.groundMat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(hx, hy, hz)));
    b.position.set(x, y, z);
    if (rotY) b.quaternion.setFromEuler(0, rotY, 0);
    this.world.addBody(b);
    return b;
  }

  // Static arena colliders are circles in the scene graph; a box is close
  // enough for barriers, barrels, crates, tyre stacks and tower legs.
  addArenaColliders(colliders, half) {
    colliders.forEach((c) => {
      const h = c.r * 0.8;
      this.addStaticBox(c.x, h, c.z, c.r * 0.8, h, c.r * 0.8);
    });
    const w = half;
    const th = 1.2;
    this.addStaticBox(0, 1.8, -w, w + 2, 1.8, th);
    this.addStaticBox(0, 1.8, w, w + 2, 1.8, th);
    this.addStaticBox(-w, 1.8, 0, th, 1.8, w + 2);
    this.addStaticBox(w, 1.8, 0, th, 1.8, w + 2);
  }

  // A barrel or crate that can be knocked around.
  addProp(x, y, z, halfExtents, mass) {
    const b = new CANNON.Body({ mass, material: this.bodyMat, allowSleep: true });
    b.addShape(new CANNON.Box(new CANNON.Vec3(halfExtents[0], halfExtents[1], halfExtents[2])));
    b.position.set(x, y, z);
    b.linearDamping = 0.25;
    b.angularDamping = 0.35;
    b.sleepSpeedLimit = 0.4;
    b.sleepTimeLimit = 1;
    this.world.addBody(b);
    this.props.push(b);
    return b;
  }

  addVehicle(carModel, def) {
    const dims = carModel.dims;
    const halfW = dims.width * 0.42;
    const halfL = dims.length * 0.42;
    const halfH = Math.max(0.4, dims.radius * 1.05);
    const mass = (700 + def.stats.weight * 13) * (def.massMul || 1);

    // The body origin sits at ground level so the three.js model (whose origin
    // is the ground contact) maps onto it one to one.
    const shapeY = halfH * 0.82 + dims.radius * 0.12;
    const chassis = new CANNON.Body({ mass, material: this.bodyMat });
    chassis.addShape(new CANNON.Box(new CANNON.Vec3(halfW, halfH, halfL)), new CANNON.Vec3(0, shapeY, 0));
    chassis.position.set(carModel.group.position.x, 0.05, carModel.group.position.z);
    chassis.allowSleep = false;
    chassis.angularDamping = 0.25;
    this.world.addBody(chassis);

    const vehicle = new CANNON.RaycastVehicle({
      chassisBody: chassis,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheels = def.wheels;
    wheels.forEach((w) => {
      [-1, 1].forEach((side) => {
        vehicle.addWheel({
          radius: w.radius,
          directionLocal: new CANNON.Vec3(0, -1, 0),
          axleLocal: new CANNON.Vec3(1, 0, 0),
          suspensionStiffness: 42,
          suspensionRestLength: w.radius * 0.55,
          frictionSlip: 3.4 * (def.tyreGrip || 1),
          dampingRelaxation: 2.4,
          dampingCompression: 4.5,
          maxSuspensionForce: 120000,
          rollInfluence: 0.09,
          chassisConnectionPointLocal: new CANNON.Vec3(side * w.x, shapeY, w.z),
          maxSuspensionTravel: w.radius * 0.7,
          customSlidingRotationalSpeed: -30,
          useCustomSlidingRotationalSpeed: true,
        });
      });
    });
    vehicle.addToWorld(this.world);

    const v = {
      carModel,
      def,
      chassis,
      vehicle,
      mass,
      maxForce: mass * 9.8 * (1.25 + def.stats.accel / 150),
      brakeForce: mass * 9.8 * 1.1,
      wheelCount: vehicle.wheelInfos.length,
      engine: 0,
      steer: 0,
      brake: 0,
    };
    // front wheels steer: first pair of each spec marked front
    v.frontIdx = [];
    v.rearIdx = [];
    let i = 0;
    wheels.forEach((w) => {
      [-1, 1].forEach(() => {
        (w.front ? v.frontIdx : v.rearIdx).push(i++);
      });
    });
    this.vehicles.push(v);
    return v;
  }

  setInput(v, throttle, brake, steer, handbrake, boost) {
    // engine force fades out at the car's top speed so every car has its own cap
    // boost (nitro) raises both the push and the cap while it is held
    const boostMul = boost ? 1 + 0.85 * boost : 1;
    const cap = v.def.maxSpeed * (boost ? 1 + 0.35 * boost : 1);
    const fwd = this.forwardSpeed(v);
    let force = 0;
    let braking = brake;
    if (throttle > 0) {
      const fade = Math.abs(fwd) > cap * 0.98 ? 0 : 1;
      force = throttle * v.maxForce * boostMul * fade;
    } else if (brake > 0 && !handbrake) {
      // still rolling forward: the brake pedal slows the car;
      // once it has stopped, the same pedal drives it backwards
      if (fwd > 0.7) {
        braking = brake;
      } else {
        const revCap = cap * 0.34;
        braking = 0;
        force = fwd < -revCap ? 0 : -brake * v.maxForce * 0.62;
      }
    }
    v.rearIdx.forEach((i) => v.vehicle.applyEngineForce(-force, i));
    const b = braking * v.brakeForce + (handbrake ? v.brakeForce * 0.9 : 0);
    v.vehicle.setBrake(b, 0);
    for (let i = 0; i < v.wheelCount; i++) v.vehicle.setBrake(b, i);
    const maxSteer = 0.55;
    v.frontIdx.forEach((i) => v.vehicle.setSteeringValue(steer * maxSteer, i));
  }

  step(dt) {
    this.world.step(FIXED, Math.min(dt, 0.05), 4);
  }

  // copy chassis + wheel transforms onto the three.js model
  sync(v) {
    const m = v.carModel;
    const p = v.chassis.position;
    const q = v.chassis.quaternion;
    m.group.position.set(p.x, p.y, p.z);
    m.group.quaternion.set(q.x, q.y, q.z, q.w);
    // wheel world transforms are relative to the body origin already
    const invQ = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
    for (let i = 0; i < v.wheelCount; i++) {
      v.vehicle.updateWheelTransform(i);
      const t = v.vehicle.wheelInfos[i].worldTransform;
      const wheel = m.wheels[i];
      if (!wheel) continue;
      const wp = new THREE.Vector3(t.position.x, t.position.y, t.position.z).sub(new THREE.Vector3(p.x, p.y, p.z)).applyQuaternion(invQ);
      const wq = invQ.clone().multiply(new THREE.Quaternion(t.quaternion.x, t.quaternion.y, t.quaternion.z, t.quaternion.w));
      wheel.steer.position.copy(wp);
      wheel.steer.quaternion.copy(wq);
    }
  }

  syncProps(meshes) {
    // meshes[i] follows props[i]
    for (let i = 0; i < meshes.length && i < this.props.length; i++) {
      const b = this.props[i];
      const o = meshes[i];
      o.position.set(b.position.x, b.position.y, b.position.z);
      o.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
  }

  removeVehicle(v) {
    v.vehicle.removeFromWorld(this.world);
    this.world.removeBody(v.chassis);
    const i = this.vehicles.indexOf(v);
    if (i >= 0) this.vehicles.splice(i, 1);
  }

  speedOf(v) {
    const vel = v.chassis.velocity;
    return Math.sqrt(vel.x * vel.x + vel.z * vel.z);
  }

  // signed speed along the car's own nose (+ = driving forwards)
  forwardSpeed(v) {
    const vel = v.chassis.velocity;
    const f = forwardVector(v);
    return vel.x * f.x + vel.z * f.z;
  }
}

export function forwardVector(v) {
  const q = v.chassis.quaternion;
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  return f;
}
