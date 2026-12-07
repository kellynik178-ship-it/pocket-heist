export type SoundName =
  | "grab"
  | "coin"
  | "bank"
  | "double"
  | "catch"
  | "slip"
  | "alert"
  | "buy"
  | "full"
  | "step"
  | "ui";

/** Procedural WebAudio. Nothing is loaded from a file. */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private userMuted = false;
  private sdkMuted = false;
  private adMuted = false;
  private stepClock = 0;

  attachUnlock(): void {
    const unlock = () => {
      this.ensure();
      this.resume();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.resume();
    });
    window.addEventListener("pageshow", () => this.resume());
    window.addEventListener("focus", () => this.resume());
  }

  setUserMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyGain();
  }

  setSdkMuted(muted: boolean): void {
    this.sdkMuted = muted;
    this.applyGain();
  }

  /** Mute only while an ad is actually playing, never while it is still loading. */
  setAdMuted(muted: boolean): void {
    this.adMuted = muted;
    this.applyGain();
  }

  get userMutedFlag(): boolean {
    return this.userMuted;
  }

  get sdkMutedFlag(): boolean {
    return this.sdkMuted;
  }

  resume(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const state = ctx.state as string;
    if (state === "suspended" || state === "interrupted") {
      void ctx.resume().catch(() => undefined);
    }
  }

  footstep(moving: boolean, dt: number): void {
    if (!moving) {
      this.stepClock = 0;
      return;
    }
    this.stepClock += dt;
    if (this.stepClock >= 0.34) {
      this.stepClock = 0;
      this.play("step");
    }
  }

  play(name: SoundName): void {
    const ctx = this.ensure();
    const master = this.master;
    if (!ctx || !master || master.gain.value <= 0.001) return;
    const t = ctx.currentTime;
    if (name === "coin") this.tone(ctx, master, t, [880, 1320], 0.09, "square", 0.07);
    else if (name === "grab") this.tone(ctx, master, t, [420, 680], 0.07, "triangle", 0.08);
    else if (name === "bank") this.tone(ctx, master, t, [523, 659, 784, 1046], 0.11, "square", 0.06);
    else if (name === "double") this.tone(ctx, master, t, [523, 659, 784, 1046, 1318], 0.1, "square", 0.07);
    else if (name === "catch") this.buzz(ctx, master, t, 90, 0.35);
    else if (name === "slip") this.tone(ctx, master, t, [640, 320], 0.1, "sawtooth", 0.04);
    else if (name === "alert") this.tone(ctx, master, t, [740], 0.08, "square", 0.05);
    else if (name === "buy") this.tone(ctx, master, t, [660, 990], 0.08, "triangle", 0.07);
    else if (name === "full") this.buzz(ctx, master, t, 140, 0.12);
    else if (name === "step") this.noiseBlip(ctx, master, t, 0.03, 0.03);
    else this.tone(ctx, master, t, [500], 0.04, "square", 0.04);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.master = master;
    const noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    this.noise = noise;
    ctx.onstatechange = () => {
      if (document.visibilityState === "visible") this.resume();
    };
    this.applyGain();
    return ctx;
  }

  private applyGain(): void {
    if (!this.master || !this.ctx) return;
    const audible = !this.userMuted && !this.sdkMuted && !this.adMuted;
    this.master.gain.setTargetAtTime(audible ? 0.22 : 0, this.ctx.currentTime, 0.015);
  }

  private tone(
    ctx: AudioContext,
    master: GainNode,
    t: number,
    freqs: number[],
    dur: number,
    type: OscillatorType,
    gain: number,
  ): void {
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t + i * dur * 0.72);
      amp.gain.setValueAtTime(0.0001, t + i * dur * 0.72);
      amp.gain.exponentialRampToValueAtTime(gain, t + i * dur * 0.72 + 0.01);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + i * dur * 0.72 + dur);
      osc.connect(amp);
      amp.connect(master);
      osc.start(t + i * dur * 0.72);
      osc.stop(t + i * dur * 0.72 + dur + 0.02);
    });
  }

  private buzz(ctx: AudioContext, master: GainNode, t: number, freq: number, dur: number): void {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + dur);
    amp.gain.setValueAtTime(0.08, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(master);
    osc.start(t);
    osc.stop(t + dur);
  }

  private noiseBlip(ctx: AudioContext, master: GainNode, t: number, dur: number, gain: number): void {
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 400;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(master);
    src.start(t);
    src.stop(t + dur);
  }
}
