import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getDepartmentScheduleCodes } from "./departments";
import { locateGroup, loadFullCatalog } from "./sources";
import type { AppliedTheme, CardSize, LayoutMode, ThemeMode, ViewerMode } from "./types";

const STORAGE_KEY = "ggpk-schedule-settings";

export interface ScheduleSettings {
  mode: ViewerMode;
  department: string;
  groupCode: string;
  selectedGroup: string;
  selectedTeacher: string;
  departmentGroupMap: Record<string, string>;
  theme: ThemeMode;
  layout: LayoutMode;
  cardSize: CardSize;
  defaultTargetMode: ViewerMode;
  defaultGroup: string;
  defaultTeacher: string;
  classroomLayout: LayoutMode;
  showConflicts: boolean;
}

interface ScheduleState extends ScheduleSettings {
  setMode: (mode: ViewerMode) => void;
  setDepartment: (department: string) => void;
  setGroupCode: (groupCode: string) => void;
  setSelectedGroup: (group: string) => void;
  setSelectedTeacher: (teacher: string) => void;
  setTheme: (theme: ThemeMode) => void;
  setLayout: (layout: LayoutMode) => void;
  setCardSize: (size: CardSize) => void;
  setClassroomLayout: (layout: LayoutMode) => void;
  setShowConflicts: (show: boolean) => void;
  setDefaultTargetMode: (mode: ViewerMode) => void;
  setDefaultGroup: (group: string) => void;
  setDefaultTeacher: (teacher: string) => void;
  applySavedDefaults: () => void;
}

const defaults: ScheduleSettings = {
  mode: "student",
  department: "",
  groupCode: "",
  selectedGroup: "",
  selectedTeacher: "",
  departmentGroupMap: {},
  theme: "system",
  layout: "vertical",
  cardSize: "max",
  defaultTargetMode: "student",
  defaultGroup: "",
  defaultTeacher: "",
  classroomLayout: "vertical",
  showConflicts: false,
};

export const useScheduleStore = create<ScheduleState>()(
  persist(
    (set, get) => ({
      ...defaults,
      setMode: (mode) => set({ mode }),
      setDepartment: (department) => {
        const map = get().departmentGroupMap;
        const codes = getDepartmentScheduleCodes(department);
        set({
          department,
          groupCode: codes[0] ?? "",
          selectedGroup: map[department] ?? "",
        });
      },
      setGroupCode: (groupCode) => set({ groupCode, selectedGroup: "" }),
      setSelectedGroup: (selectedGroup) => {
        const department = get().department;
        const map = { ...get().departmentGroupMap };
        if (selectedGroup) map[department] = selectedGroup;
        else delete map[department];
        set({ selectedGroup, departmentGroupMap: map });
      },
      setSelectedTeacher: (selectedTeacher) => set({ selectedTeacher }),
      setTheme: (theme) => set({ theme }),
      setLayout: (layout) => set({ layout }),
      setCardSize: (cardSize) => set({ cardSize }),
      setClassroomLayout: (classroomLayout) => set({ classroomLayout }),
      setShowConflicts: (showConflicts) => set({ showConflicts }),
      setDefaultTargetMode: (defaultTargetMode) => set({ defaultTargetMode }),
      setDefaultGroup: (defaultGroup) => set({ defaultGroup }),
      setDefaultTeacher: (defaultTeacher) => set({ defaultTeacher }),
      applySavedDefaults: () => {
        if (typeof sessionStorage === "undefined") return;
        if (sessionStorage.getItem("ggpk-defaults-applied") === "1") return;
        const state = get();
        const catalog = loadFullCatalog();
        const hasData = catalog.groups.length > 0 || catalog.teachers.length > 0;
        if ((state.defaultGroup || state.defaultTeacher) && !hasData) return;

        sessionStorage.setItem("ggpk-defaults-applied", "1");

        if (state.defaultTargetMode === "teacher" && state.defaultTeacher) {
          if (!hasData || catalog.teachers.includes(state.defaultTeacher)) {
            set({
              mode: "teacher",
              selectedTeacher: state.defaultTeacher,
            });
          }
          return;
        }

        if (state.defaultTargetMode === "student" && state.defaultGroup) {
          const location = locateGroup(state.defaultGroup);
          if (location) {
            set({
              mode: "student",
              department: location.department,
              groupCode: location.groupCode,
              selectedGroup: state.defaultGroup,
            });
          }
        }
      },
    }),
    {
      name: STORAGE_KEY,
      version: 4,
      migrate: (persisted, fromVersion) => {
        const state = { ...(persisted as ScheduleSettings) };
        if (fromVersion < 4 && (state.theme === "light" || !state.theme)) {
          state.theme = "system";
        }
        if (
          state.theme !== "system" &&
          state.theme !== "light" &&
          state.theme !== "navy" &&
          state.theme !== "dark"
        ) {
          state.theme = "system";
        }
        return state;
      },
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<ScheduleSettings>;
        const theme: ThemeMode =
          saved.theme === "system" ||
          saved.theme === "navy" ||
          saved.theme === "dark" ||
          saved.theme === "light"
            ? saved.theme
            : "system";
        return {
          ...current,
          ...saved,
          mode: "student",
          theme,
        };
      },
      partialize: (state) => ({
        department: state.department,
        groupCode: state.groupCode,
        selectedGroup: state.selectedGroup,
        selectedTeacher: state.selectedTeacher,
        departmentGroupMap: state.departmentGroupMap,
        theme: state.theme,
        layout: state.layout,
        cardSize: state.cardSize,
        defaultTargetMode: state.defaultTargetMode,
        defaultGroup: state.defaultGroup,
        defaultTeacher: state.defaultTeacher,
        classroomLayout: state.classroomLayout,
        showConflicts: state.showConflicts,
      }),
    },
  ),
);

export const THEME_META: Record<AppliedTheme, string> = {
  light: "#f4f3ef",
  navy: "#08111f",
  dark: "#050505",
};

export function systemPrefersDark(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const native = window.GGPKNative?.isSystemDark?.();
    if (typeof native === "boolean") return native;
  } catch {
    /* bridge missing */
  }
  if (typeof window.__GGPK?.systemDark === "boolean") {
    return window.__GGPK.systemDark;
  }
  try {
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return true;
    if (isNativeHint()) return true;
    if (window.matchMedia("(prefers-color-scheme: light)").matches) return false;
  } catch {
    /* matchMedia missing */
  }
  return true;
}

function isNativeHint() {
  return Boolean(window.__GGPK) || /GGPKApp\/1\.0/.test(navigator.userAgent ?? "");
}

export function resolveTheme(theme: ThemeMode): AppliedTheme {
  if (theme === "light" || theme === "navy" || theme === "dark") return theme;
  return systemPrefersDark() ? "dark" : "light";
}

export function applyDocumentTheme(theme: ThemeMode) {
  applyResolvedTheme(resolveTheme(theme));
  if (typeof window !== "undefined") {
    window.GGPKNative?.setAppTheme?.(theme);
  }
}

export function applyResolvedTheme(resolved: AppliedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "theme-navy");
  if (resolved === "dark") root.classList.add("dark");
  if (resolved === "navy") root.classList.add("dark", "theme-navy");
  root.style.colorScheme = resolved === "light" ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_META[resolved]);
}

export const THEME_BOOT = `(function(){try{var theme="system";var raw=localStorage.getItem("ggpk-schedule-settings");if(raw){var t=JSON.parse(raw).state&&JSON.parse(raw).state.theme;if(t==="light"||t==="dark"||t==="navy"||t==="system")theme=t;}var dark=true;try{if(window.GGPKNative&&typeof window.GGPKNative.isSystemDark==="function")dark=!!window.GGPKNative.isSystemDark();else if(window.__GGPK&&typeof window.__GGPK.systemDark==="boolean")dark=!!window.__GGPK.systemDark;else if(window.matchMedia("(prefers-color-scheme: dark)").matches)dark=true;else if(/GGPKApp\\/1\\.0/.test(navigator.userAgent||""))dark=true;else if(window.matchMedia("(prefers-color-scheme: light)").matches)dark=false;}catch(e){}var resolved=theme==="navy"?"navy":theme==="light"?"light":theme==="dark"?"dark":(dark?"dark":"light");var root=document.documentElement;root.classList.remove("dark","theme-navy");if(resolved==="dark"){root.classList.add("dark");root.style.colorScheme="dark";}else if(resolved==="navy"){root.classList.add("dark","theme-navy");root.style.colorScheme="dark";}else{root.style.colorScheme="light";}}catch(e){document.documentElement.classList.add("dark");document.documentElement.style.colorScheme="dark";}})();`;

