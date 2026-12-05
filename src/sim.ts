/** Pocket Heist simulation. Movement, timers, and vision all scale by dt seconds. */

export const WORLD_W = 800;
export const WORLD_H = 450;
export const MAX_DT = 1 / 30;
export const PLAYER_R = 12;
export const GUARD_SPEED = 62;
export const LOOT_RANGE = 26;
export const SPOT_RANGE = 42;

export const UPGRADE_IDS = ["speed", "bag", "stealth", "grab", "lives"] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];

export const MAX_RANK: Record<UpgradeId, number> = {
  speed: 5,
  bag: 4,
  stealth: 5,
  grab: 5,
  lives: 3,
};

const COST_BASE: Record<UpgradeId, number> = {
  speed: 16,
  bag: 20,
  stealth: 18,
  grab: 14,
  lives: 28,
};

export const COUPON_COST = 36;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SaveData {
  v: 1;
  coins: number;
  ranks: Record<UpgradeId, number>;
  coupons: number;
  banks: number;
  best: number;
  muted: boolean;
}

export interface Loot {
  id: string;
  name: string;
  value: number;
  x: number;
  y: number;
}

export interface BagItem {
  id: string;
  name: string;
  value: number;
}

export interface StepInput {
  x: number;
  y: number;
  grabHeld: boolean;
  grabPressed: boolean;
}

export type SimEvent =
  | { type: "grabbed"; name: string; value: number; x: number; y: number }
  | { type: "full" }
  | { type: "bank"; haul: number; names: string }
  | { type: "shop" }
  | { type: "alert"; x: number; y: number }
  | { type: "caught"; x: number; y: number };

export interface Sim {
  player: { x: number; y: number; facing: number };
  guard: { x: number; y: number; facing: number; index: number; pause: number };
  loots: Loot[];
  bag: BagItem[];
  suspicion: number;
  lives: number;
  invuln: number;
  grabId: string | null;
  grabT: number;
  time: number;
  lock: number;
  fullLatch: boolean;
  caughtLatch: boolean;
  coins: number;
  ranks: Record<UpgradeId, number>;
  coupons: number;
  banks: number;
  best: number;
  muted: boolean;
}

export const SPAWN = { x: 104, y: 260 };
export const SLIP_SPAWN = { x: 340, y: 78 };
export const CHEST = { x: 78, y: 392 };
export const BOARD = { x: 104, y: 78 };

export const PATROL = [
  { x: 270, y: 360 },
  { x: 470, y: 360 },
  { x: 470, y: 400 },
  { x: 270, y: 400 },
];

const LOOT_TABLE: Loot[] = [
  { id: "gumball", name: "Gumball", value: 6, x: 300, y: 248 },
  { id: "comic", name: "Comic", value: 11, x: 430, y: 236 },
  { id: "cocoa", name: "Cocoa tin", value: 8, x: 236, y: 330 },
  { id: "watch", name: "Pocket watch", value: 24, x: 670, y: 150 },
  { id: "fob", name: "Key fob", value: 14, x: 640, y: 280 },
  { id: "caps", name: "Bottle caps", value: 4, x: 730, y: 240 },
];

export function defaultSave(): SaveData {
  return {
    v: 1,
    coins: 0,
    ranks: { speed: 0, bag: 0, stealth: 0, grab: 0, lives: 0 },
    coupons: 0,
    banks: 0,
    best: 0,
    muted: false,
  };
}

function clampInt(value: unknown, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function normalizeSave(input: unknown): SaveData {
  const save = defaultSave();
  if (!input || typeof input !== "object") return save;
  const o = input as Partial<SaveData> & { ranks?: Partial<Record<UpgradeId, unknown>> };
  save.coins = clampInt(o.coins, 0, 999999);
  save.coupons = clampInt(o.coupons, 0, 99);
  save.banks = clampInt(o.banks, 0, 999999);
  save.best = clampInt(o.best, 0, 999999);
  save.muted = Boolean(o.muted);
  for (const id of UPGRADE_IDS) {
    save.ranks[id] = clampInt(o.ranks?.[id], 0, MAX_RANK[id]);
  }
  return save;
}

export function upgradeCost(id: UpgradeId, currentRank: number): number {
  return Math.round(COST_BASE[id] * Math.pow(1.7, currentRank));
}

export function speedOf(rank: number): number {
  return 96 + rank * 14;
}

export function bagSlots(rank: number): number {
  return 2 + rank;
}

export function grabTime(rank: number): number {
  return 1.05 - rank * 0.15;
}

export function coneRange(rank: number): number {
  return 168 - rank * 16;
}

export function coneHalf(rank: number): number {
  return 0.62 - rank * 0.055;
}

export function maxLives(rank: number): number {
  return 1 + rank;
}

export function haulValue(bag: { value: number }[]): number {
  return bag.reduce((sum, item) => sum + item.value, 0);
}

/** Offer a double on the 2nd, 5th, 8th… bank, and only for a real haul. */
export function shouldOfferDouble(banksBefore: number, haul: number): boolean {
  return haul >= 12 && banksBefore % 3 === 1;
}

export function doubleCoinCost(haul: number): number {
  return Math.max(8, Math.round(haul * 0.45));
}

export function buildSolids(): Rect[] {
  return [
    { x: 0, y: 0, w: 800, h: 18 },
    { x: 0, y: 432, w: 800, h: 18 },
    { x: 0, y: 0, w: 18, h: 450 },
    { x: 782, y: 0, w: 18, h: 450 },
    { x: 190, y: 18, w: 18, h: 14 },
    { x: 190, y: 108, w: 18, h: 112 },
    { x: 190, y: 308, w: 18, h: 124 },
    { x: 208, y: 148, w: 42, h: 18 },
    { x: 330, y: 148, w: 218, h: 18 },
    { x: 530, y: 18, w: 18, h: 18 },
    { x: 530, y: 108, w: 18, h: 132 },
    { x: 530, y: 320, w: 18, h: 112 },
    { x: 250, y: 196, w: 110, h: 22 },
    { x: 380, y: 270, w: 90, h: 22 },
    { x: 600, y: 70, w: 44, h: 44 },
    { x: 690, y: 320, w: 48, h: 40 },
  ];
}

export function roomAt(x: number, y: number): "den" | "hall" | "shop" | "stock" | "door" {
  if (x < 190) return "den";
  if (x >= 548) return "stock";
  if (y < 148) return "hall";
  if (y >= 166) return "shop";
  return "door";
}

export function restock(sim: Sim): void {
  sim.loots = LOOT_TABLE.map((loot) => ({ ...loot }));
}

export function createSim(save: SaveData): Sim {
  const sim: Sim = {
    player: { x: SPAWN.x, y: SPAWN.y, facing: 0 },
    guard: { x: PATROL[0].x, y: PATROL[0].y, facing: 0, index: 0, pause: 0.35 },
    loots: [],
    bag: [],
    suspicion: 0,
    lives: maxLives(save.ranks.lives),
    invuln: 0,
    grabId: null,
    grabT: 0,
    time: 0,
    lock: 0,
    fullLatch: false,
    caughtLatch: false,
    coins: save.coins,
    ranks: { ...save.ranks },
    coupons: save.coupons,
    banks: save.banks,
    best: save.best,
    muted: save.muted,
  };
  restock(sim);
  return sim;
}

export function toSave(sim: Sim): SaveData {
  return {
    v: 1,
    coins: sim.coins,
    ranks: { ...sim.ranks },
    coupons: sim.coupons,
    banks: sim.banks,
    best: sim.best,
    muted: sim.muted,
  };
}

function pushOut(cx: number, cy: number, rad: number, rect: Rect): { x: number; y: number } | null {
  const left = rect.x;
  const right = rect.x + rect.w;
  const top = rect.y;
  const bot = rect.y + rect.h;
  const nx = Math.max(left, Math.min(cx, right));
  const ny = Math.max(top, Math.min(cy, bot));
  const dx = cx - nx;
  const dy = cy - ny;
  const d2 = dx * dx + dy * dy;
  if (d2 > rad * rad) return null;
  if (d2 < 1e-8) {
    const pl = cx - left;
    const pr = right - cx;
    const pt = cy - top;
    const pb = bot - cy;
    const m = Math.min(pl, pr, pt, pb);
    if (m === pl) return { x: left - rad, y: cy };
    if (m === pr) return { x: right + rad, y: cy };
    if (m === pt) return { x: cx, y: top - rad };
    return { x: cx, y: bot + rad };
  }
  const d = Math.sqrt(d2);
  const k = (rad - d) / d;
  return { x: cx + dx * k, y: cy + dy * k };
}

function separate(x: number, y: number, solids: Rect[]): { x: number; y: number } {
  for (let pass = 0; pass < 2; pass += 1) {
    for (const solid of solids) {
      const next = pushOut(x, y, PLAYER_R, solid);
      if (next) {
        x = next.x;
        y = next.y;
      }
    }
  }
  return { x, y };
}

function moveCircle(x: number, y: number, dx: number, dy: number, solids: Rect[]): { x: number; y: number } {
  x += dx;
  const afterX = separate(x, y, solids);
  x = afterX.x;
  y = afterX.y;
  y += dy;
  return separate(x, y, solids);
}

function orient(a: number): number {
  let ang = a;
  while (ang > Math.PI) ang -= Math.PI * 2;
  while (ang < -Math.PI) ang += Math.PI * 2;
  return ang;
}

export function segHitsRect(x1: number, y1: number, x2: number, y2: number, rect: Rect): boolean {
  if (x1 >= rect.x && x1 <= rect.x + rect.w && y1 >= rect.y && y1 <= rect.y + rect.h) return true;
  if (x2 >= rect.x && x2 <= rect.x + rect.w && y2 >= rect.y && y2 <= rect.y + rect.h) return true;
  const edges: [number, number, number, number][] = [
    [rect.x, rect.y, rect.x + rect.w, rect.y],
    [rect.x, rect.y + rect.h, rect.x + rect.w, rect.y + rect.h],
    [rect.x, rect.y, rect.x, rect.y + rect.h],
    [rect.x + rect.w, rect.y, rect.x + rect.w, rect.y + rect.h],
  ];
  return edges.some(([cx, cy, dx, dy]) => segmentsCross(x1, y1, x2, y2, cx, cy, dx, dy));
}

function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export function canSee(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  facing: number,
  range: number,
  half: number,
  solids: Rect[],
): boolean {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist < 22) return true;
  if (dist > range) return false;
  if (Math.abs(orient(Math.atan2(dy, dx) - facing)) > half) return false;
  return !solids.some((solid) => segHitsRect(fromX, fromY, toX, toY, solid));
}

function nearestLoot(sim: Sim): Loot | null {
  let best: Loot | null = null;
  let bestD = LOOT_RANGE;
  for (const loot of sim.loots) {
    const d = Math.hypot(loot.x - sim.player.x, loot.y - sim.player.y);
    if (d <= bestD) {
      best = loot;
      bestD = d;
    }
  }
  return best;
}

function stepGuard(sim: Sim, dt: number): void {
  if (sim.guard.pause > 0) {
    sim.guard.pause -= dt;
    return;
  }
  const target = PATROL[sim.guard.index];
  const dx = target.x - sim.guard.x;
  const dy = target.y - sim.guard.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) {
    sim.guard.x = target.x;
    sim.guard.y = target.y;
    sim.guard.index = (sim.guard.index + 1) % PATROL.length;
    sim.guard.pause = 0.45;
    const next = PATROL[sim.guard.index];
    sim.guard.facing = Math.atan2(next.y - sim.guard.y, next.x - sim.guard.x);
    return;
  }
  const step = Math.min(dist, GUARD_SPEED * dt);
  sim.guard.x += (dx / dist) * step;
  sim.guard.y += (dy / dist) * step;
  sim.guard.facing = Math.atan2(dy, dx);
}

export function stepSim(sim: Sim, input: StepInput, dt: number): SimEvent[] {
  const h = Math.min(MAX_DT, Math.max(0, dt));
  const events: SimEvent[] = [];
  if (h <= 0) return events;
  sim.time += h;
  if (sim.lock > 0) sim.lock = Math.max(0, sim.lock - h);
  if (sim.invuln > 0) sim.invuln = Math.max(0, sim.invuln - h);

  let mx = input.x;
  let my = input.y;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }
  const speed = speedOf(sim.ranks.speed);
  if (mag > 0.01) sim.player.facing = Math.atan2(my, mx);
  const solids = buildSolids();
  const moved = moveCircle(sim.player.x, sim.player.y, mx * speed * h, my * speed * h, solids);
  sim.player.x = moved.x;
  sim.player.y = moved.y;

  stepGuard(sim, h);

  const slots = bagSlots(sim.ranks.bag);
  const loot = nearestLoot(sim);
  if (input.grabHeld && loot && sim.bag.length < slots) {
    sim.fullLatch = false;
    if (sim.grabId !== loot.id) {
      sim.grabId = loot.id;
      sim.grabT = 0;
    }
    sim.grabT += h;
    if (sim.grabT >= grabTime(sim.ranks.grab)) {
      sim.bag.push({ id: loot.id, name: loot.name, value: loot.value });
      sim.loots = sim.loots.filter((item) => item.id !== loot.id);
      events.push({ type: "grabbed", name: loot.name, value: loot.value, x: loot.x, y: loot.y });
      sim.grabId = null;
      sim.grabT = 0;
    }
  } else if (input.grabHeld && loot && sim.bag.length >= slots) {
    sim.grabId = null;
    sim.grabT = 0;
    if (!sim.fullLatch) {
      sim.fullLatch = true;
      events.push({ type: "full" });
    }
  } else {
    sim.grabId = null;
    sim.grabT = 0;
    if (!input.grabHeld) sim.fullLatch = false;
    if (input.grabPressed && sim.lock <= 0) {
      const chestD = Math.hypot(CHEST.x - sim.player.x, CHEST.y - sim.player.y);
      const boardD = Math.hypot(BOARD.x - sim.player.x, BOARD.y - sim.player.y);
      if (chestD <= SPOT_RANGE && sim.bag.length > 0) {
        events.push({ type: "bank", haul: haulValue(sim.bag), names: sim.bag.map((item) => item.name).join(", ") });
      } else if (boardD <= SPOT_RANGE) {
        events.push({ type: "shop" });
      }
    }
  }

  const range = coneRange(sim.ranks.stealth);
  const half = coneHalf(sim.ranks.stealth);
  const prev = sim.suspicion;
  if (sim.invuln > 0) {
    sim.suspicion = Math.max(0, sim.suspicion - 0.8 * h);
  } else {
    const dx = sim.player.x - sim.guard.x;
    const dy = sim.player.y - sim.guard.y;
    const dist = Math.hypot(dx, dy);
    const seen = canSee(sim.guard.x, sim.guard.y, sim.player.x, sim.player.y, sim.guard.facing, range, half, solids);
    let rate = -0.55;
    if (dist < 22) rate = 1.35;
    else if (seen) rate = 0.42 + 0.5 * (1 - dist / range);
    sim.suspicion = Math.max(0, Math.min(1, sim.suspicion + rate * h));
  }
  if (prev < 0.4 && sim.suspicion >= 0.4) {
    events.push({ type: "alert", x: sim.player.x, y: sim.player.y });
  }
  if (sim.suspicion >= 1 && !sim.caughtLatch) {
    sim.caughtLatch = true;
    events.push({ type: "caught", x: sim.player.x, y: sim.player.y });
  }
  return events;
}

export function grabProgress(sim: Sim): number {
  if (!sim.grabId) return 0;
  return Math.max(0, Math.min(1, sim.grabT / grabTime(sim.ranks.grab)));
}

export interface ControlOptions {
  environment: "local" | "crazygames" | "disabled" | "unknown";
  deviceType: string | null;
  query: string | null;
}

/** Touch controls follow CrazyGames device type. A query preview is ignored on CrazyGames. */
export function resolveControlScheme(opts: ControlOptions): "touch" | "keys" {
  if (opts.environment !== "crazygames" && (opts.query === "touch" || opts.query === "keys")) {
    return opts.query;
  }
  if (opts.deviceType === "mobile" || opts.deviceType === "tablet") return "touch";
  return "keys";
}
