import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SPAWN,
  canSee,
  createSim,
  defaultSave,
  doubleCoinCost,
  haulValue,
  normalizeSave,
  resolveControlScheme,
  roomAt,
  shouldOfferDouble,
  speedOf,
  stepSim,
  type Sim,
  type StepInput,
} from "../src/sim.ts";

const idle: StepInput = { x: 0, y: 0, grabHeld: false, grabPressed: false };

function drive(frameDt: number, frames: number, input: StepInput, setup?: (sim: Sim) => void): Sim {
  const sim = createSim(defaultSave());
  setup?.(sim);
  for (let i = 0; i < frames; i += 1) stepSim(sim, input, frameDt);
  return sim;
}

test("movement matches at 60Hz and 144Hz", () => {
  const input: StepInput = { x: 0, y: -1, grabHeld: false, grabPressed: false };
  const slow = drive(1 / 60, 30, input);
  const fast = drive(1 / 144, 72, input);
  const expected = SPAWN.y - speedOf(0) * 0.5;
  assert.ok(Math.abs(slow.player.y - fast.player.y) < 0.05, `${slow.player.y} vs ${fast.player.y}`);
  assert.ok(Math.abs(slow.player.y - expected) < 0.05, `${slow.player.y} vs ${expected}`);
  assert.equal(slow.player.x, fast.player.x);
});

test("diagonals are not faster", () => {
  const sim = drive(1 / 60, 30, { x: 1, y: -1, grabHeld: false, grabPressed: false });
  const distance = Math.hypot(sim.player.x - SPAWN.x, sim.player.y - SPAWN.y);
  assert.ok(Math.abs(distance - speedOf(0) * 0.5) < 0.05, String(distance));
});

test("a capped hitch cannot tunnel through a wall", () => {
  const sim = drive(1, 40, { x: 1, y: 0, grabHeld: false, grabPressed: false }, (state) => {
    state.player.x = 100;
    state.player.y = 400;
  });
  assert.ok(sim.player.x < 185, String(sim.player.x));
  assert.ok(sim.player.x > 170, String(sim.player.x));
});

test("the shop door lets the raccoon through", () => {
  const sim = drive(0.02, 120, { x: 1, y: 0, grabHeld: false, grabPressed: false });
  assert.equal(roomAt(sim.player.x, sim.player.y), "shop");
  assert.ok(sim.player.x > 250, String(sim.player.x));
});

test("suspicion integrates the same at 60Hz and 144Hz", () => {
  const setup = (sim: Sim) => {
    sim.player.x = 400;
    sim.player.y = 80;
    sim.guard.x = 300;
    sim.guard.y = 80;
    sim.guard.facing = 0;
    sim.guard.pause = 999;
    sim.suspicion = 0;
    sim.invuln = 0;
  };
  const slow = drive(1 / 60, 30, idle, setup);
  const fast = drive(1 / 144, 72, idle, setup);
  assert.ok(slow.suspicion > 0.2, String(slow.suspicion));
  assert.ok(Math.abs(slow.suspicion - fast.suspicion) < 0.02, `${slow.suspicion} vs ${fast.suspicion}`);
});

test("vision cone respects facing and walls", () => {
  assert.equal(canSee(0, 50, 40, 50, 0, 100, 0.5, []), true);
  assert.equal(canSee(0, 50, 40, 90, 0, 200, 0.3, []), false);
  assert.equal(canSee(0, 50, 40, 50, 0, 100, 0.5, [{ x: 10, y: 0, w: 10, h: 100 }]), false);
  assert.equal(canSee(0, 50, 10, 50, Math.PI, 5, 0.1, []), true);
});

test("grab time is a duration, not a frame count", () => {
  const setup = (sim: Sim) => {
    sim.player.x = 300;
    sim.player.y = 248;
    sim.guard.pause = 999;
    sim.guard.x = 470;
    sim.guard.y = 400;
    sim.guard.facing = 0;
  };
  const held: StepInput = { x: 0, y: 0, grabHeld: true, grabPressed: false };
  const slow = drive(1 / 60, 72, held, setup);
  const fast = drive(1 / 144, 172, held, setup);
  assert.equal(slow.bag.length, 1);
  assert.equal(fast.bag.length, 1);
  assert.equal(slow.bag[0]?.name, "Gumball");
  assert.equal(haulValue(slow.bag), haulValue(fast.bag));
});

test("double haul is offered on some banks only", () => {
  assert.equal(shouldOfferDouble(0, 20), false);
  assert.equal(shouldOfferDouble(1, 20), true);
  assert.equal(shouldOfferDouble(2, 40), false);
  assert.equal(shouldOfferDouble(3, 40), false);
  assert.equal(shouldOfferDouble(4, 40), true);
  assert.equal(shouldOfferDouble(1, 11), false);
  assert.equal(doubleCoinCost(20), 9);
});

test("saves reject nonsense ranks and negative coins", () => {
  const save = normalizeSave({ coins: -40, coupons: 500, ranks: { speed: 99, bag: -2 }, muted: 1 });
  assert.equal(save.coins, 0);
  assert.equal(save.coupons, 99);
  assert.equal(save.ranks.speed, 5);
  assert.equal(save.ranks.bag, 0);
  assert.equal(save.ranks.lives, 0);
  assert.equal(save.muted, true);
  assert.equal(normalizeSave(null).banks, 0);
});

test("control scheme follows CrazyGames device type, not a touch probe", () => {
  assert.equal(
    resolveControlScheme({ environment: "crazygames", deviceType: "desktop", query: "touch" }),
    "keys",
  );
  assert.equal(
    resolveControlScheme({ environment: "crazygames", deviceType: "mobile", query: null }),
    "touch",
  );
  assert.equal(
    resolveControlScheme({ environment: "crazygames", deviceType: "tablet", query: "keys" }),
    "touch",
  );
  assert.equal(
    resolveControlScheme({ environment: "disabled", deviceType: null, query: "touch" }),
    "touch",
  );
  assert.equal(
    resolveControlScheme({ environment: "disabled", deviceType: null, query: null }),
    "keys",
  );
  assert.equal(
    resolveControlScheme({ environment: "local", deviceType: "desktop", query: "touch" }),
    "touch",
  );
});
