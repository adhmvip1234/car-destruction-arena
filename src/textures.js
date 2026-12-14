// Procedural textures - no external image assets, everything drawn on canvas at load.
import * as THREE from 'three';

const cache = new Map();

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mkCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function toTex(canvas, repeat, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function grain(g, size, rnd, amount, alpha) {
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  if (alpha) {
    g.globalAlpha = 1;
  }
}

function blotches(g, size, rnd, count, colors, maxR, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = maxR * (0.2 + rnd());
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const col = colors[(rnd() * colors.length) | 0];
    grd.addColorStop(0, col.replace('ALPHA', String(alpha)));
    grd.addColorStop(1, col.replace('ALPHA', '0'));
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
}

function cracks(g, size, rnd, count, color, width) {
  g.strokeStyle = color;
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    let x = rnd() * size;
    let y = rnd() * size;
    let ang = rnd() * Math.PI * 2;
    g.lineWidth = width * (0.5 + rnd());
    g.beginPath();
    g.moveTo(x, y);
    const steps = 6 + ((rnd() * 10) | 0);
    for (let s = 0; s < steps; s++) {
      ang += (rnd() - 0.5) * 1.1;
      const len = size * (0.008 + rnd() * 0.03);
      x += Math.cos(ang) * len;
      y += Math.sin(ang) * len;
      g.lineTo(x, y);
      if (rnd() > 0.75) {
        g.moveTo(x, y);
        const ba = ang + (rnd() - 0.5) * 2;
        g.lineTo(x + Math.cos(ba) * len * 0.8, y + Math.sin(ba) * len * 0.8);
        g.moveTo(x, y);
      }
    }
    g.stroke();
  }
}

export function floorTexture(size) {
  const key = 'floor' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(20261214);
  g.fillStyle = '#8a8782';
  g.fillRect(0, 0, size, size);
  blotches(g, size, rnd, 90, ['rgba(120,116,110,ALPHA)', 'rgba(160,157,150,ALPHA)', 'rgba(96,92,88,ALPHA)'], size * 0.14, 0.5);
  // pour patches
  for (let i = 0; i < 26; i++) {
    const w = size * (0.08 + rnd() * 0.22);
    const h = size * (0.08 + rnd() * 0.22);
    g.fillStyle = rnd() > 0.5 ? 'rgba(146,142,135,0.35)' : 'rgba(108,104,99,0.35)';
    g.fillRect(rnd() * size, rnd() * size, w, h);
  }
  grain(g, size, rnd, 26);
  // oil stains
  blotches(g, size, rnd, 22, ['rgba(38,34,30,ALPHA)', 'rgba(56,50,44,ALPHA)'], size * 0.07, 0.55);
  // cracks
  cracks(g, size, rnd, 26, 'rgba(42,40,38,0.85)', Math.max(1, size / 420));
  cracks(g, size, rnd, 14, 'rgba(60,57,54,0.6)', Math.max(1, size / 700));
  // expansion joints
  g.strokeStyle = 'rgba(60,58,55,0.75)';
  g.lineWidth = Math.max(1.5, size / 300);
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo((size / 4) * i, 0);
    g.lineTo((size / 4) * i, size);
    g.stroke();
    g.beginPath();
    g.moveTo(0, (size / 4) * i);
    g.lineTo(size, (size / 4) * i);
    g.stroke();
  }
  // scuffs
  for (let i = 0; i < 40; i++) {
    g.strokeStyle = 'rgba(40,38,36,' + (0.08 + rnd() * 0.12).toFixed(2) + ')';
    g.lineWidth = 1 + rnd() * 4;
    g.beginPath();
    const x = rnd() * size;
    const y = rnd() * size;
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * size * 0.2, y + (rnd() - 0.5) * size * 0.2);
    g.stroke();
  }
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function concreteWallTexture(size) {
  const key = 'wall' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(7712);
  g.fillStyle = '#9a978f';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = 'rgba(0,0,0,' + (0.02 + rnd() * 0.04).toFixed(2) + ')';
    g.fillRect(0, (size / 5) * i, size, 2);
  }
  blotches(g, size, rnd, 60, ['rgba(130,126,118,ALPHA)', 'rgba(170,166,158,ALPHA)', 'rgba(90,86,80,ALPHA)'], size * 0.12, 0.4);
  grain(g, size, rnd, 22);
  cracks(g, size, rnd, 10, 'rgba(58,55,52,0.7)', Math.max(1, size / 500));
  // rust streaks
  for (let i = 0; i < 14; i++) {
    const x = rnd() * size;
    const w = size * 0.01 + rnd() * size * 0.02;
    const grd = g.createLinearGradient(0, 0, 0, size);
    grd.addColorStop(0, 'rgba(120,70,40,0.35)');
    grd.addColorStop(1, 'rgba(120,70,40,0)');
    g.fillStyle = grd;
    g.fillRect(x, rnd() * size * 0.4, w, size * 0.6);
  }
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function metalTexture(size) {
  const key = 'metal' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(4242);
  g.fillStyle = '#7f848b';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = 'rgba(' + (100 + rnd() * 60 | 0) + ',' + (104 + rnd() * 60 | 0) + ',' + (110 + rnd() * 60 | 0) + ',0.25)';
    g.fillRect(0, rnd() * size, size, 1 + rnd() * 3);
  }
  blotches(g, size, rnd, 26, ['rgba(140,86,50,ALPHA)', 'rgba(80,70,60,ALPHA)'], size * 0.08, 0.5);
  grain(g, size, rnd, 18);
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function hazardTexture(size) {
  const key = 'hazard' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(991);
  g.fillStyle = '#d9a10c';
  g.fillRect(0, 0, size, size);
  g.fillStyle = '#1a1a1c';
  const band = size / 8;
  g.save();
  g.translate(-size, 0);
  for (let i = -size; i < size * 2; i += band * 2) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + band, 0);
    g.lineTo(i + band + size, size);
    g.lineTo(i + size, size);
    g.closePath();
    g.fill();
  }
  g.restore();
  // wear
  for (let i = 0; i < 120; i++) {
    g.fillStyle = 'rgba(60,56,50,' + (0.05 + rnd() * 0.2).toFixed(2) + ')';
    g.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 10, 1 + rnd() * 5);
  }
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function woodTexture(size) {
  const key = 'wood' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(5150);
  g.fillStyle = '#8d6234';
  g.fillRect(0, 0, size, size);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const y = (size / planks) * i;
    g.fillStyle = 'rgba(' + (120 + rnd() * 40 | 0) + ',' + (84 + rnd() * 30 | 0) + ',' + (46 + rnd() * 24 | 0) + ',1)';
    g.fillRect(0, y + 2, size, size / planks - 4);
    // grain
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = 'rgba(70,46,24,' + (0.05 + rnd() * 0.15).toFixed(2) + ')';
      g.lineWidth = 1;
      g.beginPath();
      const yy = y + 4 + rnd() * (size / planks - 8);
      g.moveTo(0, yy);
      g.bezierCurveTo(size * 0.3, yy + (rnd() - 0.5) * 6, size * 0.6, yy + (rnd() - 0.5) * 6, size, yy);
      g.stroke();
    }
    // nails
    g.fillStyle = 'rgba(40,36,32,0.8)';
    for (let n = 0; n < 4; n++) {
      g.beginPath();
      g.arc(8 + rnd() * (size - 16), y + 8 + rnd() * (size / planks - 16), 2, 0, 6.28);
      g.fill();
    }
  }
  // stencil marks
  g.fillStyle = 'rgba(30,30,30,0.5)';
  g.font = 'bold ' + Math.round(size / 8) + 'px sans-serif';
  g.fillText('C.D.A', size * 0.18, size * 0.62);
  grain(g, size, rnd, 14);
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function rubberTexture(size) {
  const key = 'rubber' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(3131);
  g.fillStyle = '#17181a';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = 'rgba(' + (30 + rnd() * 30 | 0) + ',' + (30 + rnd() * 30 | 0) + ',' + (32 + rnd() * 30 | 0) + ',0.5)';
    g.fillRect(rnd() * size, rnd() * size, 2 + rnd() * 6, 2 + rnd() * 6);
  }
  grain(g, size, rnd, 12);
  const t = toTex(c, 1);
  cache.set(key, t);
  return t;
}

export function dustSprite(size) {
  const key = 'dust' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(210,196,170,0.85)');
  grd.addColorStop(0.45, 'rgba(190,175,150,0.35)');
  grd.addColorStop(1, 'rgba(180,165,140,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

export function smokeSprite(size) {
  const key = 'smoke' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(808);
  for (let i = 0; i < 26; i++) {
    const x = size / 2 + (rnd() - 0.5) * size * 0.4;
    const y = size / 2 + (rnd() - 0.5) * size * 0.4;
    const r = size * (0.12 + rnd() * 0.22);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(90,88,86,0.22)');
    grd.addColorStop(1, 'rgba(70,68,66,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, 6.28);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

export function splatTexture(size) {
  const key = 'splat' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const rnd = rng(4242);
  g.clearRect(0, 0, size, size);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.22, 0, 6.3);
  g.fill();
  for (let i = 0; i < 12; i++) {
    const a = rnd() * 6.28;
    const d = size * (0.18 + rnd() * 0.26);
    const r = size * (0.03 + rnd() * 0.09);
    g.beginPath();
    g.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, r, 0, 6.3);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

export function skidTexture(size) {
  const key = 'skid' + size;
  if (cache.has(key)) return cache.get(key);
  const c = mkCanvas(size);
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, size);
  grd.addColorStop(0, 'rgba(20,18,16,0)');
  grd.addColorStop(0.15, 'rgba(20,18,16,0.75)');
  grd.addColorStop(0.85, 'rgba(20,18,16,0.75)');
  grd.addColorStop(1, 'rgba(20,18,16,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

export function disposeAll() {
  cache.forEach((t) => t.dispose());
  cache.clear();
}
