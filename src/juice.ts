export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  g: number;
}

export interface Floater {
  x: number;
  y: number;
  text: string;
  life: number;
  max: number;
}

export class Juice {
  shake = 0;
  parts: Particle[] = [];
  floats: Floater[] = [];
  readonly reduce: boolean;

  constructor() {
    this.reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  }

  addShake(amount: number): void {
    if (this.reduce) return;
    this.shake = Math.min(1, this.shake + amount);
  }

  burst(x: number, y: number, color: string, count: number, speed = 70): void {
    const n = this.reduce ? Math.min(4, count) : count;
    for (let i = 0; i < n; i += 1) {
      const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      const v = speed * (0.45 + Math.random() * 0.7);
      this.parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 20,
        life: 0.45 + Math.random() * 0.25,
        max: 0.7,
        color,
        size: 2 + Math.random() * 3,
        g: 280,
      });
    }
  }

  text(x: number, y: number, text: string): void {
    this.floats.push({ x, y, text, life: 0.9, max: 0.9 });
  }

  update(dt: number): void {
    this.shake = Math.max(0, this.shake - dt * 2.1);
    this.parts = this.parts.filter((part) => {
      part.life -= dt;
      part.vy += part.g * dt;
      part.x += part.vx * dt;
      part.y += part.vy * dt;
      return part.life > 0;
    });
    this.floats = this.floats.filter((floater) => {
      floater.life -= dt;
      floater.y -= 22 * dt;
      return floater.life > 0;
    });
  }

  offset(): { x: number; y: number } {
    if (this.shake <= 0) return { x: 0, y: 0 };
    const mag = this.shake * this.shake * 12;
    return { x: (Math.random() - 0.5) * 2 * mag, y: (Math.random() - 0.5) * 2 * mag };
  }
}
