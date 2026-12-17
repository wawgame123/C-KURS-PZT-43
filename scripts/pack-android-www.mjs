#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SRC = join(ROOT, ".vercel/output/static");
const DEST = join(ROOT, "android/app/src/main/assets/www");
const PREVIEW = "http://127.0.0.1:8081/";

if (!existsSync(SRC)) {
  console.error("Missing production static output. Run npm run build first.");
  process.exit(1);
}

rmSync(DEST, { recursive: true, force: true });
mkdirSync(DEST, { recursive: true });
cpSync(SRC, DEST, {
  recursive: true,
  filter: (path) => !path.endsWith(".apk"),
});

const assetsDir = join(DEST, "assets");
const assets = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
const js = assets.find((file) => file.startsWith("index-") && file.endsWith(".js"));
const css = assets.find((file) => file.startsWith("styles-") && file.endsWith(".css"));
if (!js || !css) {
  console.error("Could not find hashed client assets.");
  process.exit(1);
}

async function captureHtml() {
  const deadline = Date.now() + 20000;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(PREVIEW, { redirect: "follow" });
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
      } else {
        const captured = await response.text();
        if (captured.includes(`/assets/${js}`) && captured.includes("<html") && captured.length > 4000) {
          return captured;
        }
        lastError = `html too short or missing ${js} (${captured.length} bytes)`;
      }
    } catch (error) {
      lastError = String(error?.message ?? error);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`Could not capture SSR HTML from ${PREVIEW}: ${lastError}`);
}

const html = (await captureHtml()).replace(
  /<script src="https:\/\/grok\.com\/[^"]*"[^>]*><\/script>/g,
  "",
);
writeFileSync(join(DEST, "index.html"), html);
console.log(`Packed Android www (${js}, ${css}, html=${html.length} bytes)`);
