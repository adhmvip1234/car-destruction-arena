// The arena: damaged concrete floor, concrete perimeter walls, steel barriers,
// tyre stacks, explosive barrels, breakable crates, watchtowers, floodlights,
// drifting dust and fire smoke. Also owns the sky and the cinematic lighting.
import * as THREE from 'three';
import { rng, floorTexture, concreteWallTexture, metalTexture, hazardTexture, woodTexture, rubberTexture, dustSprite, smokeSprite } from './textures.js';
import { mapOf } from './maps.js';

export const ARENA = { half: 62, wallHeight: 3.4 };

export function buildArena(scene, q, renderer, mapId) {
  const M = mapOf(mapId);
  const group = new THREE.Group();
  scene.add(group);
  const rand = rng(90210);
  const colliders = [];
  const tex = q.texSize;

  // ---------- sky ----------
  const skyGeo = new THREE.SphereGeometry(600, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(M.sky.top) },
      mid: { value: new THREE.Color(M.sky.mid) },
      bot: { value: new THREE.Color(M.sky.bot) },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader:
      'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP;' +
      'void main(){ float h = normalize(vP).y;' +
      'vec3 c = mix(bot, mid, smoothstep(-0.05, 0.22, h));' +
      'c = mix(c, top, smoothstep(0.18, 0.75, h));' +
      'gl_FragColor = vec4(c, 1.0); }',
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(M.hemi[0], M.hemi[1], M.hemi[2]);
  group.add(hemi);

  const sun = new THREE.DirectionalLight(M.sun[0], M.sun[1]);
  sun.position.set(-70, 60, 55);
  sun.castShadow = !!q.shadows;
  if (q.shadows) {
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    const s = 78;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
  }
  group.add(sun);
  group.add(sun.target);

  const fill = new THREE.DirectionalLight(M.fill[0], M.fill[1]);
  fill.position.set(60, 30, -60);
  group.add(fill);

  scene.fog = new THREE.FogExp2(M.fog, q.fogDensity * M.fogMul);

  // ---------- floor ----------
  const floorTex = floorTexture(tex);
  floorTex.repeat.set(20, 20);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.05, color: M.floor });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = !!q.shadows;
  group.add(floor);

  // painted centre ring + markings
  const paintMat = new THREE.MeshStandardMaterial({ color: M.paint, roughness: 0.85, metalness: 0.0 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(12.4, 13.4, 64), paintMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  group.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(5.6, 6.1, 48), paintMat);
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.y = 0.02;
  group.add(ring2);
  const lineGeo = new THREE.PlaneGeometry(0.5, 22);
  lineGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(lineGeo, paintMat);
    l.rotation.y = (i * Math.PI) / 2;
    l.position.set(0, 0.02, 0);
    group.add(l);
  }
  // zone paint: 4 quadrants tinted differently
  const zoneCols = M.zone;
  const zoneGeo = new THREE.PlaneGeometry(30, 30);
  for (let i = 0; i < 4; i++) {
    const z = new THREE.Mesh(zoneGeo, new THREE.MeshStandardMaterial({ color: zoneCols[i], transparent: true, opacity: 0.16, roughness: 0.9 }));
    z.rotation.x = -Math.PI / 2;
    z.position.set(i % 2 === 0 ? -38 : 38, 0.015, i < 2 ? -38 : 38);
    group.add(z);
  }

  // ---------- perimeter walls ----------
  const wallTex = concreteWallTexture(tex);
  wallTex.repeat.set(2, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95, metalness: 0.03, color: M.wall });
  const steelMat = new THREE.MeshStandardMaterial({ map: metalTexture(tex), color: M.steel, roughness: 0.55, metalness: 0.5 });

  const panelW = 6.2;
  const panels = [];
  const half = ARENA.half;
  const perSide = Math.round((half * 2) / panelW);
  const panelGeo = new THREE.BoxGeometry(panelW, ARENA.wallHeight, 0.7);
  const panelCount = perSide * 4;
  const panelMesh = new THREE.InstancedMesh(panelGeo, wallMat, panelCount);
  panelMesh.castShadow = !!q.shadows;
  panelMesh.receiveShadow = !!q.shadows;
  const m4 = new THREE.Matrix4();
  const q4 = new THREE.Quaternion();
  const v3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  let idx = 0;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < perSide; i++) {
      const t = -half + panelW / 2 + i * panelW;
      const h = ARENA.wallHeight * (0.82 + rand() * 0.3);
      if (side === 0) v3.set(t, h / 2, -half);
      else if (side === 1) v3.set(t, h / 2, half);
      else if (side === 2) v3.set(-half, h / 2, t);
      else v3.set(half, h / 2, t);
      q4.setFromEuler(new THREE.Euler(0, side < 2 ? 0 : Math.PI / 2, 0));
      s3.set(1, h / ARENA.wallHeight, 1);
      m4.compose(v3, q4, s3);
      panelMesh.setMatrixAt(idx++, m4);
    }
  }
  panelMesh.count = idx;
  group.add(panelMesh);
  panels.push(panelMesh);

  // steel posts along the walls
  const postGeo = new THREE.BoxGeometry(0.3, ARENA.wallHeight + 0.7, 0.3);
  const postMesh = new THREE.InstancedMesh(postGeo, steelMat, perSide * 4 + 8);
  let pIdx = 0;
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= perSide; i++) {
      const t = -half + i * panelW;
      if (side === 0) v3.set(t, (ARENA.wallHeight + 0.7) / 2, -half - 0.35);
      else if (side === 1) v3.set(t, (ARENA.wallHeight + 0.7) / 2, half + 0.35);
      else if (side === 2) v3.set(-half - 0.35, (ARENA.wallHeight + 0.7) / 2, t);
      else v3.set(half + 0.35, (ARENA.wallHeight + 0.7) / 2, t);
      m4.compose(v3, q4.identity(), s3.set(1, 1, 1));
      postMesh.setMatrixAt(pIdx++, m4);
    }
  }
  postMesh.count = pIdx;
  postMesh.castShadow = !!q.shadows;
  group.add(postMesh);

  // ---------- watchtowers ----------
  const towerMat = new THREE.MeshStandardMaterial({ map: metalTexture(tex), color: 0x8a8f96, roughness: 0.66, metalness: 0.4 });
  const towerSpots = [
    [-half + 7, -half + 7],
    [half - 7, -half + 7],
    [-half + 7, half - 7],
    [half - 7, half - 7],
  ];
  const spotLights = [];
  towerSpots.forEach(([tx, tz], ti) => {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);
    const legGeo = new THREE.BoxGeometry(0.28, 8.6, 0.28);
    [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, towerMat);
      leg.position.set(lx, 4.3, lz);
      leg.castShadow = !!q.shadows;
      tower.add(leg);
    });
    const platform = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.28, 4.0), towerMat);
    platform.position.y = 8.6;
    platform.castShadow = !!q.shadows;
    tower.add(platform);
    const railGeo = new THREE.BoxGeometry(4.0, 0.09, 0.09);
    [[0, 1.95], [0, -1.95]].forEach(([rx, rz]) => {
      const rail = new THREE.Mesh(railGeo, towerMat);
      rail.position.set(rx, 9.5, rz);
      tower.add(rail);
      const rail2 = rail.clone();
      rail2.rotation.y = Math.PI / 2;
      rail2.position.set(rz, 9.5, rx);
      tower.add(rail2);
    });
    [[-1.95, -1.95], [1.95, -1.95], [-1.95, 1.95], [1.95, 1.95]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), towerMat);
      post.position.set(px, 9.15, pz);
      tower.add(post);
    });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 4.6), towerMat);
    roof.position.y = 10.5;
    roof.castShadow = !!q.shadows;
    tower.add(roof);
    [[-1.9, 0], [1.9, 0], [0, -1.9], [0, 1.9]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.12), towerMat);
      p.position.set(px, 9.55, pz);
      tower.add(p);
    });
    // ladder
    for (let r = 0; r < 11; r++) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), steelMat);
      rung.position.set(0, 0.8 + r * 0.75, 1.95);
      tower.add(rung);
    }
    // floodlight heads
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd98a, emissiveIntensity: 2.2, roughness: 0.4 });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.3), lampMat);
    lamp.position.set(0, 10.0, 2.2);
    lamp.rotation.x = 0.5;
    tower.add(lamp);
    if (q.spotlights > 0 && ti < q.spotlights) {
      const sp = new THREE.SpotLight(0xffe0b0, 60, 60, 0.62, 0.5, 1.4);
      sp.position.set(0, 10, 2.2);
      sp.target.position.set(-tx * 0.6, 0, -tz * 0.6);
      tower.add(sp);
      tower.add(sp.target);
      spotLights.push(sp);
    }
    group.add(tower);
    colliders.push({ x: tx, z: tz, r: 2.6 });
  });

  // ---------- floodlight masts at the mid edges ----------
  const mastPositions = [[0, -half - 2], [0, half + 2], [-half - 2, 0], [half + 2, 0]];
  mastPositions.forEach(([mx, mz]) => {
    const mast = new THREE.Group();
    mast.position.set(mx, 0, mz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 16, 8), towerMat);
    pole.position.y = 8;
    mast.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.0, 0.4), towerMat);
    head.position.y = 16.2;
    mast.add(head);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xffe8b0, emissiveIntensity: 2.6, roughness: 0.4 });
    for (let i = 0; i < 4; i++) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.16), lampMat);
      lamp.position.set(-1.1 + i * 0.73, 16.2, mx === 0 ? (mz > 0 ? -0.3 : 0.3) : mz > 0 ? -0.3 : 0.3);
      mast.add(lamp);
    }
    group.add(mast);
  });

  // ---------- steel barriers inside the arena ----------
  const barrierTex = metalTexture(tex);
  const barrierMat = new THREE.MeshStandardMaterial({ map: barrierTex, color: 0xc2c7cf, roughness: 0.62, metalness: 0.35 });
  const hazardTex = hazardTexture(tex);
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.7, metalness: 0.2 });

  const barrierSlots = [];
  const bCount = Math.max(4, Math.round(q.barriers * M.props.barriers));
  for (let i = 0; i < bCount; i++) {
    const a = (i / bCount) * Math.PI * 2;
    const rad = 26 + (i % 3) * 9;
    barrierSlots.push({ x: Math.cos(a) * rad, z: Math.sin(a) * rad, rot: a + Math.PI / 2 });
  }
  const bGeo = new THREE.BoxGeometry(3.6, 1.05, 0.5);
  const bMesh = new THREE.InstancedMesh(bGeo, barrierMat, barrierSlots.length);
  bMesh.castShadow = !!q.shadows;
  bMesh.receiveShadow = !!q.shadows;
  barrierSlots.forEach((s, i) => {
    q4.setFromEuler(new THREE.Euler(0, s.rot, 0));
    m4.compose(v3.set(s.x, 0.52, s.z), q4, s3.set(1, 1, 1));
    bMesh.setMatrixAt(i, m4);
    colliders.push({ x: s.x, z: s.z, r: 1.9 });
  });
  group.add(bMesh);
  // hazard stripes on some barriers
  const stripeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(3.62, 0.22, 0.52), hazardMat, Math.ceil(barrierSlots.length / 3));
  let sIdx = 0;
  barrierSlots.forEach((s, i) => {
    if (i % 3 !== 0) return;
    q4.setFromEuler(new THREE.Euler(0, s.rot, 0));
    m4.compose(v3.set(s.x, 0.95, s.z), q4, s3.set(1, 1, 1));
    stripeMesh.setMatrixAt(sIdx++, m4);
  });
  stripeMesh.count = sIdx;
  group.add(stripeMesh);

  // ---------- tyres ----------
  const rubberTex = rubberTexture(Math.min(tex, 256));
  const tyreMat = new THREE.MeshStandardMaterial({ map: rubberTex, color: 0x2a2b2f, roughness: 0.95, metalness: 0.05 });
  const tyreGeo = new THREE.TorusGeometry(0.52, 0.22, 8, 16);
  const tyreCount = Math.max(6, Math.round(q.tyres * M.props.tyres));
  const tyreMesh = new THREE.InstancedMesh(tyreGeo, tyreMat, tyreCount);
  tyreMesh.castShadow = !!q.shadows;
  for (let i = 0; i < tyreCount; i++) {
    const cluster = i % 6;
    const cx = [-34, 30, -18, 40, -44, 12][cluster];
    const cz = [30, -34, -40, 22, -8, 46][cluster];
    const stack = i % 5;
    const x = cx + (rand() - 0.5) * 6;
    const z = cz + (rand() - 0.5) * 6;
    const y = stack < 3 ? 0.22 + stack * 0.34 : 0.22;
    q4.setFromEuler(new THREE.Euler(stack < 3 ? Math.PI / 2 : rand() * 0.2, rand() * Math.PI, stack < 3 ? 0 : Math.PI / 2));
    m4.compose(v3.set(x, y, z), q4, s3.set(1, 1, 1));
    tyreMesh.setMatrixAt(i, m4);
    if (stack === 0) colliders.push({ x, z, r: 1.1 });
  }
  group.add(tyreMesh);

  // ---------- explosive barrels ----------
  const barrelBodyMat = new THREE.MeshStandardMaterial({ color: 0xb3241d, roughness: 0.55, metalness: 0.55 });
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 14, 1);
  const barrelCount = Math.max(4, Math.round(q.barrels * M.props.barrels));
  const barrelMesh = new THREE.InstancedMesh(barrelGeo, barrelBodyMat, barrelCount);
  barrelMesh.castShadow = !!q.shadows;
  const bandGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.16, 14, 1);
  const bandMesh = new THREE.InstancedMesh(bandGeo, hazardMat, barrelCount * 2);
  const barrelSpots = [];
  for (let i = 0; i < barrelCount; i++) {
    const cluster = i % 4;
    const cx = [-40, 36, 24, -30][cluster];
    const cz = [-30, 34, -38, 40][cluster];
    const x = cx + (rand() - 0.5) * 5;
    const z = cz + (rand() - 0.5) * 5;
    barrelSpots.push({ x, z });
    q4.setFromEuler(new THREE.Euler(0, rand() * Math.PI, 0));
    m4.compose(v3.set(x, 0.53, z), q4, s3.set(1, 1, 1));
    barrelMesh.setMatrixAt(i, m4);
    m4.compose(v3.set(x, 0.75, z), q4, s3.set(1, 1, 1));
    bandMesh.setMatrixAt(i * 2, m4);
    m4.compose(v3.set(x, 0.3, z), q4, s3.set(1, 1, 1));
    bandMesh.setMatrixAt(i * 2 + 1, m4);
    colliders.push({ x, z, r: 0.75 });
  }
  bandMesh.count = barrelCount * 2;
  group.add(barrelMesh, bandMesh);

  // ---------- crates ----------
  const woodTex = woodTexture(tex);
  const crateMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, metalness: 0.02 });
  const crateGeo = new THREE.BoxGeometry(1.25, 1.25, 1.25);
  const crateCount = Math.max(3, Math.round(q.crates * M.props.crates));
  const crateMesh = new THREE.InstancedMesh(crateGeo, crateMat, crateCount);
  crateMesh.castShadow = !!q.shadows;
  crateMesh.receiveShadow = !!q.shadows;
  const crateSpots = [
    { x: 44, z: -12 },
    { x: -12, z: -46 },
    { x: -46, z: 10 },
  ];
  for (let i = 0; i < crateCount; i++) {
    const spot = crateSpots[i % 3];
    const layer = Math.floor(i / 3) % 3;
    const x = spot.x + ((i % 3) - 1) * 1.35 + (rand() - 0.5) * 0.2;
    const z = spot.z + (Math.floor(i / 9) - 0.5) * 1.4;
    q4.setFromEuler(new THREE.Euler(0, rand() * 0.3, 0));
    m4.compose(v3.set(x, 0.63 + layer * 1.26, z), q4, s3.set(1, 1, 1));
    crateMesh.setMatrixAt(i, m4);
    if (layer === 0) colliders.push({ x, z, r: 1.0 });
  }
  group.add(crateMesh);

  // ---------- burning barrels + smoke ----------
  const fires = [];
  const smokeTex = smokeSprite(128);
  const dustTex = dustSprite(128);
  const fireMat = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  [barrelSpots[0], barrelSpots[1]].forEach((s, i) => {
    if (!s) return;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.6, 8), fireMat);
    flame.position.set(s.x, 1.6, s.z);
    group.add(flame);
    const glow = new THREE.PointLight(0xff7a20, 6, 16, 2);
    glow.position.set(s.x, 1.4, s.z);
    if (q.level !== 'low') group.add(glow);
    // smoke column
    const count = 34 * Math.max(1, q.smoke);
    const pos = new Float32Array(count * 3);
    const seed = [];
    for (let k = 0; k < count; k++) {
      const life = k / count;
      pos[k * 3] = s.x + (rand() - 0.5) * 0.6;
      pos[k * 3 + 1] = 1.6 + life * 9;
      pos[k * 3 + 2] = s.z + (rand() - 0.5) * 0.6;
      seed.push({ t: life, ox: (rand() - 0.5) * 0.4, oz: (rand() - 0.5) * 0.4, sp: 0.6 + rand() * 0.5 });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: smokeTex, size: 4.2, transparent: true, opacity: 0.5, depthWrite: false, color: 0x6b6560 });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    group.add(pts);
    fires.push({ flame, pts, seed, base: s, glow });
  });

  // ---------- dust haze ----------
  let dust = null;
  if (q.dust > 0) {
    const count = q.dust;
    const pos = new Float32Array(count * 3);
    const drift = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * 130;
      pos[i * 3 + 1] = rand() * 6 + 0.3;
      pos[i * 3 + 2] = (rand() - 0.5) * 130;
      drift.push(0.4 + rand() * 1.2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: dustTex, size: 1.5, transparent: true, opacity: 0.32, depthWrite: false, color: M.dust });
    dust = new THREE.Points(g, m);
    dust.frustumCulled = false;
    dust.userData = { drift };
    group.add(dust);
  }

  // ---------- map-specific structures ----------
  const extraMats = {
    container: new THREE.MeshStandardMaterial({ map: metalTexture(tex), roughness: 0.6, metalness: 0.5 }),
    pillar: new THREE.MeshStandardMaterial({ map: concreteWallTexture(tex), color: 0xb6b3a8, roughness: 0.95, metalness: 0.02 }),
    tier: new THREE.MeshStandardMaterial({ map: concreteWallTexture(tex), color: 0xd8d2c2, roughness: 0.92, metalness: 0.02 }),
  };
  if (M.extra === 'containers') {
    // stacked shipping containers in two rows - tight corridors, no long straights
    const cols = [0x2f5f8a, 0x9a3b2e, 0x2f6b45, 0x8a6a2a, 0x5c4a7a];
    const geo = new THREE.BoxGeometry(6.1, 2.6, 2.45);
    const count = 12;
    const mesh = new THREE.InstancedMesh(geo, extraMats.container, count);
    mesh.castShadow = !!q.shadows;
    mesh.receiveShadow = !!q.shadows;
    const cc = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const row = i < 6 ? -1 : 1;
      const k = i % 6;
      const x = -34 + k * 13.6 + (rand() - 0.5) * 1.2;
      const z = row * (33 + rand() * 4);
      const yaw = (row < 0 ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.12;
      const stacked = k % 3 === 0 ? 1 : 0;
      q4.setFromEuler(new THREE.Euler(0, yaw, 0));
      m4.compose(v3.set(x, 1.3 + stacked * 2.6, z), q4, s3.set(1, 1, 1));
      mesh.setMatrixAt(i, m4);
      cc.setHex(cols[i % cols.length]);
      mesh.setColorAt(i, cc);
      colliders.push({ x, z, r: 3.0 });
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  } else if (M.extra === 'pillars') {
    // a grid of concrete columns you can weave between
    const geo = new THREE.CylinderGeometry(0.85, 0.95, 6.4, 12, 1);
    const spots = [];
    [-30, 0, 30].forEach((px) => {
      [-30, 0, 30].forEach((pz) => {
        if (px !== 0 || pz !== 0) spots.push({ x: px, z: pz });
      });
    });
    const mesh = new THREE.InstancedMesh(geo, extraMats.pillar, spots.length);
    mesh.castShadow = !!q.shadows;
    mesh.receiveShadow = !!q.shadows;
    spots.forEach((s, i) => {
      q4.setFromEuler(new THREE.Euler(0, rand() * 0.4, 0));
      m4.compose(v3.set(s.x, 3.2, s.z), q4, s3.set(1, 1, 1));
      mesh.setMatrixAt(i, m4);
      colliders.push({ x: s.x, z: s.z, r: 1.15 });
    });
    group.add(mesh);
  } else if (M.extra === 'stands') {
    // three stepped rings of seating hugging the wall
    const tiers = 3;
    const segs = 28;
    const geo = new THREE.BoxGeometry(13.2, 1, 2.6);
    const mesh = new THREE.InstancedMesh(geo, extraMats.tier, tiers * segs);
    mesh.castShadow = !!q.shadows;
    mesh.receiveShadow = !!q.shadows;
    let n = 0;
    for (let t = 0; t < tiers; t++) {
      const rad = 55.5 - t * 2.4;
      const h = 1.1 + t * 1.5;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        q4.setFromEuler(new THREE.Euler(0, -a, 0));
        m4.compose(v3.set(Math.cos(a) * rad, h / 2, Math.sin(a) * rad), q4, s3.set(1, h, 1));
        mesh.setMatrixAt(n++, m4);
      }
    }
    mesh.count = n;
    group.add(mesh);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      colliders.push({ x: Math.cos(a) * 56, z: Math.sin(a) * 56, r: 3.2 });
    }
  } else if (M.extra === 'maze') {
    // a ring of barriers forcing close-quarters fights
    const geo = new THREE.BoxGeometry(3.6, 1.05, 0.5);
    const count = 14;
    const mesh = new THREE.InstancedMesh(geo, barrierMat, count);
    mesh.castShadow = !!q.shadows;
    mesh.receiveShadow = !!q.shadows;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.22;
      const rad = i % 2 ? 17 : 33;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      q4.setFromEuler(new THREE.Euler(0, a + Math.PI / 2, 0));
      m4.compose(v3.set(x, 0.52, z), q4, s3.set(1, 1, 1));
      mesh.setMatrixAt(i, m4);
      colliders.push({ x, z, r: 1.9 });
    }
    group.add(mesh);
  }

  const clock = { t: 0 };
  function update(dt) {
    clock.t += dt;
    fires.forEach((f, i) => {
      const flick = 0.75 + Math.sin(clock.t * 9 + i) * 0.12 + Math.sin(clock.t * 21 + i * 2) * 0.08;
      f.flame.scale.set(flick, 0.9 + flick * 0.35, flick);
      f.flame.rotation.y += dt * 1.2;
      if (f.glow) f.glow.intensity = 5 + flick * 2.5;
      const p = f.pts.geometry.attributes.position;
      for (let k = 0; k < f.seed.length; k++) {
        const s = f.seed[k];
        s.t += dt * 0.08 * s.sp;
        if (s.t > 1) s.t -= 1;
        p.setY(k, 1.6 + s.t * 9);
        p.setX(k, f.base.x + s.ox * (1 + s.t * 5) + Math.sin(clock.t * 0.6 + k) * 0.5);
        p.setZ(k, f.base.z + s.oz * (1 + s.t * 5));
      }
      p.needsUpdate = true;
      f.pts.material.opacity = 0.45;
    });
    if (dust) {
      const p = dust.geometry.attributes.position;
      const drift = dust.userData.drift;
      for (let i = 0; i < drift.length; i++) {
        let x = p.getX(i) + dt * drift[i];
        if (x > 65) x -= 130;
        p.setX(i, x);
      }
      p.needsUpdate = true;
    }
    sky.position.set(0, 0, 0);
  }

  return { group, update, colliders, sun, hemi, spotLights, fires, ARENA, map: M };
}
