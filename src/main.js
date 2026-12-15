// Car Destruction Arena — stage 1: the arena and the seven cars.
import * as THREE from 'three';
import { QualityManager, PRESETS } from './quality.js';
import { buildArena, ARENA } from './arena.js';
import { CARS, buildCar, setCarColor } from './cars.js';
import { AudioEngine } from './audio.js';
import { skidTexture, dustSprite, splatTexture, smokeSprite } from './textures.js';
import { Physics } from './physics.js';
import { DamageSystem } from './damage.js';
import { Bots } from './bots.js';
import { Garage, UPGRADES, COLORS } from './garage.js';
import { MAPS, mapOf } from './maps.js';
import { LanLink } from './lan.js';
import { MOUNTS, mountById, applyMounts, WeaponSystem } from './mounts.js';
import { applyArt } from './art.js';

const $ = (id) => document.getElementById(id);
const VERSION = '1.0.0';

const S = {
  renderer: null,
  scene: null,
  camera: null,
  quality: null,
  arena: null,
  models: [],
  player: null,
  mode: 'loading',
  selected: 0,
  audio: new AudioEngine(),
  camMode: 'chase',
  clock: null,
  fps: 60,
  hudT: 0,
  keys: Object.create(null),
  touch: { gas: 0, brake: 0, left: 0, right: 0, nitro: 0, hand: 0 },
  nitro: { charge: 1, on: false },
  skid: null,
  skidIdx: 0,
  dust: null,
  dustData: null,
  dustIdx: 0,
  shake: 0,
  orbit: 0.6,
  minimapBg: null,
  minimapScale: 1,
  paused: false,
  gameMode: 'derby',
  weapons: { paintCd: 0, smokeCd: 0, clouds: [], splatTex: null, smokeTex: null },
  battle: null,
  slowT: 0,
};

function progress(pct, msg) {
  const bar = $('loaderBar');
  if (bar) bar.style.width = pct + '%';
  if (msg) $('loaderText').textContent = msg;
  return new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
}

// ---------------------------------------------------------------- boot
async function boot() {
  // the AI key art loads in parallel with the 3D boot
  applyArt().then((a) => {
    S.art = a;
  }).catch(() => {});
  const canvas = $('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  S.renderer = renderer;

  S.quality = new QualityManager();
  S.quality.onChange((level) => applyQuality(level));

  await progress(6, 'بنجهز المحرك ثلاثي الأبعاد…');

  const scene = new THREE.Scene();
  S.scene = scene;
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.4, 900);
  camera.position.set(0, 18, 44);
  camera.lookAt(0, 2, 0);
  S.camera = camera;
  S.clock = new THREE.Clock();

  scene.environment = makeEnv(renderer);
  scene.environmentIntensity = 0.85;
  renderer.toneMappingExposure = 1.15;

  const preset = S.quality.preset;
  await progress(14, 'بنصب الساحة والحواجز…');
  const mapId = savedMap();
  S.mapId = mapId;
  S.arena = buildArena(scene, Object.assign({ level: S.quality.level }, preset), renderer, mapId);

  await progress(30, 'بنبني السيارات السبع…');
  for (let i = 0; i < CARS.length; i++) {
    const def = CARS[i];
    const car = buildCar(def, preset, preset.shadows);
    car.group.position.set(-19.2 + i * 6.4, 0, 20);
    car.group.rotation.y = 0;
    car.home = { pos: car.group.position.clone(), yaw: car.group.rotation.y };
    scene.add(car.group);
    S.models.push(car);
    await progress(30 + ((i + 1) / CARS.length) * 48, 'بنبني: ' + def.name + ' — ' + def.en);
  }

  await progress(80, 'بنظبط الفيزياء…');
  S.physics = new Physics();
  S.physics.addArenaColliders(S.arena.colliders, ARENA.half);
  S.models.forEach((car) => addParkedBody(car));
  S.damage = new DamageSystem(scene);
  S.models.forEach((car) => {
    car.dmg = S.damage.register(car);
  });
  S.garage = new Garage();
  S.models.forEach((m) => {
    const c = S.garage.car(m.def.id);
    if (c.color != null) setCarColor(m, c.color);
  });
  S.bots = new Bots(S.physics, S.damage);
  S.bodyMap = new Map();
  await progress(84, 'بنظبط الإضاءة والظلال…');
  initSkid();
  initDust();
  initWeapons();
  buildMinimapBg();

  await progress(92, 'بنجهز لوحة التحكم…');
  bindUI();
  buildMapRow();
  S.mounts = new WeaponSystem({
    scene,
    onHit: (entry, point, strength) => {
      if (entry) carHit(entry, point, strength);
    },
  });
  S.lan = new LanLink({
    onMatchStart: (role, info) => lanStart(role, info),
    onPeer: (m) => lanPeerMessage(m),
    onEnd: () => {},
  });
  applyQuality(S.quality.level);
  $('verNum').textContent = VERSION;

  await progress(100, 'جاهز — اضغط ابدأ');
  $('loader').classList.add('hidden');
  $('menu').classList.remove('hidden');
  S.mode = 'menu';
  window.__ready = true;
  window.__cars = CARS.map((c) => c.en);
  window.__dbg = S;
  animate();

  const params = new URLSearchParams(location.search);
  if (params.has('focus')) {
    S.mode = 'photo';
    hideScreens();
    const i = Math.max(0, Math.min(CARS.length - 1, parseInt(params.get('focus'), 10) || 0));
    S.selected = i;
    const car = S.models[i];
    const dist = parseFloat(params.get('dist') || '9');
    const ang = parseFloat(params.get('ang') || '0.55');
    const h = parseFloat(params.get('h') || '2.4');
    const p = car.group.position;
    S.camera.position.set(p.x + Math.sin(ang) * dist, h, p.z + Math.cos(ang) * dist);
    S.camera.lookAt(p.x, 0.9, p.z);
  } else if (params.has('lineup')) {
    S.mode = 'lineup';
    hideScreens();
  } else if (params.has('play')) {
    const idx = Math.max(0, Math.min(CARS.length - 1, parseInt(params.get('play'), 10) || 0));
    S.selected = idx;
    startPlay();
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// A tiny procedural sky/ground probe so metal paint, chrome and glass reflect
// something instead of rendering black. One-time cost at boot.
function makeEnv(renderer) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 128);
  grd.addColorStop(0, '#2a3a55');
  grd.addColorStop(0.42, '#b98a63');
  grd.addColorStop(0.5, '#8d8375');
  grd.addColorStop(1, '#4a443a');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 128);
  const sun = g.createRadialGradient(64, 46, 2, 64, 46, 26);
  sun.addColorStop(0, 'rgba(255,245,215,1)');
  sun.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = sun;
  g.beginPath();
  g.arc(64, 46, 26, 0, 6.3);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  tex.dispose();
  return env;
}

function applyQuality(level) {
  const p = PRESETS[level] || PRESETS.medium;
  const dpr = Math.min(window.devicePixelRatio || 1, p.pixelRatio);
  S.renderer.setPixelRatio(dpr);
  S.renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (S.arena) {
    const sun = S.arena.sun;
    const want = !!p.shadows;
    if (S.renderer.shadowMap.enabled !== want) {
      S.renderer.shadowMap.enabled = want;
      S.scene.traverse((o) => {
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => (m.needsUpdate = true));
        }
      });
    }
    sun.castShadow = want;
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.mapSize.set(p.shadowSize, p.shadowSize);
    if (S.scene.fog) S.scene.fog.density = p.fogDensity;
  }
  const qNow = $('qNow');
  if (qNow) qNow.textContent = p.name + (S.quality.mode === 'auto' ? ' (تلقائي)' : '');
  document.querySelectorAll('.qbtn').forEach((b) => b.classList.toggle('on', b.dataset.q === S.quality.mode));
}

// ---------------------------------------------------------------- fx pools
function initSkid() {
  const geo = new THREE.PlaneGeometry(0.38, 1.3);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: skidTexture(64), transparent: true, opacity: 0.45, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geo, mat, 260);
  mesh.frustumCulled = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < 260; i++) mesh.setMatrixAt(i, zero);
  mesh.instanceMatrix.needsUpdate = true;
  S.scene.add(mesh);
  S.skid = mesh;
  S.skidIdx = 0;
}

function addSkid(x, z, yaw) {
  if (!S.skid) return;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, 0.035, z), q, new THREE.Vector3(1, 1, 1));
  S.skid.setMatrixAt(S.skidIdx, m);
  S.skid.instanceMatrix.needsUpdate = true;
  S.skidIdx = (S.skidIdx + 1) % 260;
}

function initDust() {
  const N = 110;
  const pos = new Float32Array(N * 3);
  const data = [];
  for (let i = 0; i < N; i++) {
    pos[i * 3 + 1] = -50;
    data.push({ life: 0, vx: 0, vy: 0, vz: 0 });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({
    map: dustSprite(64),
    size: 1.5,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    color: 0xcbb894,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  S.scene.add(pts);
  S.dust = pts;
  S.dustData = data;
}

function spawnDust(x, y, z, strength) {
  if (!S.dust) return;
  const i = S.dustIdx;
  S.dustIdx = (S.dustIdx + 1) % S.dustData.length;
  const p = S.dust.geometry.attributes.position;
  p.setXYZ(i, x, y, z);
  p.needsUpdate = true;
  const d = S.dustData[i];
  d.life = 0.7 + Math.random() * 0.5;
  d.vx = (Math.random() - 0.5) * 1.6 * strength;
  d.vy = 0.6 + Math.random() * 1.4 * strength;
  d.vz = (Math.random() - 0.5) * 1.6 * strength;
}

function updateDust(dt) {
  if (!S.dust) return;
  const p = S.dust.geometry.attributes.position;
  let any = false;
  for (let i = 0; i < S.dustData.length; i++) {
    const d = S.dustData[i];
    if (d.life <= 0) continue;
    d.life -= dt;
    any = true;
    if (d.life <= 0) {
      p.setY(i, -50);
      continue;
    }
    p.setX(i, p.getX(i) + d.vx * dt);
    p.setY(i, p.getY(i) + d.vy * dt);
    p.setZ(i, p.getZ(i) + d.vz * dt);
    d.vy += 0.6 * dt;
    d.vx *= 0.98;
    d.vz *= 0.98;
  }
  if (any) p.needsUpdate = true;
}

// ---------------------------------------------------------------- minimap
function buildMinimapBg() {
  const c = document.createElement('canvas');
  c.width = c.height = 216;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0f14';
  g.fillRect(0, 0, 216, 216);
  const sc = 200 / (ARENA.half * 2);
  S.minimapScale = sc;
  g.strokeStyle = 'rgba(255,255,255,0.3)';
  g.lineWidth = 2;
  g.strokeRect(108 - ARENA.half * sc, 108 - ARENA.half * sc, ARENA.half * 2 * sc, ARENA.half * 2 * sc);
  g.fillStyle = 'rgba(255,160,60,0.45)';
  (S.arena ? S.arena.colliders : []).forEach((col) => {
    g.beginPath();
    g.arc(108 + col.x * sc, 108 + col.z * sc, Math.max(1.4, col.r * sc), 0, 6.3);
    g.fill();
  });
  S.minimapBg = c;
}

function drawMinimap() {
  const cv = $('minimap');
  if (!cv) return;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, 216, 216);
  if (S.minimapBg) g.drawImage(S.minimapBg, 0, 0);
  const P = S.player;
  if (!P) return;
  const sc = S.minimapScale;
  g.save();
  g.translate(108 + P.model.group.position.x * sc, 108 + P.model.group.position.z * sc);
  g.rotate(Math.PI - P.yaw);
  g.fillStyle = '#ff7a1a';
  g.beginPath();
  g.moveTo(0, -8);
  g.lineTo(6, 7);
  g.lineTo(-6, 7);
  g.closePath();
  g.fill();
  g.restore();
}

function drawDial(kmh) {
  const cv = $('dial');
  if (!cv) return;
  const g = cv.getContext('2d');
  const W = 264;
  const R = W / 2;
  g.clearRect(0, 0, W, W);
  const rad = R - 18;
  const a0 = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  g.lineWidth = 14;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.beginPath();
  g.arc(R, R, rad, a0, a0 + sweep);
  g.stroke();
  const max = S.player ? S.player.def.maxSpeed * 3.6 * 1.05 : 160;
  const frac = Math.max(0, Math.min(1, kmh / max));
  const grd = g.createLinearGradient(0, 0, W, W);
  grd.addColorStop(0, '#ff7a1a');
  grd.addColorStop(1, '#ffc247');
  g.strokeStyle = grd;
  g.beginPath();
  g.arc(R, R, rad, a0, a0 + sweep * frac);
  g.stroke();
  const a = a0 + sweep * frac;
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(R, R);
  g.lineTo(R + Math.cos(a) * rad * 0.82, R + Math.sin(a) * rad * 0.82);
  g.stroke();
  g.fillStyle = '#ffb347';
  g.beginPath();
  g.arc(R, R, 8, 0, 6.3);
  g.fill();
}

// ---------------------------------------------------------------- UI
function buildCarCards() {
  const list = $('carList');
  if (!list || list.children.length) return;
  CARS.forEach((def, i) => {
    const card = document.createElement('div');
    card.className = 'carCard' + (i === S.selected ? ' sel' : '');
    card.dataset.i = i;
    const hex = '#' + new THREE.Color(def.color).getHexString();
    card.innerHTML =
      '<div class="nm">' + def.name + '<span class="swatch" style="background:' + hex + '"></span></div>' +
      '<div class="en">' + def.en + '</div>' +
      statRow('سرعة', def.stats.speed) +
      statRow('تسارع', def.stats.accel) +
      statRow('وزن', def.stats.weight) +
      statRow('متانة', def.stats.armor) +
      statRow('صدم', def.stats.ram);
    card.addEventListener('click', () => selectCar(i));
    list.appendChild(card);
  });
}

function statRow(label, val) {
  return '<div class="stat"><span>' + label + '</span><span class="bar"><i style="width:' + val + '%"></i></span></div>';
}

function selectCar(i) {
  S.selected = i;
  document.querySelectorAll('.carCard').forEach((c) => c.classList.toggle('sel', +c.dataset.i === i));
  S.audio.click();
}

function showScreen(id) {
  ['menu', 'select', 'settings', 'about', 'pause', 'dead', 'result', 'garage'].forEach((s) => {
    const el = $(s);
    if (el) el.classList.toggle('hidden', s !== id);
  });
}

function hideScreens() {
  ['menu', 'select', 'settings', 'about', 'pause', 'dead', 'result', 'garage'].forEach((s) => {
    const el = $(s);
    if (el) el.classList.add('hidden');
  });
}

function bindHold(el, key) {
  if (!el) return;
  const on = (e) => {
    e.preventDefault();
    S.touch[key] = 1;
    el.classList.add('on');
  };
  const off = (e) => {
    if (e) e.preventDefault();
    S.touch[key] = 0;
    el.classList.remove('on');
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}

function savedMap() {
  try {
    const p = new URLSearchParams(location.search).get('map');
    if (p) {
      const id = mapOf(p).id;
      localStorage.setItem('cda_map', id);
      return id;
    }
    return mapOf(localStorage.getItem('cda_map')).id;
  } catch (e) {
    return 'desert';
  }
}

// A different map means a different arena built from scratch, so the choice is
// saved and the page reloads straight into it - no half-rebuilt scene.
function buildMapRow() {
  const row = $('mapRow');
  if (!row) return;
  row.innerHTML = '';
  const cur = mapOf(S.mapId);
  MAPS.forEach((m) => {
    const b = document.createElement('button');
    b.className = 'btn small' + (m.id === cur.id ? ' on' : '');
    b.textContent = m.name;
    b.addEventListener('click', () => {
      if (m.id === cur.id) return;
      S.audio.click();
      try {
        localStorage.setItem('cda_map', m.id);
      } catch (e) {}
      const el = $('mapHint');
      if (el) el.textContent = 'بنحضّر خريطة ' + m.name + '…';
      setTimeout(() => location.reload(), 120);
    });
    row.appendChild(b);
  });
  const hint = $('mapHint');
  if (hint) hint.textContent = 'الخريطة: ' + cur.name;
}

function bindUI() {
  buildCarCards();

  $('btnPlay').addEventListener('click', () => {
    S.audio.init();
    startPlay();
  });
  $('btnGarage').addEventListener('click', () => {
    S.audio.init();
    S.mode = 'select';
    showScreen('select');
    $('hud').classList.add('hidden');
    $('controls').classList.add('hidden');
  });
  $('btnSelectBack').addEventListener('click', () => {
    S.mode = 'menu';
    showScreen('menu');
  });
  $('btnDriveSelected').addEventListener('click', () => {
    S.audio.init();
    startPlay();
  });
  $('btnSettings').addEventListener('click', () => {
    showScreen('settings');
    applyQuality(S.quality.level);
  });
  $('btnCloseSettings').addEventListener('click', () => {
    showScreen(S.mode === 'play' ? 'pause' : 'menu');
    if (S.mode !== 'play') S.paused = false;
  });
  $('btnAbout').addEventListener('click', () => showScreen('about'));
  $('btnCloseAbout').addEventListener('click', () => showScreen('menu'));
  $('btnSound').addEventListener('click', () => {
    S.audio.init();
    S.audio.setEnabled(!S.audio.enabled);
    $('btnSound').textContent = 'الصوت: ' + (S.audio.enabled ? 'شغال' : 'مقفول');
  });
  $('btnCamMode').addEventListener('click', () => {
    cycleCam();
  });

  document.querySelectorAll('.qbtn').forEach((b) => {
    b.addEventListener('click', () => {
      S.quality.set(b.dataset.q);
      applyQuality(S.quality.level);
    });
  });

  document.querySelectorAll('.modeBtn').forEach((b) => {
    b.addEventListener('click', () => {
      S.gameMode = b.dataset.mode;
      document.querySelectorAll('.modeBtn').forEach((x) => x.classList.toggle('on', x === b));
      S.audio.click();
    });
  });
  $('btnAgain').addEventListener('click', () => {
    $('result').classList.add('hidden');
    startPlay();
  });
  $('btnResultMenu').addEventListener('click', () => {
    $('result').classList.add('hidden');
    $('btnToMenu').click();
  });
  $('btnGarage2').addEventListener('click', () => openGarage());
  $('btnLanOpen').addEventListener('click', () => {
    S.audio.click();
    $('menu').classList.add('hidden');
    $('lan').classList.remove('hidden');
    $('lanHostPanel').classList.add('hidden');
    $('lanJoinPanel').classList.add('hidden');
    $('lanStatus').textContent = 'اختار: اعمل كود، أو عندي كود من صاحبك.';
  });
  window.__cdaToMenu = () => {
    $('lan').classList.add('hidden');
    $('menu').classList.remove('hidden');
    S.mode = 'menu';
  };
  $('btnGarageClose').addEventListener('click', () => {
    hideScreens();
    S.mode = 'menu';
    $('menu').classList.remove('hidden');
  });
  $('btnGarageStart').addEventListener('click', () => {
    S.audio.init();
    startPlay();
  });
  $('btnRepair').addEventListener('click', () => {
    const id = S.models[S.selected].def.id;
    const res = S.garage.repair(id);
    if (res.ok) S.audio.click();
    renderGarage();
  });
  $('btnRevive').addEventListener('click', () => {
    $('dead').classList.add('hidden');
    startPlay();
  });
  $('btnDeadMenu').addEventListener('click', () => {
    $('dead').classList.add('hidden');
    $('btnToMenu').click();
  });
  $('btnPause').addEventListener('click', () => togglePause());
  $('btnResume').addEventListener('click', () => togglePause(false));
  $('btnRestart').addEventListener('click', () => {
    togglePause(false);
    startPlay();
  });
  $('btnToMenu').addEventListener('click', () => {
    togglePause(false);
    S.mode = 'menu';
    if (S.player && S.player.veh) S.physics.removeVehicle(S.player.veh);
    S.player = null;
    $('hud').classList.add('hidden');
    $('controls').classList.add('hidden');
    showScreen('menu');
    S.models.forEach((m) => {
      m.group.position.copy(m.home.pos);
      m.group.rotation.set(0, m.home.yaw, 0);
    });
  });
  $('btnSwitchCar').addEventListener('click', () => {
    if (S.bots) S.bots.clear();
    if (S.player && S.player.veh) S.physics.removeVehicle(S.player.veh);
    if (S.player) {
      S.player.model.group.position.copy(S.player.model.home.pos);
      S.player.model.group.rotation.set(0, S.player.model.home.yaw, 0);
      addParkedBody(S.player.model);
    }
    S.player = null;
    S.mode = 'select';
    showScreen('select');
    $('hud').classList.add('hidden');
    $('controls').classList.add('hidden');
  });

  bindHold($('pedalGas'), 'gas');
  bindHold($('pedalBrake'), 'brake');
  bindHold($('steerLeft'), 'left');
  bindHold($('steerRight'), 'right');
  bindHold($('btnNitro'), 'nitro');
  $('btnPaint').addEventListener('click', () => firePaint());
  $('btnSmoke').addEventListener('click', () => dropSmoke());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyF') firePaint();
    if (e.code === 'KeyG') dropSmoke();
  });
  bindHold($('btnHandbrake'), 'hand');
  $('btnCam').addEventListener('click', () => cycleCam());

  window.addEventListener('keydown', (e) => {
    S.keys[e.code] = 1;
    if (e.code === 'KeyC') cycleCam();
    if (e.code === 'Escape') togglePause();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    S.keys[e.code] = 0;
  });
  window.addEventListener('resize', () => {
    S.camera.aspect = window.innerWidth / window.innerHeight;
    S.camera.updateProjectionMatrix();
    S.renderer.setSize(window.innerWidth, window.innerHeight, false);
  });
}

function initWeapons() {
  S.weapons.splatTex = splatTexture(64);
  S.weapons.smokeTex = smokeSprite(64);
}

// every car that can be shot at: the bots, plus the friend's car in a LAN duel
function combatTargets() {
  const list = [];
  if (S.bots) {
    S.bots.bots.forEach((b) => list.push({ model: b.model, entry: b.entry, dead: !!b.dead, bot: b }));
  }
  if (S.lanMatch && S.lanMatch.peer) {
    const pr = S.lanMatch.peer;
    list.push({ model: pr.model, entry: pr.dmg, dead: !!pr.dead, peer: pr });
  }
  return list;
}

function firePaint() {
  const W = S.weapons;
  const P = S.player;
  if (!P || W.paintCd > 0 || S.mode !== 'play' || P.dead) return;
  W.paintCd = P.def.paintCd || 4;
  const origin = P.model.group.position.clone();
  origin.y += 0.85;
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(P.model.group.quaternion);
  let best = null;
  let bestD = 30;
  combatTargets().forEach((b) => {
    if (b.dead) return;
    const to = b.model.group.position.clone().add(new THREE.Vector3(0, 0.7, 0)).sub(origin);
    const d = to.length();
    if (d > bestD) return;
    to.normalize();
    if (to.dot(fwd) < 0.8) return;
    best = b;
    bestD = d;
  });
  // muzzle flash
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0x66ff9c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  flash.position.copy(origin).addScaledVector(fwd, 1.6);
  S.scene.add(flash);
  setTimeout(() => {
    S.scene.remove(flash);
    flash.geometry.dispose();
    flash.material.dispose();
  }, 160);
  if (!best) return;
  const hue = Math.random();
  const color = new THREE.Color().setHSL(hue, 0.95, 0.62);
  const size = 1.1 + Math.random() * 0.6;
  const splat = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: S.weapons.splatTex, color, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide })
  );
  const localShooter = best.model.group.worldToLocal(P.model.group.position.clone());
  const dirLocal = new THREE.Vector3(localShooter.x, 0, localShooter.z).normalize();
  const hw = best.model.dims.width * 0.52;
  const hl = best.model.dims.length * 0.5;
  const tx = hw / Math.max(1e-4, Math.abs(dirLocal.x));
  const tz = hl / Math.max(1e-4, Math.abs(dirLocal.z));
  const t = Math.min(tx, tz) * 1.03;
  splat.position.set(dirLocal.x * t, 0.85 + Math.random() * 0.3, dirLocal.z * t);
  splat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dirLocal);
  best.model.group.add(splat);
  if (!best.splats) best.splats = [];
  best.splats.push(splat);
  if (best.splats.length > 10) {
    const old = best.splats.shift();
    best.model.group.remove(old);
    old.geometry.dispose();
    old.material.dispose();
  }
  if (best.entry) {
    best.entry.health = Math.max(0, best.entry.health - (P.def.paintDmg || 4));
    if (best.entry.health <= 0 && !best.entry.broken) {
      S.damage.explode(best.entry);
      best.dead = true;
      if (best.bot) best.bot.dead = true;
      if (best.peer) best.peer.dead = true;
      if (S.battle && S.battle.mode !== 'free') S.battle.killed++;
    }
  }
  S.audio.impact(0.25);
}

function dropSmoke() {
  const W = S.weapons;
  const P = S.player;
  if (!P || W.smokeCd > 0 || S.mode !== 'play' || P.dead) return;
  W.smokeCd = P.def.smokeCd || 12;
  const p = P.model.group.position.clone();
  const N = 26;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = p.x + (Math.random() - 0.5) * 3;
    pos[i * 3 + 1] = 0.6 + Math.random() * 2.2;
    pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ map: W.smokeTex, size: 4.5, transparent: true, opacity: 0.85, depthWrite: false, color: 0xdad6cf });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  S.scene.add(pts);
  W.clouds.push({ pts, t: 0, life: P.def.smokeLife || 8, x: p.x, z: p.z, r: P.def.smokeR || 7.5 });
}

// two blue jets behind the car while the nitro is burning
function ensureNitroFlame(P) {
  if (P.flames) return P.flames;
  const geo = new THREE.ConeGeometry(0.17, 1.1, 8, 1, true);
  const mat = new THREE.MeshBasicMaterial({ color: 0x86d6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const halfW = (P.model.dims.width || 1.8) * 0.26;
  const backZ = -(P.model.dims.length || 4) * 0.47;
  const a = new THREE.Mesh(geo, mat);
  const b = new THREE.Mesh(geo, mat);
  a.position.set(-halfW, 0.48, backZ);
  b.position.set(halfW, 0.48, backZ);
  a.rotation.x = b.rotation.x = Math.PI * 0.5;
  a.visible = b.visible = false;
  P.model.group.add(a, b);
  P.flames = [a, b];
  return P.flames;
}

function updateWeapons(dt) {
  const W = S.weapons;
  if ($('btnNitro')) $('btnNitro').style.opacity = 0.35 + 0.65 * S.nitro.charge;
  if (W.paintCd > 0) W.paintCd = Math.max(0, W.paintCd - dt);
  if (W.smokeCd > 0) W.smokeCd = Math.max(0, W.smokeCd - dt);
  if ($('btnPaint')) $('btnPaint').style.opacity = W.paintCd > 0 ? 0.45 : 1;
  if ($('btnSmoke')) $('btnSmoke').style.opacity = W.smokeCd > 0 ? 0.45 : 1;
  const spots = [];
  for (let i = W.clouds.length - 1; i >= 0; i--) {
    const c = W.clouds[i];
    c.t += dt;
    c.pts.material.opacity = 0.85 * Math.max(0, 1 - c.t / c.life);
    c.pts.material.size = 4.5 + c.t * 0.8;
    if (c.t > c.life) {
      S.scene.remove(c.pts);
      c.pts.geometry.dispose();
      c.pts.material.dispose();
      W.clouds.splice(i, 1);
      continue;
    }
    spots.push({ x: c.x, z: c.z, r: c.r });
  }
  if (S.bots) S.bots.setBlindSpots(spots);
}

function openGarage() {
  S.mode = 'garage';
  S.audio.init();
  showScreen('garage');
  $('hud').classList.add('hidden');
  $('controls').classList.add('hidden');
  renderGarage();
}

function renderGarage() {
  const model = S.models[S.selected];
  const id = model.def.id;
  const g = S.garage;
  const c = g.car(id);
  if ($('coinChip')) $('coinChip').textContent = '🪙 ' + g.coins();
  if ($('garageCarName')) $('garageCarName').textContent = model.def.name + ' · ' + model.def.en;

  const colorRow = $('colorRow');
  if (colorRow && !colorRow.children.length) {
    COLORS.forEach((hex) => {
      const b = document.createElement('button');
      b.className = 'qbtn';
      b.style.background = '#' + new THREE.Color(hex).getHexString();
      b.style.height = '30px';
      b.style.width = '30px';
      b.style.padding = '0';
      b.style.borderRadius = '50%';
      b.dataset.hex = hex;
      b.addEventListener('click', () => {
        const cur = S.models[S.selected];
        S.garage.setColor(cur.def.id, hex);
        setCarColor(cur, hex);
        S.audio.click();
        renderGarage();
      });
      colorRow.appendChild(b);
    });
  }

  const list = $('upgradeList');
  if (list) {
    list.innerHTML = '';
    Object.keys(UPGRADES).forEach((key) => {
      const u = UPGRADES[key];
      const lvl = c[key] || 0;
      const price = g.price(id, key);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(255,255,255,0.04);border:1px solid var(--line);border-radius:12px;padding:8px 12px';
      const dots = Array.from({ length: u.max }, (_, i) => '<span style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-inline-start:3px;background:' + (i < lvl ? '#ff9a3c' : 'rgba(255,255,255,0.18)') + '"></span>').join('');
      row.innerHTML =
        '<div><div style="font-weight:800;font-size:14px">' + u.name + dots + '</div><div class="hint" style="text-align:start">' + u.desc + '</div></div>' +
        '<button class="btn small' + (price != null ? ' primary' : '') + '" ' + (price == null ? 'disabled' : '') + '>' +
        (price == null ? 'مكتمل' : price + ' 🪙') + '</button>';
      const btn = row.querySelector('button');
      if (price != null) {
        btn.addEventListener('click', () => {
          const res = g.buy(id, key);
          if (res.ok) S.audio.click();
          else if (res.reason === 'coins') btn.textContent = 'كوينز مش كفاية';
          renderGarage();
        });
      }
      list.appendChild(row);
    });
  }
  const wl = $('weaponList');
  if (wl) {
    wl.innerHTML = '';
    MOUNTS.forEach((w) => {
      const owned = g.hasWeapon(id, w.id);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(255,255,255,0.04);border:1px solid var(--line);border-radius:12px;padding:8px 12px';
      row.innerHTML =
        '<div><div style="font-weight:800;font-size:14px">' + w.name + (owned ? ' ✓' : '') + '</div><div class="hint" style="text-align:start">' + w.desc + '</div></div>' +
        '<button class="btn small' + (owned ? '' : ' primary') + '"' + (owned ? ' disabled' : '') + '>' +
        (owned ? 'مركب' : w.price + ' 🪙') + '</button>';
      const btn = row.querySelector('button');
      if (!owned) {
        btn.addEventListener('click', () => {
          const res = g.buyWeapon(id, w.id, w.price);
          if (res.ok) {
            S.audio.click();
            applyMounts(model, g.weapons(id));
          } else if (res.reason === 'coins') {
            btn.textContent = 'كوينز مش كفاية';
            return;
          }
          renderGarage();
        });
      }
      wl.appendChild(row);
    });
  }

  const rep = $('btnRepair');
  if (rep) {
    const cost = g.repairCost(id);
    rep.textContent = cost > 0 ? 'إصلاح · ' + cost + ' 🪙' : 'العربية سليمة';
    rep.disabled = cost <= 0;
  }
}

function cycleCam() {
  S.camMode = S.camMode === 'chase' ? 'far' : S.camMode === 'far' ? 'hood' : 'chase';
  const label = S.camMode === 'chase' ? 'مطاردة' : S.camMode === 'far' ? 'بعيدة' : 'من العربية';
  $('btnCamMode').textContent = 'الكاميرا: ' + label;
  S.audio.click();
}

function togglePause(force) {
  if (S.mode !== 'play') return;
  const next = typeof force === 'boolean' ? force : !S.paused;
  S.paused = next;
  if (next) {
    showScreen('pause');
  } else {
    hideScreens();
  }
}

// ---------------------------------------------------------------- play
function addParkedBody(car) {
  if (!S.physics || car.staticBody) return;
  const body = S.physics.addStaticBox(
    car.group.position.x,
    Math.max(0.6, car.dims.radius * 0.9),
    car.group.position.z,
    car.dims.width * 0.42,
    Math.max(0.6, car.dims.radius * 0.9),
    car.dims.length * 0.42,
    car.group.rotation.y
  );
  body.userData = { car };
  car.staticBody = body;
}

function dropParkedBody(car) {
  if (car && car.staticBody) {
    S.physics.world.removeBody(car.staticBody);
    car.staticBody = null;
  }
}

function startPlay() {
  const model = S.models[S.selected];
  const spawn = new THREE.Vector3(0, 0.1, 2);
  const yaw = Math.PI;
  model.group.position.copy(spawn);
  model.group.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
  dropParkedBody(model);
  if (S.damage) {
    S.models.forEach((m) => S.damage.reset(m.dmg));
  }
  const tuned = S.garage.tunedDef(model.def);
  if (tuned.color != null) setCarColor(model, tuned.color);
  applyMounts(model, tuned.weapons);
  const dead = $('dead');
  if (dead) dead.classList.add('hidden');
  if (S.bots) S.bots.clear();
  const veh = S.physics.addVehicle(model, tuned);
  veh.chassis.position.set(spawn.x, 0.1, spawn.z);
  veh.chassis.quaternion.setFromEuler(0, yaw, 0);
  veh.chassis.velocity.set(0, 0, 0);
  veh.chassis.angularVelocity.set(0, 0, 0);
  veh.chassis.addEventListener('collide', onCarCollide);
  S.bodyMap.set(veh.chassis.id, model.dmg);
  S.player = {
    model,
    def: tuned,
    veh,
    pos: model.group.position,
    yaw,
    speed: 0,
    health: 100,
    radius: model.dims.width * 0.5,
    flipT: 0,
    lastHit: 0,
  };
  S.mode = 'play';
  S.paused = false;
  hideScreens();
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  $('carNameHud').textContent = model.def.name + ' · ' + model.def.en;
  const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(-9);
  S.camera.position.set(spawn.x + back.x, 5, spawn.z + back.z);
  // bots: every other car takes the arena
  const others = S.models.filter((m) => m !== model);
  const wanted = S.gameMode === 'free' || S.netDuel ? 0 : 3;
  const total = Math.min(wanted, others.length);
  for (let i = 0; i < total; i++) {
    const om = others[i];
    dropParkedBody(om);
    const a = -Math.PI * 0.25 + (i / Math.max(1, total)) * Math.PI * 1.4;
    const start = new THREE.Vector3(Math.cos(a) * 26, 0.15, Math.sin(a) * 26 - 8);
    const bot = S.bots.spawn(om, om.dmg, start, a + Math.PI);
    S.bodyMap.set(bot.veh.chassis.id, om.dmg);
    bot.veh.chassis.addEventListener('collide', onCarCollide);
  }
  S.battle = {
    t: 0,
    limit: 90,
    mode: S.gameMode,
    over: false,
    killed: 0,
    respawn: [],
    total,
  };
  if (S.battle.mode === 'time') S.battle.limit = 90;
  S.slowT = 0;
  S.audio.init();
  S.audio.click();
}

function endBattle(won, reason) {
  if (!S.battle || S.battle.over) return;
  S.battle.over = true;
  const title = $('resultTitle');
  const text = $('resultText');
  const t = Math.round(S.battle.t);
  const killed = S.battle.killed;
  if (title) title.textContent = won ? 'كسبت المعركة' : 'خسرت';
  if (text) {
    text.innerHTML =
      (reason || '') +
      '<br>الوقت: ' + t + ' ثانية' +
      '<br>عربيات دمرتها: ' + killed +
      '<br>صحة عربيتك: ' + Math.round(S.player ? S.player.model.dmg.health : 0) + '%';
  }
  const coins = killed * 50 + (won ? 100 : 0);
  if (S.garage) {
    S.garage.addCoins(coins);
    if (S.player) S.garage.setHealth(S.player.model.def.id, S.player.model.dmg ? S.player.model.dmg.health : 100);
  }
  if (text) text.innerHTML += '<br>كوينز: +' + coins;
  const el = $('result');
  if (el) el.classList.remove('hidden');
}

function updateBattle(dt) {
  const B = S.battle;
  if (!B || B.over || S.mode !== 'play') return;
  if (B.mode === 'lan') return;
  B.t += dt;
  const alive = S.bots.bots.filter((b) => !b.dead).length;
  if (B.mode === 'free') return;
  if (alive === 0 && B.mode !== 'survival') {
    endBattle(true, 'خلصت كل العربيات التانية.');
    return;
  }
  if (B.mode === 'time') {
    const left = Math.max(0, B.limit - B.t);
    if (left <= 0) endBattle(alive === 0, 'خلص الوقت.');
  }
  if (B.mode === 'survival') {
    // a wrecked bot comes back after a while
    S.bots.bots.forEach((b) => {
      if (!b.dead || b.respawnAt) return;
      b.respawnAt = B.t + 12;
    });
    S.bots.bots.forEach((b) => {
      if (b.respawnAt && B.t >= b.respawnAt) {
        b.respawnAt = 0;
        b.dead = false;
        b.entry.health = 100;
        if (S.damage) S.damage.reset(b.entry);
        const a = Math.random() * Math.PI * 2;
        b.veh.chassis.position.set(Math.cos(a) * 30, 0.4, Math.sin(a) * 30);
        b.veh.chassis.velocity.set(0, 0, 0);
        b.veh.chassis.angularVelocity.set(0, 0, 0);
        b.veh.chassis.quaternion.setFromEuler(0, a + Math.PI, 0);
      }
    });
  }
}

// how much a full-speed, square-on ram takes off a car. 34 killed a car in
// three hits, which felt like paper; 10 needs about ten hard hits.
const RAM_DAMAGE = 10;

function carHit(entry, point, strength) {
  if (!entry) return;
  const pos = entry.car.group.position;
  const dir = new THREE.Vector3(pos.x, pos.y + 0.7, pos.z).sub(point).normalize();
  const zone = S.damage.dent(entry, point, dir, strength);
  const def = entry.car.def || {};
  let mul = def.armorMul || 1;
  if (zone === 'front' && def.frontArmor) mul *= def.frontArmor;
  entry.health = Math.max(0, entry.health - Math.min(RAM_DAMAGE, strength * RAM_DAMAGE) * mul);
  if (entry.health <= 0 && !entry.broken) {
    S.damage.explode(entry);
    const bot = S.bots.bots.find((b) => b.entry === entry);
    if (bot) bot.dead = true;
    if (S.battle && S.battle.mode !== 'free') S.battle.killed++;
    if (S.player && S.player.model.dmg === entry) carDestroyed();
  }
}

function onCarCollide(e) {
  if (!e.contact) return;
  const P = S.player;
  if (!P || S.mode !== 'play') return;
  let rel = 0;
  try {
    rel = Math.abs(e.contact.getImpactVelocityAlongNormal());
  } catch (err) {
    rel = 0;
  }
  if (rel < 1.6) return;
  const now = performance.now();
  if (S.lastHitT && now - S.lastHitT < 70) return;
  S.lastHitT = now;

  const c = e.contact;
  const point = new THREE.Vector3();
  if (c.bi) point.set(c.bi.position.x + c.ri.x, c.bi.position.y + c.ri.y, c.bi.position.z + c.ri.z);
  const strength = Math.min(1, rel / 12);

  const a = S.bodyMap.get(c.bi && c.bi.id);
  const b = S.bodyMap.get(c.bj && c.bj.id);
  if (a) carHit(a, point, strength);
  if (b) carHit(b, point, strength * 0.9);

  if (rel > 13) S.slowT = 0.45;
  if (a && a === P.model.dmg) {
    S.shake = Math.min(0.8, rel * 0.05);
    S.audio.impact(Math.min(1, rel / 15));
  } else if (b && b === P.model.dmg) {
    S.shake = Math.min(0.8, rel * 0.05);
    S.audio.impact(Math.min(1, rel / 15));
  }
  for (let i = 0; i < 5; i++) spawnDust(point.x, point.y, point.z, 1.3);
}

function carDestroyed() {
  const P = S.player;
  if (!P) return;
  P.dead = true;
  if (P.model.dmg) S.damage.explode(P.model.dmg);
  S.shake = 1.2;
  S.audio.impact(1);
  const el = $('dead');
  if (el) el.classList.remove('hidden');
}

function resetCar() {
  const P = S.player;
  if (!P) return;
  const q = P.model.group.quaternion;
  const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  P.veh.chassis.position.set(P.model.group.position.x, 1.2, P.model.group.position.z);
  P.veh.chassis.quaternion.setFromEuler(0, yaw, 0);
  P.veh.chassis.velocity.set(0, 0, 0);
  P.veh.chassis.angularVelocity.set(0, 0, 0);
  P.flipT = 0;
}

function collide(pos, radius) {
  let hit = null;
  const cols = S.arena.colliders;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const min = c.r + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.0001;
      const nx = dx / d;
      const nz = dz / d;
      pos.x = c.x + nx * min;
      pos.z = c.z + nz * min;
      hit = { nx, nz, depth: min - d };
    }
  }
  return hit;
}

const tmpFwd = new THREE.Vector3();

const _fwd = new THREE.Vector3();

function updateDrive(dt) {
  const P = S.player;
  if (!P) return;
  const m = P.model;
  const k = S.keys;
  const t = S.touch;
  if (P.dead) {
    S.physics.setInput(P.veh, 0, 0, 0, true);
    if (S.bots) {
      const targets = [{ pos: m.group.position, veh: P.veh, dead: true }];
      S.bots.bots.forEach((b) => targets.push({ pos: b.model.group.position, veh: b.veh, dead: b.dead }));
      S.bots.update(dt, targets);
    }
    S.physics.step(dt);
    S.physics.sync(P.veh);
    if (S.bots) S.bots.syncAll();
    updateChase(dt);
    updateDust(dt);
    return;
  }
  const throttle = Math.min(1, (k.ArrowUp || k.KeyW ? 1 : 0) + t.gas);
  const brake = Math.min(1, (k.ArrowDown || k.KeyS ? 1 : 0) + t.brake);
  let steer = ((k.ArrowLeft || k.KeyA ? 1 : 0) + t.left) - ((k.ArrowRight || k.KeyD ? 1 : 0) + t.right);
  steer = Math.max(-1, Math.min(1, steer));
  const hand = (k.Space ? 1 : 0) + t.hand > 0;

  // LAN guest: this phone has no physics of its own. It sends its driving to
  // the host and draws both cars from the host's snapshots.
  if (S.lanMatch && S.lanMatch.role === 'guest') {
    S.lanMatch.input = { th: throttle, br: brake, st: steer, hb: hand };
    updateChase(dt);
    updateDust(dt);
    return;
  }

  // nitro: hold the pad button (or Shift) for a real boost. It drains while
  // held and refills when you let go.
  const N = S.nitro;
  const wantN = (k.ShiftLeft || k.ShiftRight ? 1 : 0) + t.nitro > 0;
  const boosting = wantN && N.charge > 0.02 && throttle > 0.05;
  N.charge = Math.max(0, Math.min(1, N.charge + (boosting ? -dt * 0.4 : dt * 0.14)));
  N.on = boosting;
  const flames = ensureNitroFlame(P);
  for (let fi = 0; fi < flames.length; fi++) {
    const f = flames[fi];
    f.visible = boosting;
    if (boosting) f.scale.set(1, 0.8 + Math.random() * 0.7, 1);
  }
  S.physics.setInput(P.veh, throttle, brake, steer, hand, boosting ? 1 : 0);
  if (S.bots) {
    const targets = [{ pos: m.group.position, veh: P.veh, dead: !!P.dead }];
    S.bots.bots.forEach((b) => {
      targets.push({ pos: b.model.group.position, veh: b.veh, dead: b.dead });
    });
    S.bots.update(dt, targets);
  }
  S.physics.step(dt);
  S.physics.sync(P.veh);
  if (S.bots) S.bots.syncAll();

  _fwd.set(0, 0, 1).applyQuaternion(m.group.quaternion);
  const vel = P.veh.chassis.velocity;
  P.speed = vel.x * _fwd.x + vel.z * _fwd.z;
  const spd = Math.abs(P.speed);

  // rolled over: give it a moment, then put it back on its wheels
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(m.group.quaternion);
  if (up.y < 0.4) P.flipT += dt;
  else P.flipT = 0;
  if (P.flipT > 1.6 || k.KeyR) resetCar();

  // body lean is handled by the physics body now; keep a little roll for feel
  const targetPitch = brake * 0.02 - throttle * 0.015;
  m.body.rotation.x = THREE.MathUtils.lerp(m.body.rotation.x, targetPitch, 0.1);

  if (spd > 5 && Math.random() < dt * 26) {
    const rx = Math.cos(P.yaw);
    const rz = -Math.sin(P.yaw);
    const off = m.dims.width * 0.4;
    spawnDust(m.group.position.x - _fwd.x * 1.3 + rx * off, 0.25, m.group.position.z - _fwd.z * 1.3 + rz * off, 0.7);
    spawnDust(m.group.position.x - _fwd.x * 1.3 - rx * off, 0.25, m.group.position.z - _fwd.z * 1.3 - rz * off, 0.7);
  }
  const sliding = hand || (Math.abs(steer) > 0.7 && spd > 9);
  if (sliding && spd > 2.5) {
    const rx = Math.cos(P.yaw);
    const rz = -Math.sin(P.yaw);
    const off = m.dims.width * 0.42;
    addSkid(m.group.position.x - _fwd.x * 1.4 + rx * off, m.group.position.z - _fwd.z * 1.4 + rz * off, Math.atan2(_fwd.x, _fwd.z));
    addSkid(m.group.position.x - _fwd.x * 1.4 - rx * off, m.group.position.z - _fwd.z * 1.4 - rz * off, Math.atan2(_fwd.x, _fwd.z));
    S.audio.setSkid(Math.min(1, spd / 18));
  } else {
    S.audio.setSkid(0);
  }
  P.yaw = Math.atan2(_fwd.x, _fwd.z);
  S.audio.setEngine(Math.min(1, spd / P.def.maxSpeed), throttle, true);

  updateChase(dt);
  updateDust(dt);
}

function updateChase(dt) {
  const P = S.player;
  if (!P) return;
  const fwd = tmpFwd.set(Math.sin(P.yaw), 0, Math.cos(P.yaw));
  const carPos = P.model.group.position;
  let back = 8.6 + Math.abs(P.speed) * 0.1;
  let height = 4.3;
  if (S.camMode === 'far') {
    back = 13.5;
    height = 6.6;
  } else if (S.camMode === 'hood') {
    back = -0.9;
    height = 1.85;
  }
  const want = carPos.clone().addScaledVector(fwd, -back);
  want.y = carPos.y + height;
  const k = 1 - Math.pow(0.0016, dt);
  S.camera.position.lerp(want, k);
  const look = carPos.clone().addScaledVector(fwd, S.camMode === 'hood' ? 14 : 5.5);
  look.y = carPos.y + (S.camMode === 'hood' ? 1.5 : 1.7);
  S.camera.lookAt(look);
  if (S.shake > 0.002) {
    S.camera.position.x += (Math.random() - 0.5) * S.shake;
    S.camera.position.y += (Math.random() - 0.5) * S.shake;
    S.shake *= Math.pow(0.02, dt);
  }
}

function updateShowcase(dt) {
  S.orbit += dt * (S.mode === 'select' ? 0.22 : 0.1);
  if (S.mode === 'garage') {
    const c = S.models[S.selected];
    const p = c.group.position;
    const want = new THREE.Vector3(p.x + Math.sin(S.orbit) * 6.4, 2.0, p.z + Math.cos(S.orbit) * 6.4);
    S.camera.position.lerp(want, 1 - Math.pow(0.002, dt));
    const dir = new THREE.Vector3(p.x - S.camera.position.x, 0, p.z - S.camera.position.z).normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    S.camera.lookAt(p.x + right.x * 2.9, 0.8, p.z + right.z * 2.9);
  } else if (S.mode === 'select') {
    const c = S.models[S.selected];
    const p = c.group.position;
    const want = new THREE.Vector3(p.x + Math.sin(S.orbit) * 8.5, 3.1, p.z + Math.cos(S.orbit) * 8.5);
    S.camera.position.lerp(want, 1 - Math.pow(0.002, dt));
    S.camera.lookAt(p.x, 1.0, p.z);
  } else if (S.mode === 'lineup') {
    S.camera.position.lerp(new THREE.Vector3(0, 5.4, 47), 1 - Math.pow(0.001, dt));
    S.camera.lookAt(0, 1.2, 20);
  } else if (S.mode === 'photo') {
    // camera parked by the URL for screenshots
  } else {
    // slow cinematic sweep across the arena for the title screen
    S.orbit += dt * 0.045;
    const a = S.orbit;
    const want = new THREE.Vector3(Math.sin(a) * 33, 7 + Math.sin(a * 1.7) * 3.2, Math.cos(a) * 29 + 8);
    S.camera.position.lerp(want, 1 - Math.pow(0.12, dt));
    S.camera.lookAt(Math.sin(a + 1.4) * 9, 1.9, 15);
  }
}

function updateHud(dt) {
  S.hudT += dt;
  if (S.hudT < 0.1) return;
  S.hudT = 0;
  const P = S.player;
  if (!P) return;
  const kmh = Math.round(Math.abs(P.speed) * 3.6);
  $('speedNum').textContent = kmh;
  $('gear').textContent = P.speed < -0.4 ? 'R' : Math.abs(P.speed) < 0.4 ? 'N' : 'D';
  P.health = P.model.dmg ? P.model.dmg.health : P.health;
  const hp = Math.max(0, Math.round(P.health));
  $('healthFill').style.width = hp + '%';
  $('healthFill').style.background = hp > 55 ? 'linear-gradient(90deg,#35d07f,#9ae66e)' : hp > 25 ? 'linear-gradient(90deg,#ffb347,#ffd88a)' : 'linear-gradient(90deg,#ff4747,#ff8a8a)';
  $('healthVal').textContent = hp + '%';
  $('fpsChip').textContent = Math.round(S.fps) + ' FPS · ' + (PRESETS[S.quality.level] || PRESETS.medium).name;
  const B = S.battle;
  if (B && $('battleChip')) {
    const alive = S.bots.bots.filter((b) => !b.dead).length;
    let txt = 'متبقي: ' + alive;
    if (B.mode === 'time') txt = 'الوقت: ' + Math.max(0, Math.round(B.limit - B.t)) + 'ث · متبقي: ' + alive;
    if (B.mode === 'survival') txt = 'صامد: ' + Math.round(B.t) + 'ث · متبقي: ' + alive;
    if (B.mode === 'free') txt = 'قيادة حرة';
    $('battleChip').textContent = txt;
  }
  drawMinimap();
  drawDial(kmh);
}

// ---------------------------------------------------------------- loop
// ---------------------------------------------------------------- LAN duel
// Host: runs the physics for both cars and broadcasts snapshots.
// Guest: sends its driving and draws whatever the host says happened.
function lanStart(role, info) {
  S.netDuel = true;
  S.lanMatch = { role, snapT: 0, inT: 0, input: { th: 0, br: 0, st: 0, hb: 0 }, peer: null, peerModel: null, deadShown: false };
  S.gameMode = 'free';
  $('lan').classList.add('hidden');
  if (role === 'host') {
    S.lan.myCar = S.models[S.selected].def.id;
    startPlay();
    spawnLanPeer(S.models[(S.selected + 3) % S.models.length]);
  } else {
    startGuest(info);
  }
}

function spawnLanPeer(model) {
  const start = new THREE.Vector3(0, 0.15, -24);
  const yaw = 0;
  model.group.position.copy(start);
  model.group.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
  dropParkedBody(model);
  if (S.damage) S.damage.reset(model.dmg);
  const tuned = S.garage.tunedDef(model.def);
  const veh = S.physics.addVehicle(model, tuned);
  veh.chassis.position.set(start.x, 0.15, start.z);
  veh.chassis.quaternion.setFromEuler(0, yaw, 0);
  veh.chassis.velocity.set(0, 0, 0);
  veh.chassis.angularVelocity.set(0, 0, 0);
  veh.chassis.addEventListener('collide', onCarCollide);
  S.bodyMap.set(veh.chassis.id, model.dmg);
  S.lanMatch.peer = { model, veh, dmg: model.dmg, dead: false };
  S.lanMatch.peerModel = model;
}

function startGuest(info) {
  const myModel = S.models[S.selected];
  const spawn = new THREE.Vector3(0, 0.1, 2);
  const yaw = Math.PI;
  myModel.group.position.copy(spawn);
  myModel.group.quaternion.setFromEuler(new THREE.Euler(0, yaw, 0));
  dropParkedBody(myModel);
  if (S.damage) S.damage.reset(myModel.dmg);
  S.player = {
    model: myModel,
    def: S.garage.tunedDef(myModel.def),
    veh: null,
    pos: myModel.group.position,
    yaw,
    speed: 0,
    health: 100,
    radius: myModel.dims.width * 0.5,
    flipT: 0,
    lastHit: 0,
  };
  const peerId = info && info.car;
  let pm = S.models.filter((m) => m !== myModel).find((m) => m.def.id === peerId);
  if (!pm) pm = S.models[(S.selected + 3) % S.models.length];
  if (pm === myModel) pm = S.models[(S.selected + 1) % S.models.length];
  dropParkedBody(pm);
  if (S.damage) S.damage.reset(pm.dmg);
  pm.group.position.set(0, 0.1, -24);
  S.lanMatch.peerModel = pm;
  S.mode = 'play';
  S.paused = false;
  hideScreens();
  $('hud').classList.remove('hidden');
  $('controls').classList.remove('hidden');
  $('carNameHud').textContent = myModel.def.name + ' · ' + myModel.def.en;
  S.camera.position.set(spawn.x, 5, spawn.z + 9);
  S.battle = { t: 0, limit: 0, mode: 'lan', over: false, killed: 0 };
}

function lanPack(id, model, speed) {
  const p = model.group.position;
  const q = model.group.quaternion;
  return {
    id,
    p: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
    q: [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3), +q.w.toFixed(3)],
    hp: Math.round(model.dmg ? model.dmg.health : 100),
    sp: +speed.toFixed(1),
  };
}

function lanTick(dt) {
  const L = S.lanMatch;
  if (!L || !S.lan) return;
  if (L.role === 'host') {
    if (L.peer) {
      const i = S.lan.remoteInput;
      if (!L.peer.dead) S.physics.setInput(L.peer.veh, i.th, i.br, i.st, !!i.hb);
      S.physics.sync(L.peer.veh);
      if (L.peer.model.dmg && L.peer.model.dmg.health <= 0) L.peer.dead = true;
    }
    L.snapT += dt;
    if (L.snapT >= 0.07 && S.lan.connected) {
      L.snapT = 0;
      const cars = [lanPack('h', S.player.model, S.player.speed)];
      if (L.peer) cars.push(lanPack('g', L.peer.model, S.physics.speedOf(L.peer.veh)));
      S.lan.send({ t: 'snap', cars });
    }
  } else {
    L.inT += dt;
    if (L.inT >= 0.033) {
      L.inT = 0;
      const i = L.input;
      S.lan.send({ t: 'in', th: i.th, br: i.br, st: i.st, hb: i.hb ? 1 : 0 });
    }
  }
}

function lanPeerMessage(m) {
  const L = S.lanMatch;
  if (!m) return;
  if (m.t === 'hello') {
    if (L && L.role === 'guest' && m.car && L.peerModel && L.peerModel.def.id !== m.car) {
      const pm = S.models.filter((x) => x !== S.player.model).find((x) => x.def.id === m.car);
      if (pm) {
        dropParkedBody(pm);
        if (S.damage) S.damage.reset(pm.dmg);
        pm.group.position.copy(L.peerModel.group.position);
        pm.group.quaternion.copy(L.peerModel.group.quaternion);
        L.peerModel = pm;
      }
    }
    return;
  }
  if (m.t === 'snap' && L && L.role === 'guest' && Array.isArray(m.cars)) {
    m.cars.forEach((c) => {
      const model = c.id === 'g' ? S.player.model : L.peerModel;
      if (!model) return;
      model.group.position.set(c.p[0], c.p[1], c.p[2]);
      model.group.quaternion.set(c.q[0], c.q[1], c.q[2], c.q[3]);
      if (model.dmg) model.dmg.health = c.hp;
      if (c.id === 'g') {
        const q = model.group.quaternion;
        S.player.yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
        S.player.speed = c.sp || 0;
        S.player.health = c.hp;
        if (c.hp <= 0 && !L.deadShown) {
          L.deadShown = true;
          carDestroyed();
        }
      }
    });
  }
}

function animate() {
  requestAnimationFrame(animate);
  let dt = Math.min(S.clock.getDelta(), 0.06);
  S.fps = S.quality.tick(dt);
  if (S.slowT > 0) {
    S.slowT -= dt;
    dt *= 0.42;
  }
  if (S.mode === 'play') {
    if (!S.paused) updateDrive(dt);
  } else {
    updateShowcase(dt);
    updateDust(dt);
    if (S.audio.eng) S.audio.setEngine(0.06, 0, false);
    S.audio.setSkid(0);
  }
  if (S.arena) S.arena.update(dt);
  if (S.lanMatch) lanTick(dt);
  if (S.damage) S.damage.update(dt);
  if (S.weapons) updateWeapons(dt);
  if (S.mounts && S.mode === 'play' && S.player && S.player.def) {
    S.mounts.update(dt, S.player, combatTargets(), S.player.def.weapons || []);
  }
  if (S.mode === 'play' && !S.paused) {
    updateBattle(dt);
    updateHud(dt);
  }
  S.renderer.render(S.scene, S.camera);
}

boot().catch((err) => {
  const el = $('loaderErr');
  if (el) el.textContent = 'فشل التحميل: ' + (err && err.message ? err.message : err);
  window.__bootError = String(err && err.stack ? err.stack : err);
});
