import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  shouldRequestMidgameAd,
  shouldRequestRewardedAd,
  type GameplayMoment,
} from "../src/ads.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mainSrc = readFileSync(join(root, "src/main.ts"), "utf8");
const sdkSrc = readFileSync(join(root, "src/sdk.ts"), "utf8");

const NAVIGATION: GameplayMoment[] = [
  "shop",
  "pause",
  "resume",
  "mute",
  "settings",
  "close-shop",
  "offer-skip",
  "offer-pay",
  "slip",
  "sneak",
];

test("midgame ads run only after a bank or a bust", () => {
  assert.equal(shouldRequestMidgameAd("bank"), true);
  assert.equal(shouldRequestMidgameAd("bust"), true);
  for (const moment of NAVIGATION) {
    assert.equal(shouldRequestMidgameAd(moment), false, moment);
  }
  assert.equal(shouldRequestMidgameAd("offer-watch"), false);
  assert.equal(shouldRequestMidgameAd("coupon-bank"), false);
});

test("opening the upgrade shop never requests a midgame ad", () => {
  assert.equal(shouldRequestMidgameAd("shop"), false);
  const shopFn = mainSrc.slice(mainSrc.indexOf("function openShop"), mainSrc.indexOf("function showShop"));
  assert.match(shopFn, /showShop\(\)/);
  assert.doesNotMatch(shopFn, /runAd|requestMidgame|requestAd/);
  assert.doesNotMatch(mainSrc, /sim\.banks > 0\) await runAd\("midgame"\)/);
});

test("pause, mute, and shop close never request ads", () => {
  const pauseFn = mainSrc.slice(mainSrc.indexOf("function togglePause"), mainSrc.indexOf("async function onAction"));
  const muteFn = mainSrc.slice(mainSrc.indexOf("function toggleMute"), mainSrc.indexOf("function togglePause"));
  assert.doesNotMatch(pauseFn, /runAd|requestMidgame|requestAd/);
  assert.doesNotMatch(muteFn, /runAd|requestMidgame|requestAd/);
  assert.match(mainSrc, /if \(id === "close-shop"\)/);
  const closeShop = mainSrc.slice(mainSrc.indexOf('if (id === "close-shop")'), mainSrc.indexOf('if (id === "skip"'));
  assert.doesNotMatch(closeShop, /runAd|requestMidgame|requestAd/);
});

test("midgame requests go through the break policy", () => {
  assert.match(mainSrc, /await requestMidgame\("bank"\)/);
  assert.match(mainSrc, /await requestMidgame\("bust"\)/);
  assert.equal([...mainSrc.matchAll(/runAd\("midgame"\)/g)].length, 1);
  assert.match(mainSrc, /if \(!shouldRequestMidgameAd\(moment\)\) return;/);
});

test("rewarded ads stay optional and only follow Watch", () => {
  assert.equal(shouldRequestRewardedAd("offer-watch"), true);
  assert.equal(shouldRequestRewardedAd("offer-skip"), false);
  assert.equal(shouldRequestRewardedAd("offer-pay"), false);
  assert.equal(shouldRequestRewardedAd("shop"), false);
  assert.equal(shouldRequestRewardedAd("bank"), false);
  assert.match(mainSrc, /shouldRequestRewardedAd\("offer-watch"\) \? await runAd\("rewarded"\)/);
  assert.match(mainSrc, /id: "watch", label: "Watch"/);
  assert.match(mainSrc, /id: "skip", label: "Skip"/);
  assert.match(mainSrc, /icon: "ad"/);
});

test("CrazyGames SDK v3 loading, gameplay, and mute hooks stay in place", () => {
  assert.match(mainSrc, /sdk\.loadingStart\(\)/);
  assert.match(mainSrc, /sdk\.loadingStop\(\)/);
  assert.match(mainSrc, /sdk\.gameplayStart\(\)/);
  assert.match(mainSrc, /sdk\.gameplayStop\(\)/);
  assert.match(sdkSrc, /loadingStart: \(\) => call\(live\?\.game\?\.loadingStart/);
  assert.match(sdkSrc, /loadingStop: \(\) => call\(live\?\.game\?\.loadingStop/);
  assert.match(sdkSrc, /gameplayStart: \(\) => call\(live\?\.game\?\.gameplayStart/);
  assert.match(sdkSrc, /gameplayStop: \(\) => call\(live\?\.game\?\.gameplayStop/);
  assert.match(sdkSrc, /addSettingsChangeListener/);
  assert.match(sdkSrc, /muteAudio/);
});

test("audio mutes only after adStarted and unmutes on finish or error", () => {
  const requestAd = sdkSrc.slice(sdkSrc.indexOf("function requestAd"));
  const startedAt = requestAd.indexOf("adStarted:");
  const finishedAt = requestAd.indexOf("adFinished:");
  const errorAt = requestAd.indexOf("adError:");
  assert.ok(startedAt > 0 && finishedAt > startedAt && errorAt > finishedAt);
  assert.match(requestAd.slice(startedAt, finishedAt), /hooks\.started\(\)/);
  assert.doesNotMatch(requestAd.slice(0, startedAt), /hooks\.started\(\)/);
  assert.match(mainSrc, /started: \(\) => \{[\s\S]*audio\.setAdMuted\(true\)/);
  assert.match(mainSrc, /const result = await sdk\.requestAd\(type, \{[\s\S]*audio\.setAdMuted\(false\)/);
});
