import { shouldRequestMidgameAd, shouldRequestRewardedAd, type GameplayMoment } from "./ads";
import { AudioBus } from "./audio";
import { Input } from "./input";
import { Juice } from "./juice";
import { drawFrame, paintBoot } from "./render";
import { loadProgress, storeProgress } from "./save";
import { bootSdk } from "./sdk";
import {
  BOARD,
  CHEST,
  COUPON_COST,
  MAX_RANK,
  SLIP_SPAWN,
  SPAWN,
  UPGRADE_IDS,
  bagSlots,
  createSim,
  doubleCoinCost,
  haulValue,
  maxLives,
  resolveControlScheme,
  restock,
  roomAt,
  shouldOfferDouble,
  stepSim,
  upgradeCost,
  type SimEvent,
  type UpgradeId,
} from "./sim";
import { Hud, type PanelButton } from "./ui";

declare global {
  interface Window {
    __pocket?: {
      x: number;
      y: number;
      mode: string;
      coins: number;
      bag: number;
      haul: number;
      lives: number;
      room: string;
      controls: string;
      suspicion: number;
    };
  }
}

type Mode = "boot" | "play" | "slip" | "busted" | "offer" | "shop" | "pause" | "ad";

const COPY: Record<UpgradeId, { name: string; blurb: string }> = {
  speed: { name: "Sneak shoes", blurb: "Move faster" },
  bag: { name: "Deep pockets", blurb: "Carry more loot" },
  stealth: { name: "Soft paws", blurb: "Shrink the clerk's light" },
  grab: { name: "Quick paws", blurb: "Pocket loot faster" },
  lives: { name: "Spare slips", blurb: "Another chance after a catch" },
};

const canvas = document.querySelector("#game") as HTMLCanvasElement;
const context = canvas.getContext("2d");
if (!context) throw new Error("Canvas unavailable");
const ctx: CanvasRenderingContext2D = context;

function resize(): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

resize();
paintBoot(ctx, canvas.clientWidth, canvas.clientHeight);
window.addEventListener("resize", resize);
window.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("wheel", (event) => event.preventDefault(), { passive: false });
window.addEventListener("error", (event) => {
  document.body.dataset.error = event.message;
});

void boot();

async function boot(): Promise<void> {
  const sdk = await bootSdk();
  const params = new URLSearchParams(location.search);
  const controls = resolveControlScheme({
    environment: sdk.environment,
    deviceType: sdk.deviceType,
    query: params.get("controls"),
  });
  const audio = new AudioBus();
  audio.attachUnlock();
  const sim = createSim(loadProgress(sdk));
  audio.setUserMuted(sim.muted);
  audio.setSdkMuted(sdk.sdkMuted);
  const input = new Input();
  input.attach(window);
  const juice = new Juice();
  let mode: Mode = "boot";
  let playing = false;
  let bannerT = 0;
  let pendingHaul = 0;
  let adCooldownUntil = 0;
  let hintLeft = 8;

  const hud = new Hud(
    () => toggleMute(),
    () => togglePause(),
    (id) => void onAction(id),
    (x, y) => input.setStick(x, y),
    (down) => input.setGrabButton(down),
  );
  hud.setTouchVisible(controls === "touch");
  hud.setMute(sim.muted || sdk.sdkMuted, sdk.sdkMuted);
  document.body.dataset.controls = controls;
  document.body.dataset.sdk = sdk.environment;
  sdk.onSdkMute((muted) => {
    audio.setSdkMuted(muted);
    hud.setMute(muted || sim.muted, muted);
    if (muted) hud.flash("Sound is muted by the site");
  });

  if (params.has("debug") && sdk.environment !== "crazygames") {
    Object.defineProperty(window, "__pocket", {
      configurable: true,
      get: () => ({
        x: sim.player.x,
        y: sim.player.y,
        mode,
        coins: sim.coins,
        bag: sim.bag.length,
        haul: haulValue(sim.bag),
        lives: sim.lives,
        room: roomAt(sim.player.x, sim.player.y),
        controls,
        suspicion: sim.suspicion,
      }),
    });
  }

  function setPlaying(on: boolean): void {
    if (playing === on) return;
    playing = on;
    if (on) sdk.gameplayStart();
    else sdk.gameplayStop();
  }

  function toggleMute(): void {
    if (sdk.sdkMuted) {
      hud.flash("Sound is muted by the site");
      return;
    }
    sim.muted = !sim.muted;
    audio.setUserMuted(sim.muted);
    hud.setMute(sim.muted, false);
    storeProgress(sdk, sim);
    audio.play("ui");
  }

  function togglePause(): void {
    if (mode === "ad" || mode === "offer" || mode === "slip" || mode === "busted" || mode === "shop") return;
    if (mode === "pause") {
      hud.hidePanel();
      mode = "play";
      setPlaying(true);
      return;
    }
    mode = "pause";
    setPlaying(false);
    hud.showPanel("Paused", "The night clerk is still pacing the shop.", [
      { id: "resume", label: "Resume", aria: "Resume the heist" },
    ]);
  }

  async function onAction(id: string): Promise<void> {
    if (id === "resume") {
      hud.hidePanel();
      mode = "play";
      setPlaying(true);
      return;
    }
    if (id === "close-shop") {
      hud.hidePanel();
      sim.lock = 0.35;
      mode = "play";
      setPlaying(true);
      return;
    }
    if (id === "skip" || id === "pay" || id === "watch") {
      await resolveOffer(id);
      return;
    }
    if (id === "coupon") {
      buyCoupon();
      return;
    }
    if ((UPGRADE_IDS as readonly string[]).includes(id)) buyUpgrade(id as UpgradeId);
  }

  function credit(amount: number): void {
    sim.coins += amount;
    sim.best = Math.max(sim.best, amount);
  }

  function onBank(haul: number, names: string): void {
    const banksBefore = sim.banks;
    sim.bag = [];
    sim.lock = 0.4;
    sim.suspicion = 0;
    sim.lives = maxLives(sim.ranks.lives);
    restock(sim);
    if (sim.coupons > 0) {
      sim.coupons -= 1;
      credit(haul * 2);
      sim.banks = banksBefore + 1;
      storeProgress(sdk, sim);
      audio.play("double");
      juice.addShake(0.5);
      juice.burst(CHEST.x, CHEST.y, "#ffd56a", 18, 120);
      juice.text(CHEST.x, CHEST.y - 24, `+${haul * 2}`);
      hud.flash(`Lucky coupon doubled this haul to ${haul * 2} coins.`);
      return;
    }
    credit(haul);
    sim.banks = banksBefore + 1;
    storeProgress(sdk, sim);
    audio.play("bank");
    juice.addShake(0.35);
    juice.burst(CHEST.x, CHEST.y, "#ffd56a", 14, 100);
    juice.text(CHEST.x, CHEST.y - 22, `+${haul}`);
    if (shouldOfferDouble(banksBefore, haul)) {
      pendingHaul = haul;
      mode = "offer";
      setPlaying(false);
      adCooldownUntil = performance.now() + 20000;
      const cost = doubleCoinCost(haul);
      hud.showPanel(
        "Double this haul?",
        `You banked ${haul} coins (${names}). Watch an ad, pay ${cost} coins, or skip and keep ${haul}. Optional.`,
        [
          { id: "watch", label: "Watch", aria: "Watch an ad to double this haul", icon: "ad" },
          { id: "skip", label: "Skip", aria: "Skip and keep this haul" },
          { id: "pay", label: `Pay ${cost} coins`, aria: `Pay ${cost} coins to double this haul`, wide: true },
        ],
        2,
      );
      return;
    }
    void breakThenPlay();
  }

  async function resolveOffer(choice: "watch" | "skip" | "pay"): Promise<void> {
    if (mode !== "offer" || pendingHaul <= 0) return;
    const haul = pendingHaul;
    if (choice === "skip") {
      pendingHaul = 0;
      hud.hidePanel();
      hud.flash(`Kept ${haul} coins.`);
      mode = "play";
      setPlaying(true);
      return;
    }
    if (choice === "pay") {
      const cost = doubleCoinCost(haul);
      if (sim.coins < cost) {
        hud.flash("Not enough coins for that yet.");
        return;
      }
      pendingHaul = 0;
      sim.coins -= cost;
      sim.coins += haul;
      sim.best = Math.max(sim.best, haul * 2);
      storeProgress(sdk, sim);
      hud.hidePanel();
      audio.play("double");
      juice.addShake(0.55);
      juice.burst(CHEST.x, CHEST.y, "#ffe08a", 20, 130);
      hud.flash(`Paid ${cost} coins. This haul is now ${haul * 2}.`);
      mode = "play";
      setPlaying(true);
      return;
    }
    pendingHaul = 0;
    const cost = doubleCoinCost(haul);
    hud.showPanel("Double this haul?", "Ad loading. The heist is paused.", [
      { id: "watch", label: "Watch", aria: "Watch an ad to double this haul", icon: "ad", disabled: true },
      { id: "skip", label: "Skip", aria: "Skip and keep this haul", disabled: true },
      { id: "pay", label: `Pay ${cost} coins`, aria: `Pay ${cost} coins to double this haul`, wide: true, disabled: true },
    ], 2);
    const result = shouldRequestRewardedAd("offer-watch") ? await runAd("rewarded") : "error";
    hud.hidePanel();
    if (result === "finished") {
      sim.coins += haul;
      sim.best = Math.max(sim.best, haul * 2);
      storeProgress(sdk, sim);
      audio.play("double");
      juice.addShake(0.6);
      juice.burst(CHEST.x, CHEST.y, "#ffe08a", 22, 140);
      hud.flash(`Doubled! Bonus +${haul} coins.`);
    } else {
      hud.flash("Ad unavailable. Haul banked once.");
    }
    mode = "play";
    setPlaying(true);
  }

  async function requestMidgame(moment: GameplayMoment): Promise<void> {
    if (!shouldRequestMidgameAd(moment)) return;
    await runAd("midgame");
  }

  async function breakThenPlay(): Promise<void> {
    await requestMidgame("bank");
    if (mode === "ad" || mode === "play") {
      mode = "play";
      setPlaying(true);
    }
  }

  function openShop(): void {
    if (mode !== "play") return;
    mode = "shop";
    setPlaying(false);
    sim.lock = 0.4;
    showShop();
  }

  function showShop(): void {
    const buttons: PanelButton[] = UPGRADE_IDS.map((id) => {
      const rank = sim.ranks[id];
      const maxed = rank >= MAX_RANK[id];
      const cost = upgradeCost(id, rank);
      const copy = COPY[id];
      return {
        id,
        label: maxed ? `${copy.name} — maxed` : `${copy.name}  ${rank}/${MAX_RANK[id]}  ·  ${cost} coins`,
        aria: maxed ? `${copy.name} is fully upgraded. ${copy.blurb}.` : `Buy ${copy.name} for ${cost} coins. ${copy.blurb}.`,
        disabled: maxed || sim.coins < cost,
      };
    });
    buttons.push({
      id: "coupon",
      label: `Lucky coupon · ${COUPON_COST} coins · owned ${sim.coupons}`,
      aria: `Buy a lucky coupon for ${COUPON_COST} coins. It doubles the next haul without an ad.`,
      disabled: sim.coins < COUPON_COST,
      wide: true,
    });
    buttons.push({ id: "close-shop", label: "Back to the den", aria: "Close the upgrade shop", wide: true });
    hud.showPanel(
      "Den upgrades",
      `Coins ${sim.coins}. Best haul ${sim.best}. A lucky coupon doubles the next bank, the same bonus as the ad.`,
      buttons,
      2,
    );
  }

  function buyUpgrade(id: UpgradeId): void {
    if (mode !== "shop") return;
    const rank = sim.ranks[id];
    if (rank >= MAX_RANK[id]) return;
    const cost = upgradeCost(id, rank);
    if (sim.coins < cost) return;
    sim.coins -= cost;
    sim.ranks[id] += 1;
    if (id === "lives") sim.lives = maxLives(sim.ranks.lives);
    storeProgress(sdk, sim);
    audio.play("buy");
    juice.addShake(0.22);
    juice.burst(BOARD.x, BOARD.y, "#b7f0c4", 12, 80);
    hud.flash(`${COPY[id].name} upgraded.`);
    showShop();
  }

  function buyCoupon(): void {
    if (mode !== "shop" || sim.coins < COUPON_COST) return;
    sim.coins -= COUPON_COST;
    sim.coupons += 1;
    storeProgress(sdk, sim);
    audio.play("buy");
    hud.flash("Lucky coupon pocketed. The next haul is doubled.");
    showShop();
  }

  function onCaught(): void {
    audio.play("catch");
    juice.addShake(0.85);
    juice.burst(sim.player.x, sim.player.y, "#ffb4a2", 18, 110);
    sim.bag = [];
    sim.suspicion = 0;
    sim.caughtLatch = false;
    sim.grabId = null;
    sim.grabT = 0;
    restock(sim);
    setPlaying(false);
    if (sim.lives > 1) {
      sim.lives -= 1;
      mode = "slip";
      bannerT = 1.15;
      audio.play("slip");
      hud.flash("Haul dropped — you slipped away.");
      storeProgress(sdk, sim);
      return;
    }
    mode = "busted";
    bannerT = 1.2;
    hud.flash("Caught! The clerk took your haul.");
    storeProgress(sdk, sim);
  }

  function finishSlip(): void {
    sim.player.x = SLIP_SPAWN.x;
    sim.player.y = SLIP_SPAWN.y;
    sim.player.facing = 0;
    sim.invuln = 2;
    sim.lock = 0.35;
    mode = "play";
    setPlaying(true);
  }

  function finishBusted(): void {
    sim.player.x = SPAWN.x;
    sim.player.y = SPAWN.y;
    sim.player.facing = 0;
    sim.lives = maxLives(sim.ranks.lives);
    sim.invuln = 0.8;
    sim.suspicion = 0;
    sim.caughtLatch = false;
    restock(sim);
    mode = "ad";
    void (async () => {
      await requestMidgame("bust");
      mode = "play";
      setPlaying(true);
    })();
  }

  async function runAd(type: "midgame" | "rewarded"): Promise<"finished" | "error"> {
    const usable = sdk.environment === "local" || sdk.environment === "crazygames";
    if (!usable) return "error";
    if (type === "midgame" && performance.now() < adCooldownUntil) return "error";
    mode = "ad";
    setPlaying(false);
    input.setBlocked(true);
    hud.setInputBlocked(true);
    let started = false;
    const result = await sdk.requestAd(type, {
      started: () => {
        started = true;
        audio.setAdMuted(true);
        adCooldownUntil = performance.now() + 45000;
      },
    });
    audio.setAdMuted(false);
    input.setBlocked(false);
    hud.setInputBlocked(false);
    if (!started) adCooldownUntil = Math.max(adCooldownUntil, performance.now() + 8000);
    return result;
  }

  function handleEvents(events: SimEvent[]): void {
    for (const event of events) {
      if (mode !== "play") return;
      if (event.type === "grabbed") {
        audio.play("grab");
        audio.play("coin");
        juice.addShake(0.16);
        juice.burst(event.x, event.y, "#ffe08a", 9, 70);
        juice.text(event.x, event.y - 16, `+${event.value} ${event.name}`);
      } else if (event.type === "full") {
        audio.play("full");
        hud.flash("Pockets are full.");
      } else if (event.type === "alert") {
        audio.play("alert");
      } else if (event.type === "bank") {
        onBank(event.haul, event.names);
      } else if (event.type === "shop") {
        openShop();
      } else if (event.type === "caught") {
        onCaught();
      }
    }
  }

  function hintText(): string {
    const touch = controls === "touch";
    if (mode === "slip") return "Haul dropped. A spare slip is keeping you in.";
    if (mode === "busted") return "Caught. Back to the den in a moment.";
    if (mode === "ad") return "Paused.";
    if (hintLeft > 0) {
      return touch
        ? "Stick to move. Hold Grab. Bank loot on the chest."
        : "WASD or arrows. Hold E or Space. Bank loot on the chest.";
    }
    const chestD = Math.hypot(CHEST.x - sim.player.x, CHEST.y - sim.player.y);
    const boardD = Math.hypot(BOARD.x - sim.player.x, BOARD.y - sim.player.y);
    if (sim.bag.length > 0 && chestD < 90) return touch ? "Press Grab on the chest to bank." : "Press E on the chest to bank.";
    if (boardD < 80 && roomAt(sim.player.x, sim.player.y) === "den") {
      return touch ? "Press Grab on the board for upgrades." : "Press E on the board for upgrades.";
    }
    if (sim.bag.length >= bagSlots(sim.ranks.bag)) return "Pockets full. Get back to the den.";
    if (sim.bag.length > 0) return "Carry the loot back to the den chest.";
    if (roomAt(sim.player.x, sim.player.y) === "den") return "Sneak into Nibble Nook and pocket the goods.";
    return touch ? "Hold Grab beside the goods." : "Hold E beside the goods.";
  }

  sdk.loadingStart();
  sdk.loadingStop();
  mode = "play";
  setPlaying(true);
  document.body.dataset.ready = "1";

  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    document.body.dataset.mode = mode;
    if (!document.hidden) {
      const snap = input.snapshot();
      if (snap.pausePressed) togglePause();
      if (mode === "play") {
        handleEvents(stepSim(sim, snap, dt));
        audio.footstep(Math.hypot(snap.x, snap.y) > 0.1 && mode === "play", dt);
        if (hintLeft > 0) hintLeft -= dt;
      } else if (mode === "slip" || mode === "busted") {
        bannerT -= dt;
        if (bannerT <= 0) {
          if (mode === "slip") finishSlip();
          else finishBusted();
        }
      }
      juice.update(dt);
      const fit = drawFrame(ctx, canvas.clientWidth, canvas.clientHeight, sim, juice);
      hud.setFit(fit.x, fit.y, fit.w, fit.h);
      hud.setStats(
        sim.coins,
        `Bag ${sim.bag.length}/${bagSlots(sim.ranks.bag)} · ${haulValue(sim.bag)}`,
        `Lives ${sim.lives}/${maxLives(sim.ranks.lives)}`,
        hintText(),
      );
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
