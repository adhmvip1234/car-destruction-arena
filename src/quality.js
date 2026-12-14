// Quality presets + automatic detection tuned for weak Android phones (2 GB RAM).
export const PRESETS = {
  low: {
    name: 'منخفضة',
    pixelRatio: 1,
    shadows: false,
    shadowSize: 512,
    texSize: 256,
    antialias: false,
    dust: 0,
    smoke: 1,
    tyres: 26,
    barrels: 14,
    crates: 16,
    barriers: 12,
    towers: true,
    spotlights: 0,
    suspension: false,
    fogDensity: 0.012,
    wheelSegments: 12,
    carSegments: 1,
  },
  medium: {
    name: 'متوسطة',
    pixelRatio: 1.25,
    shadows: true,
    shadowSize: 1024,
    texSize: 512,
    antialias: false,
    dust: 140,
    smoke: 2,
    tyres: 40,
    barrels: 20,
    crates: 26,
    barriers: 18,
    towers: true,
    spotlights: 0,
    suspension: true,
    fogDensity: 0.009,
    wheelSegments: 14,
    carSegments: 2,
  },
  high: {
    name: 'عالية',
    pixelRatio: 1.5,
    shadows: true,
    shadowSize: 1536,
    texSize: 1024,
    antialias: true,
    dust: 260,
    smoke: 3,
    tyres: 54,
    barrels: 26,
    crates: 34,
    barriers: 24,
    towers: true,
    spotlights: 2,
    suspension: true,
    fogDensity: 0.0075,
    wheelSegments: 18,
    carSegments: 2,
  },
  ultra: {
    name: 'فائقة',
    pixelRatio: 2,
    shadows: true,
    shadowSize: 2048,
    texSize: 1024,
    antialias: true,
    dust: 380,
    smoke: 4,
    tyres: 70,
    barrels: 32,
    crates: 44,
    barriers: 30,
    towers: true,
    spotlights: 4,
    suspension: true,
    fogDensity: 0.0065,
    wheelSegments: 22,
    carSegments: 3,
  },
};

export function detectStartingLevel() {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  const dpr = window.devicePixelRatio || 1;
  const small = Math.min(window.innerWidth, window.innerHeight) < 420;
  if (mem <= 2 || cores <= 4) return small || dpr >= 2.5 ? 'low' : 'medium';
  if (mem <= 4) return 'medium';
  return 'high';
}

export class QualityManager {
  constructor() {
    this.mode = 'auto';
    this.level = detectStartingLevel();
    this.frames = 0;
    this.time = 0;
    this.samples = [];
    this.autoDone = 0;
    this.fps = 60;
    this.listeners = [];
  }

  get preset() {
    return PRESETS[this.level];
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  set(mode) {
    this.mode = mode;
    if (mode !== 'auto') {
      this.level = mode;
    } else {
      this.level = detectStartingLevel();
    }
    this.frames = 0;
    this.time = 0;
    this.autoDone = 0;
    this.listeners.forEach((fn) => fn(this.level, this.mode));
    return this.level;
  }

  // Called every frame. In auto mode it measures real frame time and steps the
  // level down when the phone cannot hold the frame rate.
  tick(dt) {
    this.time += dt;
    this.frames++;
    if (this.time >= 0.5) {
      this.fps = this.frames / this.time;
      this.frames = 0;
      this.time = 0;
      if (this.mode === 'auto' && this.autoDone < 3 && this.fps > 0) {
        if (this.fps < 26 && this.level !== 'low') {
          const order = ['ultra', 'high', 'medium', 'low'];
          this.level = order[Math.min(order.indexOf(this.level) + 1, order.length - 1)];
          this.autoDone++;
          this.listeners.forEach((fn) => fn(this.level, this.mode));
        } else if (this.fps > 55 && this.level === 'low') {
          this.level = 'medium';
          this.autoDone++;
          this.listeners.forEach((fn) => fn(this.level, this.mode));
        } else {
          this.autoDone++;
        }
      }
    }
    return this.fps;
  }
}
