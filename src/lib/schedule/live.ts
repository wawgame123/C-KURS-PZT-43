import { createServerFn } from "@tanstack/react-start";
import { builtinScheduleCodes } from "./departments";
import { parseCatalog, parseWebsite } from "./parser";
import type { ParsedSource } from "./types";

const SOURCE_PATHS = [
  "http://ggpk.by/Raspisanie/Files",
  "https://ggpk.by/Raspisanie/Files",
  "http://www.ggpk.by/Raspisanie/Files",
];
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";
const CACHE_MS = 3 * 60 * 1000;
const FETCH_TIMEOUT_MS = 12000;

let memoryCache: { at: number; sources: Record<string, ParsedSource> } | null = null;

function decodeScheduleHtml(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const asWindows = (() => {
    try {
      return new TextDecoder("windows-1251").decode(bytes);
    } catch {
      return "";
    }
  })();
  const asUtf8 = new TextDecoder("utf-8").decode(bytes);
  const score = (text: string) => {
    let value = 0;
    if (
      text.includes("Понедельник") ||
      text.includes("Вторник") ||
      text.includes("Среда") ||
      text.includes("Четверг") ||
      text.includes("Пятница") ||
      text.includes("Суббота")
    ) {
      value += 4;
    }
    if (text.includes("<table") || text.includes("<TABLE")) value += 2;
    if (text.includes("Расписание") || text.includes("расписание")) value += 1;
    return value;
  };
  return score(asWindows) >= score(asUtf8) ? asWindows || asUtf8 : asUtf8;
}

async function fetchCodeHtml(code: string): Promise<string | null> {
  for (const base of SOURCE_PATHS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(`${base}/${encodeURIComponent(code)}.html`, {
        signal: controller.signal,
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ru-BY,ru;q=0.9,en;q=0.5",
          "User-Agent": USER_AGENT,
          Referer: "http://ggpk.by/Raspisanie/",
        },
      });
      if (!response.ok) continue;
      const html = decodeScheduleHtml(await response.arrayBuffer());
      if (html.includes("<table") || html.includes("<TABLE")) return html;
    } catch {
      /* try next host */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function loadLiveSources(): Promise<Record<string, ParsedSource>> {
  if (memoryCache && Date.now() - memoryCache.at < CACHE_MS) {
    return memoryCache.sources;
  }

  const codes = builtinScheduleCodes();
  const entries = await Promise.all(
    codes.map(async (code) => {
      const html = await fetchCodeHtml(code);
      if (!html) return null;
      const days = parseWebsite(html);
      if (days.length === 0) return null;
      const source: ParsedSource = {
        code,
        days,
        catalog: parseCatalog(html),
      };
      return [code, source] as const;
    }),
  );

  const sources: Record<string, ParsedSource> = {};
  for (const entry of entries) {
    if (!entry) continue;
    sources[entry[0]] = entry[1];
  }

  if (Object.keys(sources).length > 0) {
    memoryCache = { at: Date.now(), sources };
  }

  return sources;
}

export const fetchLiveSchedule = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ live: boolean; sources: Record<string, ParsedSource> }> => {
    const sources = await loadLiveSources();
    return {
      live: Object.keys(sources).length > 0,
      sources,
    };
  },
);
