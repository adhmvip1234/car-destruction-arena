// Coins, per-car upgrades, colours and repairs. Saved on the phone so his
// progress survives closing the game.
const KEY = 'cda-garage-v1';

export const UPGRADES = {
  armor: { name: 'دروع', desc: 'تقلل الضرر الواصل', prices: [120, 260, 450], max: 3 },
  engine: { name: 'محرك', desc: 'سرعة وقوة أعلى', prices: [150, 300, 520], max: 3 },
  tyres: { name: 'إطارات', desc: 'تماسك وفرملة أحسن', prices: [90, 200, 360], max: 3 },
  nitro: { name: 'نيترو', desc: 'دفعة أقوى', prices: [110, 240, 420], max: 3 },
  bumper: { name: 'صدام مدرع', desc: 'صدمة أقوى وضرر أقل من قدام', prices: [130, 270, 460], max: 3 },
  glass: { name: 'حماية زجاج', desc: 'الزجاج يستحمل أكتر', prices: [80, 180, 320], max: 3 },
  paint: { name: 'مدفع الطلاء', desc: 'ضرر أعلى وشحن أسرع', prices: [140, 280, 480], max: 3 },
  smoke: { name: 'قاذف الدخان', desc: 'سحابة أكبر وبتقعد أطول', prices: [100, 220, 400], max: 3 },
};

export const COLORS = [0xd21f3c, 0x2b4d86, 0xd9761b, 0x5b6b4f, 0x6c2b8f, 0xe8c02a, 0x1c1f24, 0xdedede];

function blank() {
  return { coins: 400, cars: {} };
}

export class Garage {
  constructor() {
    this.state = blank();
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.coins === 'number') this.state = parsed;
      }
    } catch (e) {
      this.state = blank();
    }
    if (!this.state.cars) this.state.cars = {};
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state));
    } catch (e) {
      /* storage full or blocked: progress just does not persist */
    }
  }

  car(id) {
    if (!this.state.cars[id]) {
      this.state.cars[id] = { color: null, armor: 0, engine: 0, tyres: 0, nitro: 0, health: 100, weapons: [] };
    }
    return this.state.cars[id];
  }

  coins() {
    return this.state.coins;
  }

  addCoins(n) {
    this.state.coins = Math.max(0, this.state.coins + Math.round(n));
    this.save();
  }

  price(id, key) {
    const u = UPGRADES[key];
    const lvl = this.car(id)[key] || 0;
    if (lvl >= u.max) return null;
    return u.prices[lvl];
  }

  buy(id, key) {
    const u = UPGRADES[key];
    const c = this.car(id);
    const lvl = c[key] || 0;
    if (lvl >= u.max) return { ok: false, reason: 'max' };
    const price = u.prices[lvl];
    if (this.state.coins < price) return { ok: false, reason: 'coins' };
    this.state.coins -= price;
    c[key] = lvl + 1;
    this.save();
    return { ok: true, level: lvl + 1 };
  }

  // ---- weapons bought with coins and bolted onto the car ----
  weapons(id) {
    const c = this.car(id);
    if (!Array.isArray(c.weapons)) c.weapons = [];
    return c.weapons;
  }

  hasWeapon(id, wid) {
    return this.weapons(id).indexOf(wid) >= 0;
  }

  buyWeapon(id, wid, price) {
    if (this.hasWeapon(id, wid)) return { ok: false, reason: 'owned' };
    if (this.state.coins < price) return { ok: false, reason: 'coins' };
    this.state.coins -= price;
    this.weapons(id).push(wid);
    this.save();
    return { ok: true };
  }

  setColor(id, hex) {
    this.car(id).color = hex;
    this.save();
  }

  repairCost(id) {
    const c = this.car(id);
    const missing = Math.max(0, 100 - (c.health == null ? 100 : c.health));
    return Math.ceil(missing * 2);
  }

  repair(id) {
    const cost = this.repairCost(id);
    if (cost <= 0) return { ok: false, reason: 'fine' };
    if (this.state.coins < cost) return { ok: false, reason: 'coins' };
    this.state.coins -= cost;
    this.car(id).health = 100;
    this.save();
    return { ok: true };
  }

  setHealth(id, health) {
    this.car(id).health = Math.max(0, Math.min(100, health));
    this.save();
  }

  // a copy of the car definition with the bought upgrades applied
  tunedDef(def) {
    const c = this.car(def.id);
    const out = Object.assign({}, def);
    out.stats = Object.assign({}, def.stats);
    out.maxSpeed = def.maxSpeed * (1 + 0.09 * (c.engine || 0));
    out.power = def.power * (1 + 0.1 * (c.engine || 0));
    out.tyreGrip = 1 + 0.12 * (c.tyres || 0);
    out.nitroBoost = 1 + 0.12 * (c.nitro || 0);
    out.armorMul = 1 - 0.15 * (c.armor || 0);
    out.massMul = 1 + 0.1 * (c.bumper || 0);
    out.frontArmor = 1 - 0.18 * (c.bumper || 0);
    out.glassThreshold = Math.max(12, 45 - 11 * (c.glass || 0));
    out.paintCd = 4 - 0.7 * (c.paint || 0);
    out.paintDmg = 5 + 3 * (c.paint || 0);
    out.smokeCd = 12 - 2 * (c.smoke || 0);
    out.smokeLife = 8 + 1.5 * (c.smoke || 0);
    out.smokeR = 7.5 + 1.2 * (c.smoke || 0);
    out.color = c.color == null ? def.color : c.color;
    out.weapons = Array.isArray(c.weapons) ? c.weapons.slice() : [];
    return out;
  }
}
