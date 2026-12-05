import type { ControlOptions } from "./sim";

export type SdkEnv = ControlOptions["environment"];

interface AdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: unknown) => void;
}

interface CrazySdk {
  init: () => Promise<void>;
  environment?: string;
  user?: { systemInfo?: { device?: { type?: string } } };
  game?: {
    loadingStart: () => void;
    loadingStop: () => void;
    gameplayStart: () => void;
    gameplayStop: () => void;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?: (cb: (settings: { muteAudio?: boolean }) => void) => void;
  };
  ad?: { requestAd: (type: "midgame" | "rewarded", callbacks: AdCallbacks) => unknown };
  data?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CrazySdk };
  }
}

export interface SdkBridge {
  environment: SdkEnv;
  deviceType: string | null;
  sdkMuted: boolean;
  loadingStart: () => void;
  loadingStop: () => void;
  gameplayStart: () => void;
  gameplayStop: () => void;
  onSdkMute: (cb: (muted: boolean) => void) => void;
  requestAd: (type: "midgame" | "rewarded", hooks: { started: () => void }) => Promise<"finished" | "error">;
  readData: () => string | null;
  writeData: (json: string) => void;
}

function readEnv(sdk: CrazySdk | undefined): SdkEnv {
  const value = sdk?.environment;
  if (value === "local" || value === "crazygames" || value === "disabled") return value;
  return "unknown";
}

export async function bootSdk(): Promise<SdkBridge> {
  const ready = await waitForSdk(2500);
  let sdk = ready ? window.CrazyGames?.SDK : undefined;
  if (sdk?.init) {
    try {
      await Promise.race([
        sdk.init(),
        new Promise((_, reject) => {
          window.setTimeout(() => reject(new Error("CrazyGames SDK init timed out")), 4000);
        }),
      ]);
    } catch {
      sdk = undefined;
    }
  } else {
    sdk = undefined;
  }

  const environment = sdk ? readEnv(sdk) : "disabled";
  const usable = Boolean(sdk) && (environment === "local" || environment === "crazygames");
  const live = usable ? sdk : undefined;
  let deviceType: string | null = null;
  let sdkMuted = new URLSearchParams(location.search).get("muteAudio") === "true";
  if (live) {
    try {
      deviceType = live.user?.systemInfo?.device?.type ?? null;
    } catch {
      deviceType = null;
    }
    try {
      if (live.game?.settings?.muteAudio === true) sdkMuted = true;
    } catch {
      /* settings are optional until the portal sends them */
    }
  }

  const muteListeners = new Set<(muted: boolean) => void>();
  if (live?.game?.addSettingsChangeListener) {
    try {
      live.game.addSettingsChangeListener((settings) => {
        sdkMuted = settings?.muteAudio === true;
        muteListeners.forEach((cb) => cb(sdkMuted));
      });
    } catch {
      /* listener is best-effort */
    }
  }

  const call = (fn: (() => void) | undefined) => {
    if (!live || !fn) return;
    try {
      fn();
    } catch {
      /* a disabled or blocked SDK must not stop the game */
    }
  };

  return {
    environment: live ? environment : "disabled",
    deviceType,
    get sdkMuted() {
      return sdkMuted;
    },
    loadingStart: () => call(live?.game?.loadingStart.bind(live.game)),
    loadingStop: () => call(live?.game?.loadingStop.bind(live.game)),
    gameplayStart: () => call(live?.game?.gameplayStart.bind(live.game)),
    gameplayStop: () => call(live?.game?.gameplayStop.bind(live.game)),
    onSdkMute: (cb) => muteListeners.add(cb),
    requestAd: (type, hooks) => requestAd(live, type, hooks),
    readData: () => {
      if (!live?.data) throw new Error("SDK data unavailable");
      return live.data.getItem(SAVE_KEY);
    },
    writeData: (json) => {
      if (!live?.data) throw new Error("SDK data unavailable");
      live.data.setItem(SAVE_KEY, json);
    },
  };
}

export const SAVE_KEY = "pocket-heist-save-v1";

function requestAd(
  sdk: CrazySdk | undefined,
  type: "midgame" | "rewarded",
  hooks: { started: () => void },
): Promise<"finished" | "error"> {
  return new Promise((resolve) => {
    if (!sdk?.ad?.requestAd) {
      resolve("error");
      return;
    }
    let settled = false;
    let timer = 0;
    const finish = (result: "finished" | "error") => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    timer = window.setTimeout(() => finish("error"), 6000);
    try {
      const pending = sdk.ad.requestAd(type, {
        adStarted: () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => finish("error"), 90000);
          try {
            hooks.started();
          } catch {
            /* mute hook must not break the ad callback */
          }
        },
        adFinished: () => finish("finished"),
        adError: () => finish("error"),
      });
      if (pending && typeof (pending as Promise<unknown>).then === "function") {
        void (pending as Promise<unknown>).then(
          () => undefined,
          () => finish("error"),
        );
      }
    } catch {
      finish("error");
    }
  });
}

function waitForSdk(ms: number): Promise<boolean> {
  if (window.CrazyGames?.SDK?.init) return Promise.resolve(true);
  const script = [...document.scripts].find((node) => node.src.includes("crazygames-sdk"));
  return new Promise((resolve) => {
    let failed = false;
    const onError = () => {
      failed = true;
      resolve(false);
    };
    script?.addEventListener("error", onError, { once: true });
    const started = performance.now();
    const tick = () => {
      if (failed) return;
      if (window.CrazyGames?.SDK?.init) {
        resolve(true);
        return;
      }
      if (performance.now() - started >= ms) {
        resolve(false);
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}
