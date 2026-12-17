import { useSyncExternalStore } from "react";
import { isNativeAndroidApp } from "@/lib/native-app";

export interface CustomSchedule {
  id: string;
  url: string;
  title: string;
  code: string;
  department?: string;
}

const STORAGE_KEY = "ggpk-custom-schedules";
const LOCAL_BROWSER = import.meta.env.MODE === "local-browser";
const COOKIE_PREFIX = "ggpk-schedule-";
const COOKIE_ATTRIBUTES = "; Path=/; SameSite=Lax";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const MAX_CUSTOM = 20;

const listeners = new Set<() => void>();
let cachedRaw = "";
let cached: CustomSchedule[] = [];
let checkedLegacyStorage = false;

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeCustomSchedules(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function isCustomSchedule(item: unknown): item is CustomSchedule {
  if (!item || typeof item !== "object") return false;
  const entry = item as Partial<CustomSchedule>;
  return (
    typeof entry.id === "string" &&
    /^[a-z0-9-]+$/.test(entry.id) &&
    typeof entry.url === "string" &&
    typeof entry.title === "string" &&
    typeof entry.code === "string" &&
    (entry.department === undefined || typeof entry.department === "string")
  );
}

function scheduleCookies(): string[] {
  return document.cookie.split(/;\s*/).filter((value) => value.startsWith(COOKIE_PREFIX));
}

function storeCookie(entry: CustomSchedule): boolean {
  const name = `${COOKIE_PREFIX}${entry.id}=`;
  const cookie = name + encodeURIComponent(JSON.stringify(entry));
  const others = scheduleCookies().filter((value) => !value.startsWith(name));
  if (cookie.length > 3800 || [...others, cookie].join("; ").length > 12000) return false;
  document.cookie = `${cookie}${COOKIE_ATTRIBUTES}; Max-Age=${COOKIE_MAX_AGE}`;
  return scheduleCookies().includes(cookie);
}

function readCookies(): CustomSchedule[] {
  if (!checkedLegacyStorage) {
    checkedLegacyStorage = true;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const pending = parseList(raw).filter((entry) => !storeCookie(entry));
        if (pending.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
        else localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // The browser can restrict access to storage.
    }
  }

  const cookies = scheduleCookies();
  const raw = cookies.join("; ");
  if (raw === cachedRaw) return cached;
  cached = cookies.flatMap((cookie) => {
    try {
      const separator = cookie.indexOf("=");
      const entry: unknown = JSON.parse(decodeURIComponent(cookie.slice(separator + 1)));
      return isCustomSchedule(entry) && cookie.slice(0, separator) === COOKIE_PREFIX + entry.id
        ? [entry]
        : [];
    } catch {
      return [];
    }
  });
  cachedRaw = raw;
  return cached;
}

function parseList(raw: string): CustomSchedule[] {
  const parsed: unknown = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed.filter(isCustomSchedule) : [];
}

function readList(): CustomSchedule[] {
  if (LOCAL_BROWSER || isNativeAndroidApp()) {
    return typeof document === "undefined" ? [] : readCookies();
  }
  if (typeof localStorage === "undefined") return [];
  const raw = localStorage.getItem(STORAGE_KEY) ?? "[]";
  if (raw === cachedRaw) return cached;
  try {
    const list = parseList(raw);
    cachedRaw = raw;
    cached = list;
    return list;
  } catch {
    cachedRaw = raw;
    cached = [];
    return cached;
  }
}

function writeList(list: CustomSchedule[]) {
  cached = list;
  cachedRaw = JSON.stringify(list);
  try {
    localStorage.setItem(STORAGE_KEY, cachedRaw);
  } catch {
    /* quota */
  }
  emit();
}

export function loadCustomSchedules(): CustomSchedule[] {
  return readList();
}

export function useCustomSchedules(): CustomSchedule[] {
  return useSyncExternalStore(subscribeCustomSchedules, loadCustomSchedules, () => []);
}

export function getCustomSchedule(code: string): CustomSchedule | undefined {
  const wanted = code.trim().toLowerCase();
  return readList().find((item) => item.code.toLowerCase() === wanted);
}

export function normalizeScheduleUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9_-]+(\.html?)?$/i.test(trimmed)) {
    const file = `${trimmed.replace(/\.html?$/i, "")}.html`;
    return `http://ggpk.by/Raspisanie/Files/${file}`;
  }
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    const url = new URL(withProto);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function codeFromScheduleUrl(url: string): string {
  try {
    const path = new URL(url).pathname.split("/").pop() ?? "";
    const stem = path.replace(/\.html?$/i, "").trim();
    if (/^[A-Za-z][A-Za-z0-9_]{1,15}$/.test(stem)) return stem.toUpperCase();
  } catch {
    /* ignore */
  }
  return `C${Date.now().toString(36).toUpperCase()}`;
}

export function addCustomSchedule(entry: Omit<CustomSchedule, "id">): CustomSchedule | { error: string } {
  const list = readList();
  if (list.length >= MAX_CUSTOM) return { error: "Слишком много дополнительных расписаний" };
  const url = entry.url.trim();
  const code = entry.code.trim().toUpperCase();
  if (!url || !code) return { error: "Нужна ссылка на файл расписания" };
  if (list.some((item) => item.url.toLowerCase() === url.toLowerCase())) {
    return { error: "Эта ссылка уже добавлена" };
  }
  if (list.some((item) => item.code.toLowerCase() === code.toLowerCase())) {
    return { error: "Такое направление уже добавлено" };
  }
  const next: CustomSchedule = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    url,
    code,
    title: entry.title.trim() || code,
    department: entry.department,
  };
  if (LOCAL_BROWSER || isNativeAndroidApp()) {
    try {
      if (!storeCookie(next)) {
        return {
          error: "Не удалось сохранить расписание в cookies. Проверь настройки браузера или сократи название.",
        };
      }
    } catch {
      return { error: "Браузер заблокировал сохранение расписания в cookies." };
    }
    emit();
  } else {
    writeList([...list, next]);
  }
  return next;
}

export function removeCustomSchedule(id: string): CustomSchedule | null {
  const list = readList();
  const removed = list.find((item) => item.id === id) ?? null;
  if (!removed) return null;
  if (LOCAL_BROWSER || isNativeAndroidApp()) {
    document.cookie = `${COOKIE_PREFIX}${removed.id}=${COOKIE_ATTRIBUTES}; Max-Age=0`;
    emit();
  } else {
    writeList(list.filter((item) => item.id !== id));
  }
  return removed;
}
