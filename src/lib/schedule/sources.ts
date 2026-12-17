import { useSyncExternalStore } from "react";
import { isNativeAndroidApp } from "@/lib/native-app";
import {
  allScheduleCodes,
  additionalSchedules,
  builtinScheduleCodes,
  getDepartmentScheduleCodes,
  isBuiltinSchedule,
  resolveScheduleCode,
  visibleDepartments,
} from "./departments";
import {
  addCustomSchedule,
  codeFromScheduleUrl,
  normalizeScheduleUrl,
  removeCustomSchedule,
} from "./custom-sources";
import { filterStudentDays, filterTeacherDays, sortDays, splitTeachers } from "./filters";
import { fetchLiveSchedule } from "./live";
import { isTeacherName, mergeDays, parseCatalog, parseWebsite } from "./parser";
import type { ParsedSource, ScheduleDay, SourceCatalog, ViewerMode } from "./types";

const CACHE_KEY = "ggpk-schedule-live-cache";
const LOCAL_BROWSER = import.meta.env.MODE === "local-browser";

export type ScheduleLoadState = "loading" | "ready" | "error";

let liveSources: Record<string, ParsedSource> = {};
let loadState: ScheduleLoadState = "loading";
let revision = 0;
const listeners = new Set<() => void>();

function emit() {
  revision += 1;
  for (const listener of listeners) listener();
}

export function getScheduleRevision() {
  return revision;
}

export function getScheduleLoadState(): ScheduleLoadState {
  return loadState;
}

export function subscribeScheduleData(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useScheduleRevision() {
  return useSyncExternalStore(subscribeScheduleData, getScheduleRevision, () => 0);
}

export function useScheduleLoadState() {
  return useSyncExternalStore(
    subscribeScheduleData,
    getScheduleLoadState,
    (): ScheduleLoadState => "loading",
  );
}

export function getParsedSource(code: string): ParsedSource {
  const live = liveSources[code];
  if (live && live.days.length > 0) return live;
  return { code, days: [], catalog: { groups: [], teachers: [] } };
}

export function hasScheduleData() {
  return Object.values(liveSources).some((source) => source.days.length > 0);
}

export function removeLiveSource(code: string) {
  if (liveSources[code]) {
    const next = { ...liveSources };
    delete next[code];
    liveSources = next;
    persistSources(liveSources);
  }
  emit();
}

export function applyLiveSources(sources: Record<string, ParsedSource>) {
  const next: Record<string, ParsedSource> = { ...liveSources };
  let changed = false;
  for (const [code, parsed] of Object.entries(sources)) {
    if (!parsed?.days?.length) continue;
    next[code] = parsed;
    changed = true;
  }
  if (!changed) return false;
  liveSources = next;
  loadState = "ready";
  emit();
  return true;
}

function uniqueSorted(values: string[], direction: "asc" | "desc" = "asc"): string[] {
  const unique: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    if (unique.some((item) => item.toLowerCase() === trimmed.toLowerCase())) continue;
    unique.push(trimmed);
  }
  unique.sort((a, b) =>
    direction === "desc" ? b.localeCompare(a, "ru") : a.localeCompare(b, "ru"),
  );
  return unique;
}

export function loadCatalog(
  mode: ViewerMode,
  department: string,
  groupCode: string,
): SourceCatalog {
  const codes =
    mode === "teacher"
      ? allScheduleCodes()
      : [resolveScheduleCode(department, groupCode)];

  const groups: string[] = [];
  const teachers: string[] = [];
  for (const code of codes) {
    const parsed = getParsedSource(code);
    groups.push(...parsed.catalog.groups);
    teachers.push(...parsed.catalog.teachers);
    if (mode === "student" && code === resolveScheduleCode(department, groupCode)) {
      for (const lesson of parsed.days.flatMap((day) => day.lessons)) {
        if (lesson.groupName) groups.push(lesson.groupName);
        teachers.push(...splitTeachers(lesson.teacher).filter(isTeacherName));
      }
    }
  }

  return {
    groups: uniqueSorted(groups, "desc"),
    teachers: uniqueSorted(teachers, "asc"),
  };
}

export function loadFullCatalog(): SourceCatalog {
  const groups: string[] = [];
  const teachers: string[] = [];
  for (const code of allScheduleCodes()) {
    const parsed = getParsedSource(code);
    groups.push(...parsed.catalog.groups);
    teachers.push(...parsed.catalog.teachers);
    for (const lesson of parsed.days.flatMap((day) => day.lessons)) {
      if (lesson.groupName) groups.push(lesson.groupName);
      teachers.push(...splitTeachers(lesson.teacher).filter(isTeacherName));
    }
  }
  return {
    groups: uniqueSorted(groups, "desc"),
    teachers: uniqueSorted(teachers, "asc"),
  };
}

export function locateGroup(groupName: string): { department: string; groupCode: string } | null {
  const wanted = groupName.trim().toLowerCase();
  if (!wanted) return null;
  for (const department of visibleDepartments()) {
    for (const groupCode of getDepartmentScheduleCodes(department)) {
      const parsed = getParsedSource(groupCode);
      const found =
        parsed.catalog.groups.some((group) => group.toLowerCase() === wanted) ||
        parsed.days.some((day) =>
          day.lessons.some((lesson) => lesson.groupName.toLowerCase() === wanted),
        );
      if (found) return { department, groupCode };
    }
  }
  return null;
}

export function loadScheduleDays(
  mode: ViewerMode,
  department: string,
  groupCode: string,
  selectedGroup: string,
  selectedTeacher: string,
): ScheduleDay[] {
  const days: ScheduleDay[] = [];

  if (mode === "teacher") {
    for (const code of allScheduleCodes()) {
      mergeDays(days, getParsedSource(code).days);
    }
    return sortDays(filterTeacherDays(days, selectedTeacher));
  }

  const selectedCode = resolveScheduleCode(department, groupCode);
  mergeDays(days, getParsedSource(selectedCode).days);
  return sortDays(filterStudentDays(days, selectedGroup));
}

export function loadAllDays(): ScheduleDay[] {
  const days: ScheduleDay[] = [];
  for (const code of allScheduleCodes()) {
    mergeDays(days, getParsedSource(code).days);
  }
  for (const day of days) {
    day.lessons.sort((a, b) => {
      if (a.lessonNumber !== b.lessonNumber) return a.lessonNumber - b.lessonNumber;
      return a.groupName.localeCompare(b.groupName, "ru");
    });
  }
  return sortDays(days);
}

function readCachedSources(): Record<string, ParsedSource> | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; sources?: Record<string, ParsedSource> };
    if (!parsed?.sources || typeof parsed.sources !== "object") return null;
    if (LOCAL_BROWSER) {
      const active = new Set(allScheduleCodes());
      const entries = Object.entries(parsed.sources).filter(([code]) => active.has(code));
      return entries.length ? Object.fromEntries(entries) : null;
    }
    return parsed.sources;
  } catch {
    return null;
  }
}

function persistSources(sources: Record<string, ParsedSource>) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), sources }));
  } catch {
    /* quota */
  }
}

if (typeof localStorage !== "undefined") {
  const bootCache = readCachedSources();
  if (bootCache) {
    liveSources = bootCache;
    loadState = "ready";
  }
}

function parseHtmlSources(bundle: Record<string, string>): Record<string, ParsedSource> {
  const sources: Record<string, ParsedSource> = {};
  for (const [code, html] of Object.entries(bundle)) {
    const days = parseWebsite(html);
    if (!days.length) continue;
    sources[code] = { code, days, catalog: parseCatalog(html) };
  }
  return sources;
}

async function fetchCodeFromBrowser(code: string, base: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${base}/${encodeURIComponent(code)}.html`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchFromBrowser(): Promise<Record<string, ParsedSource>> {
  if (typeof window === "undefined") return {};
  const bases: string[] = [];
  if (window.location.protocol === "http:") {
    bases.push("http://ggpk.by/Raspisanie/Files");
  }
  bases.push("https://ggpk.by/Raspisanie/Files");

  for (const base of bases) {
    const entries = await Promise.all(
      builtinScheduleCodes().map(async (code) => {
        const html = await fetchCodeFromBrowser(code, base);
        return html ? ([code, html] as const) : null;
      }),
    );
    const htmlByCode: Record<string, string> = {};
    for (const entry of entries) {
      if (!entry) continue;
      htmlByCode[entry[0]] = entry[1];
    }
    const parsed = parseHtmlSources(htmlByCode);
    if (Object.keys(parsed).length > 0) return parsed;
  }
  return {};
}

async function fetchFromNative(): Promise<Record<string, ParsedSource>> {
  if (typeof window === "undefined" || !isNativeAndroidApp()) return {};
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch("/native/schedule", {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return {};
    const payload = (await response.json()) as { live?: boolean; html?: Record<string, string> };
    if (!payload?.html || typeof payload.html !== "object") return {};
    return parseHtmlSources(payload.html);
  } catch {
    return {};
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchHtmlByUrl(url: string): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (LOCAL_BROWSER) {
    const source = new URL(url);
    const file = /^\/Raspisanie\/Files\/([a-z0-9_-]+)\.html?$/i.exec(source.pathname);
    if (
      !file ||
      !["ggpk.by", "www.ggpk.by"].includes(source.hostname) ||
      source.port ||
      source.username ||
      source.password
    ) return null;
    return fetchCodeFromBrowser(file[1], "/local/schedule");
  }
  if (isNativeAndroidApp()) {
    try {
      const response = await fetch(
        `/native/schedule-url?url=${encodeURIComponent(url)}`,
        { cache: "no-store" },
      );
      if (response.ok) {
        const payload = (await response.json()) as { ok?: boolean; html?: string };
        if (payload?.html && payload.html.includes("<")) return payload.html;
      }
    } catch {
      /* try browser */
    }
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
    window.clearTimeout(timer);
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function fetchCustomHtmlSources(): Promise<Record<string, ParsedSource>> {
  const entries = await Promise.all(
    additionalSchedules().map(async (item) => {
      const html = await fetchHtmlByUrl(item.url);
      return html ? ([item.code, html] as const) : null;
    }),
  );
  const htmlByCode: Record<string, string> = {};
  for (const entry of entries) {
    if (!entry) continue;
    htmlByCode[entry[0]] = entry[1];
  }
  return parseHtmlSources(htmlByCode);
}

export async function importCustomSchedule(
  urlInput: string,
  titleInput: string,
  department: string,
): Promise<{ ok: true; title: string; groups: string[] } | { ok: false; error: string }> {
  const url = normalizeScheduleUrl(urlInput);
  if (!url) return { ok: false, error: "Непонятная ссылка. Вставь адрес HTML с сайта колледжа." };

  const code = codeFromScheduleUrl(url);
  if (isBuiltinSchedule(code)) {
    return { ok: false, error: "Это направление уже есть в приложении" };
  }

  const html = await fetchHtmlByUrl(url);
  if (!html || !(html.includes("<table") || html.includes("<TABLE"))) {
    return { ok: false, error: "Не удалось скачать расписание по этой ссылке" };
  }
  const days = parseWebsite(html);
  const catalog = parseCatalog(html);
  if (days.length === 0) {
    return { ok: false, error: "В файле нет пар — проверь, что это страница расписания" };
  }

  const inferred =
    catalog.groups[0]?.split("-")[0]?.trim() ||
    days[0]?.lessons[0]?.groupName.split("-")[0]?.trim() ||
    "";
  const title = titleInput.trim() || inferred || code;
  const saved = addCustomSchedule({ url, code, title, department });
  if ("error" in saved) return { ok: false, error: saved.error };

  applyLiveSources({
    [saved.code]: { code: saved.code, days, catalog },
  });
  persistSources(liveSources);
  return { ok: true, title: saved.title, groups: catalog.groups };
}

export async function deleteCustomSchedule(id: string) {
  const removed = removeCustomSchedule(id);
  if (removed) removeLiveSource(removed.code);
}

export async function refreshLiveSchedule() {
  const cached = readCachedSources();
  if (cached) applyLiveSources(cached);
  else {
    loadState = "loading";
    emit();
  }

  let loaded = false;
  try {
    const fromNative = await fetchFromNative();
    if (applyLiveSources(fromNative)) loaded = true;
  } catch {
    /* try the hosted fetch next */
  }

  if (!loaded) {
    try {
      const bundle = await fetchLiveSchedule();
      if (bundle.live && applyLiveSources(bundle.sources)) loaded = true;
    } catch {
      /* try the browser next */
    }
  }

  if (!loaded && !LOCAL_BROWSER) {
    try {
      const fromBrowser = await fetchFromBrowser();
      if (applyLiveSources(fromBrowser)) loaded = true;
    } catch {
      /* keep going to custom */
    }
  }

  try {
    const custom = await fetchCustomHtmlSources();
    if (applyLiveSources(custom)) loaded = true;
  } catch {
    /* keep cache */
  }

  if (loaded) persistSources(liveSources);
  else if (!hasScheduleData()) {
    loadState = "error";
    emit();
  }
}

