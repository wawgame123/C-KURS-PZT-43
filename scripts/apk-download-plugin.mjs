import { createReadStream, existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const APK_FILE = join(ROOT, "public/ggpk-schedule.apk");
const APK_PATHS = new Set(["/ggpk-schedule.apk", "/Raspisanie-GGPK.apk"]);
const APK_MIME = "application/vnd.android.package-archive";
const APK_NAME = "Raspisanie-GGPK.apk";

function sendApk(req, res, next) {
  const pathOnly = (req.url ?? "").split("?", 1)[0];
  if (!APK_PATHS.has(pathOnly)) {
    next();
    return;
  }
  const method = (req.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    next();
    return;
  }

  // A full document navigation (iframe followed the file as a page) would
  // blank the app. Send the user back; fetch/download still gets the APK.
  const dest = String(req.headers["sec-fetch-dest"] ?? "").toLowerCase();
  if (dest === "document") {
    res.statusCode = 302;
    res.setHeader("Location", "/");
    res.end();
    return;
  }

  if (!existsSync(APK_FILE)) {
    res.statusCode = 404;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end("APK not found");
    return;
  }

  const { size } = statSync(APK_FILE);
  res.statusCode = 200;
  res.setHeader("Content-Type", APK_MIME);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${APK_NAME}"; filename*=UTF-8''${encodeURIComponent(APK_NAME)}`,
  );
  res.setHeader("Content-Length", String(size));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  if (method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(APK_FILE).pipe(res);
}

export function apkDownloadPlugin() {
  return {
    name: "ggpk-apk-download",
    configureServer(server) {
      server.middlewares.use(sendApk);
    },
    configurePreviewServer(server) {
      server.middlewares.use(sendApk);
    },
  };
}
