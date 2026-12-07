export interface PanelButton {
  id: string;
  label: string;
  aria: string;
  disabled?: boolean;
  icon?: "ad";
  wide?: boolean;
}

export class Hud {
  private readonly coins: HTMLElement;
  private readonly bag: HTMLElement;
  private readonly lives: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly touch: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly mute: HTMLButtonElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private stickId: number | null = null;
  private toastTimer = 0;
  private lastHint = "";
  private lastCoins = "";
  private lastBag = "";
  private lastLives = "";

  constructor(
    private readonly onMute: () => void,
    private readonly onPause: () => void,
    private readonly onAction: (id: string) => void,
    private readonly setStick: (x: number, y: number) => void,
    private readonly setGrab: (down: boolean) => void,
  ) {
    this.coins = must("#coins");
    this.bag = must("#bag");
    this.lives = must("#lives");
    this.hint = must("#hint");
    this.toast = must("#toast");
    this.touch = must("#touch");
    this.overlay = must("#overlay");
    this.title = must("#panel-title");
    this.body = must("#panel-body");
    this.actions = must("#panel-actions");
    this.mute = must("#mute") as HTMLButtonElement;
    this.stick = must("#stick");
    this.knob = must("#knob");
    must("#pause").addEventListener("click", () => this.onPause());
    this.mute.addEventListener("click", () => this.onMute());
    this.bindStick();
    this.bindGrab();
    this.blurHudButtons();
  }

  setTouchVisible(on: boolean): void {
    this.touch.hidden = !on;
  }

  setFit(x: number, y: number, w: number, h: number): void {
    const stage = must("#stage");
    stage.style.setProperty("--fit-x", `${x}px`);
    stage.style.setProperty("--fit-y", `${y}px`);
    stage.style.setProperty("--fit-w", `${w}px`);
    stage.style.setProperty("--fit-h", `${h}px`);
  }

  setStats(coins: number, bagText: string, livesText: string, hint: string): void {
    const coinText = String(coins);
    if (coinText !== this.lastCoins) {
      this.lastCoins = coinText;
      this.coins.textContent = coinText;
    }
    if (bagText !== this.lastBag) {
      this.lastBag = bagText;
      this.bag.textContent = bagText;
    }
    if (livesText !== this.lastLives) {
      this.lastLives = livesText;
      this.lives.textContent = livesText;
    }
    if (hint !== this.lastHint) {
      this.lastHint = hint;
      this.hint.textContent = hint;
    }
  }

  setMute(muted: boolean, locked: boolean): void {
    this.mute.setAttribute("aria-pressed", muted ? "true" : "false");
    this.mute.textContent = muted ? "Sound off" : "Sound on";
    this.mute.dataset.locked = locked ? "true" : "false";
    this.mute.setAttribute("aria-label", locked ? "Sound is muted by the site" : muted ? "Unmute sound" : "Mute sound");
  }

  setInputBlocked(on: boolean): void {
    must("#stage").classList.toggle("blocked", on);
  }

  flash(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast.hidden = true;
    }, 2200);
  }

  showPanel(title: string, body: string, buttons: PanelButton[], columns = 1): void {
    this.title.textContent = title;
    this.body.textContent = body;
    this.actions.replaceChildren();
    this.actions.style.gridTemplateColumns = columns === 2 ? "1fr 1fr" : "1fr";
    for (const spec of buttons) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice";
      button.dataset.action = spec.id;
      button.disabled = Boolean(spec.disabled);
      if (spec.wide) button.style.gridColumn = "1 / -1";
      button.setAttribute("aria-label", spec.aria);
      if (spec.icon === "ad") {
        button.append(adIcon(), document.createTextNode(` ${spec.label}`));
      } else {
        button.textContent = spec.label;
      }
      button.addEventListener("click", () => this.onAction(spec.id));
      this.actions.append(button);
    }
    this.overlay.hidden = false;
    const first = this.actions.querySelector("button:not(:disabled)") as HTMLButtonElement | null;
    first?.focus();
  }

  hidePanel(): void {
    this.overlay.hidden = true;
    this.actions.replaceChildren();
  }

  get panelOpen(): boolean {
    return !this.overlay.hidden;
  }

  private bindStick(): void {
    const radius = 42;
    const down = (event: PointerEvent) => {
      if (this.touch.hidden) return;
      this.stickId = event.pointerId;
      this.stick.setPointerCapture(event.pointerId);
      this.moveStick(event, radius);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== this.stickId) return;
      this.moveStick(event, radius);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== this.stickId) return;
      this.stickId = null;
      this.knob.style.transform = "translate(-50%, -50%)";
      this.setStick(0, 0);
    };
    this.stick.addEventListener("pointerdown", down);
    this.stick.addEventListener("pointermove", move);
    this.stick.addEventListener("pointerup", up);
    this.stick.addEventListener("pointercancel", up);
  }

  private moveStick(event: PointerEvent, radius: number): void {
    const box = this.stick.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    let dx = event.clientX - cx;
    let dy = event.clientY - cy;
    const mag = Math.hypot(dx, dy) || 1;
    const clamped = Math.min(radius, mag);
    dx = (dx / mag) * clamped;
    dy = (dy / mag) * clamped;
    this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    this.setStick(dx / radius, dy / radius);
  }

  private bindGrab(): void {
    const grab = must("#grab");
    const down = (event: PointerEvent) => {
      event.preventDefault();
      grab.setPointerCapture(event.pointerId);
      this.setGrab(true);
    };
    const up = () => this.setGrab(false);
    grab.addEventListener("pointerdown", down);
    grab.addEventListener("pointerup", up);
    grab.addEventListener("pointercancel", up);
  }

  private blurHudButtons(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>("#top-actions button")) {
      button.addEventListener("mouseup", () => button.blur());
    }
  }
}

function must(selector: string): HTMLElement {
  const node = document.querySelector(selector);
  if (!node) throw new Error(`Missing ${selector}`);
  return node as HTMLElement;
}

function adIcon(): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("ad-icon");
  const film = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  film.setAttribute("x", "3");
  film.setAttribute("y", "5");
  film.setAttribute("width", "18");
  film.setAttribute("height", "14");
  film.setAttribute("rx", "2");
  film.setAttribute("fill", "none");
  film.setAttribute("stroke", "currentColor");
  film.setAttribute("stroke-width", "2");
  const play = document.createElementNS("http://www.w3.org/2000/svg", "path");
  play.setAttribute("d", "M10 8.5 L16 12 L10 15.5 Z");
  play.setAttribute("fill", "currentColor");
  svg.append(film, play);
  return svg;
}
