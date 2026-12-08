// Records the bookshelf 3D selection animation to e2e/artifacts/.
// Usage: node scripts/record-shelf.mjs [desktop|mobile|both]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const which = process.argv[2] ?? "both";
const base = process.env.RECORD_URL ?? "http://localhost:3000";
mkdirSync("e2e/artifacts", { recursive: true });

async function record(name, viewport, theme) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport,
    recordVideo: { dir: "e2e/artifacts", size: viewport },
  });
  if (theme) {
    await ctx.addInitScript(
      (t) => localStorage.setItem("dokyah-theme", t),
      theme,
    );
  }
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector(".book", { timeout: 15000 });
  await page.waitForTimeout(1200);
  const books = page.locator(".book");
  const n = await books.count();
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  for (const i of [...order, ...order.slice().reverse().slice(1)]) {
    await books.nth(i).click();
    await page.waitForTimeout(950);
  }
  await page.waitForTimeout(600);
  await ctx.close();
  const vid = page.video();
  await browser.close();
  const p = await vid.path();
  console.log(`${name}: ${p}`);
}

if (which === "desktop" || which === "both")
  await record("desktop", { width: 1280, height: 800 });
if (which === "mobile" || which === "both")
  await record("mobile", { width: 390, height: 844 });
if (which === "dark") await record("dark", { width: 1280, height: 800 }, "dark");
