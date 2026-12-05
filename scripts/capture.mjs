import { createServer } from "node:http";
import { readFile, mkdir, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";

const root = join(process.cwd(), "dist");
const framesDir = "/tmp/pocket-heist-frames";
const outDir = "/opt/cursor/artifacts";
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  try {
    const body = await readFile(join(root, pathname));
    res.writeHead(200, { "content-type": mime[extname(pathname)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((resolve) => server.listen(8099, "127.0.0.1", resolve));
await rm(framesDir, { recursive: true, force: true });
await mkdir(framesDir, { recursive: true });
await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio"],
});

const errors = [];
let frame = 0;
let shooting = false;
let lastShot = 0;

async function shot(page, name) {
  const path = join(outDir, name);
  await page.screenshot({ path });
  console.log("saved", path);
}

function watch(page) {
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const where = msg.location()?.url ?? "";
    const text = msg.text();
    if (where.includes("crazygames") || text.includes("crazygames") || text.includes("ERR_FAILED")) return;
    errors.push(text);
  });
}

async function openGame(path) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 }, deviceScaleFactor: 1 });
  watch(page);
  await page.route("**/*crazygames*", (route) => route.abort());
  await page.goto(`http://127.0.0.1:8099/${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.ready === "1", null, { timeout: 15000 });
  await page.locator("canvas").click();
  return page;
}

const held = new Set();

async function setKey(page, key, down) {
  if (down && !held.has(key)) {
    held.add(key);
    await page.keyboard.down(key);
  } else if (!down && held.has(key)) {
    held.delete(key);
    await page.keyboard.up(key);
  }
}

async function release(page) {
  for (const key of ["w", "a", "s", "d", "e"]) await setKey(page, key, false);
}

async function grabFrame(page) {
  const now = Date.now();
  if (shooting || now - lastShot < 180) return;
  shooting = true;
  lastShot = now;
  const name = `f-${String(frame).padStart(4, "0")}.png`;
  frame += 1;
  try {
    await page.screenshot({ path: join(framesDir, name) });
  } finally {
    shooting = false;
  }
}

async function goTo(page, x, y) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const state = await page.evaluate(() => window.__pocket);
    if (!state) throw new Error("debug state missing");
    if (state.mode !== "play") {
      await release(page);
      return state;
    }
    const dx = x - state.x;
    const dy = y - state.y;
    if (Math.hypot(dx, dy) < 18) {
      await release(page);
      return state;
    }
    await setKey(page, "d", dx > 6);
    await setKey(page, "a", dx < -6);
    await setKey(page, "s", dy > 6);
    await setKey(page, "w", dy < -6);
    await page.waitForTimeout(60);
    await grabFrame(page);
  }
  const state = await page.evaluate(() => window.__pocket);
  throw new Error(`stuck at ${JSON.stringify(state)} toward ${x},${y}`);
}

async function holdGrab(page) {
  await release(page);
  await page.keyboard.down("e");
  held.add("e");
  for (let i = 0; i < 8; i += 1) {
    await page.waitForTimeout(160);
    await grabFrame(page);
  }
  await page.keyboard.up("e");
  held.delete("e");
}

try {
  const page = await openGame("?debug=1");
  const boot = await page.evaluate(() => ({
    sdk: document.body.dataset.sdk,
    controls: document.body.dataset.controls,
    error: document.body.dataset.error ?? "",
  }));
  console.log("boot", boot);
  if (boot.error) throw new Error(boot.error);
  if (boot.controls !== "keys") throw new Error(`expected keys, got ${boot.controls}`);
  await shot(page, "pocket_heist_den_800x450.png");
  await grabFrame(page);

  await goTo(page, 160, 260);
  await goTo(page, 250, 250);
  await goTo(page, 300, 248);
  await holdGrab(page);
  await goTo(page, 430, 236);
  await holdGrab(page);
  const carrying = await page.evaluate(() => window.__pocket);
  console.log("carrying", carrying);
  if (!carrying || carrying.bag < 1) throw new Error(`bag empty: ${JSON.stringify(carrying)}`);
  await shot(page, "pocket_heist_carrying_loot.png");

  await goTo(page, 250, 250);
  await goTo(page, 140, 260);
  await goTo(page, 90, 392);
  await page.keyboard.press("e");
  await page.waitForTimeout(250);
  const banked = await page.evaluate(() => window.__pocket);
  console.log("banked", banked);
  if (!banked || banked.coins < 12) throw new Error(`bank failed: ${JSON.stringify(banked)}`);

  await goTo(page, 160, 260);
  await goTo(page, 250, 250);
  await goTo(page, 300, 248);
  await holdGrab(page);
  await goTo(page, 430, 236);
  await holdGrab(page);
  await goTo(page, 250, 250);
  await goTo(page, 140, 260);
  await goTo(page, 90, 392);
  await page.keyboard.press("e");
  await page.waitForSelector("#overlay:not([hidden])", { timeout: 4000 });
  await page.waitForTimeout(200);
  await shot(page, "pocket_heist_double_haul_offer.png");
  const offerText = await page.locator("#panel-title").innerText();
  if (!/double/i.test(offerText)) throw new Error(`unexpected panel: ${offerText}`);
  const boxes = await page.locator("#panel-actions .choice").evaluateAll((nodes) =>
    nodes.slice(0, 2).map((node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return {
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        font: style.fontSize,
        bg: style.backgroundColor,
        label: node.textContent?.trim(),
      };
    }),
  );
  console.log("offer buttons", boxes);
  if (boxes.length < 2 || boxes[0].w !== boxes[1].w || boxes[0].h !== boxes[1].h) {
    throw new Error(`watch and skip differ: ${JSON.stringify(boxes)}`);
  }
  await page.getByRole("button", { name: "Skip and keep this haul" }).click();
  await page.waitForFunction(() => window.__pocket?.mode === "play", null, { timeout: 4000 });

  await goTo(page, 104, 90);
  await page.keyboard.press("e");
  await page.waitForFunction(() => document.body.dataset.mode === "shop", null, { timeout: 4000 });
  await page.waitForTimeout(200);
  await shot(page, "pocket_heist_upgrade_shop.png");
  const beforeBuy = await page.evaluate(() => window.__pocket?.coins ?? 0);
  await page.getByRole("button", { name: /Sneak shoes/ }).click();
  await page.waitForTimeout(200);
  const upgraded = await page.evaluate(() => window.__pocket);
  console.log("upgraded", upgraded);
  if (!upgraded || upgraded.coins >= beforeBuy) throw new Error("upgrade did not spend coins");

  await page.getByRole("button", { name: "Close the upgrade shop" }).click();
  await page.waitForFunction(() => window.__pocket?.mode === "play", null, { timeout: 4000 });
  await goTo(page, 250, 250);
  await goTo(page, 360, 380);
  const caughtDeadline = Date.now() + 6000;
  let caught = null;
  while (Date.now() < caughtDeadline) {
    caught = await page.evaluate(() => window.__pocket);
    if (caught && (caught.mode === "busted" || caught.mode === "slip")) break;
    await page.waitForTimeout(100);
    await grabFrame(page);
  }
  if (caught && (caught.mode === "busted" || caught.mode === "slip")) {
    await shot(page, "pocket_heist_caught.png");
    console.log("caught", caught);
  } else {
    console.log("catch not reached", caught);
  }

  if (errors.length) throw new Error(errors.join("\n"));

  const mobile = await openGame("?debug=1&controls=touch");
  const touch = await mobile.evaluate(() => ({
    controls: document.body.dataset.controls,
    hidden: document.querySelector("#touch")?.hasAttribute("hidden"),
  }));
  console.log("mobile", touch);
  if (touch.controls !== "touch" || touch.hidden) throw new Error(`touch controls missing: ${JSON.stringify(touch)}`);
  await shot(mobile, "pocket_heist_mobile_controls.png");
  await mobile.close();
  await page.close();
} finally {
  await browser.close();
  server.close();
}

await new Promise((resolve, reject) => {
  const ffmpeg = spawn(
    "ffmpeg",
    [
      "-y",
      "-framerate",
      "8",
      "-i",
      join(framesDir, "f-%04d.png"),
      "-c:v",
      "libvpx-vp9",
      "-pix_fmt",
      "yuv420p",
      "-an",
      join(outDir, "pocket_heist_gameplay.webm"),
    ],
    { stdio: "inherit" },
  );
  ffmpeg.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`))));
});

console.log("capture complete", frame, "frames");
