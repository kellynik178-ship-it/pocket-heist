import { normalizeSave, type SaveData, type Sim, toSave } from "./sim";
import { SAVE_KEY, type SdkBridge } from "./sdk";

function storageGet(): string | null {
  try {
    return localStorage.getItem(SAVE_KEY);
  } catch {
    return null;
  }
}

function storageSet(json: string): void {
  try {
    localStorage.setItem(SAVE_KEY, json);
  } catch {
    /* private mode and blocked storage still leave the session playable */
  }
}

export function loadProgress(sdk: SdkBridge): SaveData {
  const useSdk = sdk.environment === "local" || sdk.environment === "crazygames";
  if (useSdk) {
    try {
      const raw = sdk.readData();
      if (!raw) return normalizeSave(null);
      return normalizeSave(JSON.parse(raw));
    } catch {
      const raw = storageGet();
      if (!raw) return normalizeSave(null);
      try {
        return normalizeSave(JSON.parse(raw));
      } catch {
        return normalizeSave(null);
      }
    }
  }
  const raw = storageGet();
  if (!raw) return normalizeSave(null);
  try {
    return normalizeSave(JSON.parse(raw));
  } catch {
    return normalizeSave(null);
  }
}

export function storeProgress(sdk: SdkBridge, sim: Sim): void {
  const json = JSON.stringify(toSave(sim));
  const useSdk = sdk.environment === "local" || sdk.environment === "crazygames";
  if (useSdk) {
    try {
      sdk.writeData(json);
      return;
    } catch {
      storageSet(json);
      return;
    }
  }
  storageSet(json);
}

export type { SaveData };
