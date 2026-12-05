export interface InputSnapshot {
  x: number;
  y: number;
  grabHeld: boolean;
  grabPressed: boolean;
  pausePressed: boolean;
}

export class Input {
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private buttonGrab = false;
  private grabPressed = false;
  private pausePressed = false;
  private blocked = false;

  attach(target: Window): void {
    target.addEventListener("keydown", (event) => {
      if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
      if (event.repeat) return;
      const el = event.target as HTMLElement | null;
      if (el?.tagName === "BUTTON" && (event.code === "Space" || event.code === "Enter")) return;
      this.keys.add(event.code);
      if (event.code === "KeyE" || event.code === "Space") this.pressGrab();
      if (event.code === "KeyP") this.pausePressed = true;
    });
    target.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
    });
    target.addEventListener("blur", () => {
      this.keys.clear();
      this.buttonGrab = false;
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.keys.clear();
        this.buttonGrab = false;
      }
    });
  }

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    if (blocked) {
      this.grabPressed = false;
      this.pausePressed = false;
    }
  }

  setStick(x: number, y: number): void {
    this.stick.x = x;
    this.stick.y = y;
  }

  setGrabButton(down: boolean): void {
    if (down && !this.buttonGrab) this.pressGrab();
    this.buttonGrab = down;
  }

  private pressGrab(): void {
    if (this.blocked) return;
    this.grabPressed = true;
  }

  snapshot(): InputSnapshot {
    if (this.blocked) {
      this.grabPressed = false;
      this.pausePressed = false;
      return { x: 0, y: 0, grabHeld: false, grabPressed: false, pausePressed: false };
    }
    const left = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const right = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const up = this.keys.has("KeyW") || this.keys.has("ArrowUp");
    const down = this.keys.has("KeyS") || this.keys.has("ArrowDown");
    let x = (right ? 1 : 0) - (left ? 1 : 0) + this.stick.x;
    let y = (down ? 1 : 0) - (up ? 1 : 0) + this.stick.y;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    const keyGrab = this.keys.has("KeyE") || this.keys.has("Space");
    const grabPressed = this.grabPressed;
    const pausePressed = this.pausePressed;
    this.grabPressed = false;
    this.pausePressed = false;
    return {
      x,
      y,
      grabHeld: keyGrab || this.buttonGrab,
      grabPressed,
      pausePressed,
    };
  }
}
