import type { Juice } from "./juice";
import {
  BOARD,
  CHEST,
  WORLD_H,
  WORLD_W,
  buildSolids,
  canSee,
  coneHalf,
  coneRange,
  grabProgress,
  type Sim,
} from "./sim";

const DOORS = [
  { x: 190, y: 32, w: 18, h: 76, color: "#b78455" },
  { x: 190, y: 220, w: 18, h: 88, color: "#c9b48a" },
  { x: 250, y: 148, w: 80, h: 18, color: "#c9b48a" },
  { x: 530, y: 36, w: 18, h: 72, color: "#6d6178" },
  { x: 530, y: 240, w: 18, h: 80, color: "#6d6178" },
];

export function paintBoot(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = "#1a1020";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#f3e2c0";
  ctx.font = "700 28px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Pocket Heist", w / 2, h / 2);
  ctx.font = "16px Trebuchet MS, Segoe UI, sans-serif";
  ctx.fillStyle = "#e7d3c0";
  ctx.fillText("Loading the den…", w / 2, h / 2 + 32);
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  sim: Sim,
  juice: Juice,
): { x: number; y: number; w: number; h: number; scale: number } {
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = "#140e18";
  ctx.fillRect(0, 0, cssW, cssH);
  const scale = Math.min(cssW / WORLD_W, cssH / WORLD_H);
  const w = WORLD_W * scale;
  const h = WORLD_H * scale;
  const x = (cssW - w) / 2;
  const y = (cssH - h) / 2;
  const shake = juice.offset();
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x + shake.x, y + shake.y);
  ctx.scale(scale, scale);
  drawWorld(ctx, sim, juice);
  ctx.restore();
  return { x, y, w, h, scale };
}

function drawWorld(ctx: CanvasRenderingContext2D, sim: Sim, juice: Juice): void {
  drawFloor(ctx, 18, 18, 172, 414, "#c4895a", "plank");
  drawFloor(ctx, 208, 18, 322, 130, "#7d8b96", "brick");
  drawFloor(ctx, 208, 166, 322, 266, "#e4d2ae", "tile");
  drawFloor(ctx, 548, 18, 234, 414, "#4e425c", "board");
  for (const door of DOORS) {
    ctx.fillStyle = door.color;
    ctx.fillRect(door.x, door.y, door.w, door.h);
  }
  for (const solid of buildSolids()) {
    ctx.fillStyle = "#2a211c";
    ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
    ctx.fillStyle = "#4a3b30";
    ctx.fillRect(solid.x, solid.y, solid.w, 3);
  }
  drawFurniture(ctx);
  label(ctx, 104, 150, "DEN", "#5a371c");
  label(ctx, 360, 70, "HALL", "#1d242b");
  label(ctx, 320, 184, "NIBBLE NOOK", "#6a4a28");
  label(ctx, 470, 184, "SHOP", "#6a4a28");
  label(ctx, 660, 48, "STOCK", "#efe6f4");
  drawChest(ctx, sim.time);
  drawBoard(ctx);
  for (const loot of sim.loots) drawLoot(ctx, loot.id, loot.x, loot.y, sim.time);
  drawCone(ctx, sim);
  drawClerk(ctx, sim);
  drawRaccoon(ctx, sim);
  const progress = grabProgress(sim);
  if (progress > 0) {
    const loot = sim.loots.find((item) => item.id === sim.grabId);
    if (loot) drawRing(ctx, loot.x, loot.y, progress);
  }
  if (sim.suspicion > 0.05) drawBang(ctx, sim.player.x, sim.player.y - 28, sim.suspicion);
  for (const part of juice.parts) {
    ctx.globalAlpha = Math.max(0, part.life / part.max);
    ctx.fillStyle = part.color;
    ctx.beginPath();
    ctx.arc(part.x, part.y, part.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = "center";
  ctx.font = "700 14px Trebuchet MS, Segoe UI, sans-serif";
  for (const floater of juice.floats) {
    ctx.globalAlpha = Math.max(0, floater.life / floater.max);
    ctx.fillStyle = "#1b140f";
    ctx.fillText(floater.text, floater.x + 1, floater.y + 1);
    ctx.fillStyle = "#fff6d8";
    ctx.fillText(floater.text, floater.x, floater.y);
    ctx.globalAlpha = 1;
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, kind: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.globalAlpha = 0.18;
  if (kind === "plank") {
    ctx.strokeStyle = "#6b3d22";
    ctx.lineWidth = 2;
    for (let py = y; py < y + h; py += 18) {
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x + w, py);
      ctx.stroke();
    }
  } else if (kind === "tile") {
    ctx.strokeStyle = "#b89a6a";
    ctx.lineWidth = 1;
    for (let py = y; py < y + h; py += 28) {
      for (let px = x; px < x + w; px += 28) {
        ctx.strokeRect(px, py, 28, 28);
      }
    }
  } else if (kind === "brick") {
    ctx.strokeStyle = "#53616b";
    ctx.lineWidth = 1;
    for (let row = 0; row < h / 14; row += 1) {
      const shift = row % 2 ? 12 : 0;
      for (let px = x - 12 + shift; px < x + w; px += 24) {
        ctx.strokeRect(px, y + row * 14, 24, 14);
      }
    }
  } else {
    ctx.strokeStyle = "#2e2638";
    ctx.lineWidth = 2;
    for (let py = y; py < y + h; py += 22) {
      ctx.beginPath();
      ctx.moveTo(x, py);
      ctx.lineTo(x + w, py);
      ctx.stroke();
    }
  }
  ctx.restore();
  const lamp = ctx.createRadialGradient(x + w * 0.5, y + 30, 10, x + w * 0.5, y + h * 0.4, Math.max(w, h) * 0.7);
  lamp.addColorStop(0, "rgba(255, 236, 196, 0.18)");
  lamp.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = lamp;
  ctx.fillRect(x, y, w, h);
}

function drawFurniture(ctx: CanvasRenderingContext2D): void {
  shelf(ctx, 250, 196, 110);
  shelf(ctx, 380, 270, 90);
  crate(ctx, 600, 70, 44);
  crate(ctx, 690, 320, 48);
  ctx.fillStyle = "#8fd0ff";
  ctx.fillRect(748, 80, 22, 36);
  ctx.strokeStyle = "#d8f4ff";
  ctx.strokeRect(748, 80, 22, 36);
}

function shelf(ctx: CanvasRenderingContext2D, x: number, y: number, w: number): void {
  ctx.fillStyle = "#6b4228";
  ctx.fillRect(x, y, w, 22);
  ctx.fillStyle = "#8a5a36";
  ctx.fillRect(x, y, w, 5);
}

function crate(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = "#a56b3c";
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = "#6b3e1e";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 3, y + 3, s - 6, s - 6);
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 4);
  ctx.lineTo(x + s - 4, y + s - 4);
  ctx.moveTo(x + s - 4, y + 4);
  ctx.lineTo(x + 4, y + s - 4);
  ctx.stroke();
}

function label(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.72;
  ctx.font = "700 13px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawChest(ctx: CanvasRenderingContext2D, time: number): void {
  const bob = Math.sin(time * 3) * 1.2;
  ctx.save();
  ctx.translate(CHEST.x, CHEST.y + bob);
  ctx.fillStyle = "#7a3e22";
  roundRect(ctx, -18, -12, 36, 24, 4);
  ctx.fill();
  ctx.fillStyle = "#e2b33a";
  ctx.fillRect(-18, -2, 36, 4);
  ctx.beginPath();
  ctx.arc(0, -2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBoard(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.translate(BOARD.x, BOARD.y);
  ctx.fillStyle = "#8c5a32";
  roundRect(ctx, -22, -18, 44, 36, 3);
  ctx.fill();
  ctx.fillStyle = "#f4e7c4";
  ctx.fillRect(-16, -12, 14, 10);
  ctx.fillStyle = "#f7d0d0";
  ctx.fillRect(0, -10, 14, 16);
  ctx.fillStyle = "#d5ecff";
  ctx.fillRect(-14, 2, 18, 10);
  ctx.restore();
}

function drawLoot(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, time: number): void {
  const bob = Math.sin(time * 4 + x) * 1.5;
  ctx.save();
  ctx.translate(x, y + bob);
  if (id === "gumball") {
    ctx.fillStyle = "#ff5d8f";
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.arc(-2, -2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === "comic") {
    ctx.fillStyle = "#3c6fd6";
    ctx.fillRect(-9, -11, 18, 22);
    ctx.fillStyle = "#f2d15a";
    ctx.fillRect(-6, -7, 12, 4);
    ctx.fillStyle = "#fff";
    ctx.fillRect(-6, -1, 12, 2);
  } else if (id === "cocoa") {
    ctx.fillStyle = "#6b3418";
    roundRect(ctx, -8, -10, 16, 20, 3);
    ctx.fill();
    ctx.fillStyle = "#f0d7a2";
    ctx.fillRect(-8, -3, 16, 6);
  } else if (id === "watch") {
    ctx.fillStyle = "#e6c56a";
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff8e4";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2a211c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -4);
    ctx.moveTo(0, 0);
    ctx.lineTo(3, 1);
    ctx.stroke();
  } else if (id === "fob") {
    ctx.fillStyle = "#222";
    roundRect(ctx, -6, -10, 12, 16, 2);
    ctx.fill();
    ctx.fillStyle = "#d0d4dc";
    ctx.fillRect(-3, -6, 6, 4);
    ctx.beginPath();
    ctx.arc(0, 8, 3, 0, Math.PI * 2);
    ctx.strokeStyle = "#c0c4cc";
    ctx.stroke();
  } else {
    ctx.fillStyle = "#d24a3a";
    ctx.beginPath();
    ctx.arc(-4, 2, 5, 0, Math.PI * 2);
    ctx.arc(3, -1, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCone(ctx: CanvasRenderingContext2D, sim: Sim): void {
  const range = coneRange(sim.ranks.stealth);
  const half = coneHalf(sim.ranks.stealth);
  const solids = buildSolids();
  const rays = 16;
  ctx.beginPath();
  ctx.moveTo(sim.guard.x, sim.guard.y);
  for (let i = 0; i <= rays; i += 1) {
    const a = sim.guard.facing - half + (2 * half * i) / rays;
    const hit = cast(sim.guard.x, sim.guard.y, a, range, solids);
    ctx.lineTo(hit.x, hit.y);
  }
  ctx.closePath();
  const seen = canSee(
    sim.guard.x,
    sim.guard.y,
    sim.player.x,
    sim.player.y,
    sim.guard.facing,
    range,
    half,
    solids,
  );
  ctx.fillStyle = seen && sim.invuln <= 0 ? "rgba(255, 120, 80, 0.33)" : "rgba(255, 214, 120, 0.24)";
  ctx.fill();
}

function cast(x: number, y: number, angle: number, range: number, solids: ReturnType<typeof buildSolids>): { x: number; y: number } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let lo = 0;
  let hi = range;
  const endX = x + c * range;
  const endY = y + s * range;
  if (!solids.some((solid) => segmentBlocked(x, y, endX, endY, solid))) return { x: endX, y: endY };
  for (let i = 0; i < 8; i += 1) {
    const mid = (lo + hi) / 2;
    const mx = x + c * mid;
    const my = y + s * mid;
    if (solids.some((solid) => segmentBlocked(x, y, mx, my, solid))) hi = mid;
    else lo = mid;
  }
  return { x: x + c * lo, y: y + s * lo };
}

function segmentBlocked(x1: number, y1: number, x2: number, y2: number, solid: { x: number; y: number; w: number; h: number }): boolean {
  return (
    x2 >= solid.x &&
    x2 <= solid.x + solid.w &&
    y2 >= solid.y &&
    y2 <= solid.y + solid.h
  ) || lineCrosses(x1, y1, x2, y2, solid);
}

function lineCrosses(x1: number, y1: number, x2: number, y2: number, solid: { x: number; y: number; w: number; h: number }): boolean {
  const steps = 6;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    if (x >= solid.x && x <= solid.x + solid.w && y >= solid.y && y <= solid.y + solid.h) return true;
  }
  return false;
}

function drawClerk(ctx: CanvasRenderingContext2D, sim: Sim): void {
  const left = Math.cos(sim.guard.facing) < -0.15;
  ctx.save();
  ctx.translate(sim.guard.x, sim.guard.y);
  ctx.scale(left ? -1 : 1, 1);
  ctx.fillStyle = "#1b2438";
  roundRect(ctx, -9, -2, 18, 20, 4);
  ctx.fill();
  ctx.fillStyle = "#243056";
  roundRect(ctx, -10, -6, 20, 14, 4);
  ctx.fill();
  ctx.fillStyle = "#e2b898";
  ctx.beginPath();
  ctx.arc(0, -14, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1e2a44";
  ctx.fillRect(-9, -22, 18, 6);
  ctx.fillRect(-3, -26, 6, 5);
  ctx.fillStyle = "#1b140f";
  ctx.fillRect(2, -16, 3, 3);
  ctx.fillStyle = "#fff4c8";
  ctx.fillRect(8, -4, 10, 5);
  ctx.restore();
  if (sim.suspicion > 0.08) {
    const w = 28;
    ctx.fillStyle = "#1b140f";
    ctx.fillRect(sim.guard.x - w / 2, sim.guard.y - 40, w, 5);
    ctx.fillStyle = sim.suspicion > 0.65 ? "#e23d3d" : "#f0b429";
    ctx.fillRect(sim.guard.x - w / 2, sim.guard.y - 40, w * sim.suspicion, 5);
  }
}

function drawRaccoon(ctx: CanvasRenderingContext2D, sim: Sim): void {
  const bob = Math.sin(sim.time * 10) * 1.4;
  const left = Math.cos(sim.player.facing) < -0.15;
  ctx.save();
  ctx.translate(sim.player.x, sim.player.y + bob);
  if (sim.invuln > 0 && Math.sin(sim.time * 24) > 0) ctx.globalAlpha = 0.45;
  ctx.scale(left ? -1 : 1, 1);
  const tailWag = Math.sin(sim.time * 8) * 0.5;
  ctx.save();
  ctx.rotate(0.7 + tailWag);
  ctx.fillStyle = "#9aa0a8";
  ctx.beginPath();
  ctx.ellipse(-12, 6, 6, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2e33";
  ctx.fillRect(-16, 2, 8, 3);
  ctx.fillRect(-16, 8, 8, 3);
  ctx.restore();
  ctx.fillStyle = "#9aa0a8";
  ctx.beginPath();
  ctx.ellipse(0, 4, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#efe6dc";
  ctx.beginPath();
  ctx.ellipse(2, 6, 6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9aa0a8";
  ctx.beginPath();
  ctx.arc(4, -8, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2a2e33";
  ctx.beginPath();
  ctx.ellipse(1, -8, 8, 4.5, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#efe6dc";
  ctx.beginPath();
  ctx.ellipse(7, -6, 4, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1a1a";
  ctx.beginPath();
  ctx.arc(9, -6, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4f1ea";
  ctx.beginPath();
  ctx.arc(-1, -9, 1.5, 0, Math.PI * 2);
  ctx.arc(3, -10, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1a1a1a";
  ctx.beginPath();
  ctx.arc(-1, -9, 0.6, 0, Math.PI * 2);
  ctx.arc(3, -10, 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9aa0a8";
  ctx.beginPath();
  ctx.moveTo(-4, -16);
  ctx.lineTo(-8, -24);
  ctx.lineTo(0, -16);
  ctx.moveTo(4, -17);
  ctx.lineTo(6, -25);
  ctx.lineTo(10, -15);
  ctx.fill();
  ctx.fillStyle = "#e7a0b0";
  ctx.beginPath();
  ctx.arc(-5, -19, 1.4, 0, Math.PI * 2);
  ctx.arc(6, -20, 1.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number, progress: number): void {
  ctx.strokeStyle = "rgba(20,16,12,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#ffe08a";
  ctx.beginPath();
  ctx.arc(x, y, 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
  ctx.stroke();
}

function drawBang(ctx: CanvasRenderingContext2D, x: number, y: number, amount: number): void {
  ctx.fillStyle = amount > 0.65 ? "#e23d3d" : "#f0b429";
  ctx.font = "700 16px Trebuchet MS, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("!", x, y);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
