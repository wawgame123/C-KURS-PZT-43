export type InstallKind = "installed" | "prompt" | "ios" | "android" | "desktop";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let bound = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function onBeforeInstall(event: Event) {
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  notify();
}

function onAppInstalled() {
  deferredPrompt = null;
  notify();
}

export function bindInstallEvents() {
  if (typeof window === "undefined" || bound) return;
  bound = true;
  window.addEventListener("beforeinstallprompt", onBeforeInstall);
  window.addEventListener("appinstalled", onAppInstalled);
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasNativeInstallPrompt() {
  return deferredPrompt != null;
}

export function isStandaloneDisplay() {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone) return true;
  return window.matchMedia("(display-mode: standalone)").matches;
}

export function isFramedWindow() {
  if (typeof window === "undefined") return false;
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
}

export function isIosDevice() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function isAndroidDevice() {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

export function getInstallKind(): InstallKind {
  if (isStandaloneDisplay()) return "installed";
  if (deferredPrompt) return "prompt";
  if (isIosDevice()) return "ios";
  if (isAndroidDevice()) return "android";
  return "desktop";
}

export function getShareUrl() {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/`;
}

export function getShareHost(url = getShareUrl()) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

export async function promptNativeInstall() {
  if (!deferredPrompt) return false;
  const pending = deferredPrompt;
  deferredPrompt = null;
  notify();
  await pending.prompt();
  const choice = await pending.userChoice;
  return choice.outcome === "accepted";
}

export function openIosInstallGuide() {
  if (typeof window === "undefined") return;
  window.location.assign("/?install=1&platform=ios");
}

export async function shareAppLink(url = getShareUrl()) {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  try {
    await navigator.share({ title: "Расписание ГГПК", url });
    return true;
  } catch {
    return false;
  }
}

export async function copyAppLink(url = getShareUrl()) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      /* fallback below */
    }
  }
  if (typeof document === "undefined") return false;
  const field = document.createElement("textarea");
  field.value = url;
  field.setAttribute("readonly", "true");
  field.style.position = "fixed";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.select();
  const ok = document.execCommand("copy");
  field.remove();
  return ok;
}

if (typeof window !== "undefined") bindInstallEvents();
